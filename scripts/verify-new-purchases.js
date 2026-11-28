const path = require('path');
const { db } = require(path.resolve(__dirname, '../src/db'));

const purchases = db.prepare(`
  SELECT sp.id, sp.grn_no, s.name as supplier, sp.invoice_no, sp.invoice_date,
         sp.gross, sp.tax, sp.net, sp.paid, sp.status, COUNT(spi.id) as line_count
    FROM stock_purchases sp
    JOIN suppliers s ON s.id = sp.supplier_id
    LEFT JOIN stock_purchase_items spi ON spi.purchase_id = sp.id
   GROUP BY sp.id
   ORDER BY sp.id DESC
`).all();

console.log('ALL 12 PURCHASES:');
console.table(purchases);

const sampleItems = db.prepare(`
  SELECT spi.purchase_id, spi.batch_no, d.name as drug_name, spi.mfr, spi.qty, spi.free_qty, spi.purchase_price, spi.mrp, spi.amount
    FROM stock_purchase_items spi
    JOIN drugs d ON d.id = spi.drug_id
   WHERE spi.purchase_id >= 9
   ORDER BY spi.id ASC
   LIMIT 20
`).all();

console.log('\nSAMPLE NEW PURCHASE ITEMS:');
console.table(sampleItems);
