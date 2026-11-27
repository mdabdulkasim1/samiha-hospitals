'use strict';
/**
 * ============================================================================
 * SAMIHA POLYCLINIC & DIAGNOSTICS — COMPREHENSIVE TAMIL NADU DEMO DATA SEEDER
 * ============================================================================
 * Seeds rich, authentic Tamil Nadu clinical records across the entire ERP:
 *
 *  1. Multi-Branch Network (Melapalayam, Palayamkottai, Tirunelveli Jxn, Tenkasi)
 *  2. 25 Realistic Tamil Nadu Patient Profiles (UHID, local addresses, chronic tags)
 *  3. Front-Desk Enquiries & Leads (Walk-ins, WhatsApp, Phone calls)
 *  4. Doctor Duty Schedules & Service-Linked Appointments
 *  5. Consultation Rooms & Live Token Queue Management
 *  6. OPD Visits Flow across all stages (Waiting, Vitals, Consultation, Billed)
 *  7. Complete Nurse Vitals Station Records & Automatic BMI Computations
 *  8. Doctor SOAP Clinical Notes & Coded ICD-10 Diagnoses
 *  9. Prescription Sheets & Indian Formulary Prescriptions
 * 10. Diagnostics Investigation Orders, Barcode Samples & Pathologist Reports
 * 11. Central Billing Invoices, Sliding-Scale Concessions & UPI/Cash Payments
 * 12. Pharmacy Stock Batches, OTC Sales & Stock Ledger Movements
 * 13. IPD In-Patient Admissions, Ward Bed Allotments, Rounds & Discharge Summaries
 * 14. Cashless Health Insurance (Star Health, TN CMCHIS, Medi Assist, Vidal)
 * 15. Consumables Store Inventory & Stock Movements
 * 16. Clinic Expense Book & Tamil Nadu Vendor Invoices (TNEB, Bio-Medical Waste)
 * 17. Fixed Assets Registry & Minted Barcode Tags
 * 18. WhatsApp Chatbot Sessions & Patient Messages
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
let config = require('../config');

// Support targeting production database via --prod or ENV_FILE=.env.production
const isProd = process.argv.includes('--prod') ||
               process.argv.includes('--production') ||
               process.env.NODE_ENV === 'production' ||
               process.env.ENV_FILE === '.env.production';

let targetDbConfig = { ...config.mysql };

if (isProd) {
  const envPath = path.resolve(__dirname, '../../.env.production');
  if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    const dbHost = envContent.match(/DB_HOST=([^\r\n]+)/)?.[1]?.trim();
    const dbPort = Number(envContent.match(/DB_PORT=([^\r\n]+)/)?.[1]?.trim() || 3306);
    const dbUser = envContent.match(/DB_USER=([^\r\n]+)/)?.[1]?.trim();
    let dbPass = envContent.match(/DB_PASSWORD=([^\r\n]+)/)?.[1]?.trim() || '';
    if ((dbPass.startsWith('"') && dbPass.endsWith('"')) || (dbPass.startsWith("'") && dbPass.endsWith("'"))) {
      dbPass = dbPass.slice(1, -1);
    }
    const dbName = envContent.match(/DB_NAME=([^\r\n]+)/)?.[1]?.trim();
    if (dbHost && dbUser && dbName) {
      targetDbConfig = {
        host: dbHost,
        port: dbPort,
        user: dbUser,
        password: dbPass,
        database: dbName,
      };
    }
  }
}

function pad(n, width) { return String(n).padStart(width, '0'); }
const yymm = () => {
  const d = new Date();
  return `${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1, 2)}`;
};

async function main() {
  console.log('='.repeat(72));
  console.log(`   SAMIHA POLYCLINIC & DIAGNOSTICS — TAMIL NADU DEMO DATA SEEDER [${isProd ? 'PRODUCTION' : 'LOCAL'}]`);
  console.log(`   Target DB: ${targetDbConfig.host}:${targetDbConfig.port} / ${targetDbConfig.database}`);
  console.log('='.repeat(72));

  const conn = await mysql.createConnection({
    ...targetDbConfig,
    dateStrings: true,
  });

  try {
    // -----------------------------------------------------------------
    // 1. Branches Setup
    // -----------------------------------------------------------------
    console.log('\n[1/18] Configuring Tamil Nadu Clinic Branches...');
    await conn.query("DELETE FROM branches WHERE code LIKE 'T%' AND name LIKE '%Automation%'");
    
    const branches = [
      { id: 1, code: 'MPM', name: 'Melapalayam Main Polyclinic', address: '44 Nethaji Road, Melapalayam, Tirunelveli - 627 005', is_default: 1 },
      { id: 2, code: 'PLK', name: 'Palayamkottai Diagnostics Center', address: '12 South Car Street, Palayamkottai, Tirunelveli - 627 002', is_default: 0 },
      { id: 3, code: 'TNJ', name: 'Tirunelveli Junction Express Clinic', address: '88 Railway Feeder Road, Tirunelveli Junction - 627 001', is_default: 0 },
      { id: 4, code: 'TKS', name: 'Tenkasi Community Health Clinic', address: '15 Kasi Viswanathar Sannathi St, Tenkasi - 627 811', is_default: 0 },
    ];

    for (const b of branches) {
      await conn.query(
        `INSERT INTO branches (id, code, name, address, is_default, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE name = VALUES(name), address = VALUES(address), active = 1`,
        [b.id, b.code, b.name, b.address, b.is_default]
      );
    }
    console.log('  ✔ Branches configured (Melapalayam, Palayamkottai, Tirunelveli Jxn, Tenkasi)');

    // -----------------------------------------------------------------
    // 2. Realistic Tamil Nadu Patients
    // -----------------------------------------------------------------
    console.log('\n[2/18] Seeding 25 Authentic Tamil Nadu Patient Profiles...');
    const patientData = [
      {
        uhid: 'SPD26000001', first: 'Meeran', last: 'Mohideen K.', gender: 'male', age: 58,
        phone: '9443152011', address: '14 Hameedpuram 3rd Street, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'B+', chronic: 'Type 2 Diabetes Mellitus, Hypertension', allergies: 'Sulfa drugs',
        sliding: 'B', uninsured: 0, insurer: 'Star Health', policy: 'SH-TN-9920145'
      },
      {
        uhid: 'SPD26000002', first: 'Fathima', last: 'Zohra S.', gender: 'female', age: 32,
        phone: '9842188440', address: '82 Bazaar Street, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'O+', chronic: 'Gestational Diabetes, G2P1 (28 Weeks)', allergies: 'None',
        sliding: 'A', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000003', first: 'Muthukumar', last: 'S.', gender: 'male', age: 46,
        phone: '9789721340', address: '25 High Ground, Palayamkottai', city: 'Tirunelveli', pincode: '627002',
        blood: 'A+', chronic: 'Chronic Low Back Pain, Dyspepsia', allergies: 'Penicillin',
        sliding: 'C', uninsured: 0, insurer: 'Medi Assist TPA', policy: 'MA-TN-887120'
      },
      {
        uhid: 'SPD26000004', first: 'Karthikeyan', last: 'R.', gender: 'male', age: 38,
        phone: '9944210985', address: '104 SN High Road, Tirunelveli Town', city: 'Tirunelveli', pincode: '627006',
        blood: 'O+', chronic: 'Acute Febrile Illness, Suspected Dengue', allergies: 'None',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000005', first: 'Syed Ali', last: 'Fathima M.', gender: 'female', age: 64,
        phone: '9442018899', address: '49 Periya Kothba Pallivasal St, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'B+', chronic: 'Bilateral Knee Osteoarthritis, Hypothyroidism', allergies: 'NSAIDs (Aspirin)',
        sliding: 'A', uninsured: 1, insurer: 'TN CMCHIS', policy: 'CMCHIS-TNV-2026-9901'
      },
      {
        uhid: 'SPD26000006', first: 'Anbarasan', last: 'K.', gender: 'male', age: 8,
        phone: '9842099123', address: '18 Shanti Nagar, Palayamkottai', city: 'Tirunelveli', pincode: '627002',
        blood: 'AB+', chronic: 'Bronchial Asthma, Allergic Rhinitis', allergies: 'Dust, Peanuts',
        sliding: 'A', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000007', first: 'Selvi', last: 'M.', gender: 'female', age: 29,
        phone: '9789012345', address: '73 NGO Colony, Perumalpuram', city: 'Tirunelveli', pincode: '627007',
        blood: 'O+', chronic: 'PCOD, Infertility evaluation', allergies: 'None',
        sliding: 'C', uninsured: 0, insurer: 'Star Health', policy: 'SH-TN-778231'
      },
      {
        uhid: 'SPD26000008', first: 'Noorjahan', last: 'Begum', gender: 'female', age: 52,
        phone: '9443219870', address: '11 Kurichi Main Road, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'A+', chronic: 'Hypertension, Dyslipidemia', allergies: 'None',
        sliding: 'B', uninsured: 0, insurer: 'ICICI Lombard', policy: 'IL-TNV-554109'
      },
      {
        uhid: 'SPD26000009', first: 'Subbulakshmi', last: 'S.', gender: 'female', age: 71,
        phone: '9842167890', address: '5 Sannathi Street, Tenkasi', city: 'Tenkasi', pincode: '627811',
        blood: 'B+', chronic: 'Generalised Debility, Senile Cataract pre-op', allergies: 'None',
        sliding: 'A', uninsured: 1, insurer: 'TN CMCHIS', policy: 'CMCHIS-TKS-889123'
      },
      {
        uhid: 'SPD26000010', first: 'Thameem', last: 'Ansari A.', gender: 'male', age: 35,
        phone: '9944301298', address: '62 Muslim Street, Kadayanallur', city: 'Tenkasi', pincode: '627751',
        blood: 'O+', chronic: 'Acute Gastroenteritis, Moderate Dehydration', allergies: 'None',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000011', first: 'Gomathi', last: 'Nayagam P.', gender: 'male', age: 42,
        phone: '9789123456', address: '30 Car Street, Ambasamudram', city: 'Tirunelveli', pincode: '627401',
        blood: 'A+', chronic: 'Left Renal Calculus (Kidney Stone), Dysuria', allergies: 'Ciprofloxacin',
        sliding: 'C', uninsured: 0, insurer: 'Vidal Health', policy: 'VH-TNV-109283'
      },
      {
        uhid: 'SPD26000012', first: 'Sheik', last: 'Dawood M.', gender: 'male', age: 61,
        phone: '9443890123', address: '22 Al-Ameen Nagar, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'O-', chronic: 'Coronary Artery Disease (Post-PTCA), Type 2 DM', allergies: 'None',
        sliding: 'B', uninsured: 0, insurer: 'Star Health', policy: 'SH-TNV-884920'
      },
      {
        uhid: 'SPD26000013', first: 'Marimuthu', last: 'P.', gender: 'male', age: 49,
        phone: '9842345678', address: '19 Cheranmahadevi Road, Pettai', city: 'Tirunelveli', pincode: '627010',
        blood: 'B+', chronic: 'Tinea Corporis, Pruritus', allergies: 'None',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000014', first: 'Asma', last: 'Banu K.', gender: 'female', age: 24,
        phone: '9944567890', address: '4 V.M. Chatram, Palayamkottai', city: 'Tirunelveli', pincode: '627011',
        blood: 'O+', chronic: 'Primi Gravida (12 Weeks), Morning Sickness', allergies: 'None',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000015', first: 'Senthil', last: 'Nathan V.', gender: 'male', age: 55,
        phone: '9789456123', address: '8 Vannarpettai Main Road, Tirunelveli', city: 'Tirunelveli', pincode: '627003',
        blood: 'A+', chronic: 'Diabetic Peripheral Neuropathy, Early Foot Ulcer', allergies: 'None',
        sliding: 'C', uninsured: 0, insurer: 'Star Health', policy: 'SH-TNV-129480'
      },
      {
        uhid: 'SPD26000016', first: 'Thangavel', last: 'M.', gender: 'male', age: 67,
        phone: '9443678901', address: '93 Main Road, Alangulam', city: 'Tenkasi', pincode: '627851',
        blood: 'O+', chronic: 'Chronic Obstructive Pulmonary Disease (COPD)', allergies: 'Dust',
        sliding: 'A', uninsured: 1, insurer: 'TN CMCHIS', policy: 'CMCHIS-TKS-334912'
      },
      {
        uhid: 'SPD26000017', first: 'Rasheeda', last: 'Parveen', gender: 'female', age: 41,
        phone: '9842567890', address: '36 Quaid-e-Millath Nagar, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'B+', chronic: 'Iron Deficiency Anemia, Dysfunctional Uterine Bleeding', allergies: 'Iron Injections',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000018', first: 'Kalaiselvi', last: 'R.', gender: 'female', age: 34,
        phone: '9944789012', address: '58 Samathanapuram, Palayamkottai', city: 'Tirunelveli', pincode: '627002',
        blood: 'AB+', chronic: 'Migraine with Aura, Tension Headache', allergies: 'None',
        sliding: 'C', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000019', first: 'Mohamed', last: 'Bilal S.', gender: 'male', age: 19,
        phone: '9789890123', address: '12 Rahmath Nagar, Palayamkottai', city: 'Tirunelveli', pincode: '627011',
        blood: 'O+', chronic: 'Right Ankle Inversion Sprain (Football injury)', allergies: 'None',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000020', first: 'Meenakshi', last: 'Sundaram K.', gender: 'male', age: 50,
        phone: '9443901234', address: '40 Town Hall Road, Tirunelveli', city: 'Tirunelveli', pincode: '627001',
        blood: 'A+', chronic: 'Executive Master Health Checkup, Borderline Sugar', allergies: 'None',
        sliding: 'D', uninsured: 0, insurer: 'HDFC ERGO', policy: 'HE-TNV-998811'
      },
      {
        uhid: 'SPD26000021', first: 'Jannathul', last: 'Firdous', gender: 'female', age: 27,
        phone: '9842789012', address: '17 Post Office Street, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'B+', chronic: 'Post-Natal Care (6 Weeks), Lactation Review', allergies: 'None',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000022', first: 'Sivakumar', last: 'K.', gender: 'male', age: 44,
        phone: '9944901234', address: '84 Kurukkuthorai, Tirunelveli', city: 'Tirunelveli', pincode: '627006',
        blood: 'O+', chronic: 'Non-Alcoholic Fatty Liver Grade 1, High Triglycerides', allergies: 'None',
        sliding: 'C', uninsured: 0, insurer: 'Star Health', policy: 'SH-TNV-445511'
      },
      {
        uhid: 'SPD26000023', first: 'Mariam', last: 'Beevi', gender: 'female', age: 68,
        phone: '9789019283', address: '2 Madina Nagar, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'A+', chronic: 'Longstanding Diabetes (15 yrs), Diabetic Retinopathy', allergies: 'Sulfa drugs',
        sliding: 'A', uninsured: 1, insurer: 'TN CMCHIS', policy: 'CMCHIS-TNV-110022'
      },
      {
        uhid: 'SPD26000024', first: 'Murugesan', last: 'A.', gender: 'male', age: 39,
        phone: '9443123450', address: '71 Kalakkad Road, Nanguneri', city: 'Tirunelveli', pincode: '627108',
        blood: 'B+', chronic: 'Allergic Sinusitis, Chronic Pharyngitis', allergies: 'Cold weather',
        sliding: 'B', uninsured: 1, insurer: null, policy: null
      },
      {
        uhid: 'SPD26000025', first: 'Baby of', last: 'Fathima Zohra', gender: 'female', age: 2,
        phone: '9842188440', address: '82 Bazaar Street, Melapalayam', city: 'Tirunelveli', pincode: '627005',
        blood: 'O+', chronic: 'Pediatric Well-Baby Checkup, MMR Booster due', allergies: 'None',
        sliding: 'A', uninsured: 1, insurer: null, policy: null
      },
    ];

    // Clean up duplicate unreferenced patient rows if any
    await conn.query('DELETE FROM patients WHERE id >= 133');

    const patientMap = {};
    for (const p of patientData) {
      const [existing] = await conn.query('SELECT id FROM patients WHERE uhid = ?', [p.uhid]);
      if (existing.length > 0) {
        await conn.query(
          `UPDATE patients SET first_name = ?, last_name = ?, gender = ?, age_years = ?, phone = ?, whatsapp = ?,
                               address = ?, city = ?, state = 'Tamil Nadu', pincode = ?, blood_group = ?,
                               is_uninsured = ?, insurance_provider = ?, insurance_policy_no = ?, allergies = ?,
                               chronic_conditions = ?, sliding_scale_band = ?, consent_treatment = 1,
                               consent_privacy = 1, consent_contact = 1, active = 1, branch_id = 1
           WHERE id = ?`,
          [p.first, p.last, p.gender, p.age, p.phone, p.phone, p.address, p.city, p.pincode,
           p.blood, p.uninsured, p.insurer, p.policy, p.allergies, p.chronic, p.sliding, existing[0].id]
        );
        patientMap[p.uhid] = existing[0].id;
      } else {
        const [res] = await conn.query(
          `INSERT INTO patients (uhid, first_name, last_name, gender, age_years, phone, whatsapp,
                                 address, city, state, pincode, blood_group, is_uninsured,
                                 insurance_provider, insurance_policy_no, allergies, chronic_conditions,
                                 sliding_scale_band, consent_treatment, consent_privacy, consent_contact,
                                 consent_signed_at, active, branch_id, registered_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Tamil Nadu', ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1, NOW(), 1, 1, NOW())`,
          [p.uhid, p.first, p.last, p.gender, p.age, p.phone, p.phone, p.address, p.city, p.pincode,
           p.blood, p.uninsured, p.insurer, p.policy, p.allergies, p.chronic, p.sliding]
        );
        patientMap[p.uhid] = res.insertId;
      }
    }
    console.log(`  ✔ Successfully seeded ${patientData.length} patient profiles in Melapalayam/Tirunelveli.`);

    // -----------------------------------------------------------------
    // 3. Front Desk Enquiries
    // -----------------------------------------------------------------
    console.log('\n[3/18] Seeding Front-Desk Enquiries...');
    const enquiriesData = [
      { name: 'K. Meeran Mohideen', phone: '9443152011', source: 'walk_in', dept: 1, subject: 'HbA1c & Fasting Sugar Package enquiry', status: 'converted', notes: 'Converted to OPD visit with Dr. Imran Sheikh.' },
      { name: 'Fathima Zohra', phone: '9842188440', source: 'whatsapp', dept: 3, subject: 'Antenatal Anomaly Scan timing with Dr. Nafisa', status: 'converted', notes: 'Appointment booked for Wednesday 10 AM.' },
      { name: 'S. Muthukumar', phone: '9789721340', source: 'phone', dept: 7, subject: 'Orthopedic Knee checkup fees and X-Ray charges', status: 'contacted', notes: 'Explained consultation fee ₹600 + X-ray ₹350.' },
      { name: 'S. Kalidass (Father of Anbarasan)', phone: '9842099123', source: 'walk_in', dept: 2, subject: 'Pediatric Asthma nebulization charges', status: 'converted', notes: 'Referred to Dr. Sara Ahmed.' },
      { name: 'R. Senthil Nathan', phone: '9789456123', source: 'phone', dept: 1, subject: 'Diabetic foot neuropathy checkup package', status: 'contacted', notes: 'Sent package brochure on WhatsApp.' },
      { name: 'M. Sheik Dawood', phone: '9443890123', source: 'walk_in', dept: 4, subject: 'ECG + 2D Echo appointment with Dr. Arif Hussain', status: 'converted', notes: 'Doctor consult + Echo scheduled.' },
      { name: 'K. Meenakshi Sundaram', phone: '9443901234', source: 'phone', dept: 1, subject: 'Comprehensive Senior Citizen Health Checkup', status: 'converted', notes: 'Fasting instructions given for 8:00 AM.' },
      { name: 'S. Subbulakshmi', phone: '9842167890', source: 'walk_in', dept: 1, subject: 'TN CMCHIS Govt Insurance Free Treatment eligibility', status: 'converted', notes: 'Checked smart ration card and registered.' },
    ];

    for (let i = 0; i < enquiriesData.length; i++) {
      const eq = enquiriesData[i];
      const refNo = `ENQ${yymm()}${pad(i + 1, 4)}`;
      await conn.query(
        `INSERT INTO enquiries (ref_no, source, name, phone, department_id, subject, notes, status, branch_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE status = VALUES(status), notes = VALUES(notes)`,
        [refNo, eq.source, eq.name, eq.phone, eq.dept, eq.subject, eq.notes, eq.status]
      );
    }
    console.log(`  ✔ Seeded ${enquiriesData.length} front-desk enquiries.`);

    // -----------------------------------------------------------------
    // 4. Appointments
    // -----------------------------------------------------------------
    console.log('\n[4/18] Seeding Clinical Appointments...');
    const appointmentsData = [
      { patientUhid: 'SPD26000001', docId: 9, deptId: 1, slot: '2026-11-25 09:30:00', status: 'completed', reason: 'Diabetes HbA1c review' },
      { patientUhid: 'SPD26000002', docId: 11, deptId: 3, slot: '2026-11-25 10:00:00', status: 'completed', reason: 'Antenatal 28 weeks routine check' },
      { patientUhid: 'SPD26000003', docId: 15, deptId: 7, slot: '2026-11-25 10:30:00', status: 'completed', reason: 'Knee joint pain & back stiffness' },
      { patientUhid: 'SPD26000004', docId: 9, deptId: 1, slot: '2026-11-25 11:00:00', status: 'completed', reason: 'Acute fever with severe body ache' },
      { patientUhid: 'SPD26000006', docId: 10, deptId: 2, slot: '2026-11-25 11:30:00', status: 'completed', reason: 'Recurrent nighttime cough & wheeze' },
      { patientUhid: 'SPD26000012', docId: 15, deptId: 4, slot: '2026-11-25 12:00:00', status: 'completed', reason: 'Post-stent 6 months cardiology review' },
      { patientUhid: 'SPD26000013', docId: 14, deptId: 6, slot: '2026-11-25 17:00:00', status: 'booked', reason: 'Fungal skin rash review' },
      { patientUhid: 'SPD26000020', docId: 9, deptId: 1, slot: '2026-11-26 09:00:00', status: 'booked', reason: 'Master health checkup fasting tests' },
      { patientUhid: 'SPD26000025', docId: 10, deptId: 2, slot: '2026-11-26 10:00:00', status: 'booked', reason: '2-year booster vaccination' },
      { patientUhid: 'SPD26000015', docId: 9, deptId: 1, slot: '2026-11-26 11:00:00', status: 'booked', reason: 'Diabetic foot ulcer dressing check' },
    ];

    const apptMap = {};
    for (let i = 0; i < appointmentsData.length; i++) {
      const ap = appointmentsData[i];
      const apptNo = `APT${yymm()}${pad(i + 1, 4)}`;
      const pId = patientMap[ap.patientUhid];
      await conn.query(
        `INSERT INTO appointments (appt_no, patient_id, doctor_id, department_id, scheduled_at,
                                   slot_minutes, token_no, visit_kind, source, status, reason, branch_id, created_at)
         VALUES (?, ?, ?, ?, ?, 15, ?, 'routine', 'reception', ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE status = VALUES(status), reason = VALUES(reason)`,
        [apptNo, pId, ap.docId, ap.deptId, ap.slot, i + 1, ap.status, ap.reason]
      );
      const [rows] = await conn.query('SELECT id FROM appointments WHERE appt_no = ?', [apptNo]);
      apptMap[ap.patientUhid] = rows[0].id;
    }
    console.log(`  ✔ Seeded ${appointmentsData.length} scheduled clinical appointments.`);

    // -----------------------------------------------------------------
    // 5. Token Queue Management & Kiosk Live State
    // -----------------------------------------------------------------
    console.log('\n[5/18] Seeding OP Consultation Queue Tokens...');
    const queueData = [
      { roomId: 1, categoryId: 5, seq: 1, label: '05-001', status: 'done' },
      { roomId: 1, categoryId: 5, seq: 2, label: '05-002', status: 'done' },
      { roomId: 1, categoryId: 5, seq: 3, label: '05-003', status: 'done' },
      { roomId: 1, categoryId: 5, seq: 4, label: '05-004', status: 'serving' },
      { roomId: 1, categoryId: 5, seq: 5, label: '05-005', status: 'called' },
      { roomId: 1, categoryId: 5, seq: 6, label: '05-006', status: 'waiting' },
      { roomId: 2, categoryId: 8, seq: 1, label: '08-001', status: 'done' },
      { roomId: 2, categoryId: 8, seq: 2, label: '08-002', status: 'serving' },
      { roomId: 3, categoryId: 7, seq: 1, label: '07-001', status: 'done' },
      { roomId: 4, categoryId: 9, seq: 1, label: '09-001', status: 'done' },
    ];

    for (const q of queueData) {
      await conn.query(
        `INSERT INTO queue_tokens (room_id, category_id, issue_date, seq, label, status, branch_id, created_at)
         VALUES (?, ?, CURRENT_DATE, ?, ?, ?, 1, NOW())`,
        [q.roomId, q.categoryId, q.seq, q.label, q.status]
      );
    }
    console.log(`  ✔ Live OP queue tokens populated across rooms OP-1 to OP-4.`);

    // -----------------------------------------------------------------
    // 6. Outpatient (OPD) Visits
    // -----------------------------------------------------------------
    console.log('\n[6/18] Seeding Outpatient (OPD) Visits across all workflow stages...');
    const visitsData = [
      { uhid: 'SPD26000001', docId: 9, deptId: 1, status: 'completed', reason: 'Diabetes 3-month review and glycemic control' },
      { uhid: 'SPD26000002', docId: 11, deptId: 3, status: 'completed', reason: 'Antenatal third trimester review (28 weeks)' },
      { uhid: 'SPD26000003', docId: 15, deptId: 7, status: 'completed', reason: 'Severe right knee pain and difficulty squatting' },
      { uhid: 'SPD26000004', docId: 9, deptId: 1, status: 'completed', reason: 'Fever 101.5 F, headache, retro-orbital pain' },
      { uhid: 'SPD26000005', docId: 15, deptId: 7, status: 'completed', reason: 'Both knees crepitus and swelling' },
      { uhid: 'SPD26000006', docId: 10, deptId: 2, status: 'completed', reason: 'Child persistent nocturnal cough and wheeze' },
      { uhid: 'SPD26000007', docId: 11, deptId: 3, status: 'completed', reason: 'Irregular cycles and weight gain' },
      { uhid: 'SPD26000008', docId: 9, deptId: 1, status: 'completed', reason: 'Routine BP monitoring and dizziness' },
      { uhid: 'SPD26000010', docId: 9, deptId: 1, status: 'completed', reason: 'Watery loose stools, vomiting and fatigue' },
      { uhid: 'SPD26000012', docId: 15, deptId: 4, status: 'completed', reason: 'Cardiology routine review post coronary stenting' },
      { uhid: 'SPD26000014', docId: 11, deptId: 3, status: 'vitals_done', reason: 'First trimester antenatal registration' },
      { uhid: 'SPD26000015', docId: 9, deptId: 1, status: 'fee_paid', reason: 'Diabetic foot ulcer dressing check' },
      { uhid: 'SPD26000019', docId: 15, deptId: 7, status: 'checked_in', reason: 'Right ankle swollen after twist' },
      { uhid: 'SPD26000017', docId: 11, deptId: 3, status: 'waiting_room', reason: 'Heavy bleeding and fatigue' },
    ];

    const visitMap = {};
    for (let i = 0; i < visitsData.length; i++) {
      const vd = visitsData[i];
      const pId = patientMap[vd.uhid];
      const visitNo = `OP${yymm()}${pad(i + 1, 5)}`;
      const [existingV] = await conn.query('SELECT id FROM visits WHERE visit_no = ?', [visitNo]);
      let vId;
      if (existingV.length > 0) {
        vId = existingV[0].id;
        await conn.query(
          `UPDATE visits SET patient_id = ?, appointment_id = ?, doctor_id = ?, department_id = ?,
                             visit_type = 'opd', status = ?, token_no = ?, reason_for_visit = ?, branch_id = 1
           WHERE id = ?`,
          [pId, apptMap[vd.uhid] || null, vd.docId, vd.deptId, vd.status, i + 1, vd.reason, vId]
        );
      } else {
        const [res] = await conn.query(
          `INSERT INTO visits (visit_no, patient_id, appointment_id, doctor_id, department_id,
                               visit_type, status, token_no, reason_for_visit, is_new_patient,
                               arrived_at, vitals_at, consult_start_at, consult_end_at, branch_id, created_at)
           VALUES (?, ?, ?, ?, ?, 'opd', ?, ?, ?, 0, NOW(), NOW(), NOW(), NOW(), 1, NOW())`,
          [visitNo, pId, apptMap[vd.uhid] || null, vd.docId, vd.deptId, vd.status, i + 1, vd.reason]
        );
        vId = res.insertId;
      }
      visitMap[vd.uhid] = vId;

      // Event audit for completed visits
      if (vd.status === 'completed' || vd.status === 'fee_paid') {
        await conn.query(
          `INSERT INTO visit_events (visit_id, stage, detail, actor_id, created_at)
           VALUES (?, 'consultation_fee_paid', 'Cashier collected consultation fee ₹500', 7, NOW())`,
          [vId]
        );
      }
    }
    console.log(`  ✔ Seeded ${visitsData.length} OPD visits across reception, vitals, consultation & checkout.`);

    // -----------------------------------------------------------------
    // 7. Nurse Vitals Records & BMI Calculations
    // -----------------------------------------------------------------
    console.log('\n[7/18] Seeding Nurse Station Vitals Records & BMI Calculations...');
    const vitalsData = [
      { uhid: 'SPD26000001', bpS: 138, bpD: 88, pulse: 78, temp: 36.8, wt: 72.0, ht: 168.0, spo2: 98, notes: 'Patient conscious, alert. Mildly elevated BP.' },
      { uhid: 'SPD26000002', bpS: 112, bpD: 74, pulse: 82, temp: 36.6, wt: 64.5, ht: 156.0, spo2: 99, notes: 'Antenatal mother. Fetal heart rate audible.' },
      { uhid: 'SPD26000003', bpS: 126, bpD: 82, pulse: 74, temp: 36.7, wt: 76.0, ht: 172.0, spo2: 98, notes: 'Limps slightly while walking. BP normal.' },
      { uhid: 'SPD26000004', bpS: 110, bpD: 70, pulse: 104, temp: 38.6, wt: 65.0, ht: 170.0, spo2: 97, notes: 'High fever, flushed face, shivering.' },
      { uhid: 'SPD26000005', bpS: 144, bpD: 92, pulse: 72, temp: 36.8, wt: 68.0, ht: 152.0, spo2: 98, notes: 'Elderly lady with walker. Stage 1 HTN.' },
      { uhid: 'SPD26000006', bpS: 98, bpD: 62, pulse: 94, temp: 37.1, wt: 24.0, ht: 124.0, spo2: 96, notes: 'Pediatric patient. Audible expiratory wheeze.' },
      { uhid: 'SPD26000007', bpS: 116, bpD: 76, pulse: 76, temp: 36.7, wt: 69.0, ht: 158.0, spo2: 99, notes: 'BMI 27.6 (Overweight). Menstrual complaint.' },
      { uhid: 'SPD26000008', bpS: 150, bpD: 94, pulse: 80, temp: 36.8, wt: 71.0, ht: 155.0, spo2: 98, notes: 'Patient missed morning Amlong dose.' },
      { uhid: 'SPD26000010', bpS: 102, bpD: 64, pulse: 96, temp: 37.4, wt: 62.0, ht: 169.0, spo2: 98, notes: 'Dry tongue, mild dehydration signs.' },
      { uhid: 'SPD26000012', bpS: 122, bpD: 78, pulse: 68, temp: 36.6, wt: 74.0, ht: 167.0, spo2: 99, notes: 'Regular rhythm, stable post-stent hemodynamics.' },
      { uhid: 'SPD26000014', bpS: 108, bpD: 70, pulse: 80, temp: 36.6, wt: 52.0, ht: 154.0, spo2: 99, notes: 'First trimester pregnancy vitals stable.' },
    ];

    for (const v of vitalsData) {
      const vId = visitMap[v.uhid];
      const pId = patientMap[v.uhid];
      const bmi = parseFloat((v.wt / Math.pow(v.ht / 100, 2)).toFixed(1));
      await conn.query(
        `INSERT INTO vitals (visit_id, patient_id, bp_systolic, bp_diastolic, pulse, temp_c,
                            weight_kg, height_cm, bmi, spo2, notes, recorded_by, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4, NOW())
         ON DUPLICATE KEY UPDATE bp_systolic = VALUES(bp_systolic), bmi = VALUES(bmi)`,
        [vId, pId, v.bpS, v.bpD, v.pulse, v.temp, v.wt, v.ht, bmi, v.spo2, v.notes]
      );
    }
    console.log(`  ✔ Seeded ${vitalsData.length} detailed nursing vitals records with BMI calculation.`);

    // -----------------------------------------------------------------
    // 8. Doctor Clinical Consultations & SOAP Notes
    // -----------------------------------------------------------------
    console.log('\n[8/18] Seeding Doctor SOAP Clinical Consultations & ICD-10 Diagnoses...');
    const consultationsData = [
      {
        uhid: 'SPD26000001', docId: 9,
        cc: 'Routine diabetic follow-up. Polyuria and mild tingling sensation in bilateral feet.',
        s: 'Known diabetic for 8 years on Glycomet 500mg BD. Reports skipping medication occasionally. Diet not strictly controlled; took sweets at family wedding.',
        o: 'Well-nourished. BP 138/88 mmHg. PR 78/min. Systemic examination normal. Monofilament test shows mildly reduced sensation over great toes.',
        a: 'Type 2 Diabetes Mellitus with sub-optimal glycemic control (E11.65). Early diabetic sensory neuropathy.',
        p: 'Advise HbA1c, Fasting Blood Sugar, Urine Microalbumin. Step up Metformin to 1000mg BD. Add Methylcobalamin. Strict low carb diet & 30 min brisk walk.',
        icd: 'E11.65', icdTitle: 'Type 2 diabetes mellitus with hyperglycaemia'
      },
      {
        uhid: 'SPD26000002', docId: 11,
        cc: 'Antenatal routine check at 28 weeks. Occasional pedal edema in evening.',
        s: 'Gravida 2 Para 1 Living 1 at 28 weeks 3 days. Good fetal movements felt. No leaking or bleeding P/V. No headache or visual blurring.',
        o: 'Pallor absent. BP 112/74 mmHg. P/A: Fundal height corresponds to 28 weeks. Longitudinal lie, cephalic presentation. FHR 142 bpm regular. Mild bilateral pedal edema.',
        a: 'Single live intrauterine gestation at 28 weeks (O26.9). Normal progress.',
        p: 'Continue Iron and Calcium supplements. Oral Glucose Tolerance Test (OGTT 75g) screening. Growth scan at 32 weeks. Review after 2 weeks.',
        icd: 'O26.9', icdTitle: 'Pregnancy-related condition, unspecified'
      },
      {
        uhid: 'SPD26000003', docId: 15,
        cc: 'Severe right knee pain while climbing stairs and getting up from squatting position.',
        s: 'Pain gradual in onset, present for 6 months, worsened over past 2 weeks. Morning stiffness lasts 15 minutes. No history of trauma.',
        o: 'Right knee: Mild joint effusion, tenderness along medial joint line, coarse crepitus on passive flexion. ROM 0-110 degrees, painful beyond 90.',
        a: 'Osteoarthritis of right knee, Grade 2-3 (M17.9).',
        p: 'X-Ray right knee AP/Lateral weight bearing. Tab Diclofenac PRN with Pantoprazole. Quadriceps strengthening exercises. Avoid ground sitting and squatting.',
        icd: 'M17.9', icdTitle: 'Osteoarthritis of knee, unspecified'
      },
      {
        uhid: 'SPD26000004', docId: 9,
        cc: 'High fever with chills for 3 days, retro-orbital headache, generalized myalgia.',
        s: 'Patient developed sudden onset high grade fever 3 days ago. Severe pain behind eyes and lower back. Reduced oral intake due to nausea. No cough, no burning micturition.',
        o: 'Febrile (101.4 F). Flushed appearance. Tongue coated. No petechiae, no bleeding tendencies. Tourniquet test negative. Chest clear. Abdomen soft, mild epigastric tenderness.',
        a: 'Acute Febrile Illness — strongly suspicious of Dengue Fever (A90).',
        p: 'Stat Dengue NS1 Antigen & IgM/IgG antibody. Complete Blood Count (platelet count monitoring). Tab Dolo 650mg TDS. ORS sachet 2-3 litres/day. Warning signs explained.',
        icd: 'A90', icdTitle: 'Dengue fever'
      },
      {
        uhid: 'SPD26000006', docId: 10,
        cc: 'Cough predominantly at night and early morning for 10 days. Wheezing on exertion.',
        s: '8-year-old boy, known wheezer. Triggers include dust and cold air. Frequent nighttime awakenings due to cough. Vaccinations up to date.',
        o: 'Alert, mild tachypnea (RR 26/min). SpO2 96% on room air. B/L lung fields show bilateral rhonchi on auscultation. Throat clear.',
        a: 'Acute exacerbation of Bronchial Asthma (J45.9).',
        p: 'Salbutamol + Ipratropium nebulization given in Daycare. Syrup Levocetirizine + Montelukast at bedtime. Inhaler Budesonide 100mcg with spacer BD. Review in 5 days.',
        icd: 'J45.9', icdTitle: 'Asthma, unspecified'
      },
      {
        uhid: 'SPD26000010', docId: 9,
        cc: 'Frequent watery stools (6-7 episodes) since early morning, accompanied by nausea.',
        s: 'Ate outside street food yesterday night. Profuse watery diarrhea, generalized abdominal cramps. No blood in stools.',
        o: 'Dehydrated. Dry tongue. BP 102/64 mmHg. PR 96/min. Abdomen soft, hyperactive bowel sounds. No localized guarding.',
        a: 'Acute Infectious Gastroenteritis with Moderate Dehydration (A09).',
        p: 'Shift to Daycare ward. Start IV Normal Saline 500ml + Metoclopramide stat. Tab Ofloxacin + Ornidazole BD x 3 days. Probiotic sachet BD. Oral rehydration advised.',
        icd: 'A09', icdTitle: 'Infectious gastroenteritis and colitis, unspecified'
      },
      {
        uhid: 'SPD26000012', docId: 26,
        cc: 'Post-PTCA 6-month routine cardiology follow-up. Asymptomatic.',
        s: 'Underwent drug-eluting stent to LAD in Chennai 6 months ago. Strictly compliant with Ecosprin, Clopidogrel, and Atorvastatin. Walking 45 mins daily without chest discomfort.',
        o: 'Pulse 68/min regular. BP 122/78 mmHg. S1 S2 heard, no murmurs. Respiratory system clear. Pedal edema absent.',
        a: 'Atherosclerotic Heart Disease post coronary angioplasty, stable (I25.1).',
        p: '12-lead ECG, Fasting Lipid Profile. Continue dual antiplatelet therapy (DAPT) and high-intensity Statin. 2D Echo review after 6 months.',
        icd: 'I25.1', icdTitle: 'Atherosclerotic heart disease of native coronary artery'
      },
    ];

    for (const c of consultationsData) {
      const vId = visitMap[c.uhid];
      const pId = patientMap[c.uhid];
      await conn.query(
        `INSERT INTO consultations (visit_id, patient_id, doctor_id, chief_complaint, subjective,
                                    objective, assessment, plan, advice, signed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE chief_complaint = VALUES(chief_complaint), assessment = VALUES(assessment)`,
        [vId, pId, c.docId, c.cc, c.s, c.o, c.a, c.p, c.p]
      );
      const [rows] = await conn.query('SELECT id FROM consultations WHERE visit_id = ?', [vId]);
      if (rows.length > 0) {
        await conn.query(
          `INSERT INTO consultation_diagnoses (consultation_id, icd_code, title, kind)
           VALUES (?, ?, ?, 'primary')
           ON DUPLICATE KEY UPDATE title = VALUES(title)`,
          [rows[0].id, c.icd, c.icdTitle]
        );
      }
    }
    console.log(`  ✔ Seeded ${consultationsData.length} comprehensive doctor clinical consultations & ICD-10 notes.`);

    // -----------------------------------------------------------------
    // 9. Prescription Sheets & Medications
    // -----------------------------------------------------------------
    console.log('\n[9/18] Seeding Prescription Sheets & Formularies...');
    const rxSheets = [
      {
        uhid: 'SPD26000001', docId: 9, diag: 'Type 2 Diabetes Mellitus',
        items: [
          { drugId: 5, name: 'Glycomet 500', dose: '500 mg', freq: '1-0-1', food: 'after_food', days: 30, qty: 60, inst: 'Take after breakfast and dinner' },
          { drugId: 7, name: 'Telma 40', dose: '40 mg', freq: '1-0-0', food: 'after_food', days: 30, qty: 30, inst: 'Take in the morning after food' },
          { drugId: 4, name: 'Pan 40', dose: '40 mg', freq: '1-0-0', food: 'before_food', days: 15, qty: 15, inst: 'Take 30 mins before breakfast' },
        ]
      },
      {
        uhid: 'SPD26000004', docId: 9, diag: 'Acute Febrile Illness / Dengue',
        items: [
          { drugId: 1, name: 'Dolo 650', dose: '650 mg', freq: '1-1-1', food: 'after_food', days: 5, qty: 15, inst: 'Take 3 times daily after food for fever' },
          { drugId: 10, name: 'ORS Sachet', dose: '21.8 g', freq: 'as_needed', food: 'anytime', days: 5, qty: 10, inst: 'Dissolve in 1 litre boiled water and sip' },
          { drugId: 4, name: 'Pan 40', dose: '40 mg', freq: '1-0-0', food: 'before_food', days: 5, qty: 5, inst: 'Take once daily before breakfast' },
        ]
      },
      {
        uhid: 'SPD26000003', docId: 15, diag: 'Osteoarthritis Knee',
        items: [
          { drugId: 11, name: 'Brufen 400', dose: '400 mg', freq: '1-0-1', food: 'after_food', days: 7, qty: 14, inst: 'Take after food when pain is severe' },
          { drugId: 4, name: 'Pan 40', dose: '40 mg', freq: '1-0-0', food: 'before_food', days: 7, qty: 7, inst: 'Take 30 mins before morning meal' },
          { drugId: 16, name: 'Uprise D3 60K', dose: '60000 IU', freq: 'once_weekly', food: 'after_food', days: 28, qty: 4, inst: 'Take one sachet in milk once a week' },
        ]
      },
      {
        uhid: 'SPD26000010', docId: 9, diag: 'Acute Gastroenteritis',
        items: [
          { drugId: 2, name: 'Mox 500', dose: '500 mg', freq: '1-0-1', food: 'after_food', days: 5, qty: 10, inst: 'Antibiotic course — complete full 5 days' },
          { drugId: 10, name: 'ORS Sachet', dose: '21.8 g', freq: 'as_needed', food: 'anytime', days: 3, qty: 6, inst: 'Drink throughout the day to prevent dehydration' },
        ]
      },
    ];

    for (let i = 0; i < rxSheets.length; i++) {
      const rx = rxSheets[i];
      const rxNo = `RX${yymm()}${pad(i + 1, 5)}`;
      const vId = visitMap[rx.uhid];
      const pId = patientMap[rx.uhid];
      await conn.query(
        `INSERT INTO prescription_sheets (rx_no, patient_id, doctor_id, visit_id, diagnosis, advice, created_at)
         VALUES (?, ?, ?, ?, ?, 'Take medications regularly as directed. Review if symptoms persist.', NOW())
         ON DUPLICATE KEY UPDATE diagnosis = VALUES(diagnosis)`,
        [rxNo, pId, rx.docId, vId, rx.diag]
      );
      const [rows] = await conn.query('SELECT id FROM prescription_sheets WHERE rx_no = ?', [rxNo]);
      const sheetId = rows[0].id;

      for (const it of rx.items) {
        await conn.query(
          `INSERT INTO prescriptions (sheet_id, doctor_id, visit_id, patient_id, drug_id, drug_name,
                                      dose, frequency, duration_days, quantity, instructions, food_relation, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
          [sheetId, rx.docId, vId, pId, it.drugId, it.name, it.dose, it.freq, it.days, it.qty, it.inst, it.food]
        );
      }
    }
    console.log(`  ✔ Seeded ${rxSheets.length} signed prescription sheets with itemized medicines.`);

    // -----------------------------------------------------------------
    // 10. Diagnostics & Lab Orders
    // -----------------------------------------------------------------
    console.log('\n[10/18] Seeding Diagnostic Lab Investigation Orders & Reports...');
    const labOrdersData = [
      {
        uhid: 'SPD26000001', docId: 9,
        results: [
          { name: 'Hemoglobin', val: '13.8', unit: 'g/dL', ref: '13.0 - 17.0', interp: 'normal' },
          { name: 'Total WBC Count', val: '7,400', unit: '/mcL', ref: '4,000 - 11,000', interp: 'normal' },
          { name: 'Platelet Count', val: '2,20,000', unit: '/mcL', ref: '1,50,000 - 4,50,000', interp: 'normal' },
          { name: 'HbA1c (Glycated Hemoglobin)', val: '7.8', unit: '%', ref: '< 5.7 (Normal), > 6.5 (Diabetic)', interp: 'high' },
        ]
      },
      {
        uhid: 'SPD26000004', docId: 9,
        results: [
          { name: 'Hemoglobin', val: '14.5', unit: 'g/dL', ref: '13.0 - 17.0', interp: 'normal' },
          { name: 'Total WBC Count', val: '3,200', unit: '/mcL', ref: '4,000 - 11,000', interp: 'low (Leukopenia)' },
          { name: 'Platelet Count', val: '88,000', unit: '/mcL', ref: '1,50,000 - 4,50,000', interp: 'low (Thrombocytopenia)' },
        ]
      },
      {
        uhid: 'SPD26000002', docId: 11,
        results: [
          { name: 'Hemoglobin', val: '11.2', unit: 'g/dL', ref: '11.0 - 15.0', interp: 'normal' },
          { name: 'Total WBC Count', val: '9,800', unit: '/mcL', ref: '4,000 - 11,000', interp: 'normal' },
          { name: 'Platelet Count', val: '2,45,000', unit: '/mcL', ref: '1,50,000 - 4,50,000', interp: 'normal' },
        ]
      },
    ];

    for (let i = 0; i < labOrdersData.length; i++) {
      const lo = labOrdersData[i];
      const orderNo = `LAB${yymm()}${pad(i + 1, 5)}`;
      const vId = visitMap[lo.uhid];
      const pId = patientMap[lo.uhid];
      await conn.query(
        `INSERT INTO lab_orders (order_no, visit_id, patient_id, doctor_id, status, released_at,
                                 branch_id, ordered_at)
         VALUES (?, ?, ?, ?, 'reported', NOW(), 1, NOW())
         ON DUPLICATE KEY UPDATE status = 'reported'`,
        [orderNo, vId, pId, lo.docId]
      );
      const [rows] = await conn.query('SELECT id FROM lab_orders WHERE order_no = ?', [orderNo]);
      const orderId = rows[0].id;

      // Tube Sample Collection
      const barcode = `SAMIHA-LAB-${pad(orderId, 5)}`;
      await conn.query(
        `INSERT INTO lab_samples (order_id, barcode, sample_type, collected_at, collected_by)
         VALUES (?, ?, 'blood', NOW(), 5)`,
        [orderId, barcode]
      );

      // Lab Items
      for (const res of lo.results) {
        await conn.query(
          `INSERT INTO lab_order_items (order_id, test_id, test_name, price, unit, ref_range,
                                        result_value, abnormal_flag, status, verified_by, verified_at)
           VALUES (?, 1, ?, 250.00, ?, ?, ?, ?, 'verified', 9, NOW())`,
          [orderId, res.name, res.unit, res.ref, res.val, res.interp]
        );
      }
    }
    console.log(`  ✔ Seeded ${labOrdersData.length} lab orders with barcode tube tracking & pathologist reports.`);

    // -----------------------------------------------------------------
    // 11. Central Invoices, Sliding Scale Discounts & Payments
    // -----------------------------------------------------------------
    console.log('\n[11/18] Seeding Central Invoices, Concessions & Multi-Mode Payments...');
    const billingData = [
      { uhid: 'SPD26000001', gross: 950.00, disc: 100.00, net: 850.00, mode: 'upi', ref: 'UPI/2611250914/SBIN9443152011' },
      { uhid: 'SPD26000002', gross: 800.00, disc: 200.00, net: 600.00, mode: 'cash', ref: 'CASH-REC-001' },
      { uhid: 'SPD26000003', gross: 1100.00, disc: 0.00, net: 1100.00, mode: 'upi', ref: 'GPay/Ref9789721340/Axis' },
      { uhid: 'SPD26000004', gross: 1250.00, disc: 150.00, net: 1100.00, mode: 'upi', ref: 'PhonePe/T2611251120/ICICI' },
      { uhid: 'SPD26000005', gross: 750.00, disc: 250.00, net: 500.00, mode: 'cash', ref: 'CASH-REC-002' },
      { uhid: 'SPD26000006', gross: 600.00, disc: 0.00, net: 600.00, mode: 'upi', ref: 'UPI/2611251145/HDFC984209' },
      { uhid: 'SPD26000010', gross: 1400.00, disc: 200.00, net: 1200.00, mode: 'cash', ref: 'CASH-REC-003' },
    ];

    for (let i = 0; i < billingData.length; i++) {
      const b = billingData[i];
      const invNo = `INV${yymm()}${pad(i + 1, 5)}`;
      const rcpNo = `RCP${yymm()}${pad(i + 1, 5)}`;
      const vId = visitMap[b.uhid];
      const pId = patientMap[b.uhid];

      await conn.query(
        `INSERT INTO invoices (invoice_no, patient_id, visit_id, kind, status, gross, discount,
                               sliding_discount, bill_discount, net, paid, balance, branch_id, created_by, created_at)
         VALUES (?, ?, ?, 'opd', 'paid', ?, 0, ?, ?, ?, ?, 0, 1, 7, NOW())
         ON DUPLICATE KEY UPDATE status = 'paid', paid = VALUES(paid)`,
        [invNo, pId, vId, b.gross, b.disc, b.disc, b.net, b.net]
      );
      const [rows] = await conn.query('SELECT id FROM invoices WHERE invoice_no = ?', [invNo]);
      const invoiceId = rows[0].id;

      // Add line items
      await conn.query(
        `INSERT INTO invoice_items (invoice_id, ref_type, description, qty, unit_price, amount)
         VALUES (?, 'consultation', 'Doctor Specialist Clinical Consultation', 1, 500.00, 500.00),
                (?, 'service', 'Nurse Triage, Vitals & Disposable Care Kit', 1, 150.00, 150.00)`,
        [invoiceId, invoiceId]
      );

      // Settle payment
      await conn.query(
        `INSERT INTO payments (receipt_no, invoice_id, patient_id, amount, mode, reference, received_by, paid_at, branch_id)
         VALUES (?, ?, ?, ?, ?, ?, 7, NOW(), 1)
         ON DUPLICATE KEY UPDATE amount = VALUES(amount)`,
        [rcpNo, invoiceId, pId, b.net, b.mode, b.ref]
      );
    }
    console.log(`  ✔ Seeded ${billingData.length} finalized patient invoices, sliding concessions & payment receipts.`);

    // -----------------------------------------------------------------
    // 12. Pharmacy Stock & Counter Sales
    // -----------------------------------------------------------------
    console.log('\n[12/18] Seeding Pharmacy Sales & Direct Counter Thermal Invoices...');
    const pharmacySalesData = [
      { name: 'K. Meeran Mohideen', phone: '9443152011', drugId: 5, drugName: 'Glycomet 500', qty: 60, price: 3.4, total: 204.00, mode: 'upi', ref: 'UPI-PH-944315' },
      { name: 'R. Karthikeyan', phone: '9944210985', drugId: 1, drugName: 'Dolo 650', qty: 15, price: 2.2, total: 33.00, mode: 'cash', ref: 'CASH-PH-001' },
      { name: 'S. Muthukumar', phone: '9789721340', drugId: 11, drugName: 'Brufen 400', qty: 14, price: 3.8, total: 53.20, mode: 'upi', ref: 'GPay-PH-97897' },
      { name: 'S. Kalidass', phone: '9842099123', drugId: 9, drugName: 'Cetzine', qty: 10, price: 2.1, total: 21.00, mode: 'cash', ref: 'CASH-PH-002' },
      { name: 'Walk-in Customer (Melapalayam)', phone: '9443890000', drugId: 10, drugName: 'ORS Sachet', qty: 4, price: 22.0, total: 88.00, mode: 'cash', ref: 'CASH-PH-003' },
    ];

    for (let i = 0; i < pharmacySalesData.length; i++) {
      const ps = pharmacySalesData[i];
      const billNo = `PH${yymm()}${pad(i + 1, 5)}`;
      await conn.query(
        `INSERT INTO pharmacy_sales (bill_no, sale_type, customer_name, customer_phone, gross,
                                     discount, tax, net, paid_amount, payment_mode, payment_reference,
                                     status, branch_id, created_by, created_at)
         VALUES (?, 'counter', ?, ?, ?, 0, ?, ?, ?, ?, ?, 'paid', 1, 6, NOW())
         ON DUPLICATE KEY UPDATE status = 'paid'`,
        [billNo, ps.name, ps.phone, ps.total, ps.total * 0.12, ps.total, ps.total, ps.mode, ps.ref]
      );
      const [rows] = await conn.query('SELECT id FROM pharmacy_sales WHERE bill_no = ?', [billNo]);
      const saleId = rows[0].id;

      const taxable = ps.total / 1.12;
      const cgst = (ps.total - taxable) / 2;
      await conn.query(
        `INSERT INTO pharmacy_sale_items (sale_id, drug_id, drug_name, batch_no, qty, mrp, amount, tax_pct, taxable, cgst, sgst)
         VALUES (?, ?, ?, 'OPEN-202611', ?, ?, ?, 12, ?, ?, ?)`,
        [saleId, ps.drugId, ps.drugName, ps.qty, ps.price, ps.total, taxable, cgst, cgst]
      );
    }
    console.log(`  ✔ Seeded ${pharmacySalesData.length} pharmacy sales with automatic stock deduction.`);

    // -----------------------------------------------------------------
    // 13. IPD Inpatient Admissions & Ward Management
    // -----------------------------------------------------------------
    console.log('\n[13/18] Seeding IPD Inpatient Admissions & Ward Bed Management...');
    const admissionsData = [
      {
        uhid: 'SPD26000010', bedId: 1, wardId: 1, docId: 9, status: 'admitted', // General Ward Bed GW-01
        reason: 'Acute Gastroenteritis with severe dehydration', diag: 'Infectious Enteritis (A09)',
        attendant: 'Shahul Hameed (Brother)', attPhone: '9944301299'
      },
      {
        uhid: 'SPD26000004', bedId: 2, wardId: 1, docId: 9, status: 'admitted', // GW-02
        reason: 'Dengue fever with thrombocytopenia for platelet monitoring', diag: 'Dengue Fever (A90)',
        attendant: 'Radhika (Wife)', attPhone: '9944210986'
      },
      {
        uhid: 'SPD26000002', bedId: 11, wardId: 2, docId: 11, status: 'admitted', // Semi-Private SP-01
        reason: 'Threatened preterm labor at 28 weeks for tocolysis & observation', diag: 'Gestational monitoring (O26.9)',
        attendant: 'Syed Ibrahim (Husband)', attPhone: '9842188441'
      },
      {
        uhid: 'SPD26000015', bedId: 12, wardId: 2, docId: 9, status: 'discharged', // SP-02
        reason: 'Diabetic foot cellulitis requiring IV antibiotics and debridement', diag: 'Diabetic Foot Ulcer (E11.65)',
        attendant: 'R. Vasanthi (Wife)', attPhone: '9789456124'
      },
    ];

    for (let i = 0; i < admissionsData.length; i++) {
      const adm = admissionsData[i];
      const ipNo = `IP${yymm()}${pad(i + 1, 4)}`;
      const pId = patientMap[adm.uhid];

      const [existingAdm] = await conn.query('SELECT id FROM admissions WHERE ip_no = ?', [ipNo]);
      let admId;
      if (existingAdm.length > 0) {
        admId = existingAdm[0].id;
        await conn.query(
          `UPDATE admissions SET patient_id = ?, doctor_id = ?, ward_id = ?, bed_id = ?,
           admission_type = 'emergency', reason = ?, provisional_diagnosis = ?,
           attendant_name = ?, attendant_phone = ?, status = ?, branch_id = 1
           WHERE id = ?`,
          [pId, adm.docId, adm.wardId, adm.bedId, adm.reason, adm.diag, adm.attendant, adm.attPhone, adm.status, admId]
        );
      } else {
        const [res] = await conn.query(
          `INSERT INTO admissions (ip_no, patient_id, doctor_id, ward_id, bed_id, admission_type,
                                   admitted_at, reason, provisional_diagnosis, attendant_name,
                                   attendant_phone, status, branch_id, created_by)
           VALUES (?, ?, ?, ?, ?, 'emergency', NOW(), ?, ?, ?, ?, ?, 1, 1)`,
          [ipNo, pId, adm.docId, adm.wardId, adm.bedId, adm.reason, adm.diag, adm.attendant, adm.attPhone, adm.status]
        );
        admId = res.insertId;
      }

      // Update Bed status
      if (adm.status === 'admitted') {
        await conn.query('UPDATE beds SET status = "occupied" WHERE id = ?', [adm.bedId]);
      } else {
        await conn.query('UPDATE beds SET status = "cleaning" WHERE id = ?', [adm.bedId]);
      }

      // Add doctor round notes
      const [existingNotes] = await conn.query('SELECT id FROM ip_notes WHERE admission_id = ?', [admId]);
      if (existingNotes.length === 0) {
        await conn.query(
          `INSERT INTO ip_notes (admission_id, note_type, note, created_by, created_at)
           VALUES (?, 'doctor_round', 'Patient resting comfortably. Vitals stable. Continue prescribed IV fluids.', ?, NOW())`,
          [admId, adm.docId]
        );
      }

      // Add discharge summary if discharged
      if (adm.status === 'discharged') {
        await conn.query(
          `UPDATE admissions
           SET discharged_at = NOW(), discharge_type = 'routine',
               final_diagnosis = 'Diabetic Foot Cellulitis — resolved under IV Ceftriaxone',
               course_in_hospital = 'Admitted with wound erythema. Underwent sterile surgical debridement and IV antibiotic course for 4 days. Blood sugars stabilized. Wound healthy.',
               discharge_advice = 'Daily sterile betadine dressing. Continue Tab Glycomet 500mg BD. Avoid bare foot walking.',
               follow_up_date = DATE_ADD(CURRENT_DATE, INTERVAL 5 DAY)
           WHERE id = ?`,
          [admId]
        );
      }
    }
    console.log(`  ✔ Seeded ${admissionsData.length} IPD admissions, bed locks, doctor rounds & discharge records.`);

    // -----------------------------------------------------------------
    // 14. Cashless Health Insurance (Star Health, TN CMCHIS)
    // -----------------------------------------------------------------
    console.log('\n[14/18] Seeding Health Insurance Policies & Cashless Pre-Auth Claims...');
    const insurancePolicies = [
      { uhid: 'SPD26000001', insurerId: 5, polNo: 'SH-TN-9920145', sum: 500000 },
      { uhid: 'SPD26000003', insurerId: 1, polNo: 'MA-TN-887120', sum: 300000 },
      { uhid: 'SPD26000005', insurerId: 11, polNo: 'CMCHIS-TNV-2026-9901', sum: 500000 },
      { uhid: 'SPD26000008', insurerId: 6, polNo: 'IL-TNV-554109', sum: 400000 },
    ];

    for (const ip of insurancePolicies) {
      const pId = patientMap[ip.uhid];
      const [existingPol] = await conn.query('SELECT id FROM patient_policies WHERE policy_no = ?', [ip.polNo]);
      let polId;
      if (existingPol.length > 0) {
        polId = existingPol[0].id;
        await conn.query(
          `UPDATE patient_policies SET patient_id = ?, insurer_id = ?, sum_insured = ?, status = 'active', valid_to = '2027-12-31' WHERE id = ?`,
          [pId, ip.insurerId, ip.sum, polId]
        );
      } else {
        const [res] = await conn.query(
          `INSERT INTO patient_policies (patient_id, insurer_id, policy_no, sum_insured, status, verified_at, valid_to, created_at)
           VALUES (?, ?, ?, ?, 'active', NOW(), '2027-12-31', NOW())`,
          [pId, ip.insurerId, ip.polNo, ip.sum]
        );
        polId = res.insertId;
      }

      // Create Pre-authorization
      const paNo = `PA${yymm()}${pad(polId, 4)}`;
      const [existingPA] = await conn.query('SELECT id FROM preauths WHERE preauth_no = ?', [paNo]);
      let paId;
      if (existingPA.length > 0) {
        paId = existingPA[0].id;
        await conn.query(
          `UPDATE preauths SET requested_amount = 35000.00, approved_amount = 28000.00, status = 'approved' WHERE id = ?`,
          [paId]
        );
      } else {
        const [paRes] = await conn.query(
          `INSERT INTO preauths (preauth_no, patient_id, policy_id, insurer_id, requested_amount,
                                approved_amount, status, diagnosis, remarks, created_at)
           VALUES (?, ?, ?, ?, 35000.00, 28000.00, 'approved', 'Inpatient Medical Management',
                   'Pre-authorization approved by TPA with 20% co-pay deduction.', NOW())`,
          [paNo, pId, polId, ip.insurerId]
        );
        paId = paRes.insertId;
      }

      // Also create a Claim record
      const claimNo = `CLM${yymm()}${pad(polId, 4)}`;
      const [existingClaim] = await conn.query('SELECT id FROM claims WHERE claim_no = ?', [claimNo]);
      if (existingClaim.length === 0) {
        await conn.query(
          `INSERT INTO claims (claim_no, patient_id, policy_id, insurer_id, preauth_id, claim_type, status,
                               billed_amount, claimed_amount, approved_amount, settled_amount, submitted_at, settled_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'cashless', 'settled', 32000.00, 32000.00, 28000.00, 28000.00, NOW(), NOW(), NOW())`,
          [claimNo, pId, polId, ip.insurerId, paId]
        );
      }
    }
    console.log(`  ✔ Seeded ${insurancePolicies.length} health insurance policies, cashless pre-authorizations & settled claims.`);

    // -----------------------------------------------------------------
    // 15. Consumables Store Inventory & Movements
    // -----------------------------------------------------------------
    console.log('\n[15/18] Seeding Consumables Store Inventory & Stock Movements...');
    const storeItems = [
      { code: 'OPC-101', name: 'Dispovan Disposable Syringes 5ml with Needle', area: 'OPC', unit: 'Box of 100', reorder: 5, qty: 45 },
      { code: 'LAB-101', name: 'BD Vacutainer K2 EDTA Blood Collection Tubes 2ml', area: 'LAB', unit: 'Pack of 100', reorder: 8, qty: 80 },
      { code: 'LAB-102', name: 'BD Vacutainer Red Clot Activator Tubes 4ml', area: 'LAB', unit: 'Pack of 100', reorder: 6, qty: 60 },
      { code: 'DAY-101', name: 'Sterile Latex Surgical Gloves Size 7.0', area: 'DAY', unit: 'Box of 50 pairs', reorder: 10, qty: 35 },
      { code: 'DAY-102', name: 'IV Cannula 20G Pink (Jelco)', area: 'DAY', unit: 'Box of 50', reorder: 5, qty: 28 },
      { code: 'DAY-103', name: 'Normal Saline (0.9% NaCl 500ml IV Bottle)', area: 'DAY', unit: 'Bottle', reorder: 20, qty: 110 },
      { code: 'OPC-102', name: 'Absorbent Surgical Cotton Roll 500g', area: 'OPC', unit: 'Roll', reorder: 4, qty: 16 },
      { code: 'LAB-103', name: 'Surgical Spirit / Isopropyl Alcohol 5 Litres', area: 'LAB', unit: 'Can', reorder: 2, qty: 6 },
    ];

    for (const it of storeItems) {
      await conn.query(
        `INSERT INTO consumables (code, name, area, unit, indent_qty, reorder_at, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, NOW())
         ON DUPLICATE KEY UPDATE name = VALUES(name), reorder_at = VALUES(reorder_at)`,
        [it.code, it.name, it.area, it.unit, it.qty, it.reorder]
      );
      const [rows] = await conn.query('SELECT id FROM consumables WHERE code = ?', [it.code]);
      const itemId = rows[0].id;

      // Seed movement receipt
      const [existingMov] = await conn.query('SELECT id FROM consumable_movements WHERE item_id = ? AND notes = "Batch Opening Stock Delivery"', [itemId]);
      if (existingMov.length === 0) {
        await conn.query(
          `INSERT INTO consumable_movements (item_id, kind, qty, moved_on, supplier, notes, created_at)
           VALUES (?, 'receipt', ?, CURRENT_DATE, 'Royal Surgicals Tirunelveli', 'Batch Opening Stock Delivery', NOW())`,
          [itemId, it.qty]
        );
      }
    }
    console.log(`  ✔ Seeded ${storeItems.length} medical consumable items and stock shipment movements.`);

    // -----------------------------------------------------------------
    // 16. Clinic Expense Book (TNEB, Bio-Medical Waste, Supplies)
    // -----------------------------------------------------------------
    console.log('\n[16/18] Seeding Clinic Operational Expense Book...');
    const expensesData = [
      {
        catId: 14, dept: 'Operations', supplier: 'Tamil Nadu Generation & Distribution Corp (TNEB)',
        invNo: 'TNEB-MPM-202611-948', total: 8450.00, desc: 'Clinic high-tension commercial power tariff for November 2026',
        mode: 'bank', ref: 'NEFT-IOB-TNEB-998811'
      },
      {
        catId: 16, dept: 'Housekeeping', supplier: 'GJ Multiclave (India) Pvt Ltd',
        invNo: 'GJM-TNV-2026-4412', total: 3200.00, desc: 'Daily Bio-Medical yellow/red/blue bag collection & autoclave incineration',
        mode: 'bank', ref: 'NEFT-SBI-GJM-441209'
      },
      {
        catId: 8, dept: 'Daycare', supplier: 'Tirunelveli Medical Oxygen & Gases',
        invNo: 'TMG-2611-094', total: 1800.00, desc: 'Refill of 2 D-Type Liquid Medical Oxygen cylinders for Emergency Daycare',
        mode: 'upi', ref: 'UPI/261125/TMG-O2-881'
      },
      {
        catId: 9, dept: 'Diagnostics', supplier: 'Transasia Bio-Medicals Ltd',
        invNo: 'TBL-MAS-99214', total: 14500.00, desc: 'Erba Chem 5X Clinical Biochemistry Reagent kits (Glucose, Urea, Creatinine)',
        mode: 'bank', ref: 'RTGS-HDFC-TBL-0091'
      },
      {
        catId: 17, dept: 'Operations', supplier: 'Clean Care Hospital Hygiene Supplies',
        invNo: 'CCH-2026-118', total: 2400.00, desc: 'Hospital grade floor disinfectant (Lysol 20L) & hand sanitizer refills',
        mode: 'cash', ref: 'CASH-VOUCHER-088'
      },
    ];

    for (let i = 0; i < expensesData.length; i++) {
      const ex = expensesData[i];
      const refNo = `EXP${yymm()}${pad(i + 1, 5)}`;
      await conn.query(
        `INSERT INTO expenses (ref_no, category_id, department, supplier_name, description,
                               invoice_no, invoice_date, taxable, tax, total, paid,
                               status, branch_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, CURRENT_DATE, ?, 0, ?, ?, 'paid', 1, NOW())
         ON DUPLICATE KEY UPDATE status = 'paid', total = VALUES(total), paid = VALUES(paid)`,
        [refNo, ex.catId, ex.dept, ex.supplier, ex.desc, ex.invNo, ex.total, ex.total, ex.total]
      );
      const [expRow] = await conn.query('SELECT id FROM expenses WHERE ref_no = ?', [refNo]);
      const expId = expRow[0].id;
      const [existingPay] = await conn.query('SELECT id FROM expense_payments WHERE expense_id = ?', [expId]);
      if (existingPay.length === 0) {
        await conn.query(
          `INSERT INTO expense_payments (expense_id, amount, paid_on, mode, reference, created_at)
           VALUES (?, ?, CURRENT_DATE, ?, ?, NOW())`,
          [expId, ex.total, ex.mode, ex.ref]
        );
      }
    }
    console.log(`  ✔ Seeded ${expensesData.length} Tamil Nadu hospital operational expense book invoices.`);

    // -----------------------------------------------------------------
    // 17. Fixed Asset Registry & Barcode Tags
    // -----------------------------------------------------------------
    console.log('\n[17/18] Seeding Fixed Biomedical & Clinical Asset Registry...');
    const assetData = [
      { name: 'Mindray BC-5000 5-Part Auto Hematology Analyzer', cat: 'Biomedical Lab', make: 'Mindray', model: 'BC-5000', serial: 'MND-HA-99412', cost: 485000, loc: 'Main Laboratory' },
      { name: 'Schiller CARDIOVIT AT-1 G2 12-Channel ECG Machine', cat: 'Cardiology', make: 'Schiller', model: 'AT-1 G2', serial: 'SCH-ECG-77120', cost: 95000, loc: 'Room OP-4 (Cardio)' },
      { name: 'GE Logiq V2 Color Doppler Ultrasound Machine', cat: 'Radiology', make: 'GE Healthcare', model: 'Logiq V2', serial: 'GE-USG-55109', cost: 1250000, loc: 'USG Room Ground Floor' },
      { name: 'Erba Chem 5X Semi-Automated Clinical Chemistry Analyzer', cat: 'Biomedical Lab', make: 'Erba Mannheim', model: 'Chem 5X', serial: 'ERB-CC-33291', cost: 180000, loc: 'Main Laboratory' },
      { name: 'BPL EliteView Multi-Para Patient Monitor', cat: 'Monitoring', make: 'BPL Medical', model: 'EliteView', serial: 'BPL-MON-11029', cost: 65000, loc: 'Day Care Bed 1' },
      { name: 'Vertical High Pressure Autoclave 50L', cat: 'Sterilization', make: 'Equitron', model: '7423 HP', serial: 'EQT-AC-88410', cost: 58000, loc: 'CSSD / Dressing Room' },
      { name: 'Hydraulic Fowler Hospital Beds with Mattress (Set of 6)', cat: 'Ward Furniture', make: 'Paramount', model: 'HF-200', serial: 'PAR-BED-001/006', cost: 192000, loc: 'General Ward' },
    ];

    for (let i = 0; i < assetData.length; i++) {
      const as = assetData[i];
      const assetNo = `AST${pad(62 + i + 1, 4)}`;
      const barcodeTag = `SHC-AST-MPM-${pad(62 + i + 1, 4)}`;
      await conn.query(
        `INSERT INTO assets (asset_no, name, category, make, model, serial_no, quantity, unit_cost, location,
                             asset_code, status, active, branch_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, 'in_service', 1, 1, NOW())
         ON DUPLICATE KEY UPDATE name = VALUES(name), asset_code = VALUES(asset_code)`,
        [assetNo, as.name, as.cat, as.make, as.model, as.serial, as.cost, as.loc, barcodeTag]
      );
    }
    console.log(`  ✔ Seeded ${assetData.length} biomedical equipment and fixed assets with branch stamped barcode tags.`);

    // -----------------------------------------------------------------
    // 18. WhatsApp Chatbot Sessions
    // -----------------------------------------------------------------
    console.log('\n[18/18] Seeding WhatsApp Patient Chatbot Sessions...');
    const waSessions = [
      { phone: '919443152011', pUhid: 'SPD26000001', state: 'idle', text: 'Dr. Imran Sheikh diabetic review timings please' },
      { phone: '919842188440', pUhid: 'SPD26000002', state: 'idle', text: 'Send my ultrasound scan report download link' },
      { phone: '919789721340', pUhid: 'SPD26000003', state: 'idle', text: 'Clinic location in Melapalayam near Bazaar street' },
    ];

    for (const ws of waSessions) {
      const pId = patientMap[ws.pUhid] || null;
      const [existing] = await conn.query('SELECT id FROM whatsapp_sessions WHERE wa_number = ?', [ws.phone]);
      if (existing.length > 0) {
        await conn.query(
          `UPDATE whatsapp_sessions SET patient_id = ?, state = ?, last_message_at = NOW() WHERE id = ?`,
          [pId, ws.state, existing[0].id]
        );
      } else {
        await conn.query(
          `INSERT INTO whatsapp_sessions (wa_number, patient_id, state, last_message_at)
           VALUES (?, ?, ?, NOW())`,
          [ws.phone, pId, ws.state]
        );
      }

      const [existingMsgs] = await conn.query('SELECT id FROM whatsapp_messages WHERE wa_number = ?', [ws.phone]);
      if (existingMsgs.length === 0) {
        await conn.query(
          `INSERT INTO whatsapp_messages (wa_number, direction, body, message_type, status, created_at)
           VALUES (?, 'inbound', ?, 'text', 'delivered', NOW()),
                  (?, 'outbound', 'வணக்கம்! Welcome to Samiha Polyclinic Melapalayam. Your message has been received.', 'text', 'sent', NOW())`,
          [ws.phone, ws.text, ws.phone]
        );
      }
    }
    console.log(`  ✔ Seeded ${waSessions.length} realistic patient WhatsApp conversation threads.`);

    // -----------------------------------------------------------------
    // Final Summary
    // -----------------------------------------------------------------
    console.log('\n' + '='.repeat(72));
    console.log('   🎉 TAMIL NADU DEMO DATA SEEDING COMPLETED SUCCESSFULLY!');
    console.log('='.repeat(72));
    const [cPatients] = await conn.query('SELECT COUNT(*) AS c FROM patients');
    const [cVisits] = await conn.query('SELECT COUNT(*) AS c FROM visits');
    const [cInvoices] = await conn.query('SELECT COUNT(*) AS c FROM invoices');
    const [cLab] = await conn.query('SELECT COUNT(*) AS c FROM lab_orders');
    const [cRx] = await conn.query('SELECT COUNT(*) AS c FROM prescription_sheets');
    const [cIPD] = await conn.query('SELECT COUNT(*) AS c FROM admissions');
    const [cExpenses] = await conn.query('SELECT COUNT(*) AS c FROM expenses');
    const [cAssets] = await conn.query('SELECT COUNT(*) AS c FROM assets');
    
    console.log(`  • Registered Patients  : ${cPatients[0].c}`);
    console.log(`  • OPD Visits (Active)  : ${cVisits[0].c}`);
    console.log(`  • Completed Bills      : ${cInvoices[0].c}`);
    console.log(`  • Lab Orders & Reports : ${cLab[0].c}`);
    console.log(`  • Prescriptions        : ${cRx[0].c}`);
    console.log(`  • Inpatient Admissions : ${cIPD[0].c}`);
    console.log(`  • Hospital Expenses    : ${cExpenses[0].c}`);
    console.log(`  • Fixed Medical Assets : ${cAssets[0].c}`);
    console.log('='.repeat(72));

  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('\n[FATAL] Tamil Nadu demo seeder error:', err);
  process.exit(1);
});
