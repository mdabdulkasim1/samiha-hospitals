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

function pad(n, width) {
  return String(n).padStart(width, '0');
}

function ean13CheckDigit(twelveDigits) {
  const digits = String(twelveDigits).split('').map(Number);
  const sum = digits.reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}

const yy = () => String(new Date().getFullYear()).slice(-2);
const yymm = () => {
  const d = new Date();
  return `${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1, 2)}`;
};

async function nextSeq(conn, name) {
  await conn.query(
    'INSERT INTO counters (`name`, `value`) VALUES (?, 1) ON DUPLICATE KEY UPDATE `value` = `value` + 1',
    [name]
  );
  const [rows] = await conn.query('SELECT `value` FROM counters WHERE `name` = ?', [name]);
  return rows[0].value;
}

async function nextDrugBarcode(conn) {
  const seq = await nextSeq(conn, 'drug-barcode');
  const body = `28${pad(seq, 10)}`;
  return body + ean13CheckDigit(body);
}

async function nextBatchBarcode(conn) {
  const seq = await nextSeq(conn, 'batch-barcode');
  const body = `29${pad(seq, 10)}`;
  return body + ean13CheckDigit(body);
}

async function nextGrn(conn) {
  const ym = yymm();
  const seq = await nextSeq(conn, `grn-${ym}`);
  return `GRN${ym}${pad(seq, 4)}`;
}

function parseUnitsPerPack(form, packSize) {
  const f = String(form || '').toLowerCase().trim();
  const ps = String(packSize || '').toUpperCase().trim();
  if (f !== 'tablet' && f !== 'capsule') {
    return 1;
  }
  const mSingle = ps.match(/^(\d+)\s*S$/);
  if (mSingle) return Math.max(1, parseInt(mSingle[1], 10));

  const mBox = ps.match(/(\d+)\s*[*xX]\s*(\d+)/);
  if (mBox) {
    const n1 = parseInt(mBox[1], 10);
    const n2 = parseInt(mBox[2], 10);
    if (n2 > 0 && n2 <= 25) return n2;
    if (n1 > 0 && n1 <= 25) return n1;
  }

  const mStrip = ps.match(/(?:STRIP|PACK|BOX)?\s*(?:OF\s*)?(\d+)/i);
  if (mStrip) return Math.max(1, parseInt(mStrip[1], 10));

  return 10;
}

async function importInvoicesToDb(targetName, dbConfig) {
  console.log(`\n======================================================================`);
  console.log(`  IMPORTING NATARAJA INVOICES TO: ${targetName} (${dbConfig.database})`);
  console.log(`======================================================================`);

  const jsonPath = path.join(__dirname, '../data/nataraja_invoices.json');
  if (!fs.existsSync(jsonPath)) {
    throw new Error('Data file not found: ' + jsonPath);
  }
  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  const conn = await mysql.createConnection({
    host: dbConfig.host || 'localhost',
    port: Number(dbConfig.port || 3306),
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
    multipleStatements: true,
    dateStrings: true,
  });

  try {
    // Determine pharmacist user ID for auditing
    const [pharmacists] = await conn.query("SELECT id FROM users WHERE role IN ('pharmacist', 'owner', 'admin') AND active = 1 ORDER BY id ASC LIMIT 1");
    const pharmacistId = pharmacists.length > 0 ? pharmacists[0].id : 1;

    let totalDrugsCreated = 0;
    let totalDrugsUpdated = 0;
    let totalBatchesCreated = 0;
    let totalBatchesUpdated = 0;
    let totalPurchasesCreated = 0;
    let totalLedgerEntries = 0;

    for (const inv of data) {
      const s = inv.supplier;
      const p = inv.purchase;
      const items = inv.items;

      console.log(`\n>>> Processing ${s.name} - Inv #${p.invoice_no} (${items.length} items)...`);

      // 1. Ensure supplier exists
      const [suppliers] = await conn.query('SELECT * FROM suppliers WHERE name = ? OR code = ?', [s.name, s.code]);
      let supplierId;
      if (suppliers.length > 0) {
        supplierId = suppliers[0].id;
        await conn.query(`
          UPDATE suppliers
             SET address = COALESCE(?, address),
                 phone = COALESCE(?, phone),
                 gstin = COALESCE(?, gstin),
                 dl_number = COALESCE(?, dl_number),
                 active = 1
           WHERE id = ?
        `, [s.address, s.phone, s.gstin, s.dl_number, supplierId]);
        console.log(`  ✔ Supplier exists: ${s.name} (ID: ${supplierId})`);
      } else {
        const [res] = await conn.query(`
          INSERT INTO suppliers (code, name, contact_person, phone, address, gstin, dl_number, credit_days, active, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())
        `, [s.code, s.name, s.contact_person, s.phone, s.address, s.gstin, s.dl_number, s.credit_days]);
        supplierId = res.insertId;
        console.log(`  ✔ Created Supplier: ${s.name} (ID: ${supplierId})`);
      }

      // 2. Check if purchase already exists (idempotent)
      const [existingPurchases] = await conn.query('SELECT * FROM stock_purchases WHERE supplier_id = ? AND invoice_no = ?', [supplierId, p.invoice_no]);
      let purchaseId;
      let grnNo;

      if (existingPurchases.length > 0) {
        purchaseId = existingPurchases[0].id;
        grnNo = existingPurchases[0].grn_no;
        console.log(`  ✔ Purchase already registered: GRN ${grnNo} (ID: ${purchaseId})`);
      } else {
        grnNo = await nextGrn(conn);
        const [pRes] = await conn.query(`
          INSERT INTO stock_purchases (grn_no, supplier_id, invoice_no, invoice_date, received_at,
                                       gross, discount, tax, net, paid, status, notes, created_by)
          VALUES (?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          grnNo,
          supplierId,
          p.invoice_no,
          p.invoice_date,
          p.gross,
          p.discount,
          p.tax,
          p.net,
          p.paid || 0,
          p.status || 'received',
          p.notes,
          pharmacistId
        ]);
        purchaseId = pRes.insertId;
        totalPurchasesCreated++;
        console.log(`  ✔ Created Stock Purchase: GRN ${grnNo} (ID: ${purchaseId}) | Net: ₹${p.net}`);
      }

      // 3. Process each line item
      for (const it of items) {
        const upp = parseUnitsPerPack(it.form, it.pack);
        const unitRate = Math.round(((Number(it.mrp) || 0) / upp) * 100) / 100;

        // Find drug
        const [drugs] = await conn.query('SELECT * FROM drugs WHERE code = ? OR name = ?', [it.code, it.name]);
        let drugId;

        if (drugs.length === 0) {
          const barcode = await nextDrugBarcode(conn);
          const [dRes] = await conn.query(`
            INSERT INTO drugs (code, name, generic_name, form, strength, manufacturer, hsn,
                               tax_pct, mrp, purchase_price, unit_rate, units_per_pack, reorder_level,
                               schedule_type, barcode, active, category, pack_size, mfr)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10, ?, ?, 1, ?, ?, ?)
          `, [
            it.code,
            it.name,
            it.generic || it.name,
            it.form || 'tablet',
            it.strength || '',
            it.manufacturer || s.name,
            it.hsn || '30049099',
            it.gst || 5,
            it.mrp || 0,
            it.rate || 0,
            unitRate,
            upp,
            it.schedule || 'OTC',
            barcode,
            it.category || 'General',
            it.pack || '1S',
            it.mfr || s.code
          ]);
          drugId = dRes.insertId;
          totalDrugsCreated++;
        } else {
          drugId = drugs[0].id;
          await conn.query(`
            UPDATE drugs
               SET manufacturer = COALESCE(?, manufacturer),
                   mfr = COALESCE(?, mfr),
                   hsn = COALESCE(?, hsn),
                   pack_size = COALESCE(?, pack_size),
                   units_per_pack = ?,
                   unit_rate = ?,
                   category = COALESCE(?, category),
                   schedule_type = COALESCE(?, schedule_type),
                   tax_pct = ?,
                   mrp = ?,
                   purchase_price = ?,
                   active = 1
             WHERE id = ?
          `, [
            it.manufacturer || s.name,
            it.mfr || drugs[0].mfr,
            it.hsn || drugs[0].hsn,
            it.pack || drugs[0].pack_size,
            upp,
            unitRate,
            it.category || drugs[0].category,
            it.schedule || drugs[0].schedule_type,
            it.gst || drugs[0].tax_pct,
            it.mrp,
            it.rate,
            drugId
          ]);
          if (!drugs[0].barcode) {
            const barcode = await nextDrugBarcode(conn);
            await conn.query('UPDATE drugs SET barcode = ? WHERE id = ?', [barcode, drugId]);
          }
          totalDrugsUpdated++;
        }

        // 4. Create or update batch
        const totalQty = Number(it.qty) + Number(it.free || 0);
        const [batches] = await conn.query('SELECT * FROM drug_batches WHERE drug_id = ? AND batch_no = ?', [drugId, it.batch]);
        let batchId;

        if (batches.length === 0) {
          const batchBarcode = await nextBatchBarcode(conn);
          const [bRes] = await conn.query(`
            INSERT INTO drug_batches (drug_id, batch_no, expiry_date, qty_received, qty_available,
                                      mrp, purchase_price, supplier, barcode, received_at, mfr)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?)
          `, [
            drugId,
            it.batch,
            it.exp,
            totalQty,
            totalQty,
            it.mrp,
            it.rate,
            s.name,
            batchBarcode,
            it.mfr || s.code
          ]);
          batchId = bRes.insertId;
          totalBatchesCreated++;
        } else {
          batchId = batches[0].id;
          await conn.query(`
            UPDATE drug_batches
               SET qty_received = qty_received + ?,
                   qty_available = qty_available + ?,
                   mrp = ?,
                   purchase_price = ?,
                   expiry_date = ?,
                   mfr = COALESCE(?, mfr),
                   supplier = COALESCE(?, supplier)
             WHERE id = ?
          `, [totalQty, totalQty, it.mrp, it.rate, it.exp, it.mfr || batches[0].mfr, s.name, batchId]);
          totalBatchesUpdated++;
        }

        // 5. Insert purchase item line (avoid duplicate if re-run)
        const [existingItems] = await conn.query('SELECT id FROM stock_purchase_items WHERE purchase_id = ? AND batch_no = ? AND drug_id = ?', [purchaseId, it.batch, drugId]);
        if (existingItems.length === 0) {
          await conn.query(`
            INSERT INTO stock_purchase_items (purchase_id, drug_id, batch_id, batch_no, expiry_date,
                                              qty, free_qty, purchase_price, mrp, tax_pct, discount_pct, amount, mfr)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `, [
            purchaseId,
            drugId,
            batchId,
            it.batch,
            it.exp,
            it.qty,
            it.free || 0,
            it.rate,
            it.mrp,
            it.gst || 5,
            it.disc || 0,
            it.amount,
            it.mfr || s.code
          ]);

          // 6. Record stock ledger entry
          const [balanceRow] = await conn.query('SELECT COALESCE(SUM(qty_available), 0) AS balance FROM drug_batches WHERE drug_id = ?', [drugId]);
          const balance = balanceRow[0].balance;
          await conn.query(`
            INSERT INTO stock_ledger (drug_id, batch_id, txn_type, qty_delta, balance_after, ref_type, ref_id, notes, created_by, created_at)
            VALUES (?, ?, 'purchase', ?, ?, 'purchase', ?, ?, ?, NOW())
          `, [
            drugId,
            batchId,
            totalQty,
            balance,
            purchaseId,
            `GRN ${grnNo} - Inv ${p.invoice_no}`,
            pharmacistId
          ]);
          totalLedgerEntries++;
        }
      }
    }

    console.log(`\n----------------------------------------------------------------------`);
    console.log(`Summary for ${targetName}:`);
    console.log(`  - New Purchases:  ${totalPurchasesCreated}`);
    console.log(`  - New Drugs:      ${totalDrugsCreated}`);
    console.log(`  - Updated Drugs:  ${totalDrugsUpdated}`);
    console.log(`  - New Batches:    ${totalBatchesCreated}`);
    console.log(`  - Updated Batches:${totalBatchesUpdated}`);
    console.log(`  - Ledger Entries: ${totalLedgerEntries}`);

    const [suppCount] = await conn.query('SELECT COUNT(*) as c FROM suppliers');
    const [purchCount] = await conn.query('SELECT COUNT(*) as c FROM stock_purchases');
    const [drugCount] = await conn.query('SELECT COUNT(*) as c FROM drugs');
    const [batchCount] = await conn.query('SELECT COUNT(*) as c FROM drug_batches');
    const [stockVal] = await conn.query('SELECT ROUND(SUM(qty_available * purchase_price), 2) as val, ROUND(SUM(qty_available), 1) as qty FROM drug_batches');

    console.log(`\nFinal ${targetName} Database Totals:`);
    console.log(`  - Total Suppliers:       ${suppCount[0].c}`);
    console.log(`  - Total Stock Purchases: ${purchCount[0].c}`);
    console.log(`  - Total Drug Formularies:${drugCount[0].c}`);
    console.log(`  - Total Drug Batches:    ${batchCount[0].c}`);
    console.log(`  - Total Stock Qty:       ${stockVal[0].qty}`);
    console.log(`  - Total Stock Valuation: ₹${stockVal[0].val}`);
    console.log(`----------------------------------------------------------------------`);

  } finally {
    await conn.end();
  }
}

async function main() {
  const devEnv = parseEnv(path.join(__dirname, '../.env'));
  const prodEnv = parseEnv(path.join(__dirname, '../.env.production'));

  const devDb = {
    host: devEnv.DB_HOST || 'localhost',
    port: devEnv.DB_PORT || 3306,
    user: devEnv.DB_USER || 'root',
    password: devEnv.DB_PASSWORD || '',
    database: devEnv.DB_NAME || 'samiha-polyclinic',
  };

  const prodDb = {
    host: prodEnv.DB_HOST,
    port: Number(prodEnv.DB_PORT || 3306),
    user: prodEnv.DB_USER,
    password: prodEnv.DB_PASSWORD,
    database: prodEnv.DB_NAME,
  };

  // 1. Import to Local Development DB
  await importInvoicesToDb('Development Database (.env)', devDb);

  // 2. Import to Production DB
  await importInvoicesToDb('Production Database (.env.production)', prodDb);

  console.log('\n🎉 ALL INVOICES, SUPPLIERS, MEDICINES, BATCHES & PURCHASES SUCCESSFULLY IMPORTED TO BOTH DATABASES!');
}

if (require.main === module) {
  main().catch((err) => {
    console.error('\n❌ Import process failed:', err);
    process.exit(1);
  });
}

module.exports = { importInvoicesToDb };
