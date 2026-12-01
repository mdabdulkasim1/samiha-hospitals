'use strict';
/**
 * What the clinic charges for, and which bill each charge lands on.
 *
 * The rule that matters here is the one about medicines. An in-patient's go on
 * the hospital's running bill and are settled at discharge with the bed and the
 * nursing. An out-patient's are a counter sale: the pharmacy prints its own
 * bill and takes the money there, because the medicines leave with the patient
 * whether or not they ever get back to the cashier.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samiha-bill-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.BACKUP_HOUR = '';
process.env.SESSION_SECRET = 'test-secret';

require('../src/db/seed');
const { db } = require('../src/db');
const app = require('../src/server');

let server;
let base;
const tokens = {};
const ids = {};

async function api(method, p, body, as = 'admin') {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(tokens[as] ? { Authorization: `Bearer ${tokens[as]}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json };
}

const round2 = (n) => Math.round(n * 100) / 100;

const newPatient = async (tag) => (await api('POST', '/api/patients', {
  firstName: tag, lastName: 'Payer', phone: `98460${String(Date.now()).slice(-5)}`,
  gender: 'male', age: 40, consentTreatment: true,
}, 'reception')).body.id;

test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  for (const [as, email] of [
    ['admin', 'admin@samiha.local'], ['reception', 'reception@samiha.local'],
    ['cashier', 'cashier@samiha.local'], ['pharmacy', 'pharmacy@samiha.local'],
    ['ward', 'ward@samiha.local'], ['imran', 'imran@samiha.local'],
  ]) {
    const r = await api('POST', '/api/auth/login', { username: email, password: 'samiha@123' }, null);
    assert.strictEqual(r.status, 200, `login failed for ${email}`);
    tokens[as] = r.body.token;
  }
  ids.imran = db.prepare("SELECT id FROM users WHERE email = 'imran@samiha.local'").get().id;
  ids.para = db.prepare("SELECT id FROM drugs WHERE code = 'PARA500'").get().id;
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ----------------------------------------------------------- the service board
test('the service board carries every department the clinic consults in', async () => {
  const depts = (await api('GET', '/api/masters/departments', undefined, 'reception')).body;
  const specialist = depts.filter((d) => d.kind === 'specialist').map((d) => d.name);

  for (const name of ['General Practitioner (GP)', 'Internal Medicine', 'Pediatrics', 'Gynecology',
    'Cardiology', 'Dentist', 'Dermatology', 'Orthopedics', 'Oncology',
    'Neurology', 'General Surgeon']) {
    assert.ok(specialist.includes(name), `${name} should be a specialist department`);
  }
  // The general practitioner is where most patients start, so it leads the list.
  assert.strictEqual(specialist[0], 'General Practitioner (GP)');
});

test('a department added to the app reaches a clinic that was set up before it', () => {
  const { sync } = require('../src/db/catalogue');

  // An install from before these existed, with the clinic's own edits on top.
  db.prepare("DELETE FROM departments WHERE code IN ('GP', 'ONC', 'NEU', 'SUR')").run();
  db.prepare("UPDATE departments SET name = 'Cardiology & Echo', sort_order = 2 WHERE code = 'CAR'").run();
  db.prepare("UPDATE departments SET active = 0 WHERE code = 'DEN'").run();

  const { added } = sync({ quiet: true });
  assert.strictEqual(added.departments, 4, 'the four missing departments should arrive');

  const row = (code) => db.prepare('SELECT * FROM departments WHERE code = ?').get(code);
  assert.strictEqual(row('GP').kind, 'specialist');
  assert.strictEqual(row('ONC').name, 'Oncology');
  assert.strictEqual(row('NEU').name, 'Neurology');
  assert.strictEqual(row('SUR').name, 'General Surgeon');
  assert.strictEqual(row('SUR').kind, 'specialist');

  // And nothing the clinic decided is undone by a restart.
  assert.strictEqual(row('CAR').name, 'Cardiology & Echo', 'a rename must survive');
  assert.strictEqual(row('CAR').sort_order, 2, 'a reorder must survive');
  assert.strictEqual(row('DEN').active, 0, 'a department switched off must stay off');

  // Running again changes nothing.
  assert.strictEqual(sync({ quiet: true }).added.departments, 0);
});

// ------------------------------------------------------------- the catalogue
test('the catalogue offers every billable item, filed where a cashier looks', async () => {
  const groups = (await api('GET', '/api/masters/catalogue', undefined, 'reception')).body;
  const names = groups.map((g) => g.group);
  for (const wanted of ['Consultation', 'Procedures & treatment', 'Blood tests',
    'X-ray', 'Ultrasound & Doppler', 'ECG & heart', 'Nursing & ward']) {
    assert.ok(names.includes(wanted), `no "${wanted}" group — got ${names.join(', ')}`);
  }
  // Consultation comes before ambulance: the order of a visit, not the alphabet.
  assert.ok(names.indexOf('Consultation') < names.indexOf('Ambulance & other'));

  const all = groups.flatMap((g) => g.items);
  assert.ok(all.length >= 90, `expected a real catalogue, got ${all.length} items`);
  assert.ok(all.every((i) => i.kind === 'service' || i.kind === 'test'));
  assert.ok(all.every((i) => i.name && i.code), 'every item is named and coded');

  // Nothing is listed twice under two groups.
  const keys = all.map((i) => `${i.kind}:${i.id}`);
  assert.strictEqual(new Set(keys).size, keys.length);

  // An X-ray is filed under X-ray, not lumped in with the scans.
  const xray = groups.find((g) => g.group === 'X-ray').items;
  // The Manitham card spells it "X-RAY Chest PA", so the study is what is
  // checked rather than one house's capitalisation of it.
  assert.ok(xray.some((i) => /x-?\s?ray chest/i.test(i.name)));
  assert.ok(!xray.some((i) => /Ultrasound/.test(i.name)), 'an ultrasound is not an X-ray');
});

test('a bill group is for the cashier and does not disturb the clinical category', async () => {
  // The report's shape depends on the clinical category: a scan reads as
  // findings and an impression, a blood test as numbers. Regrouping the
  // catalogue for billing must not have touched that.
  const rows = db.prepare("SELECT category, bill_group, name FROM lab_tests WHERE active = 1").all();
  assert.ok(rows.every((r) => ['lab', 'radiology', 'cardiology'].includes(r.category)),
    'clinical categories must stay within the set the reports understand');
  assert.ok(rows.every((r) => r.bill_group), 'every test is filed somewhere for billing');

  const usg = rows.find((r) => /abdomen/i.test(r.name) && /Ultrasound/.test(r.bill_group));
  assert.ok(usg, 'the catalogue still carries an abdominal scan');
  assert.strictEqual(usg.category, 'radiology', 'still reported as imaging');
  assert.strictEqual(usg.bill_group, 'Ultrasound & Doppler', 'but billed under its own heading');
});

test('management sets a rate; the desk may read it but not change it', async () => {
  const svc = db.prepare("SELECT * FROM services WHERE code = 'PROC-NEB'").get();

  const set = await api('PATCH', `/api/masters/services/${svc.id}`, { price: 275 }, 'admin');
  assert.strictEqual(set.status, 200, JSON.stringify(set.body));
  assert.strictEqual(set.body.price, 275);

  const refused = await api('PATCH', `/api/masters/services/${svc.id}`, { price: 5 }, 'reception');
  assert.strictEqual(refused.status, 403, 'the front desk does not set the tariff');
  assert.strictEqual(db.prepare('SELECT price FROM services WHERE id = ?').get(svc.id).price, 275);

  const negative = await api('PATCH', `/api/masters/services/${svc.id}`, { price: -10 }, 'admin');
  assert.strictEqual(negative.status, 400);

  // A test's rate is the lab's and management's.
  const test0 = db.prepare("SELECT * FROM lab_tests WHERE code = 'XR-CHEST'").get();
  assert.strictEqual((await api('PATCH', `/api/masters/lab-tests/${test0.id}`, { price: 450 }, 'admin')).status, 200);
  assert.strictEqual((await api('PATCH', `/api/masters/lab-tests/${test0.id}`, { price: 1 }, 'reception')).status, 403);
});

test('a re-seed never overwrites a rate the clinic has set', async () => {
  const svc = db.prepare("SELECT * FROM services WHERE code = 'PROC-NEB'").get();
  assert.strictEqual(svc.price, 275, 'set by the previous test');
  delete require.cache[require.resolve('../src/db/seed')];
  require('../src/db/seed');
  assert.strictEqual(db.prepare("SELECT price FROM services WHERE code = 'PROC-NEB'").get().price, 275,
    'seeding again must not put the starting figure back');
});

// --------------------------------------------------------------- the discount
test('a discount comes off the bill, as rupees or as a percentage', async () => {
  const patientId = await newPatient('Disc');
  const inv = (await api('POST', '/api/billing/invoices', { patientId, kind: 'opd' }, 'cashier')).body;
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { description: 'Consultation', qty: 1, unitPrice: 500 }, 'cashier');
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { description: 'X-Ray Chest PA', qty: 1, unitPrice: 500 }, 'cashier');

  const flat = await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { amount: 150, reason: 'Goodwill' }, 'cashier');
  assert.strictEqual(flat.status, 200, JSON.stringify(flat.body));
  assert.strictEqual(flat.body.bill_discount, 150);
  assert.strictEqual(flat.body.net, 850, '1000 less 150');
  assert.strictEqual(flat.body.bill_discount_reason, 'Goodwill');

  // A percentage is stored as the rupees it came to, not as the percentage.
  const pct = await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { pct: 10, reason: 'Staff' }, 'cashier');
  assert.strictEqual(pct.body.bill_discount, 100, '10% of 1000');
  assert.strictEqual(pct.body.net, 900);

  // It replaces rather than accumulates: setting it twice is not 250 off.
  assert.strictEqual(pct.body.gross, 1000);

  // Adding a charge afterwards leaves the discount as the rupees it was.
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { description: 'Dressing', qty: 1, unitPrice: 200 }, 'cashier');
  const after = (await api('GET', `/api/billing/invoices/${inv.id}`, undefined, 'cashier')).body;
  assert.strictEqual(after.bill_discount, 100, 'still the rupees that were given');
  assert.strictEqual(after.net, 1100, '1200 less 100');
});

test('a discount cannot exceed the bill, or undo money already taken', async () => {
  const patientId = await newPatient('Guard');
  const inv = (await api('POST', '/api/billing/invoices', { patientId, kind: 'opd' }, 'cashier')).body;
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { description: 'Consultation', qty: 1, unitPrice: 400 }, 'cashier');

  assert.strictEqual((await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { amount: 500 }, 'cashier')).status, 400, 'more than the bill');
  assert.strictEqual((await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { amount: -50 }, 'cashier')).status, 400, 'a negative discount is a charge');
  assert.strictEqual((await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { pct: 140 }, 'cashier')).status, 400, 'no such percentage');

  /*
   * The order the counter actually works in: decide the discount, then take
   * what is left, in full. Discounting down to what is still owed is fine.
   */
  const ok = await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { amount: 100 }, 'cashier');
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.body.net, 300);
  assert.strictEqual(ok.body.balance, 300);

  await api('POST', `/api/billing/invoices/${inv.id}/payments`,
    { amount: 300, mode: 'cash' }, 'cashier');

  // And once the money is in, a further discount would owe the patient a refund.
  const tooLate = await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { amount: 200 }, 'cashier');
  assert.strictEqual(tooLate.status, 409);
  assert.match(tooLate.body.error || tooLate.body.message || '', /refund/i);

  const settled = (await api('GET', `/api/billing/invoices/${inv.id}`, undefined, 'cashier')).body;
  assert.strictEqual(settled.status, 'paid', 'and the refusal left the settled bill alone');
  assert.strictEqual(settled.balance, 0);
});

test('a doctor cannot discount a bill', async () => {
  const patientId = await newPatient('NoDisc');
  const inv = (await api('POST', '/api/billing/invoices', { patientId, kind: 'opd' }, 'cashier')).body;
  assert.strictEqual((await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`,
    { amount: 10 }, 'imran')).status, 403);
});

// ------------------------------------------------------- where medicines land
test('an out-patient pays for medicines at the pharmacy, on their own bill', async () => {
  const patientId = await newPatient('Walkin');
  const visit = (await api('POST', '/api/visits/arrive',
    { patientId, doctorId: ids.imran, visitType: 'opd', reasonForVisit: 'Fever' }, 'reception')).body;
  const visitId = visit.id || visit.visit.id;

  const visitInvoice = (await api('POST', `/api/visits/${visitId}/prepare-bill`, {}, 'cashier')).body;
  const netBefore = visitInvoice.net;

  const sale = await api('POST', '/api/pharmacy/dispense',
    { patientId, visitId, items: [{ drugId: ids.para, qty: 10 }] }, 'pharmacy');
  assert.strictEqual(sale.status, 201, JSON.stringify(sale.body));

  // The medicines are on a pharmacy bill of their own...
  const pharmacyInvoice = db.prepare('SELECT * FROM invoices WHERE id = ?')
    .get(db.prepare('SELECT invoice_id FROM pharmacy_sales WHERE id = ?').get(sale.body.sale.id).invoice_id);
  assert.strictEqual(pharmacyInvoice.kind, 'pharmacy');
  assert.notStrictEqual(pharmacyInvoice.id, visitInvoice.id, 'not the visit bill');
  assert.strictEqual(round2(pharmacyInvoice.net), round2(sale.body.sale.net));

  // ...and the hospital bill is untouched by them.
  const after = (await api('GET', `/api/billing/invoices/${visitInvoice.id}`, undefined, 'cashier')).body;
  assert.strictEqual(after.net, netBefore, 'the visit bill did not move');
  assert.ok(!after.items.some((i) => i.ref_type === 'pharmacy'),
    'no medicine line on the hospital bill');
});

test('an in-patient\'s medicines go onto the hospital bill', async () => {
  const patientId = await newPatient('Admitted');
  const wards = (await api('GET', '/api/ipd/wards', undefined, 'ward')).body;
  const bed = wards.wards.flatMap((w) => w.beds).find((b) => b.status === 'vacant');
  assert.ok(bed, 'a vacant bed is required');

  const adm = await api('POST', '/api/ipd/admissions', {
    patientId, doctorId: ids.imran, bedId: bed.id, admissionType: 'planned',
    reason: 'Observation', attendantName: 'Kumar', attendantPhone: '9000000111',
  }, 'ward');
  assert.strictEqual(adm.status, 201, JSON.stringify(adm.body));
  const admissionId = adm.body.id;

  const before = db.prepare(
    "SELECT * FROM invoices WHERE admission_id = ? AND status != 'cancelled' ORDER BY id DESC LIMIT 1"
  ).get(admissionId);

  const sale = await api('POST', '/api/pharmacy/dispense',
    { patientId, admissionId, items: [{ drugId: ids.para, qty: 6 }] }, 'pharmacy');
  assert.strictEqual(sale.status, 201, JSON.stringify(sale.body));

  const invoiceId = db.prepare('SELECT invoice_id FROM pharmacy_sales WHERE id = ?')
    .get(sale.body.sale.id).invoice_id;
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);

  assert.strictEqual(inv.admission_id, admissionId, 'billed to the admission');
  assert.strictEqual(inv.kind, 'ipd', 'it is the hospital bill, not a pharmacy one');
  if (before) assert.strictEqual(inv.id, before.id, 'the admission keeps one running bill');

  const full = (await api('GET', `/api/billing/invoices/${inv.id}`, undefined, 'cashier')).body;
  const line = full.items.find((i) => i.ref_type === 'pharmacy');
  assert.ok(line, 'the medicines are a line on the hospital bill');
  assert.strictEqual(round2(line.amount), round2(sale.body.sale.net));

  // A second issue joins the same bill rather than opening another.
  await api('POST', '/api/pharmacy/dispense',
    { patientId, admissionId, items: [{ drugId: ids.para, qty: 4 }] }, 'pharmacy');
  const count = db.prepare(
    "SELECT COUNT(*) c FROM invoices WHERE admission_id = ? AND status != 'cancelled'"
  ).get(admissionId).c;
  assert.strictEqual(count, 1, 'one running bill for the stay');
  const both = db.prepare(
    "SELECT COUNT(*) c FROM invoice_items WHERE invoice_id = ? AND ref_type = 'pharmacy'"
  ).get(inv.id).c;
  assert.strictEqual(both, 2, 'both issues are on it');
});

test('a walk-in with no visit at all still gets a pharmacy bill', async () => {
  const patientId = await newPatient('Counter');
  const sale = await api('POST', '/api/pharmacy/dispense',
    { patientId, items: [{ drugId: ids.para, qty: 3 }] }, 'pharmacy');
  assert.strictEqual(sale.status, 201, JSON.stringify(sale.body));
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(
    db.prepare('SELECT invoice_id FROM pharmacy_sales WHERE id = ?').get(sale.body.sale.id).invoice_id);
  assert.strictEqual(inv.kind, 'pharmacy');
  assert.strictEqual(inv.visit_id, null);
});

// ------------------------------------------------------- the in-patient bill
test('an in-patient charge reaches the bill as it is made, not at discharge', async () => {
  const patientId = await newPatient('Running');
  const wards = (await api('GET', '/api/ipd/wards', undefined, 'ward')).body;
  const bed = wards.wards.flatMap((w) => w.beds).find((b) => b.status === 'vacant');
  const adm = (await api('POST', '/api/ipd/admissions', {
    patientId, doctorId: ids.imran, bedId: bed.id, admissionType: 'planned',
    reason: 'Observation', attendantName: 'Devi', attendantPhone: '9000000444',
  }, 'ward')).body;

  const charge = await api('POST', `/api/ipd/admissions/${adm.id}/charges`,
    { description: 'Nursing charges — per day', qty: 1, unitPrice: 400 }, 'ward');
  assert.strictEqual(charge.status, 201, JSON.stringify(charge.body));
  assert.strictEqual(charge.body.billed, 1, 'it goes on the bill straight away');

  const full = (await api('GET', `/api/ipd/admissions/${adm.id}`, undefined, 'cashier')).body;
  assert.ok(full.invoice, 'the stay has a running bill');
  assert.strictEqual(full.invoice.gross, 400);
  const line = full.invoice.items.find((i) => i.ref_type === 'ip_charge');
  assert.ok(line, 'the charge is a line on it');
  assert.strictEqual(line.amount, 400);

  ids.runningAdmission = adm.id;
  ids.runningInvoice = full.invoice.id;
  ids.runningBed = bed.id;
});

test('a discount can be given on a stay, against what is on the bill', async () => {
  const id = ids.runningAdmission;
  await api('POST', `/api/ipd/admissions/${id}/charges`,
    { description: 'IV cannulation', qty: 1, unitPrice: 200 }, 'ward');

  const before = (await api('GET', `/api/billing/invoices/${ids.runningInvoice}`, undefined, 'cashier')).body;
  assert.strictEqual(before.gross, 600);

  const disc = await api('POST', `/api/billing/invoices/${ids.runningInvoice}/bill-discount`,
    { amount: 100, reason: 'Goodwill' }, 'cashier');
  assert.strictEqual(disc.status, 200, JSON.stringify(disc.body));
  assert.strictEqual(disc.body.net, 500);

  // A ward nurse may add charges but does not give money away.
  assert.strictEqual((await api('POST', `/api/billing/invoices/${ids.runningInvoice}/bill-discount`,
    { amount: 10 }, 'ward')).status, 403);
});

test('discharge posts the bed and does not bill a charge twice', async () => {
  const id = ids.runningAdmission;
  const before = (await api('GET', `/api/billing/invoices/${ids.runningInvoice}`, undefined, 'cashier')).body;
  const chargeLines = before.items.filter((i) => i.ref_type === 'ip_charge').length;
  assert.strictEqual(chargeLines, 2);

  /*
   * Discharging posts the bed first and only then looks at the balance, so the
   * first attempt is expected to be refused: the bed charge it just added is
   * itself the outstanding amount. The desk settles and discharges again,
   * which is what makes this a real test of the double-post guard — the second
   * run walks the same posting loop over charges already on the bill.
   */
  const body = {
    dischargeType: 'recovered', finalDiagnosis: 'Resolved',
    courseInHospital: 'Uneventful', dischargeAdvice: 'Rest',
  };
  const firstTry = await api('POST', `/api/ipd/admissions/${id}/discharge`, body, 'cashier');
  assert.strictEqual(firstTry.status, 409, 'the bed charge is now outstanding');

  const owed = (await api('GET', `/api/billing/invoices/${ids.runningInvoice}`, undefined, 'cashier')).body;
  await api('POST', `/api/billing/invoices/${ids.runningInvoice}/payments`,
    { amount: owed.balance, mode: 'cash' }, 'cashier');

  const out = await api('POST', `/api/ipd/admissions/${id}/discharge`, body, 'cashier');
  assert.strictEqual(out.status, 200, JSON.stringify(out.body));

  const after = (await api('GET', `/api/billing/invoices/${ids.runningInvoice}`, undefined, 'cashier')).body;
  assert.strictEqual(after.items.filter((i) => i.ref_type === 'ip_charge').length, chargeLines,
    'the charges already posted must not be posted again');
  assert.strictEqual(after.items.filter((i) => i.ref_type === 'room').length, 1,
    'the bed is posted at discharge, and only once across both attempts');

  // The discount survives discharge as the rupee figure it was.
  assert.strictEqual(after.bill_discount, 100);
});

// --------------------------------------------------- who is still to be paid
test('the collections list walks the day, and only the bills are money', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const doctorId = ids.imran;

  /*
   * Two appointments today, at fixed times rather than at whatever the
   * availability endpoint still has free.
   *
   * Asking for free slots made this test depend on the clock: it only passed
   * while the doctor's last session of the day was still open, so it failed
   * every evening and all Sunday afternoon, when the one Sunday session ends
   * at noon. The list under test is the day's collections, and an appointment
   * at nine is on it at four o'clock whether it was kept or not — which is the
   * more useful case anyway, since a booking nobody turned up for is exactly
   * what the desk is chasing.
   */
  const free = [`${today} 08:05:00`, `${today} 08:10:00`];

  // Booked, has not walked in.
  const booked = await newPatient('Booked');
  await api('POST', '/api/appointments',
    { doctorId, patientId: booked, scheduledAt: free[0], reason: 'Review' }, 'reception');

  // Arrived, nothing raised yet.
  const arrived = await newPatient('Arrived');
  await api('POST', '/api/appointments',
    { doctorId, patientId: arrived, scheduledAt: free[1], reason: 'Fever' }, 'reception');
  await api('POST', '/api/visits/arrive',
    { patientId: arrived, doctorId, visitType: 'opd', reasonForVisit: 'Fever' }, 'reception');

  // Walked in, bill raised and unpaid.
  const walkin = await newPatient('Walkin');
  const v = (await api('POST', '/api/visits/arrive',
    { patientId: walkin, doctorId, visitType: 'opd', reasonForVisit: 'Cough' }, 'reception')).body;
  const visitId = v.id || v.visit.id;
  const inv = (await api('POST', `/api/visits/${visitId}/prepare-bill`, {}, 'cashier')).body;
  assert.ok(inv && inv.id, 'a bill was raised: ' + JSON.stringify(inv));
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { description: 'Consultation', qty: 1, unitPrice: 500 }, 'cashier');

  const res = await api('GET', '/api/billing/pending', undefined, 'cashier');
  assert.strictEqual(res.status, 200, JSON.stringify(res.body));
  const row = (id) => res.body.rows.find((r) => r.patient_id === id);

  assert.strictEqual(row(booked).state, 'expected', 'booked but not arrived');
  assert.strictEqual(row(booked).visit_id, null);
  assert.strictEqual(row(arrived).state, 'awaiting_bill', 'here, nothing raised');
  assert.strictEqual(row(walkin).state, 'to_collect', 'a bill with a balance');
  assert.strictEqual(row(walkin).balance, 500);

  // A patient who has not arrived is not money the cashier can collect.
  assert.strictEqual(row(booked).balance, null);
  const t = res.body.totals;
  assert.ok(t.expected >= 1 && t.awaitingBill >= 1 && t.toCollect >= 1);
  assert.strictEqual(t.amountToCollect,
    round2(res.body.rows.filter((r) => r.state === 'to_collect')
      .reduce((a, r) => a + Number(r.balance), 0)),
    'the headline must be the sum of the rows behind it');

  // Everyone booked or arrived today is on the list exactly once.
  const ids2 = res.body.rows.map((r) => `${r.appointment_id}:${r.visit_id}`);
  assert.strictEqual(new Set(ids2).size, ids2.length, 'nobody is listed twice');

  ids.pendingInvoice = inv.id;
  ids.pendingPatient = walkin;
});

test('collecting the money moves the patient off the list', async () => {
  const before = (await api('GET', '/api/billing/pending', undefined, 'cashier')).body;
  const was = before.rows.find((r) => r.patient_id === ids.pendingPatient);
  assert.strictEqual(was.state, 'to_collect');

  await api('POST', `/api/billing/invoices/${ids.pendingInvoice}/payments`,
    { amount: was.balance, mode: 'cash' }, 'cashier');

  const after = (await api('GET', '/api/billing/pending', undefined, 'cashier')).body;
  const now = after.rows.find((r) => r.patient_id === ids.pendingPatient);
  assert.strictEqual(now.state, 'settled');
  assert.strictEqual(after.totals.toCollect, before.totals.toCollect - 1);
  assert.strictEqual(after.totals.amountToCollect,
    round2(before.totals.amountToCollect - was.balance));
});

test('the collections list is the money desk\'s, and nobody else\'s', async () => {
  // The counter and the counsellor collect; the front desk books and registers.
  assert.strictEqual((await api('GET', '/api/billing/pending', undefined, 'cashier')).status, 200);
  for (const as of ['imran', 'reception', 'pharmacy']) {
    assert.strictEqual((await api('GET', '/api/billing/pending', undefined, as)).status, 403,
      `${as} has no business with the day's collections`);
  }
  assert.strictEqual((await api('GET', '/api/billing/pending', undefined, null)).status, 401);
});

test('reception books and registers; the cashier bills', async () => {
  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();

  // Every way into a bill is closed to the front desk.
  assert.strictEqual((await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'reception')).status, 403);
  for (const path of ['/api/billing/invoices', '/api/billing/daybook']) {
    assert.strictEqual((await api('GET', path, undefined, 'reception')).status, 403, path);
  }

  // Including the two steps of a visit that are really money.
  const visit = (await api('POST', '/api/visits/arrive',
    { patientId: patient.id, visitType: 'opd', reasonForVisit: 'Role check' }, 'reception')).body;
  const visitId = visit.id || visit.visit.id;
  assert.strictEqual((await api('POST', `/api/visits/${visitId}/prepare-bill`, {}, 'reception')).status, 403);
  assert.strictEqual((await api('POST', `/api/visits/${visitId}/check-out`, {}, 'reception')).status, 403);

  // What reception does keep is the desk's own work.
  assert.strictEqual((await api('GET', '/api/patients?limit=1', undefined, 'reception')).status, 200);

  // And the cashier can do all of it.
  assert.strictEqual((await api('POST', `/api/visits/${visitId}/prepare-bill`, {}, 'cashier')).status, 200);

  // A patient's record carries no money to the front desk either.
  const seen = (await api('GET', `/api/patients/${patient.id}`, undefined, 'reception')).body;
  assert.strictEqual(seen.invoices, null, 'no invoices');
  assert.strictEqual(seen.outstanding, null, 'and no balance');
  const byCashier = (await api('GET', `/api/patients/${patient.id}`, undefined, 'cashier')).body;
  assert.ok(Array.isArray(byCashier.invoices), 'the cashier sees them');
  assert.strictEqual(typeof byCashier.outstanding, 'number');
});

// ------------------------------------------------------------- the formulary
test('the clinic\'s starter formulary is loaded and stocked, but priced by nobody', async () => {
  const formulary = require('../src/db/formulary');
  assert.ok(formulary.length >= 90, `expected the full list, got ${formulary.length}`);

  const codes = formulary.map((f) => f[0]);
  assert.strictEqual(new Set(codes).size, codes.length, 'every item has its own code');

  for (const [code, name, generic, form, , category] of formulary) {
    assert.ok(code && name && generic && form && category, `incomplete row: ${code}`);
  }

  const loaded = db.prepare('SELECT COUNT(*) c FROM drugs WHERE category IS NOT NULL').get().c;
  assert.strictEqual(loaded, formulary.length, 'all of it reached the drug master');

  // No rate is invented: an MRP comes off the pack at goods receipt.
  assert.strictEqual(
    db.prepare('SELECT COUNT(*) c FROM drugs WHERE category IS NOT NULL AND mrp > 0').get().c, 0);

  /*
   * The shelf is stocked from the sheet's own opening quantity, so a new
   * install has a pharmacy that can dispense rather than a list it cannot.
   * The quantity is the clinic's; the price is still nobody's, and the batch
   * says so by carrying no MRP.
   */
  const stocked = db.prepare(
    `SELECT d.code, b.qty_available, b.mrp FROM drug_batches b JOIN drugs d ON d.id = b.drug_id
      WHERE d.category IS NOT NULL`
  ).all();
  const withQty = formulary.filter((f) => f[8] > 0);
  assert.strictEqual(stocked.length, withQty.length, 'every item with a suggested quantity is on the shelf');
  assert.ok(stocked.every((b) => b.mrp === 0), 'and none of it carries an invented price');

  const para = stocked.find((b) => b.code === 'PARA-500MG-TAB');
  assert.strictEqual(para.qty_available, 1000, "the sheet's own quantity, not a made-up one");

  // Every item can be labelled the day it is loaded.
  assert.strictEqual(db.prepare(
    "SELECT COUNT(*) c FROM drugs WHERE barcode IS NULL OR barcode = ''").get().c, 0);
  const bc = db.prepare('SELECT barcode FROM drugs').all().map((d) => d.barcode);
  assert.strictEqual(new Set(bc).size, bc.length, 'barcodes are unique');
});

test('the scheduled medicines on the list are flagged as scheduled', async () => {
  const scheduled = db.prepare(
    "SELECT code, name FROM drugs WHERE schedule_type IN ('H1','X') AND category IS NOT NULL").all();
  const names = scheduled.map((d) => d.name).join(' ');
  assert.match(names, /Tramadol/, 'Tramadol is Schedule H1 and must be flagged');
  assert.match(names, /Diazepam/, 'Diazepam is Schedule H1 and must be flagged');

  // A dressing pad is not a scheduled drug and must not be treated as one.
  const gauze = db.prepare("SELECT * FROM drugs WHERE code LIKE 'GAUZE%'").get();
  assert.ok(gauze, 'the consumables are on the list too');
  assert.ok(!['H', 'H1', 'X'].includes(gauze.schedule_type || ''),
    'a bandage roll does not need a prescription');
});

test('a formulary item gets its price from the pack that arrives', async () => {
  const drug = db.prepare("SELECT * FROM drugs WHERE code = 'PARA-500MG-TAB'").get();
  assert.ok(drug, 'the item is on the formulary');
  assert.strictEqual(drug.mrp, 0, 'no price until goods arrive');

  // It is on the shelf from the starter list, unpriced, so a delivery adds to
  // a shelf that already holds something rather than filling an empty one.
  const stockBefore = db.prepare(
    'SELECT COALESCE(SUM(qty_available),0) q FROM drug_batches WHERE drug_id = ?').get(drug.id).q;
  assert.strictEqual(stockBefore, 1000, "the sheet's opening quantity");

  // Suppliers are the clinic's own, so none is seeded — the pharmacy adds
  // its distributor before the first goods-received note.
  const supplier = (await api('POST', '/api/stock/suppliers',
    { name: 'Melapalayam Distributors', phone: '9840011223' }, 'pharmacy')).body;
  assert.ok(supplier && supplier.id, JSON.stringify(supplier));
  const grn = await api('POST', '/api/stock/purchases', {
    supplierId: supplier.id, invoiceNo: 'MD-1001',
    items: [{ drugId: drug.id, batchNo: 'B-2601', expiryDate: '2028-06-30',
      qty: 500, purchasePrice: 0.9, mrp: 1.6 }],
  }, 'pharmacy');
  assert.strictEqual(grn.status, 201, JSON.stringify(grn.body));

  const after = db.prepare(
    'SELECT COALESCE(SUM(qty_available),0) q FROM drug_batches WHERE drug_id = ?').get(drug.id).q;
  assert.strictEqual(after, stockBefore + 500, 'the delivery is added to what was already there');
  const batch = db.prepare(
    'SELECT * FROM drug_batches WHERE drug_id = ? AND batch_no = ?').get(drug.id, 'B-2601');
  assert.strictEqual(batch.mrp, 1.6, 'the price comes off the pack that arrived');

  // A goods-received note prices the medicine, so it can be sold now.
  const priced = db.prepare('SELECT mrp FROM drugs WHERE id = ?').get(drug.id).mrp;
  assert.strictEqual(priced, 1.6);
});

// ------------------------------------------------------------- paying by UPI
test('a bill carries a UPI code for what is still owed', async () => {
  const set = await api('PATCH', '/api/admin/clinic', {
    'clinic.upiId': 'samiha@okicici', 'clinic.upiName': 'SAMIHA POLYCLINIC',
  }, 'admin');
  assert.strictEqual(set.status, 200, JSON.stringify(set.body));

  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const inv = (await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'cashier')).body;
  await api('POST', `/api/billing/invoices/${inv.id}/items`,
    { refType: 'service', description: 'Dressing', qty: 1, unitPrice: 250 }, 'cashier');

  const pay = (await api('GET', `/api/billing/invoices/${inv.id}/upi`, undefined, 'cashier')).body;
  assert.strictEqual(pay.configured, true);
  assert.strictEqual(pay.amount, 250);
  assert.ok(pay.uri.startsWith('upi://pay?'));
  const q = new URLSearchParams(pay.uri.slice('upi://pay?'.length));
  assert.strictEqual(q.get('pa'), 'samiha@okicici', 'the clinic’s own account');
  assert.strictEqual(q.get('pn'), 'SAMIHA POLYCLINIC');
  assert.strictEqual(q.get('am'), '250.00', 'to the paisa, as a UPI app reads it');
  assert.strictEqual(q.get('cu'), 'INR');
  assert.strictEqual(q.get('tr'), inv.invoice_no, 'so the money that lands names the bill it paid');
  assert.ok(pay.svg.startsWith('<svg'), 'and it is drawn ready for the printed bill');

  // Discounted: the code asks for what is owed after it, not the gross. This
  // is the whole point of drawing it from the balance rather than the bill.
  await api('POST', `/api/billing/invoices/${inv.id}/bill-discount`, { amount: 100 }, 'cashier');
  const rest = (await api('GET', `/api/billing/invoices/${inv.id}/upi`, undefined, 'cashier')).body;
  assert.strictEqual(rest.amount, 150);
  assert.strictEqual(new URLSearchParams(rest.uri.slice(10)).get('am'), '150.00');

  // Settled: nothing left to ask for, so no code is drawn.
  await api('POST', `/api/billing/invoices/${inv.id}/payments`,
    { amount: 150, mode: 'cash' }, 'cashier');
  const done = (await api('GET', `/api/billing/invoices/${inv.id}/upi`, undefined, 'cashier')).body;
  assert.strictEqual(done.amount, 0);
  assert.strictEqual(done.uri, null);
  assert.strictEqual(done.svg, null);
});

test('a UPI ID that is not one is refused, and only an administrator sets it', async () => {
  for (const bad of ['nonsense', 'no-at-sign', '@bank', 'name@', 'name @bank']) {
    const res = await api('PATCH', '/api/admin/clinic', { 'clinic.upiId': bad }, 'admin');
    assert.strictEqual(res.status, 400, `"${bad}" should not be accepted`);
  }
  // Still the good one from the previous test — a refusal changes nothing.
  assert.strictEqual(
    db.prepare("SELECT value FROM settings WHERE key = 'clinic.upiId'").get().value,
    'samiha@okicici');

  assert.strictEqual((await api('PATCH', '/api/admin/clinic',
    { 'clinic.upiId': 'other@bank' }, 'cashier')).status, 403);
  assert.strictEqual((await api('PATCH', '/api/admin/clinic',
    { 'clinic.nonsense': 'x' }, 'admin')).status, 400, 'and only the clinic’s own settings');
});

test('what the clinic sets for itself beats what it was deployed with', async () => {
  const config = require('../src/config');
  const clinic = require('../src/services/clinic');
  assert.strictEqual(clinic.profile().phone, config.clinic.phone, 'the deployment’s, until set');

  await api('PATCH', '/api/admin/clinic', { 'clinic.phone': '+91 90000 11111' }, 'admin');
  assert.strictEqual(clinic.profile().phone, '+91 90000 11111');

  // Cleared, it falls back rather than printing a blank letterhead.
  await api('PATCH', '/api/admin/clinic', { 'clinic.phone': '   ' }, 'admin');
  assert.strictEqual(clinic.profile().phone, config.clinic.phone);
});

// ------------------------------------------------- the diagnostic catalogue
test('the clinic’s diagnostic panels are loaded with their analytes, and priced', async () => {
  const diagnostics = require('../src/db/diagnostics');
  const codes = [...diagnostics.PANELS, ...diagnostics.SINGLES, ...diagnostics.COMPONENTS]
    .map((r) => r[0]);
  assert.strictEqual(new Set(codes).size, codes.length, 'every test has its own code');

  for (const [code, name, panel, , unit] of diagnostics.COMPONENTS) {
    const row = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code);
    assert.ok(row, `${code} reached the catalogue`);
    assert.strictEqual(row.name, name);
    assert.strictEqual(row.component_of, panel, 'and knows the panel it belongs to');
    assert.strictEqual(row.unit, unit === undefined ? null : unit);
    assert.ok(row.price > 0, `${code} carries a rate from the published tariff`);
    // The panel it points at is a real one.
    assert.ok(db.prepare('SELECT 1 FROM lab_tests WHERE code = ?').get(panel), `${panel} exists`);
  }

  for (const [code] of [...diagnostics.PANELS, ...diagnostics.SINGLES]) {
    const row = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code);
    assert.ok(row, `${code} reached the catalogue`);
    assert.strictEqual(row.component_of, null, 'a panel is not part of another panel');
    assert.ok(row.price > 0, 'and carries the tariff rate');
  }

  // The report's own ranges came across, not a rounded version of them.
  const ferritin = db.prepare("SELECT * FROM lab_tests WHERE code = 'FERRITIN'").get();
  assert.strictEqual(ferritin.ref_low, 24);
  assert.strictEqual(ferritin.ref_high, 425);
  assert.strictEqual(ferritin.unit, 'ng/mL');
  const ldl = db.prepare("SELECT * FROM lab_tests WHERE code = 'LIP-LDL'").get();
  assert.match(ldl.ref_text, /100 optimal/, 'a range stated in words stays in words');
});

test('an analyte is reported, not sold — until the clinic prices it', async () => {
  const mchc = db.prepare("SELECT * FROM lab_tests WHERE code = 'CBC-MCHC'").get();

  // The tariff prices the whole catalogue, so this rule has to be set up
  // rather than found: clear the rate and watch the analyte leave the form.
  await api('PATCH', `/api/masters/lab-tests/${mchc.id}`, { price: 0 }, 'admin');

  // Off the order form and off the charge board while it has no rate.
  const orderable = (await api('GET', '/api/masters/lab-tests', undefined, 'imran')).body;
  assert.ok(!orderable.some((t) => t.code === 'CBC-MCHC'));
  const board = (await api('GET', '/api/masters/catalogue', undefined, 'cashier')).body;
  assert.ok(!board.some((g) => g.items.some((i) => i.code === 'CBC-MCHC')));

  // But on the rates screen, which is where the clinic decides.
  const all = (await api('GET', '/api/masters/catalogue?all=1', undefined, 'admin')).body;
  const row = all.flatMap((g) => g.items).find((i) => i.code === 'CBC-MCHC');
  assert.ok(row, 'the whole catalogue is visible where rates are set');
  assert.strictEqual(row.component_of, 'CBC');

  // Priced, it becomes a test the clinic offers on its own.
  const priced = await api('PATCH', `/api/masters/lab-tests/${mchc.id}`, { price: 150 }, 'admin');
  assert.strictEqual(priced.status, 200, JSON.stringify(priced.body));
  const now = (await api('GET', '/api/masters/lab-tests', undefined, 'imran')).body;
  assert.ok(now.some((t) => t.code === 'CBC-MCHC'), 'and now it can be ordered');
  const nowBoard = (await api('GET', '/api/masters/catalogue', undefined, 'cashier')).body;
  assert.ok(nowBoard.some((g) => g.items.some((i) => i.code === 'CBC-MCHC')), 'and billed');

  // Put the tariff rate back, so the rest of the suite sees the real catalogue.
  await api('PATCH', `/api/masters/lab-tests/${mchc.id}`, { price: mchc.price }, 'admin');
});

test('the lab can record the tests it ran, priced or not', async () => {
  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const priced = db.prepare("SELECT id FROM lab_tests WHERE code = 'CBC'").get();

  /*
   * A test the clinic has not priced yet. The published tariff covers the
   * whole catalogue, so this is a test the department has started doing since
   * — which is the case that matters: the work happened, the record should
   * say so, and the cashier puts a rate to it at the counter.
   */
  const unpriced = (await api('POST', '/api/masters/lab-tests', {
    code: 'NEWASSAY', name: 'A test started since the tariff', category: 'lab',
    billGroup: 'Blood tests', sampleType: 'Serum', price: 0, tatHours: 24,
  }, 'admin')).body;
  assert.ok(unpriced.id, 'the new test is on the catalogue');

  const order = await api('POST', '/api/lab/orders', {
    patientId: patient.id,
    tests: [{ testId: priced.id }, { testId: unpriced.id }],
    priority: 'urgent', clinicalNotes: 'Recorded at the bench',
  }, 'imran');
  assert.strictEqual(order.status, 201, JSON.stringify(order.body));

  // The doctor who ordered them sees the names and no rates at all.
  const asDoctor = (await api('GET', `/api/lab/orders/${order.body.id}`, undefined, 'imran')).body;
  const ordered = asDoctor.items.filter((i) => !i.parent_item_id);
  assert.strictEqual(ordered.length, 2, 'both were recorded');
  assert.ok(asDoctor.items.every((i) => i.price === null), 'and no price reaches the prescriber');

  // A blood count is one order line and many parameters; they come down with
  // the order so the bench has a box for each.
  const params = asDoctor.items.filter((i) => i.parent_item_id);
  assert.ok(params.length > 10, `a CBC brings its parameters, got ${params.length}`);
  assert.ok(params.every((i) => ordered.some((o) => o.id === i.parent_item_id)),
    'and each one hangs off a test that was actually ordered');

  // The cashier, who has to bill them, sees which one still needs a rate.
  const full = (await api('GET', `/api/lab/orders/${order.body.id}`, undefined, 'cashier')).body;
  assert.ok(full.items.some((i) => i.price === 0), 'including the one with no rate yet');
});

test('the radiology catalogue covers the views a request actually names', async () => {
  /*
   * The clinic has adopted the Manitham card, so the studies on offer are
   * its 167 rather than the list this system shipped with. What has to
   * survive the swap is everything about how the list behaves.
   */
  const { IMAGING } = require('../src/db/imaging');
  assert.ok(IMAGING.length >= 80, `expected a real department's list, got ${IMAGING.length}`);

  for (const t of IMAGING) {
    const row = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(t.code);
    assert.ok(row, `${t.code} reached the catalogue`);
    assert.strictEqual(row.bill_group, t.group);
    assert.strictEqual(row.category, 'radiology');
    assert.ok(row.sort_order > 0, `${t.code} has a place in the list`);
    assert.strictEqual(row.component_of, null, 'a view is not part of a panel');
  }

  /*
   * Ordered down the body, not down the alphabet: the chest before the
   * ankle, and the contrast studies last. The card arrives in no order at
   * all, so this is the clinic's ordering imposed on it — and the first
   * thing that would be lost by regenerating the list carelessly.
   */
  const xray = (await api('GET', '/api/masters/lab-tests', undefined, 'imran')).body
    .filter((t) => t.bill_group === 'X-ray');
  const at = (code) => xray.findIndex((t) => t.code === code);
  assert.ok(at('XR-CHESTPA') < at('XR-ANKLEAPLAT'), 'chest before ankle');
  assert.ok(at('XR-ANKLEAPLAT') < at('XR-BARIUMENEMA'),
    'plain films before the contrast studies');
  assert.ok(at('XR-CHESTPA') >= 0 && at('XR-CHESTPA') < 8, 'the list opens on the chest');

  // Both halves of "X-ray and scan" are stocked.
  const scans = (await api('GET', '/api/masters/lab-tests', undefined, 'imran')).body
    .filter((t) => t.bill_group === 'Ultrasound & Doppler');
  assert.ok(xray.length >= 50, `X-ray views: ${xray.length}`);
  assert.ok(scans.length >= 25, `ultrasound studies: ${scans.length}`);
  /*
   * Studies a request actually names, each still orderable after the card
   * replaced the list. XR-OPG is the one that matters most here: the card
   * carries no orthopantomogram and no dental film at all, and the clinic
   * has a dentist — so it is kept on rather than switched off with the rest.
   */
  for (const code of ['XR-OPG', 'XR-PNS2', 'XR-HSG2', 'USG-TVS2',
    'USG-USANOMALYSC', 'DOP-CAROTIDANDV']) {
    assert.ok([...xray, ...scans].some((t) => t.code === code), `${code} is orderable`);
  }
});

test('adopting the card does not take a service off the board', async () => {
  /*
   * The card is a radiology network's menu and does not carry everything a
   * polyclinic does. Switching those off would have been a decision to stop
   * doing them, which is not what repricing means.
   */
  const { KEPT_CODES: KEPT } = require('../src/db/imaging');
  const orderable = (await api('GET', '/api/masters/lab-tests', undefined, 'imran')).body;
  for (const code of KEPT) {
    const row = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code);
    assert.ok(row, `${code} is still on the catalogue`);
    assert.strictEqual(row.active, 1, `${code} is still offered`);
    assert.ok(orderable.some((t) => t.code === code), `${code} is still orderable`);
  }
  // The dental pair is the point of the exception.
  assert.ok(KEPT.includes('XR-OPG') && KEPT.includes('XR-DENT'),
    'a clinic with a dentist keeps its dental films');
});

test('a clinic switches off what it does not do, without erasing it', async () => {
  const barium = db.prepare("SELECT * FROM lab_tests WHERE code = 'XR-BARIUMENEMA'").get();
  assert.strictEqual(barium.active, 1);

  const off = await api('PATCH', `/api/masters/lab-tests/${barium.id}`, { active: false }, 'admin');
  assert.strictEqual(off.status, 200, JSON.stringify(off.body));

  const orderable = (await api('GET', '/api/masters/lab-tests', undefined, 'imran')).body;
  assert.ok(!orderable.some((t) => t.code === 'XR-BARIUMENEMA'), 'off the order form');
  const board = (await api('GET', '/api/masters/catalogue', undefined, 'cashier')).body;
  assert.ok(!board.some((g) => g.items.some((i) => i.code === 'XR-BARIUMENEMA')), 'off the charge board');

  // Still on the rates screen, which is where it is switched back on.
  const all = (await api('GET', '/api/masters/catalogue?all=1', undefined, 'admin')).body;
  const row = all.flatMap((g) => g.items).find((i) => i.code === 'XR-BARIUMENEMA');
  assert.ok(row, 'still in the catalogue');
  assert.strictEqual(row.active, 0);

  // And the row itself is untouched, so a bill already raised still reads right.
  const kept = db.prepare("SELECT * FROM lab_tests WHERE code = 'XR-BARIUMENEMA'").get();
  assert.strictEqual(kept.name, barium.name);

  await api('PATCH', `/api/masters/lab-tests/${barium.id}`, { active: true }, 'admin');
});

test('a health-check package is one line to sell and a morning\'s work to run', async () => {
  const { PACKAGES } = require('../src/db/diagnostics');
  assert.ok(PACKAGES.length >= 9, `the clinic's own packages, got ${PACKAGES.length}`);

  /*
   * A package is advertised at a fixed price on a poster, so unlike every
   * other item it carries that figure from the catalogue rather than from the
   * rate card. What it must never do is charge for its parts as well.
   */
  for (const [code, title, price, strapline, members, consults = []] of PACKAGES) {
    const row = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code);
    assert.ok(row, `${code} reached the catalogue`);
    assert.strictEqual(row.price, price, `${code} is on sale at the advertised price`);
    assert.strictEqual(row.bill_group, 'Health packages', 'in their own group');
    assert.strictEqual(row.name, title);
    assert.ok(row.ref_text.includes(strapline), 'the poster line is on record');

    // Every member resolves to something the laboratory actually offers.
    const seeded = db.prepare(
      'SELECT test_code FROM lab_package_items WHERE package_code = ? ORDER BY sort_order'
    ).all(code).map((r) => r.test_code);
    assert.deepStrictEqual(seeded, members, `${code} knows what it contains`);
    for (const m of members) {
      assert.ok(db.prepare('SELECT 1 FROM lab_tests WHERE code = ?').get(m),
        `${code} names ${m}, which is not on the catalogue`);
      assert.ok(row.ref_text.includes(
        db.prepare('SELECT name FROM lab_tests WHERE code = ?').get(m).name),
      `${m} is printed on the package`);
    }
    for (const c of consults) assert.ok(row.ref_text.includes(c), `${c} is printed on the package`);
  }

  // On the counter's charge board as one pressable item at the package price.
  const chargeBoard = (await api('GET', '/api/masters/catalogue', undefined, 'cashier')).body;
  const group = chargeBoard.find((g) => g.group === 'Health packages');
  assert.ok(group, 'the group is on the board');
  /*
   * The packages the ERP ships are pressable at a real rate. The clinic's
   * own directory board sits in the same group and arrives unpriced on
   * purpose, so those lines are told apart by the mark that says so rather
   * than by being given a figure nobody chose.
   */
  const shipped = group.items.filter((i) => !i.directory_code);
  assert.ok(shipped.length, 'the packages the system ships are on the board');
  assert.ok(shipped.every((i) => i.price > 0), 'every package is pressable at a real rate');
  const board = group.items.filter((i) => i.directory_code);
  assert.ok(board.length, 'and the clinic\'s own board is there beside them');
  assert.ok(board.every((i) => !i.priced),
    'waiting for the clinic to price it, not quietly at zero');

  // Health packages come early, where a walk-in asks for one.
  const order = chargeBoard.map((g) => g.group);
  assert.ok(order.indexOf('Health packages') < order.indexOf('Blood tests'));

  // Billed, it is one line — not the fourteen tests it covers.
  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const pkg = db.prepare("SELECT * FROM lab_tests WHERE code = 'PKG-EXEC-M'").get();
  const inv = (await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'cashier')).body;
  const added = await api('POST', `/api/billing/invoices/${inv.id}/items`, {
    refType: 'lab', refId: pkg.id, description: pkg.name, qty: 1, unitPrice: pkg.price,
  }, 'cashier');
  assert.strictEqual(added.status, 201, JSON.stringify(added.body));
  assert.strictEqual(added.body.items.length, 1);
  assert.strictEqual(added.body.net, pkg.price, 'the package price, not the sum of its tests');
});

test('ordering a package puts every test on the bench, and charges once', async () => {
  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const pkg = db.prepare("SELECT * FROM lab_tests WHERE code = 'PKG-EXEC-M'").get();

  const order = await api('POST', '/api/lab/orders',
    { patientId: patient.id, tests: [{ testId: pkg.id }] }, 'imran');
  assert.strictEqual(order.status, 201, JSON.stringify(order.body));

  const { items } = (await api('GET', `/api/lab/orders/${order.body.id}`, undefined, 'cashier')).body;
  const ordered = items.filter((i) => !i.parent_item_id);
  assert.strictEqual(ordered.length, 1, 'one thing was ordered');
  assert.strictEqual(ordered[0].test_name, pkg.name);

  // Its member tests hang off it, and their parameters off those.
  const members = items.filter((i) => i.parent_item_id === ordered[0].id);
  assert.ok(members.length >= 10, `the package expanded, got ${members.length} tests`);
  const cbc = members.find((i) => /complete blood count/i.test(i.test_name));
  assert.ok(cbc, 'the blood count is one of them');
  assert.ok(items.filter((i) => i.parent_item_id === cbc.id).length > 10,
    'and it brought its own parameters');

  // The money: the package carries it, nothing underneath does.
  assert.strictEqual(ordered[0].price, pkg.price);
  assert.ok(items.filter((i) => i.parent_item_id).every((i) => i.price === 0),
    'a package must not charge for its parts as well');
  assert.strictEqual(items.reduce((t, i) => t + Number(i.price || 0), 0), pkg.price);

  // And the counter is given one line to price, not seventy.
  const pending = await api('GET', '/api/billing/diagnostics/pending', undefined, 'cashier');
  const mine = pending.body.rows.find((r) => r.id === order.body.id);
  assert.ok(mine, 'the order is at the counter');
  assert.strictEqual(mine.items.length, 1);
});

/* --------------------------------------------------- what the money was for */
test('a receipt carries the breakdown of the bill it settles', async () => {
  const patient = db.prepare('SELECT id FROM patients ORDER BY id LIMIT 1').get();
  const inv = (await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'cashier')).body;

  for (const [description, unitPrice] of [['Consultation', 150], ['Dressing', 100], ['X-Ray Chest', 225]]) {
    await api('POST', `/api/billing/invoices/${inv.id}/items`,
      { refType: 'service', description, qty: 1, unitPrice }, 'cashier');
  }
  const full = (await api('GET', `/api/billing/invoices/${inv.id}`, undefined, 'cashier')).body;
  assert.strictEqual(full.net, 475);

  const first = (await api('POST', `/api/billing/invoices/${inv.id}/payments`,
    { amount: 475, mode: 'cash' }, 'cashier')).body;
  const r1 = (await api('GET', `/api/billing/receipts/${first.receiptNo}`, undefined, 'cashier')).body;

  assert.strictEqual(r1.items.length, 3, 'every line of the bill is on the receipt');
  assert.deepStrictEqual(r1.items.map((i) => i.amount), [150, 100, 225]);
  assert.strictEqual(r1.invoice.net, 475, 'and what the bill came to');
  assert.strictEqual(r1.amount, 475);
  assert.strictEqual(r1.paid_before, 0);
  assert.strictEqual(r1.balance, 0);

  assert.strictEqual(r1.paid_total, 475);

  /*
   * More than one receipt against one bill only happens under a payment-plan
   * agreement now — the counter does not take part of a bill otherwise. Each
   * instalment still has to say what had already been collected, or the last
   * receipt reads as though that instalment was all the patient ever paid.
   */
  const planned = (await api('POST', '/api/billing/invoices',
    { patientId: patient.id, kind: 'opd' }, 'cashier')).body;
  await api('POST', `/api/billing/invoices/${planned.id}/items`,
    { refType: 'service', description: 'Suturing — minor', qty: 1, unitPrice: 600 }, 'cashier');
  const plan = await api('POST', `/api/billing/invoices/${planned.id}/payment-plan`,
    { installments: 2, frequency: 'monthly', downPayment: 300 }, 'cashier');
  assert.strictEqual(plan.status, 201, JSON.stringify(plan.body));

  // The agreement takes its own down payment, so that is the first receipt.
  const downReceipt = db.prepare(
    'SELECT receipt_no FROM payments WHERE invoice_id = ? ORDER BY id DESC LIMIT 1'
  ).get(planned.id);
  const rd = (await api('GET', `/api/billing/receipts/${downReceipt.receipt_no}`, undefined, 'cashier')).body;
  assert.strictEqual(rd.amount, 300);
  assert.strictEqual(rd.paid_before, 0);
  assert.strictEqual(rd.balance, 300, 'and the receipt says what is still owed');
  assert.strictEqual(rd.items.length, 1, 'with the line it was for');

  // The instalment that clears it has to name what came before.
  const inst = await api('POST', `/api/billing/payment-plans/${plan.body.plan.id}/installments/1/pay`,
    { amount: 300, mode: 'cash' }, 'cashier');
  assert.strictEqual(inst.status, 200, JSON.stringify(inst.body));
  const ri = (await api('GET', `/api/billing/receipts/${inst.body.receiptNo}`, undefined, 'cashier')).body;
  assert.strictEqual(ri.paid_before, 300, 'what the down payment had already covered');
  assert.strictEqual(ri.paid_total, 600);
  assert.strictEqual(ri.balance, 0);
});
