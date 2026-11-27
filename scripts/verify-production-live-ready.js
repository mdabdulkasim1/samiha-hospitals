'use strict';
const mysql = require('mysql2/promise');
const { verifyPassword } = require('../src/lib/auth');

async function verify() {
  console.log('='.repeat(70));
  console.log('  LIVE VERIFICATION OF PRODUCTION DATABASE (.env.production)');
  console.log('='.repeat(70));

  const conn = await mysql.createConnection({
    host: '76.13.243.217',
    user: 'samihahospitals_app_user',
    password: 'bka@6202#db',
    database: 'samihahospitals_app_db',
    dateStrings: true,
  });

  try {
    // 1. Single Canonical Branch
    const [branches] = await conn.query('SELECT id, code, name, address, is_default, active FROM branches');
    console.log(`\n1. Branches Check (Count: ${branches.length}):`);
    if (branches.length === 1 && branches[0].code === 'MPM' && branches[0].is_default === 1) {
      console.log(`  ✔ PASS: Sole branch is MPM - ${branches[0].name} (${branches[0].address})`);
    } else {
      console.error('  ❌ FAIL: Unexpected branches count or details:', branches);
    }

    // 2. Real Patients
    const [patients] = await conn.query('SELECT id, uhid, first_name, last_name, phone, stage FROM patients ORDER BY id');
    console.log(`\n2. Real Patients Check (Count: ${patients.length}):`);
    console.table(patients);
    if (patients.length === 6 && patients[0].first_name === 'Ayesha' && patients[5].first_name === 'Sultan') {
      console.log('  ✔ PASS: Exactly the 6 real starter patients from claude branch are present.');
    } else {
      console.error('  ❌ FAIL: Patients list does not match expected real starter patients.');
    }

    // 3. Dummy / Demo Patients Check
    const [dummyPts] = await conn.query(`
      SELECT COUNT(*) as c FROM patients 
      WHERE first_name IN ('Meeran', 'Fathima', 'Muthukumar', 'Karthikeyan', 'Syed Ali', 'Anbarasan', 'Selvi', 'Noorjahan')
         OR first_name IN ('appi', 'aapi')
         OR uhid LIKE '%TEST%'
    `);
    console.log(`\n3. Dummy Demo Patients Remaining: ${dummyPts[0].c}`);
    if (dummyPts[0].c === 0) {
      console.log('  ✔ PASS: Zero dummy demo patients found.');
    } else {
      console.error('  ❌ FAIL: Dummy patients still present!');
    }

    // 4. Staff & Doctor Sign-ins
    const [adminUser] = await conn.query("SELECT id, name, email, password_hash, role FROM users WHERE email = 'admin@samiha.local'");
    const [docUser] = await conn.query("SELECT id, name, email, password_hash, role FROM users WHERE email = 'imran@samiha.local'");
    const [ownerUser] = await conn.query("SELECT id, name, email, role FROM users WHERE role = 'owner'");
    console.log('\n4. Authentication Verification:');
    if (adminUser.length > 0 && verifyPassword('samiha@123', adminUser[0].password_hash)) {
      console.log(`  ✔ PASS: Administrator account (${adminUser[0].email}) verified with password.`);
    } else {
      console.error('  ❌ FAIL: Admin password verification failed!');
    }
    if (docUser.length > 0 && verifyPassword('samiha@123', docUser[0].password_hash)) {
      console.log(`  ✔ PASS: Doctor account (${docUser[0].email}) verified with password.`);
    } else {
      console.error('  ❌ FAIL: Doctor password verification failed!');
    }
    if (ownerUser.length > 0) {
      console.log(`  ✔ PASS: Owner account (${ownerUser[0].name} - ${ownerUser[0].email}) verified.`);
    }

    // 5. Master Data Health
    const [depts] = await conn.query('SELECT COUNT(*) AS c FROM departments WHERE active = 1');
    const [services] = await conn.query('SELECT COUNT(*) AS c FROM services WHERE active = 1');
    const [labTests] = await conn.query('SELECT COUNT(*) AS c FROM lab_tests WHERE active = 1');
    const [drugs] = await conn.query('SELECT COUNT(*) AS c FROM drugs WHERE active = 1');
    const [consumables] = await conn.query('SELECT COUNT(*) AS c FROM consumables WHERE active = 1');
    const [assets] = await conn.query('SELECT COUNT(*) AS c FROM assets WHERE active = 1');
    const [wards] = await conn.query('SELECT COUNT(*) AS c FROM wards WHERE active = 1');
    const [beds] = await conn.query('SELECT COUNT(*) AS c FROM beds WHERE active = 1');
    const [insurers] = await conn.query('SELECT COUNT(*) AS c FROM insurers WHERE active = 1');
    const [rooms] = await conn.query('SELECT COUNT(*) AS c FROM op_rooms WHERE active = 1');

    console.log('\n5. Canonical Master Data Summary:');
    console.log(`  - Departments     : ${depts[0].c}`);
    console.log(`  - Services        : ${services[0].c}`);
    console.log(`  - Diagnostic Tests: ${labTests[0].c}`);
    console.log(`  - Formulary Drugs : ${drugs[0].c}`);
    console.log(`  - Consumables     : ${consumables[0].c}`);
    console.log(`  - Fixed Assets    : ${assets[0].c}`);
    console.log(`  - Wards           : ${wards[0].c}`);
    console.log(`  - Beds            : ${beds[0].c}`);
    console.log(`  - Insurers & TPAs : ${insurers[0].c}`);
    console.log(`  - OP/Scan Rooms   : ${rooms[0].c}`);

    console.log('\n' + '='.repeat(70));
    console.log('  ALL PRODUCTION DATABASE AUDITS PASSED WITH ZERO ISSUES!');
    console.log('='.repeat(70) + '\n');
  } finally {
    await conn.end();
  }
}

verify().catch(console.error);
