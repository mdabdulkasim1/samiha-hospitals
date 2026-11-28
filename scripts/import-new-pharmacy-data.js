'use strict';
/**
 * Import 5 new supplier invoices into MySQL without deleting any existing data:
 * - 3 new suppliers (DR. JAS PHARMACEUTICALS, EURO PHARMACEUTICALS, PRIME LIFE SCIENCE) + update PEACELIFE SCIENCE
 * - 101 items into `drugs` (with MFR code, HSN, MRP, rate, pack_size, drug barcode)
 * - 101 batches into `drug_batches` (with MFR code, expiry, batch barcode, quantities)
 * - 5 purchases into `stock_purchases` & `stock_purchase_items` (with MFR code)
 * - Inventory tracking into `stock_ledger`
 */
const fs = require('fs');
const path = require('path');
const { db } = require('../src/db');
const { generate } = require('../src/lib/ids');

async function importNewInvoices() {
  const jsonPath = path.join(__dirname, '..', 'data', 'new_pharmacy_invoices.json');
  if (!fs.existsSync(jsonPath)) {
    throw new Error('Data file not found: ' + jsonPath);
  }
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  console.log(`Loaded ${data.length} new invoices to import.`);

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

    // 2. Check if purchase already exists (idempotency)
    let existingPurchase = db.prepare('SELECT * FROM stock_purchases WHERE supplier_id = ? AND invoice_no = ?').get(supplierId, p.invoice_no);
    let purchaseId;
    let grnNo;

    if (existingPurchase) {
      purchaseId = existingPurchase.id;
      grnNo = existingPurchase.grn_no;
      console.log(`Purchase already exists: GRN ${grnNo} (ID: ${purchaseId})`);
    } else {
      grnNo = generate('grn');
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
      purchaseId = pRes.lastInsertRowid;
      totalPurchasesCreated++;
      console.log(`Created Purchase GRN: ${grnNo} (ID: ${purchaseId}) | Net: ₹${p.net}`);
    }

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
                             barcode, active, category, pack_size, mfr)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, 1, ?, ?, ?)
        `).run(
          it.code,
          it.name,
          it.generic || it.name,
          it.form || 'tablet',
          it.strength || '',
          it.manufacturer || s.name,
          it.hsn || '3004',
          it.gst || 5,
          it.mrp || 0,
          it.rate || 0,
          it.mrp || 0,
          it.schedule || 'OTC',
          drugBarcode,
          it.category || 'General',
          it.pack || '1S',
          it.mfr || s.code
        );
        drugId = dRes.lastInsertRowid;
        totalDrugsCreated++;
      } else {
        drugId = drug.id;
        db.prepare(`
          UPDATE drugs
             SET manufacturer = COALESCE(?, manufacturer),
                 mfr = COALESCE(?, mfr),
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
          it.manufacturer || s.name,
          it.mfr || drug.mfr,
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

      // 4. Create / top up batch in drug_batches
      const totalQty = Number(it.qty) + Number(it.free || 0);
      let batch = db.prepare('SELECT * FROM drug_batches WHERE drug_id = ? AND batch_no = ?').get(drugId, it.batch);
      let batchId;

      if (!batch) {
        const batchBarcode = generate('batchBarcode');
        const bRes = db.prepare(`
          INSERT INTO drug_batches (drug_id, batch_no, expiry_date, qty_received, qty_available,
                                    mrp, purchase_price, supplier, barcode, received_at, mfr)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
        `).run(
          drugId,
          it.batch,
          it.exp,
          totalQty,
          totalQty,
          it.mrp,
          it.rate,
          s.name,
          batchBarcode,
          it.mfr || s.code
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
                 mfr = COALESCE(?, mfr),
                 supplier = COALESCE(?, supplier)
           WHERE id = ?
        `).run(totalQty, totalQty, it.mrp, it.rate, it.exp, it.mfr || batch.mfr, s.name, batchId);
      }

      // 5. Insert purchase item line (avoid duplicate if re-run)
      const existingItem = db.prepare('SELECT id FROM stock_purchase_items WHERE purchase_id = ? AND batch_no = ?').get(purchaseId, it.batch);
      if (!existingItem) {
        db.prepare(`
          INSERT INTO stock_purchase_items (purchase_id, drug_id, batch_id, batch_no, expiry_date,
                                            qty, free_qty, purchase_price, mrp, tax_pct, discount_pct, amount, mfr)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
          it.amount,
          it.mfr || s.code
        );

        // 6. Record stock ledger entry
        const row = db.prepare('SELECT COALESCE(SUM(qty_available), 0) AS balance FROM drug_batches WHERE drug_id = ?').get(drugId);
        const balance = row ? row.balance : 0;
        db.prepare(`
          INSERT INTO stock_ledger (drug_id, batch_id, txn_type, qty_delta, balance_after, ref_type, ref_id, notes, created_by, created_at)
          VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?, ?, NOW())
        `).run(
          drugId,
          batchId,
          totalQty,
          balance,
          purchaseId,
          `GRN ${grnNo} - Inv ${p.invoice_no}`,
          PHARMACIST_USER_ID
        );
        totalLedgerEntries++;
      }
    }
  }

  console.log(`\n======================================================`);
  console.log(`IMPORT COMPLETED SUCCESSFULLY!`);
  console.log(`- New Purchases created: ${totalPurchasesCreated}`);
  console.log(`- New Drugs created:     ${totalDrugsCreated}`);
  console.log(`- Existing Drugs updated: ${totalDrugsUpdated}`);
  console.log(`- New Batches created:   ${totalBatchesCreated}`);
  console.log(`- Ledger entries added:  ${totalLedgerEntries}`);

  const totalSuppliers = db.prepare('SELECT COUNT(*) as c FROM suppliers').get().c;
  const totalPurchases = db.prepare('SELECT COUNT(*) as c FROM stock_purchases').get().c;
  const totalDrugs = db.prepare('SELECT COUNT(*) as c FROM drugs').get().c;
  const totalBatches = db.prepare('SELECT COUNT(*) as c FROM drug_batches').get().c;

  console.log(`\nDATABASE TOTALS:`);
  console.log(`- Suppliers: ${totalSuppliers}`);
  console.log(`- Purchases: ${totalPurchases}`);
  console.log(`- Drugs:     ${totalDrugs}`);
  console.log(`- Batches:   ${totalBatches}`);
}

importNewInvoices().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
