'use strict';
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

function parseEnv(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const res = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      let k = trimmed.slice(0, idx).trim();
      let v = trimmed.slice(idx + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      res[k] = v;
    }
  }
  return res;
}

async function verifyProd() {
  const prodEnv = parseEnv(path.join(__dirname, '../.env.production'));
  const conn = await mysql.createConnection({
    host: prodEnv.DB_HOST,
    port: parseInt(prodEnv.DB_PORT || '3306'),
    user: prodEnv.DB_USER,
    password: prodEnv.DB_PASSWORD,
    database: prodEnv.DB_NAME,
  });

  const checkNames = [
    'ABMOX-CV 625',
    'ACEDAY DM TAB',
    'ADN-MR',
    'AF KIT TAB',
    'BILASKA M TAB',
    'CALCIWAVE CORAL 500',
    'COMBIFLAM TAB',
    'DIXOMOX CV 625 TAB',
    'ECOSPRIN 75MG',
    'JASNAAC SP',
    'JASPAN-DSR',
    'MEECO-G',
    'NEOSPORIN POWDER',
    'TELMIWAL-H TAB',
    'VOGLIVENT MG2 TAB',
    'ZENTEL TAB'
  ];

  console.log('--- Production Database Sample Check ---');
  for (const name of checkNames) {
    const [rows] = await conn.query('SELECT id, name, combo, generic_name, mrp, purchase_price, units_per_pack FROM drugs WHERE name = ?', [name]);
    if (rows.length > 0) {
      const r = rows[0];
      console.log(`✓ [${r.id}] ${r.name}`);
      console.log(`    Combo:        "${r.combo}"`);
      console.log(`    Generic:      "${r.generic_name}"`);
      console.log(`    MRP/Cost/UPP: ₹${r.mrp} / ₹${r.purchase_price} / ${r.units_per_pack} tabs`);
    } else {
      console.log(`✗ NOT FOUND: ${name}`);
    }
  }

  // Check that no drug records were lost
  const [total] = await conn.query('SELECT count(*) as total, sum(CASE WHEN combo IS NOT NULL AND combo != "" THEN 1 ELSE 0 END) as with_combo FROM drugs');
  console.log(`\nProd DB Total Drugs: ${total[0].total}`);
  console.log(`Prod DB Drugs with Combo: ${total[0].with_combo}`);

  await conn.end();
}

verifyProd().catch(console.error);
