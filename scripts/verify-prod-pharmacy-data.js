'use strict';
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

function parseEnv(filepath) {
  const content = fs.readFileSync(filepath, 'utf8');
  const conf = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) {
      conf[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return conf;
}

async function verifyProd() {
  const conf = parseEnv(path.join(__dirname, '../.env.production'));
  console.log('='.repeat(70));
  console.log(`  VERIFYING PRODUCTION PHARMACY DATA (.env.production)`);
  console.log(`  Database: ${conf.DB_NAME} on ${conf.DB_HOST}:${conf.DB_PORT || 3306}`);
  console.log('='.repeat(70));

  const conn = await mysql.createConnection({
    host: conf.DB_HOST,
    port: Number(conf.DB_PORT || 3306),
    user: conf.DB_USER,
    password: conf.DB_PASSWORD,
    database: conf.DB_NAME,
    dateStrings: true,
  });

  let allPassed = true;
  function assert(cond, passMsg, failMsg) {
    if (cond) {
      console.log(`  ✔ PASS: ${passMsg}`);
    } else {
      console.error(`  ❌ FAIL: ${failMsg}`);
      allPassed = false;
    }
  }

  // 1. Table Counts Check
  console.log('\n1. Checking Table Row Counts:');
  const expectedCounts = {
    suppliers: 6,
    drugs: 129,
    drug_batches: 131,
    stock_purchases: 7,
    stock_purchase_items: 132,
    stock_ledger: 132,
  };

  for (const [table, expected] of Object.entries(expectedCounts)) {
    const [rows] = await conn.query(`SELECT COUNT(*) as c FROM \`${table}\``);
    const count = Number(rows[0].c);
    assert(count === expected, `${table} count is ${count} (expected ${expected})`, `${table} count is ${count} but expected ${expected}`);
  }

  // 2. Suppliers Check
  console.log('\n2. Checking Suppliers:');
  const [suppliers] = await conn.query('SELECT id, code, name, phone, gstin, active FROM suppliers ORDER BY id');
  console.table(suppliers);
  assert(suppliers.length === 6, 'All 6 invoice suppliers present', 'Suppliers count mismatch');

  // 3. Purchases Check
  console.log('\n3. Checking Purchases & Totals:');
  const [purchases] = await conn.query(`
    SELECT p.id, p.grn_no, s.name as supplier, p.invoice_no, p.invoice_date, p.gross, p.discount, p.tax, p.net, p.paid, (p.net - p.paid) as outstanding, p.status
      FROM stock_purchases p
      JOIN suppliers s ON s.id = p.supplier_id
     ORDER BY p.id
  `);
  console.table(purchases);

  const [totals] = await conn.query(`
    SELECT ROUND(SUM(net), 2) as total_net, ROUND(SUM(paid), 2) as total_paid, ROUND(SUM(net - paid), 2) as total_outstanding
      FROM stock_purchases
  `);
  console.log('Purchase Totals:', totals[0]);
  assert(Number(totals[0].total_net) === 80034.19, `Total Net is ₹${totals[0].total_net} (expected ₹80,034.19)`, `Total Net ₹${totals[0].total_net} mismatch`);
  assert(Number(totals[0].total_paid) === 57531.00, `Total Paid is ₹${totals[0].total_paid} (expected ₹57,531.00)`, `Total Paid mismatch`);
  assert(Number(totals[0].total_outstanding) === 22503.19, `Total Outstanding is ₹${totals[0].total_outstanding} (expected ₹22,503.19)`, `Total Outstanding mismatch`);

  // 4. Batch Corrections Check
  console.log('\n4. Checking Specific Corrections:');
  // AFTTL2602
  const [b2602] = await conn.query("SELECT b.*, d.name as drug_name FROM drug_batches b JOIN drugs d ON d.id = b.drug_id WHERE b.batch_no = 'AFTTL2602'");
  assert(b2602.length > 0 && b2602[0].batch_no === 'AFTTL2602', `Batch AFTTL2602 exists for ${b2602[0]?.drug_name}`, 'Batch AFTTL2602 not found');

  // AFTTL2603
  const [b2603] = await conn.query("SELECT b.*, d.name as drug_name FROM drug_batches b JOIN drugs d ON d.id = b.drug_id WHERE b.batch_no = 'AFTTL2603'");
  assert(b2603.length > 0 && b2603[0].batch_no === 'AFTTL2603', `Batch AFTTL2603 exists for ${b2603[0]?.drug_name}`, 'Batch AFTTL2603 not found');

  // UIAAP006
  const [buiaap] = await conn.query("SELECT b.*, d.name as drug_name FROM drug_batches b JOIN drugs d ON d.id = b.drug_id WHERE b.batch_no = 'UIAAP006'");
  assert(buiaap.length > 0 && buiaap[0].batch_no === 'UIAAP006', `Batch UIAAP006 exists for ${buiaap[0]?.drug_name}`, 'Batch UIAAP006 not found');

  // SYSRON NCR 15
  const [sysron] = await conn.query("SELECT * FROM drugs WHERE name = 'SYSRON NCR 15'");
  assert(sysron.length > 0 && sysron[0].name === 'SYSRON NCR 15', `Medicine name correctly set to SYSRON NCR 15 (MFR: ${sysron[0]?.mfr})`, 'SYSRON NCR 15 not found');

  // EVAZEAL 200SR TABS (qty 5 + 5 free)
  const [evazeal] = await conn.query(`
    SELECT i.*, d.name as drug_name FROM stock_purchase_items i
      JOIN drugs d ON d.id = i.drug_id
     WHERE d.name = 'EVAZEAL 200SR TABS'
  `);
  assert(evazeal.length > 0 && Number(evazeal[0].qty) === 5 && Number(evazeal[0].free_qty) === 5,
    `EVAZEAL 200SR TABS quantity is ${evazeal[0]?.qty} + ${evazeal[0]?.free_qty} free`,
    'EVAZEAL 200SR TABS quantity mismatch'
  );

  // 5. MFR Column Check
  console.log('\n5. Checking MFR Column Values in Production:');
  const [mfrDrugs] = await conn.query("SELECT COUNT(*) as c FROM drugs WHERE mfr IS NOT NULL AND mfr != ''");
  const [mfrBatches] = await conn.query("SELECT COUNT(*) as c FROM drug_batches WHERE mfr IS NOT NULL AND mfr != ''");
  const [mfrItems] = await conn.query("SELECT COUNT(*) as c FROM stock_purchase_items WHERE mfr IS NOT NULL AND mfr != ''");

  assert(Number(mfrDrugs[0].c) === 129, `All 129 drugs have MFR column populated in production`, `Only ${mfrDrugs[0].c} drugs have MFR`);
  assert(Number(mfrBatches[0].c) === 131, `All 131 drug batches have MFR column populated in production`, `Only ${mfrBatches[0].c} batches have MFR`);
  assert(Number(mfrItems[0].c) === 132, `All 132 purchase items have MFR column populated in production`, `Only ${mfrItems[0].c} items have MFR`);

  // 6. Stock Quantities Check
  const [stockSum] = await conn.query("SELECT SUM(qty_available) as total_stock FROM drug_batches");
  console.log('\n6. Total Available Stock:', stockSum[0].total_stock, 'units');
  assert(Number(stockSum[0].total_stock) === 3447, `Total stock on hand is 3,447 units across 129 medicines`, `Total stock mismatch: ${stockSum[0].total_stock}`);

  await conn.end();

  console.log('='.repeat(70));
  if (allPassed) {
    console.log('✔ ALL PRODUCTION PHARMACY DATA AUDITS PASSED WITH 100% ACCURACY!');
  } else {
    console.error('❌ SOME AUDITS FAILED!');
    process.exit(1);
  }
  console.log('='.repeat(70));
}

verifyProd().catch((err) => {
  console.error('Fatal verification error:', err);
  process.exit(1);
});
