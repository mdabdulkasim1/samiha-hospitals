'use strict';
const express = require('express');
const { db } = require('../db');
const { wrap, notFound, badRequest, conflict, requestBaseUrl } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { required, str, int, num, money, paging } = require('../lib/validate');
const { generate } = require('../lib/ids');
const billing = require('../services/billing');
const whatsapp = require('../services/whatsapp');
const audit = require('../lib/audit');
const clinic = require('../services/clinic');
const upi = require('../services/upi');
const billShare = require('../services/billShare');
const repricing = require('../services/repricing');
const heldDrafts = require('../services/heldDrafts');

const router = express.Router();
/*
 * The till is the cashier's. Reception books, registers and moves patients
 * through the clinic; it does not raise a bill, take money or read the day's
 * takings — one desk handles cash, and the record says which.
 *
 * The ward may read a bill — it needs the running total before a discharge —
 * but may not change one; the counsellor may, because waiving a charge is
 * their job. A doctor reads none of it: what a patient is charged has no
 * bearing on what they need, and a balance on the screen while a treatment is
 * being chosen is a thumb on that scale.
 */
const cashRoles = requireRole('cashier');
const raiseRoles = requireRole('cashier', 'nurse');
const billReadRoles = requireRole('cashier', 'counselor', 'ward', 'nurse');
const viewRoles = requireRole('cashier', 'counselor', 'ward');

router.get('/nurse-bills', raiseRoles, wrap((req, res) => {
  const { limit, offset, page } = paging(req.query, 50);
  const date = str(req.query.date);
  const from = str(req.query.from) || date;
  const to = str(req.query.to) || date;
  const rows = db.prepare(
    `SELECT i.id, i.invoice_no, i.patient_id, i.visit_id, i.kind, i.status,
            i.gross, i.net, i.paid, i.balance, i.notes, i.created_at,
            p.uhid, p.age_years, p.gender, (p.first_name || ' ' || COALESCE(p.last_name, '')) AS patient_name, p.phone,
            v.visit_no, u.name AS created_by_name, u.role AS created_by_role,
            (SELECT GROUP_CONCAT(ii.description, ', ')
               FROM invoice_items ii WHERE ii.invoice_id = i.id) AS items_summary
       FROM invoices i
       JOIN patients p ON p.id = i.patient_id
       LEFT JOIN visits v ON v.id = i.visit_id
       LEFT JOIN users u ON u.id = i.created_by
      WHERE i.status != 'cancelled'
        AND i.kind != 'pharmacy'
        AND (u.role = 'nurse' OR i.created_by = ?)
        AND (? IS NULL OR date(i.created_at) >= ?)
        AND (? IS NULL OR date(i.created_at) <= ?)
      ORDER BY i.id DESC LIMIT ? OFFSET ?`
  ).all(req.user.id, from, from, to, to, limit, offset);
  res.json({ rows, page, limit });
}));

router.get('/invoices', viewRoles, wrap((req, res) => {
  const status = str(req.query.status);
  const type = str(req.query.type);
  const patientId = req.query.patientId ? int(req.query.patientId) : null;
  const date = str(req.query.date);
  const from = str(req.query.from) || date;
  const to = str(req.query.to) || date;
  const { limit, offset, page } = paging(req.query, 50);
  let typeClause = '';
  if (type === 'diagnosis') {
    typeClause = " AND (i.kind = 'lab' OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = i.id AND ii.ref_type IN ('lab','diagnostic','radiology','imaging')))";
  } else if (type === 'fees') {
    typeClause = " AND EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = i.id AND (ii.ref_type = 'consultation' OR LOWER(ii.description) LIKE '%consult%' OR LOWER(ii.description) LIKE '%fee%'))";
  } else if (type === 'pharmacy') {
    typeClause = " AND (i.kind = 'pharmacy' OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = i.id AND ii.ref_type = 'pharmacy'))";
  }
  const rows = db.prepare(
    `SELECT i.*, p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name, p.age_years, p.gender, p.phone, p.whatsapp,
            v.visit_no, a.ip_no
       FROM invoices i JOIN patients p ON p.id = i.patient_id
       LEFT JOIN visits v ON v.id = i.visit_id LEFT JOIN admissions a ON a.id = i.admission_id
      WHERE (? IS NULL OR i.status = ?) AND (? IS NULL OR i.patient_id = ?)
        AND (? IS NULL OR date(i.created_at) >= ?) AND (? IS NULL OR date(i.created_at) <= ?)${typeClause}
      ORDER BY i.id DESC LIMIT ? OFFSET ?`
  ).all(status, status, patientId, patientId, from, from, to, to, limit, offset);
  attachPaymentsByMode(rows, 'id');
  const totals = db.prepare(
    `SELECT COALESCE(SUM(net),0) AS billed, COALESCE(SUM(paid),0) AS collected,
            COALESCE(SUM(CASE WHEN status IN ('unpaid','partial') THEN balance ELSE 0 END),0) AS outstanding,
            COALESCE(SUM(CASE WHEN status IN ('unpaid','partial') THEN 1 ELSE 0 END),0) AS unpaidCount
       FROM invoices WHERE status != 'cancelled'`
  ).get();
  res.json({ rows, totals, page, limit });
}));

/**
 * Who the cashier still has to collect from today.
 *
 * The desk's question is not "which invoices exist" but "who is in the
 * building owing us money, and who is about to be". So this walks the day
 * forward rather than the ledger backward: everyone booked today, everyone who
 * walked in without an appointment, and where each of them has got to.
 *
 * A row is in one of four states, and they are deliberately different things:
 *
 *   expected       booked, not arrived — nothing to collect yet, but the desk
 *                  can see it coming
 *   awaiting_bill  in the clinic, no bill raised — somebody has to assemble it
 *   to_collect     a bill with a balance — this is the actual work
 *   settled        paid, or nothing to pay
 *
 * Only the third is money. Counting the first as "pending collection" would
 * give the cashier a number they cannot act on and that falls when patients
 * simply fail to turn up.
 */
// The money desk's list, and only theirs: it names every patient in the
// building and what each of them owes, which is not a doctor's to read across
// the whole clinic — they see their own day in My Clinic.
const deskRoles = requireRole('cashier', 'counselor');

function attachPaymentsByMode(rows, idField = 'invoice_id') {
  const ids = [...new Set((rows || []).map((r) => r && r[idField]).filter(Boolean))];
  const byInv = new Map();
  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    const payRows = db.prepare(
      `SELECT invoice_id, mode, COALESCE(SUM(amount), 0) AS total
         FROM payments
        WHERE invoice_id IN (${placeholders})
        GROUP BY invoice_id, mode`
    ).all(...ids);
    for (const p of payRows) {
      if (!byInv.has(p.invoice_id)) byInv.set(p.invoice_id, {});
      byInv.get(p.invoice_id)[String(p.mode || '').toLowerCase()] = billing.round2(p.total);
    }
  }
  for (const r of (rows || [])) {
    r.payments_by_mode = r[idField] ? (byInv.get(r[idField]) || {}) : {};
  }
  return rows;
}

router.get('/pending', deskRoles, wrap((req, res) => {
  const date = str(req.query.date) || new Date().toISOString().slice(0, 10);

  const rows = db.prepare(
    `WITH day AS (
       -- Everyone booked today, whether or not they have arrived.
       SELECT a.id AS appointment_id, a.patient_id, a.scheduled_at AS at,
              a.status AS appt_status, a.doctor_id, a.guest_name, a.guest_phone,
              (SELECT v.id FROM visits v
                WHERE (v.appointment_id = a.id
                       OR (v.patient_id = a.patient_id AND date(v.arrived_at) = ?))
                  AND v.status != 'cancelled'
                ORDER BY v.id DESC LIMIT 1) AS visit_id,
              NULL AS standalone_invoice_id
         FROM appointments a
        WHERE date(a.scheduled_at) = ? AND a.status != 'cancelled'
       UNION ALL
       -- ...and everyone who simply walked in.
       SELECT NULL, v.patient_id, v.arrived_at, NULL, v.doctor_id, NULL, NULL, v.id, NULL
         FROM visits v
        WHERE date(v.arrived_at) = ? AND v.status != 'cancelled'
          AND (v.appointment_id IS NULL OR NOT EXISTS (
                SELECT 1 FROM appointments a2
                 WHERE a2.id = v.appointment_id AND date(a2.scheduled_at) = ?))
       UNION ALL
       -- ...and standalone walk-in bills raised without a visit (e.g. nurse dressing/injection).
       SELECT NULL, i.patient_id, i.created_at, NULL, NULL, NULL, NULL, NULL, i.id
         FROM invoices i
        WHERE i.visit_id IS NULL AND i.admission_id IS NULL
          AND i.kind != 'pharmacy' AND i.status != 'cancelled'
          AND date(i.created_at) = ?
     )
     SELECT day.appointment_id, day.visit_id, day.at, day.appt_status,
            COALESCE(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), day.guest_name) AS patient_name,
            p.id AS patient_id, p.uhid, p.age_years, p.gender, COALESCE(p.phone, day.guest_phone) AS phone,
            u.name AS doctor_name, dp.doctor_code,
            v.visit_no, v.status AS visit_status, v.token_no,
            i.id AS invoice_id, i.invoice_no, i.kind AS invoice_kind, i.net, i.paid, i.balance, i.status AS invoice_status
       FROM day
       LEFT JOIN patients p ON p.id = day.patient_id
       LEFT JOIN users u ON u.id = day.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
       LEFT JOIN visits v ON v.id = day.visit_id
       -- The hospital bill, never the pharmacy's: the pharmacy collects at its
       -- own counter, so its bill is not what this desk is waiting on.
       LEFT JOIN invoices i ON i.id = COALESCE(day.standalone_invoice_id, (
         SELECT i2.id FROM invoices i2
          WHERE i2.visit_id = day.visit_id AND i2.status != 'cancelled'
            AND i2.kind != 'pharmacy'
          ORDER BY i2.id DESC LIMIT 1))
      ORDER BY day.at`
  ).all(date, date, date, date, date);

  attachPaymentsByMode(rows, 'invoice_id');
  const invIds = [...new Set(rows.map((r) => r && r.invoice_id).filter(Boolean))];
  const diagSet = new Set();
  const feesSet = new Set();
  if (invIds.length) {
    const ph = invIds.map(() => '?').join(',');
    for (const it of db.prepare(
      `SELECT invoice_id, ref_type, description FROM invoice_items WHERE invoice_id IN (${ph})`
    ).all(...invIds)) {
      const rt = String(it.ref_type || '').toLowerCase();
      const desc = String(it.description || '').toLowerCase();
      if (['lab', 'diagnostic', 'radiology', 'imaging'].includes(rt)) diagSet.add(Number(it.invoice_id));
      if (rt === 'consultation' || desc.includes('consult') || desc.includes('fee')) feesSet.add(Number(it.invoice_id));
    }
  }
  for (const r of rows) {
    if (r.invoice_id && r.balance > 0.009) r.state = 'to_collect';
    else if (r.invoice_id) r.state = 'settled';
    else if (r.visit_id) r.state = 'awaiting_bill';
    else r.state = 'expected';
    r.has_diagnosis = Boolean(r.invoice_id && (r.invoice_kind === 'lab' || diagSet.has(Number(r.invoice_id))));
    r.has_fees = Boolean(r.invoice_id && feesSet.has(Number(r.invoice_id)));
  }

  const count = (s) => rows.filter((r) => r.state === s).length;
  res.json({
    date,
    rows,
    totals: {
      expected: count('expected'),
      awaitingBill: count('awaiting_bill'),
      toCollect: count('to_collect'),
      settled: count('settled'),
      amountToCollect: billing.round2(rows
        .filter((r) => r.state === 'to_collect')
        .reduce((t, r) => t + Number(r.balance || 0), 0)),
    },
  });
}));

/* ------------------------------------------------- diagnostics at the counter
 * A doctor orders a test and says nothing about the price — quite deliberately,
 * because a rate in front of someone choosing a treatment is a thumb on the
 * scale. That leaves the pricing to this desk, which is also where it belongs:
 * the cashier is the one who knows what was agreed, what the concession is and
 * what the patient can pay today.
 *
 * So an order arrives here with names and no figures. The cashier sets a rate
 * against each line — prefilled from the tariff where the clinic has set one,
 * and typed in where it has not — posts them to the visit's bill, and takes the
 * money. Settling the bill is what lets the order through to the bench.
 */
router.get('/diagnostics/pending', cashRoles, wrap((req, res) => {
  const date = str(req.query.date);
  const from = str(req.query.from) || date;
  const to = str(req.query.to) || date;
  const rows = db.prepare(
    `SELECT o.id, o.order_no, o.priority, o.ordered_at, o.clinical_notes, o.billing_status,
            o.invoice_id, o.visit_id, o.patient_id, o.referred_by, o.referrer_name,
            p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name,
            p.age_years, p.gender, p.phone,
            u.name AS doctor_name, dp.doctor_code, v.visit_no,
            i.invoice_no, i.balance AS invoice_balance, i.status AS invoice_status
       FROM lab_orders o
       JOIN patients p ON p.id = o.patient_id
       LEFT JOIN users u ON u.id = o.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = o.doctor_id
       LEFT JOIN visits v ON v.id = o.visit_id
       LEFT JOIN invoices i ON i.id = o.invoice_id
      WHERE o.released_at IS NULL AND (o.status IS NULL OR o.status != 'cancelled')
        AND (? IS NULL OR date(o.ordered_at) >= ?) AND (? IS NULL OR date(o.ordered_at) <= ?)
      ORDER BY CASE o.priority WHEN 'stat' THEN 0 WHEN 'urgent' THEN 1 ELSE 2 END, o.id`
  ).all(from, from, to, to);

  /*
   * Each line carries the tariff rate as `suggested_price` and whatever has
   * been keyed so far as `price`. They are kept apart on purpose: a zero the
   * clinic never set and a zero the cashier deliberately typed are different
   * things, and only the second should quietly pass.
   */
  /*
   * What was ordered, not what it expands into. A panel's parameters are rows
   * on the order so the bench can report them one by one, but they carry no
   * rate and are not the cashier's business: a urine routine is one line to
   * price, not the twenty-five parameters it will be reported in.
   */
  const itemsOf = db.prepare(
    `SELECT i.id, i.test_name, i.price, i.status, t.sample_type, t.category, t.bill_group,
            t.price AS suggested_price
       FROM lab_order_items i LEFT JOIN lab_tests t ON t.id = i.test_id
      WHERE i.order_id = ? AND i.parent_item_id IS NULL ORDER BY i.id`
  );
  attachPaymentsByMode(rows, 'invoice_id');
  for (const r of rows) {
    r.items = itemsOf.all(r.id);
    r.unpriced = r.items.filter((it) => !(it.price > 0) && !(it.suggested_price > 0)).length;
    r.total = billing.round2(r.items.reduce((t, it) => t + Number(it.price || it.suggested_price || 0), 0));
    // Who sent them, for an order that has no ordering doctor at all.
    r.referral = r.doctor_name
      || (r.referred_by === 'external' ? r.referrer_name || 'Outside referral'
        : r.referred_by === 'self' ? 'Self — walked in' : null);
  }
  res.json({ rows, count: rows.length });
}));

/** Price the lines and put them on the patient's bill. */
router.post('/diagnostics/:orderId/bill', cashRoles, wrap((req, res) => {
  const orderId = int(req.params.orderId);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(orderId);
  if (!order) throw notFound('Diagnostic order not found');
  if (order.status === 'cancelled') throw conflict('That order was cancelled.');
  if (order.released_at) throw conflict(`${order.order_no} has already been released to the lab.`);

  // Again the ordered tests only — pricing a panel's parameters would put
  // twenty-five extra lines on the patient's bill for one test.
  const items = db.prepare(
    'SELECT * FROM lab_order_items WHERE order_id = ? AND parent_item_id IS NULL'
  ).all(orderId);
  if (!items.length) throw badRequest('That order has no tests on it.');

  // Whatever the cashier typed, keyed by line. A line left out keeps the rate
  // it already had, which for most tests is the one off the tariff.
  const keyed = new Map();
  for (const p of (req.body.prices || [])) keyed.set(int(p.itemId), num(p.unitPrice, 0));

  const priced = items
    .filter((it) => it.status !== 'cancelled')
    .map((it) => ({ ...it, rate: keyed.has(it.id) ? keyed.get(it.id) : Number(it.price || 0) }));
  if (priced.some((it) => it.rate < 0)) throw badRequest('A rate cannot be negative.');
  if (!priced.some((it) => it.rate > 0)) {
    throw badRequest('Set a rate against at least one test before billing it.');
  }

  const invoiceId = db.transaction(() => {
    for (const it of priced) {
      db.prepare('UPDATE lab_order_items SET price = ? WHERE id = ?').run(it.rate, it.id);
    }

    /*
     * The hospital bill for this visit, not the pharmacy's — the pharmacy takes
     * its own money at its own counter, and diagnostics must not land on a bill
     * the patient has already settled there. A walk-in with no visit gets a
     * bill of their own.
     */
    let invoice = order.invoice_id
      ? db.prepare('SELECT * FROM invoices WHERE id = ?').get(order.invoice_id)
      : null;
    if (!invoice && order.visit_id) {
      invoice = db.prepare(
        `SELECT * FROM invoices
          WHERE visit_id = ? AND status NOT IN ('cancelled') AND kind != 'pharmacy'
          ORDER BY id DESC LIMIT 1`
      ).get(order.visit_id);
    }
    if (!invoice || invoice.status === 'cancelled') {
      invoice = billing.createInvoice({
        patientId: order.patient_id, visitId: order.visit_id || null,
        kind: 'opd', createdBy: req.user.id,
      });
    }

    for (const it of priced) {
      if (it.rate > 0 && !billing.hasItem(invoice.id, 'lab', it.id)) {
        billing.addItem(invoice.id, {
          refType: 'lab', refId: it.id,
          description: `Diagnostic — ${it.test_name}`, qty: 1, unitPrice: it.rate,
        });
      }
    }
    db.prepare("UPDATE lab_orders SET invoice_id = ?, billing_status = 'billed' WHERE id = ?")
      .run(invoice.id, orderId);
    return invoice.id;
  })();

  audit.log(req, 'bill_diagnostics', 'lab_order', orderId, { invoiceId });
  const invoice = billing.fullInvoice(invoiceId);
  res.json({
    order: db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(orderId),
    invoice,
    // Paying can settle it outright — a fully-covered patient owes nothing, and
    // the order goes straight through.
    released: Boolean(db.prepare('SELECT released_at FROM lab_orders WHERE id = ?').get(orderId).released_at),
  });
}));

/**
 * Let an order through without the money.
 *
 * A STAT troponin does not queue at a till, and a patient on an assistance
 * programme should not have a test held over a rate nobody has set yet. The
 * cashier can open the gate by hand — but it is a waiver, not a discount: the
 * charge stays on the bill, and the reason is recorded against their name.
 */
router.post('/diagnostics/:orderId/release', cashRoles, wrap((req, res) => {
  required(req.body, ['reason']);
  const orderId = int(req.params.orderId);
  const order = db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(orderId);
  if (!order) throw notFound('Diagnostic order not found');
  if (order.status === 'cancelled') throw conflict('That order was cancelled.');
  if (order.released_at) throw conflict(`${order.order_no} is already with the lab.`);

  const reason = str(req.body.reason);
  if (reason.length < 4) throw badRequest('Say why this is going through unpaid.');

  db.prepare(
    `UPDATE lab_orders
        SET released_at = datetime('now'), released_by = ?, release_note = ?,
            billing_status = 'waived'
      WHERE id = ?`
  ).run(req.user.id, reason, orderId);
  audit.log(req, 'release_diagnostics', 'lab_order', orderId, { reason });
  res.json(db.prepare('SELECT * FROM lab_orders WHERE id = ?').get(orderId));
}));

/* ------------------------------------------ bringing old bills onto the card
 * Admin's, not the counter's. Repricing is a decision about the clinic's own
 * rate card applied across many patients at once, and it is shown in full
 * before it is made — the preview runs the identical walk inside a transaction
 * that is then thrown away, so it cannot promise a figure the change declines
 * to produce.
 */
router.get('/tariff/repricing', requireRole('admin'), wrap((_req, res) => {
  res.json(repricing.plan());
}));

router.post('/tariff/reprice', requireRole('admin'), wrap((req, res) => {
  const done = repricing.apply(req.user.id);
  audit.log(req, 'reprice_to_tariff', 'invoice', null, {
    invoices: done.totals.invoices, lines: done.totals.lines, delta: done.totals.delta,
  });
  res.json(done);
}));

router.get('/invoices/:id', billReadRoles, wrap((req, res) => {
  const inv = billing.fullInvoice(int(req.params.id));
  if (!inv) throw notFound('Invoice not found');
  res.json(inv);
}));

/**
 * The bill as a UPI request: the link a patient's app understands, and the
 * square that goes on the printed invoice.
 *
 * It asks for what is still owed, not what the bill came to, so a patient who
 * has already part-paid scans a code for the remainder. Nothing is returned
 * when the clinic has not set a collection account — a QR pointing nowhere is
 * worse on a bill than no QR at all.
 */
router.get('/invoices/:id/upi', billReadRoles, wrap((req, res) => {
  const inv = billing.fullInvoice(int(req.params.id));
  if (!inv) throw notFound('Invoice not found');

  const profile = clinic.profile();
  const amount = billing.round2(Math.max(inv.balance, 0));
  const uri = amount > 0 ? upi.link({
    upiId: profile.upiId, payeeName: profile.upiName, amount,
    invoiceNo: inv.invoice_no, note: `${inv.invoice_no} ${profile.name || ''}`.trim(),
  }) : null;

  res.json({
    configured: Boolean(profile.upiId),
    invoiceNo: inv.invoice_no,
    payee: profile.upiName || profile.name,
    upiId: profile.upiId || null,
    amount,
    uri,
    svg: uri ? upi.qrSvg(uri) : null,
  });
}));

/*
 * ------------------------------------------------------- the bill, as a file
 *
 * A clinic this size prints two or three hundred bills a month and most are
 * read once. These three endpoints are the other way out of the counter: the
 * same invoice as a PDF, downloaded, or sent to the patient's own WhatsApp.
 */

/** The bill as a PDF — the identical document that would have been sent. */
router.get('/invoices/:id/pdf', billReadRoles, wrap((req, res) => {
  const doc = billShare.build('invoice', int(req.params.id));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${doc.filename}"`);
  res.end(doc.content);
}));

/**
 * Send the bill to a WhatsApp number.
 *
 * The number is given by the counter rather than taken from the record: a
 * patient often wants the bill on a relative's phone, and the one on file may
 * be a landline. What is on file is offered as the suggestion and nothing
 * more.
 *
 * A refusal by WhatsApp comes back as `sent: false` with the reason, not as
 * an error — the bill was built and stored either way, and the cashier needs
 * to be told now, while the patient is still at the counter and paper is
 * still an option.
 */
router.post('/invoices/:id/whatsapp', deskRoles, wrap(async (req, res) => {
  const id = int(req.params.id);
  const out = await billShare.sendToWhatsApp({
    kind: 'invoice', refId: id, to: str(req.body.to), userId: req.user.id, baseUrl: requestBaseUrl(req),
  });
  audit.log(req, 'share', 'invoice', id, {
    channel: 'whatsapp', to: out.to, sent: out.sent, docNo: out.docNo, error: out.error,
  });
  res.json(out);
}));

/** A link to the bill with nothing sent — shown on screen or copied. */
router.post('/invoices/:id/share-link', deskRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const out = billShare.linkOnly({ kind: 'invoice', refId: id, userId: req.user.id, baseUrl: requestBaseUrl(req) });
  audit.log(req, 'share', 'invoice', id, { channel: 'link', docNo: out.docNo });
  res.json(out);
}));

/** Every copy of this bill that has gone out, and whether it arrived. */
router.get('/invoices/:id/shares', viewRoles, wrap((req, res) => {
  res.json(billShare.history('invoice', int(req.params.id)));
}));

router.post('/invoices', raiseRoles, wrap((req, res) => {
  required(req.body, ['patientId']);
  const inv = billing.createInvoice({
    patientId: int(req.body.patientId), visitId: int(req.body.visitId) || null,
    admissionId: int(req.body.admissionId) || null, kind: str(req.body.kind, 'opd'),
    createdBy: req.user.id, notes: str(req.body.notes),
  });
  audit.log(req, 'create', 'invoice', inv.id, { invoiceNo: inv.invoice_no });
  res.status(201).json(billing.fullInvoice(inv.id));
}));

router.post('/invoices/:id/items', raiseRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw notFound('Invoice not found');
  if (['paid', 'cancelled'].includes(inv.status)) throw conflict(`Cannot add items to a ${inv.status} invoice.`);
  required(req.body, ['description', 'unitPrice']);

  /*
   * A line off the clinic's own directory that nobody has priced yet.
   *
   * The board arrived with four hundred services and no rates, to be filled
   * in by the owner. Until one is, charging zero for it would be the worst
   * of the three possible behaviours: the patient pays nothing, the bill
   * looks complete, and the clinic finds out at the month end. So the line
   * is refused and the reason says exactly what to do. A cashier who types
   * a real amount is quoting a price, which is a different thing and is
   * allowed.
   */
  const refType = str(req.body.refType, 'service');
  const refId = int(req.body.refId) || null;
  if (refId && ['service', 'test'].includes(refType) && !money(req.body.unitPrice)) {
    const table = refType === 'service' ? 'services' : 'lab_tests';
    const item = db.prepare(
      `SELECT name, price, rate_set_at FROM ${table} WHERE id = ?`).get(refId);
    if (item && !(item.price > 0) && !item.rate_set_at) {
      throw badRequest(`No rate is set for ${item.name}. `
        + 'Set it under Services & Rates — or type the amount here if this one is a quote.');
    }
  }

  billing.addItem(id, {
    refType, refId,
    description: str(req.body.description), qty: num(req.body.qty, 1) || 1,
    unitPrice: money(req.body.unitPrice), discount: money(req.body.discount, 0), taxPct: num(req.body.taxPct, 0),
  });
  audit.log(req, 'add_item', 'invoice', id);
  res.status(201).json(billing.fullInvoice(id));
}));

router.delete('/invoices/:id/items/:itemId', cashRoles, wrap((req, res) => {
  const id = int(req.params.id);
  db.prepare('DELETE FROM invoice_items WHERE id = ? AND invoice_id = ?').run(int(req.params.itemId), id);
  billing.recalc(id);
  res.json(billing.fullInvoice(id));
}));

router.post('/invoices/:id/discount', cashRoles, wrap((req, res) => {
  const id = int(req.params.id);
  if (req.body.slidingScalePct !== undefined) billing.applySlidingScale(id, num(req.body.slidingScalePct));
  if (req.body.assistanceAmount !== undefined) billing.applyAssistance(id, money(req.body.assistanceAmount));
  if (req.body.insuranceAmount !== undefined) {
    db.prepare('UPDATE invoices SET insurance_covered = ? WHERE id = ?').run(money(req.body.insuranceAmount), id);
    billing.recalc(id);
  }
  audit.log(req, 'discount', 'invoice', id, req.body);
  res.json(billing.fullInvoice(id));
}));

/**
 * The discount the cashier gives on the bill as a whole, before it is printed.
 *
 * Taken either as rupees off or as a percentage of what is chargeable, and
 * stored as rupees whichever way it was entered, so the bill records what was
 * actually given rather than a percentage that would drift if a line were
 * added afterwards.
 *
 * Two things it will not do. It will not take a bill below zero, because a
 * discount is not a refund and there is a separate way to give money back. And
 * it will not exceed what is left after the sliding scale, assistance and the
 * insurer have already been taken off -- those are somebody else's money, and
 * discounting them again would hand the patient a credit the clinic never had.
 */
router.post('/invoices/:id/bill-discount', cashRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw notFound('Invoice not found');
  if (['cancelled', 'written_off'].includes(inv.status)) {
    throw conflict(`Cannot discount a ${inv.status} invoice.`);
  }

  // What the patient would otherwise be asked for, before this discount.
  const chargeable = billing.round2(Math.max(
    inv.gross - inv.discount - inv.sliding_discount - inv.assistance_covered
      - inv.insurance_covered + inv.tax, 0));

  let amount;
  if (req.body.pct !== undefined) {
    const pct = num(req.body.pct);
    if (pct < 0 || pct > 100) throw badRequest('A discount percentage must be between 0 and 100.');
    amount = billing.round2(chargeable * (pct / 100));
  } else {
    required(req.body, ['amount']);
    amount = money(req.body.amount);
  }
  if (amount < 0) throw badRequest('A discount cannot be negative.');
  if (amount > chargeable) {
    throw badRequest(`That is more than the bill. At most ${chargeable.toFixed(2)} can be given here.`);
  }
  // Money already taken cannot be discounted away; refund it instead.
  if (amount > billing.round2(chargeable - inv.paid)) {
    throw conflict(`${inv.paid.toFixed(2)} has already been paid on this bill. `
      + `A discount here can be at most ${billing.round2(chargeable - inv.paid).toFixed(2)} — `
      + 'refund the difference rather than discounting it.');
  }

  db.prepare('UPDATE invoices SET bill_discount = ?, bill_discount_reason = ? WHERE id = ?')
    .run(amount, str(req.body.reason) || null, id);
  const updated = billing.recalc(id);
  audit.log(req, 'bill_discount', 'invoice', id,
    { from: inv.bill_discount, to: amount, reason: str(req.body.reason) || null });
  res.json(billing.fullInvoice(updated.id));
}));

// ------------------------------------------------------------- 1. Accept payment
/** "Patient Able To Pay For Labs and Visit?" → Yes → "Accept Payment". */
router.post('/invoices/:id/payments', cashRoles, wrap((req, res) => {
  const id = int(req.params.id);
  required(req.body, ['amount', 'mode']);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw notFound('Invoice not found');
  if (inv.status === 'cancelled') throw conflict('This invoice is cancelled.');

  const amount = money(req.body.amount);
  if (amount <= 0) throw badRequest('Payment amount must be greater than zero.');
  if (amount - inv.balance > 0.009) {
    throw badRequest(`Payment of ${amount} exceeds the outstanding balance of ${inv.balance.toFixed(2)}.`);
  }

  /*
   * The counter takes the whole of what is owed.
   *
   * A part payment leaves a balance nobody agreed to and nobody owns: the
   * patient thinks the bill is dealt with, the day book says otherwise, and
   * there is no record of why the difference was let go. Where the patient
   * cannot manage the figure the clinic has two answers and both are
   * decisions somebody makes and signs — a discount on the bill, or a written
   * payment-plan agreement with a schedule behind it. An instalment against
   * such a plan comes through its own route, which is why this rule does not
   * reach it.
   */
  if (inv.balance - amount > 0.009 && !req.body.installmentOf) {
    const plan = db.prepare("SELECT 1 FROM payment_plans WHERE invoice_id = ? AND status = 'active'").get(id);
    if (!plan) {
      throw badRequest(
        `Collect the full ${inv.balance.toFixed(2)}. To take less, give a discount on the bill `
        + 'or record a payment-plan agreement first — a part payment on its own leaves a balance '
        + 'with nothing behind it.'
      );
    }
  }

  const { receiptNo, invoice } = billing.addPayment(id, {
    patientId: inv.patient_id, amount, mode: str(req.body.mode),
    reference: str(req.body.reference), notes: str(req.body.notes), receivedBy: req.user.id,
  });

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(inv.patient_id);
  const to = patient.whatsapp || patient.phone;
  if (to) {
    whatsapp.notify({
      to, template: 'payment_receipt', refType: 'invoice', refId: id,
      data: { amount: amount.toFixed(2), mode: str(req.body.mode), receiptNo,
              invoiceNo: invoice.invoice_no, balance: invoice.balance.toFixed(2) },
    });
  }
  audit.log(req, 'payment', 'invoice', id, { receiptNo, amount, mode: req.body.mode });
  res.status(201).json({ receiptNo, invoice: billing.fullInvoice(id) });
}));

// -------------------------------------------------- 2. Payment Plan Agreement
/**
 * "No, or Not Completely" → "Payment Plan Agreement Form".
 * Generates the instalment schedule the patient signs against.
 */
router.post('/invoices/:id/payment-plan', cashRoles, wrap((req, res) => {
  const id = int(req.params.id);
  required(req.body, ['installments']);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw notFound('Invoice not found');
  if (inv.balance <= 0) throw conflict('This invoice has no outstanding balance.');

  const existing = db.prepare("SELECT * FROM payment_plans WHERE invoice_id = ? AND status = 'active'").get(id);
  if (existing) throw conflict(`An active payment plan already exists (${existing.agreement_no}).`);

  const installments = int(req.body.installments);
  if (installments < 1 || installments > 60) throw badRequest('Instalments must be between 1 and 60.');

  const downPayment = money(req.body.downPayment, 0);
  if (downPayment > inv.balance) throw badRequest('Down payment cannot exceed the outstanding balance.');
  const financed = billing.round2(inv.balance - downPayment);
  const perInstallment = billing.round2(financed / installments);
  const frequency = str(req.body.frequency, 'monthly');
  const startDate = str(req.body.startDate) || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const agreementNo = generate('paymentPlan');

  const planId = db.transaction(() => {
    const info = db.prepare(
      `INSERT INTO payment_plans (agreement_no, invoice_id, patient_id, total_amount, down_payment,
                                  installments, installment_amount, frequency, start_date, notes, agreed_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(agreementNo, id, inv.patient_id, financed, downPayment, installments, perInstallment,
          frequency, startDate, str(req.body.notes), req.user.id);

    const stepDays = frequency === 'weekly' ? 7 : frequency === 'fortnightly' ? 14 : 30;
    let allocated = 0;
    for (let i = 0; i < installments; i += 1) {
      const due = new Date(new Date(startDate).getTime() + i * stepDays * 86400000).toISOString().slice(0, 10);
      // The last instalment absorbs any rounding remainder.
      const amount = i === installments - 1 ? billing.round2(financed - allocated) : perInstallment;
      allocated = billing.round2(allocated + amount);
      db.prepare('INSERT INTO payment_plan_installments (plan_id, seq, due_date, amount) VALUES (?, ?, ?, ?)')
        .run(info.lastInsertRowid, i + 1, due, amount);
    }
    return info.lastInsertRowid;
  })();

  if (downPayment > 0) {
    billing.addPayment(id, { patientId: inv.patient_id, amount: downPayment,
      mode: str(req.body.downPaymentMode, 'cash'), notes: `Down payment for plan ${agreementNo}`, receivedBy: req.user.id });
  }

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(inv.patient_id);
  const to = patient.whatsapp || patient.phone;
  if (to) {
    whatsapp.notify({ to, template: 'payment_plan', refType: 'payment_plan', refId: planId,
      data: { agreementNo, installments, installmentAmount: perInstallment.toFixed(2), frequency, startDate } });
  }

  audit.log(req, 'create', 'payment_plan', planId, { agreementNo, financed, installments });
  res.status(201).json({
    plan: db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(planId),
    schedule: db.prepare('SELECT * FROM payment_plan_installments WHERE plan_id = ? ORDER BY seq').all(planId),
    invoice: billing.fullInvoice(id),
  });
}));

router.get('/payment-plans', viewRoles, wrap((req, res) => {
  res.json(db.prepare(
    `SELECT pp.*, i.invoice_no, i.balance AS invoice_balance, p.uhid, p.age_years, p.gender,
            (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name, p.phone,
            (SELECT MIN(due_date) FROM payment_plan_installments WHERE plan_id = pp.id AND status = 'due') AS next_due
       FROM payment_plans pp JOIN invoices i ON i.id = pp.invoice_id JOIN patients p ON p.id = pp.patient_id
      WHERE (? IS NULL OR pp.status = ?)
      ORDER BY pp.id DESC LIMIT 200`
  ).all(str(req.query.status), str(req.query.status)));
}));

/** Record an instalment payment and roll the plan forward. */
router.post('/payment-plans/:id/installments/:seq/pay', cashRoles, wrap((req, res) => {
  const planId = int(req.params.id);
  const plan = db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(planId);
  if (!plan) throw notFound('Payment plan not found');
  const inst = db.prepare('SELECT * FROM payment_plan_installments WHERE plan_id = ? AND seq = ?')
    .get(planId, int(req.params.seq));
  if (!inst) throw notFound('Instalment not found');
  if (inst.status === 'paid') throw conflict('This instalment is already paid.');

  const amount = money(req.body.amount, inst.amount - inst.paid);
  const { receiptNo } = billing.addPayment(plan.invoice_id, {
    patientId: plan.patient_id, amount, mode: str(req.body.mode, 'cash'),
    reference: str(req.body.reference), notes: `Instalment ${inst.seq} of plan ${plan.agreement_no}`,
    receivedBy: req.user.id,
  });

  const paid = billing.round2(inst.paid + amount);
  db.prepare('UPDATE payment_plan_installments SET paid = ?, status = ? WHERE id = ?')
    .run(paid, paid >= inst.amount - 0.009 ? 'paid' : 'due', inst.id);

  const open = db.prepare("SELECT COUNT(*) AS c FROM payment_plan_installments WHERE plan_id = ? AND status = 'due'").get(planId).c;
  if (!open) db.prepare("UPDATE payment_plans SET status = 'completed' WHERE id = ?").run(planId);

  audit.log(req, 'installment_payment', 'payment_plan', planId, { seq: inst.seq, amount });
  res.json({ receiptNo, plan: db.prepare('SELECT * FROM payment_plans WHERE id = ?').get(planId),
    schedule: db.prepare('SELECT * FROM payment_plan_installments WHERE plan_id = ? ORDER BY seq').all(planId) });
}));

// ------------------------------------------------ 3. Document payment exception
/**
 * "Document Payment Exception" — a supervisor writes off or defers a balance
 * the patient genuinely cannot pay. The reason is mandatory and audited.
 */
router.post('/invoices/:id/exception', requireRole('cashier', 'counselor'), wrap((req, res) => {
  const id = int(req.params.id);
  required(req.body, ['reason']);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw notFound('Invoice not found');
  if (inv.balance <= 0) throw conflict('This invoice has no outstanding balance.');

  const amount = money(req.body.amount, inv.balance);
  if (amount > inv.balance + 0.009) throw badRequest('Exception amount exceeds the outstanding balance.');

  const info = db.prepare(
    `INSERT INTO payment_exceptions (invoice_id, patient_id, amount, reason, approved_by, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, inv.patient_id, amount, str(req.body.reason), int(req.body.approvedBy) || req.user.id, req.user.id);

  // Recorded as an assistance write-off so the invoice closes cleanly.
  billing.applyAssistance(id, billing.round2(inv.assistance_covered + amount));
  const updated = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (updated.balance <= 0.009) {
    db.prepare("UPDATE invoices SET status = 'written_off' WHERE id = ? AND paid = 0").run(id);
  }

  audit.log(req, 'payment_exception', 'invoice', id, { amount, reason: req.body.reason });
  res.status(201).json({
    exception: db.prepare('SELECT * FROM payment_exceptions WHERE id = ?').get(info.lastInsertRowid),
    invoice: billing.fullInvoice(id),
  });
}));

// -------------------------------------------- 4. Covered by assistance program
/** "No Cost, Covered by Assistance Program" — the top branch of check-out. */
router.post('/invoices/:id/assistance-cover', requireRole('cashier', 'counselor'), wrap((req, res) => {
  const id = int(req.params.id);
  const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
  if (!inv) throw notFound('Invoice not found');
  const programId = int(req.body.assistanceProgramId) ||
    db.prepare('SELECT assistance_program_id FROM patients WHERE id = ?').get(inv.patient_id)?.assistance_program_id;
  if (!programId) throw badRequest('No assistance program is linked to this patient. Complete a financial screening first.');

  const program = db.prepare('SELECT * FROM assistance_programs WHERE id = ?').get(programId);
  if (!program) throw notFound('Assistance program not found');

  const base = Math.max(inv.gross - inv.discount - inv.sliding_discount, 0);
  const covered = billing.round2(base * (program.coverage_pct / 100));
  billing.applyAssistance(id, covered);

  audit.log(req, 'assistance_cover', 'invoice', id, { program: program.code, covered });
  res.json({ program, covered, invoice: billing.fullInvoice(id) });
}));

router.get('/receipts/:receiptNo', viewRoles, wrap((req, res) => {
  /*
   * `received_by_name` is the cashier who took the money — they are the clinic's
   * own counter and belong on the receipt. The treating doctor comes through as
   * their code, the same as on the bill it settles.
   */
  const receipt = db.prepare(
    `SELECT pay.*, i.invoice_no, i.net, i.balance, i.kind,
            p.uhid, p.first_name, p.last_name, p.phone,
            u.name AS received_by_name, dp.doctor_code, v.visit_no, adm.ip_no
       FROM payments pay
       JOIN invoices i ON i.id = pay.invoice_id
       JOIN patients p ON p.id = pay.patient_id
       LEFT JOIN users u ON u.id = pay.received_by
       LEFT JOIN visits v ON v.id = i.visit_id
       LEFT JOIN admissions adm ON adm.id = i.admission_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = COALESCE(v.doctor_id, adm.doctor_id)
      WHERE pay.receipt_no = ?`
  ).get(str(req.params.receiptNo));
  if (!receipt) throw notFound('Receipt not found');

  /*
   * What the money was for.
   *
   * A receipt that says only "received 685" answers the wrong question. The
   * patient standing at the counter wants to know what the 685 was made up of,
   * and so does whoever they show it to afterwards — a family member paying
   * them back, an employer, an insurer. So the lines of the bill come with it,
   * and the totals underneath say plainly how much of the bill this particular
   * payment settled: a part payment is common here, and a receipt that hid
   * that would read as though the bill was closed.
   */
  receipt.items = db.prepare(
    'SELECT description, qty, unit_price, discount, tax_pct, amount FROM invoice_items WHERE invoice_id = ? ORDER BY id'
  ).all(receipt.invoice_id);

  const inv = db.prepare(
    `SELECT gross, discount, bill_discount, sliding_discount, assistance_covered,
            insurance_covered, tax, net, paid
       FROM invoices WHERE id = ?`
  ).get(receipt.invoice_id);
  receipt.invoice = inv;

  // What had already been collected before this receipt was written.
  receipt.paid_before = billing.round2(db.prepare(
    'SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE invoice_id = ? AND id < ?'
  ).get(receipt.invoice_id, receipt.id).s);
  receipt.paid_total = billing.round2(receipt.paid_before + receipt.amount);

  res.json(receipt);
}));

/** Day-book: what the cash counter took in, by mode. */
router.get('/daybook', viewRoles, wrap((req, res) => {
  const date = str(req.query.date) || new Date().toISOString().slice(0, 10);
  res.json({
    date,
    byMode: db.prepare(
      `SELECT mode, COUNT(*) AS count, COALESCE(SUM(amount),0) AS total
         FROM payments WHERE date(paid_at) = ? GROUP BY mode ORDER BY total DESC`
    ).all(date),
    total: db.prepare('SELECT COALESCE(SUM(amount),0) AS t FROM payments WHERE date(paid_at) = ?').get(date).t,
    byUser: db.prepare(
      `SELECT u.name, COUNT(*) AS count, COALESCE(SUM(pay.amount),0) AS total
         FROM payments pay LEFT JOIN users u ON u.id = pay.received_by
        WHERE date(pay.paid_at) = ? GROUP BY pay.received_by ORDER BY total DESC`
    ).all(date),
    payments: db.prepare(
      `SELECT pay.*, i.invoice_no, p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name
         FROM payments pay JOIN invoices i ON i.id = pay.invoice_id JOIN patients p ON p.id = pay.patient_id
        WHERE date(pay.paid_at) = ? ORDER BY pay.id DESC`
    ).all(date),
  });
}));

// ------------------------------------------------ raise a bill: hold / reopen
const raiseHoldRoles = requireRole('cashier', 'counselor', 'nurse');

router.get('/raise-holds', raiseHoldRoles, wrap((req, res) => {
  res.json(heldDrafts.list('billing_raise', req.branchId ?? null));
}));

router.post('/raise-holds', raiseHoldRoles, wrap((req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) throw badRequest('Add at least one item before holding the bill.');
  const reference = str(req.body.reference ?? req.body.note);
  if (!reference) throw badRequest('Enter a reference before holding the bill.');

  const cleanItems = items.map((it) => ({
    kind: str(it.kind, 'service'),
    id: int(it.id),
    name: str(it.name) || `Item #${it.id}`,
    price: Number(it.price) || 0,
    taxPct: Number(it.taxPct) || 0,
    qty: Math.max(Number(it.qty) || 1, 1),
  }));
  const patientId = req.body.patientId ? int(req.body.patientId) : null;
  const created = heldDrafts.create({
    kind: 'billing_raise',
    reference,
    patientId,
    payload: {
      items: cleanItems,
      discountMode: str(req.body.discountMode) === 'pct' ? 'pct' : 'amount',
      discountValue: Math.max(num(req.body.discountValue, 0), 0),
      discountReason: str(req.body.discountReason) || '',
      mode: str(req.body.mode, 'cash'),
      paymentReference: str(req.body.paymentReference) || '',
      patient: req.body.patient || null,
    },
    itemCount: cleanItems.length,
    totalEstimate: Math.max(money(req.body.totalEstimate, 0), 0),
    branchId: req.branchId ?? null,
    userId: req.user.id,
  });
  audit.log(req, 'hold', 'invoice', created.id, { holdNo: created.hold_no, items: cleanItems.length });
  res.status(201).json(created);
}));

router.post('/raise-holds/:id/reopen', raiseHoldRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const out = heldDrafts.reopen('billing_raise', id, req.branchId ?? null);
  audit.log(req, 'reopen', 'invoice', id, { holdNo: out.hold_no });
  res.json(out);
}));

router.delete('/raise-holds/:id', raiseHoldRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const out = heldDrafts.discard('billing_raise', id, req.branchId ?? null);
  audit.log(req, 'discard_hold', 'invoice', id, { holdNo: out.holdNo });
  res.json(out);
}));

module.exports = router;
