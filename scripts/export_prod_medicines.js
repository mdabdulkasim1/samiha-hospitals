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
    if (m) conf[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }
  return conf;
}

async function run() {
  const conf = parseEnv(path.join(__dirname, '../.env.production'));
  console.log(`Connecting to ${conf.DB_HOST}:${conf.DB_PORT || 3306} (${conf.DB_NAME})...`);

  const conn = await mysql.createConnection({
    host: conf.DB_HOST,
    port: Number(conf.DB_PORT || 3306),
    user: conf.DB_USER,
    password: conf.DB_PASSWORD,
    database: conf.DB_NAME,
    dateStrings: true,
  });

  // Query all medicines joined with current stock from drug_batches
  const sql = `
    SELECT 
      d.id,
      d.code,
      d.name,
      d.mfr,
      d.manufacturer,
      d.generic_name,
      d.category,
      d.form,
      d.strength,
      d.pack_size,
      d.hsn,
      d.tax_pct,
      d.mrp,
      d.purchase_price,
      d.unit_rate,
      d.reorder_level,
      d.schedule_type,
      d.barcode,
      d.active,
      COALESCE(b.total_stock, 0) as current_stock,
      COALESCE(b.batch_count, 0) as batch_count
    FROM drugs d
    LEFT JOIN (
      SELECT drug_id, SUM(qty_available) as total_stock, COUNT(*) as batch_count
      FROM drug_batches
      GROUP BY drug_id
    ) b ON b.drug_id = d.id
    ORDER BY d.name ASC
  `;

  const [rows] = await conn.query(sql);
  console.log(`Fetched ${rows.length} medicines.`);

  const outPath = path.join(__dirname, 'prod_medicines_data.json');
  fs.writeFileSync(outPath, JSON.stringify(rows, null, 2), 'utf8');
  console.log(`Saved JSON data to ${outPath}`);

  await conn.end();
}

run().catch(console.error);
