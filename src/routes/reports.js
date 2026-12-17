'use strict';
const express = require('express');
const { db } = require('../db');
const { wrap, badRequest, forbidden } = require('../lib/http');
const { requireAuth, requireRole, MONEY_ROLES, seesMoney, seesPrices, hasFullAccess } = require('../lib/auth');
const scheduling = require('../services/scheduling');
const { str, int } = require('../lib/validate');
const branches = require('../services/branches');

const router = express.Router();
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function parseDashboardWindow(query) {
  const isAll = query.all === '1' || (query.from === '' && query.to === '' && !query.date);
  const dateParam = str(query.date);
  if (isAll) return { from: null, to: null, isAll: true, refDate: today() };
  const from = str(query.from) || dateParam || (query.to ? null : today());
  const to = str(query.to) || dateParam || (query.from ? null : today());
  const refDate = (from && from === to) ? from : today();
  return { from, to, isAll: false, refDate };
}

function dateRangeSql(col, win) {
  const parts = [];
  const args = [];
  if (win.from) { parts.push(`date(${col}) >= ?`); args.push(win.from); }
  if (win.to) { parts.push(`date(${col}) <= ?`); args.push(win.to); }
  return { sql: parts.length ? parts.join(' AND ') : '1=1', args };
}

/** Role-aware landing dashboard. */
router.get('/dashboard', requireAuth, wrap((req, res) => {
  const win = parseDashboardWindow(req.query);
  const date = win.refDate;

  /*
   * The board belongs to the branch the person is standing in.
   *
   * Everybody signs in to one place, and "how is today going" is a question
   * about that place — a receptionist at Melapalayam reading a visit count
   * that quietly included the other branch would be looking at a number
   * that matches nothing in front of her. The owner's group view is the
   * owner's board, where the two are shown side by side on purpose.
   *
   * Figures that are not a branch's — beds, the drug shelf, insurance
   * claims, the asset register — are left whole, because they are not kept
   * per branch yet and a half-filtered total would be worse than an honest
   * group one.
   */
  const B = (alias) => branches.clause(req.branchId, alias);

  const opdR = dateRangeSql('arrived_at', win);
  const opd = db.prepare(
    `SELECT COUNT(*) AS visits,
            SUM(CASE WHEN status = 'checked_out' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN status NOT IN ('checked_out','cancelled') THEN 1 ELSE 0 END) AS in_progress,
            SUM(is_new_patient) AS new_patients
       FROM visits WHERE ${opdR.sql}${B()}`
  ).get(...opdR.args);

  const apptR = dateRangeSql('scheduled_at', win);
  const appointments = db.prepare(
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN source = 'whatsapp' THEN 1 ELSE 0 END) AS via_whatsapp,
            SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_shows,
            SUM(CASE WHEN status IN ('booked','confirmed') THEN 1 ELSE 0 END) AS upcoming
       FROM appointments WHERE ${apptR.sql}${B()}`
  ).get(...apptR.args);

  const payR = dateRangeSql('paid_at', win);
  const revenue = db.prepare(
    `SELECT COALESCE(SUM(amount),0) AS collected, COUNT(*) AS receipts
       FROM payments WHERE ${payR.sql}${B()}`
  ).get(...payR.args);

  const billR = dateRangeSql('created_at', win);
  const billed = db.prepare(
    `SELECT COALESCE(SUM(net),0) AS billed, COALESCE(SUM(sliding_discount),0) AS sliding,
            COALESCE(SUM(assistance_covered),0) AS assistance
       FROM invoices WHERE ${billR.sql} AND status != 'cancelled'${B()}`
  ).get(...billR.args);

  const beds = db.prepare(
    `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'occupied' THEN 1 ELSE 0 END) AS occupied
       FROM beds WHERE active = 1`
  ).get();

  /**
   * Doctor by doctor, for the day the dashboard is showing: who is booked with
   * whom, how far through their list they are, and how much of their clinic is
   * still open. Doctors with nothing booked and no hours fixed are left out —
   * they are not at the clinic that day and would only be noise.
   */
  const docApptR = dateRangeSql('a.scheduled_at', win);
  const byDoctor = db.prepare(
    `SELECT u.id, u.name, dep.name AS department_name, dp.specialization, dp.room_no,
            COUNT(a.id) AS total,
            SUM(CASE WHEN a.status NOT IN ('cancelled','no_show') THEN 1 ELSE 0 END) AS booked,
            SUM(CASE WHEN a.status = 'checked_in' THEN 1 ELSE 0 END) AS arrived,
            SUM(CASE WHEN a.status = 'completed' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN a.status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
            SUM(CASE WHEN a.status = 'no_show' THEN 1 ELSE 0 END) AS no_shows,
            SUM(CASE WHEN a.source = 'whatsapp' THEN 1 ELSE 0 END) AS via_whatsapp,
            SUM(CASE WHEN a.visit_kind = 'new' AND a.status NOT IN ('cancelled','no_show')
                     THEN 1 ELSE 0 END) AS new_patients
       FROM users u
       LEFT JOIN departments dep ON dep.id = u.department_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
       LEFT JOIN appointments a ON a.doctor_id = u.id AND ${docApptR.sql}${B('a')}
      WHERE u.role = 'doctor' AND u.active = 1
      GROUP BY u.id
      ORDER BY booked DESC, u.name`
  ).all(...docApptR.args);

  for (const d of byDoctor) {
    d.hours = scheduling.windowLabel(d.id, date);
    d.on_leave = scheduling.isOnLeave(d.id, date) ? 1 : 0;
    // Only meaningful for today and later; a past date has no "free" slots.
    d.free = date >= today() ? scheduling.availableSlots(d.id, date).length : 0;
    d.seeing = d.booked - d.completed;
  }

  // A doctor is shown their own clinic and nobody else's — a colleague's
  // patient numbers are not theirs to read.
  const visibleDoctors = req.user.role === 'doctor'
    ? byDoctor.filter((d) => d.id === req.user.id)
    : byDoctor.filter((d) => d.total > 0 || d.hours);

  const money = seesMoney(req.user);
  const admR = dateRangeSql('admitted_at', win);
  const disR = dateRangeSql('discharged_at', win);
  const labR = dateRangeSql('ordered_at', win);
  const phR = dateRangeSql('created_at', win);
  const patEnqR = dateRangeSql('enquiry_at', win);
  const patRegR = dateRangeSql('registered_at', win);
  const enqR = dateRangeSql('created_at', win);

  res.json({
    date,
    from: win.from,
    to: win.to,
    isAll: win.isAll,
    opd,
    appointments,
    byDoctor: visibleDoctors,
    // Absent, not zeroed, for anyone who is not on the money side: a zero is a
    // figure, and the screen should show nothing rather than something wrong.
    revenue: money ? {
      collected: revenue.collected, receipts: revenue.receipts,
      billed: billed.billed, slidingDiscount: billed.sliding, assistanceCovered: billed.assistance,
      outstanding: db.prepare(`SELECT COALESCE(SUM(balance),0) AS s FROM invoices
        WHERE status IN ('unpaid','partial')${B()}`).get().s,
    } : null,
    ipd: {
      admittedToday: db.prepare(
        `SELECT COUNT(*) AS c FROM admissions WHERE ${admR.sql}${B()}`).get(...admR.args).c,
      dischargedToday: db.prepare(
        `SELECT COUNT(*) AS c FROM admissions WHERE ${disR.sql}${B()}`).get(...disR.args).c,
      currentInPatients: db.prepare("SELECT COUNT(*) AS c FROM admissions WHERE status = 'admitted'").get().c,
      beds: { ...beds, occupancyPct: beds.total ? Math.round((beds.occupied / beds.total) * 1000) / 10 : 0 },
    },
    /*
     * Equipment the clinic should not be relying on today. Counted here so it
     * reaches the board everybody lands on rather than waiting for somebody
     * to open the asset register — which is exactly what nobody does until an
     * inspection. "Due soon" is the sixty days the asset route works to.
     */
    calibration: db.prepare(
      `SELECT SUM(CASE WHEN date(calibration_due) < date('now') THEN 1 ELSE 0 END) AS expired,
              SUM(CASE WHEN date(calibration_due) >= date('now')
                        AND date(calibration_due) <= date('now', '+60 days') THEN 1 ELSE 0 END) AS due_soon,
              SUM(CASE WHEN calibration_due IS NULL THEN 1 ELSE 0 END) AS unset
         FROM assets WHERE active = 1 AND needs_calibration = 1`
    ).get(),
    lab: db.prepare(
      `SELECT COUNT(*) AS ordered_today,
              SUM(CASE WHEN status IN ('ordered','sample_collected','in_process') THEN 1 ELSE 0 END) AS pending
         FROM lab_orders WHERE ${labR.sql}${B()}`
    ).get(...labR.args),
    pharmacy: {
      // What the counter took is money; what is running out is the shelf's.
      salesToday: money
        ? db.prepare(`SELECT COALESCE(SUM(net),0) AS s FROM pharmacy_sales
            WHERE ${phR.sql}${B()}`).get(...phR.args).s
        : null,
      lowStockCount: db.prepare(
        `SELECT COUNT(*) AS c FROM (
           SELECT d.id, d.reorder_level FROM drugs d LEFT JOIN drug_batches b ON b.drug_id = d.id
            WHERE d.active = 1 GROUP BY d.id, d.reorder_level
           HAVING COALESCE(SUM(CASE WHEN date(b.expiry_date) >= date('now') THEN b.qty_available ELSE 0 END),0) <= d.reorder_level) AS _sub`
      ).get().c,
    },
    patients: (() => {
      const byStage = db.prepare(
        "SELECT stage, COUNT(*) AS c FROM patients WHERE active = 1 GROUP BY stage"
      ).all().reduce((a, r) => ({ ...a, [r.stage]: r.c }), {});
      return {
        enquiry: byStage.enquiry || 0,
        registered: byStage.registered || 0,
        enquiryToday: db.prepare(
          `SELECT COUNT(*) AS c FROM patients
            WHERE active = 1 AND stage = 'enquiry' AND ${patEnqR.sql}${B()}`
        ).get(...patEnqR.args).c,
        registeredToday: db.prepare(
          `SELECT COUNT(*) AS c FROM patients
            WHERE active = 1 AND stage = 'registered' AND ${patRegR.sql}${B()}`
        ).get(...patRegR.args).c,
        // Who pays for themselves and who has an insurer behind them. Most of
        // an OPD is self-paying, and the cash counter is sized for that.
        uninsured: db.prepare(
          "SELECT COUNT(*) AS c FROM patients WHERE active = 1 AND stage = 'registered' AND is_uninsured = 1"
        ).get().c,
        insured: db.prepare(
          "SELECT COUNT(*) AS c FROM patients WHERE active = 1 AND stage = 'registered' AND is_uninsured = 0"
        ).get().c,
        // Enquiries that turned into registrations, all time — the conversion rate.
        convertedFromEnquiry: db.prepare(
          `SELECT COUNT(DISTINCT p.id) AS c FROM patients p
             JOIN enquiries e ON e.patient_id = p.id
            WHERE p.active = 1 AND p.stage = 'registered'`
        ).get().c,
      };
    })(),
    enquiries: db.prepare(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS open,
              SUM(CASE WHEN source = 'whatsapp' THEN 1 ELSE 0 END) AS via_whatsapp
         FROM enquiries WHERE ${enqR.sql}${B()}`
    ).get(...enqR.args),
    insurance: (() => {
      const pa = db.prepare(
        `SELECT SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft,
                SUM(CASE WHEN status = 'query_raised' THEN 1 ELSE 0 END) AS queries,
                SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS awaiting
           FROM preauths`
      ).get();
      const cl = db.prepare(
        `SELECT SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END) AS draft,
                SUM(CASE WHEN status = 'query_raised' THEN 1 ELSE 0 END) AS queries,
                COALESCE(SUM(CASE WHEN status IN ('approved','partially_settled')
                             THEN approved_amount - settled_amount ELSE 0 END), 0) AS receivable,
                SUM(CASE WHEN status IN ('submitted','under_process','query_raised','approved','partially_settled')
                         AND due_at IS NOT NULL AND date(due_at) < date('now') THEN 1 ELSE 0 END) AS overdue
           FROM claims`
      ).get();
      return {
        preauthDraft: pa.draft || 0, preauthQueries: pa.queries || 0, preauthAwaiting: pa.awaiting || 0,
        claimDraft: cl.draft || 0, claimQueries: cl.queries || 0,
        receivable: money ? cl.receivable || 0 : null, overdueClaims: cl.overdue || 0,
        // Everything a human has to act on right now.
        actionable: (pa.draft || 0) + (pa.queries || 0) + (cl.draft || 0) + (cl.queries || 0) + (cl.overdue || 0),
      };
    })(),
    financialScreening: db.prepare(
      `SELECT SUM(CASE WHEN status = 'awaiting_counselor' THEN 1 ELSE 0 END) AS waiting,
              SUM(CASE WHEN status = 'docs_pending' THEN 1 ELSE 0 END) AS docs_pending,
              SUM(CASE WHEN status = 'with_counselor' THEN 1 ELSE 0 END) AS with_counselor
         FROM financial_screenings`
    ).get(),
  });
}));

/** Footfall and revenue over a date range, for the trend chart. */
router.get('/trend', requireAuth, wrap((req, res) => {
  const days = Math.min(Math.max(int(req.query.days, 30) || 30, 7), 180);
  // The same branch as the board it sits under, or the two would disagree
  // about today on one screen.
  const B = (alias) => branches.clause(req.branchId, alias);
  const rows = db.prepare(
    `WITH RECURSIVE d(day) AS (
       SELECT date('now', '-' || ? || ' days')
       UNION ALL SELECT date(day, '+1 day') FROM d WHERE day < date('now')
     )
     SELECT d.day,
            (SELECT COUNT(*) FROM visits v WHERE date(v.arrived_at) = d.day${B('v')}) AS visits,
            (SELECT COUNT(*) FROM appointments a
              WHERE date(a.scheduled_at) = d.day${B('a')}) AS appointments,
            (SELECT COALESCE(SUM(p.amount),0) FROM payments p
              WHERE date(p.paid_at) = d.day${B('p')}) AS collected,
            (SELECT COUNT(*) FROM admissions ad
              WHERE date(ad.admitted_at) = d.day${B('ad')}) AS admissions,
            (SELECT COUNT(*) FROM lab_orders lo
              WHERE date(lo.ordered_at) = d.day AND lo.status != 'cancelled'${B('lo')}) AS lab_orders
       FROM d ORDER BY d.day`
  ).all(days - 1);

  // The footfall is everybody's; the takings are not, so the column leaves
  // rather than being blanked on the way to the screen.
  if (!seesMoney(req.user)) for (const r of rows) delete r.collected;
  res.json(rows);
}));

router.get('/doctor-productivity', requireRole('admin', 'reception', 'cashier'), wrap((req, res) => {
  const from = str(req.query.from) || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const to = str(req.query.to) || today();
  res.json(db.prepare(
    `SELECT u.id, u.name, d.name AS department,
            COUNT(DISTINCT v.id) AS visits,
            COUNT(DISTINCT c.id) AS consultations,
            COUNT(DISTINCT a.id) AS admissions,
            COUNT(DISTINCT lo.id) AS lab_orders,
            COALESCE(AVG(CASE WHEN v.consult_end_at IS NOT NULL AND v.consult_start_at IS NOT NULL
                   THEN (julianday(v.consult_end_at) - julianday(v.consult_start_at)) * 24 * 60 END), 0) AS avg_consult_minutes
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN visits v ON v.doctor_id = u.id AND date(v.arrived_at) BETWEEN ? AND ?
       LEFT JOIN consultations c ON c.doctor_id = u.id AND date(c.created_at) BETWEEN ? AND ?
       LEFT JOIN admissions a ON a.doctor_id = u.id AND date(a.admitted_at) BETWEEN ? AND ?
       LEFT JOIN lab_orders lo ON lo.doctor_id = u.id AND date(lo.ordered_at) BETWEEN ? AND ?
      WHERE u.role = 'doctor' AND u.active = 1
      GROUP BY u.id ORDER BY visits DESC`
  ).all(from, to, from, to, from, to, from, to));
}));

/**
 * Doctor by doctor, month by month: what each consultant brought in and what it
 * billed. Revenue follows the visit or the admission the invoice was raised
 * against, which is the only honest way to attribute it — a pharmacy line on an
 * OPD bill belongs to the doctor whose consultation put it there.
 *
 * `billed` is what was invoiced in the month; `collected` is what has actually
 * been received against those invoices. They differ, and the gap is the point.
 */
router.get('/doctor-monthly', requireRole('admin', 'counselor'), wrap((req, res) => {
  const months = Math.min(Math.max(int(req.query.months, 6) || 6, 1), 24);
  const end = str(req.query.to) || today();
  const endDate = new Date(`${end}T00:00:00`);
  const startDate = new Date(endDate.getFullYear(), endDate.getMonth() - (months - 1), 1);
  const from = str(req.query.from) || startDate.toISOString().slice(0, 10);

  const monthKeys = [];
  for (let d = new Date(`${from.slice(0, 7)}-01T00:00:00`); d <= endDate; d.setMonth(d.getMonth() + 1)) {
    monthKeys.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: d.toLocaleString('en-GB', { month: 'short', year: 'numeric' }),
    });
  }

  const blank = () => ({
    appointments: 0, booked: 0, completed: 0, cancelled: 0, no_shows: 0,
    new_patients: 0, via_whatsapp: 0, visits: 0, consultations: 0,
    invoices: 0, billed: 0, collected: 0, outstanding: 0,
  });

  const doctors = db.prepare(
    `SELECT u.id, u.name, d.name AS department, dp.specialization
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.role = 'doctor' ORDER BY u.name`
  ).all();

  const byId = new Map(doctors.map((d) => [d.id, {
    ...d,
    months: Object.fromEntries(monthKeys.map((m) => [m.key, blank()])),
    total: blank(),
  }]));

  /** Fold one aggregate row into a doctor's month and running total. */
  const fold = (doctorId, ym, values) => {
    const doc = byId.get(doctorId);
    if (!doc || !doc.months[ym]) return;
    for (const [k, v] of Object.entries(values)) {
      doc.months[ym][k] += v || 0;
      doc.total[k] += v || 0;
    }
  };

  for (const r of db.prepare(
    `SELECT doctor_id, strftime('%Y-%m', scheduled_at) AS ym,
            COUNT(*) AS appointments,
            SUM(CASE WHEN status NOT IN ('cancelled','no_show') THEN 1 ELSE 0 END) AS booked,
            SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
            SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
            SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_shows,
            SUM(CASE WHEN source = 'whatsapp' THEN 1 ELSE 0 END) AS via_whatsapp,
            SUM(CASE WHEN visit_kind = 'new' AND status NOT IN ('cancelled','no_show')
                     THEN 1 ELSE 0 END) AS new_patients
       FROM appointments WHERE date(scheduled_at) BETWEEN ? AND ?
      GROUP BY doctor_id, ym`
  ).all(from, end)) {
    fold(r.doctor_id, r.ym, {
      appointments: r.appointments, booked: r.booked, completed: r.completed,
      cancelled: r.cancelled, no_shows: r.no_shows, via_whatsapp: r.via_whatsapp,
      new_patients: r.new_patients,
    });
  }

  for (const r of db.prepare(
    `SELECT doctor_id, strftime('%Y-%m', arrived_at) AS ym, COUNT(*) AS visits
       FROM visits WHERE date(arrived_at) BETWEEN ? AND ? GROUP BY doctor_id, ym`
  ).all(from, end)) fold(r.doctor_id, r.ym, { visits: r.visits });

  for (const r of db.prepare(
    `SELECT doctor_id, strftime('%Y-%m', created_at) AS ym, COUNT(*) AS consultations
       FROM consultations WHERE date(created_at) BETWEEN ? AND ? GROUP BY doctor_id, ym`
  ).all(from, end)) fold(r.doctor_id, r.ym, { consultations: r.consultations });

  for (const r of db.prepare(
    `SELECT COALESCE(v.doctor_id, adm.doctor_id) AS doctor_id,
            strftime('%Y-%m', i.created_at) AS ym,
            COUNT(*) AS invoices,
            COALESCE(SUM(i.net), 0) AS billed,
            COALESCE(SUM(i.paid), 0) AS collected,
            COALESCE(SUM(i.balance), 0) AS outstanding
       FROM invoices i
       LEFT JOIN visits v ON v.id = i.visit_id
       LEFT JOIN admissions adm ON adm.id = i.admission_id
      WHERE i.status != 'cancelled' AND date(i.created_at) BETWEEN ? AND ?
        AND COALESCE(v.doctor_id, adm.doctor_id) IS NOT NULL
      GROUP BY COALESCE(v.doctor_id, adm.doctor_id), ym`
  ).all(from, end)) {
    fold(r.doctor_id, r.ym, {
      invoices: r.invoices, billed: r.billed, collected: r.collected, outstanding: r.outstanding,
    });
  }

  const round2 = (n) => Math.round((n || 0) * 100) / 100;
  const rows = [...byId.values()]
    .filter((d) => d.total.appointments || d.total.visits || d.total.billed)
    .map((d) => {
      for (const m of Object.values(d.months)) {
        m.billed = round2(m.billed); m.collected = round2(m.collected); m.outstanding = round2(m.outstanding);
      }
      d.total.billed = round2(d.total.billed);
      d.total.collected = round2(d.total.collected);
      d.total.outstanding = round2(d.total.outstanding);
      // What an average patient of theirs is worth — the number that makes two
      // doctors with the same headcount comparable.
      d.total.perPatient = d.total.booked ? round2(d.total.billed / d.total.booked) : 0;
      return d;
    })
    .sort((a, b) => b.total.billed - a.total.billed || b.total.booked - a.total.booked);

  // Column totals, so the table foots.
  const byMonth = Object.fromEntries(monthKeys.map((m) => [m.key, blank()]));
  const overall = blank();
  for (const d of rows) {
    for (const m of monthKeys) {
      for (const [k, v] of Object.entries(d.months[m.key])) byMonth[m.key][k] += v;
    }
    for (const [k, v] of Object.entries(d.total)) if (k !== 'perPatient') overall[k] += v;
  }
  for (const m of Object.values(byMonth)) {
    m.billed = round2(m.billed); m.collected = round2(m.collected); m.outstanding = round2(m.outstanding);
  }
  overall.billed = round2(overall.billed);
  overall.collected = round2(overall.collected);
  overall.outstanding = round2(overall.outstanding);
  overall.perPatient = overall.booked ? round2(overall.billed / overall.booked) : 0;

  res.json({ from, to: end, months: monthKeys, rows, totals: { byMonth, overall } });
}));

/** Average minutes spent in each workflow stage — where the queue actually jams. */
router.get('/turnaround', requireAuth, wrap((req, res) => {
  const from = str(req.query.from) || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const to = str(req.query.to) || today();
  const row = db.prepare(
    `SELECT COUNT(*) AS sample,
            AVG((julianday(checked_in_at) - julianday(arrived_at)) * 1440)      AS arrival_to_checkin,
            AVG((julianday(vitals_at) - julianday(checked_in_at)) * 1440)       AS checkin_to_vitals,
            AVG((julianday(consult_start_at) - julianday(vitals_at)) * 1440)    AS vitals_to_provider,
            AVG((julianday(consult_end_at) - julianday(consult_start_at)) * 1440) AS consultation,
            AVG((julianday(checked_out_at) - julianday(consult_end_at)) * 1440) AS provider_to_exit,
            AVG((julianday(checked_out_at) - julianday(arrived_at)) * 1440)     AS total_door_to_door
       FROM visits
      WHERE status = 'checked_out' AND date(arrived_at) BETWEEN ? AND ?`
  ).get(from, to);
  const round = (v) => (v === null || v === undefined ? null : Math.round(v * 10) / 10);
  res.json({
    from, to, sample: row.sample,
    minutes: {
      arrivalToCheckIn: round(row.arrival_to_checkin),
      checkInToVitals: round(row.checkin_to_vitals),
      vitalsToProvider: round(row.vitals_to_provider),
      consultation: round(row.consultation),
      providerToExit: round(row.provider_to_exit),
      totalDoorToDoor: round(row.total_door_to_door),
    },
  });
}));

/*
 * What the clinic earned, as against what any one desk collected.
 *
 * The clinic's financial reporting is the administrator's and the financial
 * counsellor's. The cashier still has every figure their own job turns on —
 * the bills they raise, the payments they take, the day's receipts to balance
 * the drawer, all on the billing screen — but the month's revenue, its
 * concessions and what is owed across the clinic is a different question, and
 * it belongs to the two people answerable for the answer.
 */
router.get('/revenue', requireRole('admin', 'counselor'), wrap((req, res) => {
  const from = str(req.query.from) || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const to = str(req.query.to) || today();
  res.json({
    from, to,
    byCategory: db.prepare(
      `SELECT ii.ref_type AS category, COUNT(*) AS lines, COALESCE(SUM(ii.amount),0) AS amount
         FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
        WHERE date(i.created_at) BETWEEN ? AND ? AND i.status != 'cancelled'
        GROUP BY ii.ref_type ORDER BY amount DESC`
    ).all(from, to),
    byMode: db.prepare(
      `SELECT mode, COUNT(*) AS count, COALESCE(SUM(amount),0) AS total
         FROM payments WHERE date(paid_at) BETWEEN ? AND ? GROUP BY mode ORDER BY total DESC`
    ).all(from, to),
    concessions: db.prepare(
      `SELECT COALESCE(SUM(sliding_discount),0) AS sliding_scale,
              COALESCE(SUM(assistance_covered),0) AS assistance,
              COALESCE(SUM(discount),0) AS line_discounts
         FROM invoices WHERE date(created_at) BETWEEN ? AND ? AND status != 'cancelled'`
    ).get(from, to),
    outstanding: db.prepare(
      `SELECT COUNT(*) AS invoices, COALESCE(SUM(balance),0) AS amount
         FROM invoices WHERE status IN ('unpaid','partial')`
    ).get(),
  });
}));

/**
 * The rows behind a dashboard number.
 *
 * Every metric here repeats, word for word, the predicate of the tile it sits
 * under. That duplication is deliberate: if the list were assembled from its
 * own idea of what counts, the two would drift the first time either changed,
 * and a figure whose detail does not add up to it is worse than no figure at
 * all. When a tile's SQL changes, its entry here changes with it.
 *
 * Each entry says who may read it. A tile the user cannot drill into is left
 * unclickable on the dashboard, but that is a courtesy, not the control —
 * the guard here is what actually decides.
 */
const DESK_ROLES = ['reception', 'counselor', 'nurse', 'doctor', 'cashier'];
const WARD_ROLES = ['ward', 'nurse', 'reception', 'doctor'];

const PATIENT_NAME = "TRIM(p.first_name || ' ' || COALESCE(p.last_name, ''))";

const DETAILS = Object.assign(Object.create(null), {
  enquiry_patients: {
    title: 'Enquiry patients',
    caption: 'Asked about us, not registered yet',
    roles: DESK_ROLES,
    route: 'patients', routeParams: { stage: 'enquiry' }, routeLabel: 'Open the patient list',
    rows: () => db.prepare(
      `SELECT p.id, p.uhid, ${PATIENT_NAME} AS name, p.phone, p.enquiry_at AS at,
              (SELECT e.source FROM enquiries e WHERE e.patient_id = p.id ORDER BY e.id LIMIT 1) AS source
         FROM patients p
        WHERE p.active = 1 AND p.stage = 'enquiry'
        ORDER BY p.enquiry_at DESC, p.id DESC`
    ).all(),
  },

  registered_patients: {
    title: 'Registered patients',
    caption: 'Everyone on the register',
    roles: DESK_ROLES,
    route: 'patients', routeParams: { stage: 'registered' }, routeLabel: 'Open the patient list',
    rows: () => db.prepare(
      `SELECT p.id, p.uhid, ${PATIENT_NAME} AS name, p.phone, p.registered_at AS at,
              (SELECT COUNT(*) FROM visits v WHERE v.patient_id = p.id) AS visits
         FROM patients p
        WHERE p.active = 1 AND p.stage = 'registered'
        ORDER BY p.registered_at DESC, p.id DESC`
    ).all(),
  },

  converted: {
    title: 'Converted from enquiry',
    caption: 'Enquired first, then registered',
    roles: DESK_ROLES,
    route: 'patients', routeParams: { stage: 'registered' }, routeLabel: 'Open the patient list',
    rows: () => db.prepare(
      `SELECT DISTINCT p.id, p.uhid, ${PATIENT_NAME} AS name, p.phone,
              p.registered_at AS at, e.source
         FROM patients p
         JOIN enquiries e ON e.patient_id = p.id
        WHERE p.active = 1 AND p.stage = 'registered'
        ORDER BY p.registered_at DESC, p.id DESC`
    ).all(),
  },

  open_enquiries: {
    title: 'Open enquiries',
    caption: 'Asked and still unanswered',
    roles: DESK_ROLES,
    route: 'enquiries', routeLabel: 'Open the enquiry desk',
    rows: (win) => {
      const r = dateRangeSql('e.created_at', win);
      return db.prepare(
        `SELECT e.id, e.ref_no, e.name, e.phone, e.source, e.subject, e.created_at AS at
           FROM enquiries e
          WHERE ${r.sql} AND e.status = 'new'
          ORDER BY e.created_at DESC`
      ).all(...r.args);
    },
  },

  opd_visits: {
    title: 'OPD visits',
    caption: 'Walk-ins and consultations',
    roles: DESK_ROLES, scopeToDoctor: true,
    route: 'queue', routeLabel: 'Open the queue board',
    rows: (win, user) => {
      const r = dateRangeSql('v.arrived_at', win);
      return db.prepare(
        `SELECT v.id, v.visit_no, v.token_no, ${PATIENT_NAME} AS name, p.uhid,
                u.name AS doctor, v.status, v.arrived_at AS at
           FROM visits v
           JOIN patients p ON p.id = v.patient_id
           LEFT JOIN users u ON u.id = v.doctor_id
          WHERE ${r.sql}
            AND (? IS NULL OR v.doctor_id = ?)
          ORDER BY v.arrived_at DESC`
      ).all(...r.args, user, user);
    },
  },

  appointments: {
    title: 'Appointments',
    caption: 'Clinic diary',
    roles: DESK_ROLES, scopeToDoctor: true,
    route: 'appointments', routeLabel: 'Open the diary',
    rows: (win, user) => {
      const r = dateRangeSql('a.scheduled_at', win);
      return db.prepare(
        `SELECT a.id, a.appt_no, a.token_no, a.scheduled_at AS at,
                COALESCE(${PATIENT_NAME}, a.guest_name) AS name,
                COALESCE(p.phone, a.guest_phone) AS phone,
                u.name AS doctor, a.status, a.source
           FROM appointments a
           LEFT JOIN patients p ON p.id = a.patient_id
           LEFT JOIN users u ON u.id = a.doctor_id
          WHERE ${r.sql}
            AND (? IS NULL OR a.doctor_id = ?)
          ORDER BY a.scheduled_at`
      ).all(...r.args, user, user);
    },
  },

  collections: {
    title: 'Collected',
    caption: 'Receipts taken in selected range',
    roles: MONEY_ROLES, money: true,
    route: 'billing', routeLabel: 'Open billing',
    rows: (win) => {
      const r = dateRangeSql('pay.paid_at', win);
      return db.prepare(
        `SELECT pay.id, pay.receipt_no, ${PATIENT_NAME} AS name, p.uhid,
                pay.invoice_id, i.invoice_no, pay.mode, pay.amount,
                u.name AS taken_by, pay.paid_at AS at
           FROM payments pay
           LEFT JOIN patients p ON p.id = pay.patient_id
           LEFT JOIN invoices i ON i.id = pay.invoice_id
           LEFT JOIN users u ON u.id = pay.received_by
          WHERE ${r.sql}
          ORDER BY pay.paid_at DESC`
      ).all(...r.args);
    },
  },

  outstanding: {
    title: 'Still to collect',
    caption: 'Open invoices across the clinic',
    roles: MONEY_ROLES, money: true,
    route: 'billing', routeParams: { status: 'unpaid' }, routeLabel: 'Open billing',
    rows: () => db.prepare(
      `SELECT i.id, i.invoice_no, ${PATIENT_NAME} AS name, p.uhid, i.kind, i.status,
              i.net, i.paid, i.balance, i.created_at AS at
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
        WHERE i.status IN ('unpaid','partial')
        ORDER BY i.balance DESC, i.created_at DESC`
    ).all(),
  },

  beds: {
    title: 'Beds',
    caption: 'Every bed, and who is in it',
    roles: WARD_ROLES,
    // The tariff is a price: the ward books beds and sees it, the doctor
    // reading the same list to find a free bed does not.
    priced: ['tariff'],
    route: 'ipd', routeLabel: 'Open wards & beds',
    rows: () => db.prepare(
      `SELECT b.id, b.bed_no, w.name AS ward, b.status, b.tariff_per_day AS tariff,
              ${PATIENT_NAME} AS name, p.uhid, adm.ip_no, adm.admitted_at AS at
         FROM beds b
         LEFT JOIN wards w ON w.id = b.ward_id
         LEFT JOIN admissions adm ON adm.bed_id = b.id AND adm.status = 'admitted'
         LEFT JOIN patients p ON p.id = adm.patient_id
        WHERE b.active = 1
        ORDER BY b.status = 'occupied' DESC, w.name, b.bed_no`
    ).all(),
  },

  self_paying: {
    title: 'Self-paying patients',
    caption: 'No insurance on file — they settle at the counter',
    roles: MONEY_ROLES,
    route: 'patients', routeParams: { stage: 'registered' }, routeLabel: 'Open the patient list',
    rows: () => db.prepare(
      `SELECT p.id, p.uhid, ${PATIENT_NAME} AS name, p.phone, p.registered_at AS at
         FROM patients p
        WHERE p.active = 1 AND p.stage = 'registered' AND p.is_uninsured = 1
        ORDER BY p.registered_at DESC, p.id DESC`
    ).all(),
  },

  insured: {
    title: 'With an insurer',
    caption: 'Cashless and reimbursement',
    roles: MONEY_ROLES,
    route: 'insurance', routeLabel: 'Open insurance & TPA',
    rows: () => db.prepare(
      `SELECT p.id, p.uhid, ${PATIENT_NAME} AS name, p.phone,
              p.insurance_provider AS insurer, p.insurance_policy_no AS policy_no,
              p.insurance_valid_till AS valid_till, p.registered_at AS at
         FROM patients p
        WHERE p.active = 1 AND p.stage = 'registered' AND p.is_uninsured = 0
        ORDER BY p.registered_at DESC, p.id DESC`
    ).all(),
  },
});

/**
 * A number on the dashboard is a question — "which five?" — and this answers
 * it without making anyone hunt through a list on another screen.
 */
router.get('/dashboard/detail', requireAuth, wrap((req, res) => {
  const metric = str(req.query.metric, '');
  // A null-prototype table, checked for an own property: "constructor" and
  // "toString" are not metrics, and a request for one is a bad request rather
  // than a five hundred.
  const spec = Object.prototype.hasOwnProperty.call(DETAILS, metric) ? DETAILS[metric] : null;
  if (!spec) throw badRequest(`Unknown dashboard metric: ${metric || '(none)'}`);

  if (!hasFullAccess(req.user) && !spec.roles.includes(req.user.role)) {
    throw forbidden(`These details are restricted to: ${spec.roles.join(', ')}`);
  }

  const win = parseDashboardWindow(req.query);
  // A doctor's dashboard shows their own clinic, so their drill-down does too.
  const scopeTo = spec.scopeToDoctor && req.user.role === 'doctor' ? req.user.id : null;
  const rows = spec.rows(win, scopeTo);
  if (spec.priced && !seesPrices(req.user)) {
    for (const r of rows) for (const k of spec.priced) r[k] = null;
  }

  // A long list is capped for the modal; the full screen is one click away.
  const LIMIT = 200;
  res.json({
    metric, title: spec.title, caption: spec.caption,
    route: spec.route, routeParams: spec.routeParams || null, routeLabel: spec.routeLabel,
    total: rows.length,
    rows: rows.slice(0, LIMIT),
    truncated: rows.length > LIMIT,
  });
}));

/* ------------------------------------------------------ the reports drill-in
 * The same bargain as the dashboard's: each metric repeats the predicate of
 * the figure it sits under, so the list always adds up to the number that was
 * clicked. The difference is the window. A report is always "over some period"
 * and the tabs do not agree on it -- the footfall trend counts the last thirty
 * days inclusive of today, revenue and turnaround count back thirty days from
 * now -- so rather than guess, the screen sends the exact window it drew, and
 * these queries answer for that window and no other.
 */
const MGMT_ROLES = ['admin', 'reception', 'cashier'];

const REPORT_DETAILS = Object.assign(Object.create(null), {
  trend_visits: {
    title: 'Visits', caption: 'Every visit in the window',
    roles: null, route: 'queue', routeLabel: 'Open the queue board',
    rows: ({ from, to }) => db.prepare(
      `SELECT v.id, v.visit_no, v.token_no, ${PATIENT_NAME} AS name, p.uhid,
              u.name AS doctor, v.status, v.arrived_at AS at
         FROM visits v
         JOIN patients p ON p.id = v.patient_id
         LEFT JOIN users u ON u.id = v.doctor_id
        WHERE date(v.arrived_at) BETWEEN ? AND ?
        ORDER BY v.arrived_at DESC`
    ).all(from, to),
  },

  trend_appointments: {
    title: 'Appointments', caption: 'Every appointment in the window',
    roles: null, route: 'appointments', routeLabel: 'Open the diary',
    rows: ({ from, to }) => db.prepare(
      `SELECT a.id, a.appt_no, a.token_no, a.scheduled_at AS at,
              COALESCE(${PATIENT_NAME}, a.guest_name) AS name,
              COALESCE(p.phone, a.guest_phone) AS phone,
              u.name AS doctor, a.status, a.source
         FROM appointments a
         LEFT JOIN patients p ON p.id = a.patient_id
         LEFT JOIN users u ON u.id = a.doctor_id
        WHERE date(a.scheduled_at) BETWEEN ? AND ?
        ORDER BY a.scheduled_at DESC`
    ).all(from, to),
  },

  trend_collected: {
    title: 'Collected', caption: 'Every receipt in the window',
    roles: MONEY_ROLES, route: 'billing', routeLabel: 'Open billing',
    rows: ({ from, to }) => db.prepare(
      `SELECT pay.id, pay.receipt_no, ${PATIENT_NAME} AS name, p.uhid,
              pay.invoice_id, i.invoice_no, pay.mode, pay.amount,
              u.name AS taken_by, pay.paid_at AS at
         FROM payments pay
         LEFT JOIN patients p ON p.id = pay.patient_id
         LEFT JOIN invoices i ON i.id = pay.invoice_id
         LEFT JOIN users u ON u.id = pay.received_by
        WHERE date(pay.paid_at) BETWEEN ? AND ?
        ORDER BY pay.paid_at DESC`
    ).all(from, to),
  },

  trend_admissions: {
    title: 'Admissions', caption: 'Every admission in the window',
    roles: null, route: 'ipd', routeLabel: 'Open wards & beds',
    rows: ({ from, to }) => db.prepare(
      `SELECT adm.id, adm.ip_no, ${PATIENT_NAME} AS name, p.uhid, u.name AS doctor,
              w.name AS ward, b.bed_no, adm.status, adm.admitted_at AS at, adm.discharged_at
         FROM admissions adm
         JOIN patients p ON p.id = adm.patient_id
         LEFT JOIN users u ON u.id = adm.doctor_id
         LEFT JOIN wards w ON w.id = adm.ward_id
         LEFT JOIN beds b ON b.id = adm.bed_id
        WHERE date(adm.admitted_at) BETWEEN ? AND ?
        ORDER BY adm.admitted_at DESC`
    ).all(from, to),
  },

  /* Both turnaround figures are averages over the same completed visits, so
     they open the same list — with every stage timed, the averages are simply
     the columns added up and divided. */
  turnaround_visits: {
    title: 'Completed visits', caption: 'The visits these averages are taken over',
    roles: null, route: 'queue', routeLabel: 'Open the queue board',
    rows: ({ from, to }) => db.prepare(
      `SELECT v.id, v.visit_no, ${PATIENT_NAME} AS name, p.uhid, u.name AS doctor,
              v.arrived_at AS at,
              (julianday(v.consult_end_at) - julianday(v.consult_start_at)) * 1440 AS consult_minutes,
              (julianday(v.checked_out_at) - julianday(v.arrived_at)) * 1440 AS door_to_door_minutes
         FROM visits v
         JOIN patients p ON p.id = v.patient_id
         LEFT JOIN users u ON u.id = v.doctor_id
        WHERE v.status = 'checked_out' AND date(v.arrived_at) BETWEEN ? AND ?
        ORDER BY v.arrived_at DESC`
    ).all(from, to),
  },

  /*
   * The diagnostics behind a day's figure, and behind a doctor's month.
   *
   * A lab list is read to find one report — the patient who rang about their
   * sugar, the insurer asking for the film's opinion again — so each row names
   * the tests on the order and says whether the report is out. What prints
   * from here is the same A5 report the lab released.
   */
  trend_lab: {
    title: 'Diagnostics ordered', caption: 'Every lab and imaging order raised in the window',
    roles: null, route: 'lab', routeLabel: 'Open the laboratory',
    rows: ({ from, to }) => db.prepare(
      `SELECT lo.id, lo.order_no, ${PATIENT_NAME} AS name, p.uhid, u.name AS doctor,
              lo.status, lo.priority, lo.ordered_at AS at, lo.reported_at,
              (SELECT COUNT(*) FROM lab_order_items li
                WHERE li.order_id = lo.id AND li.parent_item_id IS NULL) AS test_count,
              (SELECT GROUP_CONCAT(li.test_name, ', ') FROM lab_order_items li
                WHERE li.order_id = lo.id AND li.parent_item_id IS NULL) AS tests
         FROM lab_orders lo
         JOIN patients p ON p.id = lo.patient_id
         LEFT JOIN users u ON u.id = lo.doctor_id
        WHERE date(lo.ordered_at) BETWEEN ? AND ? AND lo.status != 'cancelled'
        ORDER BY lo.ordered_at DESC`
    ).all(from, to),
  },

  doctor_lab: {
    title: 'Diagnostics ordered', caption: 'What this doctor sent to the lab in the window',
    roles: MGMT_ROLES, needsDoctor: true, route: 'lab', routeLabel: 'Open the laboratory',
    rows: ({ from, to, doctorId }) => db.prepare(
      `SELECT lo.id, lo.order_no, ${PATIENT_NAME} AS name, p.uhid, u.name AS doctor,
              lo.status, lo.priority, lo.ordered_at AS at, lo.reported_at,
              (SELECT COUNT(*) FROM lab_order_items li
                WHERE li.order_id = lo.id AND li.parent_item_id IS NULL) AS test_count,
              (SELECT GROUP_CONCAT(li.test_name, ', ') FROM lab_order_items li
                WHERE li.order_id = lo.id AND li.parent_item_id IS NULL) AS tests
         FROM lab_orders lo
         JOIN patients p ON p.id = lo.patient_id
         LEFT JOIN users u ON u.id = lo.doctor_id
        WHERE lo.doctor_id = ? AND date(lo.ordered_at) BETWEEN ? AND ? AND lo.status != 'cancelled'
        ORDER BY lo.ordered_at DESC`
    ).all(doctorId, from, to),
  },

  revenue_sliding: {
    title: 'Sliding-scale given', caption: 'Invoices carrying a sliding-scale concession',
    roles: MONEY_ROLES, route: 'billing', routeLabel: 'Open billing',
    rows: ({ from, to }) => db.prepare(
      `SELECT i.id, i.invoice_no, ${PATIENT_NAME} AS name, p.uhid, i.kind, i.status,
              i.net, i.sliding_discount AS amount, i.created_at AS at
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
        WHERE date(i.created_at) BETWEEN ? AND ? AND i.status != 'cancelled'
          AND i.sliding_discount > 0
        ORDER BY i.sliding_discount DESC`
    ).all(from, to),
  },

  revenue_assistance: {
    title: 'Assistance & write-offs', caption: 'Invoices where the clinic carried part of the cost',
    roles: MONEY_ROLES, route: 'billing', routeLabel: 'Open billing',
    rows: ({ from, to }) => db.prepare(
      `SELECT i.id, i.invoice_no, ${PATIENT_NAME} AS name, p.uhid, i.kind, i.status,
              i.net, i.assistance_covered AS amount, i.created_at AS at
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
        WHERE date(i.created_at) BETWEEN ? AND ? AND i.status != 'cancelled'
          AND i.assistance_covered > 0
        ORDER BY i.assistance_covered DESC`
    ).all(from, to),
  },

  /* Outstanding is deliberately not windowed: an unpaid invoice is unpaid
     whenever it was raised, which is exactly how the revenue tab counts it. */
  revenue_outstanding: {
    title: 'Outstanding', caption: 'Open invoices, whenever they were raised',
    roles: MONEY_ROLES, route: 'billing', routeParams: { status: 'unpaid' }, routeLabel: 'Open billing',
    rows: () => db.prepare(
      `SELECT i.id, i.invoice_no, ${PATIENT_NAME} AS name, p.uhid, i.kind, i.status,
              i.net, i.paid, i.balance, i.created_at AS at
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
        WHERE i.status IN ('unpaid','partial')
        ORDER BY i.balance DESC, i.created_at DESC`
    ).all(),
  },

  /* One doctor's row on the productivity table. */
  doctor_visits: {
    title: 'Visits', caption: 'This doctor’s visits in the window',
    roles: MGMT_ROLES, needsDoctor: true, route: 'queue', routeLabel: 'Open the queue board',
    rows: ({ from, to, doctorId }) => db.prepare(
      `SELECT v.id, v.visit_no, ${PATIENT_NAME} AS name, p.uhid, v.status,
              v.arrived_at AS at,
              (julianday(v.consult_end_at) - julianday(v.consult_start_at)) * 1440 AS consult_minutes
         FROM visits v
         JOIN patients p ON p.id = v.patient_id
        WHERE v.doctor_id = ? AND date(v.arrived_at) BETWEEN ? AND ?
        ORDER BY v.arrived_at DESC`
    ).all(doctorId, from, to),
  },

  /* One cell of the month-by-month matrix. */
  doctor_month_booked: {
    title: 'Patients booked', caption: 'Appointments kept on the books that month',
    roles: MGMT_ROLES, needsDoctor: true, route: 'appointments', routeLabel: 'Open the diary',
    rows: ({ from, to, doctorId }) => db.prepare(
      `SELECT a.id, a.appt_no, a.scheduled_at AS at,
              COALESCE(${PATIENT_NAME}, a.guest_name) AS name,
              COALESCE(p.phone, a.guest_phone) AS phone, a.status, a.source, a.visit_kind
         FROM appointments a
         LEFT JOIN patients p ON p.id = a.patient_id
        WHERE a.doctor_id = ? AND date(a.scheduled_at) BETWEEN ? AND ?
          AND a.status NOT IN ('cancelled','no_show')
        ORDER BY a.scheduled_at`
    ).all(doctorId, from, to),
  },

  doctor_month_visits: {
    title: 'Visits attended', caption: 'Patients who came through the door that month',
    roles: MGMT_ROLES, needsDoctor: true, route: 'queue', routeLabel: 'Open the queue board',
    rows: ({ from, to, doctorId }) => db.prepare(
      `SELECT v.id, v.visit_no, ${PATIENT_NAME} AS name, p.uhid, v.status, v.arrived_at AS at
         FROM visits v
         JOIN patients p ON p.id = v.patient_id
        WHERE v.doctor_id = ? AND date(v.arrived_at) BETWEEN ? AND ?
        ORDER BY v.arrived_at DESC`
    ).all(doctorId, from, to),
  },

  /* Billed and collected follow the invoice to the visit or admission it was
     raised against — the same attribution the monthly table uses, so a
     pharmacy line on an OPD bill counts to the doctor who caused it. */
  doctor_month_billed: {
    title: 'Billed', caption: 'Invoices raised against this doctor’s patients that month',
    roles: MONEY_ROLES, needsDoctor: true, route: 'billing', routeLabel: 'Open billing',
    rows: ({ from, to, doctorId }) => db.prepare(
      `SELECT i.id, i.invoice_no, ${PATIENT_NAME} AS name, p.uhid, i.kind, i.status,
              i.net AS amount, i.paid, i.balance, i.created_at AS at
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
         LEFT JOIN visits v ON v.id = i.visit_id
         LEFT JOIN admissions adm ON adm.id = i.admission_id
        WHERE COALESCE(v.doctor_id, adm.doctor_id) = ?
          AND i.status != 'cancelled' AND date(i.created_at) BETWEEN ? AND ?
        ORDER BY i.created_at DESC`
    ).all(doctorId, from, to),
  },

  doctor_month_collected: {
    title: 'Collected', caption: 'Received against this doctor’s invoices that month',
    roles: MONEY_ROLES, needsDoctor: true, route: 'billing', routeLabel: 'Open billing',
    rows: ({ from, to, doctorId }) => db.prepare(
      `SELECT i.id, i.invoice_no, ${PATIENT_NAME} AS name, p.uhid, i.kind, i.status,
              i.net, i.paid AS amount, i.balance, i.created_at AS at
         FROM invoices i
         LEFT JOIN patients p ON p.id = i.patient_id
         LEFT JOIN visits v ON v.id = i.visit_id
         LEFT JOIN admissions adm ON adm.id = i.admission_id
        WHERE COALESCE(v.doctor_id, adm.doctor_id) = ?
          AND i.status != 'cancelled' AND date(i.created_at) BETWEEN ? AND ?
        ORDER BY i.created_at DESC`
    ).all(doctorId, from, to),
  },
});

/** A plain YYYY-MM-DD, or nothing. Anything else is not a date. */
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);

router.get('/detail', requireAuth, wrap((req, res) => {
  const metric = str(req.query.metric, '');
  const spec = Object.prototype.hasOwnProperty.call(REPORT_DETAILS, metric)
    ? REPORT_DETAILS[metric] : null;
  if (!spec) throw badRequest(`Unknown report metric: ${metric || '(none)'}`);

  if (spec.roles && !hasFullAccess(req.user) && !spec.roles.includes(req.user.role)) {
    throw forbidden(`This report is restricted to: ${spec.roles.join(', ')}`);
  }

  const from = str(req.query.from, '');
  const to = str(req.query.to, '');
  if (!isDate(from) || !isDate(to)) throw badRequest('A from and to date are required, as YYYY-MM-DD.');
  if (from > to) throw badRequest('The window starts after it ends.');

  const doctorId = int(req.query.doctorId) || null;
  if (spec.needsDoctor && !doctorId) throw badRequest('This detail is for one doctor — say which.');
  if (doctorId && !db.prepare("SELECT 1 FROM users WHERE id = ? AND role = 'doctor'").get(doctorId)) {
    throw badRequest('No such doctor.');
  }

  const rows = spec.rows({ from, to, doctorId });
  const LIMIT = 300;
  const doctor = doctorId
    ? db.prepare('SELECT name FROM users WHERE id = ?').get(doctorId).name : null;

  res.json({
    metric,
    title: doctor ? `${doctor} — ${spec.title}` : spec.title,
    caption: spec.caption,
    from, to,
    route: spec.route, routeParams: spec.routeParams || null, routeLabel: spec.routeLabel,
    total: rows.length,
    rows: rows.slice(0, LIMIT),
    truncated: rows.length > LIMIT,
  });
}));

router.get('/audit', requireRole('admin'), wrap((req, res) => {
  res.json(db.prepare(
    `SELECT * FROM audit_logs
      WHERE (? IS NULL OR entity = ?) ORDER BY id DESC LIMIT ?`
  ).all(str(req.query.entity), str(req.query.entity), Math.min(int(req.query.limit, 200) || 200, 1000)));
}));

module.exports = router;
