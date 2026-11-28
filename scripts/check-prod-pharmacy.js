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

async function check() {
  const conf = parseEnv(path.join(__dirname, '../.env.production'));
  console.log(`Connecting to Production DB at ${conf.DB_HOST}:${conf.DB_PORT || 3306} (${conf.DB_NAME})...`);

  const conn = await mysql.createConnection({
    host: conf.DB_HOST,
    port: Number(conf.DB_PORT || 3306),
    user: conf.DB_USER,
    password: conf.DB_PASSWORD,
    database: conf.DB_NAME,
    dateStrings: true,
  });

  console.log('✔ Connected to Production DB!');

  const tables = [
    'suppliers',
    'drugs',
    'drug_batches',
    'stock_purchases',
    'stock_purchase_items',
    'stock_ledger',
    'stock_takes',
    'stock_take_items',
    'stock_snapshots',
    'stock_snapshot_lines',
    'pharmacy_sales',
    'pharmacy_sale_items',
  ];

  console.log('\n--- Current Production Table Row Counts ---');
  for (const t of tables) {
    try {
      const [rows] = await conn.query(`SELECT COUNT(*) as c FROM \`${t}\``);
      console.log(`  ${t.padEnd(24)}: ${rows[0].c}`);
    } catch (err) {
      console.log(`  ${t.padEnd(24)}: ERROR (${err.message})`);
    }
  }

  const [cols] = await conn.query(
    `SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND COLUMN_NAME = 'mfr'`,
    [conf.DB_NAME]
  );
  console.log('\n--- Production Tables with `mfr` Column ---');
  if (cols.length === 0) {
    console.log('  None. (`mfr` column needs to be added)');
  } else {
    for (const c of cols) {
      console.log(`  ${c.TABLE_NAME}.${c.COLUMN_NAME} (${c.DATA_TYPE})`);
    }
  }

  await conn.end();
}

check().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
