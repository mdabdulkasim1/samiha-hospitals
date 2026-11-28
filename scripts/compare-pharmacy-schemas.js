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

async function compare() {
  const devConf = parseEnv(path.join(__dirname, '../.env'));
  const prodConf = parseEnv(path.join(__dirname, '../.env.production'));

  const devConn = await mysql.createConnection({
    host: devConf.DB_HOST,
    port: Number(devConf.DB_PORT || 3306),
    user: devConf.DB_USER,
    password: devConf.DB_PASSWORD,
    database: devConf.DB_NAME,
  });

  const prodConn = await mysql.createConnection({
    host: prodConf.DB_HOST,
    port: Number(prodConf.DB_PORT || 3306),
    user: prodConf.DB_USER,
    password: prodConf.DB_PASSWORD,
    database: prodConf.DB_NAME,
  });

  const tables = ['suppliers', 'drugs', 'drug_batches', 'stock_purchases', 'stock_purchase_items', 'stock_ledger'];

  for (const t of tables) {
    const [devCols] = await devConn.query(
      'SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
      [devConf.DB_NAME, t]
    );
    const [prodCols] = await prodConn.query(
      'SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
      [prodConf.DB_NAME, t]
    );

    const devMap = new Map(devCols.map((c) => [c.COLUMN_NAME, c]));
    const prodMap = new Map(prodCols.map((c) => [c.COLUMN_NAME, c]));

    const missingInProd = [];
    for (const [col, meta] of devMap.entries()) {
      if (!prodMap.has(col)) {
        missingInProd.push({ col, type: meta.COLUMN_TYPE, nullable: meta.IS_NULLABLE });
      }
    }

    if (missingInProd.length > 0) {
      console.log(`Table ${t} - Missing in Production:`, missingInProd);
    } else {
      console.log(`Table ${t} - All dev columns exist in production.`);
    }
  }

  await devConn.end();
  await prodConn.end();
}

compare().catch(console.error);
