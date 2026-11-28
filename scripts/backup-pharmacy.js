'use strict';
const fs = require('fs');
const path = require('path');
const { db } = require('../src/db');

async function backup() {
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
    'prescriptions',
    'prescription_sheets'
  ];

  const backupData = {
    timestamp: new Date().toISOString(),
    tables: {}
  };

  const backupDir = path.join(__dirname, '..', 'data', 'backups');
  fs.mkdirSync(backupDir, { recursive: true });

  const artifactDir = path.join('C:', 'Users', 'madha', '.gemini', 'antigravity', 'brain', '62d696ed-9da0-4fb2-89f3-652863793ac9');

  let sqlDump = `-- SAMIHA POLYCLINIC & DIAGNOSTICS PHARMACY BACKUP\n-- Timestamp: ${new Date().toISOString()}\n\n`;

  for (const t of tables) {
    try {
      const rows = db.prepare(`SELECT * FROM ${t}`).all();
      backupData.tables[t] = rows;
      console.log(`Backed up ${t}: ${rows.length} rows`);

      if (rows.length > 0) {
        const cols = Object.keys(rows[0]);
        sqlDump += `-- Table: ${t} (${rows.length} rows)\n`;
        for (const row of rows) {
          const vals = cols.map(c => {
            const val = row[c];
            if (val === null || val === undefined) return 'NULL';
            if (typeof val === 'number') return val;
            return `'${String(val).replace(/'/g, "''")}'`;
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
  const jsonFile = path.join(backupDir, `pharmacy_backup_${timestampStr}.json`);
  const sqlFile = path.join(backupDir, `pharmacy_backup_${timestampStr}.sql`);

  fs.writeFileSync(jsonFile, JSON.stringify(backupData, null, 2), 'utf8');
  fs.writeFileSync(sqlFile, sqlDump, 'utf8');

  // Also copy to artifact directory
  const artifactJson = path.join(artifactDir, 'pharmacy_backup_pre_import.json');
  const artifactSql = path.join(artifactDir, 'pharmacy_backup_pre_import.sql');
  fs.writeFileSync(artifactJson, JSON.stringify(backupData, null, 2), 'utf8');
  fs.writeFileSync(artifactSql, sqlDump, 'utf8');

  console.log(`\n✔ Backup successfully created:`);
  console.log(`- JSON: ${jsonFile}`);
  console.log(`- SQL:  ${sqlFile}`);
  console.log(`- Artifact JSON: ${artifactJson}`);
  console.log(`- Artifact SQL:  ${artifactSql}`);
}

backup().catch(console.error);
