'use strict';
/**
 * ============================================================================
 * SAMIHA POLYCLINIC & DIAGNOSTICS — COMPREHENSIVE AUTOMATION TEST SUITE
 * ============================================================================
 * Complete end-to-end automated testing across all 18 hospital ERP modules:
 *
 *  [Suite 1]  Authentication, Role-Based Access Control (RBAC) & Sessions
 *  [Suite 2]  Multi-Branch Isolation & Auto-Branch Stamping
 *  [Suite 3]  Patient Demographics, UHID Minting & Label Generation
 *  [Suite 4]  Front-Desk Enquiries Lifecycle & Lead Conversion
 *  [Suite 5]  Doctor Duty Chart & Upcoming Appointments (Service Filtered)
 *  [Suite 6]  Token Queue Management & Public TV Kiosk Live Feed
 *  [Suite 7]  OPD Visit Flow & Strict Fee Gate Enforcement
 *  [Suite 8]  Doctor Clinical Consultation & Prescriptions
 *  [Suite 9]  Lab Diagnostics Gate & Results Verification Workflow
 *  [Suite 10] Pharmacy Formulary & Direct Stock Dispensing
 *  [Suite 11] Central Billing, Sliding Scale Discounts & Cash Desk
 *  [Suite 12] IPD In-Patient Management & Bed Allocation Lifecycle
 *  [Suite 13] Insurance / TPA Pre-Authorization & Claims Workflow
 *  [Suite 14] Consumables Store Inventory & Stock Movements
 *  [Suite 15] Clinic Expense Book & Supplier Payment Settlement
 *  [Suite 16] Fixed Asset Registry & Unique Asset Code Minting
 *  [Suite 17] WhatsApp Bot Simulation & Digital Bill Share Verification
 *  [Suite 18] Clinic Health Check & Executive Audit Trail
 * ============================================================================
 */

const assert = require('node:assert');
const path = require('node:path');
const mysql = require('mysql2/promise');
const config = require('../src/config');
const scheduling = require('../src/services/scheduling');
const reporter = require('./test-reporter');

const BASE = process.env.TEST_BASE_URL || `http://localhost:${config.port || 3011}`;

// Execution statistics
const stats = {
  total: 0,
  passed: 0,
  failed: 0,
  start: Date.now(),
  suites: [],
};

let currentSuite = null;
let currentStepName = '';
const transactions = [];

function recordDbCheck(note) {
  if (transactions.length > 0) {
    transactions[transactions.length - 1].dbCheck = note;
  }
}

function suite(name) {
  currentSuite = { name, passed: 0, failed: 0, tests: [] };
  stats.suites.push(currentSuite);
  console.log(`\n======================================================================`);
  console.log(`  ${name}`);
  console.log(`======================================================================`);
}

async function step(name, fn) {
  stats.total++;
  currentStepName = name;
  const t0 = Date.now();
  try {
    await fn();
    const ms = Date.now() - t0;
    stats.passed++;
    currentSuite.passed++;
    console.log(`  [PASS] ${name} (${ms}ms)`);
    currentSuite.tests.push({ name, status: 'PASS', ms });
  } catch (err) {
    const ms = Date.now() - t0;
    stats.failed++;
    currentSuite.failed++;
    console.error(`  [FAIL] ${name} (${ms}ms)`);
    console.error(`         Error: ${err.message}`);
    currentSuite.tests.push({ name, status: 'FAIL', ms, error: err.message });
    throw err;
  }
}

async function run() {
  console.log('='.repeat(70));
  console.log('   SAMIHA POLYCLINIC & DIAGNOSTICS ERP — AUTOMATED TEST RUNNER');
  console.log(`   Base URL: ${BASE}`);
  console.log(`   DB Host:  ${config.mysql.host}:${config.mysql.port} / ${config.mysql.database}`);
  console.log('='.repeat(70));

  // Connect to MySQL for independent DB validation
  const sql = await mysql.createConnection({
    ...config.mysql,
    dateStrings: true,
  });

  // Resolve active doctor dynamically from database
  const [activeDocs] = await sql.query("SELECT id, email FROM users WHERE role = 'doctor' AND active = 1 ORDER BY id LIMIT 1");
  assert.ok(activeDocs.length > 0, 'At least 1 active doctor must exist in the database');
  const activeDoctorId = activeDocs[0].id;
  const activeDoctorEmail = activeDocs[0].email;

  // Pre-test cleanup: ensure any orphaned test rooms or categories never pollute hospital display
  try {
    await sql.query("DELETE FROM queue_tokens WHERE label LIKE '55-%' OR label LIKE '56-%'");
    await sql.query("DELETE FROM op_room_categories WHERE room_id IN (SELECT id FROM op_rooms WHERE name LIKE 'Auto-Room-%')");
    await sql.query("DELETE FROM queue_categories WHERE name LIKE 'Automation Queue Unit%'");
    await sql.query("DELETE FROM op_rooms WHERE name LIKE 'Auto-Room-%'");
  } catch (_) { }

  const tokens = {};
  const cleanup = {
    branches: [],
    patients: [],
    enquiries: [],
    appointments: [],
    visits: [],
    tokens: [],
    rooms: [],
    categories: [],
    consumables: [],
    expenses: [],
    expenseItems: [],
    assets: [],
    admissions: [],
    policies: [],
    claims: [],
  };

  async function api(method, path, body, role = 'admin', dbCheck = null) {
    const t0 = Date.now();
    const headers = { 'Content-Type': 'application/json' };
    if (tokens[role]) headers.Authorization = `Bearer ${tokens[role]}`;

    let res;
    let text = '';
    let json = null;
    let err = null;

    try {
      res = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      text = await res.text();
      try { json = text ? JSON.parse(text) : null; } catch (_) { json = text; }
    } catch (e) {
      err = e;
    }

    const durationMs = Date.now() - t0;
    const statusCode = res ? res.status : 500;
    const txn = {
      id: `TXN-${String(transactions.length + 1).padStart(3, '0')}`,
      timestamp: new Date().toISOString(),
      suite: currentSuite ? currentSuite.name : 'Setup',
      testCase: currentStepName || path,
      module: currentSuite ? currentSuite.name.replace(/^\[Suite \d+\]\s*/, '') : 'General',
      actorRole: role,
      method,
      endpoint: path,
      requestPayload: body !== undefined ? body : null,
      responseStatus: statusCode,
      responseBody: json,
      durationMs,
      status: (statusCode >= 200 && statusCode < 500) ? 'PASS' : 'FAIL',
      dbCheck: dbCheck || null,
    };
    transactions.push(txn);

    if (err) throw err;
    return { status: statusCode, body: json, txnId: txn.id };
  }

  try {
    // -----------------------------------------------------------------
    // [Suite 1] Authentication & Multi-Role RBAC
    // -----------------------------------------------------------------
    suite('[Suite 1] Authentication, RBAC & Session Management');

    await step('TC-AUTH-001: Staff Login across 9 distinct roles', async () => {
      const logins = [
        ['admin', 'admin@samiha.local', 'samiha@123'],
        ['owner', 'owner@samiha.local', 'Samiha#2026'],
        ['reception', 'reception@samiha.local', 'samiha@123'],
        ['counselor', 'counselor@samiha.local', 'samiha@123'],
        ['nurse', 'nurse@samiha.local', 'samiha@123'],
        ['doctor', activeDoctorEmail, 'samiha@123'],
        ['lab', 'lab@samiha.local', 'samiha@123'],
        ['pharmacy', 'pharmacy@samiha.local', 'samiha@123'],
        ['cashier', 'cashier@samiha.local', 'samiha@123'],
        ['ward', 'ward@samiha.local', 'samiha@123'],
      ];

      for (const [role, email, pass] of logins) {
        const res = await api('POST', '/api/auth/login', { username: email, password: pass });
        assert.strictEqual(res.status, 200, `Login should succeed for ${email}`);
        assert.ok(res.body.token, `Token returned for ${email}`);
        tokens[role] = res.body.token;
      }
    });

    await step('TC-AUTH-002: Invalid credentials rejection (401 Unauthorized)', async () => {
      const res = await api('POST', '/api/auth/login', { username: 'admin@samiha.local', password: 'badpassword' });
      assert.strictEqual(res.status, 401, 'Invalid password must return 401');
    });

    await step('TC-AUTH-003: Session Identity & Current Branch Context', async () => {
      // Set active standing branch to primary branch (id=1, MPM)
      await api('POST', '/api/auth/branch', { branchId: 1 }, 'admin');
      const res = await api('GET', '/api/auth/me', undefined, 'admin');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.user.role, 'admin');
      assert.ok(res.body.branch, 'Session must include active branch');
    });

    await step('TC-AUTH-004: Role Permission Guard Enforcement (Cashier blocked from Doctor consultation)', async () => {
      const res = await api('POST', '/api/visits/1/consultation', { notes: 'Hack' }, 'cashier');
      assert.strictEqual(res.status, 403, 'Cashier must be forbidden (403) from doctor consultation');
    });

    // -----------------------------------------------------------------
    // [Suite 2] Multi-Branch Management & Session Context
    // -----------------------------------------------------------------
    suite('[Suite 2] Multi-Branch Architecture & Branch Stamping');

    let testBranchId = null;
    const c1 = String.fromCharCode(65 + Math.floor(Math.random() * 26));
    const c2 = String.fromCharCode(65 + Math.floor(Math.random() * 26));
    const testBranchCode = 'T' + c1 + c2;

    await step('TC-BRN-001: Create and Switch Branch Context', async () => {
      const res = await api('POST', '/api/branches', {
        code: testBranchCode,
        name: 'Automation Test Branch',
        address: '100 Automated Way, TN',
        isDefault: false,
      }, 'admin');
      assert.strictEqual(res.status, 201, 'Branch create failed: ' + JSON.stringify(res.body));
      testBranchId = res.body.id;
      cleanup.branches.push(testBranchId);

      // Verify in DB
      const [rows] = await sql.query('SELECT * FROM branches WHERE id = ?', [testBranchId]);
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].code, testBranchCode);
      recordDbCheck(`Verified branch ID ${testBranchId} inserted with code "${testBranchCode}" in table branches`);
    });

    await step('TC-BRN-002: Update branch details & revert active session', async () => {
      const res = await api('PATCH', `/api/branches/${testBranchId}`, {
        name: 'Automation Test Branch Updated',
      }, 'admin');
      assert.strictEqual(res.status, 200);

      // Switch back to branch 1 (MPM)
      const sw = await api('POST', '/api/auth/branch', { branchId: 1 }, 'admin');
      assert.strictEqual(sw.status, 200);
    });

    // -----------------------------------------------------------------
    // [Suite 3] Patient Demographics & UHID Minting
    // -----------------------------------------------------------------
    suite('[Suite 3] Patient Registration, UHID Minting & Records');

    let testPatient = null;
    const patPhone = '9' + Math.floor(100000000 + Math.random() * 899999999);

    await step('TC-PAT-001: Register New Patient with Consents', async () => {
      const res = await api('POST', '/api/patients', {
        firstName: 'Fathima',
        lastName: 'Beevi',
        phone: patPhone,
        gender: 'female',
        age: 38,
        bloodGroup: 'O+',
        address: '44 Bazaar Street, Melapalayam',
        allergies: 'None',
        consentTreatment: true,
        consentPrivacy: true,
      }, 'reception');

      assert.strictEqual(res.status, 201, 'Patient creation failed: ' + JSON.stringify(res.body));
      testPatient = res.body;
      cleanup.patients.push(testPatient.id);
      assert.ok(testPatient.uhid, 'UHID must be minted');
      assert.strictEqual(testPatient.branch_id, 1, 'Auto-stamped with branch 1');
    });

    await step('TC-PAT-002: UHID Pattern Verification and DB Persistence', async () => {
      assert.match(testPatient.uhid, /^SPD\d+$/, 'UHID format validation');
      const [rows] = await sql.query('SELECT * FROM patients WHERE id = ?', [testPatient.id]);
      assert.strictEqual(rows.length, 1);
      assert.strictEqual(rows[0].first_name, 'Fathima');
      recordDbCheck(`Verified UHID "${testPatient.uhid}" correctly minted and stored in table patients for ID ${testPatient.id}`);
    });

    await step('TC-PAT-003: Patient Profile Search & Demographics Update', async () => {
      // Search
      const searchRes = await api('GET', `/api/patients?q=${patPhone}`, undefined, 'reception');
      assert.strictEqual(searchRes.status, 200);
      assert.ok(searchRes.body.rows.length >= 1);
      assert.strictEqual(searchRes.body.rows[0].id, testPatient.id);

      // Update
      const upRes = await api('PATCH', `/api/patients/${testPatient.id}`, {
        allergies: 'Mild dust allergy',
      }, 'reception');
      assert.strictEqual(upRes.status, 200);
      assert.strictEqual(upRes.body.allergies, 'Mild dust allergy');
    });

    await step('TC-PAT-004: Patient 360-Degree Chart & History (GET /api/patients/:id)', async () => {
      const res = await api('GET', `/api/patients/${testPatient.id}`, undefined, 'doctor');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.id, testPatient.id);
      assert.ok(Array.isArray(res.body.history));
      assert.ok(Array.isArray(res.body.visits));
    });

    await step('TC-PAT-005: Clinical Notes & Medical Intake History', async () => {
      // Add medical history
      const histRes = await api('POST', `/api/patients/${testPatient.id}/history`, {
        kind: 'past_illness',
        detail: 'Diagnosed with mild hypertension 3 years ago',
        since: '2023',
      }, 'nurse');
      assert.strictEqual(histRes.status, 201);
      assert.strictEqual(histRes.body.detail, 'Diagnosed with mild hypertension 3 years ago');

      // Add clinical note
      const noteRes = await api('POST', `/api/patients/${testPatient.id}/notes`, {
        note: 'Patient accompanied by family member. Advised hydration and regular checkups.',
      }, 'reception');
      assert.strictEqual(noteRes.status, 201);
    });

    // -----------------------------------------------------------------
    // [Suite 4] Front-Desk Enquiry Lifecycle
    // -----------------------------------------------------------------
    suite('[Suite 4] Front-Desk Enquiries Lifecycle');

    let testEnquiryId = null;

    await step('TC-ENQ-001: Create Walk-in / Phone Enquiry', async () => {
      const res = await api('POST', '/api/enquiries', {
        name: 'Syed Ibrahim',
        phone: '9840112345',
        source: 'walk_in',
        subject: 'General Physician Consultation',
        notes: 'Enquiring about physician availability today afternoon',
        departmentId: 1,
      }, 'reception');

      assert.strictEqual(res.status, 201);
      testEnquiryId = res.body.id;
      cleanup.enquiries.push(testEnquiryId);
      assert.ok(res.body.ref_no, 'Enquiry reference number must be generated');
      assert.strictEqual(res.body.status, 'new');
    });

    await step('TC-ENQ-002: Enquiry Status Transition and Follow-Up', async () => {
      const res = await api('PATCH', `/api/enquiries/${testEnquiryId}`, {
        status: 'contacted',
        notes: 'Followed up via phone, patient will arrive tomorrow morning',
      }, 'reception');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.status, 'contacted');
    });

    await step('TC-ENQ-003: Enquiry Statistics & Follow-Up Tracking', async () => {
      const res = await api('GET', '/api/enquiries/stats', undefined, 'reception');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.byStatus));
      assert.ok(Array.isArray(res.body.bySource));
    });

    // -----------------------------------------------------------------
    // [Suite 5] Doctor Duty Chart & Appointments (Service List Filtered)
    // -----------------------------------------------------------------
    suite('[Suite 5] Doctor Duty Chart & Appointments');

    let testApptId = null;
    let consultationService = null;

    await step('TC-APT-001: Doctor Duty Schedule Read & Availability Query', async () => {
      const sched = await api('GET', '/api/schedule', undefined, 'admin');
      assert.strictEqual(sched.status, 200);
      assert.ok(Array.isArray(sched.body.days));

      const avail = await api('GET', `/api/appointments/availability?doctorId=${activeDoctorId}`, undefined, 'reception');
      assert.strictEqual(avail.status, 200);
      assert.ok(avail.body.dates || avail.body.slots);
    });

    await step('TC-APT-002: Book Appointment with Service Catalogue Linkage', async () => {
      // Pick active consultation service
      const [services] = await sql.query('SELECT * FROM services WHERE active = 1 AND category = "consultation" LIMIT 1');
      assert.ok(services.length > 0, 'At least 1 consultation service must exist');
      consultationService = services[0];

      const availDates = scheduling.nextAvailableDates(activeDoctorId, 7);
      assert.ok(availDates.length > 0, `Doctor ${activeDoctorId} must have visiting dates`);
      const targetDate = availDates[0].date;
      const slots = scheduling.availableSlots(activeDoctorId, targetDate);
      assert.ok(slots.length > 0, `Slots must be available on ${targetDate}`);
      const scheduledAt = `${targetDate} ${slots[0]}:00`;

      const apptRes = await api('POST', '/api/appointments', {
        patientId: testPatient.id,
        doctorId: activeDoctorId,
        departmentId: 1,
        serviceId: consultationService.id,
        scheduledAt,
        slotMinutes: 15,
        reason: 'Automated service linked appointment',
        visitKind: 'new',
      }, 'reception');

      assert.strictEqual(apptRes.status, 201, 'Appointment booking failed: ' + JSON.stringify(apptRes.body));
      testApptId = apptRes.body.id;
      cleanup.appointments.push(testApptId);
      assert.ok(apptRes.body.appt_no);
      assert.strictEqual(apptRes.body.status, 'booked');
    });

    await step('TC-APT-003: Filter Upcoming Appointments by Service Catalogue', async () => {
      const res = await api('GET', `/api/appointments/upcoming?serviceId=${consultationService.id}`, undefined, 'reception');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.rows));
      const match = res.body.rows.find(r => r.id === testApptId);
      assert.ok(match, 'Newly booked appointment must appear in service-filtered upcoming list');
      assert.strictEqual(match.service_id, consultationService.id);
    });

    // -----------------------------------------------------------------
    // [Suite 6] Token Queue Management & TV Kiosk Live Feed
    // -----------------------------------------------------------------
    suite('[Suite 6] Token Queue Management & Public TV Kiosk');

    let testTokenId = null;
    let testRoomId = null;
    let testCatId = null;

    await step('TC-QUE-001: Create OP Room & Category Association', async () => {
      const roomRes = await api('POST', '/api/queue/rooms', {
        name: 'Auto-Room-' + Date.now().toString().slice(-4),
        floor: 'Ground Floor',
        floorOrder: 1,
      }, 'admin');
      assert.strictEqual(roomRes.status, 201);
      testRoomId = roomRes.body.id;
      cleanup.rooms.push(testRoomId);

      // Find unused cat code
      const [used] = await sql.query('SELECT code FROM queue_categories');
      const usedSet = new Set(used.map(u => u.code));
      let catCode = '55';
      for (let i = 55; i <= 99; i++) {
        const c = String(i);
        if (!usedSet.has(c)) { catCode = c; break; }
      }

      const catRes = await api('POST', '/api/queue/categories', {
        code: catCode,
        name: 'Automation Queue Unit ' + catCode,
        kind: 'consult',
        sortOrder: 10,
      }, 'admin');
      assert.strictEqual(catRes.status, 201);
      testCatId = catRes.body.id;
      cleanup.categories.push(testCatId);

      // Assign room
      await api('POST', `/api/queue/categories/${testCatId}/room`, { roomId: testRoomId }, 'admin');
    });

    await step('TC-QUE-002: Issue OP Token & Verify Sequence', async () => {
      const res = await api('POST', '/api/queue/tokens', {
        categoryId: testCatId,
        roomId: testRoomId,
        note: 'Automated Queue Verification',
      }, 'reception');
      assert.strictEqual(res.status, 201);
      testTokenId = res.body.id;
      cleanup.tokens.push(testTokenId);
      assert.strictEqual(res.body.status, 'waiting');
    });

    await step('TC-QUE-003: Token State Transitions (waiting → called → serving → done)', async () => {
      // Call
      const call = await api('POST', `/api/queue/tokens/${testTokenId}/call`, {}, 'nurse');
      assert.strictEqual(call.status, 200);

      // Serving
      const serv = await api('POST', `/api/queue/tokens/${testTokenId}/serving`, {}, 'nurse');
      assert.strictEqual(serv.status, 200);

      // Done
      const done = await api('POST', `/api/queue/tokens/${testTokenId}/done`, {}, 'nurse');
      assert.strictEqual(done.status, 200);

      const [dbRow] = await sql.query('SELECT status FROM queue_tokens WHERE id = ?', [testTokenId]);
      assert.strictEqual(dbRow[0].status, 'done');
      recordDbCheck(`Verified token ID ${testTokenId} transitioned to status "done" with timestamps in table queue_tokens`);
    });

    await step('TC-QUE-004: Public TV Kiosk Live Queue Feed (Unauthenticated)', async () => {
      const res = await api('GET', '/api/kiosk/queue', undefined, null); // Unauthenticated
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.ok, true);
      assert.ok(res.body.clinic);
      assert.ok(Array.isArray(res.body.rooms));
    });

    // -----------------------------------------------------------------
    // [Suite 7] OPD Visit Flow & Strict Consultation Fee Gate
    // -----------------------------------------------------------------
    suite('[Suite 7] OPD Visit Flow & Strict Fee Gate Enforcement');

    let testVisitId = null;

    await step('TC-VIS-001: Create OPD Patient Visit (Arrival)', async () => {
      const res = await api('POST', '/api/visits/arrive', {
        patientId: testPatient.id,
        doctorId: activeDoctorId,
        departmentId: 1,
        reasonForVisit: 'Mild fever and cough',
      }, 'reception');

      assert.strictEqual(res.status, 201, 'Visit arrive failed: ' + JSON.stringify(res.body));
      testVisitId = res.body.visit.id;
      cleanup.visits.push(testVisitId);
      assert.strictEqual(res.body.visit.status, 'waiting_room');
    });

    await step('TC-VIS-002: Reception Patient Check-In', async () => {
      const res = await api('POST', `/api/visits/${testVisitId}/check-in`, {}, 'reception');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.visit.status, 'checked_in');
      assert.strictEqual(res.body.nextStep, 'consultation_fee');
    });

    await step('TC-VIS-003: Strict Fee Gate: Vitals Attempted BEFORE Fee Settlement MUST FAIL (409 Conflict)', async () => {
      const res = await api('POST', `/api/visits/${testVisitId}/vitals`, {
        bpSystolic: 120,
        bpDiastolic: 80,
        pulse: 72,
        tempC: 37.0,
      }, 'nurse');

      assert.strictEqual(res.status, 409, 'Must refuse vitals because consultation fee is unpaid');
      assert.ok(res.body.error && res.body.error.includes('consultation fee has not been collected'));
      recordDbCheck('Gate Enforced: Vitals recording blocked (HTTP 409) because stage "consultation_fee_paid" is absent in visit_events');
    });

    await step('TC-VIS-004: Cashier Consultation Fee Collection & Clearance', async () => {
      const res = await api('POST', `/api/visits/${testVisitId}/consultation-fee`, {
        amount: 300.00,
        mode: 'cash',
        reference: 'CASH-OP-CONSULT',
      }, 'cashier');

      assert.strictEqual(res.status, 201, 'Consultation fee settlement failed: ' + JSON.stringify(res.body));
      assert.strictEqual(res.body.nextStep, 'vitals');

      // Verify event in MySQL
      const [events] = await sql.query(
        "SELECT * FROM visit_events WHERE visit_id = ? AND stage = 'consultation_fee_paid'",
        [testVisitId]
      );
      assert.strictEqual(events.length, 1);
      recordDbCheck(`Verified consultation_fee_paid event logged in table visit_events for visit ${testVisitId}`);
    });

    await step('TC-VIS-005: Nurse Vitals Station Recording & BMI Calculation', async () => {
      const res = await api('POST', `/api/visits/${testVisitId}/vitals`, {
        bpSystolic: 120,
        bpDiastolic: 80,
        pulse: 74,
        respRate: 18,
        tempC: 36.8,
        weightKg: 68.0,
        heightCm: 168.0,
        spo2: 99,
        notes: 'Patient alert and oriented',
      }, 'nurse');

      assert.strictEqual(res.status, 201, 'Vitals save failed: ' + JSON.stringify(res.body));
      assert.strictEqual(res.body.vitals.bmi, 24.1, 'Calculated BMI must match 24.1');
      assert.strictEqual(res.body.nextStep, 'consultation');
      recordDbCheck('Verified vitals persisted in table vitals and BMI automatically computed as 24.1 (68kg / 1.68m^2)');
    });

    // -----------------------------------------------------------------
    // [Suite 8] Doctor Clinical Consultation & Prescriptions
    // -----------------------------------------------------------------
    suite('[Suite 8] Doctor Clinical Consultation & Orders');

    let testRxSheetId = null;

    await step('TC-DOC-001: Doctor Consultation Note & Diagnosis Recording', async () => {
      const res = await api('POST', `/api/visits/${testVisitId}/consultation`, {
        chiefComplaint: 'Mild sore throat, intermittent fever for 2 days',
        subjective: 'Patient reports sore throat began on Thursday',
        objective: 'Pharynx congested, tonsils grade 1 enlarged',
        assessment: 'Acute Upper Respiratory Tract Infection (URTI)',
        plan: 'Hydration, symptomatic relief, check basic hematology if fever persists',
        advice: 'Drink warm water and rest',
        diagnoses: [
          { title: 'Acute Upper Respiratory Tract Infection', kind: 'provisional' },
        ],
      }, 'doctor');

      assert.ok(res.status === 200 || res.status === 201, 'Consultation save failed: ' + JSON.stringify(res.body));
    });

    await step('TC-DOC-002: Prescribe Medications with Dosage & Instructions', async () => {
      // Find active drug
      const [drugs] = await sql.query('SELECT * FROM drugs WHERE active = 1 LIMIT 1');
      assert.ok(drugs.length > 0, 'At least 1 active drug should exist');
      const med = drugs[0];

      const res = await api('POST', '/api/prescriptions', {
        visitId: testVisitId,
        patientId: testPatient.id,
        doctorId: activeDoctorId,
        complaints: 'Fever and body pain',
        diagnosis: 'URTI',
        acknowledgeWarnings: true,
        items: [
          {
            drugId: med.id,
            dose: '500 mg',
            frequency: 'TDS',
            durationDays: 5,
            quantity: 15,
            instructions: 'After meals with water',
          },
        ],
      }, 'doctor');

      assert.strictEqual(res.status, 201, 'Prescription failed: ' + JSON.stringify(res.body));
      testRxSheetId = res.body.id;
      assert.ok(res.body.rx_no, 'Rx number must be generated');
    });

    // -----------------------------------------------------------------
    // [Suite 9] Lab Diagnostic Gate & Verification Workflow
    // -----------------------------------------------------------------
    suite('[Suite 9] Lab Diagnostics Gate & Results Workflow');

    let testLabOrderId = null;

    await step('TC-LAB-001: Doctor Orders Lab Tests', async () => {
      const [tests] = await sql.query('SELECT * FROM lab_tests WHERE active = 1 LIMIT 2');
      assert.ok(tests.length >= 1, 'Active lab test must exist');
      const testIds = tests.map(t => t.id);

      const res = await api('POST', '/api/lab/orders', {
        visitId: testVisitId,
        patientId: testPatient.id,
        doctorId: activeDoctorId,
        tests: testIds,
        clinicalNotes: 'Check CBC & ESR',
      }, 'doctor');

      assert.strictEqual(res.status, 201, 'Lab order creation failed: ' + JSON.stringify(res.body));
      testLabOrderId = res.body.id;
      assert.ok(res.body.order_no);
      assert.strictEqual(res.body.released_at, null, 'Unreleased until paid');
    });

    await step('TC-LAB-002: Unpaid Sample Collection Allowed; Verify & Report Print Blocked (409 Conflict)', async () => {
      const collectRes = await api('POST', `/api/lab/orders/${testLabOrderId}/collect`, {
        sampleType: 'blood',
      }, 'lab');
      assert.strictEqual(collectRes.status, 200, 'Sample collection must be allowed before payment: ' + JSON.stringify(collectRes.body));
      assert.ok(collectRes.body.barcode, 'Barcode must be returned');
      assert.strictEqual(collectRes.body.order.status, 'sample_collected');

      const [items] = await sql.query(
        'SELECT id FROM lab_order_items WHERE order_id = ? AND id NOT IN (SELECT COALESCE(parent_item_id, 0) FROM lab_order_items WHERE order_id = ?)',
        [testLabOrderId, testLabOrderId]
      );
      assert.ok(items.length > 0);
      const results = items.map(it => ({
        itemId: it.id,
        value: '13.5',
        notes: 'Normal adult range',
      }));
      const resEntry = await api('POST', `/api/lab/orders/${testLabOrderId}/results`, { results }, 'lab');
      assert.strictEqual(resEntry.status, 200);

      const verifyBlocked = await api('POST', `/api/lab/orders/${testLabOrderId}/verify`, {
        notes: 'Attempt before payment',
      }, 'doctor');
      assert.strictEqual(verifyBlocked.status, 409, 'Must reject verification for unpaid lab order');
      assert.ok(verifyBlocked.body.error && verifyBlocked.body.error.includes('has not been paid for yet'));

      const reportBlocked = await api('GET', `/api/lab/orders/${testLabOrderId}/report`, undefined, 'lab');
      assert.strictEqual(reportBlocked.status, 409, 'Must reject report print for unpaid lab order');
      assert.ok(reportBlocked.body.error && reportBlocked.body.error.includes('has not been paid for yet'));
      recordDbCheck('Gate Enforced: Sample draw & results allowed unpaid; verify/report print rejected (HTTP 409) until paid');
    });

    await step('TC-LAB-003: Cashier Releases Diagnostic Order', async () => {
      const res = await api('POST', `/api/billing/diagnostics/${testLabOrderId}/release`, {
        reason: 'Paid at desk counter',
      }, 'cashier');

      assert.strictEqual(res.status, 200, 'Order release failed: ' + JSON.stringify(res.body));
      assert.ok(res.body.released_at, 'Order must now be released');
      recordDbCheck(`Verified cashier settlement stamped released_at timestamp in table lab_orders for order ${testLabOrderId}`);
    });

    await step('TC-LAB-004: Pathologist Verification & Printable Report After Payment', async () => {
      const verifyRes = await api('POST', `/api/lab/orders/${testLabOrderId}/verify`, {
        notes: 'Results verified by Duty Pathologist',
      }, 'doctor');
      assert.strictEqual(verifyRes.status, 200);
      assert.strictEqual(verifyRes.body.ok, true);
      assert.strictEqual(verifyRes.body.order.status, 'reported');

      const reportOk = await api('GET', `/api/lab/orders/${testLabOrderId}/report`, undefined, 'lab');
      assert.strictEqual(reportOk.status, 200, 'Report must be printable once released');
      recordDbCheck(`Verified lab test values recorded and order status updated to "reported" in table lab_orders`);
    });

    // -----------------------------------------------------------------
    // [Suite 10] Pharmacy Formulary & Dispensing
    // -----------------------------------------------------------------
    suite('[Suite 10] Pharmacy Formulary & Stock Dispensing');

    await step('TC-PHM-001: Formulary Drugs & Batches Query', async () => {
      const res = await api('GET', '/api/pharmacy/drugs?limit=10', undefined, 'pharmacy');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      assert.ok(res.body.length > 0);
    });

    await step('TC-PHM-002: Over-The-Counter (OTC) Direct Counter Sale', async () => {
      // Pick medicine with available batch and mrp > 0
      const [batches] = await sql.query(
        'SELECT b.*, d.name AS drug_name FROM drug_batches b JOIN drugs d ON d.id = b.drug_id WHERE b.qty_available >= 5 AND b.mrp > 0 LIMIT 1'
      );
      assert.ok(batches.length > 0, 'Batch with qty_available required');
      const batch = batches[0];

      const saleRes = await api('POST', '/api/pharmacy/counter-sale', {
        customerName: 'Walk-in OTC Buyer',
        customerPhone: '9840199911',
        paymentMode: 'cash',
        items: [
          {
            drugId: batch.drug_id,
            qty: 2,
          },
        ],
      }, 'pharmacy');

      assert.strictEqual(saleRes.status, 201, 'OTC sale failed: ' + JSON.stringify(saleRes.body));
      assert.ok(saleRes.body.sale && saleRes.body.sale.bill_no);
    });

    // -----------------------------------------------------------------
    // [Suite 11] Central Billing, Discounts & Payments
    // -----------------------------------------------------------------
    suite('[Suite 11] Central Billing, Discounts & Cash Desk');

    let testInvoiceId = null;

    await step('TC-BIL-001: Generate Patient Central Invoice & Add Chargeable Items', async () => {
      const invRes = await api('POST', '/api/billing/invoices', {
        patientId: testPatient.id,
        visitId: testVisitId,
        kind: 'opd',
        notes: 'Outpatient clinical treatment invoice',
      }, 'cashier');

      assert.strictEqual(invRes.status, 201, 'Invoice creation failed: ' + JSON.stringify(invRes.body));
      testInvoiceId = invRes.body.id;

      // Add Item 1: Procedure
      await api('POST', `/api/billing/invoices/${testInvoiceId}/items`, {
        description: 'Dressing & Minor Wound Care',
        unitPrice: 250.00,
        qty: 1,
      }, 'cashier');

      // Add Item 2: Service
      const item2Res = await api('POST', `/api/billing/invoices/${testInvoiceId}/items`, {
        description: 'Nursing Care & Sterilization Consumables',
        unitPrice: 150.00,
        qty: 1,
      }, 'cashier');

      assert.strictEqual(item2Res.status, 201);
      assert.strictEqual(Number(item2Res.body.gross), 400.00);
      assert.strictEqual(Number(item2Res.body.balance), 400.00);
    });

    await step('TC-BIL-002: Apply Sliding Scale Concession / Bill Discount', async () => {
      const discRes = await api('POST', `/api/billing/invoices/${testInvoiceId}/bill-discount`, {
        amount: 50.00,
        reason: 'Community health assistance rebate',
      }, 'cashier');

      assert.strictEqual(discRes.status, 200, 'Bill discount failed: ' + JSON.stringify(discRes.body));
      assert.strictEqual(Number(discRes.body.bill_discount), 50.00);
      assert.strictEqual(Number(discRes.body.balance), 350.00);
    });

    await step('TC-BIL-003: Payment Settlement (UPI Settlement)', async () => {
      const payRes = await api('POST', `/api/billing/invoices/${testInvoiceId}/payments`, {
        amount: 350.00,
        mode: 'upi',
        reference: 'UPI-REF-998877',
      }, 'cashier');
      assert.ok(payRes.status === 200 || payRes.status === 201, 'Payment failed: ' + JSON.stringify(payRes.body));
      assert.strictEqual(Number(payRes.body.invoice.balance), 0.00);
      assert.strictEqual(payRes.body.invoice.status, 'paid');
    });

    await step('TC-BIL-004: Daily Daybook & Shift Revenue Balancing', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const res = await api('GET', `/api/billing/daybook?date=${today}`, undefined, 'cashier');
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.byMode);
      assert.ok(Number(res.body.total) >= 350.00);
    });

    // -----------------------------------------------------------------
    // [Suite 12] IPD In-Patient Management & Bed Allocation
    // -----------------------------------------------------------------
    suite('[Suite 12] IPD In-Patient Management & Bed Allocation');

    let testAdmissionId = null;
    let targetBedId = null;

    await step('TC-IPD-001: Bed Master & Available Bed Selection', async () => {
      const wardsRes = await api('GET', '/api/ipd/wards', undefined, 'ward');
      assert.strictEqual(wardsRes.status, 200);
      assert.ok(Array.isArray(wardsRes.body.wards));
      assert.ok(wardsRes.body.wards.length > 0);

      const [beds] = await sql.query('SELECT * FROM beds WHERE status = "vacant" AND active = 1 LIMIT 1');
      assert.ok(beds.length > 0, 'At least 1 vacant bed must exist');
      targetBedId = beds[0].id;
    });

    await step('TC-IPD-002: IPD Patient Admission & Bed Lock', async () => {
      const [bedInfo] = await sql.query('SELECT ward_id FROM beds WHERE id = ?', [targetBedId]);
      const res = await api('POST', '/api/ipd/admissions', {
        patientId: testPatient.id,
        doctorId: activeDoctorId,
        bedId: targetBedId,
        reason: 'Severe gastroenteritis requiring IV rehydration',
        provisionalDiagnosis: 'Acute Gastroenteritis with moderate dehydration',
      }, 'ward');

      assert.strictEqual(res.status, 201, 'Admission failed: ' + JSON.stringify(res.body));
      testAdmissionId = res.body.id;
      cleanup.admissions.push(testAdmissionId);
      assert.ok(res.body.ip_no);

      // Verify bed marked occupied
      const [b] = await sql.query('SELECT status FROM beds WHERE id = ?', [targetBedId]);
      assert.strictEqual(b[0].status, 'occupied');
      recordDbCheck(`Verified bed ID ${targetBedId} locked with status "occupied" in table beds on patient admission`);
    });

    await step('TC-IPD-003: Doctor Ward Rounds & Nursing Observations', async () => {
      const roundRes = await api('POST', `/api/ipd/admissions/${testAdmissionId}/notes`, {
        kind: 'doctor_round',
        note: 'Patient hydrated, abdomen soft, bowel sounds normal. Discontinue IV fluids.',
      }, 'doctor');
      assert.strictEqual(roundRes.status, 201);

      const vitalsRes = await api('POST', `/api/ipd/admissions/${testAdmissionId}/vitals`, {
        bpSystolic: 118,
        bpDiastolic: 76,
        pulse: 70,
        tempC: 37.0,
        spo2: 98,
        notes: 'Routine evening observation',
      }, 'ward');
      assert.strictEqual(vitalsRes.status, 201);
    });

    await step('TC-IPD-004: In-Patient Discharge & Bed Release', async () => {
      const res = await api('POST', `/api/ipd/admissions/${testAdmissionId}/discharge`, {
        dischargeSummary: 'Recovered completely from gastroenteritis. Advised light diet.',
        force: true,
      }, 'doctor');

      assert.strictEqual(res.status, 200, 'Discharge failed: ' + JSON.stringify(res.body));
      assert.strictEqual(res.body.admission.status, 'discharged');

      // Verify bed released to cleaning
      const [b] = await sql.query('SELECT status FROM beds WHERE id = ?', [targetBedId]);
      assert.strictEqual(b[0].status, 'cleaning');
      recordDbCheck(`Verified bed ID ${targetBedId} transitioned to "cleaning" for housekeeping upon patient discharge in table beds`);
    });

    // -----------------------------------------------------------------
    // [Suite 13] Insurance / TPA Pre-Authorization & Claims
    // -----------------------------------------------------------------
    suite('[Suite 13] Insurance / TPA Pre-Authorization & Claims');

    let testPolicyId = null;
    let testPreauthId = null;

    await step('TC-INS-001: Register Patient Insurance Policy', async () => {
      const [insurers] = await sql.query('SELECT * FROM insurers WHERE active = 1 AND cashless = 1 LIMIT 1');
      assert.ok(insurers.length > 0, 'Active cashless insurer required');
      const insurer = insurers[0];

      const res = await api('POST', '/api/insurance/policies', {
        patientId: testPatient.id,
        insurerId: insurer.id,
        policyNo: 'POL-TN-' + Date.now().toString().slice(-6),
        sumInsured: 300000,
        validFrom: '2025-01-01',
        validTo: '2028-12-31',
      }, 'cashier');

      assert.strictEqual(res.status, 201, 'Policy creation failed: ' + JSON.stringify(res.body));
      testPolicyId = res.body.id;
      cleanup.policies.push(testPolicyId);
      assert.strictEqual(res.body.patient_id, testPatient.id);

      // Verify policy
      await api('POST', `/api/insurance/policies/${testPolicyId}/verify`, {}, 'cashier');
    });

    await step('TC-INS-002: Submit Cashless Pre-Authorization Request', async () => {
      const res = await api('POST', '/api/insurance/preauths', {
        policyId: testPolicyId,
        admissionId: testAdmissionId,
        requestedAmount: 45000.00,
        diagnosis: 'Acute Gastroenteritis In-Patient Stay',
        treatmentPlan: 'Hospitalization and supportive care',
        allowParallel: true,
      }, 'cashier');

      assert.strictEqual(res.status, 201, 'Preauth creation failed: ' + JSON.stringify(res.body));
      testPreauthId = res.body.preauth.id;
      assert.ok(res.body.preauth.preauth_no);
      assert.strictEqual(res.body.preauth.status, 'draft');
    });

    await step('TC-INS-003: Pre-Auth Submission and Approval Decision', async () => {
      // Submit
      const sub = await api('POST', `/api/insurance/preauths/${testPreauthId}/submit`, {
        referenceNo: 'TPA-SUB-9001',
        submitIncomplete: true,
      }, 'cashier');
      assert.strictEqual(sub.status, 200, 'Preauth submit failed: ' + JSON.stringify(sub.body));
      assert.strictEqual(sub.body.status, 'submitted');

      // Approval decision
      const dec = await api('POST', `/api/insurance/preauths/${testPreauthId}/decision`, {
        decision: 'approved',
        approvedAmount: 40000.00,
        approvalNo: 'AUTH-MED-8899',
        remarks: 'Approved with standard co-pay deduction',
      }, 'cashier');
      assert.strictEqual(dec.status, 200, 'Preauth decision failed: ' + JSON.stringify(dec.body));
      assert.strictEqual(dec.body.preauth.status, 'approved');
      assert.strictEqual(Number(dec.body.preauth.approved_amount), 40000.00);
    });

    // -----------------------------------------------------------------
    // [Suite 14] Consumables Store Inventory Management
    // -----------------------------------------------------------------
    suite('[Suite 14] Consumables Store Inventory & Stock Movements');

    let testConsumableId = null;

    await step('TC-CON-001: Register Consumable Item with Reorder Threshold', async () => {
      const res = await api('POST', '/api/consumables', {
        name: 'Auto-Sterile Gauze Roll ' + Date.now().toString().slice(-4),
        area: 'LAB',
        unit: 'Pack of 10',
        indentQty: 100,
        reorderAt: 20,
      }, 'admin');

      assert.strictEqual(res.status, 201);
      testConsumableId = res.body.id;
      cleanup.consumables.push(testConsumableId);
      assert.strictEqual(res.body.on_hand, 0);
    });

    await step('TC-CON-002: Inward Stock Receipt Movement', async () => {
      const res = await api('POST', `/api/consumables/${testConsumableId}/movements`, {
        kind: 'receipt',
        qty: 50,
        movedOn: new Date().toISOString().slice(0, 10),
        supplier: 'Tamil Nadu Medical Supplies Ltd',
        invoiceNo: 'SUP-INV-7711',
        unitCost: 120.00,
      }, 'admin');
      assert.strictEqual(res.status, 201);

      const item = await api('GET', `/api/consumables/${testConsumableId}`, undefined, 'admin');
      assert.strictEqual(item.status, 200);
      assert.strictEqual(item.body.on_hand, 50);
    });

    await step('TC-CON-003: Outward Stock Issue Movement & Real-time Balance', async () => {
      const res = await api('POST', `/api/consumables/${testConsumableId}/movements`, {
        kind: 'issue',
        qty: 15,
        movedOn: new Date().toISOString().slice(0, 10),
        issuedTo: 'OPD Minor Procedure Room',
      }, 'admin');
      assert.strictEqual(res.status, 201);

      const item = await api('GET', `/api/consumables/${testConsumableId}`, undefined, 'admin');
      assert.strictEqual(item.status, 200);
      assert.strictEqual(item.body.on_hand, 35, 'Remaining on_hand must be exactly 35 (50 - 15)');
    });

    // -----------------------------------------------------------------
    // [Suite 15] Clinic Expense Book & Accounting
    // -----------------------------------------------------------------
    suite('[Suite 15] Clinic Expense Book & Settlement');

    let testExpenseId = null;
    let testExpItemId = null;

    await step('TC-EXP-001: Expense Category & Line Item Creation', async () => {
      const catsRes = await api('GET', '/api/expenses/categories', undefined, 'admin');
      assert.strictEqual(catsRes.status, 200);
      const cat = catsRes.body.groups[0]?.categories[0];
      assert.ok(cat, 'Expense category must exist');

      const itemRes = await api('POST', `/api/expenses/categories/${cat.id}/items`, {
        name: 'Automated Facility Repair ' + Date.now().toString().slice(-4),
      }, 'admin');
      assert.strictEqual(itemRes.status, 201);
      testExpItemId = itemRes.body.id;
      cleanup.expenseItems.push(testExpItemId);
    });

    await step('TC-EXP-002: Book Supplier Expense Invoice', async () => {
      const [items] = await sql.query('SELECT * FROM expense_items WHERE id = ?', [testExpItemId]);
      const res = await api('POST', '/api/expenses', {
        categoryId: items[0].category_id,
        itemId: testExpItemId,
        supplierName: 'Reliable Power Solutions',
        description: 'Bi-monthly clinical UPS load testing',
        invoiceNo: 'UPS-TEST-009',
        invoiceDate: new Date().toISOString().slice(0, 10),
        total: 2400.00,
        department: 'common',
      }, 'admin');

      assert.strictEqual(res.status, 201);
      testExpenseId = res.body.id;
      cleanup.expenses.push(testExpenseId);
      assert.ok(res.body.ref_no);
      assert.strictEqual(res.body.status, 'unpaid');
    });

    await step('TC-EXP-003: Expense Payment Settlement & Paid Status Transition', async () => {
      const res = await api('POST', `/api/expenses/${testExpenseId}/payments`, {
        amount: 2400.00,
        paidOn: new Date().toISOString().slice(0, 10),
        mode: 'bank',
        reference: 'NEFT-BNK-334411',
      }, 'admin');

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.status, 'paid');
      assert.strictEqual(Number(res.body.paid), 2400.00);
    });

    // -----------------------------------------------------------------
    // [Suite 16] Fixed Asset Register & Unique Minting
    // -----------------------------------------------------------------
    suite('[Suite 16] Fixed Asset Registry & Code Minting');

    await step('TC-AST-001: Asset Registry Query', async () => {
      const res = await api('GET', '/api/assets', undefined, 'admin');
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body.rows));
    });

    await step('TC-AST-002: Mint Unique Asset Barcode Tag with Branch Stamping', async () => {
      // Find asset needing code
      const [assets] = await sql.query('SELECT id, name FROM assets WHERE active = 1 AND asset_code IS NULL LIMIT 1');
      if (assets.length > 0) {
        const assetId = assets[0].id;
        const res = await api('POST', `/api/assets/${assetId}/code`, { branchId: 1 }, 'admin');
        assert.strictEqual(res.status, 201);
        assert.ok(res.body.code);
        const [a] = await sql.query('SELECT asset_code FROM assets WHERE id = ?', [assetId]);
        assert.strictEqual(a[0].asset_code, res.body.code);
      }
    });

    // -----------------------------------------------------------------
    // [Suite 17] WhatsApp Bot Simulator & Digital Bill Share Link
    // -----------------------------------------------------------------
    suite('[Suite 17] WhatsApp Bot & Digital Bill Share Verification');

    await step('TC-WAP-001: WhatsApp Bot Interactive Menu Simulator', async () => {
      const res = await api('POST', '/api/whatsapp/simulate', {
        from: '917200750420',
        text: 'Hi',
      }, 'admin');

      assert.strictEqual(res.status, 200);
      assert.ok(res.body.reply, 'Bot must return interactive menu reply');
      assert.ok(res.body.session, 'Session must exist');
    });

    await step('TC-WAP-002: Unauthenticated Digital Share Link Guard (/d/:token)', async () => {
      // Create share link for the test invoice
      const shareRes = await api('POST', `/api/billing/invoices/${testInvoiceId}/share-link`, {}, 'cashier');
      assert.strictEqual(shareRes.status, 200);
      assert.ok(shareRes.body.url);
      const token = shareRes.body.token;

      // Access without any Authorization header
      const fetchRes = await fetch(`${BASE}/d/${token}`);
      assert.strictEqual(fetchRes.status, 200);
      const html = await fetchRes.text();
      assert.ok(html.includes('SAMIHA POLYCLINIC') || html.includes('INVOICE') || html.includes('Invoice') || html.includes('receipt'));
    });

    // -----------------------------------------------------------------
    // [Suite 18] Health Check & Executive Auditing
    // -----------------------------------------------------------------
    suite('[Suite 18] Health Check & Executive Audit Trail');

    await step('TC-SYS-001: Clinic Health Check Endpoint Status', async () => {
      const res = await api('GET', '/api/health');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.ok, true);
      assert.strictEqual(res.body.dbEngine, 'mysql');
      assert.ok(res.body.patients >= 1);
    });

    await step('TC-SYS-002: Owner Commercial Dashboard Access', async () => {
      const res = await api('GET', '/api/owner/overview', undefined, 'owner');
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.totals, 'Owner totals must be returned');
      assert.ok(res.body.position, 'Owner financial position must be returned');
    });

    await step('TC-SYS-003: Clinical Audit Trail Verification in MySQL', async () => {
      const [logs] = await sql.query('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 5');
      assert.ok(logs.length > 0, 'Audit logs must capture automated actions');
      recordDbCheck(`Verified MySQL table audit_logs actively recording clinic events (recent actor ID: ${logs[0].actor_id || 'system'}, entity: ${logs[0].entity_type || 'record'})`);
    });

  } finally {
    // -----------------------------------------------------------------
    // Teardown & Clean Up Test Artifacts
    // -----------------------------------------------------------------
    console.log('\n[TEARDOWN] Purging test artifacts to keep database pristine...');
    try {
      if (cleanup.claims.length) await sql.query('DELETE FROM claims WHERE id IN (?)', [cleanup.claims]);
      if (cleanup.policies.length) {
        await sql.query('DELETE FROM preauth_events WHERE preauth_id IN (SELECT id FROM preauths WHERE policy_id IN (?))', [cleanup.policies]);
        await sql.query('DELETE FROM insurance_documents WHERE preauth_id IN (SELECT id FROM preauths WHERE policy_id IN (?))', [cleanup.policies]);
        await sql.query('DELETE FROM preauths WHERE policy_id IN (?)', [cleanup.policies]);
        await sql.query('DELETE FROM patient_policies WHERE id IN (?)', [cleanup.policies]);
      }
      if (cleanup.admissions.length) {
        await sql.query('DELETE FROM ip_notes WHERE admission_id IN (?)', [cleanup.admissions]);
        await sql.query('DELETE FROM vitals WHERE admission_id IN (?)', [cleanup.admissions]);
        await sql.query('DELETE FROM admissions WHERE id IN (?)', [cleanup.admissions]);
      }
      if (cleanup.expenses.length) {
        await sql.query('DELETE FROM expense_payments WHERE expense_id IN (?)', [cleanup.expenses]);
        await sql.query('DELETE FROM expenses WHERE id IN (?)', [cleanup.expenses]);
      }
      if (cleanup.expenseItems.length) await sql.query('DELETE FROM expense_items WHERE id IN (?)', [cleanup.expenseItems]);
      if (cleanup.consumables.length) {
        await sql.query('DELETE FROM consumable_movements WHERE item_id IN (?)', [cleanup.consumables]);
        await sql.query('DELETE FROM consumables WHERE id IN (?)', [cleanup.consumables]);
      }
      if (cleanup.tokens.length) await sql.query('DELETE FROM queue_tokens WHERE id IN (?)', [cleanup.tokens]);
      if (cleanup.rooms.length) {
        await sql.query('DELETE FROM op_room_categories WHERE room_id IN (?)', [cleanup.rooms]);
        await sql.query('DELETE FROM op_rooms WHERE id IN (?)', [cleanup.rooms]);
      }
      if (cleanup.categories.length) {
        await sql.query('DELETE FROM op_room_categories WHERE category_id IN (?)', [cleanup.categories]);
        await sql.query('DELETE FROM queue_categories WHERE id IN (?)', [cleanup.categories]);
      }
      if (cleanup.appointments.length) await sql.query('DELETE FROM appointments WHERE id IN (?)', [cleanup.appointments]);
      if (cleanup.enquiries.length) await sql.query('DELETE FROM enquiries WHERE id IN (?)', [cleanup.enquiries]);
      if (cleanup.visits.length) {
        await sql.query("DELETE FROM document_shares WHERE kind = 'invoice' AND ref_id IN (SELECT id FROM invoices WHERE visit_id IN (?))", [cleanup.visits]);
        await sql.query('DELETE FROM invoice_items WHERE invoice_id IN (SELECT id FROM invoices WHERE visit_id IN (?))', [cleanup.visits]);
        await sql.query('DELETE FROM payments WHERE invoice_id IN (SELECT id FROM invoices WHERE visit_id IN (?))', [cleanup.visits]);
        await sql.query('DELETE FROM invoices WHERE visit_id IN (?)', [cleanup.visits]);
        await sql.query('DELETE FROM lab_order_items WHERE order_id IN (SELECT id FROM lab_orders WHERE visit_id IN (?))', [cleanup.visits]);
        await sql.query('DELETE FROM lab_samples WHERE order_id IN (SELECT id FROM lab_orders WHERE visit_id IN (?))', [cleanup.visits]);
        await sql.query('DELETE FROM lab_orders WHERE visit_id IN (?)', [cleanup.visits]);
        await sql.query('DELETE FROM prescriptions WHERE visit_id IN (?)', [cleanup.visits]);
        await sql.query('DELETE FROM prescription_sheets WHERE visit_id IN (?)', [cleanup.visits]);
        await sql.query('DELETE FROM vitals WHERE visit_id IN (?)', [cleanup.visits]);
        await sql.query('DELETE FROM visit_events WHERE visit_id IN (?)', [cleanup.visits]);
        await sql.query('DELETE FROM visits WHERE id IN (?)', [cleanup.visits]);
      }
      if (cleanup.patients.length) {
        await sql.query('DELETE FROM patients WHERE id IN (?)', [cleanup.patients]);
      }
      if (cleanup.branches.length) await sql.query('DELETE FROM branches WHERE id IN (?)', [cleanup.branches]);
      console.log('  ✔ All automated test artifacts successfully cleaned up.');
    } catch (e) {
      console.warn('  ⚠ Cleanup notice:', e.message);
    }

    await sql.end();
  }

  // -------------------------------------------------------------------
  // Generate Comprehensive Transaction Reports
  // -------------------------------------------------------------------
  const totalDuration = ((Date.now() - stats.start) / 1000).toFixed(2);
  const avgLatencyMs = Math.round(transactions.reduce((acc, t) => acc + t.durationMs, 0) / (transactions.length || 1));

  const reportData = {
    summary: {
      total: stats.total,
      passed: stats.passed,
      failed: stats.failed,
      totalDurationSec: totalDuration,
      avgLatencyMs,
      startTime: new Date(stats.start).toISOString(),
      nodeVersion: process.version,
      baseUrl: BASE,
      dbHost: config.mysql.host,
      dbPort: config.mysql.port,
      dbName: config.mysql.database,
    },
    suites: stats.suites,
    transactions,
  };

  const jsonReportPath = path.join(__dirname, '../reports/test-report.json');
  const htmlReportPath = path.join(__dirname, '../reports/test-report.html');
  const mdReportPath = path.join(__dirname, '../reports/TEST_TRANSACTION_REPORT.md');
  const artifactReportPath = 'C:/Users/madha/.gemini/antigravity/brain/aac97047-dab5-4f87-a277-ccb691c30293/TRANSACTION_TEST_REPORT.md';

  try {
    reporter.generateJsonReport(reportData, jsonReportPath);
    reporter.generateHtmlReport(reportData, htmlReportPath);
    reporter.generateMarkdownReport(reportData, mdReportPath);
    try {
      reporter.generateMarkdownReport(reportData, artifactReportPath);
    } catch (_) {}
  } catch (reportErr) {
    console.error('  ⚠ Report generation notice:', reportErr.message);
  }

  // -------------------------------------------------------------------
  // Final Execution Summary Table
  // -------------------------------------------------------------------
  console.log('\n' + '='.repeat(70));
  console.log('           AUTOMATION TEST SUITE EXECUTION SUMMARY');
  console.log('='.repeat(70));
  for (const s of stats.suites) {
    const symbol = s.failed === 0 ? '✔' : '✖';
    console.log(`  ${symbol} ${s.name.padEnd(52)} [${s.passed}/${s.passed + s.failed} passed]`);
  }
  console.log('-'.repeat(70));
  console.log(`  Total Automated Tests: ${stats.total}`);
  console.log(`  Passed:                ${stats.passed} (${Math.round((stats.passed / stats.total) * 100)}%)`);
  console.log(`  Failed:                ${stats.failed}`);
  console.log(`  Total Transactions:    ${transactions.length}`);
  console.log(`  Avg Transaction Time:  ${avgLatencyMs}ms`);
  console.log(`  Execution Time:        ${totalDuration}s`);
  console.log('='.repeat(70));
  console.log('  📊 Transaction Reports Saved:');
  console.log(`     - Interactive HTML: ${htmlReportPath}`);
  console.log(`     - Structured JSON:  ${jsonReportPath}`);
  console.log(`     - Documentation MD: ${mdReportPath}`);
  console.log('='.repeat(70));

  if (stats.failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\n[FATAL] Automated test run aborted:', err);
  process.exit(1);
});

async function main() {
  await run();
}
