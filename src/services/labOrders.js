'use strict';
/**
 * Raising a diagnostic order, from wherever it comes.
 *
 * There are now three ways a test gets ordered in this clinic and they
 * arrive from opposite directions:
 *
 *   - A doctor orders it during a consultation. The counter prices it, and
 *     the bench sees it once the bill is settled.
 *   - An in-patient's tests are charged to the stay and go straight
 *     through; the money is settled at discharge.
 *   - A patient walks in off the street and asks for a health package. No
 *     doctor is involved at all: reception registers them, the counter
 *     bills the package, and only then does an order exist for the bench.
 *
 * The third one runs backwards — the money comes before the order — which
 * is why this lives in one place rather than in the route that happened to
 * need it first. Whatever the direction, what the bench receives has to be
 * identical: one order, every test expanded to the parameters that have to
 * be written down, and a release stamp that says the clinic has been paid.
 */
const { db } = require('../db');
const { generate } = require('../lib/ids');
const clinicClock = require('../lib/clinicClock');

const stampNow = () => clinicClock.wallAt();

/** The printed reference range, as the report will carry it. */
function refRangeText(test) {
  if (test.ref_text) return test.ref_text;
  if (test.ref_low != null && test.ref_high != null) return `${test.ref_low} – ${test.ref_high}`;
  if (test.ref_low != null) return `> ${test.ref_low}`;
  if (test.ref_high != null) return `< ${test.ref_high}`;
  return null;
}

/**
 * What was ordered, and everything that has to be done to report it.
 *
 * Three things can be ordered and they nest. A health-check package is one
 * line on the bill and a dozen tests for the bench. A panel is one test and
 * twenty-three parameters. A single test is itself. Expanding all of it at
 * the moment of ordering means the bench never gets one box to write a
 * morning's work into, and every figure ends up a row of the patient's
 * record with its own range and its own flag.
 *
 * Only what was actually ordered carries a rate. Everything underneath is
 * free, because the thing above it is the charge — pricing the parts as
 * well would bill the patient twice for the same test.
 */
function expandInto(orderId, tests) {
  const addItem = db.prepare(
    `INSERT INTO lab_order_items (order_id, test_id, test_name, price, unit, ref_range,
                                  parent_item_id, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const componentsOf = db.prepare(
    'SELECT * FROM lab_tests WHERE component_of = ? AND active = 1 ORDER BY sort_order, id');
  const membersOf = db.prepare(
    `SELECT t.* FROM lab_package_items pi
       JOIN lab_tests t ON t.code = pi.test_code
      WHERE pi.package_code = ? ORDER BY pi.sort_order`);

  const expand = (test, parentId, depth) => {
    const id = addItem.run(orderId, test.id, test.name, parentId ? 0 : test.price,
      test.unit, refRangeText(test), parentId, 0).lastInsertRowid;
    // A package holds tests; a test holds parameters. Nothing holds both, and
    // the depth guard means a catalogue that ever names itself cannot loop.
    if (depth > 2) return id;
    const under = membersOf.all(test.code).concat(componentsOf.all(test.code));
    under.forEach((child, i) => {
      const kid = expand(child, id, depth + 1);
      db.prepare('UPDATE lab_order_items SET sort_order = ? WHERE id = ?').run(i + 1, kid);
    });
    return id;
  };

  let placed = 0;
  for (const t of tests) {
    const testId = Number(t && t.testId !== undefined ? t.testId : t);
    const test = db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(testId);
    if (!test) continue;
    expand(test, null, 0);
    placed += 1;
  }
  return placed;
}

/**
 * Raise an order.
 *
 * `referredBy` says who sent the patient: a doctor of this clinic, the
 * patient themselves, or somebody outside whose name is worth keeping. It
 * is not cosmetic — an order with no doctor behind it must not be filed
 * under whichever member of staff happened to key it in, or the clinic's
 * own figures will say a receptionist ordered forty blood tests.
 */
function create({
  patientId, tests = [], visitId = null, admissionId = null, doctorId = null,
  priority = 'routine', clinicalNotes = null, referredBy = null, referrerName = null,
  invoiceId = null, released = false, releaseNote = null,
} = {}) {
  const orderNo = generate('labOrder');
  const inpatient = Boolean(admissionId);
  const letThrough = released || inpatient;

  return db.transaction(() => {
    const id = db.prepare(
      `INSERT INTO lab_orders (order_no, visit_id, admission_id, patient_id, doctor_id, priority,
                               status, clinical_notes, billing_status, invoice_id, released_at,
                               released_by, release_note, referred_by, referrer_name)
       VALUES (?, ?, ?, ?, ?, ?, 'ordered', ?, ?, ?, ?, NULL, ?, ?, ?)`
    ).run(orderNo, visitId, admissionId, patientId, doctorId || null, priority, clinicalNotes,
      // An in-patient's tests are charged to the stay and settled at
      // discharge; an out-patient's wait for the cashier.
      letThrough ? 'paid' : 'pending',
      invoiceId,
      letThrough ? stampNow() : null,
      inpatient && !releaseNote
        ? 'In-patient — charged to the running bill and settled at discharge'
        : releaseNote,
      referredBy, referrerName).lastInsertRowid;

    if (inpatient) {
      db.prepare("UPDATE lab_orders SET billing_status = 'billed' WHERE id = ?").run(id);
    }
    expandInto(id, tests);
    return db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  })();
}

/**
 * The order a settled bill has paid for but nobody has raised.
 *
 * This is the walk-in's half of the flow, and it runs the opposite way
 * round to everything else: the patient asked the counter for a package,
 * the counter billed it, and the bench has never heard of them. So when a
 * bill with diagnostic lines is settled and no order covers them, one is
 * raised here and released in the same breath — the money is already in.
 *
 * Lines already on an order are left alone, which is what keeps the
 * ordinary doctor-ordered path from being duplicated: that order is
 * already against this invoice and is released by the caller.
 */
function fromPaidInvoice(invoiceId) {
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(invoiceId);
  if (!invoice) return null;

  /*
   * Tests sold straight off the charge board, which is the only kind that
   * can be paid for before an order exists. A line marked 'lab' came from
   * an order the doctor placed — that order is already against this bill
   * and the caller has just released it — so looking only at 'test' is
   * what keeps the ordinary path from being duplicated.
   */
  const onOrders = new Set(db.prepare(
    `SELECT i.test_id AS id FROM lab_order_items i
       JOIN lab_orders o ON o.id = i.order_id
      WHERE o.invoice_id = ? AND o.status != 'cancelled'`).all(invoiceId)
    .map((r) => r.id).filter(Boolean));

  const wanted = db.prepare(
    `SELECT DISTINCT ref_id FROM invoice_items
      WHERE invoice_id = ? AND ref_type = 'test' AND ref_id IS NOT NULL`).all(invoiceId)
    .map((r) => r.ref_id)
    .filter((id) => !onOrders.has(id));
  if (!wanted.length) return null;

  // Only things the catalogue still knows, and only what is really a test.
  const tests = wanted
    .map((id) => db.prepare('SELECT id FROM lab_tests WHERE id = ?').get(id))
    .filter(Boolean)
    .map((t) => t.id);
  if (!tests.length) return null;

  return create({
    patientId: invoice.patient_id,
    visitId: invoice.visit_id || null,
    tests,
    invoiceId,
    released: true,
    releaseNote: 'Paid at the counter before the order was raised — walk-in',
    referredBy: 'self',
  });
}

module.exports = { create, fromPaidInvoice, expandInto, refRangeText };
