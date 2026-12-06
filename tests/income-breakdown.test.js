'use strict';
/**
 * What the money that came in was for, and where a cost can be filed.
 *
 * "Money in: ₹9,089" is true and almost no use. The question behind it is
 * always the next one — how much was consultations, how much the
 * laboratory, how much the pharmacy counter — and the hard part is that a
 * payment is made against a bill rather than against a service. One
 * receipt covers a consultation, a blood test and an X-ray, so each
 * receipt is split across the bill's lines in proportion to what they came
 * to. The arithmetic of that split is what is tested here: the parts must
 * add back to the whole, and a part payment must contribute part of each
 * heading rather than all of one.
 *
 * The second half is the cash book's headings. They were a fixed list in
 * the code, so the day somebody wanted to record what the pantry cost
 * there was nowhere to put it and it went under "other expense" — where a
 * clinic's costs go to become invisible.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samiha-income-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.SESSION_SECRET = 'test-secret';
process.env.BACKUP_HOUR = '';

require('../src/db/seed');
require('../src/db/catalogue').sync({ quiet: true });
const { db } = require('../src/db');
const app = require('../src/server');

let server;
let base;
const tokens = {};
const ids = {};
const DAY = new Date().toISOString().slice(0, 10);

async function api(method, p, body, as = 'cashier') {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(as && tokens[as] ? { Authorization: `Bearer ${tokens[as]}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json };
}

const headingOf = (rows, name) => rows.find((r) => r.heading === name);

test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const [as, email] of [['cashier', 'cashier@samiha.local'], ['admin', 'admin@samiha.local'],
    ['counselor', 'counselor@samiha.local'], ['nurse', 'nurse@samiha.local']]) {
    const r = await api('POST', '/api/auth/login', { username: email, password: 'samiha@123' }, null);
    assert.strictEqual(r.status, 200, `login failed for ${email}`);
    tokens[as] = r.body.token;
  }
  ids.patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get().id;
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ================================================== one receipt, three things
test('a receipt that covered three things is split across all three', async () => {
  const inv = await api('POST', '/api/billing/invoices',
    { patientId: ids.patient, kind: 'opd' }, 'cashier');
  assert.strictEqual(inv.status, 201, JSON.stringify(inv.body));
  ids.invoice = inv.body.id;

  const consult = db.prepare("SELECT * FROM services WHERE code = 'CONS-NEW'").get();
  const cbc = db.prepare("SELECT * FROM lab_tests WHERE code = 'CBC'").get();
  const xray = db.prepare(
    "SELECT * FROM lab_tests WHERE bill_group = 'X-ray' AND price > 0 LIMIT 1").get();
  assert.ok(consult && cbc && xray, 'the catalogue has all three');

  const add = (refType, refId, description, unitPrice) => api(
    'POST', `/api/billing/invoices/${ids.invoice}/items`,
    { refType, refId, description, qty: 1, unitPrice }, 'cashier');

  assert.strictEqual((await add('consultation', consult.id, consult.name, 200)).status, 201);
  assert.strictEqual((await add('test', cbc.id, cbc.name, 300)).status, 201);
  const last = await add('test', xray.id, xray.name, 500);
  assert.strictEqual(last.status, 201);
  assert.strictEqual(last.body.net, 1000, 'the bill comes to a round thousand');

  const paid = await api('POST', `/api/billing/invoices/${ids.invoice}/payments`,
    { amount: 1000, mode: 'cash' }, 'cashier');
  assert.strictEqual(paid.status, 201, JSON.stringify(paid.body));

  const out = await api('GET', `/api/accounts/income?from=${DAY}&to=${DAY}`, undefined, 'admin');
  assert.strictEqual(out.status, 200, JSON.stringify(out.body));
  const rows = out.body.rows;

  assert.strictEqual(headingOf(rows, 'Consultation').amount, 200);
  assert.strictEqual(headingOf(rows, 'Laboratory').amount, 300, 'a blood count is laboratory');
  assert.strictEqual(headingOf(rows, 'X-ray').amount, 500, 'and an X-ray is its own heading');
  assert.strictEqual(out.body.total, 1000, 'and the parts add back to the receipt');
});

test('the shares are percentages of the whole, and they sum', async () => {
  const out = await api('GET', `/api/accounts/income?from=${DAY}&to=${DAY}`, undefined, 'admin');
  const sum = out.body.rows.reduce((t, r) => t + r.share, 0);
  assert.ok(Math.abs(sum - 100) < 0.5, `shares come to about a hundred, got ${sum}`);
});

test('a part payment contributes part of each heading, not all of one', async () => {
  const inv = (await api('POST', '/api/billing/invoices',
    { patientId: ids.patient, kind: 'opd' }, 'cashier')).body;
  const consult = db.prepare("SELECT * FROM services WHERE code = 'CONS-NEW'").get();
  const cbc = db.prepare("SELECT * FROM lab_tests WHERE code = 'CBC'").get();
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { refType: 'consultation', refId: consult.id, description: 'Consultation', qty: 1, unitPrice: 400 }, 'cashier');
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { refType: 'test', refId: cbc.id, description: cbc.name, qty: 1, unitPrice: 600 }, 'cashier');

  /*
   * Half the bill, taken under an agreed plan — the counter refuses a
   * part payment without one, which is a different rule and a good one.
   */
  const plan = await api('POST', `/api/billing/invoices/${inv.id}/payment-plan`,
    { installments: 2, frequency: 'monthly' }, 'cashier');
  assert.strictEqual(plan.status, 201, JSON.stringify(plan.body));

  const before = (await api('GET', `/api/accounts/income?from=${DAY}&to=${DAY}`,
    undefined, 'admin')).body;
  const paid = await api('POST', `/api/billing/invoices/${inv.id}/payments`,
    { amount: 500, mode: 'cash', installmentOf: plan.body.id || 1 }, 'cashier');
  assert.strictEqual(paid.status, 201, JSON.stringify(paid.body));

  const after = (await api('GET', `/api/accounts/income?from=${DAY}&to=${DAY}`,
    undefined, 'admin')).body;
  const moved = (name) => (headingOf(after.rows, name) || { amount: 0 }).amount
    - (headingOf(before.rows, name) || { amount: 0 }).amount;

  assert.strictEqual(Math.round(moved('Consultation')), 200, 'two fifths of the half paid');
  assert.strictEqual(Math.round(moved('Laboratory')), 300, 'and three fifths of it');
  assert.strictEqual(after.total - before.total, 500, 'which is the whole of what was taken');
});

test('the pharmacy counter and the cash book come in under their own names', async () => {
  const drug = db.prepare('SELECT id, name FROM drugs LIMIT 1').get();
  db.prepare(
    `INSERT INTO pharmacy_sales (bill_no, sale_type, paid_amount, gross, net, status, created_at)
     VALUES ('INC-P1', 'counter', 250, 250, 250, 'billed', ?)`).run(`${DAY} 11:00:00`);
  db.prepare(
    `INSERT INTO cash_book (ref_no, direction, category, amount, entry_date, mode)
     VALUES ('INC-C1', 'in', 'Health camp collection', 900, ?, 'cash')`).run(DAY);

  const out = (await api('GET', `/api/accounts/income?from=${DAY}&to=${DAY}`,
    undefined, 'admin')).body;
  assert.strictEqual(headingOf(out.rows, 'Pharmacy').amount, 250,
    'a counter sale never touches an invoice and is added whole');
  assert.strictEqual(headingOf(out.rows, 'Health camp collection').amount, 900,
    'and the cash book keeps the heading it was told');
  assert.strictEqual(headingOf(out.rows, 'Pharmacy').kind, 'counter');
  assert.strictEqual(headingOf(out.rows, 'Health camp collection').kind, 'cash_book');
});

test('the breakdown adds up to the money-in figure on the board', async () => {
  const income = (await api('GET', `/api/accounts/income?from=${DAY}&to=${DAY}`,
    undefined, 'admin')).body;
  const summary = (await api('GET', `/api/accounts/summary?by=day&from=${DAY}&to=${DAY}`,
    undefined, 'admin')).body;
  assert.ok(Math.abs(income.total - summary.totals.income) < 0.05,
    `the breakdown (${income.total}) and the tile (${summary.totals.income}) must agree`);
});

// ===================================================== headings at the desk
test('the pantry has somewhere to go', async () => {
  const { body } = await api('GET', '/api/accounts/categories', undefined, 'cashier');
  assert.ok(body.categories.out.includes('Pantry & refreshments'),
    'the cost that prompted all this');
  for (const heading of ['Staff welfare & uniforms', 'Linen & laundry', 'Generator & fuel',
    'Repairs & minor works']) {
    assert.ok(body.categories.out.includes(heading), `${heading} is offered`);
  }
  // And nothing the clinic was already using has gone.
  assert.ok(body.categories.out.includes('Salaries & wages'));
  assert.ok(body.categories.in.includes('Health camp collection'));
});

test('the desk adds a heading itself, in the middle of recording something', async () => {
  const made = await api('POST', '/api/accounts/categories',
    { direction: 'out', name: 'Temple donation' }, 'cashier');
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  assert.strictEqual(made.body.existed, false);
  assert.ok(made.body.categories.out.includes('Temple donation'),
    'and it comes back in the list the form is holding');

  // It can be used at once — which is the entire point of adding it there.
  const entry = await api('POST', '/api/accounts/entries',
    { direction: 'out', category: 'Temple donation', amount: 500, entryDate: DAY, mode: 'cash' },
    'cashier');
  assert.strictEqual(entry.status, 201, JSON.stringify(entry.body));
  assert.strictEqual(entry.body.category, 'Temple donation');
});

test('the same heading in three spellings is still one heading', async () => {
  const again = await api('POST', '/api/accounts/categories',
    { direction: 'out', name: '  temple   DONATION ' }, 'cashier');
  assert.strictEqual(again.status, 200, JSON.stringify(again.body));
  assert.strictEqual(again.body.existed, true);
  assert.strictEqual(again.body.name, 'Temple donation',
    'the one that is already there is returned, not a second one beside it');

  const count = db.prepare(
    "SELECT COUNT(*) AS c FROM cash_categories WHERE LOWER(name) = 'temple donation'").get().c;
  assert.strictEqual(count, 1);
});

test('a heading needs a name worth having', async () => {
  assert.strictEqual((await api('POST', '/api/accounts/categories',
    { direction: 'out', name: 'x' }, 'cashier')).status, 400);
  assert.strictEqual((await api('POST', '/api/accounts/categories',
    { direction: 'out', name: 'a'.repeat(80) }, 'cashier')).status, 400);
});

test('a heading nobody at the desk may add is one nobody at the desk may add', async () => {
  const refused = await api('POST', '/api/accounts/categories',
    { direction: 'out', name: 'Nurse heading' }, 'nurse');
  assert.strictEqual(refused.status, 403, 'the cash book belongs to the desks that keep it');
});
