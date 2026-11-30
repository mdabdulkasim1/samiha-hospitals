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

async function checkQueries() {
  const localEnv = parseEnv(path.join(__dirname, '../.env'));
  const conn = await mysql.createConnection({
    host: localEnv.DB_HOST || 'localhost',
    port: parseInt(localEnv.DB_PORT || '3306'),
    user: localEnv.DB_USER || 'root',
    password: localEnv.DB_PASSWORD || '',
    database: localEnv.DB_NAME || 'samiha-polyclinic',
  });

  const queries = [
    'RAB%', 'JAS%', 'REGEST%', 'SYSRON%', 'CYCLO%', 'CYST%', 'DERMA%', 'FYLO%',
    'TELM%', 'VOGLI%', 'URID%', 'UTID%', 'VH%', 'VILDA%', 'ZENT%'
  ];

  for (const q of queries) {
    const [rows] = await conn.query('SELECT id, code, name, generic_name, manufacturer FROM drugs WHERE name LIKE ?', [q]);
    console.log(`\nMatches for "${q}":`);
    for (const r of rows) {
      console.log(`  [${r.id}] code: ${r.code} | name: "${r.name}" | gen: "${r.generic_name}" | mfr: "${r.manufacturer}"`);
    }
  }

  await conn.end();
}

checkQueries().catch(console.error);
