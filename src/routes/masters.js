'use strict';
const express = require('express');
const crypto = require('crypto');
const { db } = require('../db');
const { wrap, notFound, conflict, badRequest, forbidden } = require('../lib/http');
const { requireRole, requireOwner, seesPrices, hasFullAccess } = require('../lib/auth');
const { required, str, num, int, bool } = require('../lib/validate');
const audit = require('../lib/audit');
const { generate, doctorCode } = require('../lib/ids');
const { hashPassword, passwordProblems } = require('../lib/auth');
const scheduling = require('../services/scheduling');
const config = require('../config');

const router = express.Router();
const adminOnly = requireRole('admin');

/*
 * Who may put a person on the system, and who may take over an account.
 *
 * Both belong to the owner. Adding staff is how access is granted at all, and
 * an administrator who could also set an owner's password could simply sign
 * in as them — which would make the whole arrangement decoration.
 *
 * It takes effect the moment there is an owner, and not before. A clinic that
 * has not set one up yet carries on as it always has, with the administrator
 * adding people — otherwise the rule would strand every install that has been
 * running without an owner, including the one that has to create the first
 * one. The hand-over happens by itself: make the owner, and from that moment
 * adding staff is theirs.
 */
const isOwner = (user) => Boolean(user) && user.role === 'owner';
const ownerExists = () =>
  Boolean(db.prepare("SELECT 1 FROM users WHERE role = 'owner' AND active = 1").get());

function mayAddStaff(req, _res, next) {
  if (isOwner(req.user)) return next();
  if (req.user && req.user.role === 'admin' && !ownerExists()) return next();
  next(forbidden('Only the owner can add people to the system.'));
}

/** An owner's account is not something an administrator may take over. */
function guardOwnerTarget(req, targetId) {
  const target = db.prepare('SELECT role FROM users WHERE id = ?').get(targetId);
  if (target && target.role === 'owner' && !isOwner(req.user)) {
    throw forbidden('Only the owner can change the owner\'s account.');
  }
}

// ------------------------------------------------------------- departments
router.get('/departments', wrap((req, res) => {
  const kind = str(req.query.kind);
  res.json(db.prepare(
    `SELECT d.*,
            (SELECT COUNT(*) FROM users u
              WHERE u.department_id = d.id AND u.role = 'doctor' AND u.active = 1) AS doctor_count,
            q.code AS queue_category_code, q.name AS queue_category_name
       FROM departments d
       LEFT JOIN queue_categories q ON q.id = d.queue_category_id
      WHERE d.active = 1 AND (? IS NULL OR d.kind = ?)
      ORDER BY d.sort_order, d.name`
  ).all(kind, kind));
}));

router.post('/departments', adminOnly, wrap((req, res) => {
  required(req.body, ['code', 'name']);
  const info = db.prepare('INSERT INTO departments (code, name, kind, sort_order) VALUES (?, ?, ?, ?)')
    .run(str(req.body.code).toUpperCase(), str(req.body.name),
         str(req.body.kind, 'specialist'), int(req.body.sortOrder, 50));
  audit.log(req, 'create', 'department', info.lastInsertRowid);
  res.status(201).json(db.prepare('SELECT * FROM departments WHERE id = ?').get(info.lastInsertRowid));
}));

// ------------------------------------------------------------------- staff
router.get('/staff', wrap((req, res) => {
  const role = str(req.query.role);
  const rows = db.prepare(
    `SELECT u.id, u.staff_code, u.name, u.email, u.phone, u.role, u.active, u.department_id,
            d.name AS department_name, dp.doctor_code, dp.qualification, dp.specialization,
            dp.consult_fee, dp.follow_up_fee, dp.slot_minutes, dp.room_no,
            COALESCE(dp.homecare_enabled, 0) AS homecare_enabled, dp.homecare_days,
            dp.homecare_start, dp.homecare_end, dp.homecare_slot_minutes,
            u.password_set_at, u.last_login_at, setter.name AS password_set_by_name,
            u.erased_at,
            -- Which consulting room they sit in, so the queue can send
            -- their patients to the right door without being told twice.
            u.op_room_id, r.name AS op_room_name, r.floor AS op_room_floor,
            -- Which branch they are posted to, and which one their sign-in
            -- lands in. Shown on the staff list because "who is at the new
            -- place on Tuesday" is a staffing question, not a settings one.
            u.branch_id,
            (SELECT group_concat(ub.branch_id) FROM user_branches ub
              WHERE ub.user_id = u.id) AS branch_ids_csv
       FROM users u
       LEFT JOIN users setter ON setter.id = u.password_set_by
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN op_rooms r ON r.id = u.op_room_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE (? IS NULL OR u.role = ?)
      ORDER BY u.role, u.name`
  ).all(role, role);
  for (const r of rows) {
    r.branch_ids = String(r.branch_ids_csv || '').split(',').filter(Boolean).map(Number);
    delete r.branch_ids_csv;
    if (!r.branch_ids.length && r.branch_id) r.branch_ids = [r.branch_id];
  }
  // A consultation fee is a rate like any other on the tariff.
  if (!seesPrices(req.user)) for (const r of rows) { r.consult_fee = null; r.follow_up_fee = null; }
  res.json(rows);
}));

router.get('/staff/:id', requireRole('admin', 'reception'), wrap((req, res) => {
  const id = int(req.params.id);
  const user = db.prepare(
    `SELECT u.id, u.staff_code, u.name, u.email, u.phone, u.role, u.active, u.department_id,
            u.last_login_at, u.created_at, d.name AS department_name,
            dp.doctor_code, dp.qualification, dp.specialization, dp.reg_no, dp.consult_fee,
            dp.follow_up_fee, dp.slot_minutes, dp.room_no, dp.signature_line,
            COALESCE(dp.homecare_enabled, 0) AS homecare_enabled, dp.homecare_days,
            dp.homecare_start, dp.homecare_end, dp.homecare_slot_minutes
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.id = ?`
  ).get(id);
  if (!user) throw notFound('Staff member not found');

  if (user.role === 'doctor') {
    user.sessions = db.prepare(
      'SELECT * FROM doctor_schedules WHERE doctor_id = ? ORDER BY weekday, start_time'
    ).all(id);
    user.availability = db.prepare(
      `SELECT * FROM doctor_availability
        WHERE doctor_id = ? AND avail_date >= date('now')
        ORDER BY avail_date, start_time LIMIT 120`
    ).all(id);
    user.leaves = db.prepare(
      "SELECT * FROM doctor_leaves WHERE doctor_id = ? AND leave_date >= date('now') ORDER BY leave_date"
    ).all(id);
    user.stats = db.prepare(
      `SELECT (SELECT COUNT(*) FROM appointments a WHERE a.doctor_id = ? AND a.status NOT IN ('cancelled','no_show')) AS appointments,
              (SELECT COUNT(*) FROM visits v WHERE v.doctor_id = ?) AS visits,
              (SELECT COUNT(*) FROM consultations c WHERE c.doctor_id = ?) AS consultations`
    ).get(id, id, id);
  }
  res.json(user);
}));

router.post('/staff', mayAddStaff, wrap((req, res) => {
  required(req.body, ['name', 'role', 'password']);
  const staffCode = str(req.body.staffCode) || generate('staff', str(req.body.role));
  if (db.prepare('SELECT 1 FROM users WHERE staff_code = ?').get(staffCode)) {
    throw conflict(`Staff code ${staffCode} is already in use.`);
  }
  const info = db.prepare(
    `INSERT INTO users (staff_code, name, email, phone, password_hash, role, department_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(staffCode, str(req.body.name), str(req.body.email) ? str(req.body.email).toLowerCase() : null,
        str(req.body.phone), hashPassword(req.body.password), str(req.body.role), int(req.body.departmentId) || null);
  db.prepare("UPDATE users SET password_set_at = datetime('now'), password_set_by = ? WHERE id = ?")
    .run(req.user.id, info.lastInsertRowid);

  let doctorCodeIssued = null;
  if (req.body.role === 'doctor') {
    // Default doctor_code to the generated staff_code (e.g. DOC01, DOC12)
    // unless a custom code was explicitly supplied.
    doctorCodeIssued = str(req.body.doctorCode) || staffCode;
    const clash = db.prepare('SELECT user_id FROM doctor_profiles WHERE doctor_code = ?').get(doctorCodeIssued);
    if (clash) throw conflict(`Doctor code ${doctorCodeIssued} is already in use.`);

    db.prepare(
      `INSERT INTO doctor_profiles (user_id, doctor_code, qualification, specialization, reg_no,
                                    consult_fee, follow_up_fee, slot_minutes, room_no,
                                    homecare_enabled, homecare_days, homecare_start, homecare_end, homecare_slot_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(info.lastInsertRowid, doctorCodeIssued, str(req.body.qualification), str(req.body.specialization),
          str(req.body.regNo), num(req.body.consultFee, 0), num(req.body.followUpFee, 0),
          int(req.body.slotMinutes, 15) || 15, str(req.body.roomNo),
          req.body.homecareEnabled ? 1 : 0,
          str(req.body.homecareDays),
          str(req.body.homecareStart),
          str(req.body.homecareEnd),
          req.body.homecareSlotMinutes ? int(req.body.homecareSlotMinutes, 30) : 30);
  }
  audit.log(req, 'create', 'user', info.lastInsertRowid, { role: req.body.role, doctorCode: doctorCodeIssued });
  res.status(201).json({ id: info.lastInsertRowid, staffCode, doctorCode: doctorCodeIssued });
}));

router.patch('/staff/:id', adminOnly, wrap((req, res) => {
  const id = int(req.params.id);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!user) throw notFound('Staff member not found');
  guardOwnerTarget(req, id);
  db.prepare(
    `UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email), phone = COALESCE(?, phone),
            department_id = COALESCE(?, department_id), active = COALESCE(?, active)
      WHERE id = ?`
  ).run(str(req.body.name), str(req.body.email), str(req.body.phone),
        req.body.departmentId === undefined ? null : int(req.body.departmentId),
        req.body.active === undefined ? null : (bool(req.body.active) ? 1 : 0), id);
  if (req.body.password) {
    db.prepare(
      "UPDATE users SET password_hash = ?, password_set_at = datetime('now'), password_set_by = ? WHERE id = ?"
    ).run(hashPassword(req.body.password), req.user.id, id);
  }
  if (user.role === 'doctor') {
    // A profile row may be missing if the account was created as another role.
    db.prepare('INSERT OR IGNORE INTO doctor_profiles (user_id) VALUES (?)').run(id);
    if (req.body.doctorCode !== undefined && str(req.body.doctorCode)) {
      const wanted = str(req.body.doctorCode).toUpperCase();
      const clash = db.prepare(
        'SELECT user_id FROM doctor_profiles WHERE doctor_code = ? AND user_id <> ?'
      ).get(wanted, id);
      if (clash) throw conflict(`Doctor code ${wanted} belongs to somebody else.`);
      db.prepare('UPDATE doctor_profiles SET doctor_code = ? WHERE user_id = ?').run(wanted, id);
    }
    db.prepare(
      `UPDATE doctor_profiles SET qualification = COALESCE(?, qualification),
              specialization = COALESCE(?, specialization), consult_fee = COALESCE(?, consult_fee),
              follow_up_fee = COALESCE(?, follow_up_fee), slot_minutes = COALESCE(?, slot_minutes),
              room_no = COALESCE(?, room_no),
              homecare_enabled = COALESCE(?, homecare_enabled),
              homecare_days = COALESCE(?, homecare_days),
              homecare_start = COALESCE(?, homecare_start),
              homecare_end = COALESCE(?, homecare_end),
              homecare_slot_minutes = COALESCE(?, homecare_slot_minutes)
        WHERE user_id = ?`
    ).run(str(req.body.qualification), str(req.body.specialization),
          req.body.consultFee === undefined ? null : num(req.body.consultFee),
          req.body.followUpFee === undefined ? null : num(req.body.followUpFee),
          req.body.slotMinutes === undefined ? null : int(req.body.slotMinutes),
          str(req.body.roomNo),
          req.body.homecareEnabled === undefined ? null : (bool(req.body.homecareEnabled) ? 1 : 0),
          req.body.homecareDays === undefined
            ? null
            : ((Array.isArray(req.body.homecareDays) ? req.body.homecareDays.join(',') : str(req.body.homecareDays)) || '0,1,2,3,4,5'),
          req.body.homecareStart === undefined ? null : (str(req.body.homecareStart) || '16:00'),
          req.body.homecareEnd === undefined ? null : (str(req.body.homecareEnd) || '18:00'),
          req.body.homecareSlotMinutes === undefined ? null : (int(req.body.homecareSlotMinutes) || 30),
          id);
  }
  audit.log(req, 'update', 'user', id);
  res.json({ ok: true });
}));

// --------------------------------------------------------------- schedules
router.get('/doctors/:id/schedule', wrap((req, res) => {
  res.json({
    sessions: db.prepare('SELECT * FROM doctor_schedules WHERE doctor_id = ? ORDER BY weekday, start_time').all(int(req.params.id)),
    leaves: db.prepare("SELECT * FROM doctor_leaves WHERE doctor_id = ? AND leave_date >= date('now') ORDER BY leave_date").all(int(req.params.id)),
  });
}));

router.post('/doctors/:id/schedule', requireRole('admin', 'reception'), wrap((req, res) => {
  required(req.body, ['weekday', 'startTime', 'endTime']);
  const doctorId = int(req.params.id);
  const weekday = int(req.body.weekday);
  const start = str(req.body.startTime);
  const end = str(req.body.endTime);
  if (end <= start) throw badRequest('The session must end after it starts.');

  const clash = db.prepare(
    `SELECT * FROM doctor_schedules
      WHERE doctor_id = ? AND weekday = ? AND active = 1 AND start_time < ? AND end_time > ?`
  ).get(doctorId, weekday, end, start);
  if (clash) {
    throw conflict(`That overlaps an existing session on the same day (${clash.start_time}–${clash.end_time}).`);
  }

  const info = db.prepare(
    `INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time, slot_minutes, max_tokens)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(doctorId, weekday, start, end,
        int(req.body.slotMinutes, 15) || 15, int(req.body.maxTokens, 40) || 40);
  audit.log(req, 'create', 'doctor_schedule', info.lastInsertRowid);
  res.status(201).json({ id: info.lastInsertRowid });
}));

router.delete('/schedule/:scheduleId', requireRole('admin', 'reception'), wrap((req, res) => {
  db.prepare('DELETE FROM doctor_schedules WHERE id = ?').run(int(req.params.scheduleId));
  res.json({ ok: true });
}));

// ------------------------------------------------- fixed visiting hours
/**
 * Our consultants sit for two or three hours on days that are agreed, so admin
 * fixes the exact date and window. Anything set here replaces the weekly rota
 * for that date, and is what the appointment screen and the WhatsApp bot offer.
 */
router.get('/doctors/:id/availability', wrap((req, res) => {
  const doctorId = int(req.params.id);
  const from = str(req.query.from) || scheduling.dateKey(new Date());
  const to = str(req.query.to) || scheduling.dateKey(new Date(Date.now() + 60 * 86400000));
  const rows = db.prepare(
    `SELECT a.*, u.name AS set_by, r.name AS room_name, r.floor AS room_floor
       FROM doctor_availability a
       LEFT JOIN users u ON u.id = a.created_by
       LEFT JOIN op_rooms r ON r.id = a.op_room_id
      WHERE a.doctor_id = ? AND a.avail_date BETWEEN ? AND ?
      ORDER BY a.avail_date, a.start_time`
  ).all(doctorId, from, to);

  // Say plainly how many patients each window actually holds, and how many of
  // those are already taken — that is the number the desk needs.
  for (const r of rows) {
    const total = slotsInWindow(r);
    const booked = db.prepare(
      `SELECT COUNT(*) AS c FROM appointments
        WHERE doctor_id = ? AND date(scheduled_at) = ?
          AND time(scheduled_at) >= ? AND time(scheduled_at) < ?
          AND status NOT IN ('cancelled','no_show')`
    ).get(doctorId, r.avail_date, `${r.start_time}:00`, `${r.end_time}:00`).c;
    r.capacity = total;
    r.booked = booked;
    r.free = Math.max(total - booked, 0);
    r.on_leave = scheduling.isOnLeave(doctorId, r.avail_date) ? 1 : 0;
  }
  res.json({ from, to, rows });
}));

/** How many patients a window holds, honouring the doctor's own cap. */
function slotsInWindow(row) {
  const mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
  const step = row.slot_minutes || 15;
  const fits = Math.max(Math.floor((mins(row.end_time) - mins(row.start_time)) / step), 0);
  return row.max_tokens > 0 ? Math.min(fits, row.max_tokens) : fits;
}

/**
 * Add one window, or repeat it across a date range. `dates` takes an explicit
 * list; `from`/`to` with optional `weekdays` fills a range — which is how a
 * "Tuesdays and Fridays, 6 to 8, for the next month" rota gets entered once.
 */
router.post('/doctors/:id/availability', requireRole('admin', 'reception'), wrap((req, res) => {
  required(req.body, ['startTime', 'endTime']);
  const doctorId = int(req.params.id);
  const doctor = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'doctor'").get(doctorId);
  if (!doctor) throw notFound('Doctor not found');

  const start = str(req.body.startTime);
  const end = str(req.body.endTime);
  if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
    throw badRequest('Give the start and end as HH:MM, e.g. 18:00 and 20:00.');
  }
  if (end <= start) throw badRequest('The visiting window must end after it starts.');

  const slotMinutes = int(req.body.slotMinutes, 15) || 15;
  const maxTokens = int(req.body.maxTokens, 0);
  const note = str(req.body.note);
  /*
   * The room for these hours. Optional: without it the queue sends patients
   * to the doctor's usual room, and failing that to wherever the specialty
   * sits. With it, the token printed at the desk names this door.
   */
  const roomId = int(req.body.roomId) || null;
  if (roomId && !db.prepare('SELECT 1 FROM op_rooms WHERE id = ? AND active = 1').get(roomId)) {
    throw badRequest('That consulting room is not in use.');
  }

  // Work out which dates this applies to.
  let dates = [];
  if (Array.isArray(req.body.dates) && req.body.dates.length) {
    dates = req.body.dates.map((d) => str(d)).filter(Boolean);
  } else if (req.body.date) {
    dates = [str(req.body.date)];
  } else if (req.body.from && req.body.to) {
    const weekdays = Array.isArray(req.body.weekdays) ? req.body.weekdays.map(Number) : null;
    const first = scheduling.parseDateKey(str(req.body.from));
    const last = scheduling.parseDateKey(str(req.body.to));
    if (last < first) throw badRequest('The last date is before the first.');
    if ((last - first) / 86400000 > 366) throw badRequest('Set a range of a year or less.');
    for (let d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) {
      if (weekdays && weekdays.length && !weekdays.includes(d.getDay())) continue;
      dates.push(scheduling.dateKey(d));
    }
  }
  if (!dates.length) throw badRequest('Give a date, a list of dates, or a from/to range.');
  for (const d of dates) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw badRequest(`"${d}" is not a date (YYYY-MM-DD).`);
  }

  const added = [];
  const skipped = [];
  db.transaction(() => {
    for (const date of dates) {
      const clash = db.prepare(
        `SELECT start_time, end_time FROM doctor_availability
          WHERE doctor_id = ? AND avail_date = ? AND start_time < ? AND end_time > ?`
      ).get(doctorId, date, end, start);
      if (clash) { skipped.push({ date, reason: `overlaps ${clash.start_time}–${clash.end_time}` }); continue; }

      const info = db.prepare(
        `INSERT INTO doctor_availability
           (doctor_id, avail_date, start_time, end_time, slot_minutes, max_tokens, note,
            op_room_id, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(doctorId, date, start, end, slotMinutes, maxTokens, note, roomId, req.user.id);
      added.push({ id: info.lastInsertRowid, date });
    }
  })();

  audit.log(req, 'set_availability', 'doctor', doctorId,
    { added: added.length, start, end, roomId });
  res.status(201).json({ added: added.length, skipped, dates: added });
}));

router.delete('/availability/:availId', requireRole('admin', 'reception'), wrap((req, res) => {
  const row = db.prepare('SELECT * FROM doctor_availability WHERE id = ?').get(int(req.params.availId));
  if (!row) throw notFound('Visiting window not found');
  const booked = db.prepare(
    `SELECT COUNT(*) AS c FROM appointments
      WHERE doctor_id = ? AND date(scheduled_at) = ?
        AND time(scheduled_at) >= ? AND time(scheduled_at) < ?
        AND status NOT IN ('cancelled','no_show')`
  ).get(row.doctor_id, row.avail_date, `${row.start_time}:00`, `${row.end_time}:00`).c;
  if (booked && !req.query.force) {
    throw conflict(`${booked} patient(s) are already booked in that window. Move or cancel them first.`);
  }
  db.prepare('DELETE FROM doctor_availability WHERE id = ?').run(row.id);
  audit.log(req, 'delete', 'doctor_availability', row.id, { date: row.avail_date });
  res.json({ ok: true });
}));

router.post('/doctors/:id/leave', requireRole('admin', 'reception'), wrap((req, res) => {
  required(req.body, ['date']);
  db.prepare('INSERT OR REPLACE INTO doctor_leaves (doctor_id, leave_date, reason) VALUES (?, ?, ?)')
    .run(int(req.params.id), str(req.body.date), str(req.body.reason));
  res.status(201).json({ ok: true });
}));

// ---------------------------------------------------------------- catalogue
router.delete('/doctors/:id/leave/:date', requireRole('admin', 'reception'), wrap((req, res) => {
  db.prepare('DELETE FROM doctor_leaves WHERE doctor_id = ? AND leave_date = ?')
    .run(int(req.params.id), str(req.params.date));
  audit.log(req, 'delete', 'doctor_leave', int(req.params.id), { date: req.params.date });
  res.json({ ok: true });
}));

router.get('/services', wrap((_req, res) => {
  res.json(db.prepare('SELECT * FROM services WHERE active = 1 ORDER BY category, name').all());
}));

/*
 * The diagnostics a doctor can order and a counter can charge for.
 *
 * A panel's own analytes — MCHC, direct bilirubin, the urine deposits — are
 * reported, not sold, so they are left out: a hundred unsellable buttons on an
 * order form only get in the way of the dozen that matter. Give one a rate and
 * it appears, because pricing a test is how the clinic says it offers that
 * test on its own.
 *
 * `?all=1` returns everything including the unpriced components, which is what
 * the rates screen shows: it is the one place the whole catalogue belongs.
 */
const SELLABLE = "(component_of IS NULL OR component_of = '' OR price > 0)";


/**
 * Everything the clinic can charge for, filed the way a cashier looks for it.
 *
 * Services and diagnostics live in different tables because they are different
 * things — one is done to a patient, the other is reported on — but at the
 * counter they are one list of chargeable items, so this is where they meet.
 * Each carries the kind it came from, because adding a diagnostic to a bill
 * has to raise the order as well as the charge.
 */
router.get('/catalogue', wrap((req, res) => {
  /*
   * The rates screen asks for everything — the analytes inside a panel, and
   * the items the clinic has switched off — because that is the one screen
   * where those decisions are made and reversed. Every other screen gets what
   * the clinic actually sells.
   */
  const all = String(req.query.all || '') === '1';
  /*
   * Whether anybody has said what this costs.
   *
   * A price above zero is a price however it got there. A zero is only a
   * price if somebody stamped it as one — the clinic's own directory
   * arrives at zero meaning "not priced yet", and a review inside seven
   * days is zero meaning "free". The counter has to tell them apart, and
   * so does the rate card, so the answer travels with every row.
   */
  const PRICED = '(price > 0 OR rate_set_at IS NOT NULL)';
  const DIRECTORY = `directory_code, department_code, department_name, section,
    sub_group, uom, performed_by, directory_note, rate_set_at, ${PRICED} AS priced`;
  const items = [
    ...db.prepare(
      `SELECT id, code, name, bill_group, price, tax_pct, 'service' AS kind, category, active,
              ${DIRECTORY}
         FROM services ${all ? '' : 'WHERE active = 1'}`
    ).all(),
    ...db.prepare(
      // The range travels with the test: the rate card is where the clinic
      // reviews and corrects it.
      `SELECT id, code, name, bill_group, price, 0 AS tax_pct, 'test' AS kind, category,
              component_of, active, unit, ref_low, ref_high, ref_text,
              result_kind, discipline, method, sample_type, interpretation,
              low_note, high_note, sort_order, tat_hours, ref_verified_at, ${DIRECTORY}
         FROM lab_tests ${all ? '' : `WHERE active = 1 AND ${SELLABLE}`}`
    ).all(),
  ];

  // Group order is the order of a visit, not the alphabet: what a patient is
  // charged for first comes first.
  const ORDER = ['Consultation', 'Health packages', 'Procedures & treatment', 'Nursing & ward',
    'Pharmacy services', 'Haematology', 'Clinical Biochemistry', 'Serology & Immunology',
    'Microbiology & Cultures', 'Molecular Biology', 'Clinical Pathology', 'Blood tests',
    'Urine & stool', 'Histopathology & cytology', 'X-ray', 'Ultrasound & Doppler',
    'ECG & heart', 'Front office & records', 'Ambulance & other'];
  const rank = (g) => { const i = ORDER.indexOf(g); return i === -1 ? ORDER.length : i; };

  const byGroup = new Map();
  for (const it of items) {
    const g = it.bill_group || 'Other';
    if (!byGroup.has(g)) byGroup.set(g, []);
    byGroup.get(g).push(it);
  }
  if (!seesPrices(req.user)) for (const it of items) it.price = null;

  res.json([...byGroup.entries()]
    .map(([group, rows]) => ({
      group,
      items: rows.sort((a, b) =>
        String(a.sub_group || '').localeCompare(String(b.sub_group || ''))
        || ((a.sort_order || 0) - (b.sort_order || 0))
        || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group)));
}));

/**
 * The clinic's own directory board, department by department.
 *
 * Shown on the Services & Rates screen beside the billing-group view, in the
 * exact order the printed board reads, so the owner can go down the sheet and
 * key in each department's rates without having to hunt for a line under a
 * cashier's bill group. Also carries the diagnostic lines whose wording did
 * not match the existing catalogue verbatim and the duplicate-name pairs the
 * counter already had.
 */
router.get('/directory', wrap((req, res) => {
  const directory = require('../db/serviceDirectory');
  const departments = db.prepare('SELECT * FROM service_departments ORDER BY sort_order, code').all();
  const PRICED = '(price > 0 OR rate_set_at IS NOT NULL)';
  const COLS = `id, code, name, price, active, bill_group, directory_code, department_code,
    department_name, section, sub_group, uom, performed_by, directory_note,
    rate_set_at, ${PRICED} AS priced`;
  const rows = [
    ...db.prepare(`SELECT 'service' AS kind, ${COLS} FROM services WHERE directory_code IS NOT NULL`).all(),
    ...db.prepare(`SELECT 'test' AS kind, ${COLS} FROM lab_tests WHERE directory_code IS NOT NULL`).all(),
  ].sort((a, b) => String(a.directory_code).localeCompare(String(b.directory_code)));

  if (!seesPrices(req.user)) for (const r of rows) r.price = null;

  const byDept = new Map(departments.map((d) => [d.code, { ...d, items: [] }]));
  for (const r of rows) {
    const d = byDept.get(r.department_code);
    if (d) d.items.push(r);
  }

  /*
   * The same thing sellable twice.
   *
   * Found while loading the clinic's board, and worth putting in front of
   * somebody: the catalogue carries Haemoglobin as both HB and CBC-HB, at
   * fifty rupees and sixty. Nothing here guesses which is right — one of
   * them may be referenced by bills already raised — but a counter that
   * charges two patients differently for the same blood depending on which
   * line was clicked is a problem the clinic should get to choose about.
   */
  const duplicates = db.prepare(
    `SELECT LOWER(name) AS name_key, COUNT(*) AS copies FROM (
        SELECT name FROM services WHERE active = 1
        UNION ALL SELECT name FROM lab_tests WHERE active = 1) AS all_active
      GROUP BY LOWER(name) HAVING copies > 1`).all().map((d) => ({
    name: d.name_key,
    rows: [
      ...db.prepare(`SELECT 'service' AS kind, id, code, name, price FROM services
                      WHERE active = 1 AND LOWER(name) = ?`).all(d.name_key),
      ...db.prepare(`SELECT 'test' AS kind, id, code, name, price FROM lab_tests
                      WHERE active = 1 AND LOWER(name) = ?`).all(d.name_key),
    ].map((r) => ({ ...r, price: seesPrices(req.user) ? r.price : null })),
  }));

  res.json({
    departments: [...byDept.values()],
    duplicates,
    /*
     * The board's own unfinished business: lines whose wording does not
     * match anything the catalogue already sells. Almost all of them are
     * tests the clinic does have, written differently — so they are put in
     * front of somebody who knows, rather than guessed at or quietly added
     * as a second way to bill the same blood.
     */
    unmatched: directory.unmatched(db),
    totals: {
      lines: rows.length,
      priced: rows.filter((r) => r.priced).length,
      offered: rows.filter((r) => r.active).length,
    },
  });
}));

/**
 * Set what an item costs. The clinic sets its own tariff, so this exists for
 * the rates screen; the code an item is known by is never editable, because
 * bills already printed refer to it.
 */
router.patch('/services/:id', adminOnly, wrap((req, res) => {
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM services WHERE id = ?').get(id);
  if (!row) throw notFound('Service not found');
  const price = req.body.price === undefined ? row.price : num(req.body.price);
  if (price < 0) throw badRequest('A rate cannot be negative.');
  /*
   * Saying what something costs is a decision, and the decision is recorded
   * as well as the number — including the decision that it costs nothing.
   * Until somebody has made it, the counter refuses the line rather than
   * billing zero for it (see rate_set_at in src/db/index.js), so the stamp
   * is what releases an item from the clinic's own directory onto a bill.
   */
  const priced = req.body.price !== undefined;
  db.prepare(`UPDATE services SET name = ?, price = ?, tax_pct = ?, bill_group = ?, active = ?,
        rate_set_at = CASE WHEN ? THEN datetime('now') ELSE rate_set_at END,
        rate_set_by = CASE WHEN ? THEN ? ELSE rate_set_by END
      WHERE id = ?`)
    .run(str(req.body.name, row.name), price,
         req.body.taxPct === undefined ? row.tax_pct : num(req.body.taxPct),
         str(req.body.billGroup, row.bill_group),
         req.body.active === undefined ? row.active : (req.body.active ? 1 : 0),
         priced ? 1 : 0, priced ? 1 : 0, req.user.id, id);
  audit.log(req, 'update', 'service', id, { from: row.price, to: price });
  res.json(db.prepare('SELECT * FROM services WHERE id = ?').get(id));
}));

/**
 * Editing a test on the catalogue.
 *
 * The reference range is editable here, which it needs to be. NABH asks a
 * laboratory to establish or verify its own intervals for its own analysers,
 * methods and population and to have the pathologist authorise them, and
 * ranges move with the kit — so the figures shipped with this system are a
 * starting point that the clinic must be able to correct. A range the clinic
 * sets is never overwritten by an update.
 *
 * A field left out of the request is left alone; sending null clears it,
 * which is how a numeric bound is removed from a test that should not be
 * flagged by comparison at all.
 */
router.patch('/lab-tests/:id', requireRole('admin', 'lab'), wrap((req, res) => {
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(id);
  if (!row) throw notFound('Test not found');

  if (!hasFullAccess(req.user)) {
    if (req.body.price !== undefined || req.body.active !== undefined
        || req.body.name !== undefined || req.body.billGroup !== undefined) {
      throw forbidden('Only management can change rates, test names, or offered items.');
    }
  }

  const price = req.body.price === undefined ? row.price : num(req.body.price);
  if (price < 0) throw badRequest('A rate cannot be negative.');

  const bound = (key, current) => {
    if (req.body[key] === undefined) return current;
    if (req.body[key] === null || req.body[key] === '') return null;
    return num(req.body[key]);
  };
  const refLow = bound('refLow', row.ref_low);
  const refHigh = bound('refHigh', row.ref_high);
  // A floor at or above its ceiling would flag every result the bench enters.
  if (refLow !== null && refHigh !== null && refLow > refHigh) {
    throw badRequest('The low end of the range cannot be above the high end.');
  }

  const optStr = (key, cur) => (req.body[key] === undefined ? cur : (str(req.body[key]) || null));
  const nextBillGroup = str(req.body.billGroup, row.bill_group);
  const nextDiscipline = req.body.discipline === undefined
    ? row.discipline
    : (str(req.body.discipline) || row.discipline);

  // As above: the rate carries the stamp that says somebody decided it,
  // and reference edits stamp ref_verified_at / ref_verified_by for NABH.
  const pricedTest = req.body.price !== undefined;
  const rangeTouched = req.body.unit !== undefined || req.body.refLow !== undefined
    || req.body.refHigh !== undefined || req.body.refText !== undefined
    || req.body.method !== undefined;
  db.prepare(
    `UPDATE lab_tests
        SET name = ?, price = ?, bill_group = ?, category = ?, sub_group = ?, discipline = ?,
            sample_type = ?, method = ?, result_kind = ?, component_of = ?, sort_order = ?,
            tat_hours = ?, active = ?, unit = ?, ref_low = ?, ref_high = ?, ref_text = ?,
            interpretation = ?, low_note = ?, high_note = ?,
            rate_set_at = CASE WHEN ${pricedTest ? 1 : 0} THEN datetime('now') ELSE rate_set_at END,
            rate_set_by = CASE WHEN ${pricedTest ? 1 : 0} THEN ${Number(req.user.id)} ELSE rate_set_by END,
            ref_verified_at = CASE WHEN ${rangeTouched ? 1 : 0} THEN datetime('now') ELSE ref_verified_at END,
            ref_verified_by = CASE WHEN ${rangeTouched ? 1 : 0} THEN ${Number(req.user.id)} ELSE ref_verified_by END
      WHERE id = ?`
  ).run(
    str(req.body.name, row.name), price, nextBillGroup,
    str(req.body.category, row.category),
    optStr('subGroup', row.sub_group), nextDiscipline,
    optStr('sampleType', row.sample_type), optStr('method', row.method),
    str(req.body.resultKind, row.result_kind || 'numeric'),
    optStr('componentOf', row.component_of),
    req.body.sortOrder === undefined ? (row.sort_order || 0) : int(req.body.sortOrder, 0),
    req.body.tatHours === undefined ? (row.tat_hours || 24) : (int(req.body.tatHours, 24) || 24),
    req.body.active === undefined ? row.active : (req.body.active ? 1 : 0),
    optStr('unit', row.unit), refLow, refHigh,
    optStr('refText', row.ref_text),
    optStr('interpretation', row.interpretation),
    optStr('lowNote', row.low_note),
    optStr('highNote', row.high_note),
    id
  );

  audit.log(req, 'update', 'lab_test', id, {
    from: { price: row.price, subGroup: row.sub_group, refLow: row.ref_low, refHigh: row.ref_high, refText: row.ref_text },
    to: {
      price,
      subGroup: req.body.subGroup === undefined ? row.sub_group : req.body.subGroup,
      refLow, refHigh,
      refText: req.body.refText === undefined ? row.ref_text : req.body.refText,
    },
  });
  const updated = db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(id);
  if (!seesPrices(req.user)) updated.price = null;
  res.json(updated);
}));

/**
 * Giving a member of staff a password, and showing it once.
 *
 * What cannot be done, and should not be: show the password somebody already
 * has. Passwords are kept as one-way hashes, so there is nothing to show —
 * and that is the point. A clinic that could list its staff's passwords
 * would be a clinic whose database hands every account over the moment it
 * leaks, and the patients' records with them.
 *
 * What an administrator actually needs is to be able to put a working
 * password in somebody's hand, which this does: set one, or have one made,
 * and it comes back in the response to be read out or written down. It is
 * returned this once and never again — ask again and you set a new one.
 *
 * This matters most for the people the reset-link flow cannot help. A nurse
 * or a cashier with no email address can never receive a link, so without
 * this their only way back in is somebody editing the database.
 */
router.post('/staff/:id/password', adminOnly, wrap((req, res) => {
  const id = int(req.params.id);
  const user = db.prepare('SELECT id, name, staff_code, email, role FROM users WHERE id = ?').get(id);
  if (!user) throw notFound('Staff member not found');
  guardOwnerTarget(req, id);

  /*
   * Made of unambiguous characters when we make it: this gets read off a
   * screen, said down a corridor and typed by somebody else, and an O next
   * to a 0 costs a phone call.
   */
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const makePassword = () => {
    const bytes = crypto.randomBytes(12);
    return `${Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('')}#7`;
  };

  const chosen = str(req.body.password, '');
  const password = chosen || makePassword();

  const problems = passwordProblems(password);
  if (problems.length) {
    throw badRequest(`The password must ${problems.join(', and ')}.`);
  }

  db.prepare(
    "UPDATE users SET password_hash = ?, password_set_at = datetime('now'), password_set_by = ?, active = 1 WHERE id = ?"
  ).run(hashPassword(password), req.user.id, id);

  // Every other session of theirs ends: a password handed over is a password
  // the last holder should no longer be signed in with. The session asking
  // survives, so an administrator setting their own does not sign themselves
  // out halfway through — for anybody else it matches nothing.
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(id, req.sessionToken || '');

  // The password itself is never written to the log — only that it happened.
  audit.log(req, 'set_password', 'user', id, { staffCode: user.staff_code, generated: !chosen });

  const stamped = db.prepare('SELECT password_set_at FROM users WHERE id = ?').get(id);
  res.json({
    id: user.id,
    name: user.name,
    staffCode: user.staff_code,
    signInWith: user.email || user.staff_code,
    password,
    generated: !chosen,
    passwordSetAt: stamped.password_set_at,
    passwordSetByName: req.user.name,
  });
}));

/*
 * Removing a staff account.
 *
 * Three bookkeeping columns point at a user without being a record of
 * anything they did: who set somebody's password, the actor on an audit row
 * — which keeps the person's name as plain text regardless — and who pressed
 * send on a copy of a bill, which the audit row records by name too and
 * which is a clerical act rather than a signature. Those are detached, and
 * the document itself stays where it is. Everything else that names a user
 * is the clinic's own history — a consultation, a prescription, a result, a
 * bill — and must never be quietly cut loose from the person who signed it.
 */
const USER_FK_DETACHED = new Set([
  'audit_logs.user_id', 'users.password_set_by', 'document_shares.sent_by',
]);

const singular = (table) => table.replace(/_/g, ' ')
  .replace(/ies$/, 'y').replace(/ses$/, 's').replace(/s$/, '');

/**
 * Every place in the database that still points at this user, worked out from
 * the schema itself rather than a list kept by hand — the list would rot the
 * first time a table was added.
 */
function userReferences(id) {
  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
  ).all();

  const held = [];
  const detach = [];
  for (const { name } of tables) {
    for (const fk of db.pragma(`foreign_key_list("${name}")`)) {
      if (fk.table !== 'users') continue;
      // Rows that exist only to serve the account go with it.
      if (String(fk.on_delete || '').toUpperCase() === 'CASCADE') continue;
      if (USER_FK_DETACHED.has(`${name}.${fk.from}`)) {
        detach.push({ table: name, column: fk.from });
        continue;
      }
      const { n } = db.prepare(`SELECT COUNT(*) AS n FROM "${name}" WHERE "${fk.from}" = ?`).get(id);
      // "1 visit", not "1 visits" — this sentence is read by somebody deciding
      // whether to disable an account, and it should read like English.
      if (n) held.push({ what: n === 1 ? singular(name) : name.replace(/_/g, ' '), count: n });
    }
  }
  return { held, detach };
}

router.delete('/staff/:id', adminOnly, wrap((req, res) => {
  const id = int(req.params.id);
  const user = db.prepare('SELECT id, name, staff_code, role, active FROM users WHERE id = ?').get(id);
  if (!user) throw notFound('Staff member not found');
  guardOwnerTarget(req, id);

  // Signing yourself out of existence mid-click.
  if (id === req.user.id) {
    throw badRequest('You cannot delete the account you are signed in with. '
      + 'Sign in as another administrator first.');
  }
  // The clinic must never be left without a way in.
  if (hasFullAccess(user)) {
    const { n } = db.prepare(
      "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND id != ?"
    ).get(id);
    if (!n) {
      throw badRequest('This is the only administrator account left. '
        + 'Add another administrator before deleting this one.');
    }
  }

  const { held, detach } = userReferences(id);
  if (held.length) {
    /*
     * Their work is in the records, so the account stays. Disabling it stops
     * them signing in, which is the thing actually being asked for, and the
     * consultations and results they signed still say who signed them.
     */
    const list = held.map((h) => `${h.count} ${h.what}`).join(', ');
    throw conflict(
      `${user.name} cannot be deleted — the records still refer to this account: ${list}. `
      + 'Disable the account instead: they can no longer sign in, and the history stays intact.',
      { references: held, canDisable: user.active === 1 }
    );
  }

  const remove = db.transaction(() => {
    for (const { table, column } of detach) {
      db.prepare(`UPDATE "${table}" SET "${column}" = NULL WHERE "${column}" = ?`).run(id);
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  });
  remove();

  audit.log(req, 'delete', 'user', id, { staffCode: user.staff_code, name: user.name, role: user.role });
  res.json({ ok: true, id, name: user.name, staffCode: user.staff_code });
}));

/*
 * ------------------------------------- removing a person from the records
 *
 * Deleting the row is refused above, and for a good reason: a consultation,
 * a prescription and a bill all point at the account, and several of those
 * references cannot be empty, so deleting the person means deleting the
 * patient's record of being treated.
 *
 * This is the other answer. Everything that says who the person was is
 * erased — name, email, telephone, signature, registration number, their
 * way in — and every record they made stays exactly where it is, under the
 * staff code it was always filed against.
 *
 * The owner alone. An administrator can already create and disable
 * accounts; taking a person's name off the audit trail of their own work is
 * a different act, and the one thing an administrator must not be able to
 * do quietly to their own tracks.
 */
const erasure = require('../services/staffErasure');

/** What would be erased, and what would survive it. Shown before the owner commits. */
router.get('/staff/:id/erasure', requireOwner, wrap((req, res) => {
  res.json(erasure.preview(int(req.params.id)));
}));

router.post('/staff/:id/erase', requireOwner, wrap((req, res) => {
  const id = int(req.params.id);
  const before = erasure.preview(id);

  /*
   * The staff code has to be typed out. Not a flourish: this cannot be
   * undone, the list it is pressed from is alphabetical, and the row above
   * the one somebody meant is another human being.
   */
  if (str(req.body.confirm) !== before.staffCode) {
    throw badRequest(`Type ${before.staffCode} to confirm removing this person from the records.`);
  }

  const after = erasure.erase(id, { reason: str(req.body.reason), by: req.user.id });

  /*
   * The audit line names the code and not the person, which is the whole
   * point — writing the erased name into the audit detail would put it
   * straight back into the database it was just taken out of.
   */
  audit.log(req, 'erase', 'user', id, {
    staffCode: before.staffCode, doctorCode: before.doctorCode, role: before.role,
    reason: str(req.body.reason), recordsKept: before.keeps,
  });
  res.json({ ...after, kept: before.keeps });
}));

/** Who has been taken out of the records, when, and why. */
router.get('/staff-erased', requireOwner, wrap((_req, res) => res.json(erasure.erased())));

router.post('/services', adminOnly, wrap((req, res) => {
  required(req.body, ['code', 'name', 'price']);
  const info = db.prepare('INSERT INTO services (code, name, category, price, tax_pct) VALUES (?, ?, ?, ?, ?)')
    .run(str(req.body.code).toUpperCase(), str(req.body.name), str(req.body.category, 'other'),
         num(req.body.price), num(req.body.taxPct, 0));
  res.status(201).json({ id: info.lastInsertRowid });
}));

router.get('/lab-tests', wrap((req, res) => {
  const all = String(req.query.all || '') === '1';
  const rows = db.prepare(
    `SELECT * FROM lab_tests WHERE active = 1 ${all ? '' : `AND ${SELLABLE}`}
      ORDER BY bill_group, sort_order, name`
  ).all();
  // A doctor orders a test because the patient needs it. What it costs is the
  // counter's, and a rate on the order form is a thumb on that scale.
  if (!seesPrices(req.user)) for (const r of rows) r.price = null;
  res.json(rows);
}));

router.post('/lab-tests', requireRole('admin', 'lab'), wrap((req, res) => {
  required(req.body, ['code', 'name']);
  const code = str(req.body.code).toUpperCase();
  const existing = db.prepare('SELECT id FROM lab_tests WHERE code = ?').get(code);
  if (existing) throw conflict(`A test with code "${code}" already exists.`);

  const refLow = req.body.refLow === undefined || req.body.refLow === '' || req.body.refLow === null ? null : num(req.body.refLow);
  const refHigh = req.body.refHigh === undefined || req.body.refHigh === '' || req.body.refHigh === null ? null : num(req.body.refHigh);
  if (refLow !== null && refHigh !== null && refLow > refHigh) {
    throw badRequest('The low end of the range cannot be above the high end.');
  }

  const price = hasFullAccess(req.user) && req.body.price !== undefined && req.body.price !== ''
    ? num(req.body.price) : 0;
  if (price < 0) throw badRequest('A rate cannot be negative.');
  const priced = hasFullAccess(req.user) && req.body.price !== undefined && req.body.price !== '';

  const billGroup = str(req.body.billGroup, 'Clinical Biochemistry');
  const category = str(req.body.category,
    /x-ray|ultrasound|doppler/i.test(billGroup) ? 'radiology' : (/ecg|heart/i.test(billGroup) ? 'cardiology' : 'lab'));
  const discipline = str(req.body.discipline,
    billGroup === 'Microbiology & Cultures' ? 'Microbiology'
      : billGroup === 'Histopathology & cytology' ? 'Histopathology & Cytology'
      : billGroup === 'Urine & stool' ? 'Clinical Pathology'
      : /x-ray|ultrasound|doppler/i.test(billGroup) ? 'Radiology'
      : /ecg|heart/i.test(billGroup) ? 'Cardiology'
      : billGroup);
  const subGroup = str(req.body.subGroup) || discipline;
  const deptName = /x-ray/i.test(billGroup) ? 'X-Ray & Imaging'
    : /ultrasound|doppler/i.test(billGroup) ? 'Ultrasound & Doppler'
    : /ecg|heart/i.test(billGroup) ? 'ECG & Cardiac'
    : 'Laboratory Services';

  const info = db.prepare(
    `INSERT INTO lab_tests
       (code, name, category, bill_group, section, department_name, sub_group, discipline,
        sample_type, method, result_kind, unit, ref_low, ref_high, ref_text,
        interpretation, low_note, high_note, component_of, sort_order,
        price, tat_hours, active, rate_set_at, rate_set_by, ref_verified_at, ref_verified_by)
     VALUES (?, ?, ?, ?, 'Diagnosis & Services', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1,
             CASE WHEN ? THEN datetime('now') ELSE NULL END,
             CASE WHEN ? THEN ? ELSE NULL END,
             datetime('now'), ?)`
  ).run(
    code, str(req.body.name), category, billGroup, deptName, subGroup, discipline,
    str(req.body.sampleType) || null, str(req.body.method) || null,
    str(req.body.resultKind, 'numeric'), str(req.body.unit) || null,
    refLow, refHigh, str(req.body.refText) || null,
    str(req.body.interpretation) || null, str(req.body.lowNote) || null, str(req.body.highNote) || null,
    str(req.body.componentOf) || null, int(req.body.sortOrder, 0),
    price, int(req.body.tatHours, 24) || 24,
    priced ? 1 : 0, priced ? 1 : 0, req.user.id, req.user.id
  );
  const created = db.prepare('SELECT * FROM lab_tests WHERE id = ?').get(info.lastInsertRowid);
  if (!seesPrices(req.user)) created.price = null;
  res.status(201).json(created);
}));

/* ------------------------------------------------------- health packages
 *
 * A package is two things at once and both have to be written: one sellable
 * line on the catalogue, which is what the counter presses and the patient
 * is billed for, and a membership list, which is what turns that one press
 * into the morning's work at the bench.
 *
 * The nine the system ships with are seed data and are rewritten on every
 * boot. Anything the clinic builds here is its own and is never touched
 * again — which is why a clinic-built package may not take one of the
 * seeded codes.
 */
const SEEDED_PACKAGES = new Set(
  require('../db/diagnostics').PACKAGES.map(([code]) => code)
);

router.get('/packages', wrap((req, res) => {
  const showPrices = seesPrices(req.user);
  const rows = db.prepare(
    `SELECT t.id, t.code, t.name, t.price, t.active, t.ref_text
       FROM lab_tests t WHERE t.bill_group = 'Health packages' ORDER BY t.price`).all();
  const members = db.prepare(
    `SELECT i.package_code, i.test_code, t.name, t.price, t.active
       FROM lab_package_items i LEFT JOIN lab_tests t ON t.code = i.test_code
      ORDER BY i.package_code, i.sort_order`).all();

  res.json(rows.map((p) => {
    const mine = members.filter((m) => m.package_code === p.code);
    const apart = Math.round(mine.reduce((t, m) => t + (m.price || 0), 0) * 100) / 100;
    return {
      ...p,
      price: showPrices ? p.price : null,
      seeded: SEEDED_PACKAGES.has(p.code),
      members: mine.map((m) => ({ code: m.test_code, name: m.name, price: showPrices ? m.price : null })),
      /*
       * What the tests come to bought one at a time, beside what the package
       * sells for. A package priced above its own contents is one a patient
       * can beat by asking for the tests separately, and the clinic should
       * be able to see that without adding it up by hand.
       */
      apart: showPrices ? apart : null,
      saving: showPrices ? Math.round((apart - p.price) * 100) / 100 : null,
    };
  }));
}));

/** The tests a package can be built from: anything the clinic actually offers. */
router.get('/packages/choices', wrap((req, res) => {
  const showPrices = seesPrices(req.user);
  const rows = db.prepare(
    `SELECT code, name, price, bill_group FROM lab_tests
      WHERE active = 1 AND bill_group != 'Health packages' AND price > 0
      ORDER BY bill_group, sort_order, name`).all();
  res.json(showPrices ? rows : rows.map((r) => ({ ...r, price: null })));
}));

function writePackage(code, body, res, userId = null) {
  const name = str(body.name);
  if (!name) throw badRequest('A package needs a name.');
  const members = Array.isArray(body.members) ? [...new Set(body.members.map((m) => str(m)).filter(Boolean))] : [];
  if (!members.length) throw badRequest('A package with no tests in it is not a package.');

  const found = members.map((m) => db.prepare(
    'SELECT code, name FROM lab_tests WHERE code = ? AND active = 1').get(m));
  const missing = members.filter((m, i) => !found[i]);
  if (missing.length) {
    throw badRequest(`These are not tests the clinic offers: ${missing.join(', ')}`);
  }

  const price = num(body.price, 0);
  if (price <= 0) throw badRequest('A package needs a price.');
  const strapline = str(body.strapline) || 'Booked as one package';
  const refText = `${strapline}. Covers: ${found.map((f) => f.name).join(', ')}. Reported as one package.`;

  db.transaction(() => {
    const existing = db.prepare('SELECT id FROM lab_tests WHERE code = ?').get(code);
    if (existing) {
      db.prepare(
        `UPDATE lab_tests
            SET name = ?, price = ?, ref_text = ?, result_kind = 'descriptive',
                discipline = 'Clinical Biochemistry', active = 1,
                rate_set_at = datetime('now'), rate_set_by = ?
          WHERE id = ?`
      ).run(name, price, refText, userId || null, existing.id);
    } else {
      db.prepare(
        `INSERT INTO lab_tests (code, name, category, bill_group, sample_type, price, tat_hours, ref_text,
                                result_kind, discipline, active, rate_set_at, rate_set_by)
         VALUES (?, ?, 'lab', 'Health packages', 'As per the tests covered', ?, 12, ?,
                 'descriptive', 'Clinical Biochemistry', 1, datetime('now'), ?)`
      ).run(code, name, price, refText, userId || null);
    }

    db.prepare('DELETE FROM lab_package_items WHERE package_code = ?').run(code);
    const add = db.prepare(
      'INSERT INTO lab_package_items (package_code, test_code, sort_order) VALUES (?, ?, ?)');
    members.forEach((m, i) => add.run(code, m, i + 1));
  })();

  res.status(201).json(db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code));
}

router.post('/packages', adminOnly, wrap((req, res) => {
  required(req.body, ['name', 'members']);
  /*
   * The code is generated rather than asked for. Nobody at a counter should
   * have to invent a unique key, and a clash with one of the seeded packages
   * would see the clinic's own work overwritten on the next restart.
   */
  const base = 'PKG-' + (str(req.body.name).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'NEW');
  let code = base;
  let n = 2;
  while (SEEDED_PACKAGES.has(code) || db.prepare('SELECT 1 FROM lab_tests WHERE code = ?').get(code)) {
    code = `${base.slice(0, 12)}${n}`;
    n += 1;
  }
  audit.log(req, 'package_add', 'package', null, { code, name: str(req.body.name) });
  writePackage(code, req.body, res, req.user.id);
}));

router.patch('/packages/:code', adminOnly, wrap((req, res) => {
  const code = str(req.params.code).toUpperCase();
  const existing = db.prepare(
    "SELECT * FROM lab_tests WHERE code = ? AND bill_group = 'Health packages'").get(code);
  if (!existing) throw notFound('No such package.');
  /*
   * A seeded package's contents are rewritten from the shipped list on every
   * boot, so editing them here would last until the next restart and then
   * quietly revert. Its price is the clinic's and is edited on the rate card
   * like any other.
   */
  if (SEEDED_PACKAGES.has(code)) {
    throw badRequest('This package ships with the system; its contents are fixed. '
      + 'Its price can be changed on the rate card, or build your own package beside it.');
  }
  audit.log(req, 'package_edit', 'package', existing.id, { code });
  writePackage(code, { ...req.body, name: str(req.body.name) || existing.name }, res, req.user.id);
}));

router.delete('/packages/:code', adminOnly, wrap((req, res) => {
  const code = str(req.params.code).toUpperCase();
  const existing = db.prepare(
    "SELECT * FROM lab_tests WHERE code = ? AND bill_group = 'Health packages'").get(code);
  if (!existing) throw notFound('No such package.');
  if (SEEDED_PACKAGES.has(code)) throw badRequest('This package ships with the system.');
  /*
   * Switched off rather than deleted, like everything else on the catalogue:
   * a bill raised for it last month still names it.
   */
  db.prepare('UPDATE lab_tests SET active = 0 WHERE code = ?').run(code);
  audit.log(req, 'package_retire', 'package', existing.id, { code });
  res.json({ ok: true });
}));

router.get('/icd', wrap((req, res) => {
  const q = str(req.query.q, '');
  res.json(db.prepare(
    `SELECT * FROM icd_codes WHERE code LIKE ? OR title LIKE ? ORDER BY code LIMIT 40`
  ).all(`%${q}%`, `%${q}%`));
}));

router.get('/assistance-programs', wrap((_req, res) => {
  res.json(db.prepare('SELECT * FROM assistance_programs WHERE active = 1 ORDER BY coverage_pct DESC').all());
}));

router.get('/sliding-scale', wrap((_req, res) => {
  res.json({
    bands: db.prepare('SELECT * FROM sliding_scale_bands WHERE active = 1 ORDER BY fpl_min').all(),
    povertyGuidelines: db.prepare('SELECT * FROM poverty_guidelines ORDER BY household_size').all(),
  });
}));

module.exports = router;
