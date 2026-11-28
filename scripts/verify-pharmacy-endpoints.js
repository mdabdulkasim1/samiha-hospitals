'use strict';
const http = require('http');

function request(options, postData) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', chunk => body += chunk);
      res.on('end', () => {
        let json;
        try { json = JSON.parse(body); } catch(e) { json = body; }
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });
    req.on('error', reject);
    if (postData) req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    req.end();
  });
}

async function verifyAll() {
  console.log('1. Signing in as admin...');
  const loginRes = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/auth/login',
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  }, { username: 'admin@samiha.local', password: 'samiha@123' });

  let cookie = loginRes.headers['set-cookie'];
  if (cookie) {
    cookie = cookie.map(c => c.split(';')[0]).join('; ');
  }
  console.log('Login status:', loginRes.status, 'Cookie:', cookie ? 'Present' : 'None');

  const headers = { 'Cookie': cookie };

  // Set branch
  await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/auth/branch',
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' }
  }, { branchId: 1 });

  console.log('\n2. Testing /api/stock/purchases...');
  const purRes = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/stock/purchases',
    method: 'GET',
    headers
  });
  console.log('Purchases API status:', purRes.status);
  console.log('Purchases count:', purRes.body.rows ? purRes.body.rows.length : 0);
  console.log('Purchases totals:', purRes.body.totals);

  console.log('\n3. Testing purchases: 4 (Seetha), 5 & 6 (Sri Guhan)...');
  const p4Res = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/stock/purchases/4',
    method: 'GET',
    headers
  });
  console.log('Purchase 4 (A017986 - Seetha):', p4Res.body.invoice_no);
  p4Res.body.items.forEach(it => {
    console.log(`  - ${it.drug_name} | Batch: ${it.batch_no} | Qty: ${it.qty} + ${it.free_qty} free | MRP: ₹${it.mrp}`);
  });

  const p5Res = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/stock/purchases/5',
    method: 'GET',
    headers
  });
  console.log('Purchase 5 (A098064):', p5Res.body.invoice_no);
  p5Res.body.items.forEach(it => {
    console.log(`  - ${it.drug_name} | Batch: ${it.batch_no} | Qty: ${it.qty} + ${it.free_qty} free | MRP: ₹${it.mrp}`);
  });

  const p6Res = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/stock/purchases/6',
    method: 'GET',
    headers
  });
  console.log('Purchase 6 (A098066):', p6Res.body.invoice_no);
  p6Res.body.items.forEach(it => {
    console.log(`  - ${it.drug_name} | Batch: ${it.batch_no} | Qty: ${it.qty} + ${it.free_qty} free | MRP: ₹${it.mrp}`);
  });

  console.log('\n4. Testing /api/pharmacy/drugs search for MFR TORR...');
  const dRes = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/pharmacy/drugs?q=TORR',
    method: 'GET',
    headers
  });
  console.log('Drugs matching TORR:', Array.isArray(dRes.body) ? dRes.body.length : 0);
  if (Array.isArray(dRes.body) && dRes.body.length > 0) {
    dRes.body.forEach(d => {
      console.log(`  - ${d.name} | MFR: ${d.mfr} (${d.manufacturer}) | HSN: ${d.hsn} | MRP: ₹${d.mrp} | Cost: ₹${d.purchase_price} | On Hand: ${d.on_hand}`);
    });
  }

  console.log('\n5. Testing /api/stock/barcodes...');
  const bcRes = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/stock/barcodes?limit=5',
    method: 'GET',
    headers
  });
  console.log('Barcodes status:', bcRes.status, 'Total:', bcRes.body.total);
  if (bcRes.body.rows && bcRes.body.rows.length > 0) {
    console.log('Sample barcode row:', {
      name: bcRes.body.rows[0].name,
      mfr: bcRes.body.rows[0].mfr,
      manufacturer: bcRes.body.rows[0].manufacturer,
      barcode: bcRes.body.rows[0].barcode
    });
  }

  console.log('\n6. Testing /api/stock/register...');
  const regRes = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/stock/register',
    method: 'GET',
    headers
  });
  console.log('Register status:', regRes.status, 'Total medicines:', regRes.body.totals ? regRes.body.totals.medicines : 0);
  if (regRes.body.rows && regRes.body.rows.length > 0) {
    console.log('Sample register row:', {
      name: regRes.body.rows[0].name,
      mfr: regRes.body.rows[0].mfr,
      manufacturer: regRes.body.rows[0].manufacturer,
      on_hand: regRes.body.rows[0].on_hand
    });
  }

  console.log('\n7. Testing /api/pharmacy/stock/alerts...');
  const alertsRes = await request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/pharmacy/stock/alerts',
    method: 'GET',
    headers
  });
  console.log('Alerts status:', alertsRes.status, 'Low stock count:', alertsRes.body.lowStock.length, 'Expiring count:', alertsRes.body.expiringSoon.length);
  if (alertsRes.body.lowStock && alertsRes.body.lowStock.length > 0) {
    console.log('Sample low stock item:', {
      name: alertsRes.body.lowStock[0].name,
      mfr: alertsRes.body.lowStock[0].mfr,
      on_hand: alertsRes.body.lowStock[0].on_hand,
      reorder_level: alertsRes.body.lowStock[0].reorder_level
    });
  }

  console.log('\n8. Testing /api/stock/scan with a batch barcode...');
  if (p5Res.body.items && p5Res.body.items.length > 0) {
    const testBatch = p5Res.body.items[0];
    const scanRes = await request({
      hostname: 'localhost',
      port: 3011,
      path: '/api/stock/scan?code=' + testBatch.barcode,
      method: 'GET',
      headers
    });
    console.log('Scan result status:', scanRes.status);
    console.log('Scanned drug:', scanRes.body.drug ? scanRes.body.drug.name : 'none');
    console.log('Scanned drug MFR:', scanRes.body.drug ? scanRes.body.drug.mfr : 'none');
    console.log('Batch matched:', scanRes.body.batch ? scanRes.body.batch.batch_no : 'none');
    console.log('Match type:', scanRes.body.match);
  }
}

verifyAll()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('Test error:', err);
    process.exit(1);
  });
