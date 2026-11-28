'use strict';
/**
 * Import all 7 supplier invoices into MySQL:
 * - 6 Suppliers (Peacelife, KMS Surgical, Sri Nataraja, Seetha, Sri Guhan, Kumaran)
 * - 132 Medicine/Consumable items into `drugs`
 * - 132 Batches into `drug_batches` with expiry dates, quantities, prices, barcodes
 * - 7 Purchases into `stock_purchases` and `stock_purchase_items`
 * - Inventory tracking into `stock_ledger`
 */
const fs = require('fs');
const path = require('path');
const { db } = require('../src/db');
const { generate } = require('../src/lib/ids');

async function importAll() {
  const jsonPath = path.join(__dirname, '..', 'data', 'all_pharmacy_invoices.json');
  if (!fs.existsSync(jsonPath)) {
    throw new Error('Data file not found: ' + jsonPath);
  }
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  console.log(`Loaded ${data.length} invoices to import.`);

  const PHARMACIST_USER_ID = 6; // Suresh Pharmacist (PHR01)

  let totalDrugsCreated = 0;
  let totalDrugsUpdated = 0;
  let totalBatchesCreated = 0;
  let totalPurchasesCreated = 0;
  let totalLedgerEntries = 0;

  for (const inv of data) {
    const s = inv.supplier;
    const p = inv.purchase;
    const items = inv.items;

    console.log(`\n======================================================`);
    console.log(`Processing ${s.name} - Inv #${p.invoice_no}`);

    // 1. Ensure supplier exists
    let supplier = db.prepare('SELECT * FROM suppliers WHERE name = ? OR code = ?').get(s.name, s.code);
    let supplierId;
    if (supplier) {
      db.prepare(`
        UPDATE suppliers
           SET address = COALESCE(?, address),
               phone = COALESCE(?, phone),
               gstin = COALESCE(?, gstin),
               dl_number = COALESCE(?, dl_number),
               active = 1
         WHERE id = ?
      `).run(s.address, s.phone, s.gstin, s.dl_number, supplier.id);
      supplierId = supplier.id;
      console.log(`Updated supplier: ${s.name} (ID: ${supplierId})`);
    } else {
      const res = db.prepare(`
        INSERT INTO suppliers (code, name, contact_person, phone, address, gstin, dl_number, credit_days, active, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())
      `).run(s.code, s.name, s.contact_person, s.phone, s.address, s.gstin, s.dl_number, s.credit_days);
      supplierId = res.lastInsertRowid;
      console.log(`Created supplier: ${s.name} (ID: ${supplierId})`);
    }

    // 2. Create Goods Received Note in stock_purchases
    const grnNo = generate('grn');
    const pRes = db.prepare(`
      INSERT INTO stock_purchases (grn_no, supplier_id, invoice_no, invoice_date, received_at,
                                   gross, discount, tax, net, paid, status, notes, created_by)
      VALUES (?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      grnNo,
      supplierId,
      p.invoice_no,
      p.invoice_date,
      p.gross,
      p.discount,
      p.tax,
      p.net,
      p.paid || 0,
      p.status || 'received',
      p.notes,
      PHARMACIST_USER_ID
    );
    const purchaseId = pRes.lastInsertRowid;
    totalPurchasesCreated++;
    console.log(`Created Purchase GRN: ${grnNo} (ID: ${purchaseId}) | Net: ₹${p.net}`);

    // 3. Process each line item
    for (const it of items) {
      // Find or create drug
      let drug = db.prepare('SELECT * FROM drugs WHERE code = ? OR name = ?').get(it.code, it.name);
      let drugId;

      if (!drug) {
        const drugBarcode = generate('drugBarcode');
        const dRes = db.prepare(`
          INSERT INTO drugs (code, name, generic_name, form, strength, manufacturer, hsn,
                             tax_pct, mrp, purchase_price, unit_rate, reorder_level, schedule_type,
                             barcode, active, category, pack_size)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, 1, ?, ?)
        `).run(
          it.code,
          it.name,
          it.generic || it.name,
          it.form || 'tablet',
          it.strength || '',
          it.mfr || s.name,
          it.hsn || '3004',
          it.gst || 5,
          it.mrp || 0,
          it.rate || 0,
          it.mrp || 0,
          it.schedule || 'OTC',
          drugBarcode,
          it.category || 'General',
          it.pack || '1S'
        );
        drugId = dRes.lastInsertRowid;
        totalDrugsCreated++;
      } else {
        drugId = drug.id;
        db.prepare(`
          UPDATE drugs
             SET manufacturer = COALESCE(?, manufacturer),
                 hsn = COALESCE(?, hsn),
                 pack_size = COALESCE(?, pack_size),
                 category = COALESCE(?, category),
                 schedule_type = COALESCE(?, schedule_type),
                 tax_pct = ?,
                 mrp = ?,
                 purchase_price = ?,
                 active = 1
           WHERE id = ?
        `).run(
          it.mfr || s.name,
          it.hsn || drug.hsn,
          it.pack || drug.pack_size,
          it.category || drug.category,
          it.schedule || drug.schedule_type,
          it.gst || drug.tax_pct,
          it.mrp,
          it.rate,
          drugId
        );
        if (!drug.barcode) {
          db.prepare('UPDATE drugs SET barcode = ? WHERE id = ?').run(generate('drugBarcode'), drugId);
        }
        totalDrugsUpdated++;
      }

      // Create / top up batch in drug_batches
      const totalQty = Number(it.qty) + Number(it.free || 0);
      let batch = db.prepare('SELECT * FROM drug_batches WHERE drug_id = ? AND batch_no = ?').get(drugId, it.batch);
      let batchId;

      if (!batch) {
        const batchBarcode = generate('batchBarcode');
        const bRes = db.prepare(`
          INSERT INTO drug_batches (drug_id, batch_no, expiry_date, qty_received, qty_available,
                                    mrp, purchase_price, supplier, barcode, received_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())
        `).run(
          drugId,
          it.batch,
          it.exp,
          totalQty,
          totalQty,
          it.mrp,
          it.rate,
          s.name,
          batchBarcode
        );
        batchId = bRes.lastInsertRowid;
        totalBatchesCreated++;
      } else {
        batchId = batch.id;
        db.prepare(`
          UPDATE drug_batches
             SET qty_received = qty_received + ?,
                 qty_available = qty_available + ?,
                 mrp = ?,
                 purchase_price = ?,
                 expiry_date = ?,
                 supplier = COALESCE(?, supplier)
           WHERE id = ?
        `).run(totalQty, totalQty, it.mrp, it.rate, it.exp, s.name, batchId);
      }

      // Insert purchase item line
      db.prepare(`
        INSERT INTO stock_purchase_items (purchase_id, drug_id, batch_id, batch_no, expiry_date,
                                          qty, free_qty, purchase_price, mrp, tax_pct, discount_pct, amount)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        purchaseId,
        drugId,
        batchId,
        it.batch,
        it.exp,
        it.qty,
        it.free || 0,
        it.rate,
        it.mrp,
        it.gst || 5,
        it.disc || 0,
        it.amount
      );

      // Post movement into stock_ledger
      const currentStock = db.prepare(`
        SELECT COALESCE(SUM(qty_available), 0) AS on_hand FROM drug_batches WHERE drug_id = ?
      `).get(drugId).on_hand;

      db.prepare(`
        INSERT INTO stock_ledger (drug_id, batch_id, txn_type, qty_delta, balance_after,
                                  ref_type, ref_id, notes, created_by, created_at, credit_amount)
        VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?, ?, NOW(), ?)
      `).run(
        drugId,
        batchId,
        totalQty,
        currentStock,
        purchaseId,
        `GRN ${grnNo} — ${s.name} (Batch ${it.batch})`,
        PHARMACIST_USER_ID,
        it.amount
      );
      totalLedgerEntries++;
    }
  }

  console.log(`\n======================================================`);
  console.log(`PHARMACY IMPORT SUMMARY:`);
  console.log(`- Purchases (GRNs) Created: ${totalPurchasesCreated}`);
  console.log(`- New Drugs Created: ${totalDrugsCreated}`);
  console.log(`- Existing Drugs Updated: ${totalDrugsUpdated}`);
  console.log(`- Batches Created: ${totalBatchesCreated}`);
  console.log(`- Stock Ledger Entries: ${totalLedgerEntries}`);
  console.log(`======================================================`);
}

importAll()
  .then(() => {
    console.log('Pharmacy import completed successfully!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Import failed:', err);
    process.exit(1);
  });
