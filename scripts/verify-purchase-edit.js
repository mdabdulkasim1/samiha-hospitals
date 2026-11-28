'use strict';
const http = require('http');

function post(path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body || {});
    const req = http.request(
      {
        hostname: 'localhost',
        port: 3011,
        path,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
      },
      (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => {
          let b;
          try {
            b = JSON.parse(text);
          } catch (e) {
            b = text;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: b });
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function get(path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: 'localhost',
        port: 3011,
        path,
        method: 'GET',
        headers,
      },
      (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => {
          let b;
          try {
            b = JSON.parse(text);
          } catch (e) {
            b = text;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: b });
        });
      }
    );
    req.on('error', reject);
    req.end();
  });
}

function put(path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body || {});
    const req = http.request(
      {
        hostname: 'localhost',
        port: 3011,
        path,
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(data),
          ...headers,
        },
      },
      (res) => {
        let text = '';
        res.on('data', (c) => (text += c));
        res.on('end', () => {
          let b;
          try {
            b = JSON.parse(text);
          } catch (e) {
            b = text;
          }
          resolve({ status: res.statusCode, headers: res.headers, body: b });
        });
      }
    );
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function login(username, password) {
  const res = await post('/api/auth/login', { username, password });
  const setCookie = res.headers['set-cookie'];
  const cookie = Array.isArray(setCookie) ? setCookie[0].split(';')[0] : '';
  if (res.body && res.body.needsBranch) {
    await post('/api/auth/branch', { branchId: 1 }, { Cookie: cookie });
  }
  return { res, cookie };
}

async function run() {
  console.log('--- 1. Testing Owner Login & Access ---');
  const owner = await login('owner@samiha.local', 'samiha@123');
  console.log('Owner login status:', owner.res.status, 'Role:', owner.res.body.user && owner.res.body.user.role);

  console.log('--- 2. Fetching purchases ---');
  const purchasesRes = await get('/api/stock/purchases', { Cookie: owner.cookie });
  console.log('Purchases status:', purchasesRes.status, 'Total count:', purchasesRes.body.rows && purchasesRes.body.rows.length);
  const p1 = purchasesRes.body.rows[0];
  console.log('First purchase:', p1.grn_no, 'Supplier:', p1.supplier_name, 'Net:', p1.net);

  console.log('--- 3. Fetching single purchase details ---');
  const pDetail = await get(`/api/stock/purchases/${p1.id}`, { Cookie: owner.cookie });
  console.log('Purchase details:', pDetail.body.grn_no, 'Items count:', pDetail.body.items.length);

  console.log('--- 4. Testing Pharmacist attempt to PUT /purchases/:id ---');
  const pharm = await login('pharmacy@samiha.local', 'samiha@123');
  console.log('Pharmacist login status:', pharm.res.status, 'Role:', pharm.res.body.user && pharm.res.body.user.role);

  const testPayload = {
    invoice_no: pDetail.body.invoice_no,
    invoice_date: (pDetail.body.invoice_date || '').slice(0, 10),
    notes: 'Test edit notes',
    items: pDetail.body.items.map(it => ({
      id: it.id,
      drug_id: it.drug_id,
      drug_name: it.drug_name,
      mfr: it.mfr,
      hsn: it.hsn,
      batch_no: it.batch_no,
      expiry_date: (it.expiry_date || '').slice(0, 10),
      qty: it.qty,
      free_qty: it.free_qty,
      purchase_price: it.purchase_price,
      mrp: it.mrp,
      discount_pct: it.discount_pct,
      tax_pct: it.tax_pct,
    })),
  };

  const pharmPut = await put(`/api/stock/purchases/${p1.id}`, testPayload, { Cookie: pharm.cookie });
  console.log('Pharmacist PUT status (expect 403 Forbidden):', pharmPut.status, pharmPut.body);

  console.log('--- 5. Testing Admin attempt to PUT /purchases/:id ---');
  const admin = await login('admin@samiha.local', 'samiha@123');
  console.log('Admin login status:', admin.res.status, 'Role:', admin.res.body.user && admin.res.body.user.role);
  const adminPut = await put(`/api/stock/purchases/${p1.id}`, testPayload, { Cookie: admin.cookie });
  console.log('Admin PUT status (expect 403 Forbidden):', adminPut.status, adminPut.body);

  console.log('--- 6. Testing Owner PUT /purchases/:id ---');
  const ownerPut = await put(`/api/stock/purchases/${p1.id}`, testPayload, { Cookie: owner.cookie });
  console.log('Owner PUT status (expect 200 OK):', ownerPut.status, ownerPut.body.grn_no, 'Net:', ownerPut.body.net);

  if (pharmPut.status === 403 && adminPut.status === 403 && ownerPut.status === 200) {
    console.log('\n>>> ALL PERMISSION AND UPDATE CHECKS PASSED PERFECTLY! <<<');
  } else {
    console.error('\n>>> SOME CHECKS FAILED! <<<');
    process.exit(1);
  }
}

run().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
