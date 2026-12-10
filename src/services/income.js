'use strict';
/**
 * What the money that came in was for.
 *
 * "Money in: ₹9,089" is a true figure and almost no use on its own. The
 * question behind it is always the next one — how much of that was
 * consultations, how much the laboratory, how much the pharmacy counter —
 * because that is what tells the owner which part of the clinic is paying
 * for itself and which is not.
 *
 * The hard part is that a payment is made against a bill, not against a
 * service. One receipt for ₹1,200 can cover a consultation, a blood test
 * and an X-ray, and the patient paid it in one go. So each payment is
 * split across the bill's lines in proportion to what those lines came to.
 * That is the ordinary way of doing it and it has one property worth
 * stating: a part-paid bill contributes part of each of its headings
 * rather than all of one, which is the only version that cannot be gamed
 * by the order the lines were entered in.
 *
 * Two kinds of money never go near an invoice and are added whole: the
 * pharmacy's own counter sales, and whatever the cash book was told about
 * directly — a camp collection, rent received, an insurance settlement.
 */
const { db } = require('../db');

/*
 * The headings the clinic thinks in, which are not quite the bill groups
 * the counter files things under. A patient asks for "a scan"; the tariff
 * calls it "Ultrasound & Doppler"; the owner wants to see one line.
 */
const FROM_BILL_GROUP = {
  Consultation: 'Consultation',
  'Blood tests': 'Laboratory',
  'Urine & stool': 'Laboratory',
  'Histopathology & cytology': 'Laboratory',
  'X-ray': 'X-ray',
  'Ultrasound & Doppler': 'Ultrasound',
  'ECG & heart': 'ECG & Echo',
  'Health packages': 'Health packages',
  'Procedures & treatment': 'Procedures & treatment',
  'Nursing & ward': 'Nursing & ward',
  'Front office & records': 'Front office & records',
  'Ambulance & other': 'Ambulance & other',
  Homecare: 'Homecare',
};

/** The order the headings read in, clinical work first. */
const ORDER = ['Consultation', 'Homecare', 'Pharmacy', 'Laboratory', 'X-ray', 'Ultrasound', 'ECG & Echo',
  'Health packages', 'Procedures & treatment', 'Nursing & ward', 'Room & bed',
  'Front office & records', 'Ambulance & other', 'Other clinical income'];

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Which heading a single line of a bill belongs under.
 *
 * A diagnostic reaches a bill by two roads and the line says which: 'lab'
 * is a test a doctor ordered and points at that order's line, 'test' is
 * one sold off the charge board and points at the catalogue. Both end up
 * at the same place — the bill group of the test itself — which is what
 * separates an X-ray from a blood test without anybody having to say so.
 */
function headingFor(item) {
  const type = String(item.ref_type || '').toLowerCase();
  if (type === 'consultation') return 'Consultation';
  if (type === 'pharmacy') return 'Pharmacy';
  if (type === 'room' || type === 'ip_charge') return 'Room & bed';

  if (type === 'lab' && item.ref_id) {
    const row = db.prepare(
      `SELECT t.bill_group FROM lab_order_items i
         JOIN lab_tests t ON t.id = i.test_id WHERE i.id = ?`).get(item.ref_id);
    if (row) return FROM_BILL_GROUP[row.bill_group] || 'Laboratory';
    return 'Laboratory';
  }
  if (type === 'test' && item.ref_id) {
    const row = db.prepare('SELECT bill_group FROM lab_tests WHERE id = ?').get(item.ref_id);
    if (row) return FROM_BILL_GROUP[row.bill_group] || 'Laboratory';
    return 'Laboratory';
  }
  if (type === 'service' && item.ref_id) {
    const row = db.prepare('SELECT bill_group FROM services WHERE id = ?').get(item.ref_id);
    if (row) return FROM_BILL_GROUP[row.bill_group] || 'Procedures & treatment';
    return 'Procedures & treatment';
  }
  /*
   * A line with nothing behind it — typed in by the counter as a one-off.
   * Read from what it was called rather than thrown into "other", because
   * a cashier who writes "Dressing" has told us what it was.
   */
  const text = String(item.description || '').toLowerCase();
  if (/home\s*care|home\s*visit|home\s*sample/.test(text)) return 'Homecare';
  if (/consult/.test(text)) return 'Consultation';
  if (/x-?ray|xray/.test(text)) return 'X-ray';
  if (/ultrasound|usg|scan|doppler/.test(text)) return 'Ultrasound';
  if (/ecg|echo/.test(text)) return 'ECG & Echo';
  if (/lab|blood|urine|test/.test(text)) return 'Laboratory';
  if (/medicine|pharmac|tablet|syrup/.test(text)) return 'Pharmacy';
  return 'Other clinical income';
}

/**
 * Money in for a window, broken down by what it was for.
 *
 * `branchClause` is appended to each query by the caller, which is how a
 * branch's own figures stay a branch's own.
 */
function breakdown(from, to, { branchSql = '' } = {}) {
  const buckets = new Map();
  const add = (heading, amount, kind) => {
    if (!amount) return;
    if (!buckets.has(heading)) {
      buckets.set(heading, { heading, amount: 0, kind, receipts: 0 });
    }
    const b = buckets.get(heading);
    b.amount = r2(b.amount + amount);
  };

  /*
   * Every receipt in the window, split across the bill it settled.
   *
   * The split is by what each line came to before any discount, because a
   * discount is given on the bill rather than on one of its lines — the
   * patient who was let off two hundred rupees was let off a share of
   * everything they had that day.
   */
  const payments = db.prepare(
    `SELECT p.id, p.amount, p.invoice_id FROM payments p
      WHERE date(p.paid_at) BETWEEN date(?) AND date(?)${branchSql}`).all(from, to);

  const itemsOf = db.prepare(
    'SELECT ref_type, ref_id, description, amount FROM invoice_items WHERE invoice_id = ?');

  let unallocated = 0;
  for (const pay of payments) {
    const amount = Number(pay.amount) || 0;
    if (!amount) continue;
    const items = pay.invoice_id ? itemsOf.all(pay.invoice_id) : [];
    const gross = items.reduce((t, i) => t + (Number(i.amount) || 0), 0);

    /*
     * A payment against a bill with no lines on it — an advance, or a
     * deposit taken before anything was done. It is money in and it is
     * not income from anything yet, so it is shown as what it is rather
     * than spread across headings that did not earn it.
     */
    if (!items.length || gross <= 0) {
      unallocated = r2(unallocated + amount);
      continue;
    }

    const shares = new Map();
    for (const item of items) {
      const value = Number(item.amount) || 0;
      if (value <= 0) continue;
      const heading = headingFor(item);
      shares.set(heading, (shares.get(heading) || 0) + value);
    }

    // Pro rata, with the last heading absorbing the rounding remainder so
    // the parts always add back to the receipt.
    const keys = [...shares.keys()];
    let placed = 0;
    keys.forEach((heading, idx) => {
      const share = idx === keys.length - 1
        ? r2(amount - placed)
        : r2((shares.get(heading) / gross) * amount);
      placed = r2(placed + share);
      add(heading, share, 'billed');
    });
  }

  /* The pharmacy counter, which never touches an invoice. */
  const counter = db.prepare(
    `SELECT COALESCE(SUM(paid_amount), 0) AS s FROM pharmacy_sales
      WHERE sale_type = 'counter' AND status != 'cancelled'
        AND date(created_at) BETWEEN date(?) AND date(?)${branchSql}`).get(from, to).s;
  add('Pharmacy', r2(counter), 'counter');

  /* And what the cash book was told directly, under its own headings. */
  const other = db.prepare(
    `SELECT category, COALESCE(SUM(amount), 0) AS s FROM cash_book
      WHERE direction = 'in' AND voided_at IS NULL
        AND date(entry_date) BETWEEN date(?) AND date(?)${branchSql}
      GROUP BY category`).all(from, to);
  for (const row of other) add(row.category || 'Other income', r2(row.s), 'cash_book');

  if (unallocated) add('Advances and deposits received', unallocated, 'billed');

  const rows = [...buckets.values()].sort((a, b) => {
    const ia = ORDER.indexOf(a.heading);
    const ib = ORDER.indexOf(b.heading);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      || b.amount - a.amount || a.heading.localeCompare(b.heading);
  });
  const total = r2(rows.reduce((t, r) => t + r.amount, 0));
  for (const row of rows) row.share = total > 0 ? Math.round((row.amount / total) * 1000) / 10 : 0;

  return { from, to, rows, total };
}

module.exports = { breakdown, headingFor, ORDER, FROM_BILL_GROUP };
