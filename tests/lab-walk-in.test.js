'use strict';
/**
 * The patient who came for a test and not for a doctor.
 *
 * The clinic advertises health packages on a board outside, and people read
 * it and walk in. There is no consultation, no referral and nobody to wait
 * for: reception registers them, the counter bills the package, the bench
 * runs it. This is that lane, and it runs the opposite way round to the
 * one the ERP was built for — the money comes before the order.
 *
 * Three things have to hold.
 *
 * The lane the clinic already uses is untouched. A doctor still orders, the
 * cashier still prices, the bench still waits for the money. Nothing here
 * may change that, which is the first thing asserted.
 *
 * Nobody gets a needle before the clinic has been paid. The walk-in's order
 * reaches the counter and stops there, exactly as a doctor's does.
 *
 * And the order is not filed under whoever happened to key it in. An order
 * with no doctor says "self", because a clinic reading its own figures must
 * not find that reception ordered forty blood tests last week.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samiha-walkin-'));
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

async function api(method, p, body, as = 'reception') {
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

test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const [as, email] of [['reception', 'reception@samiha.local'], ['cashier', 'cashier@samiha.local'],
    ['lab', 'lab@samiha.local'], ['admin', 'admin@samiha.local'], ['nurse', 'nurse@samiha.local']]) {
    const r = await api('POST', '/api/auth/login', { username: email, password: 'samiha@123' }, null);
    assert.strictEqual(r.status, 200, `login failed for ${email}`);
    tokens[as] = r.body.token;
  }

  const made = await api('POST', '/api/patients', {
    firstName: 'Walk', lastName: 'In', gender: 'male', age: 44,
    phone: '9000000701', consentTreatment: true,
  }, 'reception');
  assert.strictEqual(made.status, 201, JSON.stringify(made.body));
  ids.patient = made.body.id;

  ids.package = db.prepare(
    "SELECT * FROM lab_tests WHERE bill_group = 'Health packages' AND price > 0 LIMIT 1").get();
  assert.ok(ids.package, 'the clinic sells at least one health package');
  ids.cbc = db.prepare("SELECT * FROM lab_tests WHERE code = 'CBC'").get();
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// =========================================================== nothing changed
test('reception still cannot order a test the way a doctor does', async () => {
  const refused = await api('POST', '/api/lab/orders',
    { patientId: ids.patient, tests: [ids.cbc.id] }, 'reception');
  assert.strictEqual(refused.status, 403,
    'the clinical order stays with the people who make clinical decisions');
});

test('a doctor\'s order still waits at the counter, exactly as before', async () => {
  const order = await api('POST', '/api/lab/orders',
    { patientId: ids.patient, tests: [ids.cbc.id] }, 'nurse');
  assert.strictEqual(order.status, 201, JSON.stringify(order.body));
  assert.strictEqual(order.body.released_at, null, 'not released until it is paid for');
  assert.strictEqual(order.body.billing_status, 'pending');
  assert.strictEqual(order.body.referred_by, 'doctor');

  const refused = await api('POST', `/api/lab/orders/${order.body.id}/collect`,
    { sampleType: 'blood' }, 'lab');
  assert.strictEqual(refused.status, 409, 'and the bench still cannot start it');
  ids.doctorOrder = order.body.id;
});

// ====================================================== the walk-in's own lane
test('reception books a lab visit with no doctor at all', async () => {
  const out = await api('POST', '/api/lab/walk-in', {
    patientId: ids.patient, referredBy: 'self', tests: [ids.package.id],
    notes: 'Fasting since 9pm',
  }, 'reception');
  assert.strictEqual(out.status, 201, JSON.stringify(out.body));
  ids.order = out.body.order.id;

  assert.strictEqual(out.body.order.doctor_id, null, 'nobody is credited with ordering it');
  assert.strictEqual(out.body.order.referred_by, 'self');
  assert.strictEqual(out.body.order.visit_id, null, 'and it is not a consultation');
  assert.strictEqual(out.body.order.released_at, null, 'the bench waits for the counter');
  assert.strictEqual(out.body.nextStep, 'cashier');
  assert.match(out.body.note, /cash counter/i);

  // The package is expanded for the bench, not left as one unrunnable line.
  const full = (await api('GET', `/api/lab/orders/${ids.order}`, undefined, 'lab')).body;
  assert.ok(full.items.length > 1, 'the package is broken into the tests it contains');
  assert.ok(full.items.some((i) => i.parent_item_id), 'and they hang off the package line');
});

test('the bench cannot touch it until the money is in', async () => {
  const refused = await api('POST', `/api/lab/orders/${ids.order}/collect`,
    { sampleType: 'blood' }, 'lab');
  assert.strictEqual(refused.status, 409, JSON.stringify(refused.body));
  assert.match(String(refused.body.error), /paid|counter|bill/i);
});

test('it is at the cash counter, and says who sent them', async () => {
  const pending = (await api('GET', '/api/billing/diagnostics/pending', undefined, 'cashier')).body;
  const mine = pending.rows.find((r) => r.id === ids.order);
  assert.ok(mine, 'the walk-in is on the cashier\'s list');
  assert.strictEqual(mine.doctor_name, null, 'with no doctor against it');
  assert.strictEqual(mine.referral, 'Self — walked in',
    'and the desk is told that plainly rather than shown whoever keyed it in');
});

test('paying for it is what sends the patient to the bench', async () => {
  const pending = (await api('GET', '/api/billing/diagnostics/pending', undefined, 'cashier')).body;
  const mine = pending.rows.find((r) => r.id === ids.order);
  const billed = await api('POST', `/api/billing/diagnostics/${ids.order}/bill`, {
    prices: mine.items.map((it) => ({ itemId: it.id, unitPrice: it.suggested_price || 0 })),
  }, 'cashier');
  assert.strictEqual(billed.status, 200, JSON.stringify(billed.body));

  const inv = billed.body.invoice;
  assert.ok(inv.balance > 0, 'the package costs something');
  const paid = await api('POST', `/api/billing/invoices/${inv.id}/payments`,
    { amount: inv.balance, mode: 'cash' }, 'cashier');
  assert.strictEqual(paid.status, 201, JSON.stringify(paid.body));

  const after = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(ids.order);
  assert.ok(after.released_at, 'the counter has let it through');
  assert.strictEqual(after.billing_status, 'paid');

  const collect = await api('POST', `/api/lab/orders/${ids.order}/collect`,
    { sampleType: 'blood' }, 'lab');
  assert.strictEqual(collect.status, 200, JSON.stringify(collect.body));
});

// ============================================ the counter sells it on its own
test('a package sold straight off the charge board reaches the bench too', async () => {
  /*
   * The other half of the walk-in, and the one that runs backwards: the
   * patient asked the counter for a package and nobody raised an order at
   * all. Without this the clinic would take the money and the bench would
   * never hear of them.
   */
  const inv = await api('POST', '/api/billing/invoices',
    { patientId: ids.patient, kind: 'opd' }, 'cashier');
  assert.strictEqual(inv.status, 201, JSON.stringify(inv.body));

  const line = await api('POST', `/api/billing/invoices/${inv.body.id}/items`, {
    refType: 'test', refId: ids.package.id, description: ids.package.name,
    qty: 1, unitPrice: ids.package.price,
  }, 'cashier');
  assert.strictEqual(line.status, 201, JSON.stringify(line.body));

  const before = db.prepare('SELECT COUNT(*) AS c FROM lab_orders').get().c;
  const paid = await api('POST', `/api/billing/invoices/${inv.body.id}/payments`,
    { amount: line.body.balance, mode: 'cash' }, 'cashier');
  assert.strictEqual(paid.status, 201, JSON.stringify(paid.body));

  const after = db.prepare('SELECT COUNT(*) AS c FROM lab_orders').get().c;
  assert.strictEqual(after, before + 1, 'settling the bill raised the order');

  const raised = db.prepare(
    'SELECT * FROM lab_orders WHERE invoice_id = ? ORDER BY id DESC LIMIT 1').get(inv.body.id);
  assert.ok(raised.released_at, 'and released it, because the money is already in');
  assert.strictEqual(raised.referred_by, 'self');
  assert.strictEqual(raised.doctor_id, null);
  const items = db.prepare(
    'SELECT COUNT(*) AS c FROM lab_order_items WHERE order_id = ?').get(raised.id).c;
  assert.ok(items > 1, 'with the package expanded for the bench');
});

test('and a bill settled twice does not raise the order twice', async () => {
  const inv = db.prepare(
    `SELECT id FROM invoices WHERE patient_id = ? ORDER BY id DESC LIMIT 1`).get(ids.patient);
  const before = db.prepare('SELECT COUNT(*) AS c FROM lab_orders').get().c;
  // recalc runs on every touch of a bill, so it has to be safe to re-run.
  require('../src/services/billing').recalc(inv.id);
  require('../src/services/billing').recalc(inv.id);
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS c FROM lab_orders').get().c, before,
    'nothing is raised a second time');
});

// =============================================================== the referral
test('an outside doctor is recorded by name, and our own by their record', async () => {
  const outside = await api('POST', '/api/lab/walk-in', {
    patientId: ids.patient, referredBy: 'external', referrerName: 'Dr R. Kumar, Palayamkottai',
    tests: [ids.cbc.id],
  }, 'reception');
  assert.strictEqual(outside.status, 201, JSON.stringify(outside.body));
  assert.strictEqual(outside.body.order.referrer_name, 'Dr R. Kumar, Palayamkottai');
  assert.strictEqual(outside.body.order.doctor_id, null);

  const doctor = db.prepare("SELECT id FROM users WHERE role = 'doctor' AND active = 1").get();
  const internal = await api('POST', '/api/lab/walk-in', {
    patientId: ids.patient, referredBy: 'internal', doctorId: doctor.id, tests: [ids.cbc.id],
  }, 'reception');
  assert.strictEqual(internal.status, 201, JSON.stringify(internal.body));
  assert.strictEqual(internal.body.order.doctor_id, doctor.id,
    'a doctor of ours who sent them is named as such');

  // And the two that need a name are refused without one.
  const noName = await api('POST', '/api/lab/walk-in',
    { patientId: ids.patient, referredBy: 'external', tests: [ids.cbc.id] }, 'reception');
  assert.strictEqual(noName.status, 400);
  const noDoctor = await api('POST', '/api/lab/walk-in',
    { patientId: ids.patient, referredBy: 'internal', tests: [ids.cbc.id] }, 'reception');
  assert.strictEqual(noDoctor.status, 400);
});

test('reception may book with nothing chosen — the counter picks the package', async () => {
  const out = await api('POST', '/api/lab/walk-in',
    { patientId: ids.patient, referredBy: 'self' }, 'reception');
  assert.strictEqual(out.status, 201, JSON.stringify(out.body));
  assert.match(out.body.note, /package is chosen and billed/i);
  const items = db.prepare('SELECT COUNT(*) AS c FROM lab_order_items WHERE order_id = ?')
    .get(out.body.order.id).c;
  assert.strictEqual(items, 0, 'an empty order, waiting for the counter to fill it');
});

test('an enquiry is not a patient, and cannot be sent to the bench', async () => {
  const lead = await api('POST', '/api/patients',
    { firstName: 'Just', lastName: 'Asking', gender: 'female', age: 30,
      phone: '9000000702', stage: 'enquiry' }, 'reception');
  assert.strictEqual(lead.status, 201, JSON.stringify(lead.body));
  const refused = await api('POST', '/api/lab/walk-in',
    { patientId: lead.body.id, referredBy: 'self', tests: [ids.cbc.id] }, 'reception');
  assert.strictEqual(refused.status, 409);
  assert.match(refused.body.error, /registration/i);
});
