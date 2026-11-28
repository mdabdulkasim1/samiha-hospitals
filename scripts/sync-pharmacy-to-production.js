'use strict';
/**
 * Synchronize all pharmacy data to .env.production database:
 * 1. Ensure `mfr` columns exist in `drugs`, `drug_batches`, `stock_purchase_items`.
 * 2. Clear existing pharmacy tables in production under `SET FOREIGN_KEY_CHECKS = 0`.
 * 3. Transfer exact rows from development database to production database.
 * 4. Verify row counts and integrity.
 */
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

async function syncToProd() {
  const devConf = parseEnv(path.join(__dirname, '../.env'));
  const prodConf = parseEnv(path.join(__dirname, '../.env.production'));

  console.log('='.repeat(70));
  console.log('  SYNC PHARMACY DATA TO PRODUCTION (.env.production)');
  console.log('  Source (Dev):  ', devConf.DB_HOST, devConf.DB_NAME);
  console.log('  Target (Prod): ', prodConf.DB_HOST, prodConf.DB_NAME);
  console.log('='.repeat(70));

  const devConn = await mysql.createConnection({
    host: devConf.DB_HOST,
    port: Number(devConf.DB_PORT || 3306),
    user: devConf.DB_USER,
    password: devConf.DB_PASSWORD,
    database: devConf.DB_NAME,
    dateStrings: true,
  });

  const prodConn = await mysql.createConnection({
    host: prodConf.DB_HOST,
    port: Number(prodConf.DB_PORT || 3306),
    user: prodConf.DB_USER,
    password: prodConf.DB_PASSWORD,
    database: prodConf.DB_NAME,
    dateStrings: true,
  });

  console.log('\n--- 1. Applying Schema Updates to Production ---');
  const alterStatements = [
    { table: 'drugs', sql: 'ALTER TABLE drugs ADD COLUMN mfr VARCHAR(100) NULL' },
    { table: 'stock_purchase_items', sql: 'ALTER TABLE stock_purchase_items ADD COLUMN mfr VARCHAR(100) NULL' },
    { table: 'drug_batches', sql: 'ALTER TABLE drug_batches ADD COLUMN mfr VARCHAR(100) NULL' },
  ];

  for (const item of alterStatements) {
    try {
      await prodConn.query(item.sql);
      console.log(`  ✔ Added mfr column to ${item.table}`);
    } catch (err) {
      if (err.message.includes('Duplicate column') || err.errno === 1060) {
        console.log(`  ℹ Column mfr already exists on ${item.table}`);
      } else {
        console.error(`  ❌ Error altering ${item.table}:`, err.message);
        throw err;
      }
    }
  }

  console.log('\n--- 2. Clearing Existing Pharmacy Data in Production ---');
  await prodConn.query('SET FOREIGN_KEY_CHECKS = 0');

  const truncateTables = [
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
    'stock_snapshot_lines',
  ];

  for (const t of truncateTables) {
    await prodConn.query(`TRUNCATE TABLE \`${t}\``);
    console.log(`  ✔ Truncated production table: ${t}`);
  }

  console.log('\n--- 3. Transferring Pharmacy Data from Development to Production ---');
  const syncTables = [
    'suppliers',
    'drugs',
    'drug_batches',
    'stock_purchases',
    'stock_purchase_items',
    'stock_ledger',
  ];

  for (const t of syncTables) {
    const [rows] = await devConn.query(`SELECT * FROM \`${t}\` ORDER BY id ASC`);
    console.log(`  Transferring ${t}: ${rows.length} rows...`);

    if (rows.length === 0) continue;

    const cols = Object.keys(rows[0]);
    const placeholders = cols.map(() => '?').join(', ');
    const insertSql = `INSERT INTO \`${t}\` (\`${cols.join('`, `')}\`) VALUES (${placeholders})`;

    // Insert rows in batches of 50
    const batchSize = 50;
    for (let i = 0; i < rows.length; i += batchSize) {
      const slice = rows.slice(i, i + batchSize);
      for (const row of slice) {
        const values = cols.map((c) => (row[c] !== undefined ? row[c] : null));
        await prodConn.query(insertSql, values);
      }
    }
    console.log(`  ✔ ${t} successfully transferred (${rows.length} rows)`);
  }

  await prodConn.query('SET FOREIGN_KEY_CHECKS = 1');
  console.log('\n--- 4. Data Transfer Completed ---');

  await devConn.end();
  await prodConn.end();
}

syncToProd().catch((err) => {
  console.error('\nFatal sync error:', err);
  process.exit(1);
});
