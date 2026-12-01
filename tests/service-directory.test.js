'use strict';
/**
 * The clinic's service directory board.
 *
 * Four hundred lines the clinic wrote itself, loaded with no rates, to be
 * priced by the owner. Three things have to hold, and the second is the one
 * that would cost real money.
 *
 * The board is all there, under its own codes, filed where a cashier looks.
 *
 * A line nobody has priced is refused at the counter rather than billed at
 * nothing. A rate of zero on a bill is the worst of the three possible
 * outcomes: the patient pays nothing, the bill looks complete, and the
 * clinic finds out at the month end. "Free" has to be sayable too — a
 * review inside seven days really is zero — so it is the act of pricing
 * that is recorded, not the figure.
 *
 * And the board does not duplicate the diagnostics catalogue. Most of its
 * laboratory and imaging lines are tests the ERP already sells; a second
 * CBC at a second price is how one patient is charged 200 and the next 350
 * for the same blood.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samiha-directory-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.SESSION_SECRET = 'test-secret';
process.env.BACKUP_HOUR = '';

require('../src/db/seed');
require('../src/db/catalogue').sync({ quiet: true });
const { db } = require('../src/db');
const directory = require('../src/db/serviceDirectory');
const app = require('../src/server');

let server;
let base;
const tokens = {};

async function api(method, p, body, as = 'admin') {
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
  for (const [as, email] of [['admin', 'admin@samiha.local'], ['cashier', 'cashier@samiha.local'],
    ['nurse', 'nurse@samiha.local']]) {
    const r = await api('POST', '/api/auth/login', { username: email, password: 'samiha@123' }, null);
    assert.strictEqual(r.status, 200, `login failed for ${email}`);
    tokens[as] = r.body.token;
  }
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ================================================================== the board
test('the whole board is loaded, under the clinic\'s own codes', () => {
  assert.strictEqual(directory.SERVICES.length, 399, 'every line off the sheet');
  assert.strictEqual(directory.DEPARTMENTS.length, 21);

  const placed = db.prepare(
    `SELECT COUNT(*) AS c FROM (
       SELECT directory_code FROM services WHERE directory_code IS NOT NULL
       UNION SELECT directory_code FROM lab_tests WHERE directory_code IS NOT NULL)`).get().c;
  const unmatched = directory.unmatched(db).length;
  assert.strictEqual(placed + unmatched, 399,
    'every line is either on the catalogue or on the list to check — none is simply lost');

  // The codes are the clinic's, and they are what the board is read by.
  const gim = db.prepare("SELECT * FROM services WHERE directory_code = 'SAM-GIM-001'").get();
  assert.ok(gim, 'the first line of the board is there');
  assert.strictEqual(gim.name, 'General Physician Consultation – New');
  assert.strictEqual(gim.department_name, 'General / Internal Medicine');
  assert.strictEqual(gim.uom, 'Per Visit');
  assert.strictEqual(gim.performed_by, 'Doctor');
  assert.strictEqual(gim.bill_group, 'Consultation');
});

test('every line the board brought in arrives with no rate', () => {
  /*
   * Only the lines that are new. A handful of the board's entries are
   * things the ERP already sold and already priced — an emergency
   * consultation, a suture removal — and those keep the rate the clinic is
   * charging today rather than being reset to nothing underneath it.
   */
  const fresh = db.prepare(
    "SELECT COUNT(*) AS c FROM services WHERE code LIKE 'SAM-%'").get().c;
  const unpriced = db.prepare(
    `SELECT COUNT(*) AS c FROM services
      WHERE code LIKE 'SAM-%' AND rate_set_at IS NULL AND price = 0`).get().c;
  assert.strictEqual(unpriced, fresh, 'the clinic prices its own board');
  assert.ok(fresh > 200, `and the board is substantial, got ${fresh}`);

  const matched = db.prepare(
    `SELECT COUNT(*) AS c FROM services
      WHERE directory_code IS NOT NULL AND code NOT LIKE 'SAM-%'`).get().c;
  assert.ok(matched > 0, 'and what the ERP already sold kept its own code and rate');
});

test('the board is filed where a cashier already looks', async () => {
  const board = (await api('GET', '/api/masters/catalogue', undefined, 'cashier')).body;
  const groups = Object.fromEntries(board.map((g) => [g.group, g.items]));
  for (const g of ['Consultation', 'Procedures & treatment', 'Nursing & ward',
    'Health packages', 'Front office & records']) {
    assert.ok(groups[g] && groups[g].length, `${g} is on the charge board`);
  }
  // Registration and certificates were going into "Ambulance & other", which
  // is not where anybody looks for them.
  assert.ok(groups['Front office & records'].some((i) => i.directory_code === 'SAM-ADM-001'));
});

// ============================================================ nothing at zero
test('the counter refuses a service nobody has priced', async () => {
  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const inv = await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'cashier');
  assert.strictEqual(inv.status, 201, JSON.stringify(inv.body));

  const svc = db.prepare(
    "SELECT * FROM services WHERE directory_code = 'SAM-INJ-001'").get();
  assert.ok(svc && !svc.rate_set_at, 'an injection off the board, not yet priced');

  const refused = await api('POST', `/api/billing/invoices/${inv.body.id}/items`,
    { refType: 'service', refId: svc.id, description: svc.name, qty: 1, unitPrice: 0 }, 'cashier');
  assert.strictEqual(refused.status, 400, JSON.stringify(refused.body));
  assert.match(refused.body.error, /no rate is set/i);
  assert.match(refused.body.error, /Services & Rates/);

  // A cashier quoting a real amount is doing something different, and may.
  const quoted = await api('POST', `/api/billing/invoices/${inv.body.id}/items`,
    { refType: 'service', refId: svc.id, description: svc.name, qty: 1, unitPrice: 120 }, 'cashier');
  assert.strictEqual(quoted.status, 201, JSON.stringify(quoted.body));
});

test('pricing it releases it, and zero is a price somebody can choose', async () => {
  const svc = db.prepare("SELECT * FROM services WHERE directory_code = 'SAM-NEB-001'").get();

  const saved = await api('PATCH', `/api/masters/services/${svc.id}`, { price: 150 }, 'admin');
  assert.strictEqual(saved.status, 200, JSON.stringify(saved.body));
  assert.strictEqual(saved.body.price, 150);
  assert.ok(saved.body.rate_set_at, 'and the decision is stamped, not just the figure');
  assert.ok(saved.body.rate_set_by, 'with whose decision it was');

  /*
   * Free on purpose. This is why the stamp exists at all: without it, a
   * service the clinic has decided not to charge for is indistinguishable
   * from one nobody has got to yet, and the counter would refuse it for
   * ever.
   */
  const free = db.prepare("SELECT * FROM services WHERE directory_code = 'SAM-GIM-002'").get();
  const zero = await api('PATCH', `/api/masters/services/${free.id}`, { price: 0 }, 'admin');
  assert.strictEqual(zero.status, 200);
  assert.ok(zero.body.rate_set_at, 'zero is a decision like any other');

  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const inv = await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'cashier');
  const added = await api('POST', `/api/billing/invoices/${inv.body.id}/items`,
    { refType: 'service', refId: free.id, description: free.name, qty: 1, unitPrice: 0 }, 'cashier');
  assert.strictEqual(added.status, 201,
    'a review the clinic gives away bills at zero because somebody said so');
});

test('only the owner and the administrator set a rate', async () => {
  const svc = db.prepare("SELECT * FROM services WHERE directory_code = 'SAM-INJ-002'").get();
  const refused = await api('PATCH', `/api/masters/services/${svc.id}`, { price: 90 }, 'nurse');
  assert.strictEqual(refused.status, 403);
  assert.strictEqual(
    db.prepare('SELECT rate_set_at FROM services WHERE id = ?').get(svc.id).rate_set_at, null);
});

// ====================================================== no second way to bill
test('a board line the ERP already sells is matched, not added beside it', () => {
  // The board lists a CBC; so does the diagnostics catalogue, and that row
  // is the one an order, a sample and a report hang off.
  const asService = db.prepare(
    "SELECT COUNT(*) AS c FROM services WHERE directory_code = 'SAM-LAB-001'").get().c;
  const asTest = db.prepare(
    "SELECT code, name FROM lab_tests WHERE directory_code = 'SAM-LAB-001'").get();
  assert.strictEqual(asService, 0, 'not added as a second billable service');
  assert.ok(asTest, 'the catalogue row carries the board code instead');
  assert.strictEqual(asTest.code, 'CBC');

  // And the board added no second way to bill anything.
  const dupes = db.prepare(
    `SELECT LOWER(name) AS n, COUNT(*) AS c FROM (
        SELECT name FROM services WHERE active = 1
        UNION ALL SELECT name FROM lab_tests WHERE active = 1)
      GROUP BY LOWER(name) HAVING c > 1`).all();
  for (const d of dupes) {
    const fromBoard = db.prepare(
      `SELECT COUNT(*) AS c FROM services WHERE active = 1 AND code LIKE 'SAM-%'
        AND LOWER(name) = ?`).get(d.n).c;
    assert.strictEqual(fromBoard, 0,
      `${d.n} is on the charge board twice and the board put one of them there`);
  }
});

test('what the catalogue already sold twice is reported, not left to the click', async () => {
  /*
   * Found on the way in and worth saying out loud: the catalogue carries
   * Haemoglobin as both HB and CBC-HB, at fifty rupees and sixty, and
   * Platelet count at a hundred and at eighty. Which one a patient pays
   * depends on which line the cashier clicks. Nothing here picks for them
   * — a bill already raised may name either — but the screen stops it
   * being invisible.
   */
  const d = await api('GET', '/api/masters/directory', undefined, 'admin');
  assert.strictEqual(d.status, 200);
  assert.ok(d.body.duplicates.length, 'the screen reports what is sellable twice');
  for (const dup of d.body.duplicates) {
    assert.ok(dup.rows.length > 1, `${dup.name} lists every copy`);
    assert.ok(dup.rows.every((r) => r.code), 'with the code of each, to choose between them');
  }
  const hb = d.body.duplicates.find((x) => x.name === 'haemoglobin');
  assert.ok(hb, 'haemoglobin among them');
  assert.deepStrictEqual(hb.rows.map((r) => r.code).sort(), ['CBC-HB', 'HB']);
});

test('what could not be matched is reported rather than guessed at', async () => {
  const left = directory.unmatched(db);
  assert.ok(left.length, 'the diagnostic lines whose wording differs are held back');
  for (const row of left) {
    assert.ok(['LAB', 'XRY', 'USG', 'ECG'].includes(row.code.split('-')[1]),
      `${row.code}: only diagnostics are ever held back — everything else is added`);
  }

  const d = await api('GET', '/api/masters/directory', undefined, 'admin');
  assert.strictEqual(d.status, 200);
  assert.strictEqual(d.body.unmatched.length, left.length,
    'and the screen shows them, so somebody who knows the clinic can place them');
  assert.ok(d.body.departments.length >= 21);
  assert.ok(d.body.totals.lines > 300);
});

test('loading the board twice changes nothing', () => {
  const before = db.prepare('SELECT COUNT(*) AS c FROM services').get().c;
  // A rate the clinic has set must survive every restart there will ever be.
  const svc = db.prepare("SELECT * FROM services WHERE directory_code = 'SAM-NEB-001'").get();
  const out = directory.sync(db, { quiet: true });
  assert.strictEqual(db.prepare('SELECT COUNT(*) AS c FROM services').get().c, before,
    'no second copy of anything');
  assert.strictEqual(out.added, 0);
  const after = db.prepare('SELECT price, rate_set_at FROM services WHERE id = ?').get(svc.id);
  assert.strictEqual(after.price, svc.price, 'and the rate is exactly where the clinic left it');
  assert.strictEqual(after.rate_set_at, svc.rate_set_at);
});
