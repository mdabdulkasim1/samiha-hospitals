'use strict';
const fs = require('fs');
const mysql = require('mysql2/promise');

function parseEnv(filepath) {
  const content = fs.readFileSync(filepath, 'utf8');
  const conf = {};
  for (const line of content.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m) conf[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return conf;
}

async function check() {
  const p = parseEnv('.env.production');
  const conn = await mysql.createConnection({
    host: p.DB_HOST,
    user: p.DB_USER,
    password: p.DB_PASSWORD,
    database: p.DB_NAME,
  });
  const [rows] = await conn.query('SELECT `key`, value FROM settings WHERE `key` = "access.hidden"');
  console.log('Prod access.hidden:', rows);
  await conn.end();
}
check().catch(console.error);
