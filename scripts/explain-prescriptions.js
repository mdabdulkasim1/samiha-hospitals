'use strict';
const { db } = require('../src/db');

console.log('--- TABLES ---');
const tables = db.prepare("SHOW TABLES LIKE '%prescrip%'").all();
console.log(tables);

for (const t of Object.values(tables).map(o => Object.values(o)[0])) {
  console.log(`\n--- COLUMNS FOR ${t} ---`);
  console.log(db.prepare(`SHOW COLUMNS FROM ${t}`).all().map(c => `${c.Field} (${c.Type})`));
}

console.log('\n--- SAMPLE PRESCRIPTIONS ROW ---');
console.log(db.prepare('SELECT * FROM prescriptions ORDER BY id DESC LIMIT 1').get());

console.log('\n--- SAMPLE PRESCRIPTION_SHEETS ROW (IF EXISTS) ---');
try {
  console.log(db.prepare('SELECT * FROM prescription_sheets ORDER BY id DESC LIMIT 1').get());
  console.log(db.prepare('SELECT * FROM prescription_sheet_items ORDER BY id DESC LIMIT 1').get());
} catch (e) {
  console.log('Error checking sheets:', e.message);
}
