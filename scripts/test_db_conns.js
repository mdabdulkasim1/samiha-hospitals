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

async function testConnections() {
  const localEnv = parseEnv(path.join(__dirname, '../.env'));
  const prodEnv = parseEnv(path.join(__dirname, '../.env.production'));

  console.log('--- Connecting to Local DB ---');
  const localConn = await mysql.createConnection({
    host: localEnv.DB_HOST || 'localhost',
    port: parseInt(localEnv.DB_PORT || '3306'),
    user: localEnv.DB_USER || 'root',
    password: localEnv.DB_PASSWORD || '',
    database: localEnv.DB_NAME || 'samiha-polyclinic',
  });
  console.log('Local DB connected successfully!');

  console.log('--- Connecting to Prod DB ---');
  const prodConn = await mysql.createConnection({
    host: prodEnv.DB_HOST,
    port: parseInt(prodEnv.DB_PORT || '3306'),
    user: prodEnv.DB_USER,
    password: prodEnv.DB_PASSWORD,
    database: prodEnv.DB_NAME,
  });
  console.log('Prod DB connected successfully!');

  const [localDrugs] = await localConn.query('SELECT count(*) as c FROM drugs');
  const [prodDrugs] = await prodConn.query('SELECT count(*) as c FROM drugs');
  console.log(`Local drugs count: ${localDrugs[0].c}, Prod drugs count: ${prodDrugs[0].c}`);

  await localConn.end();
  await prodConn.end();
}

testConnections().catch(console.error);
