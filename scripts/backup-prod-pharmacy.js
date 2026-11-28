'use strict';
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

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

async function backupProd() {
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

  const backupData = {
    timestamp: new Date().toISOString(),
    database: conf.DB_NAME,
    host: conf.DB_HOST,
    tables: {},
  };

  const backupDir = path.join(__dirname, '..', 'data', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const artifactDir = path.join(
    'C:',
    'Users',
    'madha',
    '.gemini',
    'antigravity',
    'brain',
    '62d696ed-9da0-4fb2-89f3-652863793ac9'
  );

  let sqlDump = `-- SAMIHA HEALTHCARE PRODUCTION (.env.production) PHARMACY BACKUP\n-- Host: ${conf.DB_HOST}\n-- Database: ${conf.DB_NAME}\n-- Timestamp: ${new Date().toISOString()}\n\n`;

  for (const t of tables) {
    try {
      const [rows] = await conn.query(`SELECT * FROM \`${t}\``);
      backupData.tables[t] = rows;
      console.log(`Backed up ${t.padEnd(24)}: ${rows.length} rows`);

      if (rows.length > 0) {
        const cols = Object.keys(rows[0]);
        sqlDump += `-- Table: ${t} (${rows.length} rows)\n`;
        for (const row of rows) {
          const vals = cols.map((c) => {
            const val = row[c];
            if (val === null || val === undefined) return 'NULL';
            if (typeof val === 'number') return val;
            return `'${String(val).replace(/'/g, "''").replace(/\\/g, '\\\\')}'`;
          });
          sqlDump += `INSERT INTO \`${t}\` (\`${cols.join('`, `')}\`) VALUES (${vals.join(', ')});\n`;
        }
        sqlDump += `\n`;
      }
    } catch (err) {
      console.warn(`Could not backup ${t}:`, err.message);
    }
  }

  const timestampStr = new Date().toISOString().replace(/[:.]/g, '-');
  const jsonFile = path.join(backupDir, `prod_pharmacy_backup_${timestampStr}.json`);
  const sqlFile = path.join(backupDir, `prod_pharmacy_backup_${timestampStr}.sql`);

  fs.writeFileSync(jsonFile, JSON.stringify(backupData, null, 2), 'utf8');
  fs.writeFileSync(sqlFile, sqlDump, 'utf8');

  // Copy to artifact directory
  const artifactJson = path.join(artifactDir, 'prod_pharmacy_backup_pre_import.json');
  const artifactSql = path.join(artifactDir, 'prod_pharmacy_backup_pre_import.sql');
  fs.writeFileSync(artifactJson, JSON.stringify(backupData, null, 2), 'utf8');
  fs.writeFileSync(artifactSql, sqlDump, 'utf8');

  console.log(`\n✔ Production Pharmacy Backup Created Successfully:`);
  console.log(`- JSON File: ${jsonFile}`);
  console.log(`- SQL File:  ${sqlFile}`);
  console.log(`- Artifact JSON: ${artifactJson}`);
  console.log(`- Artifact SQL:  ${artifactSql}`);

  await conn.end();
}

backupProd().catch((err) => {
  console.error('Fatal backup error:', err);
  process.exit(1);
});
