'use strict';
/**
 * Remove all old/dummy pharmacy data and keep ONLY the uploaded invoice data:
 * - 6 Suppliers (Peacelife, KMS Surgical, Sri Nataraja, Seetha, Sri Guhan, Kumaran)
 * - 7 Purchases (Invoices: 329, 22828, KSM26099022, A017986, A098064, A098066, KUN 49199)
 * - 132 Items across distinct Medicines & Consumables in `drugs`
 * - Exact uppercase invoice names for products
 * - Exact MFR codes stored in dedicated `mfr` column and populated everywhere
 * - Batches in `drug_batches` with barcodes, MRP, Rates, MFR and Expiry dates
 * - Stock Ledger purchase entries
 */
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');
const config = require('../src/config');
const { generate } = require('../src/lib/ids');

async function cleanAndImport() {
  console.log('='.repeat(70));
  console.log('CLEANING ALL OLD PHARMACY DATA & POPULATING ONLY FROM INVOICES');
  console.log('='.repeat(70));

  const conn = await mysql.createConnection({
    host: config.mysql ? config.mysql.host : 'localhost',
    user: config.mysql ? config.mysql.user : 'root',
    password: config.mysql ? config.mysql.password : '',
    database: config.mysql ? config.mysql.database : 'samiha-polyclinic',
  });

  // Ensure mfr column exists in relevant tables
  try {
    await conn.query("ALTER TABLE drugs ADD COLUMN mfr VARCHAR(100) NULL");
  } catch (e) { /* ignore if already exists */ }
  try {
    await conn.query("ALTER TABLE stock_purchase_items ADD COLUMN mfr VARCHAR(100) NULL");
  } catch (e) { /* ignore if already exists */ }
  try {
    await conn.query("ALTER TABLE drug_batches ADD COLUMN mfr VARCHAR(100) NULL");
  } catch (e) { /* ignore if already exists */ }

  await conn.query('SET FOREIGN_KEY_CHECKS = 0');

  // Truncate pharmacy tables
  const tables = [
    'pharmacy_sale_items',
    'pharmacy_sales',
    'stock_purchase_items',
    'stock_purchases',
    'stock_ledger',
    'drug_batches',
    'drugs',
    'suppliers',
    'stock_takes',
    'stock_take_items',
    'stock_snapshots',
    'stock_snapshot_lines'
  ];

  for (const t of tables) {
    await conn.query(`TRUNCATE TABLE \`${t}\``);
    console.log(`[✓] Truncated table: ${t}`);
  }

  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  // Load the structured invoices data
  const jsonPath = path.join(__dirname, '..', 'data', 'all_pharmacy_invoices.json');
  const invoices = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  console.log(`\nLoaded ${invoices.length} invoices to import.`);

  const PHARMACIST_USER_ID = 6; // Suresh Pharmacist (PHR01)
  const supplierIdMap = new Map(); // code/name -> id
  const drugIdMap = new Map(); // code/name -> id

  let totalPurchases = 0;
  let totalDrugs = 0;
  let totalBatches = 0;
  let totalLedger = 0;

  for (const inv of invoices) {
    const s = inv.supplier;
    const p = inv.purchase;
    const items = inv.items;

    // 1. Supplier
    let supplierId = supplierIdMap.get(s.code) || supplierIdMap.get(s.name);
    if (!supplierId) {
      const [sRes] = await conn.query(
        `INSERT INTO suppliers (code, name, contact_person, phone, address, gstin, dl_number, credit_days, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())`,
        [s.code, s.name, s.contact_person, s.phone, s.address, s.gstin, s.dl_number, s.credit_days]
      );
      supplierId = sRes.insertId;
      supplierIdMap.set(s.code, supplierId);
      supplierIdMap.set(s.name, supplierId);
      console.log(`[✓] Created Supplier: ${s.name} (ID: ${supplierId})`);
    }

    // 2. Purchase Header
    const grnNo = generate('grn');
    const [pRes] = await conn.query(
      `INSERT INTO stock_purchases (grn_no, supplier_id, invoice_no, invoice_date, received_at,
                                   gross, discount, tax, net, paid, status, notes, created_by)
       VALUES (?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?)`,
      [grnNo, supplierId, p.invoice_no, p.invoice_date, p.gross, p.discount, p.tax, p.net, p.paid || 0, p.status || 'received', p.notes, PHARMACIST_USER_ID]
    );
    const purchaseId = pRes.insertId;
    totalPurchases++;
    console.log(`[✓] Created Purchase: ${grnNo} | Inv #${p.invoice_no} | Net: ₹${p.net}`);

    // 3. Purchase Items
    for (const it of items) {
      // Drug master
      let drugId = drugIdMap.get(it.code) || drugIdMap.get(it.name);
      if (!drugId) {
        const drugBarcode = generate('drugBarcode');
        const [dRes] = await conn.query(
          `INSERT INTO drugs (code, name, generic_name, form, strength, mfr, manufacturer, hsn,
                             tax_pct, mrp, purchase_price, unit_rate, reorder_level, schedule_type,
                             barcode, active, category, pack_size)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, 1, ?, ?)`,
          [
            it.code,
            it.name,
            it.generic || it.name,
            it.form || 'tablet',
            it.strength || '',
            it.mfr || '',
            it.manufacturer || it.mfr || s.name,
            it.hsn || '3004',
            it.gst || 5,
            it.mrp || 0,
            it.rate || 0,
            it.mrp || 0,
            it.schedule || 'OTC',
            drugBarcode,
            it.category || 'General',
            it.pack || '1S'
          ]
        );
        drugId = dRes.insertId;
        drugIdMap.set(it.code, drugId);
        drugIdMap.set(it.name, drugId);
        totalDrugs++;
      } else {
        await conn.query(
          `UPDATE drugs
              SET mrp = ?, purchase_price = ?, tax_pct = ?, mfr = ?, manufacturer = ?, active = 1
            WHERE id = ?`,
          [it.mrp, it.rate, it.gst || 5, it.mfr || '', it.manufacturer || it.mfr || s.name, drugId]
        );
      }

      // Batch
      const totalQty = Number(it.qty) + Number(it.free || 0);
      const [existingBatches] = await conn.query(
        'SELECT id, qty_available FROM drug_batches WHERE drug_id = ? AND batch_no = ?',
        [drugId, it.batch]
      );

      let batchId;
      if (existingBatches.length > 0) {
        batchId = existingBatches[0].id;
        await conn.query(
          `UPDATE drug_batches
              SET qty_received = qty_received + ?,
                  qty_available = qty_available + ?,
                  mrp = ?,
                  purchase_price = ?,
                  expiry_date = ?,
                  supplier = ?,
                  mfr = ?
            WHERE id = ?`,
          [totalQty, totalQty, it.mrp, it.rate, it.exp, s.name, it.mfr || '', batchId]
        );
      } else {
        const batchBarcode = generate('batchBarcode');
        const [bRes] = await conn.query(
          `INSERT INTO drug_batches (drug_id, batch_no, expiry_date, qty_received, qty_available,
                                    mrp, purchase_price, supplier, mfr, barcode, received_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [drugId, it.batch, it.exp, totalQty, totalQty, it.mrp, it.rate, s.name, it.mfr || '', batchBarcode]
        );
        batchId = bRes.insertId;
        totalBatches++;
      }

      // Purchase item line
      await conn.query(
        `INSERT INTO stock_purchase_items (purchase_id, drug_id, batch_id, batch_no, expiry_date,
                                          qty, free_qty, purchase_price, mrp, tax_pct, discount_pct, amount, mfr)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [purchaseId, drugId, batchId, it.batch, it.exp, it.qty, it.free || 0, it.rate, it.mrp, it.gst || 5, it.disc || 0, it.amount, it.mfr || '']
      );

      // Stock Ledger
      const [[onHandRow]] = await conn.query(
        'SELECT COALESCE(SUM(qty_available), 0) AS on_hand FROM drug_batches WHERE drug_id = ?',
        [drugId]
      );
      await conn.query(
        `INSERT INTO stock_ledger (drug_id, batch_id, txn_type, qty_delta, balance_after,
                                  ref_type, ref_id, notes, created_by, created_at, credit_amount)
         VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?, ?, NOW(), ?)`,
        [drugId, batchId, totalQty, onHandRow.on_hand, purchaseId, `GRN ${grnNo} — ${s.name} (Batch ${it.batch})`, PHARMACIST_USER_ID, it.amount]
      );
      totalLedger++;
    }
  }

  console.log('\n' + '='.repeat(70));
  console.log('RESET & RE-IMPORT SUMMARY:');
  console.log(`- Active Suppliers: ${supplierIdMap.size / 2} (Only the 6 invoice suppliers)`);
  console.log(`- Purchases Created: ${totalPurchases} (7 Invoices)`);
  console.log(`- Medicines / Drugs in Formulary: ${totalDrugs} (Only from invoices, exact uppercase names)`);
  console.log(`- Batches Created: ${totalBatches}`);
  console.log(`- Stock Ledger Entries: ${totalLedger}`);
  console.log('='.repeat(70));

  await conn.end();
}

cleanAndImport()
  .then(() => {
    console.log('Clean import finished successfully!');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Error during clean import:', err);
    process.exit(1);
  });
