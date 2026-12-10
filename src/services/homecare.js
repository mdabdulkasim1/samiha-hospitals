'use strict';
/**
 * Homecare visits — doctor home visits, home nursing care, lab home sample
 * collection, and physiotherapy/follow-ups booked at the desk or on WhatsApp.
 */
const { db } = require('../db');
const config = require('../config');
const { generate } = require('../lib/ids');
const { notFound, badRequest, conflict } = require('../lib/http');
const billing = require('./billing');
const scheduling = require('./scheduling');
const branches = require('./branches');

const DEFAULT_HC_DAYS = [0, 1, 2, 3, 4, 5]; // Sun–Fri (Saturday off)
const DEFAULT_HC_START = '16:00';
const DEFAULT_HC_END = '18:00';
const DEFAULT_HC_SLOT_MINUTES = 30;
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
};
const toHHMM = (mins) => `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

function parseHomecareDays(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return [...DEFAULT_HC_DAYS];
  const nums = String(raw)
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return [...new Set(nums)].sort((a, b) => a - b);
}

function normalizeTimeTo24h(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  let m = s.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (m) return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
  m = s.match(/^(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(AM|PM)$/i);
  if (m) {
    let h = Number(m[1]);
    const mins = Number(m[2] || 0);
    const ap = m[3].toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  return null;
}

function formatDaysLabel(days) {
  if (!days || !days.length) return 'No days configured';
  const set = new Set(days);
  const off = [0, 1, 2, 3, 4, 5, 6].filter((d) => !set.has(d));
  if (days.length === 6 && off.length === 1) return `All days except ${DAY_LONG[off[0]]}`;
  if (days.length === 5 && off.includes(0) && off.includes(6)) return 'Mon–Fri (Sat & Sun off)';
  return days.map((d) => DAY_SHORT[d]).join(', ');
}

function compactTime(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return { text: m ? `${hh}:${String(m).padStart(2, '0')}` : String(hh), ap };
}

function compactRange(start24, end24) {
  const s = compactTime(start24);
  const e = compactTime(end24);
  return s.ap === e.ap ? `${s.text}-${e.text} ${e.ap}` : `${s.text} ${s.ap}-${e.text} ${e.ap}`;
}

function getScheduleRows(doctorId) {
  ensureTable();
  return db.prepare(
    `SELECT weekday, start_time, end_time FROM homecare_doctor_schedules
      WHERE doctor_id = ? AND active = 1
      ORDER BY weekday, start_time`
  ).all(doctorId);
}

function hydrateDoctorRow(row, hcSvc = null) {
  if (!row) return null;
  const schedRows = getScheduleRows(row.id);
  const weekly = [[], [], [], [], [], [], []];

  if (schedRows.length) {
    for (const r of schedRows) {
      const wd = Number(r.weekday);
      if (wd >= 0 && wd <= 6 && /^\d{2}:\d{2}$/.test(r.start_time) && /^\d{2}:\d{2}$/.test(r.end_time)) {
        weekly[wd].push({
          weekday: wd,
          start_time: r.start_time,
          end_time: r.end_time,
          label: `${scheduling.to12h(r.start_time)} – ${scheduling.to12h(r.end_time)}`,
          shortLabel: compactRange(r.start_time, r.end_time),
        });
      }
    }
  } else {
    const legacyDays = parseHomecareDays(row.homecare_days);
    const legacyStart = /^\d{2}:\d{2}$/.test(String(row.homecare_start || '')) ? row.homecare_start : DEFAULT_HC_START;
    const legacyEnd = /^\d{2}:\d{2}$/.test(String(row.homecare_end || '')) ? row.homecare_end : DEFAULT_HC_END;
    for (const wd of legacyDays) {
      weekly[wd].push({
        weekday: wd,
        start_time: legacyStart,
        end_time: legacyEnd,
        label: `${scheduling.to12h(legacyStart)} – ${scheduling.to12h(legacyEnd)}`,
        shortLabel: compactRange(legacyStart, legacyEnd),
      });
    }
  }

  const hcDays = [];
  const groups = new Map();
  for (let wd = 0; wd <= 6; wd += 1) {
    if (!weekly[wd].length) continue;
    hcDays.push(wd);
    const key = weekly[wd].map((w) => w.label).join(' & ');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(wd);
  }

  const allWindows = hcDays.flatMap((wd) => weekly[wd]);
  const hcStart = allWindows.length ? allWindows[0].start_time : (row.homecare_start || DEFAULT_HC_START);
  const hcEnd = allWindows.length ? allWindows[0].end_time : (row.homecare_end || DEFAULT_HC_END);
  const hcSlotMinutes = Math.max(10, Math.min(120, Number(row.homecare_slot_minutes) || DEFAULT_HC_SLOT_MINUTES));
  const fee = Number((hcSvc && hcSvc.price) || row.consult_fee || 400);

  const daysText = formatDaysLabel(hcDays);
  let hoursText = [...groups.keys()].join(' / ') || `${scheduling.to12h(hcStart)} – ${scheduling.to12h(hcEnd)}`;
  let scheduleLabel;
  if (groups.size <= 1) {
    scheduleLabel = `${daysText} · ${hoursText}`;
  } else {
    scheduleLabel = [...groups.entries()]
      .map(([winText, wds]) => `${formatDaysLabel(wds)}: ${winText}`)
      .join(' | ');
    hoursText = 'Varies by day';
  }

  return {
    ...row,
    weekly,
    hc_days: hcDays,
    hc_start: hcStart,
    hc_end: hcEnd,
    hc_slot_minutes: hcSlotMinutes,
    hc_fee: fee,
    days_label: daysText,
    hours_label: hoursText,
    schedule_label: scheduleLabel,
  };
}

function homecareDoctors() {
  const hcSvc = db.prepare("SELECT id, name, price FROM services WHERE code = 'HC-DOC' AND active = 1 LIMIT 1").get();
  const rows = db.prepare(
    `SELECT u.id, u.name, u.phone, d.code AS dept_code, d.name AS dept_name,
            dp.qualification, dp.specialization, dp.consult_fee, dp.slot_minutes,
            dp.homecare_enabled, dp.homecare_days, dp.homecare_start, dp.homecare_end, dp.homecare_slot_minutes
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.role = 'doctor' AND u.active = 1
        AND (COALESCE(dp.homecare_enabled, 0) = 1 OR d.code = 'HMC')
      ORDER BY CASE WHEN COALESCE(dp.homecare_enabled, 0) = 1 THEN 0 ELSE 1 END, u.name`
  ).all();
  return { hcSvc, doctors: rows.map((r) => hydrateDoctorRow(r, hcSvc)) };
}

function getHomecareDoctor(doctorId) {
  if (!doctorId) return null;
  const row = db.prepare(
    `SELECT u.id, u.name, u.phone, d.code AS dept_code, d.name AS dept_name,
            dp.qualification, dp.specialization, dp.consult_fee, dp.slot_minutes,
            dp.homecare_enabled, dp.homecare_days, dp.homecare_start, dp.homecare_end, dp.homecare_slot_minutes
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.id = ? AND u.role = 'doctor' AND u.active = 1
        AND (COALESCE(dp.homecare_enabled, 0) = 1 OR d.code = 'HMC')`
  ).get(doctorId);
  if (!row) return null;
  const hcSvc = db.prepare("SELECT id, name, price FROM services WHERE code = 'HC-DOC' AND active = 1 LIMIT 1").get();
  return hydrateDoctorRow(row, hcSvc);
}

function availableWindowsForDoctor(doctorId, dateStr, { ignoreLeadBuffer = false } = {}) {
  const doc = getHomecareDoctor(doctorId);
  if (!doc) return { doctor: null, reason: 'not_homecare_doctor', windows: [], slots: [] };
  if (scheduling.isOnLeave(doctorId, dateStr)) return { doctor: doc, reason: 'on_leave', windows: [], slots: [] };

  const weekday = scheduling.parseDateKey(dateStr).getDay();
  const dayWins = (doc.weekly && doc.weekly[weekday]) || [];
  if (!dayWins.length) {
    return { doctor: doc, reason: weekday === 6 ? 'saturday_off' : 'day_off', windows: [], slots: [] };
  }

  const now = scheduling.getClinicNow();
  const isToday = scheduling.dateKey(now) === dateStr;
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const windows = [];
  for (const w of dayWins) {
    if (isToday && !ignoreLeadBuffer && toMinutes(w.end_time) <= nowMins + 15) continue;
    windows.push(w);
  }
  return { doctor: doc, reason: null, windows, slots: windows.map((w) => w.start_time) };
}

function availableSlotsForDoctor(doctorId, dateStr, opts = {}) {
  return availableWindowsForDoctor(doctorId, dateStr, opts);
}

function nextHomecareDates(doctorId, count = 7, horizonDays = 21) {
  const doc = getHomecareDoctor(doctorId);
  if (!doc) return [];
  const out = [];
  const today = scheduling.getClinicNow();
  for (let i = 0; i < horizonDays && out.length < count; i += 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const key = scheduling.dateKey(d);
    const { windows } = availableWindowsForDoctor(doctorId, key);
    if (windows.length) {
      out.push({
        date: key,
        label: scheduling.humanDate(key),
        windows,
        slots: windows.map((w) => w.start_time),
        hours: windows.map((w) => w.label).join(', '),
      });
    }
  }
  return out;
}

function parseWindowRange(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const parts = s.split(/\s*[–—-]\s*/);
  if (parts.length === 2) {
    const a = normalizeTimeTo24h(parts[0]);
    const b = normalizeTimeTo24h(parts[1]);
    if (a && b && a < b) return { start: a, end: b };
  }
  const single = normalizeTimeTo24h(s);
  return single ? { start: single, end: null } : null;
}

function validateDoctorHomecareSchedule({ serviceType, assignedStaffId, scheduledDate, timeSlot }) {
  if (!assignedStaffId || serviceType !== 'doctor_visit') return;
  const doc = getHomecareDoctor(assignedStaffId);
  if (!doc) return;

  const avail = availableWindowsForDoctor(assignedStaffId, scheduledDate, { ignoreLeadBuffer: true });
  if (avail.reason === 'on_leave') {
    throw badRequest(`${doc.name} is on leave on ${scheduling.humanDate(scheduledDate)}.`);
  }
  if (avail.reason === 'saturday_off' || avail.reason === 'day_off') {
    throw badRequest(`${doc.name} is not available for Homecare on ${scheduling.humanDate(scheduledDate)} (${doc.schedule_label}).`);
  }

  const parsed = parseWindowRange(timeSlot);
  if (parsed) {
    const reqStart = toMinutes(parsed.start);
    const reqEnd = parsed.end ? toMinutes(parsed.end) : null;
    const matchesWindow = avail.windows.some((w) => {
      const ws = toMinutes(w.start_time);
      const we = toMinutes(w.end_time);
      return reqEnd !== null ? (reqStart >= ws && reqEnd <= we) : (reqStart >= ws && reqStart < we);
    });
    if (!matchesWindow) {
      throw badRequest(`${doc.name} Homecare timings on ${scheduling.humanDate(scheduledDate)}: ${avail.windows.map((w) => w.label).join(', ')}.`);
    }
  }
}

function setDoctorSchedule(doctorId, { homecareEnabled, windows = [], homecareDays, homecareStart, homecareEnd, homecareSlotMinutes, capOpdBeforeHomecare } = {}) {
  ensureTable();
  const enabled = Boolean(homecareEnabled);
  let normalized = [];

  if (Array.isArray(windows) && windows.length) {
    for (const w of windows) {
      const wd = Number(w.weekday);
      const st = String(w.start_time || w.start || '').trim();
      const en = String(w.end_time || w.end || '').trim();
      if (!Number.isInteger(wd) || wd < 0 || wd > 6) throw badRequest('Invalid weekday (0–6).');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(st) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(en)) {
        throw badRequest('Homecare timings must be in HH:MM format.');
      }
      if (st >= en) throw badRequest(`${DAY_LONG[wd]}: end time (${en}) must be after start time (${st}).`);
      normalized.push({ weekday: wd, start_time: st, end_time: en });
    }
  } else if (homecareDays !== undefined || homecareStart || homecareEnd) {
    const start = String(homecareStart || DEFAULT_HC_START).trim();
    const end = String(homecareEnd || DEFAULT_HC_END).trim();
    if (enabled && (start >= end || !/^([01]\d|2[0-3]):[0-5]\d$/.test(start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(end))) {
      throw badRequest('Homecare end time must be after start time.');
    }
    const daysArr = Array.isArray(homecareDays) ? homecareDays.map(Number) : parseHomecareDays(homecareDays);
    for (const wd of [...new Set(daysArr)].filter((n) => n >= 0 && n <= 6).sort((a, b) => a - b)) {
      normalized.push({ weekday: wd, start_time: start, end_time: end });
    }
  }

  if (enabled && !normalized.length) {
    throw badRequest('Add at least one day and timing window for Homecare.');
  }

  // Deduplicate exact matches and verify no overlapping windows within the same day
  const byDay = [[], [], [], [], [], [], []];
  for (const w of normalized) byDay[w.weekday].push(w);
  const cleanRows = [];
  for (let wd = 0; wd <= 6; wd += 1) {
    byDay[wd].sort((a, b) => a.start_time.localeCompare(b.start_time));
    let prevEnd = null;
    for (const w of byDay[wd]) {
      if (prevEnd && w.start_time < prevEnd) {
        throw badRequest(`${DAY_LONG[wd]} has overlapping Homecare windows (${w.start_time} < ${prevEnd}).`);
      }
      prevEnd = w.end_time;
      cleanRows.push(w);
    }
  }

  const activeDays = [...new Set(cleanRows.map((r) => r.weekday))].sort((a, b) => a - b);
  const firstWin = cleanRows[0] || { start_time: DEFAULT_HC_START, end_time: DEFAULT_HC_END };
  const slotMins = Math.max(10, Math.min(120, Number(homecareSlotMinutes) || DEFAULT_HC_SLOT_MINUTES));

  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO doctor_profiles (user_id) VALUES (?)').run(doctorId);
    db.prepare(
      `UPDATE doctor_profiles
          SET homecare_enabled = ?,
              homecare_days = ?,
              homecare_start = ?,
              homecare_end = ?,
              homecare_slot_minutes = ?
        WHERE user_id = ?`
    ).run(
      enabled ? 1 : 0,
      activeDays.length ? activeDays.join(',') : '0,1,2,3,4,5',
      firstWin.start_time,
      firstWin.end_time,
      slotMins,
      doctorId
    );

    db.prepare('DELETE FROM homecare_doctor_schedules WHERE doctor_id = ?').run(doctorId);
    const ins = db.prepare(
      'INSERT INTO homecare_doctor_schedules (doctor_id, weekday, start_time, end_time, active) VALUES (?, ?, ?, ?, 1)'
    );
    for (const w of cleanRows) ins.run(doctorId, w.weekday, w.start_time, w.end_time);

    if (enabled && capOpdBeforeHomecare && cleanRows.length) {
      const earliest = cleanRows.reduce((min, r) => (r.start_time < min ? r.start_time : min), cleanRows[0].start_time);
      db.prepare(
        `UPDATE doctor_availability
            SET end_time = ?
          WHERE doctor_id = ? AND avail_date >= date('now') AND end_time > ?`
      ).run(earliest, doctorId, earliest);
    }
  })();

  return getHomecareDoctor(doctorId);
}

const SERVICE_TYPES = [
  { value: 'doctor_visit', label: 'Doctor Home Visit', serviceCode: 'HC-DOC' },
  { value: 'nursing_care', label: 'Nurse Care (Injection / Dressing)', serviceCode: 'HC-NURSE' },
  { value: 'sample_collection', label: 'Lab Home Sample Collection', serviceCode: 'HC-LAB' },
  { value: 'physiotherapy', label: 'Physiotherapy / Follow-up', serviceCode: 'HC-PHYS' },
  { value: 'follow_up', label: 'Catheter / Wound / IV Care', serviceCode: 'HC-PROC' },
];

const SERVICE_BY_VALUE = new Map(SERVICE_TYPES.map((s) => [s.value, s]));
const STATUSES = ['requested', 'scheduled', 'dispatched', 'in_progress', 'completed', 'cancelled'];

let tableEnsured = false;
function ensureTable() {
  if (tableEnsured) return;
  if (config.dbEngine === 'mysql') {
    db.exec(`CREATE TABLE IF NOT EXISTS \`homecare_visits\` (
      \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`hc_no\` VARCHAR(64) NOT NULL UNIQUE,
      \`patient_id\` INT NULL,
      \`patient_name\` VARCHAR(255) NOT NULL,
      \`contact_phone\` VARCHAR(50) NOT NULL,
      \`service_type\` VARCHAR(64) NOT NULL DEFAULT 'doctor_visit',
      \`service_id\` INT NULL,
      \`assigned_staff_id\` INT NULL,
      \`scheduled_date\` DATE NOT NULL,
      \`time_slot\` VARCHAR(64) NULL,
      \`address\` TEXT NOT NULL,
      \`landmark\` VARCHAR(255) NULL,
      \`notes\` TEXT NULL,
      \`visit_summary\` TEXT NULL,
      \`vitals_id\` INT NULL,
      \`invoice_id\` INT NULL,
      \`source\` VARCHAR(32) NOT NULL DEFAULT 'desk',
      \`status\` VARCHAR(32) NOT NULL DEFAULT 'requested',
      \`dispatched_at\` DATETIME NULL,
      \`completed_at\` DATETIME NULL,
      \`cancel_reason\` TEXT NULL,
      \`branch_id\` INT NULL,
      \`created_by\` INT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    db.exec(`CREATE TABLE IF NOT EXISTS \`homecare_doctor_schedules\` (
      \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`doctor_id\` INT NOT NULL,
      \`weekday\` TINYINT NOT NULL,
      \`start_time\` VARCHAR(10) NOT NULL,
      \`end_time\` VARCHAR(10) NOT NULL,
      \`active\` TINYINT(1) NOT NULL DEFAULT 1,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  tableEnsured = true;
}

const SELECT = `
  SELECT h.*,
         p.uhid, p.age_years, p.gender, p.allergies,
         u.name AS assigned_staff_name, u.role AS assigned_staff_role, u.phone AS assigned_staff_phone,
         d.name AS assigned_dept_name,
         s.name AS service_name, s.price AS service_price,
         inv.invoice_no, inv.status AS invoice_status, inv.net AS invoice_net, inv.balance AS invoice_balance,
         cb.name AS created_by_name
    FROM homecare_visits h
    LEFT JOIN patients p ON p.id = h.patient_id
    LEFT JOIN users u ON u.id = h.assigned_staff_id
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN services s ON s.id = h.service_id
    LEFT JOIN invoices inv ON inv.id = h.invoice_id
    LEFT JOIN users cb ON cb.id = h.created_by`;

function getById(id) {
  ensureTable();
  const row = db.prepare(`${SELECT} WHERE h.id = ?`).get(id);
  if (!row) throw notFound('Homecare booking not found');
  return row;
}

function defaultServiceId(serviceType) {
  const meta = SERVICE_BY_VALUE.get(serviceType);
  if (!meta) return null;
  const row = db.prepare('SELECT id FROM services WHERE code = ? AND active = 1').get(meta.serviceCode);
  return row ? row.id : null;
}

/**
 * Find an existing patient matching the WhatsApp/contact phone and name, or
 * register a minimal patient record so vitals, prescriptions and billing work.
 */
function resolveOrCreatePatient({ patientId, patientName, contactPhone, address, age = null, gender = null }) {
  if (patientId) {
    const p = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
    if (!p) throw notFound('Patient not found');
    if (address && (!p.address || !String(p.address).trim())) {
      db.prepare('UPDATE patients SET address = ? WHERE id = ?').run(String(address).trim(), p.id);
    }
    return p;
  }

  const cleanName = String(patientName || '').trim();
  const parts = cleanName.split(/\s+/);
  const firstName = parts[0] || 'Patient';
  const lastName = parts.slice(1).join(' ') || null;
  const digits = String(contactPhone || '').replace(/[^\d]/g, '');
  const last10 = digits.slice(-10);

  if (last10.length >= 7) {
    const existing = db.prepare(
      `SELECT * FROM patients
        WHERE (whatsapp = ? OR phone = ? OR whatsapp LIKE ? OR phone LIKE ?)
          AND LOWER(first_name) = LOWER(?)
        ORDER BY id DESC LIMIT 1`
    ).get(digits, digits, `%${last10}`, `%${last10}`, firstName);
    if (existing) {
      if (address && (!existing.address || !String(existing.address).trim())) {
        db.prepare('UPDATE patients SET address = ? WHERE id = ?').run(String(address).trim(), existing.id);
      }
      return existing;
    }
  }

  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const uhid = generate('uhid');
  const info = db.prepare(
    `INSERT INTO patients
       (uhid, first_name, last_name, phone, whatsapp, address, age_years, gender, stage, active,
        is_uninsured, consent_treatment, consent_privacy, consent_contact, consent_signed_at,
        consent_signed_by, registered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'registered', 1, 1, 1, 1, 1, ?, ?, ?)`
  ).run(
    uhid,
    firstName,
    lastName,
    String(contactPhone || '').trim(),
    digits || null,
    address ? String(address).trim() : null,
    age || null,
    gender || null,
    now,
    cleanName || firstName,
    now
  );
  return db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid);
}

function list({ date, from, to, status, staffId, q, branchSql = '' } = {}) {
  ensureTable();
  const clauses = ['1=1'];
  const params = [];
  if (date) {
    clauses.push('date(h.scheduled_date) = date(?)');
    params.push(date);
  } else {
    if (from) { clauses.push('date(h.scheduled_date) >= date(?)'); params.push(from); }
    if (to) { clauses.push('date(h.scheduled_date) <= date(?)'); params.push(to); }
  }
  if (status) {
    clauses.push('h.status = ?');
    params.push(status);
  }
  if (staffId) {
    clauses.push('h.assigned_staff_id = ?');
    params.push(staffId);
  }
  if (q) {
    clauses.push('(h.hc_no LIKE ? OR h.patient_name LIKE ? OR h.contact_phone LIKE ? OR h.address LIKE ? OR p.uhid LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like);
  }
  const where = `WHERE ${clauses.join(' AND ')}${branchSql}`;
  const rows = db.prepare(
    `${SELECT} ${where} ORDER BY date(h.scheduled_date) ASC, h.id DESC LIMIT 300`
  ).all(...params);

  const summary = {
    total: rows.length,
    requested: rows.filter((r) => r.status === 'requested').length,
    active: rows.filter((r) => ['scheduled', 'dispatched', 'in_progress'].includes(r.status)).length,
    completed: rows.filter((r) => r.status === 'completed').length,
    unbilled: rows.filter((r) => r.status !== 'cancelled' && !r.invoice_id).length,
  };
  return { rows, summary };
}

function createRequest({
  patientId = null,
  patientName,
  contactPhone,
  serviceType = 'doctor_visit',
  serviceId = null,
  assignedStaffId = null,
  scheduledDate,
  timeSlot = '',
  address,
  landmark = '',
  notes = '',
  source = 'desk',
  createdBy = null,
  branchId = null,
  age = null,
  gender = null,
}) {
  ensureTable();
  if (!SERVICE_BY_VALUE.has(serviceType)) {
    throw badRequest('Invalid homecare service type.');
  }
  const cleanAddress = String(address || '').trim();
  if (cleanAddress.length < 5) throw badRequest('Please enter the patient home address.');
  const cleanDate = String(scheduledDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) throw badRequest('Give scheduled date as YYYY-MM-DD.');

  const patient = resolveOrCreatePatient({
    patientId, patientName, contactPhone, address: cleanAddress, age, gender,
  });
  const finalName = String(patientName || '').trim()
    || `${patient.first_name} ${patient.last_name || ''}`.trim();
  const finalPhone = String(contactPhone || '').trim() || patient.phone || patient.whatsapp || '';
  if (!finalName || !finalPhone) throw badRequest('Patient name and contact phone are required.');

  const resolvedServiceId = serviceId || defaultServiceId(serviceType);
  validateDoctorHomecareSchedule({
    serviceType,
    assignedStaffId: assignedStaffId || null,
    scheduledDate: cleanDate,
    timeSlot: String(timeSlot || '').trim(),
  });
  const status = assignedStaffId ? 'scheduled' : 'requested';
  const hcNo = generate('homecare');

  const defaultBr = branches.defaultBranch();
  const resolvedBranchId = branchId
    || branches.current()
    || (patient && patient.branch_id)
    || (defaultBr && defaultBr.id)
    || null;

  const info = db.prepare(
    `INSERT INTO homecare_visits
       (hc_no, patient_id, patient_name, contact_phone, service_type, service_id,
        assigned_staff_id, scheduled_date, time_slot, address, landmark, notes,
        source, status, branch_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    hcNo,
    patient.id,
    finalName,
    finalPhone,
    serviceType,
    resolvedServiceId,
    assignedStaffId || null,
    cleanDate,
    String(timeSlot || '').trim() || null,
    cleanAddress,
    String(landmark || '').trim() || null,
    String(notes || '').trim() || null,
    source === 'whatsapp' ? 'whatsapp' : 'desk',
    status,
    resolvedBranchId,
    createdBy || null
  );

  return getById(info.lastInsertRowid);
}

function updateVisit(id, patch = {}) {
  const cur = getById(id);
  if (cur.status === 'cancelled' && patch.status && patch.status !== 'cancelled') {
    throw conflict('Cancelled homecare visits cannot be reopened.');
  }

  const nextServiceType = patch.serviceType !== undefined ? patch.serviceType : cur.service_type;
  if (!SERVICE_BY_VALUE.has(nextServiceType)) throw badRequest('Invalid homecare service type.');

  const nextStaffId = patch.assignedStaffId !== undefined
    ? (patch.assignedStaffId || null) : cur.assigned_staff_id;
  const nextDate = patch.scheduledDate !== undefined ? patch.scheduledDate : cur.scheduled_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(nextDate))) throw badRequest('Give scheduled date as YYYY-MM-DD.');

  let nextStatus = patch.status !== undefined ? patch.status : cur.status;
  if (!STATUSES.includes(nextStatus)) throw badRequest('Invalid status.');
  if (patch.status === undefined && patch.assignedStaffId && cur.status === 'requested') {
    nextStatus = 'scheduled';
  }
  const nextTimeSlot = patch.timeSlot !== undefined ? (String(patch.timeSlot || '').trim() || null) : cur.time_slot;
  const scheduleTouched =
    patch.assignedStaffId !== undefined ||
    patch.scheduledDate !== undefined ||
    patch.timeSlot !== undefined ||
    patch.serviceType !== undefined;
  if (scheduleTouched && nextStatus !== 'cancelled' && nextStatus !== 'completed') {
    validateDoctorHomecareSchedule({
      serviceType: nextServiceType,
      assignedStaffId: nextStaffId,
      scheduledDate: nextDate,
      timeSlot: nextTimeSlot,
      excludeVisitId: id,
    });
  }

  const nextServiceId = patch.serviceId !== undefined
    ? (patch.serviceId || null)
    : (patch.serviceType && patch.serviceType !== cur.service_type
      ? defaultServiceId(nextServiceType) : cur.service_id);

  const address = patch.address !== undefined ? String(patch.address || '').trim() : cur.address;
  if (address.length < 5) throw badRequest('Please enter the patient home address.');

  const setDispatched = nextStatus === 'dispatched' && !cur.dispatched_at;
  const setCompleted = nextStatus === 'completed' && !cur.completed_at;

  db.prepare(
    `UPDATE homecare_visits
        SET service_type = ?,
            service_id = ?,
            assigned_staff_id = ?,
            scheduled_date = ?,
            time_slot = ?,
            address = ?,
            landmark = ?,
            notes = ?,
            visit_summary = ?,
            status = ?,
            cancel_reason = ?,
            dispatched_at = CASE WHEN ? = 1 THEN datetime('now') ELSE dispatched_at END,
            completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE completed_at END
      WHERE id = ?`
  ).run(
    nextServiceType,
    nextServiceId,
    nextStaffId,
    nextDate,
    patch.timeSlot !== undefined ? (String(patch.timeSlot || '').trim() || null) : cur.time_slot,
    address,
    patch.landmark !== undefined ? (String(patch.landmark || '').trim() || null) : cur.landmark,
    patch.notes !== undefined ? (String(patch.notes || '').trim() || null) : cur.notes,
    patch.visitSummary !== undefined ? (String(patch.visitSummary || '').trim() || null) : cur.visit_summary,
    nextStatus,
    patch.cancelReason !== undefined ? (String(patch.cancelReason || '').trim() || null) : cur.cancel_reason,
    setDispatched ? 1 : 0,
    setCompleted ? 1 : 0,
    id
  );

  return getById(id);
}

function recordVitals(id, v = {}, userId = null) {
  const cur = getById(id);
  if (!cur.patient_id) throw badRequest('Link or register a patient before recording vitals.');

  const height = Number(v.heightCm) > 0 ? Number(v.heightCm) : null;
  const weight = Number(v.weightKg) > 0 ? Number(v.weightKg) : null;
  const bmi = height && weight ? Math.round((weight / ((height / 100) ** 2)) * 10) / 10 : null;
  const numOrNull = (val) => (val === undefined || val === null || val === '' ? null : Number(val));
  const intOrNull = (val) => (val === undefined || val === null || val === '' ? null : Math.trunc(Number(val)));

  const info = db.prepare(
    `INSERT INTO vitals (patient_id, height_cm, weight_kg, bmi, temp_c, pulse, resp_rate,
                         bp_systolic, bp_diastolic, spo2, blood_sugar, pain_score, purpose, notes, recorded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    cur.patient_id,
    height,
    weight,
    bmi,
    numOrNull(v.tempC),
    intOrNull(v.pulse),
    intOrNull(v.respRate),
    intOrNull(v.bpSystolic),
    intOrNull(v.bpDiastolic),
    intOrNull(v.spo2),
    numOrNull(v.bloodSugar),
    intOrNull(v.painScore),
    `Homecare visit (${cur.hc_no})`,
    v.notes ? String(v.notes).trim() : null,
    userId || null
  );

  db.prepare(
    `UPDATE homecare_visits
        SET vitals_id = ?,
            visit_summary = COALESCE(?, visit_summary)
      WHERE id = ?`
  ).run(info.lastInsertRowid, v.visitSummary ? String(v.visitSummary).trim() : null, id);

  return getById(id);
}

function createBill(id, { serviceId = null, extraDescription = '', extraAmount = 0, createdBy = null } = {}) {
  const cur = getById(id);
  if (cur.status === 'cancelled') throw conflict('Cannot bill a cancelled homecare visit.');
  if (cur.invoice_id) return { visit: cur, invoice: billing.fullInvoice(cur.invoice_id) };
  if (!cur.patient_id) throw badRequest('Patient record is required to create an invoice.');

  const sid = serviceId || cur.service_id || defaultServiceId(cur.service_type);
  const svc = sid ? db.prepare('SELECT * FROM services WHERE id = ?').get(sid) : null;
  if (!svc) throw badRequest('Select a Homecare service to bill.');

  const inv = billing.createInvoice({
    patientId: cur.patient_id,
    kind: 'opd',
    createdBy,
    notes: `Homecare visit ${cur.hc_no}`,
  });

  billing.addItem(inv.id, {
    refType: 'service',
    refId: svc.id,
    description: `${svc.name} (${cur.hc_no})`,
    qty: 1,
    unitPrice: Number(svc.price) || 0,
    taxPct: Number(svc.tax_pct) || 0,
  });

  const extra = Number(extraAmount) || 0;
  if (extra > 0) {
    billing.addItem(inv.id, {
      refType: 'manual',
      refId: null,
      description: String(extraDescription || '').trim() || `Homecare visit travel / consumables (${cur.hc_no})`,
      qty: 1,
      unitPrice: extra,
      taxPct: 0,
    });
  }

  db.prepare('UPDATE homecare_visits SET invoice_id = ? WHERE id = ?').run(inv.id, id);
  return { visit: getById(id), invoice: billing.fullInvoice(inv.id) };
}

module.exports = {
  SERVICE_TYPES,
  STATUSES,
  ensureTable,
  list,
  getById,
  createRequest,
  updateVisit,
  recordVitals,
  createBill,
  defaultServiceId,
  homecareDoctors,
  getHomecareDoctor,
  availableWindowsForDoctor,
  availableSlotsForDoctor,
  nextHomecareDates,
  setDoctorSchedule,
  normalizeTimeTo24h,
  parseWindowRange,
};
