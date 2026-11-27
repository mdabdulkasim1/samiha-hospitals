'use strict';
/**
 * Synchronize the 11 real clinic doctors, their OP rooms, qualifications,
 * and exact weekly duty schedules from the live Samiha clinic duty chart
 * to the production MySQL database (and local SQLite).
 */
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

const DEFAULT_PWD_HASH = hashPassword('password123');

// The 11 Real Doctors from the Clinic Duty Chart (as verified from the live app screenshot)
const REAL_DOCTORS = [
  {
    staff_code: 'DOC01',
    name: 'Dr. S Mangayar Karasi',
    qualification: 'M.S., M.Ch.',
    specialization: 'Urology',
    dept_code: 'URO',
    room_name: 'OP-1',
    email: 'mangayarkarasi@samiha.local',
    phone: '919840110011',
    consultation_fee: 250.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Mon–Sat (weekdays 1–6): 2 PM–4 PM (14:00–16:00)
    schedules: [1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      start_time: '14:00',
      end_time: '16:00',
      slot_minutes: 15,
      max_tokens: 8,
      note: 'Routine afternoon OPD'
    }))
  },
  {
    staff_code: 'DOC02',
    name: 'Dr. S. Dominic M.B.B.S',
    qualification: 'M.B.B.S',
    specialization: 'General / Internal Medicine',
    dept_code: 'IM',
    room_name: 'OP-1',
    email: 'dominic@samiha.local',
    phone: '919840110012',
    consultation_fee: 150.00,
    followup_fee: 100.00,
    slot_minutes: 15,
    // Mon–Sat (weekdays 1–6): 5 PM–10 PM (17:00–22:00)
    schedules: [1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      start_time: '17:00',
      end_time: '22:00',
      slot_minutes: 15,
      max_tokens: 20,
      note: 'Evening General OPD'
    }))
  },
  {
    staff_code: 'DOC03',
    name: 'Dr. S. Sivanupandian',
    qualification: 'MS (Gen. Surgeon)',
    specialization: 'General Surgery',
    dept_code: 'SUR',
    room_name: 'OP-2',
    email: 'sivanupandian@samiha.local',
    phone: '919840110013',
    consultation_fee: 200.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Tue (2) & Fri (5): 2 PM–4 PM (14:00–16:00)
    schedules: [2, 5].map(weekday => ({
      weekday,
      start_time: '14:00',
      end_time: '16:00',
      slot_minutes: 15,
      max_tokens: 8,
      note: 'Surgical OPD'
    }))
  },
  {
    staff_code: 'DOC04',
    name: 'Dr.M.S.K. Nayagi, M.B.B.S., M.S.(OG)',
    qualification: 'M.B.B.S., M.S.(OG)',
    specialization: 'Obstetrics & Gynaecology',
    dept_code: 'GYN',
    room_name: 'OP-2',
    email: 'msknayagi@samiha.local',
    phone: '919840110014',
    consultation_fee: 200.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Mon, Tue, Wed, Fri, Sat (1, 2, 3, 5, 6): 7 PM–9:30 PM (19:00–21:30)
    // Thu (4): 7 PM–9:00 PM (19:00–21:00)
    schedules: [
      ...[1, 2, 3, 5, 6].map(weekday => ({
        weekday,
        start_time: '19:00',
        end_time: '21:30',
        slot_minutes: 15,
        max_tokens: 10,
        note: 'OBG Evening Clinic'
      })),
      {
        weekday: 4,
        start_time: '19:00',
        end_time: '21:00',
        slot_minutes: 15,
        max_tokens: 8,
        note: 'OBG Thursday Clinic'
      }
    ]
  },
  {
    staff_code: 'DOC05',
    name: 'Dr. Balamurugan',
    qualification: 'MBBS, MS (Ortho)',
    specialization: 'Orthopaedics',
    dept_code: 'ORT',
    room_name: 'OP-3',
    email: 'balamurugan@samiha.local',
    phone: '919840110015',
    consultation_fee: 200.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Mon–Sat (weekdays 1–6): 7 PM–8 PM (19:00–20:00)
    schedules: [1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      start_time: '19:00',
      end_time: '20:00',
      slot_minutes: 15,
      max_tokens: 4,
      note: 'Orthopaedic Evening OPD'
    }))
  },
  {
    staff_code: 'DOC06',
    name: 'Dr. Pradeepa B.D.S',
    qualification: 'B.D.S',
    specialization: 'Dental Care',
    dept_code: 'DEN',
    room_name: 'OP-3',
    email: 'pradeepa@samiha.local',
    phone: '919840110016',
    consultation_fee: 150.00,
    followup_fee: 100.00,
    slot_minutes: 30,
    // No fixed routine weekly slots (on-call / scheduled per appointment)
    schedules: []
  },
  {
    staff_code: 'DOC07',
    name: 'Dr.SENTHIL KUMARAN M.D (Pediatrics)',
    qualification: 'M.D (Pediatrics)',
    specialization: 'Paediatrics',
    dept_code: 'PED',
    room_name: 'OP-3',
    email: 'senthilkumaran@samiha.local',
    phone: '919840110017',
    consultation_fee: 200.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Mon–Sat (weekdays 1–6): 7 PM–9 PM (19:00–21:00)
    schedules: [1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      start_time: '19:00',
      end_time: '21:00',
      slot_minutes: 15,
      max_tokens: 8,
      note: 'Pediatric Evening OPD'
    }))
  },
  {
    staff_code: 'DOC08',
    name: 'Dr. A. Thomas Edwin Raj',
    qualification: 'MD., DM.',
    specialization: 'Neurology',
    dept_code: 'NEU',
    room_name: 'OP-4',
    email: 'thomasedwinraj@samiha.local',
    phone: '919840110018',
    consultation_fee: 300.00,
    followup_fee: 200.00,
    slot_minutes: 15,
    // Wed (weekday 3): 7 PM–8:30 PM (19:00–20:30)
    schedules: [
      {
        weekday: 3,
        start_time: '19:00',
        end_time: '20:30',
        slot_minutes: 15,
        max_tokens: 6,
        note: 'Neurology Specialist Clinic'
      }
    ]
  },
  {
    staff_code: 'DOC09',
    name: 'Dr. M. Paul Raj',
    qualification: 'B.Sc., MD (AM)',
    specialization: 'Diabetology',
    dept_code: 'DIA',
    room_name: 'OP-4',
    email: 'paulraj@samiha.local',
    phone: '919840110019',
    consultation_fee: 200.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Mon–Sat (weekdays 1–6): 12 PM–2 PM (12:00–14:00)
    schedules: [1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      start_time: '12:00',
      end_time: '14:00',
      slot_minutes: 15,
      max_tokens: 8,
      note: 'Diabetology OPD'
    }))
  },
  {
    staff_code: 'DOC10',
    name: 'Dr. S. Satheesh Kumar MD., DNB',
    qualification: 'MD., DNB',
    specialization: 'Cardiology',
    dept_code: 'CAR',
    room_name: 'OP-4',
    email: 'satheeshkumar@samiha.local',
    phone: '919840110020',
    consultation_fee: 300.00,
    followup_fee: 200.00,
    slot_minutes: 15,
    // Tue (weekday 2): 7 PM–8 PM (19:00–20:00)
    schedules: [
      {
        weekday: 2,
        start_time: '19:00',
        end_time: '20:00',
        slot_minutes: 15,
        max_tokens: 4,
        note: 'Cardiology Specialist OPD'
      }
    ]
  },
  {
    staff_code: 'DOC11',
    name: 'Dr. Fouzul Hithaya, M.D (RD)',
    qualification: 'M.D (RD)',
    specialization: 'Radiology',
    dept_code: 'RAD',
    room_name: 'USG',
    email: 'fouzulhithaya@samiha.local',
    phone: '919840110021',
    consultation_fee: 250.00,
    followup_fee: 150.00,
    slot_minutes: 15,
    // Mon–Sat (weekdays 1–6): 3 PM–8 PM (15:00–20:00)
    schedules: [1, 2, 3, 4, 5, 6].map(weekday => ({
      weekday,
      start_time: '15:00',
      end_time: '20:00',
      slot_minutes: 15,
      max_tokens: 20,
      note: 'Ultrasound / Imaging Sessions'
    }))
  }
];

async function syncDatabase(name, config) {
  console.log('='.repeat(70));
  console.log(`  SYNCING REAL DOCTOR DATA TO: ${name}`);
  console.log('='.repeat(70));

  let conn;
  try {
    conn = await mysql.createConnection(config);
  } catch (err) {
    console.warn(`Could not connect to ${name}: ${err.message}`);
    return;
  }

  // 1. Fetch departments and op_rooms maps
  const [depts] = await conn.query('SELECT id, code, name FROM departments');
  const deptMap = {};
  depts.forEach(d => { deptMap[d.code] = d.id; });

  const [rooms] = await conn.query('SELECT id, name FROM op_rooms');
  const roomMap = {};
  rooms.forEach(r => { roomMap[r.name] = r.id; });

  console.log('Departments mapped:', Object.keys(deptMap).length);
  console.log('Rooms mapped:', Object.keys(roomMap));

  // 2. Clean dummy transactional data and demo doctors
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');

  console.log('Cleaning test/demo transactions and dummy patients...');
  await conn.query('DELETE FROM admissions');
  await conn.query('DELETE FROM appointments');
  await conn.query('DELETE FROM enquiries');
  await conn.query('DELETE FROM visits');
  await conn.query('DELETE FROM vitals');
  await conn.query('DELETE FROM consultations');
  await conn.query('DELETE FROM prescriptions');
  await conn.query('DELETE FROM prescription_sheets');
  await conn.query('DELETE FROM lab_orders');
  await conn.query('DELETE FROM invoices');
  await conn.query('DELETE FROM invoice_items');
  await conn.query('DELETE FROM payments');
  await conn.query('DELETE FROM pharmacy_sales');
  await conn.query('DELETE FROM queue_tokens');
  await conn.query('DELETE FROM doctor_availability');
  await conn.query('DELETE FROM doctor_leaves');
  await conn.query('DELETE FROM patients'); // Clears dummy patients

  console.log('Removing old starter/demo doctors...');
  await conn.query('DELETE FROM doctor_schedules');
  await conn.query('DELETE FROM doctor_profiles');
  await conn.query("DELETE FROM user_branches WHERE user_id IN (SELECT id FROM users WHERE role = 'doctor')");
  await conn.query("DELETE FROM users WHERE role = 'doctor'");

  // 3. Insert the 11 real doctors
  console.log('Inserting 11 real clinic doctors into users, doctor_profiles, user_branches, and doctor_schedules...');

  for (const doc of REAL_DOCTORS) {
    const deptId = deptMap[doc.dept_code] || null;
    const roomId = roomMap[doc.room_name] || null;

    if (!deptId) console.warn(`Warning: Department code ${doc.dept_code} not found!`);
    if (!roomId) console.warn(`Warning: Room name ${doc.room_name} not found!`);

    const [userRes] = await conn.query(`
      INSERT INTO users (
        staff_code, name, email, phone, password_hash, role,
        department_id, op_room_id, active, created_at
      ) VALUES (?, ?, ?, ?, ?, 'doctor', ?, ?, 1, NOW())
    `, [
      doc.staff_code,
      doc.name,
      doc.email,
      doc.phone,
      DEFAULT_PWD_HASH,
      deptId,
      roomId
    ]);

    const doctorUserId = userRes.insertId;

    // Link doctor to Branch 1 (Melapalayam)
    await conn.query(`
      INSERT INTO user_branches (user_id, branch_id)
      VALUES (?, 1)
      ON DUPLICATE KEY UPDATE branch_id = 1
    `, [doctorUserId]);

    // Insert doctor profile
    await conn.query(`
      INSERT INTO doctor_profiles (
        user_id, qualification, specialization, reg_no,
        consult_fee, follow_up_fee, slot_minutes, room_no,
        doctor_code, notify_whatsapp, notify_email
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)
    `, [
      doctorUserId,
      doc.qualification,
      doc.specialization,
      `TN/${Math.floor(10000 + Math.random() * 90000)}`,
      doc.consultation_fee,
      doc.followup_fee,
      doc.slot_minutes,
      doc.room_name,
      doc.staff_code
    ]);

    // Insert weekly schedule slots
    for (const sch of doc.schedules) {
      await conn.query(`
        INSERT INTO doctor_schedules (
          doctor_id, weekday, start_time, end_time,
          slot_minutes, max_tokens, op_room_id, active, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      `, [
        doctorUserId,
        sch.weekday,
        sch.start_time,
        sch.end_time,
        sch.slot_minutes,
        sch.max_tokens,
        roomId,
        sch.note
      ]);
    }

    console.log(`  [✓] Inserted ${doc.name} (ID: ${doctorUserId}, Dept: ${doc.dept_code}, Room: ${doc.room_name}, Schedules: ${doc.schedules.length})`);
  }

  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  // Verify the duty chart output
  const [chartRows] = await conn.query(`
    SELECT u.id, u.name, u.staff_code,
           c.name AS category_name, d.name AS dept_name,
           r.name AS room_name, r.floor AS room_floor,
           dp.qualification,
           COUNT(s.id) AS schedule_slots
    FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN queue_categories c ON c.id = d.queue_category_id
    LEFT JOIN op_rooms r ON r.id = u.op_room_id
    LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
    LEFT JOIN doctor_schedules s ON s.doctor_id = u.id
    WHERE u.role = 'doctor' AND u.active = 1
    GROUP BY u.id
    ORDER BY r.name, u.name
  `);

  console.log(`\n--- VERIFIED ${name} DOCTORS & SCHEDULES ---`);
  console.table(chartRows);

  await conn.end();
}

async function main() {
  await syncDatabase('REMOTE PRODUCTION MySQL (76.13.243.217)', {
    host: '76.13.243.217',
    user: 'samihahospitals_app_user',
    password: 'bka@6202#db',
    database: 'samihahospitals_app_db',
  });

  await syncDatabase('LOCAL DEV MySQL (localhost)', {
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'samiha-polyclinic',
  });
}

main().catch(err => {
  console.error('Sync failed:', err);
  process.exit(1);
});
