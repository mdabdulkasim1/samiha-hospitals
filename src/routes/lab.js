'use strict';
const express = require('express');
const { db } = require('../db');
const { wrap, notFound, badRequest, conflict } = require('../lib/http');
const { requireRole, seesPrices } = require('../lib/auth');
const { required, str, int, num } = require('../lib/validate');
const { generate } = require('../lib/ids');
const whatsapp = require('../services/whatsapp');
const audit = require('../lib/audit');

const vitals = require('../services/vitals');
const labOrders = require('../services/labOrders');
const billShare = require('../services/billShare');
const heldDrafts = require('../services/heldDrafts');

const router = express.Router();
const viewRoles = requireRole('lab', 'doctor', 'nurse', 'reception', 'cashier');
const shareRoles = requireRole('lab', 'doctor', 'reception', 'cashier');

/**
 * Diagnostics: "Place Lab Orders Listed on Results Page" through to a verified,
 * reported result. Statuses advance in one direction:
 *   ordered → sample_collected → in_process → result_entered → verified → reported
 */

/*
 * The counter gate.
 *
 * A doctor orders a test because the patient needs it, and says nothing about
 * money. The cashier prices what was ordered, takes payment, and only then
 * does the order reach the bench. `released_at` is the whole of that rule:
 * every hands-on step checks it, so there is one place to be wrong.
 *
 * Two things pass without paying first. An in-patient's tests go on the
 * running bill that is settled at discharge, so making a ward patient walk to
 * the cash counter mid-stay would be nonsense. And the cashier can release an
 * order deliberately — a STAT troponin does not wait behind a queue at the
 * till — which is recorded as a waiver with a reason against their name.
 */
function isOrderPaid(order) {
  return Boolean(
    order && order.billing_status === 'paid' && (!order.invoice_id || order.invoice_status === 'paid')
  );
}

function assertReleased(order) {
  if (order.released_at) {
    if (order.billing_status === 'paid' && order.invoice_id) {
      const inv = db.prepare('SELECT status FROM invoices WHERE id = ?').get(order.invoice_id);
      if (inv && inv.status !== 'paid') {
        throw conflict(
          `${order.order_no} has an unpaid balance — settle at the cash counter before verifying or printing the report.`
        );
      }
    }
    return;
  }
  throw conflict(
    `${order.order_no} has not been paid for yet — settle at the cash counter before verifying or printing the report.`
  );
}

function refRangeText(test) {
  if (test.ref_text) return test.ref_text;
  if (test.ref_low !== null && test.ref_high !== null) return `${test.ref_low} – ${test.ref_high}`;
  if (test.ref_low !== null) return `> ${test.ref_low}`;
  if (test.ref_high !== null) return `< ${test.ref_high}`;
  return null;
}

/**
 * How far outside its range a result is.
 *
 * "Critical" is a long way out — well under the floor or well over the
 * ceiling — and the margin is taken as a proportion of the bound itself,
 * which works for every range that is a measurement.
 *
 * It does not work where the bound is zero. "None expected" is written as
 * 0 – 0 for the things a urine should not contain at all, and a proportion of
 * zero is zero, so a single hyaline cast — common, and not news — came out
 * critical. Where the bound is zero the result is simply outside the range:
 * present when it should be absent, which the bench reads as abnormal and
 * grades itself.
 */
function flagFor(test, value) {
  const n = Number(value);
  if (Number.isNaN(n)) return null;
  if (test.ref_low !== null && test.ref_low !== undefined && n < test.ref_low) {
    return test.ref_low !== 0 && n < test.ref_low * 0.6 ? 'critical' : 'low';
  }
  if (test.ref_high !== null && test.ref_high !== undefined && n > test.ref_high) {
    return test.ref_high !== 0 && n > test.ref_high * 1.6 ? 'critical' : 'high';
  }
  return 'normal';
}

router.get('/orders', viewRoles, wrap((req, res) => {
  const status = str(req.query.status);
  const visitId = req.query.visitId ? int(req.query.visitId) : null;
  const patientId = req.query.patientId ? int(req.query.patientId) : null;
  /*
   * `gate` splits the list by the counter rather than by the clinical status:
   * "released" is the bench's worklist, "awaiting" is what is still at the
   * cash desk. Left off, the caller gets both and reads the flag per row.
   */
  const gate = str(req.query.gate, '');
  /*
   * Searching the whole history rather than the window.
   *
   * The list is capped, which is right for a worklist — the bench wants what
   * is in front of it. But the reports list is the other case: somebody comes
   * back to the counter for a copy of a report from last year, and filtering
   * the most recent three hundred orders in the browser would never find it.
   * So the search runs in the query, across the patient, their register number
   * and the order number.
   */
  const q = str(req.query.q, '');
  const like = `%${q}%`;
  const date = str(req.query.date);
  const from = str(req.query.from) || date;
  const to = str(req.query.to) || date;
  const dateCol = (str(req.query.dateField) === 'reported' || status === 'reported')
    ? 'COALESCE(o.reported_at, o.ordered_at)'
    : 'o.ordered_at';
  const rows = db.prepare(
    `SELECT o.*, p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name,
            p.age_years, p.gender, p.phone, p.whatsapp, u.name AS doctor_name, dp.doctor_code, v.visit_no, a.ip_no,
            inv.status AS invoice_status,
            -- What was ordered, not what it expands into: a worklist that named
            -- all twenty-three parameters of a blood count would be unreadable.
            (SELECT COUNT(*) FROM lab_order_items i
              WHERE i.order_id = o.id AND i.parent_item_id IS NULL) AS item_count,
            (SELECT GROUP_CONCAT(test_name, ', ') FROM lab_order_items i
              WHERE i.order_id = o.id AND i.parent_item_id IS NULL) AS tests,
            (SELECT COALESCE(SUM(price),0) FROM lab_order_items i WHERE i.order_id = o.id) AS total_price_raw
       FROM lab_orders o
       JOIN patients p ON p.id = o.patient_id
       LEFT JOIN users u ON u.id = o.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = o.doctor_id
       LEFT JOIN visits v ON v.id = o.visit_id
       LEFT JOIN admissions a ON a.id = o.admission_id
       LEFT JOIN invoices inv ON inv.id = o.invoice_id
      WHERE (? IS NULL OR o.status = ?) AND (? IS NULL OR o.visit_id = ?) AND (? IS NULL OR o.patient_id = ?)
        AND (? = '' OR (? = 'released' AND o.released_at IS NOT NULL)
                    OR (? = 'awaiting' AND o.released_at IS NULL AND (o.status IS NULL OR o.status != 'cancelled')))
        AND (? = '' OR o.order_no LIKE ? OR p.uhid LIKE ?
             OR TRIM(CONCAT(p.first_name, ' ', COALESCE(p.last_name, ''))) LIKE ?)
        AND (? IS NULL OR date(${dateCol}) >= ?)
        AND (? IS NULL OR date(${dateCol}) <= ?)
      ORDER BY CASE o.priority WHEN 'stat' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END, o.id DESC
      LIMIT 300`
  ).all(status, status, visitId, visitId, patientId, patientId, gate, gate, gate,
        q, like, like, like, from, from, to, to);

  // What an order comes to is the counter's business. The bench reads this
  // list to know what to run and who for.
  const prices = seesPrices(req.user);
  for (const r of rows) {
    r.priority = r.priority || 'routine';
    r.total_price = prices ? r.total_price_raw : null;
    delete r.total_price_raw;
    r.released = Boolean(r.released_at);
    r.paid = isOrderPaid(r);
    delete r.invoice_status;
    /*
     * Who sent them, in one line a desk can read.
     *
     * An order raised for a walk-in has no doctor, and showing the member
     * of staff who keyed it in would be a quiet lie — the clinic would
     * read its own figures as though reception ordered the tests. "Self"
     * is the truth and is worth printing.
     */
    r.referral = r.doctor_name
      || (r.referred_by === 'external' ? r.referrer_name || 'Outside referral'
        : r.referred_by === 'self' ? 'Self — walked in' : null);
  }

  const counts = db.prepare('SELECT status, COUNT(*) AS c FROM lab_orders GROUP BY status').all()
    .reduce((acc, r) => ({ ...acc, [r.status]: r.c }), {});
  // What the bench can actually start on, and what is still at the counter.
  counts.awaiting_payment = db.prepare(
    "SELECT COUNT(*) AS c FROM lab_orders WHERE released_at IS NULL AND (status IS NULL OR status != 'cancelled')"
  ).get().c;
  res.json({ rows, counts });
}));

router.get('/orders/:id', viewRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare(
    `SELECT o.*, p.uhid, TRIM(CONCAT(p.first_name, ' ', COALESCE(p.last_name,''))) AS patient_name,
            p.age_years, p.gender, p.whatsapp, p.phone, p.allergies, p.aadhaar_number,
            u.name AS doctor_name, dp.doctor_code, v.visit_no, a.ip_no,
            inv.status AS invoice_status
       FROM lab_orders o JOIN patients p ON p.id = o.patient_id
       LEFT JOIN users u ON u.id = o.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = o.doctor_id
       LEFT JOIN visits v ON v.id = o.visit_id
       LEFT JOIN admissions a ON a.id = o.admission_id
       LEFT JOIN invoices inv ON inv.id = o.invoice_id
      WHERE o.id = ?`
  ).get(id);
  if (!order) throw notFound('Order not found');
  order.priority = order.priority || 'routine';
  order.vitals = vitals.asOf(order.patient_id, order.ordered_at);
  // `sample_type` lives on the test, and the collection counter needs it on the
  // requisition to know which tube to draw.
  order.items = db.prepare(
    `SELECT i.*, t.code, t.sample_type, t.category, t.tat_hours,
            t.discipline, t.sub_group, t.method, t.result_kind,
            t.interpretation, t.low_note, t.high_note, t.sort_order AS test_sort_order,
            COALESCE(NULLIF(t.ref_text, ''), i.ref_range) AS ref_range,
            ru.name AS result_by_name, vu.name AS verified_by_name
       FROM lab_order_items i
       LEFT JOIN lab_tests t ON t.id = i.test_id
       LEFT JOIN users ru ON ru.id = i.result_by
       LEFT JOIN users vu ON vu.id = i.verified_by
      WHERE i.order_id = ? ORDER BY COALESCE(i.parent_item_id, i.id), COALESCE(t.sort_order, i.sort_order, 0), i.id`
  ).all(id);
  order.samples = db.prepare('SELECT * FROM lab_samples WHERE order_id = ?').all(id);
  order.released = Boolean(order.released_at);
  order.paid = isOrderPaid(order);
  delete order.invoice_status;
  if (!seesPrices(req.user)) for (const it of order.items) it.price = null;
  res.json(order);
}));

/**
 * A doctor, a nurse or the bench raising an order during care.
 *
 * Reception does not come through here. A receptionist is not ordering a
 * test — they are booking the one the patient has walked in asking for —
 * and filing it under their name would have the clinic's own figures
 * saying the front desk ordered forty blood tests last week. That has its
 * own route below.
 */
router.post('/orders', requireRole('doctor', 'lab', 'nurse'), wrap((req, res) => {
  required(req.body, ['patientId', 'tests']);
  const tests = Array.isArray(req.body.tests) ? req.body.tests : [];
  if (!tests.length) throw badRequest('Select at least one test.');

  const order = labOrders.create({
    patientId: int(req.body.patientId),
    visitId: int(req.body.visitId) || null,
    admissionId: int(req.body.admissionId) || null,
    doctorId: int(req.body.doctorId) || req.user.id,
    tests,
    priority: str(req.body.priority, 'routine'),
    clinicalNotes: str(req.body.clinicalNotes),
    referredBy: 'doctor',
  });

  if (req.body.visitId) {
    db.prepare("INSERT INTO visit_events (visit_id, stage, detail, actor_id) VALUES (?, 'lab_ordered', ?, ?)")
      .run(int(req.body.visitId), `${order.order_no} — ${tests.length} test(s)`, req.user.id);
  }
  audit.log(req, 'create', 'lab_order', order.id, { orderNo: order.order_no });
  res.status(201).json(order);
}));

/**
 * The walk-in who has come for a test and not for a doctor.
 *
 * A patient reads the health-package board outside, comes to the desk and
 * asks for one. There is no consultation, no visit and no ordering doctor
 * — and pretending otherwise is how this would go wrong: the queue would
 * send them upstairs to a room, the clinic's figures would credit a
 * doctor with work nobody did, and the bench would be waiting on a
 * consultation that is never going to happen.
 *
 * So reception registers the patient and books the test here. The order is
 * raised unpaid, which puts it in front of the cashier; what the cashier
 * settles is what releases it to the bench. Reception may name the tests
 * if the patient has asked for something specific, or leave it to the
 * counter — the usual case, since the patient is choosing a package by
 * price.
 *
 * `referredBy` is the honest answer to "who sent them": themselves, a
 * doctor of this clinic, or somebody outside whose name is worth keeping
 * because the report goes back to them.
 */
const REFERRALS = ['self', 'internal', 'external'];
router.post('/walk-in', requireRole('reception', 'cashier', 'lab'), wrap((req, res) => {
  required(req.body, ['patientId']);
  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(int(req.body.patientId));
  if (!patient) throw notFound('Patient not found');
  if (patient.stage === 'enquiry') {
    throw conflict(`${patient.first_name} is still an enquiry, not a registered patient. `
      + 'Complete the registration first — the enquiry record carries over.');
  }

  const referredBy = str(req.body.referredBy, 'self');
  if (!REFERRALS.includes(referredBy)) {
    throw badRequest('Referred by must be self, internal or external.');
  }
  const doctorId = referredBy === 'internal' ? int(req.body.doctorId) || null : null;
  if (referredBy === 'internal' && !doctorId) {
    throw badRequest('Which of our doctors referred them?');
  }
  const referrerName = referredBy === 'external' ? str(req.body.referrerName) : null;
  if (referredBy === 'external' && !referrerName) {
    throw badRequest('Name the doctor or hospital who referred them.');
  }

  const tests = Array.isArray(req.body.tests) ? req.body.tests : [];
  const order = labOrders.create({
    patientId: patient.id,
    tests,
    doctorId,
    priority: str(req.body.priority, 'routine'),
    clinicalNotes: str(req.body.notes),
    referredBy,
    referrerName,
  });

  /*
   * A number, so the laboratory can call them like anybody else. The
   * waiting room is the same waiting room; a patient who came straight to
   * the lab should not be the one person in it with nothing to watch for.
   */
  let token = null;
  try {
    const queue = require('../services/queue');
    const lab = queue.categories({ kind: 'service' }).find((c) => /lab/i.test(c.name))
      || queue.categories().find((c) => /lab/i.test(c.name));
    if (lab) {
      token = queue.issue({ categoryId: lab.id, patientId: patient.id, userId: req.user.id,
        note: `Lab booking ${order.order_no}` });
    }
  } catch { token = null; }

  audit.log(req, 'walk_in', 'lab_order', order.id,
    { orderNo: order.order_no, referredBy, tests: tests.length });
  res.status(201).json({
    order,
    token,
    nextStep: 'cashier',
    note: tests.length
      ? 'Send the patient to the cash counter — the bench starts once the bill is settled.'
      : 'Send the patient to the cash counter, where the package is chosen and billed.',
  });
}));

/** Sample collection — generates the barcode the tube is labelled with. Allowed before payment; report verification and printing stay gated until paid. */
router.post('/orders/:id/collect', requireRole('lab', 'nurse'), wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');
  if (order.status && order.status !== 'ordered') throw conflict(`Order is already at "${order.status}".`);

  const barcode = generate('sample');
  db.prepare('INSERT INTO lab_samples (order_id, barcode, sample_type, collected_by) VALUES (?, ?, ?, ?)')
    .run(id, barcode, str(req.body.sampleType, 'blood'), req.user.id);
  db.prepare("UPDATE lab_orders SET status = 'sample_collected' WHERE id = ?").run(id);
  db.prepare("UPDATE lab_order_items SET status = 'sample_collected' WHERE order_id = ?").run(id);
  audit.log(req, 'collect_sample', 'lab_order', id, { barcode });
  res.json({ barcode, order: db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id) });
}));

router.post('/orders/:id/start', requireRole('lab'), wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');
  db.prepare("UPDATE lab_orders SET status = 'in_process' WHERE id = ? AND status = 'sample_collected'").run(id);
  db.prepare("UPDATE lab_order_items SET status = 'in_process' WHERE order_id = ? AND status = 'sample_collected'").run(id);
  res.json(db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id));
}));

/** Result entry, with automatic normal/low/high/critical flagging. */
router.post('/orders/:id/results', requireRole('lab'), wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');
  const results = Array.isArray(req.body.results) ? req.body.results : [];
  if (!results.length) throw badRequest('Provide at least one result.');

  db.transaction(() => {
    for (const r of results) {
      const item = db.prepare('SELECT * FROM lab_order_items WHERE id = ? AND order_id = ?').get(int(r.itemId), id);
      if (!item) continue;
      const test = item.test_id ? db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(item.test_id) : {};
      const flag = r.abnormalFlag ? str(r.abnormalFlag) : flagFor(test || {}, r.value);
      db.prepare(
        `UPDATE lab_order_items
            SET result_value = ?, result_notes = ?, abnormal_flag = ?, status = 'result_entered',
                result_by = ?, result_at = datetime('now')
          WHERE id = ?`
      ).run(str(r.value), str(r.notes), flag, req.user.id, item.id);
    }
    /*
     * A panel's own row is a heading once its parameters are on the order —
     * the result lives in them — so it is not counted as outstanding. Without
     * this the order could never complete: nobody is going to type a value
     * into "Complete Blood Count" itself.
     */
    const pending = db.prepare(
      `SELECT COUNT(*) AS c FROM lab_order_items i
        WHERE i.order_id = ?
          AND i.status NOT IN ('result_entered','verified','cancelled')
          AND NOT EXISTS (SELECT 1 FROM lab_order_items c WHERE c.parent_item_id = i.id)`
    ).get(id).c;
    if (pending === 0) db.prepare("UPDATE lab_orders SET status = 'result_entered' WHERE id = ?").run(id);
  })();

  audit.log(req, 'enter_results', 'lab_order', id, { count: results.length });
  res.json(db.prepare('SELECT * FROM lab_order_items WHERE order_id = ? ORDER BY id').all(id));
}));

/**
 * Verification and release. A senior tech signs off, the report becomes
 * available, and the patient is messaged that it is ready for collection.
 */
router.post('/orders/:id/verify', requireRole('lab', 'doctor'), wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');

  assertReleased(order);
  // A panel's own row holds no result — its parameters do — so it is not
  // counted as missing one. Counting it would make a panel unreleasable.
  const unentered = db.prepare(
    `SELECT COUNT(*) AS c FROM lab_order_items i
      WHERE i.order_id = ? AND i.result_value IS NULL AND i.status != 'cancelled'
        AND NOT EXISTS (SELECT 1 FROM lab_order_items c WHERE c.parent_item_id = i.id)`
  ).get(id).c;
  if (unentered > 0) throw conflict(`${unentered} test(s) still have no result. Enter all results before verifying.`);

  db.prepare(
    `UPDATE lab_order_items SET status = 'verified', verified_by = ?, verified_at = datetime('now')
      WHERE order_id = ? AND status != 'cancelled'
        AND (status = 'result_entered'
             OR EXISTS (SELECT 1 FROM lab_order_items c WHERE c.parent_item_id = lab_order_items.id))`
  ).run(req.user.id, id);
  db.prepare("UPDATE lab_orders SET status = 'reported', reported_at = datetime('now') WHERE id = ?").run(id);

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(order.patient_id);
  const tests = db.prepare(
    "SELECT GROUP_CONCAT(test_name, ', ') AS t FROM lab_order_items\n       WHERE order_id = ? AND parent_item_id IS NULL"
  ).get(id).t;
  const to = patient.whatsapp || patient.phone;
  if (to) {
    whatsapp.notify({ to, template: 'lab_ready', refType: 'lab_order', refId: id, data: { orderNo: order.order_no, tests } });
  }

  if (order.visit_id) {
    db.prepare("INSERT INTO visit_events (visit_id, stage, detail, actor_id) VALUES (?, 'lab_reported', ?, ?)")
      .run(order.visit_id, `${order.order_no} verified and released`, req.user.id);

    /*
     * With the last report out, the patient is done at the lab and the cashier
     * is who they see next. Without this the visit sat in the diagnostics lane
     * until somebody happened to open its bill, and the queue board showed a
     * patient waiting at a counter that had already finished with them.
     */
    const stillOpen = db.prepare(
      `SELECT COUNT(*) AS c FROM lab_orders
        WHERE visit_id = ? AND status NOT IN ('reported','cancelled')`
    ).get(order.visit_id).c;
    if (!stillOpen) {
      /*
       * The last report is out, so the bench is finished with this patient.
       * The diagnostics were paid for before any of it started, so there is
       * nothing to settle here: they go to the pharmacy if the doctor wrote
       * anything, and otherwise to the desk to be closed.
       */
      const rxPending = db.prepare(
        "SELECT COUNT(*) AS c FROM prescriptions WHERE visit_id = ? AND status = 'pending'"
      ).get(order.visit_id).c;
      db.prepare(
        `UPDATE visits SET status = ?
          WHERE id = ? AND status = 'labs_pending'`
      ).run(rxPending ? 'pharmacy_pending' : 'billing_pending', order.visit_id);
    }
  }
  const critical = db.prepare(
    "SELECT test_name, result_value FROM lab_order_items WHERE order_id = ? AND abnormal_flag = 'critical'"
  ).all(id);

  audit.log(req, 'verify', 'lab_order', id);
  res.json({ ok: true, order: db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id), criticalResults: critical });
}));

router.post('/orders/:id/cancel', requireRole('lab', 'doctor'), wrap((req, res) => {
  const id = int(req.params.id);
  db.prepare("UPDATE lab_orders SET status = 'cancelled' WHERE id = ?").run(id);
  db.prepare("UPDATE lab_order_items SET status = 'cancelled' WHERE order_id = ?").run(id);
  audit.log(req, 'cancel', 'lab_order', id, { reason: str(req.body.reason) });
  res.json({ ok: true });
}));

router.delete('/orders/:id', requireRole('lab', 'doctor', 'admin'), wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');
  if (order.released_at || ['sample_collected', 'in_process', 'result_entered', 'reported'].includes(order.status)) {
    throw conflict('Cannot delete an order that has already been processed or billed.');
  }
  db.transaction(() => {
    db.prepare('DELETE FROM lab_order_items WHERE order_id = ?').run(id);
    db.prepare('DELETE FROM lab_orders WHERE id = ?').run(id);
  })();
  audit.log(req, 'delete', 'lab_order', id, { orderNo: order.order_no });
  res.json({ ok: true });
}));

router.put('/orders/:id', requireRole('lab', 'doctor', 'admin'), wrap((req, res) => {
  const id = int(req.params.id);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');
  if (order.released_at || ['sample_collected', 'in_process', 'result_entered', 'reported'].includes(order.status)) {
    throw conflict('Cannot modify an order that has already been processed or billed.');
  }
  const tests = req.body.tests;
  if (!Array.isArray(tests) || !tests.length) {
    throw badRequest('Order must contain at least one test.');
  }
  db.transaction(() => {
    db.prepare('UPDATE lab_orders SET priority = ?, clinical_notes = ? WHERE id = ?')
      .run(str(req.body.priority, order.priority || 'routine'), str(req.body.clinicalNotes, order.clinical_notes), id);
    db.prepare('DELETE FROM lab_order_items WHERE order_id = ?').run(id);
    const addItem = db.prepare(
      `INSERT INTO lab_order_items (order_id, test_id, test_name, price, unit, ref_range, parent_item_id, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const componentsOf = db.prepare('SELECT * FROM lab_tests WHERE component_of = ? AND active = 1 ORDER BY sort_order, id');
    const membersOf = db.prepare('SELECT t.* FROM lab_package_items pi JOIN lab_tests t ON t.code = pi.test_code WHERE pi.package_code = ? ORDER BY pi.sort_order');
    const expand = (test, parentId, depth) => {
      const itemId = addItem.run(id, test.id, test.name, parentId ? 0 : test.price, test.unit, refRangeText(test), parentId, 0).lastInsertRowid;
      if (depth > 2) return itemId;
      const under = membersOf.all(test.code).concat(componentsOf.all(test.code));
      under.forEach((child, i) => {
        const kid = expand(child, itemId, depth + 1);
        db.prepare('UPDATE lab_order_items SET sort_order = ? WHERE id = ?').run(i + 1, kid);
      });
      return itemId;
    };
    for (const t of tests) {
      const testId = int(t.testId ?? t);
      const test = db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(testId);
      if (!test) continue;
      expand(test, null, 0);
    }
  })();
  audit.log(req, 'update', 'lab_order', id, { orderNo: order.order_no });
  res.json({ ok: true });
}));

/** Printable report payload. */
router.get('/orders/:id/report', viewRoles, wrap((req, res) => {
  res.json(labOrders.reportData(int(req.params.id)));
}));

function assertVerified(id) {
  const order = db.prepare('SELECT id, order_no, status, released_at, billing_status, invoice_id FROM lab_orders WHERE id = ?').get(id);
  if (!order) throw notFound('Order not found');
  assertReleased(order);
  if (!['verified', 'reported'].includes(order.status)) {
    throw conflict(`${order.order_no} must be verified and released before printing or sharing the report.`);
  }
  return order;
}

/** Letterhead A4 diagnostic report PDF (header, watermark, and footer on every page). */
router.get('/orders/:id/pdf', viewRoles, wrap((req, res) => {
  const id = int(req.params.id);
  assertVerified(id);
  const doc = billShare.build('lab_report', id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${doc.filename}"`);
  res.end(doc.content);
}));

function requestBaseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const host = req.get('host');
  if (host && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
    return `${req.protocol}://${host}`;
  }
  return null;
}

/** Send the letterhead diagnostic report PDF to a WhatsApp number. */
router.post('/orders/:id/whatsapp', shareRoles, wrap(async (req, res) => {
  const id = int(req.params.id);
  assertVerified(id);
  const out = await billShare.sendToWhatsApp({
    kind: 'lab_report', refId: id, to: str(req.body.to), userId: req.user.id, baseUrl: requestBaseUrl(req),
  });
  audit.log(req, 'share', 'lab_order', id, {
    channel: 'whatsapp', to: out.to, sent: out.sent, docNo: out.docNo, error: out.error,
  });
  res.json(out);
}));

/** Tokenised link to the diagnostic report PDF without sending on WhatsApp. */
router.post('/orders/:id/share-link', shareRoles, wrap((req, res) => {
  const id = int(req.params.id);
  assertVerified(id);
  const out = billShare.linkOnly({ kind: 'lab_report', refId: id, userId: req.user.id, baseUrl: requestBaseUrl(req) });
  audit.log(req, 'share', 'lab_order', id, { channel: 'link', docNo: out.docNo });
  res.json(out);
}));

/** Every shared copy of this diagnostic report, newest first. */
router.get('/orders/:id/shares', viewRoles, wrap((req, res) => {
  res.json(billShare.history('lab_report', int(req.params.id)));
}));

// ------------------------------------------------ record tests done: hold/reopen
const recordRoles = requireRole('lab', 'nurse', 'doctor');

router.get('/record-holds', recordRoles, wrap((req, res) => {
  res.json(heldDrafts.list('lab_record', req.branchId ?? null));
}));

router.post('/record-holds', recordRoles, wrap((req, res) => {
  const tests = Array.isArray(req.body.tests) ? req.body.tests : [];
  if (!tests.length) throw badRequest('Pick at least one test before holding.');
  const reference = str(req.body.reference ?? req.body.note);
  if (!reference) throw badRequest('Enter a reference before holding.');

  const cleanTests = [];
  for (const t of tests) {
    const testId = int(t && (t.testId ?? t.id ?? t));
    const row = db.prepare('SELECT id, name FROM lab_tests WHERE id = ?').get(testId);
    if (!row) throw notFound(`Test #${testId} not found`);
    cleanTests.push({ testId: row.id, name: row.name });
  }
  const patientId = req.body.patientId ? int(req.body.patientId) : null;
  const created = heldDrafts.create({
    kind: 'lab_record',
    reference,
    patientId,
    payload: {
      tests: cleanTests,
      priority: str(req.body.priority, 'routine'),
      clinicalNotes: str(req.body.clinicalNotes) || '',
      patient: req.body.patient || null,
    },
    itemCount: cleanTests.length,
    totalEstimate: 0,
    branchId: req.branchId ?? null,
    userId: req.user.id,
  });
  audit.log(req, 'hold', 'lab_order', created.id, { holdNo: created.hold_no, tests: cleanTests.length });
  res.status(201).json(created);
}));

router.post('/record-holds/:id/reopen', recordRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const out = heldDrafts.reopen('lab_record', id, req.branchId ?? null);
  audit.log(req, 'reopen', 'lab_order', id, { holdNo: out.hold_no });
  res.json(out);
}));

router.delete('/record-holds/:id', recordRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const out = heldDrafts.discard('lab_record', id, req.branchId ?? null);
  audit.log(req, 'discard_hold', 'lab_order', id, { holdNo: out.holdNo });
  res.json(out);
}));

module.exports = router;
