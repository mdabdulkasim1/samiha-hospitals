const path = require('path');
const { db } = require(path.resolve(__dirname, '../src/db'));

for (let id = 9; id <= 13; id++) {
  const p = db.prepare('SELECT p.*, s.name as supplier FROM stock_purchases p JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?').get(id);
  const items = db.prepare("SELECT i.*, COALESCE(i.mfr, d.mfr, b.mfr, '') AS mfr, d.name AS drug_name, d.hsn, b.barcode FROM stock_purchase_items i JOIN drugs d ON d.id = i.drug_id LEFT JOIN drug_batches b ON b.id = i.batch_id WHERE i.purchase_id = ?").all(id);
  console.log(`Purchase ${id}: ${p.supplier} | Inv ${p.invoice_no} | Net: ₹${p.net} | Lines: ${items.length}`);
  const missingMfr = items.filter(it => !it.mfr);
  const missingHsn = items.filter(it => !it.hsn);
  const missingBarcode = items.filter(it => !it.barcode);
  console.log(`  - Missing MFR: ${missingMfr.length}, Missing HSN: ${missingHsn.length}, Missing Barcode: ${missingBarcode.length}`);
}
