'use strict';
const mysql = require('mysql2/promise');

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatTime(hhmm) {
  if (!hhmm) return '—';
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  const minStr = m > 0 ? `:${m < 10 ? '0' + m : m}` : '';
  return `${hour12}${minStr} ${ampm}`;
}

async function main() {
  const conn = await mysql.createConnection({
    host: '76.13.243.217',
    user: 'samihahospitals_app_user',
    password: 'bka@6202#db',
    database: 'samihahospitals_app_db',
  });

  const [doctors] = await conn.query(`
    SELECT u.id, u.name, u.staff_code,
           c.name AS category_name,
           r.name AS room_name, r.floor AS room_floor,
           dp.qualification
    FROM users u
    LEFT JOIN departments d ON d.id = u.department_id
    LEFT JOIN queue_categories c ON c.id = d.queue_category_id
    LEFT JOIN op_rooms r ON r.id = u.op_room_id
    LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
    WHERE u.role = 'doctor' AND u.active = 1
    ORDER BY r.name, u.name
  `);

  const [schedules] = await conn.query(`
    SELECT doctor_id, weekday, start_time, end_time, op_room_id
    FROM doctor_schedules
    WHERE active = 1
    ORDER BY weekday, start_time
  `);

  console.log('\n========================================================================================================================');
  console.log('                                            DOCTORS TIMING SCHEDULE (DUTY CHART)');
  console.log('========================================================================================================================');

  const rows = doctors.map(doc => {
    const docSch = schedules.filter(s => s.doctor_id === doc.id);
    const dayCells = {};
    for (let i = 0; i < 7; i++) {
      const slots = docSch.filter(s => s.weekday === i);
      if (slots.length === 0) {
        dayCells[DAYS[i]] = '—';
      } else {
        dayCells[DAYS[i]] = slots.map(s => `${formatTime(s.start_time)}–${formatTime(s.end_time)}`).join(', ');
      }
    }

    return {
      DOCTOR: `${doc.name}\n${doc.qualification}`,
      SPECIALTY: doc.category_name,
      'OP ROOM': `${doc.room_name} (${doc.room_floor})`,
      ...dayCells
    };
  });

  console.table(rows);

  // Clash detection: same room, same weekday, overlapping times
  console.log('\n--- ROOM CLASH DETECTION ---');
  const clashes = [];
  for (let weekday = 0; weekday < 7; weekday++) {
    const daySlots = schedules.filter(s => s.weekday === weekday);
    for (let i = 0; i < daySlots.length; i++) {
      for (let j = i + 1; j < daySlots.length; j++) {
        const s1 = daySlots[i];
        const s2 = daySlots[j];
        if (s1.op_room_id === s2.op_room_id && s1.doctor_id !== s2.doctor_id) {
          // Check overlap
          if (s1.start_time < s2.end_time && s2.start_time < s1.end_time) {
            const doc1 = doctors.find(d => d.id === s1.doctor_id);
            const doc2 = doctors.find(d => d.id === s2.doctor_id);
            clashes.push({
              room: doc1.room_name,
              day: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][weekday],
              clash: `${doc1.name} & ${doc2.name} at ${formatTime(s1.start_time)}–${formatTime(s1.end_time)} vs ${formatTime(s2.start_time)}–${formatTime(s2.end_time)}`
            });
          }
        }
      }
    }
  }

  console.log(`Total Room Clashes found: ${clashes.length}`);
  console.table(clashes);

  await conn.end();
}

main().catch(console.error);
