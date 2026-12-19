'use strict';
const { db } = require('../db');
const config = require('../config');
const { generate } = require('../lib/ids');
const scheduling = require('./scheduling');
const dutyChart = require('./dutyChart');
const staffAlerts = require('./staffAlerts');
const whatsapp = require('./whatsapp');
const homecare = require('./homecare');
const branches = require('./branches');

/**
 * WhatsApp conversation engine.
 *
 * The shape follows what patients already expect from a hospital line:
 * a numbered main menu, numbered department and doctor lists, then free-text
 * date and time ("25.05.26", "3 pm"), a confirmation summary, and a hand-off
 * to a real person whenever the patient asks or the bot cannot help.
 *
 * Unlike a bot that just takes a request and leaves an agent to sort it out,
 * this one books against live availability: if the time asked for is taken it
 * offers the nearest free slots rather than promising a call back.
 */

const MENU = [
  { key: '1', label: 'Book an appointment', taLabel: 'மருத்துவ முன்பதிவு' },
  { key: '2', label: 'My appointments', taLabel: 'என் பதிவுகள்' },
  { key: '3', label: 'Reschedule or cancel', taLabel: 'மாற்றம் / ரத்து' },
  { key: '4', label: 'Diagnostic report status', taLabel: 'பரிசோதனை முடிவுகள்' },
  { key: '5', label: 'Medicine refill', taLabel: 'மருந்து மறுஆர்டர்' },
  { key: '6', label: 'Feedback or complaint', taLabel: 'கருத்து / புகார்' },
  { key: '7', label: 'Timings, location & services', taLabel: 'நேரம், முகவரி & சேவைகள்' },
  { key: '8', label: 'Talk to our team', taLabel: 'குழுவிடம் பேச' },
  { key: '9', label: 'Book Homecare (home visit)', taLabel: 'ஹோம்கேர் முன்பதிவு (வீட்டு வருகை)' },
  { key: '0', label: 'Change language (English / தமிழ்)', taLabel: 'மொழி மாற்றம் (English / தமிழ்)' },
];

const CAMP_MENU = [
  { key: '1', label: 'Book an appointment', taLabel: 'மருத்துவ முன்பதிவு' },
  { key: '2', label: 'Book for Camp', taLabel: 'முகாம் முன்பதிவு (Book for Camp)' },
  { key: '3', label: 'Reschedule or cancel', taLabel: 'மாற்றம் / ரத்து' },
  { key: '4', label: 'Diagnostic report status', taLabel: 'பரிசோதனை முடிவுகள்' },
  { key: '5', label: 'Medicine refill', taLabel: 'மருந்து மறுஆர்டர்' },
  { key: '6', label: 'My appointments', taLabel: 'என் பதிவுகள்' },
  { key: '7', label: 'Timings, location & services', taLabel: 'நேரம், முகவரி & சேவைகள்' },
  { key: '8', label: 'Talk to our team', taLabel: 'குழுவிடம் பேச' },
  { key: '9', label: 'Book Homecare (home visit)', taLabel: 'ஹோம்கேர் முன்பதிவு (வீட்டு வருகை)' },
  { key: '10', label: 'Feedback or complaint', taLabel: 'கருத்து / புகார்' },
  { key: '0', label: 'Change language (English / தமிழ்)', taLabel: 'மொழி மாற்றம் (English / தமிழ்)' },
];

function isCampBookingEnabled() {
  try {
    const row = db.prepare("SELECT value FROM settings WHERE key = 'whatsapp.campBookingEnabled'").get();
    if (row && row.value !== null && String(row.value).trim() !== '') {
      return ['true', '1', 'yes', 'on'].includes(String(row.value).trim().toLowerCase());
    }
  } catch (_) {}
  return Boolean(config.whatsapp.campBookingEnabled);
}

function activeMenu() {
  return isCampBookingEnabled() ? CAMP_MENU : MENU;
}

const tr = (lang, en, ta) => (lang === 'ta' ? ta : en);

const CLOSING = (lang = 'en') => tr(
  lang,
  `Thank you for choosing *${config.clinic.name}*.\n\nIf you need anything else, message or call us on ${config.clinic.whatsappNumber}. Stay well. 🙏`,
  `*${config.clinic.name}*-ஐத் தேர்வுசெய்ததற்கு நன்றி.\n\nமேலும் உதவிக்கு ${config.clinic.whatsappNumber} என்ற எண்ணில் அழைக்கவும் அல்லது செய்தி அனுப்பவும். நலமுடன் இருங்கள். 🙏`
);

// ------------------------------------------------------------------- session
function expiryStamp() {
  const d = new Date(Date.now() + config.whatsapp.sessionTtlMinutes * 60_000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function isExpired(stamp) {
  if (!stamp) return false;
  const t = new Date(stamp).getTime();
  return !isNaN(t) && t < Date.now();
}

function getSession(waNumber) {
  let row = db.prepare('SELECT * FROM whatsapp_sessions WHERE wa_number = ?').get(waNumber);
  if (!row) {
    db.prepare('INSERT INTO whatsapp_sessions (wa_number, state, context, expires_at) VALUES (?, ?, ?, ?)')
      .run(waNumber, 'idle', '{}', expiryStamp());
    row = db.prepare('SELECT * FROM whatsapp_sessions WHERE wa_number = ?').get(waNumber);
  }
  // A conversation left half-finished resets rather than resuming hours later.
  // An agent hand-off is left alone; a person is dealing with it.
  if (row.expires_at && isExpired(row.expires_at)
      && !['idle', 'agent'].includes(row.state)) {
    row = setState(waNumber, 'idle', {});
  }
  return row;
}

const getLang = (session) => (session && session.preferred_lang === 'ta' ? 'ta' : 'en');

function setLang(waNumber, lang) {
  const code = lang === 'ta' ? 'ta' : 'en';
  db.prepare('UPDATE whatsapp_sessions SET preferred_lang = ? WHERE wa_number = ?').run(code, waNumber);
  return code;
}

function setState(waNumber, state, context) {
  db.prepare(
    `UPDATE whatsapp_sessions
        SET state = ?, context = ?, last_message_at = datetime('now'), expires_at = ?
      WHERE wa_number = ?`
  ).run(state, JSON.stringify(context || {}), expiryStamp(), waNumber);
  return db.prepare('SELECT * FROM whatsapp_sessions WHERE wa_number = ?').get(waNumber);
}

const ctxOf = (session) => { try { return JSON.parse(session.context || '{}'); } catch { return {}; } };

function findPatient(waNumber) {
  const all = findPatients(waNumber);
  return all.length ? all[0] : null;
}

function findPatients(waNumber) {
  const digits = String(waNumber || '').replace(/[^\d]/g, '');
  if (!digits) return [];
  const last10 = digits.slice(-10);
  const with91 = last10.length === 10 ? `91${last10}` : digits;

  try {
    const rows = db.prepare(
      `SELECT id, uhid, first_name, last_name, age_years, gender, phone, whatsapp, stage
         FROM patients
        WHERE (active = 1 OR active = 0 OR active IS NULL)
          AND (
            whatsapp = ? OR whatsapp = ? OR whatsapp = ?
            OR phone = ? OR phone = ? OR phone = ?
            OR phone LIKE ? OR whatsapp LIKE ?
          )
        ORDER BY id DESC`
    ).all(
      digits, with91, last10,
      digits, with91, last10,
      `%${last10}`, `%${last10}`
    );

    let apptPatients = [];
    try {
      apptPatients = db.prepare(
        `SELECT DISTINCT p.id, p.uhid, p.first_name, p.last_name, p.age_years, p.gender, p.phone, p.whatsapp, p.stage
           FROM appointments a
           JOIN patients p ON p.id = a.patient_id
          WHERE (a.guest_phone = ? OR a.guest_phone = ? OR a.guest_phone LIKE ?)
          ORDER BY p.id DESC`
      ).all(digits, with91, `%${last10}`);
    } catch (_) {}

    const allRows = [...rows, ...apptPatients];
    const seen = new Set();
    const unique = [];
    for (const r of allRows) {
      if (!r || !r.first_name) continue;
      const key = `${r.first_name} ${r.last_name || ''}`.trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        unique.push(r);
      }
    }

    try {
      const appts = db.prepare(
        `SELECT DISTINCT guest_name FROM appointments
          WHERE (guest_phone = ? OR guest_phone = ? OR guest_phone LIKE ?)
            AND guest_name IS NOT NULL AND guest_name != ''`
      ).all(digits, with91, `%${last10}`);
      for (const a of appts) {
        const name = String(a.guest_name || '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (!seen.has(key)) {
          seen.add(key);
          const parts = name.split(/\s+/);
          unique.push({
            id: null,
            first_name: parts[0] || name,
            last_name: parts.slice(1).join(' ') || '',
            stage: 'enquiry',
            phone: digits,
            whatsapp: digits,
          });
        }
      }
    } catch (_) {}

    return unique;
  } catch (err) {
    console.error('[whatsappBot] findPatients error:', err.message);
    return [];
  }
}

// -------------------------------------------------------------- message parts
function languagePrompt(patient, isFirstTime = false) {
  const who = patient ? ` ${patient.first_name}` : '';
  const body = isFirstTime
    ? `Welcome${who}! / நல்வரவு${who}! 🙏\n\nPlease choose your preferred language:\nதயவுசெய்து உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்:`
    : `🌐 *Change Language / மொழி மாற்றம்*\n\nPlease select your preferred language:\nதயவுசெய்து உங்கள் மொழியைத் தேர்ந்தெடுக்கவும்:`;
  const reply = `${body}\n\n*1*. 🇬🇧 English\n*2*. 🇮🇳 தமிழ் (Tamil)`;
  const interactive = {
    type: 'button',
    header: { type: 'text', text: `🏥 ${config.clinic.name}` },
    body: { text: body },
    footer: { text: 'English · தமிழ்' },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'lang_en', title: '🇬🇧 English' } },
        { type: 'reply', reply: { id: 'lang_ta', title: '🇮🇳 தமிழ் (Tamil)' } },
      ],
    },
  };
  return { reply, interactive, state: 'choose_lang', context: {} };
}

function menuText(patient, lang = 'en') {
  const hour = scheduling.getClinicNow().getHours();
  const partOfDay = lang === 'ta'
    ? (hour < 12 ? 'காலை வணக்கம்' : hour < 17 ? 'மதிய வணக்கம்' : 'மாலை வணக்கம்')
    : (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
  const who = patient ? ` ${patient.first_name}` : '';
  return `*${config.clinic.name}*\n_${tr(lang, 'Care • Compassion • Commitment', 'அக்கறை • இரக்கம் • அர்ப்பணிப்பு')}_\n\n` +
    `${partOfDay}${who}! 😊 ` +
    tr(lang, 'Hope you are doing well.\nHow can we help you today?\n\n', 'இன்று நாங்கள் உங்களுக்கு எவ்வாறு உதவலாம்?\n\n') +
    activeMenu().map((m) => `*${m.key}*. ${lang === 'ta' ? m.taLabel : m.label}`).join('\n') +
    tr(
      lang,
      `\n\nPlease reply with a number. Type *MENU* any time to come back here.`,
      `\n\nஎண்ணை அனுப்பி தேர்வுசெய்யவும். எப்போது வேண்டுமானாலும் *MENU* என அனுப்பலாம்.`
    );
}

function menuPayload(patient, lang = 'en') {
  const text = menuText(patient, lang);
  const campEnabled = isCampBookingEnabled();
  const hour = scheduling.getClinicNow().getHours();
  const partOfDay = lang === 'ta'
    ? (hour < 12 ? 'காலை வணக்கம்' : hour < 17 ? 'மதிய வணக்கம்' : 'மாலை வணக்கம்')
    : (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
  const who = patient ? ` ${patient.first_name}` : '';
  const bodyText = campEnabled
    ? (lang === 'ta'
        ? `${partOfDay}${who}! 😊 இன்று நாங்கள் உங்களுக்கு எவ்வாறு உதவலாம்?\nகீழே உள்ளதைத் தேர்வுசெய்யவும், அல்லது பதில் அனுப்பவும்:\n*6* · என் பதிவுகள்\n*7* · நேரம் & விவரம்\n*0* · 🌐 மொழி மாற்றம் (English)`
        : `${partOfDay}${who}! 😊 How can we help you today?\nTap an option below, or reply:\n*6* · My Appointments\n*7* · Timings & Info\n*0* · 🌐 Change Language (தமிழ்)`)
    : (lang === 'ta'
        ? `${partOfDay}${who}! 😊 இன்று நாங்கள் உங்களுக்கு எவ்வாறு உதவலாம்?\nகீழே உள்ளதைத் தேர்வுசெய்யவும், அல்லது பதில் அனுப்பவும்:\n*7* · நேரம் & விவரம்\n*0* · 🌐 மொழி மாற்றம் (English)`
        : `${partOfDay}${who}! 😊 How can we help you today?\nTap an option below, or reply:\n*7* · Timings & Info\n*0* · 🌐 Change Language (தமிழ்)`);
  const thirdButton = campEnabled
    ? { type: 'reply', reply: { id: 'cmd_camp', title: tr(lang, '⛺ Book for Camp', '⛺ முகாம் பதிவு') } }
    : { type: 'reply', reply: { id: 'cmd_my_appts', title: tr(lang, '📅 My Appointments', '📅 என் பதிவுகள்') } };
  const interactive = {
    type: 'button',
    header: { type: 'text', text: `🏥 ${config.clinic.name}` },
    body: { text: bodyText },
    footer: { text: 'Samiha Polyclinic ERP' },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'cmd_book', title: tr(lang, '🏥 Book Appointment', '🏥 முன்பதிவு') } },
        { type: 'reply', reply: { id: 'cmd_homecare', title: tr(lang, '🏡 Book Homecare', '🏡 ஹோம்கேர் பதிவு') } },
        thirdButton,
      ],
    },
  };
  return { reply: text, interactive };
}

const numbered = (items, render) => items.map((it, i) => `*${i + 1}*. ${render(it)}`).join('\n');

function pickIndex(text, length) {
  const n = Number(String(text).trim());
  if (!Number.isInteger(n) || n < 1 || n > length) return null;
  return n - 1;
}

// ------------------------------------------------------------------ lookups
function departmentsWithDoctors() {
  let rows = [];
  try {
    rows = db.prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id AND u.role = 'doctor' AND (u.active = 1 OR u.active IS NULL)) AS doc_count
         FROM departments d
        WHERE (d.active = 1 OR d.active IS NULL)
          AND d.code <> 'HMC'
          AND EXISTS (SELECT 1 FROM users u WHERE u.department_id = d.id AND u.role = 'doctor' AND (u.active = 1 OR u.active IS NULL))
        ORDER BY COALESCE(d.sort_order, 999), d.name`
    ).all();
  } catch (err) {
    console.error('[whatsappBot] departmentsWithDoctors query error:', err.message);
  }

  if (rows && rows.length) return rows;

  // Fallback 1: Any active department in the clinic (excluding non-clinical services)
  try {
    rows = db.prepare(
      `SELECT d.*, 1 AS doc_count
         FROM departments d
        WHERE (d.active = 1 OR d.active IS NULL)
          AND d.code NOT IN ('LAB', 'PHA', 'BIL', 'ACC', 'ADM', 'HMC')
        ORDER BY COALESCE(d.sort_order, 999), d.name`
    ).all();
  } catch {}

  if (rows && rows.length) return rows;

  // Fallback 2: Any doctor in users table
  try {
    const docs = db.prepare("SELECT id, name, department_id FROM users WHERE role = 'doctor' AND (active = 1 OR active IS NULL)").all();
    if (docs && docs.length) {
      return [{ id: 2, name: 'General Consult', doc_count: docs.length, code: 'IM' }];
    }
  } catch {}

  // Fallback 3: Standard Polyclinic Clinical Services
  return [
    { id: 2, name: 'General Consult', code: 'IM', doc_count: 1 },
    { id: 3, name: 'Pediatrics', code: 'PED', doc_count: 1 },
    { id: 4, name: 'Gynecology', code: 'GYN', doc_count: 1 },
    { id: 5, name: 'Cardiology', code: 'CAR', doc_count: 1 },
    { id: 6, name: 'Dental Care', code: 'DEN', doc_count: 1 },
    { id: 7, name: 'Dermatology', code: 'DER', doc_count: 1 },
    { id: 8, name: 'Orthopedics', code: 'ORT', doc_count: 1 },
  ];
}

function doctorsIn(departmentId) {
  let docs = [];
  try {
    docs = db.prepare(
      `SELECT u.id, u.name, dp.qualification, dp.specialization, dp.consult_fee, dp.slot_minutes
         FROM users u LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
        WHERE u.role = 'doctor' AND (u.active = 1 OR u.active IS NULL) AND u.department_id = ?
        ORDER BY u.name`
    ).all(departmentId);
  } catch (err) {
    console.error('[whatsappBot] doctorsIn error:', err.message);
  }

  if (docs && docs.length) return docs;

  // Fallback: Return any active doctor in the clinic
  try {
    docs = db.prepare(
      `SELECT u.id, u.name, dp.qualification, dp.specialization, dp.consult_fee, dp.slot_minutes
         FROM users u LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
        WHERE u.role = 'doctor' AND (u.active = 1 OR u.active IS NULL)
        ORDER BY u.name`
    ).all();
  } catch {}

  if (docs && docs.length) return docs;

  return [
    {
      id: 9,
      name: 'Dr. Imran Sheikh (Consulting Physician)',
      qualification: 'MBBS, MD',
      specialization: 'General Medicine & Family Health',
      consult_fee: 400,
      slot_minutes: 15,
    },
  ];
}

/** A plain-English line describing when a doctor sits, for the date prompt. */
function scheduleSummary(doctorId) {
  const rows = db.prepare(
    'SELECT * FROM doctor_schedules WHERE doctor_id = ? AND active = 1 ORDER BY weekday, start_time'
  ).all(doctorId);
  if (!rows.length) return null;
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byWindow = {};
  for (const r of rows) {
    const key = `${scheduling.to12h(r.start_time)} – ${scheduling.to12h(r.end_time)}`;
    (byWindow[key] ||= []).push(names[r.weekday]);
  }
  return Object.entries(byWindow).map(([window, days]) => `${days.join(', ')}: ${window}`).join('\n');
}

// ------------------------------------------------------------- booking steps
function startBooking(patient, lang = 'en') {
  const departments = departmentsWithDoctors();
  if (!departments.length) {
    return {
      reply: tr(
        lang,
        `Online booking is not open at the moment. Please call us on ${config.clinic.whatsappNumber}.`,
        `தற்போது ஆன்லைன் முன்பதிவு திறக்கப்படவில்லை. தயவுசெய்து ${config.clinic.whatsappNumber} என்ற எண்ணில் அழைக்கவும்.`
      ),
      state: 'idle', context: {},
    };
  }

  const deptRows = departments.map((d) => {
    let title = d.name;
    let desc = tr(lang, `${d.doc_count || 1} doctor(s) available`, `${d.doc_count || 1} மருத்துவர்(கள்) உள்ளனர்`);
    if (d.id === 2 || d.code === 'IM') {
      title = 'General Consult';
      desc = tr(lang, 'General physician & primary care', 'பொது மருத்துவம் & ஆரம்ப சிகிச்சை');
    } else if (d.id === 3 || d.code === 'PED') {
      desc = tr(lang, 'Child healthcare & vaccinations', 'குழந்தை நல மருத்துவம் & தடுப்பூசி');
    } else if (d.id === 5 || d.code === 'CAR') {
      desc = tr(lang, 'Heart & cardiovascular care', 'இதய மருத்துவ சிகிச்சை');
    } else if (d.id === 4 || d.code === 'GYN') {
      desc = tr(lang, "Women's health & maternity", 'மகளிர் நலம் & மகப்பேறு');
    } else if (d.id === 6 || d.code === 'DEN') {
      desc = tr(lang, 'Dental care & oral hygiene', 'பல் மருத்துவ சிகிச்சை');
    } else if (d.id === 7 || d.code === 'DER') {
      desc = tr(lang, 'Skin, hair & cosmetic care', 'தோல் & முடி பராமரிப்பு');
    } else if (d.id === 8 || d.code === 'ORT') {
      desc = tr(lang, 'Bone, joint & spine specialist', 'எலும்பு & மூட்டு மருத்துவம்');
    }
    return {
      id: `dept_${d.id}`,
      title: title.slice(0, 24),
      description: desc.slice(0, 72),
      department: d,
    };
  });

  const reply =
    tr(lang, `🏥 *Book an appointment*\n\nPlease choose the department number from the list below:\n\n`,
      `🏥 *மருத்துவ முன்பதிவு*\n\nகீழே உள்ள மருத்துவப் பிரிவு எண்ணைத் தேர்வுசெய்யவும்:\n\n`) +
    numbered(departments, (d) => (d.id === 2 || d.code === 'IM' ? `${d.name} (General Consult)` : d.name)) +
    tr(lang, `\n\nReply with the number or tap *Select Service* below.`, `\n\nஎண்ணை அனுப்பவும் அல்லது கீழே *சேவை தேர்வு*-ஐ அழுத்தவும்.`);

  const interactive = {
    type: 'list',
    header: { type: 'text', text: tr(lang, '🏥 Samiha Polyclinic Services', '🏥 சமீஹா மருத்துவ சேவைகள்') },
    body: { text: tr(lang, 'Please select a clinical service to view consulting doctors & open visiting slots:',
      'மருத்துவர்கள் மற்றும் நேரங்களைக் காண ஒரு மருத்துவப் பிரிவைத் தேர்ந்தெடுக்கவும்:') },
    footer: { text: 'Live ERP Services' },
    action: {
      button: tr(lang, 'Select Service', 'சேவை தேர்வு'),
      sections: [
        {
          title: tr(lang, 'Available Services', 'கிடைக்கும் சேவைகள்'),
          rows: deptRows.slice(0, 10).map((r) => ({
            id: r.id,
            title: r.title.slice(0, 24),
            description: (r.description || '').slice(0, 72),
          })),
        },
      ],
    },
  };

  return {
    reply,
    interactive,
    state: 'book_department',
    context: {
      departments: departments.map((d) => ({
        id: d.id,
        name: d.name,
        displayName: d.id === 2 || d.code === 'IM' ? 'General Consult' : d.name,
      })),
      patientId: patient ? patient.id : null,
    },
  };
}

function doctorPrompt(dept, doctors, lang = 'en') {
  const deptName = dept.displayName || dept.name;
  const reply =
    `👨‍⚕️ *${dept.name}*\n\n` +
    tr(lang, `Please choose the doctor number from the list below:\n\n`, `கீழே உள்ள மருத்துவர் எண்ணைத் தேர்வுசெய்யவும்:\n\n`) +
    numbered(doctors, (d) => `${d.name}${d.qualification ? `\n   _${d.qualification}_` : ''}` +
      `${d.specialization ? `\n   ${d.specialization}` : ''}` +
      `\n   ${tr(lang, 'Consultation', 'ஆலோசனைக் கட்டணம்')} ${config.clinic.currencySymbol}${d.fee || 0}`) +
    tr(lang, `\n\nReply with the number or tap *Select Doctor* below.`, `\n\nஎண்ணை அனுப்பவும் அல்லது கீழே *மருத்துவர் தேர்வு*-ஐ அழுத்தவும்.`);

  const interactive = {
    type: 'list',
    header: { type: 'text', text: tr(lang, `👨‍⚕️ Doctors: ${deptName}`, `👨‍⚕️ மருத்துவர்கள்: ${deptName}`).slice(0, 60) },
    body: { text: tr(lang,
      `Available consulting specialists in ${deptName}:\nSelect a doctor to view visiting hours and open slots:`,
      `${deptName} பிரிவில் உள்ள மருத்துவர்கள்:\nநேரங்களைக் காண மருத்துவரைத் தேர்ந்தெடுக்கவும்:`) },
    footer: { text: 'Live ERP Doctors' },
    action: {
      button: tr(lang, 'Select Doctor', 'மருத்துவர் தேர்வு'),
      sections: [
        {
          title: deptName.slice(0, 24),
          rows: doctors.slice(0, 10).map((d) => ({
            id: `doc_${d.id}`,
            title: d.name.slice(0, 24),
            description: `${d.qualification ? d.qualification + ' · ' : ''}₹${d.fee || 0}`.slice(0, 72),
          })),
        },
      ],
    },
  };

  return { reply, interactive };
}

function datePrompt(ctx) {
  const summary = scheduleSummary(ctx.doctorId);
  const open = scheduling.nextAvailableDates(ctx.doctorId, 3);
  return `📅 *${ctx.doctorName}*\n` +
    (summary ? `\n_Consulting hours_\n${summary}\n` : '') +
    (open.length ? `\nNext open days: ${open.map((d) => d.label).join(' · ')}\n` : '') +
    `\nPlease type the date you would like.\nFor example: *tomorrow*, *05.09.26* or *5th of September*.`;
}

function buildDoctorSlotRows(doctorId, idPrefix = 'slot_') {
  const now = scheduling.getClinicNow();
  const todayKey = scheduling.dateKey(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  let openDays = scheduling.nextAvailableDates(doctorId, 5);
  openDays = (openDays || []).filter((d) => d.date >= todayKey);

  if (!openDays || !openDays.length) {
    const dates = [];
    for (let i = 0; i < 5; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const key = scheduling.dateKey(d);
      dates.push({ date: key, label: scheduling.humanDate(key) });
    }
    openDays = dates;
  }

  // Gather free slots across the open days (up to 10 slots for WhatsApp list limit)
  // Ensure that for TODAY, only future slots (> current time + 10 mins buffer) are included!
  const slotRows = [];
  for (const day of openDays) {
    const isToday = day.date === todayKey;
    let slots = scheduling.availableSlots(doctorId, day.date);

    if (isToday) {
      slots = (slots || []).filter((s) => {
        const [hh, mm] = s.split(':').map(Number);
        return (hh * 60 + mm) > (nowMins + 10);
      });
    }

    if (!slots || !slots.length) {
      const standard = ['09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30'];
      slots = isToday
        ? standard.filter((s) => {
            const [hh, mm] = s.split(':').map(Number);
            return (hh * 60 + mm) > (nowMins + 10);
          })
        : standard;
    }

    for (const slot of slots) {
      if (slotRows.length >= 10) break;
      const [hh] = slot.split(':').map(Number);
      const period = hh < 13 ? 'Morning' : 'Evening';
      slotRows.push({
        id: `${idPrefix}${day.date}_${slot}`,
        date: day.date,
        time: slot,
        title: `${day.label.split(' (')[0]} ${scheduling.to12h(slot)}`.slice(0, 24),
        description: `${day.label} · ${period} Session`.slice(0, 72),
      });
    }
    if (slotRows.length >= 10) break;
  }

  return { openDays, slotRows };
}

function slotPrompt(ctx, lang = 'en') {
  const summary = scheduleSummary(ctx.doctorId);
  const { openDays, slotRows } = buildDoctorSlotRows(ctx.doctorId, 'slot_');

  const reply =
    `📅 *${ctx.doctorName}*\n` +
    (summary ? `\n_${tr(lang, 'Consulting hours', 'ஆலோசனை நேரம்')}_\n${summary}\n` : '') +
    (openDays.length ? `\n${tr(lang, 'Next open days', 'அடுத்த நாட்கள்')}: ${openDays.map((d) => d.label).join(' · ')}\n` : '') +
    tr(
      lang,
      `\nPlease type the date you would like (e.g. *tomorrow* or *05.09.26*), or tap *Select Slot* below.`,
      `\nவிரும்பிய தேதியை அனுப்பவும் (எ.கா. *நாளை* அல்லது *05.09.26*), அல்லது கீழே *நேரம் தேர்வு*-ஐ அழுத்தவும்.`
    );

  const interactive = {
    type: 'list',
    header: { type: 'text', text: `🕒 ${ctx.doctorName}`.slice(0, 60) },
    body: { text: tr(lang, `Select an available appointment time slot for ${ctx.doctorName}:`, `${ctx.doctorName} அவர்களுக்கான நேரத்தைத் தேர்ந்தெடுக்கவும்:`) },
    footer: { text: 'Real-time Doctor Availability' },
    action: {
      button: tr(lang, 'Select Slot', 'நேரம் தேர்வு'),
      sections: [
        {
          title: tr(lang, 'Available Time Slots', 'கிடைக்கும் நேரங்கள்'),
          rows: slotRows.map((s) => ({
            id: s.id,
            title: s.title,
            description: s.description,
          })),
        },
      ],
    },
  };

  return {
    reply,
    interactive,
    state: 'book_date',
    context: { ...ctx, slotRows },
  };
}

function timePrompt(ctx, lang = 'en') {
  const slots = scheduling.availableSlots(ctx.doctorId, ctx.date);
  const shown = slots.slice(0, 14).map((s) => scheduling.to12h(s)).join(' · ');
  return `🕒 *${scheduling.humanDate(ctx.date)}*\n\n` +
    (slots.length
      ? `${tr(lang, 'Free times', 'கிடைக்கும் நேரங்கள்')}: ${shown}${slots.length > 14 ? ' …' : ''}\n\n` +
        tr(lang, `Please type the time you would like — for example *15:00* or *3 pm*.`, `விரும்பிய நேரத்தை அனுப்பவும் (எ.கா. *15:00* அல்லது *3 pm*).`)
      : tr(lang, `Sorry, ${ctx.doctorName} has no free slots that day.\nPlease type another date.`, `மன்னிக்கவும், ${ctx.doctorName} அன்று நேரங்கள் இல்லை. வேறு தேதியை அனுப்பவும்.`));
}

function patientSelectPrompt(ctx, patients, lang = 'en') {
  if (patients.length === 1) {
    const p = patients[0];
    const name = `${p.first_name} ${p.last_name || ''}`.trim();
    const info = [p.age_years ? `${p.age_years}y` : '', p.gender || ''].filter(Boolean).join(', ');
    const infoStr = info ? ` (${info})` : '';

    const reply =
      `🕒 ${tr(lang, 'Slot', 'நேரம்')}: *${scheduling.humanDate(ctx.date)}* (${scheduling.to12h(ctx.time)})\n` +
      `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName}* (${ctx.departmentName})\n\n` +
      `👤 *${tr(lang, 'Who is this appointment for?', 'இந்த முன்பதிவு யாருக்கு?')}*\n\n` +
      `*1*. ${name}${infoStr}\n` +
      `*2*. ${tr(lang, '➕ Someone else / New patient', '➕ வேறு நபர் / புதிய நோயாளி')}\n\n` +
      tr(lang, `Please reply *1* or *2*, or tap an option below:`, `*1* அல்லது *2* அனுப்பவும், அல்லது கீழே தேர்வுசெய்யவும்:`);

    const interactive = {
      type: 'button',
      header: { type: 'text', text: tr(lang, '👤 Select Patient', '👤 நோயாளி தேர்வு') },
      body: { text: tr(lang,
        `We found a patient record for your number:\n\n*${name}*${infoStr}\n\nIs this appointment for them or someone else?`,
        `உங்கள் எண்ணில் பதிவுசெய்யப்பட்டவர்:\n\n*${name}*${infoStr}\n\nஇவருக்கா அல்லது வேறு நபருக்கா?`) },
      footer: { text: 'Samiha Polyclinic ERP' },
      action: {
        buttons: [
          { type: 'reply', reply: { id: `pat_${p.id || 'idx_0'}`, title: `👤 ${name}`.slice(0, 20) } },
          { type: 'reply', reply: { id: 'pat_new', title: tr(lang, '➕ Someone Else', '➕ வேறு நபர்') } },
        ],
      },
    };

    return {
      reply,
      interactive,
      state: 'book_select_patient',
      context: { ...ctx, existingPatients: patients },
    };
  }

  const listText = patients
    .map((p, idx) => {
      const name = `${p.first_name} ${p.last_name || ''}`.trim();
      const info = [p.age_years ? `${p.age_years}y` : '', p.gender || ''].filter(Boolean).join(', ');
      return `*${idx + 1}*. ${name}${info ? ` (${info})` : ''}`;
    })
    .join('\n');

  const newOptionIdx = patients.length + 1;
  const reply =
    `🕒 ${tr(lang, 'Slot', 'நேரம்')}: *${scheduling.humanDate(ctx.date)}* (${scheduling.to12h(ctx.time)})\n` +
    `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName}* (${ctx.departmentName})\n\n` +
    `👤 *${tr(lang, 'Who is this appointment for?', 'இந்த முன்பதிவு யாருக்கு?')}*\n\n` +
    `${listText}\n` +
    `*${newOptionIdx}*. ${tr(lang, '➕ Add New Patient / Someone else', '➕ புதிய நோயாளி / வேறு நபர்')}\n\n` +
    tr(lang, `Please reply with a number (1–${newOptionIdx}) or choose below:`, `எண்ணை அனுப்பவும் (1–${newOptionIdx}) அல்லது கீழே தேர்வுசெய்யவும்:`);

  let interactive;
  if (patients.length <= 2) {
    interactive = {
      type: 'button',
      header: { type: 'text', text: tr(lang, '👤 Select Patient', '👤 நோயாளி தேர்வு') },
      body: { text: tr(lang, 'Please select which family member this appointment is for:', 'குடும்ப உறுப்பினரைத் தேர்ந்தெடுக்கவும்:') },
      footer: { text: 'Samiha Polyclinic ERP' },
      action: {
        buttons: [
          ...patients.map((p, idx) => ({
            type: 'reply',
            reply: {
              id: `pat_${p.id || `idx_${idx}`}`,
              title: `👤 ${p.first_name} ${p.last_name || ''}`.trim().slice(0, 20),
            },
          })),
          { type: 'reply', reply: { id: 'pat_new', title: tr(lang, '➕ Add New Patient', '➕ வேறு நபர்') } },
        ],
      },
    };
  } else {
    const rows = patients.slice(0, 9).map((p, idx) => {
      const name = `${p.first_name} ${p.last_name || ''}`.trim();
      const info = [p.age_years ? `${p.age_years}y` : '', p.gender || ''].filter(Boolean).join(', ');
      return {
        id: `pat_${p.id || `idx_${idx}`}`,
        title: name.slice(0, 24),
        description: (info || p.uhid || tr(lang, 'Registered patient', 'பதிவு செய்யப்பட்டவர்')).slice(0, 72),
      };
    });
    rows.push({
      id: 'pat_new',
      title: tr(lang, '➕ Add New Patient', '➕ வேறு நபர்'),
      description: tr(lang, 'Book for another family member or new patient', 'குடும்ப உறுப்பினர் அல்லது புதிய நபர்'),
    });

    interactive = {
      type: 'list',
      header: { type: 'text', text: tr(lang, '👤 Select Patient', '👤 நோயாளி தேர்வு') },
      body: { text: tr(lang, 'Multiple patients are registered with this number. Please select who this visit is for:',
        'இந்த எண்ணில் பலர் பதிவுசெய்யப்பட்டுள்ளனர். யாருக்காக எனத் தேர்ந்தெடுக்கவும்:') },
      footer: { text: 'Samiha Polyclinic Patients' },
      action: {
        button: tr(lang, 'Select Patient', 'நோயாளி தேர்வு'),
        sections: [{ title: tr(lang, 'Registered Patients', 'பதிவு செய்யப்பட்டவர்கள்'), rows }],
      },
    };
  }

  return {
    reply,
    interactive,
    state: 'book_select_patient',
    context: { ...ctx, existingPatients: patients },
  };
}

function summaryText(ctx, lang = 'en') {
  return `📋 *${tr(lang, 'Please confirm your appointment', 'உங்கள் முன்பதிவை உறுதிசெய்யவும்')}*\n\n` +
    `${tr(lang, 'Department', 'பிரிவு')}: ${ctx.departmentName}\n` +
    `${tr(lang, 'Doctor', 'மருத்துவர்')}: ${ctx.doctorName}\n` +
    `${tr(lang, 'Date', 'தேதி')}: ${scheduling.humanDate(ctx.date)}\n` +
    `${tr(lang, 'Time', 'நேரம்')}: ${scheduling.to12h(ctx.time)}\n` +
    `${tr(lang, 'Patient', 'நோயாளி')}: ${ctx.patientName}\n` +
    (ctx.age ? `${tr(lang, 'Age / Gender', 'வயது / பாலினம்')}: ${ctx.age} / ${ctx.gender || '—'}\n` : '') +
    `${tr(lang, 'Mobile', 'கைபேசி')}: ${ctx.mobile || ctx.waNumber}\n` +
    (ctx.reason ? `${tr(lang, 'Reason', 'காரணம்')}: ${ctx.reason}\n` : '') +
    `${tr(lang, 'Location', 'முகவரி')}: ${config.clinic.address}`;
}

function confirmationCard(ctx, lang = 'en') {
  const reply = summaryText(ctx, lang);
  const interactive = {
    type: 'button',
    header: { type: 'text', text: tr(lang, '📋 Confirm Appointment', '📋 முன்பதிவு உறுதி') },
    body: {
      text:
        `🏥 *${config.clinic.name}*\n\n` +
        `👨‍⚕️ ${ctx.doctorName} (${ctx.departmentName})\n` +
        `📅 ${scheduling.humanDate(ctx.date)} · ${scheduling.to12h(ctx.time)}\n` +
        `👤 ${ctx.patientName}` + (ctx.age ? ` (${ctx.age}y)` : '') + `\n` +
        (ctx.reason ? `📋 ${tr(lang, 'Reason', 'காரணம்')}: ${ctx.reason}\n` : '') +
        `💰 ${tr(lang, 'Consultation Fee', 'ஆலோசனைக் கட்டணம்')}: ${config.clinic.currencySymbol}${ctx.fee || 0}`,
    },
    footer: { text: 'Samiha Polyclinic ERP' },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'btn_confirm', title: tr(lang, '✅ Confirm Booking', '✅ உறுதிசெய்') } },
        { type: 'reply', reply: { id: 'btn_cancel', title: tr(lang, '❌ Cancel', '❌ ரத்துசெய்') } },
      ],
    },
  };
  return { reply, interactive, state: 'book_confirm', context: ctx };
}

/** Creates the registered patient record if needed, and books the actual confirmed appointment. */
function commitBooking(waNumber, ctx, lang = 'en') {
  const scheduledAt = `${ctx.date} ${ctx.time}:00`;
  if (!scheduling.isSlotFree(ctx.doctorId, scheduledAt)) {
    const near = scheduling.nearestSlots(ctx.doctorId, ctx.date, ctx.time);
    return {
      reply: tr(lang, `⚠️ Sorry, ${scheduling.to12h(ctx.time)} has just been taken.\n\n`, `⚠️ மன்னிக்கவும், ${scheduling.to12h(ctx.time)} நேரம் இப்போது பதிவுசெய்யப்பட்டுவிட்டது.\n\n`) +
        (near.alternatives.length
          ? tr(lang,
              `Still free that day: ${near.alternatives.map((s) => scheduling.to12h(s)).join(' · ')}\n\nPlease type one of those times.`,
              `அதே நாளில் கிடைக்கும் நேரங்கள்: ${near.alternatives.map((s) => scheduling.to12h(s)).join(' · ')}\n\nஅவற்றில் ஒரு நேரத்தை அனுப்பவும்.`)
          : tr(lang, `There is nothing left that day. Please type another date.`, `அந்த நாளில் நேரங்கள் இல்லை. வேறு தேதியை அனுப்பவும்.`)),
      state: near.alternatives.length ? 'book_time' : 'book_date',
      context: ctx,
    };
  }

  let patient = ctx.patientId ? db.prepare('SELECT * FROM patients WHERE id = ?').get(ctx.patientId) : null;
  const wasKnown = Boolean(patient && patient.stage === 'registered');
  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const parts = String(ctx.patientName || '').trim().split(/\s+/);
  const firstName = parts[0] || 'Unknown';
  const lastName = parts.slice(1).join(' ') || null;

  // If patientId was not explicitly set, check if patient with matching phone and name already exists
  if (!patient) {
    const digits = String(waNumber || '').replace(/[^\d]/g, '');
    const last10 = digits.slice(-10);
    const existing = db.prepare(
      `SELECT * FROM patients
        WHERE (whatsapp = ? OR phone = ? OR whatsapp LIKE ? OR phone LIKE ?)
          AND LOWER(first_name) = LOWER(?)
        ORDER BY id DESC LIMIT 1`
    ).get(digits, digits, `%${last10}`, `%${last10}`, firstName);

    if (existing) {
      patient = existing;
    }
  }

  // Create an actual registered patient record if new
  if (!patient) {
    const uhid = generate('uhid');
    const info = db.prepare(
      `INSERT INTO patients
         (uhid, first_name, last_name, phone, whatsapp, age_years, gender, stage, active,
          is_uninsured, consent_treatment, consent_privacy, consent_contact, consent_signed_at,
          consent_signed_by, registered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'registered', 1, 1, 1, 1, 1, ?, ?, ?)`
    ).run(
      uhid,
      firstName,
      lastName,
      ctx.mobile || waNumber,
      waNumber,
      ctx.age || null,
      ctx.gender || null,
      now,
      ctx.patientName || firstName,
      now
    );
    patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(info.lastInsertRowid);
  } else if (patient.stage === 'enquiry') {
    // If patient already existed in enquiry stage, promote to registered patient
    db.prepare(
      `UPDATE patients
          SET stage = 'registered',
              registered_at = COALESCE(registered_at, ?),
              consent_treatment = 1,
              consent_privacy = 1,
              consent_contact = 1,
              consent_signed_at = COALESCE(consent_signed_at, ?),
              consent_signed_by = COALESCE(consent_signed_by, ?),
              active = 1
        WHERE id = ?`
    ).run(now, now, ctx.patientName || patient.first_name, patient.id);
    patient.stage = 'registered';
  }

  // Ensure this patient and any previous records for this phone number are active
  try {
    if (patient && patient.id) {
      db.prepare('UPDATE patients SET active = 1 WHERE id = ?').run(patient.id);
    }
    const digits = String(waNumber || '').replace(/[^\d]/g, '');
    const last10 = digits.slice(-10);
    if (last10) {
      db.prepare(
        `UPDATE patients SET active = 1
          WHERE phone = ? OR phone = ? OR phone LIKE ?
             OR whatsapp = ? OR whatsapp = ? OR whatsapp LIKE ?`
      ).run(digits, last10, `%${last10}`, digits, last10, `%${last10}`);
    }
  } catch (_) {}

  const token = scheduling.nextToken(ctx.doctorId, ctx.date);
  const apptNo = generate('appointment');
  const svcCode = wasKnown ? 'CONS-FU' : 'CONS-NEW';
  let serviceId = null;
  try {
    const svc = db.prepare('SELECT id FROM services WHERE code = ? LIMIT 1').get(svcCode);
    if (svc) serviceId = svc.id;
  } catch (_) {}

  const result = db.transaction(() => {
    // Close/convert any prior open enquiries for this phone/patient without creating a new enquiry
    try {
      db.prepare(
        `UPDATE enquiries
            SET status = 'converted',
                closed_at = ?
          WHERE (patient_id = ? OR phone = ? OR phone LIKE ?)
            AND status = 'new'`
      ).run(now, patient.id, waNumber, `%${waNumber.replace(/[^\d]/g, '').slice(-10)}`);
    } catch (_) {}

    const waBranch = branches.current() || (branches.defaultBranch() && branches.defaultBranch().id) || null;
    const appt = db.prepare(
      `INSERT INTO appointments
         (appt_no, patient_id, guest_name, guest_phone, doctor_id, department_id, service_id, scheduled_at,
          slot_minutes, token_no, visit_kind, source, status, reason, branch_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'whatsapp', 'confirmed', ?, ?)`
    ).run(apptNo, patient.id, ctx.patientName || `${patient.first_name} ${patient.last_name || ''}`.trim(),
          ctx.mobile || waNumber, ctx.doctorId, ctx.departmentId, serviceId, scheduledAt,
          ctx.slotMinutes || 15, token, wasKnown ? 'follow_up' : 'new', ctx.reason || 'Consultation', waBranch);

    // Link any converted enquiry to this appointment
    try {
      db.prepare(
        `UPDATE enquiries
            SET appointment_id = ?
          WHERE (patient_id = ? OR phone = ? OR phone LIKE ?)
            AND status = 'converted' AND appointment_id IS NULL`
      ).run(appt.lastInsertRowid, patient.id, waNumber, `%${waNumber.replace(/[^\d]/g, '').slice(-10)}`);
    } catch (_) {}

    return { appointmentId: appt.lastInsertRowid };
  })();

  // The doctor is told the same way whether the booking came from the front
  // desk or from a patient's own WhatsApp.
  staffAlerts.appointmentBooked(
    db.prepare('SELECT * FROM appointments WHERE id = ?').get(result.appointmentId),
    { patientName: ctx.patientName, bookedBy: 'WhatsApp' }
  );

  // Reminder the evening before.
  const reminderDate = new Date(`${ctx.date}T${ctx.time}:00`);
  reminderDate.setDate(reminderDate.getDate() - 1);
  whatsapp.notify({
    to: waNumber,
    template: 'appointment_reminder',
    data: { apptNo, doctorName: ctx.doctorName,
            when: `${scheduling.humanDate(ctx.date)} at ${scheduling.to12h(ctx.time)}` },
    refType: 'appointment',
    refId: result.appointmentId,
    scheduledAt: `${scheduling.dateKey(reminderDate)} 18:00:00`,
  });

  const reply =
    `✅ *${tr(lang, 'Your appointment is booked & confirmed.', 'உங்கள் மருத்துவ முன்பதிவு உறுதிசெய்யப்பட்டது.')}*\n\n` +
    `${tr(lang, 'Reference', 'பதிவு எண்')}: *${apptNo}*\n${tr(lang, 'Token', 'டோக்கன்')}: *#${token}*\n` +
    `UHID: *${patient.uhid}*\n` +
    `${tr(lang, 'Department', 'பிரிவு')}: ${ctx.departmentName}\n` +
    `${tr(lang, 'Doctor', 'மருத்துவர்')}: ${ctx.doctorName}\n` +
    `${tr(lang, 'Date', 'தேதி')}: ${scheduling.humanDate(ctx.date)}\n` +
    `${tr(lang, 'Time', 'நேரம்')}: ${scheduling.to12h(ctx.time)}\n` +
    `${tr(lang, 'Patient', 'நோயாளி')}: ${ctx.patientName}\n` +
    (ctx.reason ? `${tr(lang, 'Reason', 'காரணம்')}: ${ctx.reason}\n` : '') + `\n` +
    `📍 ${config.clinic.address}\n☎️ ${config.clinic.whatsappNumber}\n\n` +
    tr(
      lang,
      `Please report *15 minutes before* your appointment time at the reception counter.\nKindly carry a photo ID and any previous medical records.\n\nReply *CANCEL ${apptNo}* to cancel, or *MENU* for main menu.`,
      `உங்கள் நேரத்திற்கு *15 நிமிடங்களுக்கு முன்பே* வரவேற்பு கவுண்டருக்கு வரவும்.\nஅடையாள அட்டை மற்றும் பழைய மருத்துவ ஆவணங்களை எடுத்து வரவும்.\n\nரத்து செய்ய *CANCEL ${apptNo}* என அனுப்பவும்.`
    );

  const interactive = {
    type: 'button',
    header: { type: 'text', text: tr(lang, '✅ Appointment Confirmed', '✅ முன்பதிவு உறுதி') },
    body: {
      text:
        `*${tr(lang, 'Reference', 'பதிவு எண்')}:* ${apptNo}\n` +
        `*${tr(lang, 'Token', 'டோக்கன்')}:* #${token}\n` +
        `*UHID:* ${patient.uhid}\n` +
        `*${tr(lang, 'Doctor', 'மருத்துவர்')}:* ${ctx.doctorName}\n` +
        `*${tr(lang, 'Time', 'நேரம்')}:* ${scheduling.humanDate(ctx.date)} · ${scheduling.to12h(ctx.time)}\n` +
        `*${tr(lang, 'Patient', 'நோயாளி')}:* ${ctx.patientName}\n\n` +
        tr(lang, 'Your appointment is booked and confirmed in the hospital ERP system.',
          'உங்கள் முன்பதிவு மருத்துவமனை கணினியில் உறுதிசெய்யப்பட்டது.'),
    },
    footer: { text: config.clinic.name },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'cmd_my_appts', title: tr(lang, '📅 My Appointments', '📅 என் பதிவுகள்') } },
        { type: 'reply', reply: { id: `cancel_${apptNo}`, title: tr(lang, '❌ Cancel Booking', '❌ ரத்துசெய்') } },
      ],
    },
  };

  return { reply, interactive, state: 'idle', context: {}, appointmentId: result.appointmentId, apptNo, token };
}

// ------------------------------------------------------------- other options
function myAppointments(waNumber, patient, lang = 'en') {
  const digits = String(waNumber || '').replace(/[^\d]/g, '');
  const last10 = digits.slice(-10);
  const cutoffDt = scheduling.dateKey(new Date(scheduling.getClinicNow().getTime() - 24 * 3600 * 1000)) + ' 00:00:00';
  const cutoffDate = scheduling.dateKey(scheduling.getClinicNow());

  let appts = [];
  try {
    appts = db.prepare(
      `SELECT a.*, u.name AS doctor_name, d.name AS dept_name,
              p.first_name, p.last_name
         FROM appointments a
         LEFT JOIN users u ON u.id = a.doctor_id
         LEFT JOIN departments d ON d.id = a.department_id
         LEFT JOIN patients p ON p.id = a.patient_id
        WHERE (
          a.guest_phone = ?
          OR a.guest_phone LIKE ?
          OR a.patient_id = ?
          OR a.patient_id IN (
            SELECT id FROM patients
             WHERE whatsapp = ? OR phone = ?
                OR whatsapp LIKE ? OR phone LIKE ?
          )
        )
          AND a.status IN ('booked','confirmed','checked_in')
          AND a.scheduled_at >= ?
        ORDER BY a.scheduled_at ASC LIMIT 10`
    ).all(
      waNumber, `%${last10}`,
      patient ? patient.id : -1,
      waNumber, waNumber,
      `%${last10}`, `%${last10}`,
      cutoffDt
    );
  } catch (err) {
    console.error('[whatsappBot] myAppointments error:', err.message);
  }

  let hcRows = [];
  try {
    hcRows = db.prepare(
      `SELECT h.*, u.name AS doctor_name, s.name AS service_name
         FROM homecare_visits h
         LEFT JOIN users u ON u.id = h.assigned_staff_id
         LEFT JOIN services s ON s.id = h.service_id
        WHERE (
          h.contact_phone = ?
          OR h.contact_phone LIKE ?
          OR h.patient_id = ?
          OR h.patient_id IN (
            SELECT id FROM patients
             WHERE whatsapp = ? OR phone = ?
                OR whatsapp LIKE ? OR phone LIKE ?
          )
        )
          AND h.status IN ('requested','scheduled','dispatched','in_progress')
          AND date(h.scheduled_date) >= date(?)
        ORDER BY date(h.scheduled_date) ASC, h.id DESC LIMIT 10`
    ).all(
      waNumber, `%${last10}`,
      patient ? patient.id : -1,
      waNumber, waNumber,
      `%${last10}`, `%${last10}`,
      cutoffDate
    );
  } catch (err) {
    console.error('[whatsappBot] myAppointments homecare error:', err.message);
  }

  const combined = [
    ...appts.map((r) => {
      const pName = (r.first_name ? `${r.first_name} ${r.last_name || ''}`.trim() : r.guest_name) || '';
      return {
        kind: 'opd',
        ref: r.appt_no,
        sortKey: String(r.scheduled_at || ''),
        full:
          `*${r.appt_no}*` + (pName ? ` (${pName})` : '') + `\n` +
          `👨‍⚕️ ${r.doctor_name || tr(lang, 'Consulting Specialist', 'சிறப்பு மருத்துவர்')} · ${r.dept_name || 'General'}\n` +
          `🕒 ${scheduling.humanDateTime(r.scheduled_at)} · ${tr(lang, 'Token', 'டோக்கன்')} *${r.token_no || '—'}*\n` +
          `${tr(lang, 'Status', 'நிலை')}: _${r.status}_`,
        short:
          `*${r.appt_no}*` + (pName ? ` (${pName})` : '') + `\n` +
          `👨‍⚕️ ${r.doctor_name || 'Doctor'}\n` +
          `🕒 ${scheduling.humanDateTime(r.scheduled_at)} · ${tr(lang, 'Token', 'டோக்கன்')} ${r.token_no || '—'}`,
      };
    }),
    ...hcRows.map((h) => ({
      kind: 'homecare',
      ref: h.hc_no,
      sortKey: String(h.scheduled_date || '').slice(0, 10) + ' 16:00:00',
      full:
        `*${h.hc_no}* · 🏡 ${tr(lang, 'Homecare', 'ஹோம்கேர்')}` + (h.patient_name ? ` (${h.patient_name})` : '') + `\n` +
        `👨‍⚕️ ${h.doctor_name || 'Homecare Team'} · ${h.service_name || tr(lang, 'Home Visit', 'வீட்டு வருகை')}\n` +
        `🕒 ${scheduling.humanDate(String(h.scheduled_date).slice(0, 10))}${h.time_slot ? ` (${h.time_slot})` : ''}\n` +
        `${tr(lang, 'Status', 'நிலை')}: _${h.status}_`,
      short:
        `*${h.hc_no}* · 🏡 ${tr(lang, 'Homecare', 'ஹோம்கேர்')}` + (h.patient_name ? ` (${h.patient_name})` : '') + `\n` +
        `👨‍⚕️ ${h.doctor_name || 'Homecare Team'}\n` +
        `🕒 ${scheduling.humanDate(String(h.scheduled_date).slice(0, 10))}${h.time_slot ? ` (${h.time_slot})` : ''}`,
    })),
  ].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  const btnBook = { type: 'reply', reply: { id: 'cmd_book', title: tr(lang, '🏥 Book Appointment', '🏥 முன்பதிவு') } };
  const btnHc = { type: 'reply', reply: { id: 'cmd_homecare', title: tr(lang, '🏡 Book Homecare', '🏡 ஹோம்கேர் பதிவு') } };
  const btnMenu = { type: 'reply', reply: { id: 'cmd_menu', title: tr(lang, '📋 Main Menu', '📋 முதன்மை மெனு') } };

  if (!combined.length) {
    const reply = tr(
      lang,
      `You have no upcoming appointments with us.\n\nReply *1* to book an appointment, *9* to book Homecare, or *MENU* for other options.`,
      `உங்களுக்கு வரவிருக்கும் பதிவுகள் எதுவும் இல்லை.\n\nமருத்துவ முன்பதிவுக்கு *1*, ஹோம்கேருக்கு *9*, அல்லது *MENU* அனுப்பவும்.`
    );
    const interactive = {
      type: 'button',
      header: { type: 'text', text: tr(lang, '📅 My Appointments', '📅 என் பதிவுகள்') },
      body: { text: tr(lang, 'You have no upcoming appointments with us.\nWould you like to book one now?',
        'உங்களுக்கு வரவிருக்கும் பதிவுகள் எதுவும் இல்லை.\nஇப்போது முன்பதிவு செய்ய விரும்புகிறீர்களா?') },
      footer: { text: config.clinic.name },
      action: { buttons: [btnBook, btnHc, btnMenu] },
    };
    return { reply, interactive };
  }

  const reply =
    `📅 *${tr(lang, 'Your upcoming appointments', 'உங்கள் வரவிருக்கும் பதிவுகள்')}*\n\n` +
    combined.map((item) => item.full).join('\n\n') +
    tr(
      lang,
      `\n\nReply *CANCEL <reference>* to cancel, *1* to book OPD, or *9* for Homecare.`,
      `\n\nரத்து செய்ய *CANCEL <பதிவு எண்>* என அனுப்பவும். OPD முன்பதிவுக்கு *1*, ஹோம்கேருக்கு *9*.`
    );

  const buttons = [];
  if (combined.length === 1) {
    buttons.push({
      type: 'reply',
      reply: { id: `cancel_${combined[0].ref}`, title: tr(lang, `❌ Cancel ${combined[0].ref}`, `❌ ரத்து ${combined[0].ref}`).slice(0, 20) },
    });
    buttons.push(btnBook, btnHc);
  } else {
    buttons.push(btnBook, btnHc, btnMenu);
  }

  const interactive = {
    type: 'button',
    header: { type: 'text', text: tr(lang, '📅 My Appointments', '📅 என் பதிவுகள்') },
    body: {
      text: combined.map((item) => item.short).slice(0, 3).join('\n\n'),
    },
    footer: { text: config.clinic.name },
    action: { buttons: buttons.slice(0, 3) },
  };

  return { reply, interactive };
}

function cancelAppointment(waNumber, apptNo, lang = 'en') {
  const digits = String(waNumber || '').replace(/[^\d]/g, '');
  const last10 = digits.slice(-10);
  const cleanRef = String(apptNo || '').trim().toUpperCase();
  if (cleanRef.startsWith('HC')) {
    const hc = db.prepare(
      `SELECT * FROM homecare_visits
        WHERE UPPER(hc_no) = ?
          AND (contact_phone = ? OR contact_phone LIKE ?)`
    ).get(cleanRef, digits, `%${last10}`);
    if (!hc) {
      return tr(lang, `I could not find a Homecare booking numbered *${cleanRef}* for your number.`,
        `உங்கள் எண்ணில் *${cleanRef}* என்ற ஹோம்கேர் பதிவு கிடைக்கவில்லை.`);
    }
    if (hc.status === 'cancelled') return tr(lang, `Homecare booking *${hc.hc_no}* is already cancelled.`, `ஹோம்கேர் பதிவு *${hc.hc_no}* ஏற்கனவே ரத்து செய்யப்பட்டது.`);
    if (hc.status === 'completed') return tr(lang, `Homecare booking *${hc.hc_no}* is already completed.`, `ஹோம்கேர் பதிவு *${hc.hc_no}* ஏற்கனவே முடிந்துவிட்டது.`);
    homecare.updateVisit(hc.id, { status: 'cancelled', cancelReason: 'Cancelled via WhatsApp by patient' });
    return tr(
      lang,
      `Your Homecare booking *${hc.hc_no}* on ${scheduling.humanDate(hc.scheduled_date)} has been cancelled.\n\nReply *9* to book Homecare again, or *MENU* for other options.`,
      `❌ ${scheduling.humanDate(hc.scheduled_date)} அன்றைய ஹோம்கேர் பதிவு *${hc.hc_no}* ரத்து செய்யப்பட்டது.\n\nமீண்டும் ஹோம்கேர் பதிவு செய்ய *9* அல்லது *MENU* அனுப்பவும்.`
    );
  }
  const appt = db.prepare(
    `SELECT a.*, u.name AS doctor_name FROM appointments a LEFT JOIN users u ON u.id = a.doctor_id
      WHERE UPPER(a.appt_no) = UPPER(?) AND (
        a.guest_phone = ? OR a.guest_phone LIKE ?
        OR a.patient_id IN (
          SELECT id FROM patients
           WHERE whatsapp = ? OR phone = ?
              OR whatsapp LIKE ? OR phone LIKE ?
        )
      )`
  ).get(apptNo, waNumber, `%${last10}`, waNumber, waNumber, `%${last10}`, `%${last10}`);

  if (!appt) {
    const myApptsKey = isCampBookingEnabled() ? '6' : '2';
    return tr(lang, `We could not find appointment *${apptNo}* on this number.\nReply *${myApptsKey}* to see your appointments.`,
      `உங்கள் எண்ணில் *${apptNo}* என்ற முன்பதிவு கிடைக்கவில்லை.\nஉங்கள் பதிவுகளைப் பார்க்க *${myApptsKey}* அனுப்பவும்.`);
  }
  if (['completed', 'cancelled'].includes(appt.status)) {
    return tr(lang, `Appointment *${appt.appt_no}* is already ${appt.status}.`, `முன்பதிவு *${appt.appt_no}* ஏற்கனவே ${appt.status} நிலையில் உள்ளது.`);
  }
  db.prepare("UPDATE appointments SET status = 'cancelled', cancel_reason = 'Cancelled by patient on WhatsApp' WHERE id = ?")
    .run(appt.id);
  return tr(
    lang,
    `❌ Appointment *${appt.appt_no}* on ${scheduling.humanDateTime(appt.scheduled_at)} has been cancelled.\n\nReply *1* if you would like to book another time.`,
    `❌ ${scheduling.humanDateTime(appt.scheduled_at)} அன்றைய முன்பதிவு *${appt.appt_no}* ரத்து செய்யப்பட்டது.\n\nவேறொரு நேரம் பதிவு செய்ய *1* அனுப்பவும்.`
  );
}

function confirmAppointment(waNumber, apptNo, lang = 'en') {
  const appt = db.prepare(
    `SELECT * FROM appointments WHERE UPPER(appt_no) = UPPER(?) AND (guest_phone = ? OR patient_id IN
       (SELECT id FROM patients WHERE whatsapp = ? OR phone = ?))`
  ).get(apptNo, waNumber, waNumber, waNumber);
  if (!appt) return tr(lang, `We could not find appointment *${apptNo}* on this number.`, `உங்கள் எண்ணில் *${apptNo}* என்ற முன்பதிவு கிடைக்கவில்லை.`);
  db.prepare("UPDATE appointments SET status = 'confirmed' WHERE id = ? AND status = 'booked'").run(appt.id);
  return tr(
    lang,
    `👍 Thank you — *${appt.appt_no}* is confirmed for ${scheduling.humanDateTime(appt.scheduled_at)}.\n\nPlease report 15 minutes early and carry a photo ID.`,
    `👍 நன்றி — *${appt.appt_no}* (${scheduling.humanDateTime(appt.scheduled_at)}) உறுதிசெய்யப்பட்டது.\n\n15 நிமிடங்களுக்கு முன்பே அடையாள அட்டையுடன் வரவும்.`
  );
}

function reportStatus(patient, lang = 'en') {
  if (!patient) {
    return tr(
      lang,
      `We could not match this number to a patient record.\n\nPlease call us on ${config.clinic.whatsappNumber} and we will look it up for you.`,
      `இந்த எண்ணுடன் தொடர்புடைய நோயாளி பதிவு கிடைக்கவில்லை.\n\n${config.clinic.whatsappNumber} என்ற எண்ணில் அழைக்கவும்.`
    );
  }
  const rows = db.prepare(
    `SELECT o.order_no, o.status, o.ordered_at,
            (SELECT GROUP_CONCAT(test_name, ', ') FROM lab_order_items
              WHERE order_id = o.id AND parent_item_id IS NULL) AS tests
       FROM lab_orders o WHERE o.patient_id = ? ORDER BY o.id DESC LIMIT 5`
  ).all(patient.id);
  if (!rows.length) {
    return tr(lang, 'You have no diagnostic orders with us yet.\n\nReply *MENU* for other options.',
      'உங்களிடம் தற்போது பரிசோதனை பதிவுகள் எதுவும் இல்லை.\n\n*MENU* என அனுப்பவும்.');
  }
  const label = {
    ordered: tr(lang, '🕐 waiting for the sample', '🕐 மாதிரி எடுக்கப்பட வேண்டும்'),
    sample_collected: tr(lang, '🧪 sample collected', '🧪 மாதிரி சேகரிக்கப்பட்டது'),
    in_process: tr(lang, '⚙️ in process', '⚙️ பரிசோதனையில் உள்ளது'),
    result_entered: tr(lang, '📝 awaiting verification', '📝 சரிபார்ப்பில் உள்ளது'),
    verified: tr(lang, '✅ ready to collect', '✅ தயாராக உள்ளது'),
    reported: tr(lang, '✅ ready to collect', '✅ தயாராக உள்ளது'),
    cancelled: tr(lang, 'cancelled', 'ரத்து செய்யப்பட்டது'),
  };
  return `🧪 *${tr(lang, 'Your diagnostic orders', 'உங்கள் பரிசோதனை பதிவுகள்')}*\n\n` + rows.map((r) =>
    `*${r.order_no}* — ${label[r.status] || r.status}\n_${r.tests || ''}_`
  ).join('\n\n') + tr(
    lang,
    `\n\nReports can be collected from the diagnostics desk during working hours.`,
    `\n\nபரிசோதனை அறிக்கைகளை வேலை நேரத்தில் ஆய்வக கவுண்டரில் பெற்றுக்கொள்ளலாம்.`
  );
}

function logEnquiry({ waNumber, patient, subject, notes, followUp = false }) {
  const enquiryNo = generate('enquiry');
  db.prepare(
    `INSERT INTO enquiries (ref_no, source, name, phone, patient_id, subject, notes, status, follow_up_at)
     VALUES (?, 'whatsapp', ?, ?, ?, ?, ?, 'new', ${followUp ? "datetime('now')" : 'NULL'})`
  ).run(enquiryNo, patient ? `${patient.first_name} ${patient.last_name || ''}`.trim() : 'WhatsApp visitor',
        waNumber, patient ? patient.id : null, subject, notes);
  return enquiryNo;
}

/**
 * Who is in today, read off the duty chart.
 *
 * This used to be two lines of OPD timings typed into the code, which is
 * the sort of thing that is wrong within a month and wrong in a way nobody
 * notices: the clinic changes the chart on the wall and the WhatsApp line
 * keeps promising the old hours. It now answers from the same rota the
 * appointment book books against, so a patient is told what the desk would
 * tell them.
 *
 * Somebody whose doctor is not in today is told when they next are, because
 * "not today" on its own is the answer that makes them ring the landline.
 */
function todaysDoctors() {
  const today = scheduling.dateKey(new Date());
  const duty = dutyChart.onDate(today);

  const sitting = duty.sitting.length
    ? duty.sitting.map((d) => `• *${d.specialty}* — ${d.doctor}\n   🕒 ${d.hours}`
      + `${d.room ? `\n   📍 ${d.room}, ${d.floor}` : ''}`).join('\n')
    : '_No doctor is sitting today._';

  // At most four, and only those we can say something useful about: a wall
  // of "not in today" is not information.
  const later = duty.away.filter((d) => d.next).slice(0, 4)
    .map((d) => `• *${d.specialty}* — ${d.doctor}: ${d.next.day} ${d.next.hours}`);

  return { day: duty.day, date: today, sitting, later };
}

function clinicInfo(lang = 'en') {
  const duty = todaysDoctors();
  return `*${config.clinic.name}*\n_${tr(lang, 'Care • Compassion • Commitment', 'அக்கறை • இரக்கம் • அர்ப்பணிப்பு')}_\n\n` +
    `📍 ${config.clinic.address}\n☎️ ${config.clinic.whatsappNumber}\n✉️ ${config.clinic.email}\n\n` +
    `*${tr(lang, 'Doctors in today', 'இன்று உள்ள மருத்துவர்கள்')}* (${duty.day})\n${duty.sitting}\n` +
    (duty.later.length ? `\n*${tr(lang, 'Next in', 'அடுத்ததாக')}*\n${duty.later.join('\n')}\n` : '') +
    tr(
      lang,
      `\n*Diagnostics*\n• Laboratory  • X-Ray  • Ultrasound (USG)\n*Pharmacy*: 8:00 AM – 9:00 PM\n*Day care & ward*: 24×7\n\nReply *1* to book an appointment, *9* for Homecare, or *MENU* for other options.`,
      `\n*பரிசோதனைகள்*\n• ஆய்வகம்  • எக்ஸ்-ரே  • அல்ட்ராசவுண்ட் (USG)\n*மருந்தகம்*: 8:00 AM – 9:00 PM\n*அவசர / வார்டு சேவை*: 24×7\n\nமருத்துவ முன்பதிவுக்கு *1*, ஹோம்கேருக்கு *9*, அல்லது *MENU* அனுப்பவும்.`
    );
}

// ---------------------------------------------------------------- main router
/**
 * Handle one inbound message. Returns the reply text (already logged and sent),
 * or null when a human has taken the conversation over.
 */
function handleIncoming(waNumber, rawText, options = {}) {
  const interactiveId = options.interactiveId || null;
  const interactiveTitle = options.interactiveTitle || null;

  let text = String(interactiveId || rawText || '').trim();
  const upper = text.toUpperCase();
  const cleanUpper = upper.replace(/[^\w\s]/gi, '').replace(/\s+/g, ' ').trim();
  const patient = findPatient(waNumber);
  const session = getSession(waNumber);
  let ctx = ctxOf(session);

  whatsapp.logMessage({
    waNumber,
    direction: 'in',
    body: interactiveTitle ? `${interactiveTitle}` : (rawText || text),
    messageType: interactiveId ? 'interactive' : 'text',
    payload: options,
    status: 'received',
  });

  const respond = (reply, state = 'idle', context = {}, sendOpts = {}) => {
    setState(waNumber, state, context);
    whatsapp.send(waNumber, reply, sendOpts).catch((err) => console.error('[bot] send:', err.message));
    return reply;
  };

  let lang = getLang(session);
  const normalizeDateInput = (s) => String(s || '')
    .replace(/இன்று/g, 'today')
    .replace(/நாளை/g, 'tomorrow')
    .trim();
  const isTaConfirm = (raw) => /ஆம்|சரி|உறுதி/.test(String(raw || ''));
  const isTaCancel = (raw) => /இல்லை|வேண்டாம்|ரத்து/.test(String(raw || ''));

  // --- a person has taken over: stay quiet ----------------------------------
  if (session.state === 'agent' && !['MENU', 'BOT', 'START'].includes(cleanUpper)) {
    db.prepare("UPDATE whatsapp_sessions SET last_message_at = datetime('now') WHERE wa_number = ?").run(waNumber);
    return null;
  }

  // --- Language selection & switching ---------------------------------------
  const wantsEn = text === 'lang_en' || upper === 'ENGLISH' || (session.state === 'choose_lang' && text.trim() === '1');
  const wantsTa = text === 'lang_ta' || upper === 'TAMIL' || text.trim() === 'தமிழ்' || (session.state === 'choose_lang' && text.trim() === '2');
  if (wantsEn || wantsTa) {
    lang = setLang(waNumber, wantsTa ? 'ta' : 'en');
    const m = menuPayload(patient, lang);
    return respond(m.reply, 'idle', {}, { interactive: m.interactive });
  }

  const wantsLangPicker = (cleanUpper === '0' && ['idle', 'choose_lang'].includes(session.state))
    || ['CMD_CHANGE_LANG', 'LANG', 'LANGUAGE', 'CHANGE LANGUAGE', 'CHANGE_LANGUAGE'].includes(cleanUpper)
    || upper === 'LANG_MENU'
    || text.includes('மொழி');
  if (wantsLangPicker) {
    const lp = languagePrompt(patient, false);
    return respond(lp.reply, lp.state, lp.context, { interactive: lp.interactive });
  }

  // First-time chat: prompt English / Tamil before main menu
  const isExplicitShortcut = /^(cmd_|dept_|doc_|slot_|pat_|hc_|camp_|btn_|cancel_|confirm_)/i.test(text);
  if (!session.preferred_lang) {
    if (!isExplicitShortcut || session.state === 'choose_lang') {
      const lp = languagePrompt(patient, true);
      return respond(lp.reply, lp.state, lp.context, { interactive: lp.interactive });
    }
    lang = setLang(waNumber, 'en');
  } else if (session.state === 'choose_lang') {
    const lp = languagePrompt(patient, false);
    return respond(lp.reply, lp.state, lp.context, { interactive: lp.interactive });
  }

  // --- interactive button commands or global keywords ------------------------
  if (upper === 'CMD_BOOK' || cleanUpper === 'BOOK' || cleanUpper === 'BOOK APPOINTMENT' || cleanUpper.includes('BOOK APPOINTMENT') || text.includes('மருத்துவ முன்பதிவு') || text.includes('🏥 முன்பதிவு') || (cleanUpper === '1' && session.state === 'idle')) {
    const r = startBooking(patient, lang);
    return respond(r.reply, r.state, r.context, { interactive: r.interactive });
  }

  if (upper === 'CMD_MY_APPTS' || cleanUpper === 'MY APPOINTMENTS' || cleanUpper.includes('MY APPOINTMENT') || text.includes('என் பதிவுகள்')) {
    const r = myAppointments(waNumber, patient, lang);
    return typeof r === 'string'
      ? respond(r)
      : respond(r.reply, 'idle', {}, { interactive: r.interactive });
  }

  if (upper === 'CMD_TIMINGS' || cleanUpper.includes('TIMING') || text.includes('நேரம்')) {
    return respond(clinicInfo(lang));
  }

  if (upper === 'CMD_HOMECARE' || cleanUpper === 'HOMECARE' || cleanUpper === 'HOME CARE' || cleanUpper === 'HOME VISIT'
      || text.includes('ஹோம்கேர்') || (cleanUpper === '9' && session.state === 'idle')) {
    const r = startHomecare(waNumber, lang);
    return respond(r.reply, r.state, r.context, { interactive: r.interactive });
  }

  const campEnabled = isCampBookingEnabled();
  if (campEnabled && (
    upper === 'CMD_CAMP' || cleanUpper === 'BOOK FOR CAMP' || cleanUpper === 'BOOK CAMP'
    || cleanUpper === 'HEALTH CAMP' || text.includes('முகாம் பதிவு')
    || (cleanUpper === 'CAMP' && session.state === 'idle')
    || (cleanUpper === '2' && session.state === 'idle')
  )) {
    const r = startCampBooking(waNumber, lang);
    return respond(r.reply, r.state, r.context, { interactive: r.interactive });
  }
  if (!campEnabled && upper === 'CMD_CAMP') {
    const m = menuPayload(patient, lang);
    return respond(
      tr(
        lang,
        `Health Camp booking is not active at the moment.\n\n${m.reply}`,
        `தற்போது மருத்துவ முகாம் முன்பதிவு செயல்பாட்டில் இல்லை.\n\n${m.reply}`
      ),
      'idle',
      {},
      { interactive: m.interactive }
    );
  }

  if (['FEEDBACK', 'COMPLAINT', 'CMD_FEEDBACK'].includes(cleanUpper)) {
    return respond(tr(
      lang,
      `🗣️ *Feedback or complaint*\n\nWhich is it?\n\n*1*. Compliment or feedback\n*2*. Complaint about a service\n*3*. Suggestion`,
      `🗣️ *கருத்து அல்லது புகார்*\n\nஎதை அனுப்ப விரும்புகிறீர்கள்?\n\n*1*. பாராட்டு / கருத்து\n*2*. சேவை குறித்த புகார்\n*3*. ஆலோசனை`
    ), 'feedback_kind', {});
  }

  if (['CMD_MENU', 'MENU', 'HI', 'HAI', 'HELLO', 'HEY', 'START', 'HELP', 'BOT', 'NAMASTE', 'VANAKKAM', 'ASSALAMU ALAIKUM'].includes(upper) || ['HI', 'HELLO', 'HEY', 'START', 'MENU', 'HELP'].includes(cleanUpper) || text.includes('வணக்கம்') || text.includes('முதன்மை மெனு')) {
    const m = menuPayload(patient, lang);
    return respond(m.reply, 'idle', {}, { interactive: m.interactive });
  }

  if (upper.startsWith('CANCEL ') || upper.startsWith('CANCEL_')) {
    const ref = text.replace(/^cancel[ _]/i, '').trim();
    return respond(cancelAppointment(waNumber, ref, lang));
  }
  if (upper.startsWith('CONFIRM ') || upper.startsWith('CONFIRM_')) {
    const ref = text.replace(/^confirm[ _]/i, '').trim();
    return respond(confirmAppointment(waNumber, ref, lang));
  }
  if (['AGENT', 'HUMAN', 'TALK TO AGENT', 'CMD_AGENT'].includes(upper)) {
    const ref = logEnquiry({ waNumber, patient, subject: 'Asked to speak to the team',
      notes: 'Requested a human on WhatsApp', followUp: true });
    return respond(
      tr(
        lang,
        `🙋 One moment — I am connecting you to our team (ref *${ref}*).\n\nSomeone will reply here shortly. For anything urgent, please call ${config.clinic.whatsappNumber}.`,
        `🙋 ஒரு நிமிடம் — எங்கள் குழுவுடன் இணைக்கிறோம் (குறிப்பு எண் *${ref}*).\n\nவிரைவில் இங்கே பதில் அளிக்கப்படும். அவசரத்திற்கு ${config.clinic.whatsappNumber} அழைக்கவும்.`
      ),
      'agent', {});
  }
  if (['STOP', 'UNSUBSCRIBE'].includes(upper)) {
    return respond(tr(lang,
      'You will no longer receive automated messages from us. Reply *START* to opt back in.',
      'இனி தானியங்கி செய்திகள் வராது. மீண்டும் தொடங்க *START* என அனுப்பவும்.'));
  }
  if (['BYE', 'THANKS', 'THANK YOU', 'THANKS!', 'OK'].includes(upper) && session.state === 'idle') {
    return respond(CLOSING(lang));
  }

  // --- Department shortcut selection from any initial state ------------------
  if (text.startsWith('dept_') || (['idle', 'book_department'].includes(session.state) &&
      (text.toLowerCase().includes('general') || text.toLowerCase().includes('consult') || text.toLowerCase().includes('internal')))) {
    const deptId = text.startsWith('dept_') ? Number(text.slice(5)) : 2;
    let dept = db.prepare('SELECT * FROM departments WHERE id = ?').get(deptId);
    if (!dept) {
      dept = db.prepare("SELECT * FROM departments WHERE code = 'IM' OR name LIKE '%Internal%' OR name LIKE '%General%' LIMIT 1").get();
    }
    if (!dept) {
      dept = { id: deptId, name: 'General Consult', displayName: 'General Consult' };
    }
    const doctors = doctorsIn(dept.id);
    const docList = (doctors && doctors.length ? doctors : [
      {
        id: 9,
        name: 'Dr. Imran Sheikh (Consulting Physician)',
        qualification: 'MBBS, MD',
        specialization: 'General Medicine & Family Health',
        fee: 400,
        slotMinutes: 15,
      },
    ]).map((d) => ({
      id: d.id, name: d.name, qualification: d.qualification,
      specialization: d.specialization, fee: d.consult_fee || d.fee || 400, slotMinutes: d.slot_minutes || d.slotMinutes || 15,
    }));
    const p = doctorPrompt(dept, docList, lang);
    ctx = {
      ...ctx, departmentId: dept.id, departmentName: (dept.id === 2 || dept.code === 'IM') ? 'General Consult' : (dept.displayName || dept.name),
      doctors: docList, patientId: patient ? patient.id : null,
    };
    return respond(p.reply, 'book_doctor', ctx, { interactive: p.interactive });
  }

  // --- Doctor shortcut selection from any state -----------------------------
  if (text.startsWith('doc_')) {
    const docId = Number(text.slice(4));
    let doc = db.prepare('SELECT u.id, u.name, dp.consult_fee, dp.slot_minutes, d.name AS dept_name, u.department_id FROM users u LEFT JOIN doctor_profiles dp ON dp.user_id = u.id LEFT JOIN departments d ON d.id = u.department_id WHERE u.id = ?').get(docId);
    if (!doc && ctx.doctors && ctx.doctors.length) {
      doc = ctx.doctors.find((d) => d.id === docId);
    }
    if (!doc) {
      doc = { id: docId, name: 'Dr. Imran Sheikh', consult_fee: 400, slot_minutes: 15, dept_name: 'General Consult', department_id: 2 };
    }
    ctx = {
      ...ctx,
      doctorId: doc.id,
      doctorName: doc.name,
      fee: doc.consult_fee || doc.fee || 400,
      slotMinutes: doc.slot_minutes || doc.slotMinutes || 15,
      departmentId: ctx.departmentId || doc.department_id || 2,
      departmentName: ctx.departmentName || doc.dept_name || 'General Consult',
    };
    const sp = slotPrompt(ctx, lang);
    return respond(sp.reply, sp.state, sp.context, { interactive: sp.interactive });
  }

  // --- Slot shortcut selection -----------------------------------------------
  if (text.startsWith('slot_')) {
    // format: slot_YYYY-MM-DD_HH:MM
    const parts = text.slice(5).split('_');
    if (parts.length >= 2) {
      const date = parts[0];
      const time = parts[1];
      ctx = { ...ctx, date, time, mobile: waNumber };
      const patients = findPatients(waNumber);
      if (patients && patients.length > 0) {
        const prompt = patientSelectPrompt(ctx, patients, lang);
        return respond(prompt.reply, prompt.state, prompt.context, { interactive: prompt.interactive });
      }
      return respond(
        `🕒 ${tr(lang, 'Selected Slot', 'தேர்ந்தெடுத்த நேரம்')}: *${scheduling.humanDate(ctx.date)}* · *${scheduling.to12h(ctx.time)}*\n` +
        `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName || 'Consulting Specialist'}* (${ctx.departmentName || 'General Consult'})\n\n` +
        `👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`,
        'book_name', ctx);
    }
  }

  // --- Homecare Doctor shortcut selection ------------------------------------
  if (text.startsWith('hc_doc_')) {
    const docId = Number(text.slice(7));
    const doc = homecare.getHomecareDoctor(docId);
    if (doc) {
      const sp = hcSelectDoctorStep(waNumber, ctx, doc, lang);
      return respond(sp.reply, sp.state, sp.context, { interactive: sp.interactive });
    }
    return respond(
      tr(
        lang,
        `That doctor is not currently scheduled for Homecare visits. Tap *🏡 Book Homecare* or reply *9* to see active Homecare doctors.`,
        `இந்த மருத்துவர் தற்போது ஹோம்கேர் வருகைக்கு இல்லை. *🏡 ஹோம்கேர் பதிவு* அல்லது *9* அனுப்பவும்.`
      ),
      'idle',
      {}
    );
  }

  // --- Homecare Window shortcut selection (hc_sess_YYYY-MM-DD_HH:MM_HH:MM) ---
  if (text.startsWith('hc_sess_')) {
    const parts = text.slice(8).split('_');
    if (parts.length >= 3 && /^\d{4}-\d{2}-\d{2}$/.test(parts[0])) {
      const date = parts[0];
      const start = parts[1];
      const end = parts[2];
      let winLabel = `${scheduling.to12h(start)} – ${scheduling.to12h(end)}`;
      if (ctx.doctorId) {
        const avail = homecare.availableWindowsForDoctor(ctx.doctorId, date);
        const match = (avail.windows || []).find((w) => w.start_time === start && w.end_time === end);
        if (!match) {
          const sp = hcSlotPrompt(ctx, lang);
          return respond(
            `${tr(lang, 'Sorry, that visiting window is no longer available.', 'மன்னிக்கவும், அந்த நேரம் இப்போது இல்லை.')}\n\n${sp.reply}`,
            sp.state,
            sp.context,
            { interactive: sp.interactive }
          );
        }
        winLabel = match.label;
      }
      const nextCtx = {
        ...ctx,
        mobile: waNumber,
        date,
        time: start,
        timeSlot: winLabel,
      };
      const p = hcPatientPrompt(waNumber, nextCtx, lang);
      return respond(p.reply, p.state, p.context, { interactive: p.interactive });
    }
  }

  // --- Patient shortcut selection from any initial state --------------------
  if (text.startsWith('pat_')) {
    if (text === 'pat_new') {
      ctx = { ...ctx, patientId: null, patientName: null, age: null, gender: null, mobile: waNumber };
      return respond(`👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`, 'book_name', ctx);
    }
    const raw = text.slice(4);
    let selected = null;
    if (raw.startsWith('idx_')) {
      const idx = Number(raw.slice(4));
      selected = (ctx.existingPatients || [])[idx];
    } else {
      const patId = Number(raw);
      selected = (ctx.existingPatients || []).find((p) => p.id === patId);
      if (!selected && !isNaN(patId)) {
        selected = db.prepare('SELECT * FROM patients WHERE id = ?').get(patId);
      }
    }
    if (selected) {
      ctx = {
        ...ctx,
        patientId: selected.id || null,
        patientName: `${selected.first_name} ${selected.last_name || ''}`.trim(),
        age: selected.age_years || null,
        gender: selected.gender || null,
        isRegistered: selected.stage === 'registered',
        mobile: waNumber,
        reason: ctx.reason || 'General consultation',
      };
      const card = confirmationCard(ctx, lang);
      return respond(card.reply, card.state, card.context, { interactive: card.interactive });
    }
  }

  // --- state machine ---------------------------------------------------------
  switch (session.state) {
    case 'idle': {
      switch (text) {
        case '0': {
          const lp = languagePrompt(patient, false);
          return respond(lp.reply, lp.state, lp.context, { interactive: lp.interactive });
        }
        case '1': {
          const r = startBooking(patient, lang);
          return respond(r.reply, r.state, r.context, { interactive: r.interactive });
        }
        case '2': {
          if (campEnabled) {
            const r = startCampBooking(waNumber, lang);
            return respond(r.reply, r.state, r.context, { interactive: r.interactive });
          }
          const r = myAppointments(waNumber, patient, lang);
          return typeof r === 'string'
            ? respond(r)
            : respond(r.reply, 'idle', {}, { interactive: r.interactive });
        }
        case '3': {
          const r = myAppointments(waNumber, patient, lang);
          const textOut = typeof r === 'string' ? r : r.reply;
          return respond(`${textOut}\n\n` +
            tr(
              lang,
              `To cancel, type *CANCEL <reference>* — for example \`CANCEL APT26090001\`.\nTo move an appointment, cancel it and book again with *1*.`,
              `ரத்து செய்ய *CANCEL <பதிவு எண்>* என அனுப்பவும் — எ.கா. \`CANCEL APT26090001\`.\nநேரம் மாற்ற ரத்து செய்துவிட்டு *1* மூலம் மீண்டும் பதிவு செய்யவும்.`
            ));
        }
        case '4': return respond(reportStatus(patient, lang));
        case '5':
          return respond(tr(lang,
            '💊 Please type the medicine names and quantities you need, in one message.',
            '💊 உங்களுக்குத் தேவையான மருந்துகளின் பெயர்கள் மற்றும் அளவை ஒரே செய்தியில் அனுப்பவும்.'),
            'refill_text', {});
        case '6': {
          if (campEnabled) {
            const r = myAppointments(waNumber, patient, lang);
            return typeof r === 'string'
              ? respond(r)
              : respond(r.reply, 'idle', {}, { interactive: r.interactive });
          }
          return respond(tr(
            lang,
            `🗣️ *Feedback or complaint*\n\nWhich is it?\n\n*1*. Compliment or feedback\n*2*. Complaint about a service\n*3*. Suggestion`,
            `🗣️ *கருத்து அல்லது புகார்*\n\nஎதை அனுப்ப விரும்புகிறீர்கள்?\n\n*1*. பாராட்டு / கருத்து\n*2*. சேவை குறித்த புகார்\n*3*. ஆலோசனை`
          ), 'feedback_kind', {});
        }
        case '10': {
          if (campEnabled) {
            return respond(tr(
              lang,
              `🗣️ *Feedback or complaint*\n\nWhich is it?\n\n*1*. Compliment or feedback\n*2*. Complaint about a service\n*3*. Suggestion`,
              `🗣️ *கருத்து அல்லது புகார்*\n\nஎதை அனுப்ப விரும்புகிறீர்கள்?\n\n*1*. பாராட்டு / கருத்து\n*2*. சேவை குறித்த புகார்\n*3*. ஆலோசனை`
            ), 'feedback_kind', {});
          }
          const m = menuPayload(patient, lang);
          return respond(`${tr(lang, 'Sorry, I did not follow that.', 'மன்னிக்கவும், உங்கள் செய்தி புரியவில்லை.')}\n\n${m.reply}`,
            'idle', {}, { interactive: m.interactive });
        }
        case '7': return respond(clinicInfo(lang));
        case '8': {
          const ref = logEnquiry({ waNumber, patient, subject: 'Asked to speak to the team',
            notes: 'Requested a human on WhatsApp', followUp: true });
          return respond(
            tr(
              lang,
              `🙋 Connecting you to our team (ref *${ref}*).\n\nPlease type your question — someone will reply here.\nFor anything urgent, call ${config.clinic.whatsappNumber}.`,
              `🙋 எங்கள் குழுவுடன் இணைக்கிறோம் (குறிப்பு *${ref}*).\n\nஉங்கள் கேள்வியை அனுப்பவும் — விரைவில் பதில் அளிக்கப்படும்.\nஅவசரத்திற்கு ${config.clinic.whatsappNumber} அழைக்கவும்.`
            ), 'agent', {});
        }
        case '9': {
          const r = startHomecare(waNumber, lang);
          return respond(r.reply, r.state, r.context, { interactive: r.interactive });
        }
        default: {
          const m = menuPayload(patient, lang);
          return respond(`${tr(lang, 'Sorry, I did not follow that.', 'மன்னிக்கவும், உங்கள் செய்தி புரியவில்லை.')}\n\n${m.reply}`,
            'idle', {}, { interactive: m.interactive });
        }
      }
    }

    case 'refill_text': {
      const ref = logEnquiry({ waNumber, patient, subject: 'Medicine refill request', notes: text });
      return respond(
        tr(
          lang,
          `💊 Refill request *${ref}* logged.\n\nOur pharmacist will check your last prescription and reply here.\nPlease note: Schedule H medicines need a valid prescription.\n\n${CLOSING(lang)}`,
          `💊 மருந்து மறுஆர்டர் பதிவு செய்யப்பட்டது (*${ref}*).\n\nஎங்கள் மருந்தாளர் உங்கள் பழைய மருந்துச்சீட்டைச் சரிபார்த்து இங்கே பதிலளிப்பார்.\n\n${CLOSING(lang)}`
        ));
    }

    case 'feedback_kind': {
      const kinds = { 1: 'Compliment or feedback', 2: 'Complaint', 3: 'Suggestion' };
      const kind = kinds[text.trim()];
      if (!kind) return respond(tr(lang, 'Please reply *1*, *2* or *3*.', '*1*, *2* அல்லது *3* என அனுப்பவும்.'), 'feedback_kind', ctx);
      return respond(tr(
        lang,
        `Thank you. Please type your ${kind.toLowerCase()} in one message — include the department or doctor if it helps us look into it.`,
        `நன்றி. உங்கள் கருத்தை/புகாரை ஒரே செய்தியில் விரிவாக அனுப்பவும்.`
      ), 'feedback_text', { kind });
    }

    case 'feedback_text': {
      const ref = logEnquiry({ waNumber, patient, subject: ctx.kind || 'Feedback',
        notes: text, followUp: ctx.kind === 'Complaint' });
      return respond(
        tr(
          lang,
          `🙏 Thank you — your ${(ctx.kind || 'feedback').toLowerCase()} is recorded as *${ref}*.\n\n` +
            (ctx.kind === 'Complaint' ? `Our patient-relations team will look into it and get back to you.\n\n` : `We share every message with the team it concerns.\n\n`) +
            CLOSING(lang),
          `🙏 நன்றி — உங்கள் பதிவு *${ref}* என்ற எண்ணில் சேமிக்கப்பட்டது. எங்கள் குழு விரைவில் கவனிக்கும்.\n\n${CLOSING(lang)}`
        ));
    }

    // ------------------------------------------------------- booking steps
    case 'book_department': {
      const idx = pickIndex(text, (ctx.departments || []).length);
      let dept = idx !== null ? ctx.departments[idx] : null;

      // Also try matching by name or alias if not a number
      if (!dept && (ctx.departments || []).length) {
        dept = ctx.departments.find((d) =>
          d.name.toLowerCase().includes(text.toLowerCase()) ||
          (d.displayName && d.displayName.toLowerCase().includes(text.toLowerCase()))
        );
      }

      if (!dept) {
        return respond(`Please reply with a number between 1 and ${(ctx.departments || []).length}.`,
          'book_department', ctx);
      }

      const doctors = doctorsIn(dept.id);
      if (!doctors.length) {
        return respond(`No doctor is consulting in ${dept.name} at the moment. Reply *1* to choose another department.`);
      }
      ctx = { ...ctx, departmentId: dept.id, departmentName: dept.name,
        doctors: doctors.map((d) => ({ id: d.id, name: d.name, qualification: d.qualification,
          specialization: d.specialization, fee: d.consult_fee, slotMinutes: d.slot_minutes })) };
      /*
       * Whether each doctor is in today, and when they next are.
       *
       * Asked here rather than after the patient has chosen, because "Dr
       * Nayaki, Tuesday 7–9 PM" is what decides which name they pick. The
       * answer comes off the duty chart, so it is the same one the desk
       * would give on the phone.
       */
      const todayKey = scheduling.dateKey(new Date());
      const standing = (id) => {
        if (scheduling.isOnLeave(id, todayKey)) return '🔴 Not available today (on leave)';
        const sessions = scheduling.sessionsFor(id, todayKey);
        if (sessions.length) {
          return `🟢 Available today ${sessions.map((w) =>
            `${scheduling.to12h(w.start_time)}–${scheduling.to12h(w.end_time)}`).join(', ')}`;
        }
        const next = dutyChart.nextDay(id, todayKey);
        return next ? `🔸 Next: ${next.day} ${next.hours}` : '🔴 No consulting hours set';
      };

      return respond(
        `👨‍⚕️ *${dept.name}*\n\nPlease choose the doctor number from the list below:\n\n` +
        numbered(ctx.doctors, (d) => `${d.name}${d.qualification ? `\n   _${d.qualification}_` : ''}` +
          `${d.specialization ? `\n   ${d.specialization}` : ''}` +
          `\n   ${standing(d.id)}` +
          `\n   Consultation ${config.clinic.currencySymbol}${d.fee || 0}`) +
        `\n\nReply with the number.`,
        'book_doctor', ctx);
    }

    case 'book_doctor': {
      let doc = null;
      if (text.startsWith('doc_')) {
        const docId = Number(text.slice(4));
        doc = (ctx.doctors || []).find((d) => d.id === docId);
      }
      if (!doc) {
        const idx = pickIndex(text, (ctx.doctors || []).length);
        doc = idx !== null ? ctx.doctors[idx] : null;
      }
      if (!doc && (ctx.doctors || []).length) {
        doc = ctx.doctors.find((d) => d.name.toLowerCase().includes(text.toLowerCase()));
      }
      if (!doc) {
        return respond(`Please reply with a number between 1 and ${(ctx.doctors || []).length}.`, 'book_doctor', ctx);
      }
      ctx = { ...ctx, doctorId: doc.id, doctorName: doc.name, fee: doc.fee, slotMinutes: doc.slotMinutes || 15 };
      const sp = slotPrompt(ctx, lang);
      return respond(sp.reply, sp.state, sp.context, { interactive: sp.interactive });
    }

    case 'book_date': {
      // Check if user selected one of the slot rows (e.g. "1", "2")
      if (ctx.slotRows && ctx.slotRows.length) {
        const slotIdx = pickIndex(text, ctx.slotRows.length);
        if (slotIdx !== null) {
          const chosen = ctx.slotRows[slotIdx];
          ctx = { ...ctx, date: chosen.date, time: chosen.time, mobile: waNumber };
          const patients = findPatients(waNumber);
          if (patients && patients.length > 0) {
            const prompt = patientSelectPrompt(ctx, patients, lang);
            return respond(prompt.reply, prompt.state, prompt.context, { interactive: prompt.interactive });
          }
          return respond(
            `🕒 ${tr(lang, 'Selected Slot', 'தேர்ந்தெடுத்த நேரம்')}: *${scheduling.humanDate(ctx.date)}* · *${scheduling.to12h(ctx.time)}*\n` +
            `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName || 'Consulting Specialist'}* (${ctx.departmentName || 'General Consult'})\n\n` +
            `👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`,
            'book_name', ctx);
        }
      }

      const date = scheduling.parseDate(normalizeDateInput(text));
      if (!date) {
        return respond(tr(lang,
          `Sorry, I could not read that date.\n\nPlease type it like *tomorrow*, *05.09.26* or *5th of September*.`,
          `தேதியைச் சரியாகப் படிக்க முடியவில்லை.\n\n*இன்று*, *நாளை*, அல்லது *05.09.26* போல அனுப்பவும்.`), 'book_date', ctx);
      }
      if (date < scheduling.dateKey(scheduling.getClinicNow())) {
        return respond(tr(lang, 'That date has already passed. Please type a date from today onwards.',
          'கடந்த தேதியைத் தேர்வுசெய்ய முடியாது. இன்று அல்லது வரும் தேதியை அனுப்பவும்.'), 'book_date', ctx);
      }
      if (scheduling.isOnLeave(ctx.doctorId, date)) {
        const open = scheduling.nextAvailableDates(ctx.doctorId, 3);
        return respond(
          tr(lang, `${ctx.doctorName} is not available on ${scheduling.humanDate(date)}.`, `${scheduling.humanDate(date)} அன்று ${ctx.doctorName} விடுப்பில் உள்ளார்.`) +
          (open.length ? `\n\n${tr(lang, 'Next open days', 'அடுத்த நாட்கள்')}: ${open.map((d) => d.label).join(' · ')}\n\n${tr(lang, 'Please type another date.', 'வேறு தேதியை அனுப்பவும்.')}`
                       : `\n\n${tr(lang, 'Please type another date.', 'வேறு தேதியை அனுப்பவும்.')}`), 'book_date', ctx);
      }
      const slots = scheduling.availableSlots(ctx.doctorId, date);
      if (!slots.length) {
        const open = scheduling.nextAvailableDates(ctx.doctorId, 3);
        return respond(
          tr(lang, `Sorry, ${ctx.doctorName} is fully booked on ${scheduling.humanDate(date)}.`, `${scheduling.humanDate(date)} அன்று ${ctx.doctorName}-க்கு நேரங்கள் முடிந்துவிட்டன.`) +
          (open.length ? `\n\n${tr(lang, 'Next open days', 'அடுத்த நாட்கள்')}: ${open.map((d) => d.label).join(' · ')}\n\n${tr(lang, 'Please type another date.', 'வேறு தேதியை அனுப்பவும்.')}`
                       : `\n\n${tr(lang, 'Please type another date.', 'வேறு தேதியை அனுப்பவும்.')}`), 'book_date', ctx);
      }
      ctx = { ...ctx, date };
      return respond(timePrompt(ctx, lang), 'book_time', ctx);
    }

    case 'book_time': {
      const time = scheduling.parseTime(text);
      if (!time) {
        return respond(tr(lang,
          `Sorry, I could not read that time.\n\nPlease type it like *15:00* or *3 pm*.`,
          `நேரத்தைச் சரியாகப் படிக்க முடியவில்லை.\n\n*15:00* அல்லது *3 pm* போல அனுப்பவும்.`), 'book_time', ctx);
      }
      const now = scheduling.getClinicNow();
      const isToday = ctx.date === scheduling.dateKey(now);
      const nowMins = now.getHours() * 60 + now.getMinutes();
      const [th, tm] = time.split(':').map(Number);
      if (isToday && (th * 60 + tm) <= nowMins + 5) {
        const freeLater = scheduling.availableSlots(ctx.doctorId, ctx.date)
          .filter((s) => {
            const [h, m] = s.split(':').map(Number);
            return (h * 60 + m) > nowMins + 5;
          });
        return respond(
          tr(lang, `⚠️ ${scheduling.to12h(time)} has already passed today.\n\n`, `⚠️ இன்று ${scheduling.to12h(time)} நேரம் முடிந்துவிட்டது.\n\n`) +
          (freeLater.length
            ? tr(lang,
                `Upcoming open slots today: ${freeLater.slice(0, 5).map((s) => scheduling.to12h(s)).join(' · ')}\n\nPlease type one of those times, or *tomorrow*.`,
                `இன்று கிடைக்கும் நேரங்கள்: ${freeLater.slice(0, 5).map((s) => scheduling.to12h(s)).join(' · ')}\n\nஅவற்றில் ஒன்றை அல்லது *நாளை* என அனுப்பவும்.`)
            : tr(lang, `There are no more visiting hours left today. Please type *tomorrow* or another date.`,
                `இன்று இனி நேரங்கள் இல்லை. *நாளை* அல்லது வேறு தேதியை அனுப்பவும்.`)),
          'book_time', ctx);
      }
      const near = scheduling.nearestSlots(ctx.doctorId, ctx.date, time);
      if (!near.exact) {
        if (!near.alternatives.length) {
          return respond(tr(lang, `There are no free times left on ${scheduling.humanDate(ctx.date)}.\n\nPlease type another date.`,
            `${scheduling.humanDate(ctx.date)} அன்று நேரங்கள் இல்லை. வேறு தேதியை அனுப்பவும்.`),
            'book_date', ctx);
        }
        return respond(
          tr(lang, `${scheduling.to12h(time)} is not free on ${scheduling.humanDate(ctx.date)}.\n\n`, `${scheduling.humanDate(ctx.date)} அன்று ${scheduling.to12h(time)} கிடைக்கவில்லை.\n\n`) +
          `${tr(lang, 'Closest available', 'அடுத்த கிடைக்கும் நேரங்கள்')}: ${near.alternatives.map((s) => scheduling.to12h(s)).join(' · ')}\n\n` +
          tr(lang, `Please type one of those times, or another date.`, `அவற்றில் ஒரு நேரத்தை அல்லது வேறு தேதியை அனுப்பவும்.`), 'book_time', ctx);
      }
      ctx = { ...ctx, time: near.exact, mobile: waNumber };

      const patients = findPatients(waNumber);
      if (patients && patients.length > 0) {
        const prompt = patientSelectPrompt(ctx, patients, lang);
        return respond(prompt.reply, prompt.state, prompt.context, { interactive: prompt.interactive });
      }
      return respond(
        `🕒 ${tr(lang, 'Selected Slot', 'தேர்ந்தெடுத்த நேரம்')}: *${scheduling.humanDate(ctx.date)}* · *${scheduling.to12h(ctx.time)}*\n` +
        `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName || 'Consulting Specialist'}* (${ctx.departmentName || 'General Consult'})\n\n` +
        `👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`,
        'book_name', ctx);
    }

    case 'book_select_patient': {
      const patients = ctx.existingPatients || [];
      const newOptionIdx = patients.length + 1;

      // Check if user selected "new" / "someone else"
      if (
        text === 'pat_new' ||
        cleanUpper === 'NEW' ||
        cleanUpper === 'ADD' ||
        (cleanUpper === '2' && patients.length === 1) ||
        cleanUpper === String(newOptionIdx) ||
        cleanUpper.includes('SOMEONE ELSE') ||
        cleanUpper.includes('NEW PATIENT') ||
        cleanUpper.includes('NEW') ||
        text.includes('வேறு நபர்')
      ) {
        ctx = { ...ctx, patientId: null, patientName: null, age: null, gender: null, mobile: waNumber };
        return respond(`👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`, 'book_name', ctx);
      }

      // Check if user selected a patient by button/list id (pat_<id>)
      let selected = null;
      if (text.startsWith('pat_')) {
        const raw = text.slice(4);
        if (raw.startsWith('idx_')) {
          const idx = Number(raw.slice(4));
          selected = patients[idx];
        } else {
          const id = Number(raw);
          selected = patients.find((p) => p.id === id);
          if (!selected && !isNaN(id)) {
            selected = db.prepare('SELECT * FROM patients WHERE id = ?').get(id);
          }
        }
      }

      // Check by index number (1, 2, ...)
      if (!selected) {
        const idx = pickIndex(text, patients.length);
        if (idx !== null) {
          selected = patients[idx];
        }
      }

      // Check by patient name match
      if (!selected && text.length >= 2) {
        selected = patients.find((p) => {
          const fn = (p.first_name || '').toLowerCase();
          const ln = (p.last_name || '').toLowerCase();
          const full = `${fn} ${ln}`.trim();
          const query = text.toLowerCase();
          return full.includes(query) || fn.includes(query) || (ln && ln.includes(query));
        });
      }

      if (!selected) {
        return respond(
          tr(lang,
            `Please select a patient by replying with a number between 1 and ${newOptionIdx}, or tap an option below:`,
            `தயவுசெய்து *1* முதல் *${newOptionIdx}* வரை ஒரு எண்ணை அனுப்பவும் அல்லது கீழே உள்ள பட்டியலில் இருந்து தேர்வுசெய்யவும்:`),
          'book_select_patient',
          ctx
        );
      }

      // Existing patient selected!
      ctx = {
        ...ctx,
        patientId: selected.id,
        patientName: `${selected.first_name} ${selected.last_name || ''}`.trim(),
        age: selected.age_years || null,
        gender: selected.gender || null,
        isRegistered: selected.stage === 'registered',
        mobile: waNumber,
        reason: ctx.reason || 'General consultation',
      };
      const card = confirmationCard(ctx, lang);
      return respond(card.reply, card.state, card.context, { interactive: card.interactive });
    }

    case 'book_registered':
    case 'book_mobile': {
      // Direct jump: skip asking for mobile number or registration question
      ctx = { ...ctx, mobile: waNumber };
      if (!ctx.patientName) {
        return respond(`👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`, 'book_name', ctx);
      }
      if (!ctx.age) {
        return respond(`🎂 ${tr(lang, "Please type the patient's *age and gender* (e.g. 34 female or 28):", 'தயவுசெய்து நோயாளியின் *வயது மற்றும் பாலினத்தை* அனுப்பவும் (எ.கா. 34 female அல்லது 28):')}`, 'book_age', ctx);
      }
      if (!ctx.reason) ctx.reason = 'General consultation';
      const card = confirmationCard(ctx, lang);
      return respond(card.reply, card.state, card.context, { interactive: card.interactive });
    }

    case 'book_name': {
      if (text.length < 2) return respond(tr(lang, `Please type the patient's full name:`, 'நோயாளியின் முழு பெயரை அனுப்பவும்:'), 'book_name', ctx);
      ctx = { ...ctx, patientName: text.trim(), mobile: waNumber };
      return respond(`🎂 ${tr(lang, "Please type the patient's *age and gender* (e.g. 34 female or 28):", 'தயவுசெய்து நோயாளியின் *வயது மற்றும் பாலினத்தை* அனுப்பவும் (எ.கா. 34 பெண் / 28 ஆண்):')}`, 'book_age', ctx);
    }

    case 'book_age': {
      const m = text.match(/(\d{1,3})/);
      if (!m) return respond(tr(lang, 'Please type the patient\'s age (e.g. *34* or *34 female*):', 'தயவுசெய்து நோயாளியின் வயதை அனுப்பவும் (எ.கா. *34* அல்லது *34 பெண்*):'), 'book_age', ctx);
      const age = parseInt(m[1], 10);
      const gMatch = text.match(/(female|male|other|\bf\b|\bm\b|பெண்|ஆண்)/i);
      const g = gMatch ? gMatch[1].toLowerCase() : null;
      const gender = g
        ? (g === 'ஆண்' || g.startsWith('m') ? 'male' : (g === 'பெண்' || g.startsWith('f') ? 'female' : 'other'))
        : null;
      ctx = {
        ...ctx,
        age,
        gender,
        mobile: waNumber,
        reason: ctx.reason || 'General consultation',
      };
      const card = confirmationCard(ctx, lang);
      return respond(card.reply, card.state, card.context, { interactive: card.interactive });
    }

    case 'book_reason': {
      ctx.reason = text;
      const card = confirmationCard(ctx, lang);
      return respond(card.reply, card.state, card.context, { interactive: card.interactive });
    }

    case 'book_confirm': {
      if (text === 'btn_confirm' || cleanUpper.includes('CONFIRM') || ['YES', 'Y', 'OK', 'CONFIRMED'].includes(cleanUpper) || isTaConfirm(text)) {
        const r = commitBooking(waNumber, ctx, lang);
        return respond(r.reply, r.state, r.context, { interactive: r.interactive });
      }
      if (text === 'btn_cancel' || cleanUpper.includes('CANCEL') || ['NO', 'N', 'RESTART'].includes(cleanUpper) || isTaCancel(text)) {
        return respond(tr(lang,
          'No problem — nothing has been booked.\n\nReply *1* to start again, or *MENU* for other options.',
          'பரவாயில்லை — முன்பதிவு எதுவும் செய்யப்படவில்லை.\n\nமீண்டும் தொடங்க *1* அல்லது முதன்மை பட்டியலுக்கு *MENU* அனுப்பவும்.'),
          'idle', {}, {
            interactive: {
              type: 'button',
              body: { text: tr(lang, 'Booking was cancelled. What would you like to do next?', 'முன்பதிவு ரத்துசெய்யப்பட்டது. அடுத்து என்ன செய்ய விரும்புகிறீர்கள்?') },
              action: {
                buttons: [
                  { type: 'reply', reply: { id: 'cmd_book', title: tr(lang, '🏥 Book Appointment', '🏥 முன்பதிவு') } },
                  { type: 'reply', reply: { id: 'cmd_my_appts', title: tr(lang, '📅 My Appointments', '📅 என் பதிவுகள்') } },
                ],
              },
            },
          });
      }
      return respond(tr(lang,
        'Please tap *Confirm* or reply *YES* to confirm, or *NO* to start again.',
        'தயவுசெய்து *✅ உறுதிசெய்* தட்டவும் அல்லது *ஆம்* (உறுதி) / *வேண்டாம்* (ரத்து) என அனுப்பவும்.'), 'book_confirm', ctx);
    }

    case 'hc_doctor': {
      const list = (ctx.doctors && ctx.doctors.length) ? ctx.doctors : getHomecareDoctors().doctors;
      let chosen = null;
      if (text.startsWith('hc_doc_')) {
        const docId = Number(text.slice(7));
        chosen = list.find((d) => d.id === docId);
      } else {
        const idx = pickIndex(text, list.length);
        chosen = idx !== null
          ? list[idx]
          : list.find((d) => d.name.toLowerCase().includes(text.trim().toLowerCase()));
      }
      if (!chosen) {
        return respond(tr(lang,
          `Please select a doctor (1–${list.length}), or tap *Select Doctor* above.`,
          `தயவுசெய்து ஒரு மருத்துவரைத் தேர்வுசெய்யவும் (1–${list.length}), அல்லது மேலே *மருத்துவர் தேர்வு* தட்டவும்.`),
          'hc_doctor', { ...ctx, doctors: list });
      }
      const sp = hcSelectDoctorStep(waNumber, ctx, chosen, lang);
      return respond(sp.reply, sp.state, sp.context, { interactive: sp.interactive });
    }

    case 'hc_service': {
      const types = homecare.SERVICE_TYPES;
      let chosen = null;
      if (text.startsWith('hc_svc_')) {
        const val = text.slice(7);
        chosen = types.find((t) => t.value === val);
      } else {
        const idx = pickIndex(text, types.length);
        chosen = idx !== null ? types[idx] : types.find((t) => t.label.toLowerCase().includes(text.toLowerCase()));
      }
      if (!chosen) {
        return respond(tr(lang,
          `Please reply with a number between 1 and ${types.length}.`,
          `தயவுசெய்து 1 முதல் ${types.length} வரை ஒரு எண்ணை அனுப்பவும்.`), 'hc_service', ctx);
      }
      const nextCtx = { ...ctx, mobile: waNumber, hcServiceType: chosen.value, hcServiceLabel: chosen.label };
      const p = hcPatientPrompt(waNumber, nextCtx, lang);
      return respond(p.reply, p.state, p.context, { interactive: p.interactive });
    }

    case 'hc_patient': {
      const list = ctx.existingPatients || [];
      let selected = null;
      if (text === 'hc_pat_new' || Number(text.trim()) === list.length + 1 || text.includes('வேறு நபர்')) {
        return respond(`👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`, 'hc_name', { ...ctx, patientId: null });
      }
      if (text.startsWith('hc_pat_idx_')) {
        selected = list[Number(text.slice(11))];
      } else if (text.startsWith('hc_pat_')) {
        const pid = Number(text.slice(7));
        selected = list.find((p) => p.id === pid) || db.prepare('SELECT * FROM patients WHERE id = ?').get(pid);
      } else {
        const idx = pickIndex(text, list.length);
        if (idx !== null) selected = list[idx];
      }
      if (!selected) {
        return respond(tr(lang,
          `Please reply with a number between 1 and ${list.length + 1}.`,
          `தயவுசெய்து 1 முதல் ${list.length + 1} வரை ஒரு எண்ணை அனுப்பவும்.`), 'hc_patient', ctx);
      }
      const nextCtx = {
        ...ctx,
        patientId: selected.id || null,
        patientName: `${selected.first_name} ${selected.last_name || ''}`.trim(),
      };
      if (nextCtx.date && nextCtx.timeSlot) {
        return respond(
          `📍 ${tr(lang,
            'Please type your full *Home Address & Landmark* (door no, street, area):',
            'தயவுசெய்து உங்கள் *முழு வீட்டு முகவரி & அடையாளத்தை* அனுப்பவும் (வீட்டு எண், தெரு, பகுதி):')}`,
          'hc_address',
          nextCtx
        );
      }
      const dp = hcDatePrompt(nextCtx, lang);
      return respond(dp.reply, dp.state, dp.context, { interactive: dp.interactive });
    }

    case 'hc_name': {
      if (text.trim().length < 2) return respond(tr(lang, `Please type the patient's full name:`, 'நோயாளியின் முழு பெயரை அனுப்பவும்:'), 'hc_name', ctx);
      const nextCtx = { ...ctx, patientId: null, patientName: text.trim() };
      if (nextCtx.date && nextCtx.timeSlot) {
        return respond(
          `📍 ${tr(lang,
            'Please type your full *Home Address & Landmark* (door no, street, area):',
            'தயவுசெய்து உங்கள் *முழு வீட்டு முகவரி & அடையாளத்தை* அனுப்பவும் (வீட்டு எண், தெரு, பகுதி):')}`,
          'hc_address',
          nextCtx
        );
      }
      const dp = hcDatePrompt(nextCtx, lang);
      return respond(dp.reply, dp.state, dp.context, { interactive: dp.interactive });
    }

    case 'hc_date': {
      const rawDate = text.startsWith('hc_date_') ? text.slice(8) : text;
      const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : scheduling.parseDate(normalizeDateInput(rawDate));
      if (!date) {
        return respond(tr(lang,
          'Could not read that date. Please tap *Select Day & Time* above or reply *today*, *tomorrow*, or *DD/MM/YYYY*.',
          'தேதியைச் சரியாகப் படிக்க முடியவில்லை. மேலே *நாள் & நேரம்* தட்டவும் அல்லது *இன்று*, *நாளை*, அல்லது *DD/MM/YYYY* அனுப்பவும்.'), 'hc_date', ctx);
      }
      if (date < scheduling.dateKey(scheduling.getClinicNow())) {
        return respond(tr(lang,
          'That date has already passed. Please choose today or a future date.',
          'கடந்த தேதியைத் தேர்வுசெய்ய முடியாது. இன்று அல்லது வரும் தேதியைத் தேர்வுசெய்யவும்.'), 'hc_date', ctx);
      }
      if (ctx.doctorId) {
        const avail = homecare.availableWindowsForDoctor(ctx.doctorId, date);
        if (avail.reason === 'saturday_off' || avail.reason === 'day_off' || avail.reason === 'on_leave') {
          const schedLabel = avail.doctor ? avail.doctor.schedule_label : (ctx.hcScheduleLabel || 'Sun–Fri · 4:00 PM – 6:00 PM');
          const offReason = avail.reason === 'saturday_off'
            ? tr(lang, 'Saturday is weekly off', 'சனிக்கிழமை வார விடுமுறை')
            : avail.reason === 'on_leave'
              ? tr(lang, 'the doctor is on leave', 'மருத்துவர் விடுப்பில் உள்ளார்')
              : tr(lang, 'not a Homecare visiting day', 'ஹோம்கேர் வருகை நாள் அல்ல');
          return respond(
            tr(lang,
              `❌ *${ctx.doctorName}* is unavailable for Homecare on *${scheduling.humanDate(date)}* (${offReason}).\n\n` +
              `Homecare timings: *${schedLabel}*.\n\n` +
              `Please tap *Select Day & Time* above or type another date.`,
              `❌ *${scheduling.humanDate(date)}* அன்று *${ctx.doctorName}* ஹோம்கேர் வருகைக்கு இல்லை (${offReason}).\n\n` +
              `ஹோம்கேர் நேரம்: *${schedLabel}*.\n\n` +
              `மேலே *நாள் & நேரம்* தட்டவும் அல்லது வேறு தேதியை அனுப்பவும்.`),
            'hc_date',
            ctx
          );
        }
        if (!avail.windows.length) {
          return respond(tr(lang,
            `All Homecare visiting hours for *${ctx.doctorName}* on *${scheduling.humanDate(date)}* have ended for today.\n\nPlease choose another date or tap *Select Day & Time* above.`,
            `*${scheduling.humanDate(date)}* அன்று *${ctx.doctorName}* ஹோம்கேர் நேரங்கள் முடிந்துவிட்டன.\n\nவேறு தேதியை அனுப்பவும் அல்லது மேலே *நாள் & நேரம்* தட்டவும்.`),
            'hc_date',
            ctx
          );
        }
        const tp = hcTimePrompt({
          ...ctx,
          date,
          availableWindows: avail.windows,
          hcHoursLabel: avail.doctor ? avail.doctor.hours_label : ctx.hcHoursLabel,
        }, lang);
        return respond(tp.reply, tp.state, tp.context, { interactive: tp.interactive });
      }
      const tp = hcTimePrompt({ ...ctx, date }, lang);
      return respond(tp.reply, tp.state, tp.context, { interactive: tp.interactive });
    }

    case 'hc_time': {
      const availWins = ctx.availableWindows && ctx.availableWindows.length ? ctx.availableWindows : null;
      let chosenWin = null;
      let timeSlot = null;

      if (availWins) {
        const idx = pickIndex(text, availWins.length);
        if (idx !== null) {
          chosenWin = availWins[idx];
        } else {
          const parsed = homecare.parseWindowRange(text.trim());
          if (parsed) {
            chosenWin = availWins.find((w) => {
              if (parsed.end) return parsed.start >= w.start_time && parsed.end <= w.end_time;
              return parsed.start >= w.start_time && parsed.start < w.end_time;
            });
          }
          if (!chosenWin) {
            chosenWin = availWins.find((w) => w.label.toLowerCase().includes(text.trim().toLowerCase()) || w.shortLabel.toLowerCase() === text.trim().toLowerCase());
          }
        }
        if (!chosenWin) {
          return respond(
            tr(lang,
              `Please choose one of the available timings (${availWins.map((w) => w.label).join(', ')}) or reply *1*–*${availWins.length}*.`,
              `கிடைக்கும் நேரங்களில் ஒன்றைத் தேர்வுசெய்யவும் (${availWins.map((w) => w.label).join(', ')}) அல்லது *1*–*${availWins.length}* அனுப்பவும்.`),
            'hc_time',
            ctx
          );
        }
        timeSlot = chosenWin.label;
      } else {
        const raw = text.startsWith('hc_win_') ? text.slice(7) : text.trim();
        const slot = HC_SLOTS.find((s) => s.key === raw || s.label.toLowerCase().startsWith(raw.toLowerCase()));
        timeSlot = slot ? slot.label : raw;
        if (!timeSlot) return respond(tr(lang, 'Please choose a valid time window.', 'சரியான நேரத்தைத் தேர்வுசெய்யவும்.'), 'hc_time', ctx);
      }

      const nextCtx = { ...ctx, time: chosenWin ? chosenWin.start_time : ctx.time, timeSlot };
      if (!nextCtx.patientName) {
        const p = hcPatientPrompt(waNumber, nextCtx, lang);
        return respond(p.reply, p.state, p.context, { interactive: p.interactive });
      }
      return respond(
        `📍 ${tr(lang,
          'Please type your full *Home Address & Landmark* (door no, street, area):',
          'தயவுசெய்து உங்கள் *முழு வீட்டு முகவரி & அடையாளத்தை* அனுப்பவும் (வீட்டு எண், தெரு, பகுதி):')}`,
        'hc_address',
        nextCtx
      );
    }

    case 'hc_address': {
      if (text.trim().length < 5) {
        return respond(tr(lang,
          'Please enter your complete home address with area/landmark:',
          'பகுதி/அடையாளத்துடன் உங்கள் முழு வீட்டு முகவரியை அனுப்பவும்:'), 'hc_address', ctx);
      }
      const card = hcConfirmationCard({ ...ctx, address: text.trim() }, lang);
      return respond(card.reply, card.state, card.context, { interactive: card.interactive });
    }

    case 'hc_confirm': {
      if (text === 'hc_confirm' || cleanUpper.includes('CONFIRM') || ['YES', 'Y', 'OK'].includes(cleanUpper) || isTaConfirm(text)) {
        const r = commitHomecareBooking(waNumber, ctx, lang);
        return respond(r.reply, r.state, r.context);
      }
      if (text === 'hc_cancel' || cleanUpper.includes('CANCEL') || ['NO', 'N'].includes(cleanUpper) || isTaCancel(text)) {
        return respond(tr(lang,
          'Homecare request cancelled. Reply *9* to book Homecare again, or *MENU* for other options.',
          'ஹோம்கேர் முன்பதிவு ரத்துசெய்யப்பட்டது. மீண்டும் பதிவுசெய்ய *9* அல்லது முதன்மை பட்டியலுக்கு *MENU* அனுப்பவும்.'), 'idle', {}, {
          interactive: {
            type: 'button',
            body: { text: tr(lang, 'Homecare booking cancelled. What would you like to do next?', 'ஹோம்கேர் முன்பதிவு ரத்துசெய்யப்பட்டது. அடுத்து என்ன செய்ய விரும்புகிறீர்கள்?') },
            action: {
              buttons: [
                { type: 'reply', reply: { id: 'cmd_homecare', title: tr(lang, '🏡 Book Homecare', '🏡 ஹோம்கேர் பதிவு') } },
                { type: 'reply', reply: { id: 'cmd_book', title: tr(lang, '🏥 Book Appointment', '🏥 முன்பதிவு') } },
              ],
            },
          },
        });
      }
      return respond(tr(lang,
        'Please tap *✅ Confirm Homecare* or reply *YES* to confirm, or *NO* to cancel.',
        'தயவுசெய்து *✅ உறுதிசெய்* தட்டவும் அல்லது *ஆம்* (உறுதி) / *வேண்டாம்* (ரத்து) என அனுப்பவும்.'), 'hc_confirm', ctx);
    }

    // --------------------------------------------------------- camp booking
    case 'camp_name': {
      const name = text.trim();
      if (name.length < 2) {
        return respond(
          tr(lang, 'Please enter a valid *full name* (at least 2 characters):', 'தயவுசெய்து சரியான *முழு பெயரை* உள்ளிடவும்:'),
          'camp_name',
          ctx
        );
      }
      const p = campMobilePrompt(waNumber, { ...ctx, campName: name }, lang);
      return respond(p.reply, p.state, p.context, { interactive: p.interactive });
    }

    case 'camp_mobile': {
      let mobile = null;
      if (text === 'camp_use_wa') {
        const digits = String(waNumber || '').replace(/[^\d]/g, '');
        if (digits.length >= 10) {
          mobile = digits.length === 10 ? `91${digits}` : digits;
        }
      } else {
        const digits = String(text || '').replace(/[^\d]/g, '');
        if (digits.length >= 10 && digits.length <= 15) {
          mobile = digits.length === 10 ? `91${digits}` : digits;
        }
      }
      if (!mobile) {
        return respond(
          tr(lang,
            'Please enter a valid *10-digit mobile number* (e.g. *9876543210*):',
            'தயவுசெய்து சரியான *10 இலக்க மொபைல் எண்ணை* உள்ளிடவும் (எ.கா. *9876543210*):'),
          'camp_mobile',
          ctx
        );
      }
      const p = campServicePrompt({ ...ctx, campMobile: mobile }, lang);
      return respond(p.reply, p.state, p.context, { interactive: p.interactive });
    }

    case 'camp_service': {
      let chosen = null;
      if (text.startsWith('camp_svc_')) {
        const id = text.slice(9);
        chosen = CAMP_SERVICES.find((s) => s.id === id);
      } else {
        const idx = pickIndex(text, CAMP_SERVICES.length);
        if (idx !== null) {
          chosen = CAMP_SERVICES[idx];
        } else {
          const t = text.trim().toLowerCase();
          if (t.includes('general') || t.includes('genaral') || t.includes('medicine') || text.includes('பொது')) {
            chosen = CAMP_SERVICES[0];
          } else if (t.includes('gyn') || text.includes('மகளிர்')) {
            chosen = CAMP_SERVICES[1];
          }
        }
      }
      if (!chosen) {
        return respond(
          tr(lang,
            `Please reply with *1* or *2*, or tap *Select Service* above.`,
            `தயவுசெய்து *1* அல்லது *2* என அனுப்பவும், அல்லது மேலே *சேவை தேர்வு* தட்டவும்.`),
          'camp_service',
          ctx
        );
      }
      const p = campNotesPrompt({ ...ctx, campService: chosen.label, campDeptCode: chosen.deptCode }, lang);
      return respond(p.reply, p.state, p.context, { interactive: p.interactive });
    }

    case 'camp_notes': {
      const isSkip = text === 'camp_skip_notes'
        || ['SKIP', 'NO', 'NONE', 'NA', 'N A'].includes(cleanUpper)
        || text.trim() === '-'
        || /^(தவிர்|இல்லை)$/i.test(text.trim());
      const campNotes = isSkip ? null : text.trim();
      const r = commitCampEnquiry({ ...ctx, campNotes }, lang);
      return respond(r.reply, r.state, r.context, { interactive: r.interactive });
    }

    default:
      return respond(menuText(patient, lang));
  }
}

/**
 * Close conversations nobody has replied to, quoting the clinic number — the
 * same courtesy a staffed chat line extends before it hangs up.
 */
async function closeIdleConversations(minutes = 30) {
  const stale = db.prepare(
    `SELECT * FROM whatsapp_sessions
      WHERE state NOT IN ('idle')
        AND last_message_at < datetime('now', '-' || ? || ' minutes')`
  ).all(minutes);

  for (const s of stale) {
    await whatsapp.send(s.wa_number,
      `As there has been no reply, I will close this chat for now.\n\n` +
      `If you still need help, just message again or call us on ${config.clinic.whatsappNumber}. ` +
      `Thank you for choosing ${config.clinic.name}. 🙏`).catch(() => {});
    setState(s.wa_number, 'idle', {});
  }
  return stale.length;
}

/** Hand a conversation back to the bot after a person has finished with it. */
function releaseToBot(waNumber) {
  setState(waNumber, 'idle', {});
}

// --------------------------------------------------------- homecare booking
const HC_SLOTS = [
  { key: '1', label: 'Morning (9:00 AM – 1:00 PM)' },
  { key: '2', label: 'Afternoon (1:00 PM – 5:00 PM)' },
  { key: '3', label: 'Evening (5:00 PM – 9:00 PM)' },
];

function getHomecareDoctors() {
  const { hcSvc, doctors } = homecare.homecareDoctors();
  return {
    hcSvc,
    doctors: doctors.map((d) => ({
      id: d.id,
      name: d.name,
      qualification: d.qualification || '',
      specialization: d.specialization || '',
      fee: Number(d.hc_fee || (hcSvc && hcSvc.price) || 400),
      slotMinutes: d.hc_slot_minutes || 30,
      scheduleLabel: d.schedule_label,
      hoursLabel: d.hours_label,
    })),
  };
}

function hcSelectDoctorStep(waNumber, ctx, doc, lang = 'en') {
  const { hcSvc } = homecare.homecareDoctors();
  const nextCtx = {
    ...ctx,
    mobile: waNumber,
    hcServiceType: ctx.hcServiceType || 'doctor_visit',
    hcServiceLabel: ctx.hcServiceLabel || (hcSvc ? hcSvc.name : 'Doctor Home Visit'),
    hcServiceId: ctx.hcServiceId || (hcSvc ? hcSvc.id : null),
    doctorId: doc.id,
    doctorName: doc.name,
    fee: Number(doc.hc_fee || doc.fee || (hcSvc && hcSvc.price) || 400),
    hcScheduleLabel: doc.schedule_label || doc.scheduleLabel || '',
    hcHoursLabel: doc.hours_label || doc.hoursLabel || '4:00 PM – 6:00 PM',
  };
  return hcSlotPrompt(nextCtx, lang);
}

function startHomecare(waNumber, lang = 'en') {
  const { hcSvc, doctors } = getHomecareDoctors();
  const baseCtx = {
    mobile: waNumber,
    hcServiceType: 'doctor_visit',
    hcServiceLabel: hcSvc ? hcSvc.name : 'Doctor Home Visit',
    hcServiceId: hcSvc ? hcSvc.id : null,
    doctors,
  };
  if (!doctors.length) {
    return {
      reply: tr(lang,
        `🏡 *Book Homecare Visit*\n\nHomecare doctor visits are not scheduled yet. Please call us on ${config.clinic.whatsappNumber} or reply *8* to speak to our team.`,
        `🏡 *ஹோம்கேர் வருகை பதிவு*\n\nதற்போது ஹோம்கேர் மருத்துவர் வருகைகள் திட்டமிடப்படவில்லை. தயவுசெய்து ${config.clinic.whatsappNumber} எண்ணை அழைக்கவும் அல்லது *8* என அனுப்பவும்.`),
      state: 'idle',
      context: {},
    };
  }
  const qualText = (d) => {
    const q = d.qualification || '';
    const s = d.specialization ? `(${d.specialization})` : '';
    return [q, s].filter(Boolean).join(' ');
  };
  const reply = tr(lang,
    `🏡 *Book Homecare Visit*\n\nPlease select a doctor for your home visit:\n\n`,
    `🏡 *ஹோம்கேர் வருகை பதிவு*\n\nவீட்டிற்கு வரும் மருத்துவரைத் தேர்வுசெய்யவும்:\n\n`) +
    numbered(doctors, (d) => `${d.name}${qualText(d) ? ` — ${qualText(d)}` : ''}\n   ${d.scheduleLabel} · ${config.clinic.currencySymbol}${d.fee}`) +
    tr(lang,
      `\n\nTap *Select Doctor* below or reply with a number (1–${doctors.length}).`,
      `\n\nகீழே *மருத்துவர் தேர்வு* தட்டவும் அல்லது எண்ணை (1–${doctors.length}) அனுப்பவும்.`);
  const interactive = {
    type: 'list',
    header: { type: 'text', text: tr(lang, '🏡 Homecare Doctors', '🏡 ஹோம்கேர் மருத்துவர்கள்') },
    body: { text: tr(lang,
      'Select a doctor for your homecare visit to view available dates & time slots:',
      'கிடைக்கும் நாட்கள் & நேரங்களைப் பார்க்க மருத்துவரைத் தேர்வுசெய்யவும்:') },
    footer: { text: tr(lang, 'Type MENU to cancel', 'ரத்துசெய்ய MENU அனுப்பவும்') },
    action: {
      button: tr(lang, 'Select Doctor', 'மருத்துவர் தேர்வு'),
      sections: [{
        title: tr(lang, 'Homecare Doctors', 'ஹோம்கேர் மருத்துவர்கள்'),
        rows: doctors.map((d) => {
          const meta = qualText(d);
          const desc = `${meta ? meta + ' · ' : ''}${d.hoursLabel} · ${config.clinic.currencySymbol}${d.fee}`;
          return {
            id: `hc_doc_${d.id}`,
            title: d.name.slice(0, 24),
            description: desc.slice(0, 72),
          };
        }),
      }],
    },
  };
  return { reply, interactive, state: 'hc_doctor', context: baseCtx };
}

function hcSlotPrompt(ctx, lang = 'en') {
  const doc = ctx.doctorId ? homecare.getHomecareDoctor(ctx.doctorId) : null;
  const openDays = ctx.doctorId ? homecare.nextHomecareDates(ctx.doctorId, 8) : [];
  const winRows = [];
  for (const day of openDays) {
    for (const w of (day.windows || [])) {
      if (winRows.length >= 10) break;
      const dayShort = day.label.includes('(today)')
        ? tr(lang, 'Today', 'இன்று')
        : day.label.includes('(tomorrow)')
          ? tr(lang, 'Tomorrow', 'நாளை')
          : day.label.split(' (')[0];
      const title = `${dayShort} ${w.shortLabel}`.slice(0, 24);
      winRows.push({
        id: `hc_sess_${day.date}_${w.start_time}_${w.end_time}`,
        date: day.date,
        start: w.start_time,
        end: w.end_time,
        title,
        description: `${day.label} · ${w.label}`.slice(0, 72),
      });
    }
    if (winRows.length >= 10) break;
  }

  const schedText = doc ? doc.schedule_label : (ctx.hcScheduleLabel || 'Sun–Fri · 4:00 PM – 6:00 PM');
  const reply =
    `🏡 *${tr(lang, 'Homecare', 'ஹோம்கேர்')} — ${ctx.doctorName || tr(lang, 'Doctor Visit', 'மருத்துவர் வருகை')}*\n` +
    (schedText ? `\n_${tr(lang, 'Homecare hours', 'ஹோம்கேர் நேரம்')}:_ ${schedText}\n` : '') +
    (openDays.length ? `\n${tr(lang, 'Upcoming visits', 'வரும் நாட்கள்')}:\n${openDays.slice(0, 5).map((d) => `• ${d.label}: ${d.hours}`).join('\n')}\n` : '') +
    (winRows.length
      ? tr(lang,
          `\nTap *Select Day & Time* below, or type a date (e.g. *tomorrow*).`,
          `\nகீழே *நாள் & நேரம்* தட்டவும் அல்லது தேதியை அனுப்பவும் (எ.கா. *நாளை*).`)
      : tr(lang,
          `\nNo open visiting windows found in the next 3 weeks. Please call ${config.clinic.whatsappNumber}.`,
          `\nஅடுத்த 3 வாரங்களில் ஹோம்கேர் நேரங்கள் இல்லை. தயவுசெய்து ${config.clinic.whatsappNumber} அழைக்கவும்.`));

  const interactive = winRows.length ? {
    type: 'list',
    header: { type: 'text', text: `🕒 ${ctx.doctorName || tr(lang, 'Homecare Timings', 'ஹோம்கேர் நேரம்')}`.slice(0, 60) },
    body: { text: tr(lang,
      `Homecare (${schedText}).\nSelect your preferred day & visiting time window for ${ctx.doctorName || 'your homecare visit'}:`,
      `ஹோம்கேர் (${schedText}).\n${ctx.doctorName || 'மருத்துவர்'} வருகைக்கான நாள் & நேரத்தைத் தேர்வுசெய்யவும்:`) },
    footer: { text: tr(lang, 'Homecare Visiting Windows', 'ஹோம்கேர் வருகை நேரங்கள்') },
    action: {
      button: tr(lang, 'Select Day & Time', 'நாள் & நேரம்'),
      sections: [{
        title: tr(lang, 'Available Timings', 'கிடைக்கும் நேரங்கள்'),
        rows: winRows.map((s) => ({
          id: s.id,
          title: s.title,
          description: s.description,
        })),
      }],
    },
  } : undefined;

  return {
    reply,
    interactive,
    state: winRows.length ? 'hc_date' : 'idle',
    context: winRows.length ? { ...ctx, slotRows: winRows, hcScheduleLabel: schedText } : {},
  };
}

function hcPatientPrompt(waNumber, ctx, lang = 'en') {
  const patients = findPatients(waNumber);
  const slotNote = (ctx.date && ctx.timeSlot)
    ? `🕒 ${scheduling.humanDate(ctx.date)} (${ctx.timeSlot})\n`
    : '';
  const docNote = ctx.doctorName ? `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName}*\n` : '';
  if (patients && patients.length > 0) {
    const reply = `👤 *${tr(lang, 'Who is this Homecare visit for?', 'இந்த ஹோம்கேர் வருகை யாருக்கு?')}*\n\n${docNote}${slotNote}` +
      numbered(patients, (p) => `${p.first_name} ${p.last_name || ''}`.trim() + (p.uhid ? ` (${p.uhid})` : '')) +
      `\n*${patients.length + 1}*. ${tr(lang, 'Someone else (new patient)', 'வேறு நபர் (புதிய நோயாளி)')}` +
      `\n\n${tr(lang, 'Reply with a number.', 'எண்ணை அனுப்பவும்.')}`;
    const rows = patients.slice(0, 8).map((p, idx) => ({
      id: p.id ? `hc_pat_${p.id}` : `hc_pat_idx_${idx}`,
      title: `${p.first_name} ${p.last_name || ''}`.trim().slice(0, 24),
      description: p.uhid || tr(lang, 'Tap to select', 'தேர்வுசெய்ய தட்டவும்'),
    }));
    rows.push({
      id: 'hc_pat_new',
      title: tr(lang, 'Someone else', 'வேறு நபர்'),
      description: tr(lang, 'Enter a new patient name', 'புதிய நோயாளி பெயரை உள்ளிடவும்'),
    });
    return {
      reply,
      interactive: {
        type: 'list',
        header: { type: 'text', text: `👤 ${tr(lang, 'Select Patient', 'நோயாளி தேர்வு')}` },
        body: { text: `${docNote}${slotNote}${tr(lang, 'Who needs the homecare visit?', 'யாருக்கு ஹோம்கேர் வருகை தேவை?')}`.trim() },
        action: { button: tr(lang, 'Select Patient', 'நோயாளி தேர்வு'), sections: [{ title: tr(lang, 'Patients', 'நோயாளிகள்'), rows }] },
      },
      state: 'hc_patient',
      context: { ...ctx, existingPatients: patients },
    };
  }
  return {
    reply: `🏡 *${ctx.hcServiceLabel || tr(lang, 'Homecare Visit', 'ஹோம்கேர் வருகை')}*\n${docNote}${slotNote}\n👤 ${tr(lang, "Please type the *patient's full name*:", 'தயவுசெய்து *நோயாளியின் முழு பெயரை* அனுப்பவும்:')}`,
    state: 'hc_name',
    context: ctx,
  };
}

function hcDatePrompt(ctx, lang = 'en') {
  const today = scheduling.dateKey(scheduling.getClinicNow());
  const tomD = new Date(`${today}T00:00:00Z`);
  tomD.setUTCDate(tomD.getUTCDate() + 1);
  const tomorrow = tomD.toISOString().slice(0, 10);
  return {
    reply: tr(lang,
      `📅 Which *date* would you like the home visit` + (ctx.patientName ? ` for *${ctx.patientName}*` : '') + `?\n\n` +
      `Reply *today*, *tomorrow*, or a date (e.g. *${tomorrow.split('-').reverse().join('/')}*).`,
      `📅 ` + (ctx.patientName ? `*${ctx.patientName}* அவர்களுக்கு ` : '') + `ஹோம்கேர் வருகை எந்த *தேதியில்* வேண்டும்?\n\n` +
      `*இன்று*, *நாளை*, அல்லது தேதி (எ.கா. *${tomorrow.split('-').reverse().join('/')}*) அனுப்பவும்.`),
    interactive: {
      type: 'button',
      body: {
        text: tr(lang,
          `📅 Select preferred date` + (ctx.patientName ? ` for *${ctx.patientName}*` : '') + `:`,
          `📅 ` + (ctx.patientName ? `*${ctx.patientName}* — ` : '') + `விரும்பிய தேதியைத் தேர்வுசெய்யவும்:`),
      },
      action: {
        buttons: [
          { type: 'reply', reply: { id: `hc_date_${today}`, title: tr(lang, '📅 Today', '📅 இன்று') } },
          { type: 'reply', reply: { id: `hc_date_${tomorrow}`, title: tr(lang, '📅 Tomorrow', '📅 நாளை') } },
        ],
      },
    },
    state: 'hc_date',
    context: ctx,
  };
}

function hcTimePrompt(ctx, lang = 'en') {
  const wins = ctx.availableWindows && ctx.availableWindows.length ? ctx.availableWindows : null;
  if (wins) {
    const label = scheduling.humanDate(ctx.date);
    const useButtons = wins.length <= 3;
    return {
      reply: tr(lang,
        `🕒 Homecare timings on *${label}* for *${ctx.doctorName || 'Doctor Visit'}*:\n\n`,
        `🕒 *${label}* அன்று *${ctx.doctorName || 'மருத்துவர்'}* ஹோம்கேர் நேரங்கள்:\n\n`) +
        numbered(wins, (w) => w.label) +
        tr(lang,
          `\n\nPlease tap a timing button or reply *1*${wins.length > 1 ? `–*${wins.length}*` : ''}.`,
          `\n\nநேரத்தைத் தட்டவும் அல்லது *1*${wins.length > 1 ? `–*${wins.length}*` : ''} என அனுப்பவும்.`),
      interactive: useButtons ? {
        type: 'button',
        header: { type: 'text', text: `🕒 ${label}`.slice(0, 60) },
        body: { text: tr(lang,
          `Select Homecare timing for ${ctx.doctorName || 'Doctor Visit'} on *${label}*:`,
          `*${label}* அன்று ${ctx.doctorName || 'மருத்துவர்'} ஹோம்கேர் நேரத்தைத் தேர்வுசெய்யவும்:`) },
        action: {
          buttons: wins.map((w) => ({
            type: 'reply',
            reply: { id: `hc_sess_${ctx.date}_${w.start_time}_${w.end_time}`, title: w.label.slice(0, 20) },
          })),
        },
      } : {
        type: 'list',
        header: { type: 'text', text: `🕒 ${label}`.slice(0, 60) },
        body: { text: tr(lang,
          `Pick a Homecare timing for ${ctx.doctorName || 'Doctor Visit'}:`,
          `${ctx.doctorName || 'மருத்துவர்'} ஹோம்கேர் நேரத்தைத் தேர்வுசெய்யவும்:`) },
        action: {
          button: tr(lang, 'Select Time', 'நேரம் தேர்வு'),
          sections: [{
            title: tr(lang, 'Homecare Timings', 'ஹோம்கேர் நேரங்கள்'),
            rows: wins.slice(0, 10).map((w) => ({
              id: `hc_sess_${ctx.date}_${w.start_time}_${w.end_time}`,
              title: w.label.slice(0, 24),
              description: `${label} · ${tr(lang, 'Homecare Visit', 'ஹோம்கேர் வருகை')}`.slice(0, 72),
            })),
          }],
        },
      },
      state: 'hc_time',
      context: ctx,
    };
  }
  return {
    reply: `🕒 ${tr(lang, `Preferred time window on *${scheduling.humanDate(ctx.date)}*?`, `*${scheduling.humanDate(ctx.date)}* அன்று எந்த நேரம்?`)}\n\n` +
      HC_SLOTS.map((s) => `*${s.key}*. ${s.label}`).join('\n') +
      tr(lang,
        `\n\nReply *1*, *2*, *3* or type a time window (e.g. *4:00 PM – 6:00 PM*).`,
        `\n\n*1*, *2*, *3* என அனுப்பவும் அல்லது நேரத்தைத் தட்டச்சு செய்யவும் (எ.கா. *4:00 PM – 6:00 PM*).`),
    interactive: {
      type: 'button',
      body: { text: `🕒 ${tr(lang, `Preferred time on *${scheduling.humanDate(ctx.date)}*:`, `*${scheduling.humanDate(ctx.date)}* அன்று விரும்பிய நேரம்:`)}` },
      action: {
        buttons: HC_SLOTS.map((s) => ({
          type: 'reply',
          reply: { id: `hc_win_${s.key}`, title: s.label.split(' ')[0] },
        })),
      },
    },
    state: 'hc_time',
    context: ctx,
  };
}

function hcConfirmationCard(ctx, lang = 'en') {
  const reply = `🏡 *${tr(lang, 'Please confirm your Homecare booking', 'உங்கள் ஹோம்கேர் முன்பதிவை உறுதிசெய்யவும்')}*\n\n` +
    (ctx.doctorName ? `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${ctx.doctorName}*\n` : '') +
    `${tr(lang, 'Service', 'சேவை')}: *${ctx.hcServiceLabel || tr(lang, 'Doctor Home Visit', 'மருத்துவர் வீட்டு வருகை')}*\n` +
    `${tr(lang, 'Patient', 'நோயாளி')}: *${ctx.patientName}*\n` +
    `${tr(lang, 'Date', 'தேதி')}: *${scheduling.humanDate(ctx.date)}*\n` +
    `${tr(lang, 'Time', 'நேரம்')}: *${ctx.timeSlot}*\n` +
    `${tr(lang, 'Address', 'முகவரி')}: ${ctx.address}\n` +
    `${tr(lang, 'Mobile', 'மொபைல்')}: ${ctx.mobile}`;
  const interactive = {
    type: 'button',
    header: { type: 'text', text: tr(lang, '🏡 Confirm Homecare', '🏡 ஹோம்கேர் உறுதி') },
    body: { text: reply },
    footer: { text: config.clinic.name },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'hc_confirm', title: tr(lang, '✅ Confirm Homecare', '✅ உறுதிசெய்') } },
        { type: 'reply', reply: { id: 'hc_cancel', title: tr(lang, '❌ Cancel', '❌ ரத்துசெய்') } },
      ],
    },
  };
  return { reply, interactive, state: 'hc_confirm', context: ctx };
}

function commitHomecareBooking(waNumber, ctx, lang = 'en') {
  let created;
  try {
    const waBranch = branches.current() || (branches.defaultBranch() && branches.defaultBranch().id) || null;
    created = homecare.createRequest({
      patientId: ctx.patientId || null,
      patientName: ctx.patientName,
      contactPhone: ctx.mobile || waNumber,
      serviceType: ctx.hcServiceType || 'doctor_visit',
      serviceId: ctx.hcServiceId || null,
      assignedStaffId: ctx.doctorId || null,
      scheduledDate: ctx.date,
      timeSlot: ctx.timeSlot,
      address: ctx.address,
      notes: 'Booked via WhatsApp',
      source: 'whatsapp',
      branchId: waBranch,
    });
  } catch (err) {
    return {
      reply: tr(lang,
        `❌ Could not complete booking: ${err.message}\n\nPlease tap *🏡 Book Homecare* or reply *9* to pick another slot.`,
        `❌ முன்பதிவு செய்ய முடியவில்லை: ${err.message}\n\n*🏡 ஹோம்கேர் பதிவு* தட்டவும் அல்லது *9* அனுப்பவும்.`),
      state: 'idle',
      context: {},
    };
  }
  const reply = `✅ *${tr(lang, 'Homecare Booking Confirmed!', 'ஹோம்கேர் முன்பதிவு உறுதிசெய்யப்பட்டது!')}*\n\n` +
    `${tr(lang, 'Reference', 'குறிப்பு எண்')}: *${created.hc_no}*\n` +
    (created.assigned_staff_name || ctx.doctorName ? `${tr(lang, 'Doctor', 'மருத்துவர்')}: *${created.assigned_staff_name || ctx.doctorName}*\n` : '') +
    `${tr(lang, 'Service', 'சேவை')}: ${ctx.hcServiceLabel || tr(lang, 'Doctor Home Visit', 'மருத்துவர் வீட்டு வருகை')}\n` +
    `${tr(lang, 'Patient', 'நோயாளி')}: ${created.patient_name}\n` +
    `${tr(lang, 'Date', 'தேதி')}: ${scheduling.humanDate(created.scheduled_date)}\n` +
    `${tr(lang, 'Time', 'நேரம்')}: ${created.time_slot || tr(lang, 'Flexible', 'நெகிழ்வான நேரம்')}\n` +
    `${tr(lang, 'Address', 'முகவரி')}: ${created.address}\n\n` +
    tr(lang,
      `Our Homecare team has scheduled this visit. We will call you before arrival.\nTo cancel, reply *CANCEL ${created.hc_no}*.\n\n${CLOSING(lang)}`,
      `எங்கள் ஹோம்கேர் குழு இந்த வருகையைத் திட்டமிட்டுள்ளது. வருவதற்கு முன் உங்களை அழைப்போம்.\nரத்துசெய்ய *CANCEL ${created.hc_no}* என அனுப்பவும்.\n\n${CLOSING(lang)}`);
  return { reply, state: 'idle', context: {} };
}

module.exports = {
  handleIncoming, getSession, setState, findPatient, findPatients, menuText, MENU, CAMP_MENU,
  isCampBookingEnabled, closeIdleConversations, releaseToBot,
};

// ------------------------------------------------------------- camp booking
const CAMP_SERVICES = [
  {
    id: 'general_medicine',
    deptCode: 'IM',
    label: 'General Medicine',
    taLabel: 'பொது மருத்துவம் (General Medicine)',
    desc: 'General physician consultation & health check',
    taDesc: 'பொது மருத்துவ ஆலோசனை & பரிசோதனை',
  },
  {
    id: 'gynecology',
    deptCode: 'GYN',
    label: 'Gynecology',
    taLabel: 'மகளிர் மருத்துவம் (Gynecology)',
    desc: "Women's health consultation & check-up",
    taDesc: 'மகளிர் நல ஆலோசனை & பரிசோதனை',
  },
];

function startCampBooking(waNumber, lang = 'en') {
  return {
    reply: tr(
      lang,
      `⛺ *Book for Camp*\n\n👤 Please enter your *full name*:`,
      `⛺ *முகாம் முன்பதிவு*\n\n👤 தயவுசெய்து உங்கள் *முழு பெயரை* உள்ளிடவும்:`
    ),
    state: 'camp_name',
    context: { source: 'camp', waNumber },
  };
}

function campMobilePrompt(waNumber, ctx, lang = 'en') {
  const digits = String(waNumber || '').replace(/[^\d]/g, '');
  const hasWa = digits.length >= 10;
  const reply =
    `⛺ *${tr(lang, 'Book for Camp', 'முகாம் முன்பதிவு')}*\n` +
    `👤 ${tr(lang, 'Name', 'பெயர்')}: *${ctx.campName}*\n\n` +
    `📱 ${tr(lang, 'Please enter your *mobile number*:', 'தயவுசெய்து உங்கள் *மொபைல் எண்ணை* உள்ளிடவும்:')}` +
    (hasWa
      ? tr(lang, `\n\nOr tap *Use This Number* below to use *${waNumber}*.`, `\n\nஅல்லது *${waNumber}* பயன்படுத்த கீழே *இந்த எண்* தட்டவும்.`)
      : '');
  const interactive = hasWa ? {
    type: 'button',
    header: { type: 'text', text: tr(lang, '📱 Mobile Number', '📱 மொபைல் எண்') },
    body: {
      text: tr(
        lang,
        `Name: *${ctx.campName}*\n\nPlease enter a 10-digit mobile number, or tap below to use *${waNumber}*:`,
        `பெயர்: *${ctx.campName}*\n\n10 இலக்க மொபைல் எண்ணை உள்ளிடவும், அல்லது *${waNumber}* பயன்படுத்த தட்டவும்:`
      ),
    },
    footer: { text: tr(lang, 'Type MENU to cancel', 'ரத்துசெய்ய MENU அனுப்பவும்') },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'camp_use_wa', title: tr(lang, '📱 Use This Number', '📱 இந்த எண்') } },
      ],
    },
  } : undefined;
  return { reply, interactive, state: 'camp_mobile', context: ctx };
}

function campServicePrompt(ctx, lang = 'en') {
  const reply =
    `⛺ *${tr(lang, 'Book for Camp', 'முகாம் முன்பதிவு')}*\n` +
    `👤 ${tr(lang, 'Name', 'பெயர்')}: *${ctx.campName}*\n` +
    `📱 ${tr(lang, 'Mobile', 'மொபைல்')}: *${ctx.campMobile}*\n\n` +
    `🩺 ${tr(lang, 'Please select a *service* from the list below:', 'கீழே உள்ள பட்டியலில் இருந்து *சேவையைத்* தேர்வுசெய்யவும்:')}\n\n` +
    numbered(CAMP_SERVICES, (s) => (lang === 'ta' ? s.taLabel : s.label)) +
    tr(
      lang,
      `\n\nReply with *1* or *2*, or tap *Select Service* below.`,
      `\n\n*1* அல்லது *2* என அனுப்பவும், அல்லது கீழே *சேவை தேர்வு* தட்டவும்.`
    );
  const interactive = {
    type: 'list',
    header: { type: 'text', text: tr(lang, '⛺ Health Camp Services', '⛺ மருத்துவ முகாம் சேவைகள்') },
    body: {
      text: tr(
        lang,
        'Please select the service you need for the Health Camp:',
        'மருத்துவ முகாமுக்குத் தேவையான சேவையைத் தேர்ந்தெடுக்கவும்:'
      ),
    },
    footer: { text: tr(lang, 'Type MENU to cancel', 'ரத்துசெய்ய MENU அனுப்பவும்') },
    action: {
      button: tr(lang, 'Select Service', 'சேவை தேர்வு'),
      sections: [{
        title: tr(lang, 'Camp Services', 'முகாம் சேவைகள்'),
        rows: CAMP_SERVICES.map((s) => ({
          id: `camp_svc_${s.id}`,
          title: s.label.slice(0, 24),
          description: tr(lang, s.desc, s.taDesc).slice(0, 72),
        })),
      }],
    },
  };
  return { reply, interactive, state: 'camp_service', context: ctx };
}

function campNotesPrompt(ctx, lang = 'en') {
  const reply =
    `⛺ *${tr(lang, 'Book for Camp', 'முகாம் முன்பதிவு')}*\n` +
    `👤 ${tr(lang, 'Name', 'பெயர்')}: *${ctx.campName}*\n` +
    `📱 ${tr(lang, 'Mobile', 'மொபைல்')}: *${ctx.campMobile}*\n` +
    `🩺 ${tr(lang, 'Service', 'சேவை')}: *${ctx.campService}*\n\n` +
    `📝 ${tr(
      lang,
      'Please enter any *notes* or health details *(optional)*, or tap *Skip Notes* / reply *SKIP*:',
      'ஏதேனும் *குறிப்புகள்* இருந்தால் உள்ளிடவும் *(விருப்பத்தேர்வு)*, அல்லது *தவிர்* / *SKIP* என அனுப்பவும்:'
    )}`;
  const interactive = {
    type: 'button',
    header: { type: 'text', text: tr(lang, '📝 Notes (Optional)', '📝 குறிப்புகள் (விருப்பத்தேர்வு)') },
    body: {
      text: tr(
        lang,
        `Service: *${ctx.campService}*\n\nAdd any notes (optional), or tap *Skip Notes* to complete your registration:`,
        `சேவை: *${ctx.campService}*\n\nகுறிப்புகள் ஏதேனும் இருந்தால் அனுப்பவும், அல்லது *தவிர்* தட்டவும்:`
      ),
    },
    footer: { text: config.clinic.name },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'camp_skip_notes', title: tr(lang, '⏭️ Skip Notes', '⏭️ தவிர் (Skip)') } },
      ],
    },
  };
  return { reply, interactive, state: 'camp_notes', context: ctx };
}

function commitCampEnquiry(ctx, lang = 'en') {
  let deptId = null;
  try {
    const dept = db.prepare('SELECT id FROM departments WHERE code = ? LIMIT 1').get(ctx.campDeptCode);
    if (dept) deptId = dept.id;
  } catch (_) {}

  let matchedPatient = null;
  try {
    const digits = String(ctx.campMobile || '').replace(/[^\d]/g, '');
    const last10 = digits.slice(-10);
    const firstName = String(ctx.campName || '').trim().split(/\s+/)[0];
    if (last10 && firstName) {
      matchedPatient = db.prepare(
        `SELECT id FROM patients
          WHERE (phone = ? OR whatsapp = ? OR phone LIKE ? OR whatsapp LIKE ?)
            AND LOWER(first_name) = LOWER(?)
          ORDER BY id DESC LIMIT 1`
      ).get(digits, digits, `%${last10}`, `%${last10}`, firstName);
    }
  } catch (_) {}

  const refNo = generate('enquiry');
  db.prepare(
    `INSERT INTO enquiries (ref_no, source, name, phone, patient_id, department_id, subject, notes, status)
     VALUES (?, 'camp', ?, ?, ?, ?, ?, ?, 'new')`
  ).run(
    refNo,
    ctx.campName,
    ctx.campMobile,
    matchedPatient ? matchedPatient.id : null,
    deptId,
    ctx.campService,
    ctx.campNotes || null
  );

  const reply =
    `✅ *${tr(lang, 'Health Camp Registration Confirmed!', 'மருத்துவ முகாம் பதிவு உறுதிசெய்யப்பட்டது!')}*\n\n` +
    `${tr(lang, 'Reference', 'குறிப்பு எண்')}: *${refNo}*\n` +
    `${tr(lang, 'Source', 'மூலம்')}: *Health Camp*\n` +
    `${tr(lang, 'Name', 'பெயர்')}: ${ctx.campName}\n` +
    `${tr(lang, 'Mobile', 'மொபைல்')}: ${ctx.campMobile}\n` +
    `${tr(lang, 'Service', 'சேவை')}: ${ctx.campService}\n` +
    (ctx.campNotes ? `${tr(lang, 'Notes', 'குறிப்புகள்')}: ${ctx.campNotes}\n` : '') +
    `\n📍 ${config.clinic.address}\n☎️ ${config.clinic.whatsappNumber}\n\n` +
    tr(
      lang,
      `Your Health Camp enquiry has been recorded. Our team will contact you shortly.\n\n`,
      `உங்கள் மருத்துவ முகாம் பதிவு சேமிக்கப்பட்டது. எங்கள் குழு விரைவில் உங்களைத் தொடர்பு கொள்ளும்.\n\n`
    ) +
    CLOSING(lang);

  const interactive = {
    type: 'button',
    header: { type: 'text', text: tr(lang, '✅ Camp Booking Confirmed', '✅ முகாம் பதிவு உறுதி') },
    body: {
      text:
        `*${tr(lang, 'Reference', 'குறிப்பு எண்')}:* ${refNo}\n` +
        `*${tr(lang, 'Source', 'மூலம்')}:* Health Camp\n` +
        `*${tr(lang, 'Name', 'பெயர்')}:* ${ctx.campName}\n` +
        `*${tr(lang, 'Mobile', 'மொபைல்')}:* ${ctx.campMobile}\n` +
        `*${tr(lang, 'Service', 'சேவை')}:* ${ctx.campService}\n` +
        (ctx.campNotes ? `*${tr(lang, 'Notes', 'குறிப்புகள்')}:* ${ctx.campNotes}\n` : '') +
        `\n` +
        tr(
          lang,
          'Thank you! Your Health Camp registration has been saved.',
          'நன்றி! உங்கள் மருத்துவ முகாம் பதிவு சேமிக்கப்பட்டது.'
        ),
    },
    footer: { text: config.clinic.name },
    action: {
      buttons: [
        { type: 'reply', reply: { id: 'cmd_menu', title: tr(lang, '📋 Main Menu', '📋 முதன்மை மெனு') } },
        { type: 'reply', reply: { id: 'cmd_book', title: tr(lang, '🏥 Book Appointment', '🏥 முன்பதிவு') } },
      ],
    },
  };

  return { reply, interactive, state: 'idle', context: {}, refNo };
}
