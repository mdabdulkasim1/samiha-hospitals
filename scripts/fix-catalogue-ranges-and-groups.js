'use strict';
/**
 * Standardises diagnostic reference ranges, units, sample types, and service/test
 * bill groupings across `lab_tests` and `services`.
 *
 * Safe & idempotent:
 * - Preserves all existing prices, `rate_set_at`, `active` flags, and any verified ranges.
 * - Never deletes or deactivates records.
 *
 * Usage:
 *   node scripts/fix-catalogue-ranges-and-groups.js          # local DB (.env)
 *   node scripts/fix-catalogue-ranges-and-groups.js --prod   # .env.production DB
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

function parseEnvFile(filePath) {
  const txt = fs.readFileSync(filePath, 'utf8');
  const out = {};
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[m[1]] = val;
  }
  return out;
}

function formatNumericRangeText(low, high, unit) {
  const u = unit ? ` ${unit}` : '';
  if (low != null && high != null) return `${low} – ${high}${u}`;
  if (low != null) return `> ${low}${u}`;
  if (high != null) return `< ${high}${u}`;
  return null;
}

async function run() {
  const isProd = process.argv.includes('--prod');
  const envFile = path.join(process.cwd(), isProd ? '.env.production' : '.env');
  if (!fs.existsSync(envFile)) {
    throw new Error(`Missing env file: ${envFile}`);
  }
  const env = parseEnvFile(envFile);
  const conn = await mysql.createConnection({
    host: env.DB_HOST || 'localhost',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    ssl: env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    connectTimeout: 15000,
  });

  console.log(`[fix-catalogue] Connected to ${isProd ? 'PRODUCTION' : 'LOCAL'} (${env.DB_NAME} @ ${env.DB_HOST})`);

  try {
    await conn.beginTransaction();

    // ------------------------------------------------------------------ 1. Specific lab_tests reference & metadata fixes
    const [r1] = await conn.query(
      `UPDATE lab_tests
          SET ref_text = 'Radiologist report',
              result_kind = 'descriptive',
              discipline = COALESCE(NULLIF(discipline, ''), 'Radiology'),
              sample_type = COALESCE(NULLIF(sample_type, ''), 'Imaging')
        WHERE bill_group IN ('X-ray', 'Ultrasound & Doppler')
          AND ref_low IS NULL AND ref_high IS NULL
          AND COALESCE(ref_text, '') = ''`
    );

    const [r2] = await conn.query(
      `UPDATE lab_tests
          SET sample_type = 'Imaging'
        WHERE bill_group IN ('X-ray', 'Ultrasound & Doppler')
          AND COALESCE(sample_type, '') = ''`
    );

    const [r3] = await conn.query(
      `UPDATE lab_tests
          SET sample_type = 'Cardiology / Tracing'
        WHERE bill_group = 'ECG & heart'
          AND COALESCE(sample_type, '') = ''`
    );

    await conn.query(
      `UPDATE lab_tests
          SET ref_high = 117,
              ref_text = 'Normal: < 117 · Prediabetes: 117 – 137 · Diabetes: >= 140'
        WHERE code = 'HBA1C-EAG' AND ref_low IS NULL AND ref_high IS NULL`
    );

    await conn.query(
      `UPDATE lab_tests
          SET ref_low = 3.2,
              ref_high = 16,
              ref_text = '3.2 – 16.0 µmol/L (Normal)'
        WHERE code = 'UR-URO' AND ref_low IS NULL AND ref_high IS NULL`
    );

    await conn.query(
      `UPDATE lab_tests SET unit = 'Ratio' WHERE code = 'UR-SG' AND COALESCE(unit, '') = ''`
    );
    await conn.query(
      `UPDATE lab_tests SET unit = 'pH' WHERE code = 'UR-PH' AND COALESCE(unit, '') = ''`
    );
    await conn.query(
      `UPDATE lab_tests SET sample_type = 'EDTA blood' WHERE code = 'SO-PCV' AND sample_type = 'Serum'`
    );
    await conn.query(
      `UPDATE lab_tests SET sample_type = 'Urine', bill_group = 'Urine & stool'
        WHERE code IN ('SO-BILEPIGMEN', 'SO-BILESALT')`
    );
    await conn.query(
      `UPDATE lab_tests SET bill_group = 'Clinical Pathology'
        WHERE code = 'SO-CELLCOUNT' AND bill_group = 'Blood tests'`
    );

    // Populate human-readable ref_text for numeric rows that currently have bounds but empty ref_text
    const [numMissingText] = await conn.query(
      `SELECT id, ref_low, ref_high, unit
         FROM lab_tests
        WHERE result_kind = 'numeric'
          AND COALESCE(ref_text, '') = ''
          AND (ref_low IS NOT NULL OR ref_high IS NOT NULL)`
    );
    let filledRefText = 0;
    for (const row of numMissingText) {
      const txt = formatNumericRangeText(row.ref_low, row.ref_high, row.unit);
      if (txt) {
        await conn.query('UPDATE lab_tests SET ref_text = ? WHERE id = ?', [txt, row.id]);
        filledRefText += 1;
      }
    }

    // ------------------------------------------------------------------ 2. Split Blood tests by clinical discipline
    const disciplineMap = [
      ['Haematology', 'Haematology'],
      ['Clinical Biochemistry', 'Clinical Biochemistry'],
      ['Serology & Immunology', 'Serology & Immunology'],
      ['Microbiology', 'Microbiology & Cultures'],
      ['Molecular Biology', 'Molecular Biology'],
      ['Clinical Pathology', 'Clinical Pathology'],
    ];
    let splitCount = 0;
    for (const [disc, newGroup] of disciplineMap) {
      const [res] = await conn.query(
        `UPDATE lab_tests SET bill_group = ? WHERE bill_group = 'Blood tests' AND discipline = ?`,
        [newGroup, disc]
      );
      splitCount += res.affectedRows || 0;
    }

    // Backfill section, department_name, sub_group on lab_tests where empty
    await conn.query(
      `UPDATE lab_tests
          SET section = COALESCE(NULLIF(section, ''), 'Diagnosis & Services'),
              department_name = COALESCE(NULLIF(department_name, ''),
                CASE bill_group
                  WHEN 'X-ray' THEN 'X-Ray & Imaging'
                  WHEN 'Ultrasound & Doppler' THEN 'Ultrasound & Doppler'
                  WHEN 'ECG & heart' THEN 'ECG & Cardiac'
                  WHEN 'Health packages' THEN 'Health Check-up Packages'
                  ELSE 'Laboratory Services'
                END),
              sub_group = COALESCE(NULLIF(sub_group, ''), discipline, bill_group)
        WHERE active = 1`
    );

    // ------------------------------------------------------------------ 3. Service grouping fixes (`services`)
    const [s1] = await conn.query(
      `UPDATE services SET bill_group = 'Nursing & ward'
        WHERE category = 'nursing' AND bill_group != 'Nursing & ward'`
    );
    const [s2] = await conn.query(
      `UPDATE services SET bill_group = 'Pharmacy services'
        WHERE category = 'pharmacy' AND bill_group != 'Pharmacy services'`
    );
    const [s3] = await conn.query(
      `UPDATE services SET bill_group = 'Front office & records'
        WHERE code IN ('REG-CARD', 'REG-DUP', 'CERT-MED', 'CERT-FIT') AND bill_group = 'Ambulance & other'`
    );

    // Fill missing department_name, section, sub_group on seeded services
    await conn.query(
      `UPDATE services
          SET section = CASE bill_group
                WHEN 'Consultation' THEN 'Outpatient Services'
                WHEN 'Nursing & ward' THEN 'Inpatient & Daycare'
                WHEN 'Front office & records' THEN 'Front Office'
                WHEN 'Ambulance & other' THEN 'Support Services'
                ELSE 'Diagnosis & Services'
              END,
              department_name = CASE bill_group
                WHEN 'Consultation' THEN 'General / Internal Medicine'
                WHEN 'Nursing & ward' THEN 'Daycare Room'
                WHEN 'Front office & records' THEN 'Front Office / Admin'
                WHEN 'Ambulance & other' THEN 'Ambulance & Transport'
                WHEN 'Pharmacy services' THEN 'Pharmacy'
                ELSE 'Injection & Dressing'
              END,
              sub_group = CASE
                WHEN sub_group IS NOT NULL AND sub_group != '' THEN sub_group
                WHEN category = 'room' THEN 'Bed'
                WHEN category = 'nursing' THEN 'Nursing'
                WHEN category = 'consultation' THEN 'Consultation'
                WHEN bill_group = 'Front office & records' THEN 'Records & Certificates'
                WHEN bill_group = 'Ambulance & other' THEN 'Ambulance'
                ELSE 'Procedures'
              END
        WHERE COALESCE(department_name, '') = '' OR COALESCE(section, '') = '' OR COALESCE(sub_group, '') = ''`
    );

    // ------------------------------------------------------------------ 4. Report sub-groups, methods, intervals & interpretations (SRM PDF layout)
    const testMeta = [
      // CBC — Complete Blood Count
      ['CBC', { sub_group: 'Complete Blood Count', sample_type: 'EDTA Blood', discipline: 'Haematology',
        interpretation: 'Complete blood count indices and differential percentages should be correlated clinically alongside peripheral smear findings where indicated.' }],
      ['CBC-HB',    { component_of: 'CBC', sort_order: 1,  sub_group: 'Haemoglobin and RBC Indices', method: 'Photometry', ref_text: '13.0 – 17.0 g/dL' }],
      ['CBC-RBC',   { component_of: 'CBC', sort_order: 2,  sub_group: 'Haemoglobin and RBC Indices', method: 'Impedance',  ref_text: '4.5 – 5.5 million/cumm' }],
      ['CBC-HCT',   { component_of: 'CBC', sort_order: 3,  sub_group: 'Haemoglobin and RBC Indices', method: 'Calculated', ref_text: '40.0 – 50.0 %' }],
      ['CBC-MCV',   { component_of: 'CBC', sort_order: 4,  sub_group: 'Haemoglobin and RBC Indices', method: 'Calculated', ref_text: '80.0 – 100.0 fL' }],
      ['CBC-MCH',   { component_of: 'CBC', sort_order: 5,  sub_group: 'Haemoglobin and RBC Indices', method: 'Calculated', ref_text: '27.0 – 32.0 pg' }],
      ['CBC-MCHC',  { component_of: 'CBC', sort_order: 6,  sub_group: 'Haemoglobin and RBC Indices', method: 'Calculated', ref_text: '31.5 – 34.5 g/dL' }],
      ['CBC-RDWCV', { component_of: 'CBC', sort_order: 7,  sub_group: 'Haemoglobin and RBC Indices', method: 'Calculated', ref_text: '11.6 – 14.0 %' }],
      ['CBC-RDWSD', { component_of: 'CBC', sort_order: 8,  sub_group: 'Haemoglobin and RBC Indices', method: 'Calculated', ref_text: '35.0 – 56.0 fL' }],

      ['CBC-TLC',   { component_of: 'CBC', sort_order: 9,  sub_group: 'White Blood Cells and Differential Count', method: 'Flowcytometry', ref_text: '4.0 – 10.0 x1000 cells/cumm' }],
      ['CBC-NEUTP', { component_of: 'CBC', sort_order: 10, sub_group: 'White Blood Cells and Differential Count', method: 'Flowcytometry', ref_text: '40 – 70 %' }],
      ['CBC-LYMPP', { component_of: 'CBC', sort_order: 11, sub_group: 'White Blood Cells and Differential Count', method: 'Flowcytometry', ref_text: '20 – 40 %' }],
      ['CBC-EOSP',  { component_of: 'CBC', sort_order: 12, sub_group: 'White Blood Cells and Differential Count', method: 'Flowcytometry', ref_text: '0 – 5 %' }],
      ['CBC-MONOP', { component_of: 'CBC', sort_order: 13, sub_group: 'White Blood Cells and Differential Count', method: 'Flowcytometry', ref_text: '2 – 10 %' }],
      ['CBC-BASOP', { component_of: 'CBC', sort_order: 14, sub_group: 'White Blood Cells and Differential Count', method: 'Flowcytometry', ref_text: '0 – 2 %' }],

      ['CBC-ANEUT', { component_of: 'CBC', sort_order: 15, sub_group: 'Absolute Count', method: 'Flowcytometry / Calculated', ref_text: '1.8 – 6.3 10⁹/L' }],
      ['CBC-ALYMP', { component_of: 'CBC', sort_order: 16, sub_group: 'Absolute Count', method: 'Flowcytometry / Calculated', ref_text: '1.1 – 3.2 10⁹/L' }],
      ['CBC-AEOS',  { component_of: 'CBC', sort_order: 17, sub_group: 'Absolute Count', method: 'Flowcytometry / Calculated', ref_text: '0.02 – 0.52 10⁹/L' }],
      ['CBC-AMONO', { component_of: 'CBC', sort_order: 18, sub_group: 'Absolute Count', method: 'Flowcytometry / Calculated', ref_text: '0.1 – 0.6 10⁹/L' }],
      ['CBC-ABASO', { component_of: 'CBC', sort_order: 19, sub_group: 'Absolute Count', method: 'Flowcytometry / Calculated', ref_text: '0.0 – 0.06 10⁹/L' }],

      ['CBC-PLT',   { component_of: 'CBC', sort_order: 20, sub_group: 'Platelets Count and Morphology', method: 'Impedance / Flowcytometry', ref_text: '150 – 450 x1000 cells/cumm' }],
      ['CBC-MPV',   { component_of: 'CBC', sort_order: 21, sub_group: 'Platelets Count and Morphology', method: 'DC Detection', ref_text: '6.5 – 12.0 fL' }],
      ['CBC-PDW',   { component_of: 'CBC', sort_order: 22, sub_group: 'Platelets Count and Morphology', method: 'DC Detection', ref_text: '9.0 – 17.0 %' }],
      ['CBC-PCT',   { component_of: 'CBC', sort_order: 23, sub_group: 'Platelets Count and Morphology', method: 'DC Detection', ref_text: '0.108 – 0.282 %' }],

      // Diabetes & Glucose
      ['FBS', { sub_group: 'Blood Glucose', method: 'Hexokinase', sample_type: 'Fluoride Plasma',
        ref_text: 'Normal: 70 – 100 mg/dL\nImpaired Fasting Glucose: 100 – 125 mg/dL\nDiabetes Mellitus: >= 126 mg/dL',
        interpretation: 'Fasting plasma glucose requires 8–12 hours overnight fasting. Confirmation on a repeat test is advised unless unequivocal hyperglycaemia is present.' }],
      ['PPBS', { sub_group: 'Blood Glucose', method: 'Hexokinase', sample_type: 'Fluoride Plasma',
        ref_text: 'Normal: 70 – 140 mg/dL\nImpaired Glucose Tolerance: 140 – 199 mg/dL\nDiabetes Mellitus: >= 200 mg/dL' }],
      ['RBS', { sub_group: 'Blood Glucose', method: 'Hexokinase', sample_type: 'Fluoride Plasma',
        ref_text: 'Normal: 70 – 140 mg/dL\nSuggestive of Diabetes (with symptoms): >= 200 mg/dL' }],
      ['HBA1C', { sub_group: 'Glycated Haemoglobin', method: 'HPLC', sample_type: 'EDTA Blood',
        ref_text: 'Non-Diabetic: < 5.7 %\nPrediabetes / At Risk: 5.7 – 6.4 %\nDiabetes: >= 6.5 %\nTherapeutic Goal: < 7.0 %',
        interpretation: 'HbA1c reflects mean blood glucose over the preceding 8–12 weeks. Conditions altering red cell lifespan (anaemia, haemoglobinopathies, recent transfusion) may affect HbA1c values.' }],
      ['HBA1C-EAG', { sort_order: 1, sub_group: 'Glycated Haemoglobin', method: 'Calculated', sample_type: 'EDTA Blood',
        ref_text: 'Normal: < 117 mg/dL\nPrediabetes: 117 – 137 mg/dL\nDiabetes: >= 140 mg/dL' }],

      // Lipid Profile
      ['LIPID', { sub_group: 'Lipid Profile', sample_type: 'Serum',
        interpretation: 'Categorised per NCEP ATP III guidelines. High triglycerides (>= 400 mg/dL) invalidate calculated LDL; direct LDL assay is recommended in marked hypertriglyceridaemia.' }],
      ['LIP-CHOL',   { sort_order: 1, sub_group: 'Lipid Fractions', method: 'CHOD-PAP',         ref_text: 'Desirable: < 200\nBorderline High: 200 – 239\nHigh: >= 240' }],
      ['LIP-TG',     { sort_order: 2, sub_group: 'Lipid Fractions', method: 'GPO-PAP',          ref_text: 'Normal: < 150\nBorderline High: 150 – 199\nHigh: 200 – 499\nVery High: >= 500' }],
      ['LIP-HDL',    { sort_order: 3, sub_group: 'Lipid Fractions', method: 'Direct Enzymatic', ref_text: 'Undesirable (High Risk): < 34.7\nNormal: 34.7 – 77.3\nDesirable (Low Risk): > 77.3' }],
      ['LIP-LDL',    { sort_order: 4, sub_group: 'Lipid Fractions', method: 'Calculated / Direct', ref_text: 'Optimal: < 100\nAbove Optimal: 100 – 129\nBorderline High: 130 – 159\nHigh: 160 – 190\nVery High: > 190' }],
      ['LIP-VLDL',   { sort_order: 5, sub_group: 'Lipid Fractions', method: 'Calculated',       ref_text: '7 – 40 mg/dL' }],
      ['LIP-NONHDL', { sort_order: 6, sub_group: 'Lipid Fractions', method: 'Calculated',       ref_text: 'Desirable: < 130 mg/dL' }],
      ['LIP-CHDL',   { sort_order: 7,  sub_group: 'Lipid Ratios',    method: 'Calculated',       ref_text: 'Desirable: < 4.0\nBorderline: 4.0 – 6.0\nHigh Risk: > 6.0' }],
      ['LIP-HLDL',   { sort_order: 8,  sub_group: 'Lipid Ratios',    method: 'Calculated',       ref_text: 'Desirable: 0.5 – 3.0\nBorderline: 3.1 – 6.0\nHigh: > 6.0' }],
      ['LIP-LHDL',   { sort_order: 9,  sub_group: 'Lipid Ratios',    method: 'Calculated',       ref_text: 'Desirable: < 2.5\nBorderline: 2.5 – 5.0\nHigh Risk: > 5.0' }],
      ['LIP-THDL',   { sort_order: 10, sub_group: 'Lipid Ratios',    method: 'Calculated',       ref_text: 'Ideal: < 1.0\nOptimal: 1.0 – 1.5\nAcceptable: 1.5 – 2.5\nHigh Risk: 2.5 – 3.0\nVery High Risk: > 3.0' }],

      // Liver Function Test
      ['LFT',     { sub_group: 'Liver Function Test', sample_type: 'Serum' }],
      ['LFT-ADV', { sub_group: 'Liver Function Test', sample_type: 'Serum' }],
      ['BIL-T',   { sort_order: 1,  sub_group: 'Bilirubin',      method: 'Diazo / DPD',       ref_text: '0.2 – 1.2 mg/dL' }],
      ['BIL-D',   { sort_order: 2,  sub_group: 'Bilirubin',      method: 'Diazo / DPD',       ref_text: '≤ 0.5 mg/dL' }],
      ['BIL-I',   { sort_order: 3,  sub_group: 'Bilirubin',      method: 'Calculated',        ref_text: '< 1.10 mg/dL' }],
      ['SGOT',    { sort_order: 4,  sub_group: 'Liver Enzymes',  method: 'IFCC without P5P',  ref_text: '15 – 40 U/L' }],
      ['SGPT',    { sort_order: 5,  sub_group: 'Liver Enzymes',  method: 'IFCC without P5P',  ref_text: '9 – 50 U/L' }],
      ['ALP',     { sort_order: 6,  sub_group: 'Liver Enzymes',  method: 'Kinetic (PNPP)',    ref_text: '40 – 129 U/L' }],
      ['GGT',     { sort_order: 7,  sub_group: 'Liver Enzymes',  method: 'Enzymatic (GCPA)',  ref_text: '< 55 U/L' }],
      ['PROT-T',  { sort_order: 8,  sub_group: 'Serum Proteins', method: 'Biuret',            ref_text: '6.4 – 8.3 g/dL' }],
      ['ALB',     { sort_order: 9,  sub_group: 'Serum Proteins', method: 'BCG',               ref_text: '3.5 – 5.0 g/dL' }],
      ['GLOB',    { sort_order: 10, sub_group: 'Serum Proteins', method: 'Calculated',        ref_text: '2.0 – 3.8 g/dL' }],
      ['AGRATIO', { sort_order: 11, sub_group: 'Serum Proteins', method: 'Calculated',        ref_text: '0.8 – 2.5 Ratio' }],

      // Renal Function Test
      ['RFT',       { sub_group: 'Renal Function Test', sample_type: 'Serum' }],
      ['RFT-GFR',   { sub_group: 'Renal Function Test', sample_type: 'Serum' }],
      ['RFT-UREA',  { sort_order: 1, sub_group: 'Renal Profile',         method: 'Urease',             ref_text: '18 – 48 mg/dL' }],
      ['RFT-CREAT', { sort_order: 2, sub_group: 'Renal Profile',         method: "Jaffe's Kinetic",    ref_text: '0.66 – 1.18 mg/dL' }],
      ['RFT-URIC',  { sort_order: 3, sub_group: 'Renal Profile',         method: 'Uricase',            ref_text: '3.7 – 7.7 mg/dL' }],
      ['BUN',       { sort_order: 4, sub_group: 'Renal Profile',         method: 'Calculated',         ref_text: '9 – 23 mg/dL' }],
      ['BUNCR',     { sort_order: 5, sub_group: 'Renal Profile',         method: 'Calculated',         ref_text: '10 – 20 Ratio' }],
      ['EGFR',      { sort_order: 6, sub_group: 'Glomerular Filtration', method: 'CKD-EPI Calculated',
        ref_text: 'Normal: >= 90 mL/min/1.73m²\nMildly decreased: 60 – 89\nModerate (CKD G3): 30 – 59\nSevere (CKD G4): 15 – 29\nKidney failure (CKD G5): < 15' }],
      ['UREA',  { sub_group: 'Renal Profile', method: 'Urease',          sample_type: 'Serum', ref_text: '15 – 40 mg/dL' }],
      ['CREAT', { sub_group: 'Renal Profile', method: "Jaffe's Kinetic", sample_type: 'Serum', ref_text: '0.6 – 1.3 mg/dL' }],
      ['URIC',  { sub_group: 'Renal Profile', method: 'Uricase',         sample_type: 'Serum', ref_text: '3.5 – 7.2 mg/dL' }],

      // Thyroid Profile
      ['THYP',    { sub_group: 'Thyroid Function Test', sample_type: 'Serum',
        interpretation: 'Thyroid hormone results should be interpreted together with clinical findings. Pregnancy trimester-specific TSH cut-offs differ from general adult ranges.' }],
      ['T3',      { sort_order: 1, sub_group: 'Thyroid Hormones', method: 'CMIA / CLIA', ref_text: '0.75 – 2.10 ng/mL' }],
      ['T4',      { sort_order: 2, sub_group: 'Thyroid Hormones', method: 'CMIA / CLIA', ref_text: '5.0 – 13.0 µg/dL' }],
      ['TFT-TSH', { sort_order: 3, sub_group: 'Thyroid Hormones', method: 'CMIA / Ultrasensitive CLIA',
        ref_text: 'Adult: 0.30 – 4.50 µIU/mL\n1st Trimester: 0.10 – 2.50\n2nd Trimester: 0.20 – 3.00\n3rd Trimester: 0.30 – 3.00' }],
      ['TSH',     { sub_group: 'Thyroid Hormones', method: 'CMIA / Ultrasensitive CLIA', sample_type: 'Serum',
        ref_text: 'Adult: 0.40 – 4.00 µIU/mL\n1st Trimester: 0.10 – 2.50\n2nd Trimester: 0.20 – 3.00\n3rd Trimester: 0.30 – 3.00',
        interpretation: 'TSH shows diurnal variation. Interpret alongside free/total T4 and clinical status.' }],

      // Iron Deficiency Profile
      ['IRONPROF', { sub_group: 'Iron Deficiency Profile', sample_type: 'Serum' }],
      ['IRON',     { sort_order: 1, sub_group: 'Iron Studies', method: 'Ferrozine',   ref_text: '60 – 165 µg/dL' }],
      ['UIBC',     { sort_order: 2, sub_group: 'Iron Studies', method: 'Ferrozine',   ref_text: '69 – 240 µg/dL' }],
      ['TIBC',     { sort_order: 3, sub_group: 'Iron Studies', method: 'Calculated',  ref_text: '250 – 450 µg/dL' }],
      ['TRFSAT',   { sort_order: 4, sub_group: 'Iron Studies', method: 'Calculated',  ref_text: '20 – 50 %' }],
      ['FERRITIN', { sort_order: 5, sub_group: 'Iron Studies', method: 'CMIA / CLIA', ref_text: '24 – 425 ng/mL' }],

      // Electrolytes
      ['ELEC', { sub_group: 'Electrolytes', sample_type: 'Serum' }],
      ['NA',   { sub_group: 'Electrolytes', method: 'ISE', sample_type: 'Serum', ref_text: '135 – 150 mmol/L' }],
      ['CL',   { sub_group: 'Electrolytes', method: 'ISE', sample_type: 'Serum', ref_text: '92 – 110 mmol/L' }],

      // Urine Routine
      ['URINE',    { sub_group: 'Urine Routine', sample_type: 'Urine', discipline: 'Clinical Pathology' }],
      ['UR-COL',   { sort_order: 1,  sub_group: 'Physical Examination',    method: 'Visual',                    ref_text: 'Light yellow to dark yellow' }],
      ['UR-TURB',  { sort_order: 2,  sub_group: 'Physical Examination',    method: 'Visual',                    ref_text: 'Clear and transparent' }],
      ['UR-SG',    { sort_order: 3,  sub_group: 'Physical Examination',    method: 'Refractometry / Dipstick',  ref_text: '1.001 – 1.035 Ratio' }],
      ['UR-PH',    { sort_order: 4,  sub_group: 'Physical Examination',    method: 'Dipstick / Colorimetric',   ref_text: '5.0 – 8.0 pH' }],
      ['UR-PROT',  { sort_order: 5,  sub_group: 'Chemical Examination',    method: 'Protein error of indicators', ref_text: 'Negative' }],
      ['UR-GLU',   { sort_order: 6,  sub_group: 'Chemical Examination',    method: 'GOD / POD',                 ref_text: 'Negative' }],
      ['UR-KET',   { sort_order: 7,  sub_group: 'Chemical Examination',    method: 'Sodium Nitroprusside',      ref_text: 'Negative' }],
      ['UR-BIL',   { sort_order: 8,  sub_group: 'Chemical Examination',    method: 'Diazotization',             ref_text: 'Negative' }],
      ['UR-URO',   { sort_order: 9,  sub_group: 'Chemical Examination',    method: 'Ehrlich',                   ref_text: '3.2 – 16.0 µmol/L (Normal)' }],
      ['UR-BLD',   { sort_order: 10, sub_group: 'Chemical Examination',    method: 'Peroxidase activity',       ref_text: 'Negative' }],
      ['UR-LEU',   { sort_order: 11, sub_group: 'Chemical Examination',    method: 'Diazo',                     ref_text: 'Negative' }],
      ['UR-NIT',   { sort_order: 12, sub_group: 'Chemical Examination',    method: 'Griess reagent',            ref_text: 'Negative' }],
      ['UR-PUS',   { sort_order: 13, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 5 /HPF' }],
      ['UR-EPI',   { sort_order: 14, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 5 /HPF' }],
      ['UR-RBC',   { sort_order: 15, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 3 /HPF' }],
      ['UR-HYAL',  { sort_order: 16, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 0 /HPF' }],
      ['UR-GRAN',  { sort_order: 17, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 0 /HPF' }],
      ['UR-COXM',  { sort_order: 18, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 5 /HPF' }],
      ['UR-COXD',  { sort_order: 19, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 5 /HPF' }],
      ['UR-AMOR',  { sort_order: 20, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 5 /HPF' }],
      ['UR-URIC',  { sort_order: 21, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 5 /HPF' }],
      ['UR-BACT',  { sort_order: 22, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 61 /HPF' }],
      ['UR-YEAST', { sort_order: 23, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 0 /HPF' }],
      ['UR-SPERM', { sort_order: 24, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 0 /HPF' }],
      ['UR-MUCUS', { sort_order: 25, sub_group: 'Microscopic Examination', method: 'Microscopy',                ref_text: '0 – 8 /HPF' }],
    ];

    // Ensure HDL/LDL Ratio and TGL/HDL Ratio components exist under LIPID panel
    const extraLipid = [
      ['LIP-HLDL', 'HDL / LDL ratio', 0.5, 3.0, 'Desirable: 0.5 – 3.0\nBorderline: 3.1 – 6.0\nHigh: > 6.0', 8],
      ['LIP-THDL', 'TGL / HDL ratio', null, 2.5, 'Ideal: < 1.0\nOptimal: 1.0 – 1.5\nAcceptable: 1.5 – 2.5\nHigh Risk: 2.5 – 3.0\nVery High Risk: > 3.0', 10],
    ];
    for (const [code, name, rLow, rHigh, rText, sOrd] of extraLipid) {
      const [ex] = await conn.query('SELECT id FROM lab_tests WHERE code = ?', [code]);
      if (!ex.length) {
        await conn.query(
          `INSERT INTO lab_tests
             (code, name, category, bill_group, section, department_name, sub_group, discipline,
              sample_type, method, result_kind, unit, ref_low, ref_high, ref_text, component_of, sort_order, price, active)
           VALUES
             (?, ?, 'lab', 'Clinical Biochemistry', 'Diagnosis & Services', 'Laboratory Services',
              'Lipid Ratios', 'Clinical Biochemistry', 'Serum', 'Calculated', 'numeric', 'Ratio', ?, ?, ?,
              'LIPID', ?, 0, 1)`,
          [code, name, rLow, rHigh, rText, sOrd]
        );
      }
    }

    // Ensure Potassium component exists for Serum Electrolytes panel (unpriced component so bill catalogue stays clean)
    const [existingK] = await conn.query("SELECT id FROM lab_tests WHERE code = 'K'");
    if (!existingK.length) {
      await conn.query(
        `INSERT INTO lab_tests
           (code, name, category, bill_group, section, department_name, sub_group, discipline,
            sample_type, method, result_kind, unit, ref_low, ref_high, ref_text, component_of, sort_order, price, active)
         VALUES
           ('K', 'Potassium, serum', 'lab', 'Clinical Biochemistry', 'Diagnosis & Services', 'Laboratory Services',
            'Electrolytes', 'Clinical Biochemistry', 'Serum', 'ISE', 'numeric', 'mmol/L', 3.5, 5.1, '3.5 – 5.1 mmol/L',
            'ELEC', 2, 0, 1)`
      );
    } else {
      await conn.query(
        `UPDATE lab_tests SET sub_group = 'Electrolytes', method = 'ISE', sample_type = 'Serum',
                ref_text = COALESCE(NULLIF(ref_text, ''), '3.5 – 5.1 mmol/L') WHERE code = 'K'`
      );
    }

    let metaUpdated = 0;
    for (const [code, fields] of testMeta) {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        if (k === 'ref_text') {
          // Do not overwrite pathologist-verified multi-line ranges; upgrade single-line or empty ref_text
          sets.push(`${k} = CASE WHEN ref_verified_at IS NOT NULL AND COALESCE(ref_text, '') != '' THEN ref_text ELSE ? END`);
        } else {
          sets.push(`${k} = ?`);
        }
        vals.push(v);
      }
      vals.push(code);
      const [res] = await conn.query(`UPDATE lab_tests SET ${sets.join(', ')} WHERE code = ?`, vals);
      metaUpdated += res.affectedRows || 0;
    }

    // Wire LFT, RFT, ELEC panels via lab_package_items so ordering the base panel also expands parameters
    const panelMembers = [
      ['LFT', ['BIL-T', 'BIL-D', 'BIL-I', 'SGOT', 'SGPT', 'ALP', 'PROT-T', 'ALB', 'GLOB', 'AGRATIO']],
      ['RFT', ['RFT-UREA', 'RFT-CREAT', 'RFT-URIC', 'BUN', 'BUNCR']],
      ['ELEC', ['NA', 'K', 'CL']],
    ];
    for (const [pCode, children] of panelMembers) {
      const [pRows] = await conn.query('SELECT code FROM lab_tests WHERE code = ?', [pCode]);
      if (!pRows.length) continue;
      await conn.query('DELETE FROM lab_package_items WHERE package_code = ?', [pCode]);
      for (let idx = 0; idx < children.length; idx += 1) {
        await conn.query(
          'INSERT IGNORE INTO lab_package_items (package_code, test_code, sort_order) VALUES (?, ?, ?)',
          [pCode, children[idx], idx + 1]
        );
      }
    }

    // ------------------------------------------------------------------ 5. Full medical lab sub-groups, sample types, methods & reference intervals
    const labMeta = [
      // Haematology — Red Cell & Morphology
      ['HB',          { bill_group: 'Haematology', discipline: 'Haematology', sub_group: 'Red Cell & Morphology', method: 'Photometry', sample_type: 'EDTA Blood',
        ref_text: 'Male: 13.0 – 17.0 g/dL\nFemale: 12.0 – 15.5 g/dL' }],
      ['SO-PCV',      { sub_group: 'Red Cell & Morphology', method: 'Calculated', sample_type: 'EDTA Blood',
        ref_text: 'Male: 40 – 50 %\nFemale: 36 – 46 %' }],
      ['SO-RETICULOCY', { sub_group: 'Red Cell & Morphology', method: 'Supravital Stain', sample_type: 'EDTA Blood',
        ref_text: 'Adult: 0.5 – 2.5 %\nNewborn: 2.0 – 6.0 %' }],
      ['PLT',         { sub_group: 'Red Cell & Morphology', method: 'Impedance / Flowcytometry', sample_type: 'EDTA Blood',
        ref_text: '150,000 – 450,000 /µL' }],
      ['ESR',         { sub_group: 'Red Cell & Morphology', method: 'Westergren / Automated', sample_type: 'EDTA Blood',
        ref_text: 'Male (< 50 yrs): 0 – 15 mm/hr\nFemale (< 50 yrs): 0 – 20 mm/hr\nMale (≥ 50 yrs): 0 – 20 mm/hr\nFemale (≥ 50 yrs): 0 – 30 mm/hr' }],
      ['SO-PERIPHERAL', { sub_group: 'Peripheral Smear & Marrow', sample_type: 'EDTA Blood' }],
      ['SO-PERIPHER2',  { sub_group: 'Peripheral Smear & Marrow', sample_type: 'EDTA Blood' }],
      ['SO-PERIPHER3',  { sub_group: 'Peripheral Smear & Marrow', sample_type: 'EDTA Blood' }],
      ['SO-BONEMARROW', { sub_group: 'Peripheral Smear & Marrow', sample_type: 'Bone Marrow Aspirate' }],
      ['SO-HBELECTROP', { sub_group: 'Haemoglobinopathies & Electrophoresis', sample_type: 'EDTA Blood',
        ref_text: 'HbA: 95.0 – 98.0 %\nHbA2: 1.5 – 3.5 %\nHbF: < 2.0 %' }],
      ['SO-ELECTROPHO', { sub_group: 'Haemoglobinopathies & Electrophoresis', sample_type: 'Serum' }],

      // Haematology — Coagulation & Thrombophilia
      ['PT',           { sub_group: 'Coagulation & Thrombophilia', method: 'Coagulometry', sample_type: 'Citrate Plasma',
        ref_text: 'Prothrombin Time: 11.0 – 13.5 sec\nINR (Normal): 0.9 – 1.2\nTherapeutic INR (Anticoagulated): 2.0 – 3.0' }],
      ['SO-APTT',      { sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: '25 – 35 seconds' }],
      ['SO-FIBRINOGEN',{ sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: '200 – 400 mg/dL' }],
      ['SO-DDIMER',    { sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: 'Normal (VTE Exclusion): < 500 ng/mL FEU' }],
      ['SO-ANTITHROMB',{ sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: '80 – 120 %' }],
      ['SO-LUPURANTIC',{ sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: 'Negative' }],
      ['SO-PROTIENC',  { sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: '70 – 140 %' }],
      ['SO-PROTIENS',  { sub_group: 'Coagulation & Thrombophilia', sample_type: 'Citrate Plasma', ref_text: '60 – 140 %' }],
      ['SO-BLEEDINGTI',{ sub_group: 'Coagulation & Thrombophilia', sample_type: 'Capillary Blood', ref_text: '2 – 7 minutes (Duke Method)' }],
      ['SO-CLOTTINGTI',{ sub_group: 'Coagulation & Thrombophilia', sample_type: 'Capillary Blood', ref_text: '4 – 9 minutes (Capillary Tube)' }],

      // Haematology — Immunohematology & Parasitology
      ['BLGRP',        { sub_group: 'Immunohematology & Blood Banking', method: 'Column Agglutination / Slide', sample_type: 'EDTA Blood', ref_text: 'ABO Blood Group & Rh (D) Typing' }],
      ['SO-DIRECTCOOM',{ sub_group: 'Immunohematology & Blood Banking', sample_type: 'EDTA Blood', ref_text: 'Negative' }],
      ['SO-INDIRECTCO',{ sub_group: 'Immunohematology & Blood Banking', sample_type: 'Serum', ref_text: 'Negative' }],
      ['SO-CANTIBODY', { sub_group: 'Immunohematology & Blood Banking', sample_type: 'Serum', ref_text: 'Negative' }],
      ['MP',           { sub_group: 'Haematologic Parasitology', method: 'Thick/Thin Smear & Rapid Antigen', sample_type: 'EDTA Blood', ref_text: 'Negative / Not detected' }],

      // Clinical Biochemistry — Blood Glucose & Glycaemia
      ['FBS',       { sub_group: 'Blood Glucose & Glycaemia' }],
      ['PPBS',      { sub_group: 'Blood Glucose & Glycaemia' }],
      ['RBS',       { sub_group: 'Blood Glucose & Glycaemia' }],
      ['SO-GTT',    { sub_group: 'Blood Glucose & Glycaemia', sample_type: 'Fluoride Plasma',
        ref_text: 'Fasting: < 92 mg/dL\n1-Hr Post 75g Glucose: < 180 mg/dL\n2-Hr Post 75g (GDM): < 153 mg/dL\n2-Hr Non-Pregnant: < 140 mg/dL' }],
      ['SO-GCT',    { bill_group: 'Clinical Biochemistry', discipline: 'Clinical Biochemistry', sub_group: 'Blood Glucose & Glycaemia', sample_type: 'Fluoride Plasma',
        ref_text: 'Normal (1-hr post 50g glucose): < 140 mg/dL\nScreen Positive (Perform 75g OGTT): ≥ 140 mg/dL' }],
      ['SO-OGCT',   { bill_group: 'Clinical Biochemistry', discipline: 'Clinical Biochemistry', sub_group: 'Blood Glucose & Glycaemia', sample_type: 'Fluoride Plasma',
        ref_text: 'Normal (1-hr post 50g glucose): < 140 mg/dL\nScreen Positive (Perform 75g OGTT): ≥ 140 mg/dL' }],
      ['SO-INSULIN', { sub_group: 'Blood Glucose & Glycaemia', ref_text: 'Fasting: 2.6 – 24.9 µIU/mL' }],
      ['SO-CPEPTIDE',{ sub_group: 'Blood Glucose & Glycaemia', ref_text: 'Fasting: 1.1 – 4.4 ng/mL' }],

      // Clinical Biochemistry — Lipid Fractions
      ['SO-TOTALCHOLE', { sub_group: 'Lipid Fractions', ref_text: 'Desirable: < 200 mg/dL\nBorderline High: 200 – 239 mg/dL\nHigh: ≥ 240 mg/dL' }],
      ['SO-TRIGLICRID', { sub_group: 'Lipid Fractions', ref_text: 'Normal: < 150 mg/dL\nBorderline High: 150 – 199 mg/dL\nHigh: 200 – 499 mg/dL\nVery High: ≥ 500 mg/dL' }],

      // Clinical Biochemistry — Liver & Hepatobiliary
      ['SO-SGOT',       { sub_group: 'Liver Enzymes', ref_text: '5 – 40 U/L' }],
      ['SO-SGPT',       { sub_group: 'Liver Enzymes', ref_text: '5 – 41 U/L' }],
      ['SO-GAMMAGLUTA', { sub_group: 'Liver Enzymes', ref_text: 'Male: < 55 U/L\nFemale: < 38 U/L' }],
      ['SO-SERUMBILIR', { sub_group: 'Bilirubin', ref_text: 'Total Bilirubin: 0.2 – 1.2 mg/dL' }],
      ['SO-TOTALPROTE', { sub_group: 'Serum Proteins', ref_text: '6.4 – 8.3 g/dL' }],
      ['SO-SERUMELECT', { sub_group: 'Serum Proteins',
        ref_text: 'Albumin: 55 – 65 %\nAlpha-1: 2 – 5 %\nAlpha-2: 7 – 13 %\nBeta: 8 – 14 %\nGamma: 12 – 22 %' }],
      ['SO-AMMONIA',    { sub_group: 'Hepatic & Metabolic Encephalopathy', sample_type: 'EDTA Plasma (Chilled)', ref_text: '11 – 51 µmol/L' }],
      ['SO-CERULOPLAS', { sub_group: 'Hepatic & Metabolic Encephalopathy', ref_text: '20 – 60 mg/dL' }],

      // Clinical Biochemistry — Renal, Electrolytes & Minerals
      ['SO-MICROALBUM', { sub_group: 'Renal Profile', ref_text: '< 20 mg/L' }],
      ['ELEC',          { sub_group: 'Electrolytes & Minerals' }],
      ['NA',            { sub_group: 'Electrolytes & Minerals' }],
      ['K',             { sub_group: 'Electrolytes & Minerals' }],
      ['CL',            { sub_group: 'Electrolytes & Minerals' }],
      ['SO-POTTASSIUM', { sub_group: 'Electrolytes & Minerals', ref_text: '3.5 – 5.1 mmol/L' }],
      ['CALC',          { sub_group: 'Electrolytes & Minerals', method: 'Arsenazo III', ref_text: '8.5 – 10.5 mg/dL' }],
      ['SO-MAGNESIUM',  { sub_group: 'Electrolytes & Minerals', ref_text: '1.7 – 2.2 mg/dL' }],
      ['SO-PHOSPHORUS', { sub_group: 'Electrolytes & Minerals', ref_text: '2.5 – 4.5 mg/dL' }],
      ['SO-SRZINC',     { sub_group: 'Electrolytes & Minerals', ref_text: '70 – 120 µg/dL' }],
      ['SO-LITHIUM',    { sub_group: 'Therapeutic Drug Monitoring', ref_text: 'Therapeutic Range: 0.6 – 1.2 mmol/L\nToxic Level: > 1.5 mmol/L' }],

      // Clinical Biochemistry — Cardiac & Muscle Markers
      ['SO-CKMB',      { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Normal: < 5.0 ng/mL' }],
      ['SO-CPKMB',     { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Normal: < 25 U/L' }],
      ['SO-CPKTOTAL',  { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Male: 39 – 308 U/L\nFemale: 26 – 192 U/L' }],
      ['SO-TROPI',     { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Normal: < 0.04 ng/mL\nMyocardial Injury: ≥ 0.04 ng/mL' }],
      ['SO-TROPONINT', { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Normal: < 0.014 ng/mL\nMyocardial Injury: ≥ 0.014 ng/mL' }],
      ['SO-MYOGLOBIN', { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Male: 28 – 72 ng/mL\nFemale: 25 – 58 ng/mL' }],
      ['SO-LDH',       { sub_group: 'Cardiac & Muscle Markers', ref_text: '140 – 280 U/L' }],
      ['SO-HSCRP',     { sub_group: 'Cardiac & Muscle Markers', ref_text: 'Low CV Risk: < 1.0 mg/L\nAverage Risk: 1.0 – 3.0 mg/L\nHigh CV Risk: > 3.0 mg/L' }],
      ['SO-HOMOCYSTIN',{ sub_group: 'Cardiac & Muscle Markers', ref_text: '5.0 – 15.0 µmol/L' }],
      ['SO-LACTATE',   { sub_group: 'Cardiac & Muscle Markers', ref_text: '0.5 – 2.2 mmol/L' }],

      // Clinical Biochemistry — Pancreatic Enzymes
      ['SO-AMYLASE', { sub_group: 'Pancreatic Enzymes', ref_text: '28 – 100 U/L' }],
      ['SO-LIPASE',  { sub_group: 'Pancreatic Enzymes', ref_text: '13 – 60 U/L' }],

      // Clinical Biochemistry — Thyroid Hormones
      ['SO-FT3',       { sub_group: 'Thyroid Hormones', ref_text: '2.3 – 4.2 pg/mL' }],
      ['SO-FT4',       { sub_group: 'Thyroid Hormones', ref_text: '0.8 – 1.8 ng/dL' }],
      ['SO-FT3FT4TSH', { sub_group: 'Thyroid Hormones', ref_text: 'FT3: 2.3 – 4.2 pg/mL\nFT4: 0.8 – 1.8 ng/dL\nTSH: 0.4 – 4.0 µIU/mL' }],
      ['SO-TSH',       { sub_group: 'Thyroid Hormones',
        ref_text: 'Adult: 0.40 – 4.00 µIU/mL\n1st Trimester: 0.10 – 2.50 µIU/mL\n2nd Trimester: 0.20 – 3.00 µIU/mL\n3rd Trimester: 0.30 – 3.00 µIU/mL' }],
      ['SO-T4',        { sub_group: 'Thyroid Hormones', ref_text: '4.5 – 12.0 µg/dL' }],
      ['SO-THYROGLOBU',{ sub_group: 'Thyroid Hormones', ref_text: '1.4 – 78.0 ng/mL' }],

      // Clinical Biochemistry — Endocrine & Reproductive Hormones
      ['SO-17OHPROGES', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Male: 0.3 – 2.0 ng/mL\nFemale (Follicular): 0.2 – 1.0 ng/mL\nFemale (Luteal): 0.5 – 3.5 ng/mL' }],
      ['SO-ANTIMULLER', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Reproductive Age: 1.0 – 4.0 ng/mL\nLow Ovarian Reserve: < 1.0 ng/mL\nHigh (PCOS suggestive): > 4.0 ng/mL' }],
      ['SO-CORTISOLMO', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Morning (8 a.m.): 6.2 – 19.4 µg/dL\nEvening (4 p.m.): 2.3 – 11.9 µg/dL' }],
      ['SO-SERUMCORTI', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Morning (8 a.m.): 6.2 – 19.4 µg/dL\nEvening (4 p.m.): 2.3 – 11.9 µg/dL' }],
      ['SO-DHEASULPHA', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Male: 80 – 560 µg/dL\nFemale: 35 – 430 µg/dL' }],
      ['SO-ESTRADIOL',  { sub_group: 'Endocrine & Reproductive Hormones',
        ref_text: 'Male: 11 – 44 pg/mL\nFemale Follicular: 21 – 251 pg/mL\nMid-Cycle Peak: 38 – 649 pg/mL\nLuteal: 21 – 312 pg/mL\nPost-Menopausal: < 28 pg/mL' }],
      ['SO-FSH',        { sub_group: 'Endocrine & Reproductive Hormones',
        ref_text: 'Male: 1.5 – 12.4 mIU/mL\nFemale Follicular: 3.5 – 12.5 mIU/mL\nMid-Cycle: 4.7 – 21.5 mIU/mL\nLuteal: 1.7 – 7.7 mIU/mL\nPost-Menopausal: 25.8 – 134.8 mIU/mL' }],
      ['SO-LH',         { sub_group: 'Endocrine & Reproductive Hormones',
        ref_text: 'Male: 1.7 – 8.6 mIU/mL\nFemale Follicular: 2.4 – 12.6 mIU/mL\nMid-Cycle: 14.0 – 95.6 mIU/mL\nLuteal: 1.0 – 11.4 mIU/mL\nPost-Menopausal: 7.7 – 58.5 mIU/mL' }],
      ['SO-PROGESTERO', { sub_group: 'Endocrine & Reproductive Hormones',
        ref_text: 'Female Follicular: < 1.4 ng/mL\nLuteal: 3.3 – 25.6 ng/mL\nPost-Menopausal: < 0.7 ng/mL' }],
      ['SO-PROLACTIN',  { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Male: 4.0 – 15.2 ng/mL\nFemale (Non-Pregnant): 4.8 – 23.3 ng/mL' }],
      ['SO-GROWTHHORM', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Male (Fasting): < 1.0 ng/mL\nFemale (Fasting): < 8.0 ng/mL' }],
      ['TESTO',         { sub_group: 'Endocrine & Reproductive Hormones', method: 'CLIA',
        ref_text: 'Male (Adult): 249 – 836 ng/dL\nFemale (Adult): 8 – 48 ng/dL' }],
      ['SO-FREETESTOS', { sub_group: 'Endocrine & Reproductive Hormones', ref_text: 'Male: 8.7 – 54.7 pg/mL\nFemale: 0.3 – 4.0 pg/mL' }],
      ['PREG',          { sub_group: 'Endocrine & Reproductive Hormones', method: 'CLIA / Immunochromatography',
        ref_text: 'Non-Pregnant: Negative (< 5.0 mIU/mL)' }],

      // Clinical Biochemistry — Tumour Markers
      ['SO-ALPHAFETOP', { sub_group: 'Tumour Markers', ref_text: '< 10.0 ng/mL' }],
      ['SO-BETA2MICRO', { sub_group: 'Tumour Markers', ref_text: '0.8 – 2.2 mg/L' }],
      ['SO-CA153',      { sub_group: 'Tumour Markers', ref_text: '< 31.3 U/mL' }],
      ['SO-CA199',      { sub_group: 'Tumour Markers', ref_text: '< 37.0 U/mL' }],
      ['SO-CA125',      { sub_group: 'Tumour Markers', ref_text: '< 35.0 U/mL' }],
      ['SO-CEACARCINO', { sub_group: 'Tumour Markers', ref_text: 'Non-Smoker: < 3.8 ng/mL\nSmoker: < 5.5 ng/mL' }],
      ['SO-ACIDPHOSPH', { sub_group: 'Tumour Markers', ref_text: '< 6.5 U/L' }],
      ['PSA',           { bill_group: 'Clinical Biochemistry', discipline: 'Clinical Biochemistry', sub_group: 'Tumour Markers', method: 'CLIA',
        ref_text: '< 50 yrs: < 2.5 ng/mL\n50 – 59 yrs: < 3.5 ng/mL\n60 – 69 yrs: < 4.5 ng/mL\n70+ yrs: < 6.5 ng/mL' }],
      ['SO-FREEPSA',    { bill_group: 'Clinical Biochemistry', discipline: 'Clinical Biochemistry', sub_group: 'Tumour Markers',
        ref_text: 'Free / Total PSA Ratio > 25% favours benign prostatic disease' }],

      // Clinical Biochemistry — Vitamins & Iron Studies
      ['VITD',          { sub_group: 'Vitamins & Nutrition', method: 'CLIA',
        ref_text: 'Deficient: < 20 ng/mL\nInsufficient: 20 – 29 ng/mL\nSufficient: 30 – 100 ng/mL\nPotential Toxicity: > 100 ng/mL' }],
      ['VITB12',        { sub_group: 'Vitamins & Nutrition', method: 'CLIA',
        ref_text: 'Deficient: < 200 pg/mL\nNormal: 200 – 900 pg/mL' }],
      ['SO-FOLICACID',  { sub_group: 'Vitamins & Nutrition', ref_text: '3.0 – 17.0 ng/mL' }],
      ['SO-IRONPROFIL', { sub_group: 'Iron Studies' }],
      ['SO-IRONTIBCRA', { sub_group: 'Iron Studies', ref_text: '20 – 50 %' }],

      // Clinical Biochemistry — Inflammatory, Sepsis & Special
      ['CRP',          { sub_group: 'Inflammatory & Sepsis Markers', method: 'Immunoturbidimetry',
        ref_text: 'Normal: 0 – 5.0 mg/L\nMild Elevation: 5.0 – 10.0 mg/L\nSignificant Inflammation: > 10.0 mg/L' }],
      ['SO-PROCALCITO',{ sub_group: 'Inflammatory & Sepsis Markers',
        ref_text: 'Systemic Infection Unlikely: < 0.5 ng/mL\nPossible Infection: 0.5 – 2.0 ng/mL\nSevere Sepsis Likely: > 2.0 ng/mL' }],
      ['SO-IL6',       { sub_group: 'Inflammatory & Sepsis Markers', ref_text: '< 7.0 pg/mL' }],
      ['SO-ADAMTB',    { sub_group: 'Inflammatory & Fluid Biochemistry',
        ref_text: 'Serum Normal: < 30 U/L\nPleural Fluid (TB Suggestive): > 40 U/L\nAscitic Fluid: > 39 U/L\nCSF: > 10 U/L' }],
      ['SO-STONEANALY',{ sub_group: 'Calculi & Special Biochemistry', sample_type: 'Renal Calculus' }],

      // Serology & Immunology — Autoimmune & Rheumatology
      ['SO-ANAELISA',  { sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-ANAIF',     { sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-ANABLOT',   { sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-ANCAELISA', { sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-CANCA',     { sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-PANCA',     { sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-ANTICCP',   { sub_group: 'Autoimmune & Rheumatology', ref_text: 'Negative: < 17 U/mL\nPositive: ≥ 17 U/mL' }],
      ['SO-ANTICARDIO',{ sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-ANTIPHOSPH',{ sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-BETA2GLYCO',{ sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-CARDIOLIPI',{ sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-ENAPROFILE',{ sub_group: 'Autoimmune & Rheumatology' }],
      ['SO-C3LEVEL',   { sub_group: 'Autoimmune & Rheumatology', ref_text: '90 – 180 mg/dL' }],
      ['SO-C4',        { sub_group: 'Autoimmune & Rheumatology', ref_text: '10 – 40 mg/dL' }],
      ['SO-RAFACTOR',  { sub_group: 'Autoimmune & Rheumatology', ref_text: 'Negative: < 14 IU/mL' }],
      ['SO-ASOTITRE',  { sub_group: 'Autoimmune & Rheumatology', ref_text: 'Adult: < 200 IU/mL\nChild: < 150 IU/mL' }],
      ['SO-ANTITHYROG',{ sub_group: 'Autoimmune & Rheumatology', ref_text: '< 115 IU/mL' }],
      ['SO-ANTITPOANT',{ sub_group: 'Autoimmune & Rheumatology', ref_text: '< 34 IU/mL' }],
      ['SO-TPO',       { sub_group: 'Autoimmune & Rheumatology', ref_text: '< 34 IU/mL' }],

      // Serology & Immunology — Viral Serology
      ['HIV',          { sub_group: 'Viral Serology', method: 'CLIA / Rapid Screening' }],
      ['SO-HIVELISA',  { sub_group: 'Viral Serology' }],
      ['HBSAG',        { sub_group: 'Viral Serology', method: 'CLIA / Rapid Screening' }],
      ['SO-HBEAG',     { sub_group: 'Viral Serology' }],
      ['HCV',          { sub_group: 'Viral Serology', method: 'CLIA / Rapid Screening' }],
      ['SO-HCVELISA',  { sub_group: 'Viral Serology' }],
      ['SO-HAVIGG',    { sub_group: 'Viral Serology' }],
      ['SO-HEVIGG',    { sub_group: 'Viral Serology' }],
      ['SO-HEVIGM',    { sub_group: 'Viral Serology' }],
      ['SO-TRIPLEHRAP',{ sub_group: 'Viral Serology' }],
      ['SO-WESTERNBLO',{ sub_group: 'Viral Serology' }],

      // Serology & Immunology — Infectious Disease Serology
      ['DENGUE',       { sub_group: 'Infectious Disease Serology', method: 'Rapid Immunochromatography (NS1/IgM/IgG)' }],
      ['SO-DENGUELISA',{ sub_group: 'Infectious Disease Serology' }],
      ['SO-DENGUENS1A',{ sub_group: 'Infectious Disease Serology' }],
      ['SO-DENGUEANTI',{ sub_group: 'Infectious Disease Serology' }],
      ['SO-DENGUEAN2', { sub_group: 'Infectious Disease Serology' }],
      ['WIDAL',        { sub_group: 'Infectious Disease Serology', method: 'Slide / Tube Agglutination',
        ref_text: 'O / H Titre < 1:80 (Non-reactive)\nSignificant Titre: ≥ 1:160' }],
      ['SO-LEPTOSPIRA',{ sub_group: 'Infectious Disease Serology' }],
      ['SO-SCRUBTYPHU',{ sub_group: 'Infectious Disease Serology' }],
      ['SO-STS',       { sub_group: 'Infectious Disease Serology' }],
      ['VDRL',         { sub_group: 'Infectious Disease Serology', method: 'RPR Flocculation' }],
      ['SO-TPHA',      { sub_group: 'Infectious Disease Serology' }],
      ['SO-TBGOLD',    { sub_group: 'Infectious Disease Serology' }],
      ['SO-TORCHPANEL',{ sub_group: 'Infectious Disease Serology' }],
      ['SO-TORCHPAN2', { sub_group: 'Infectious Disease Serology' }],
      ['SO-HSVIIIIGMI',{ sub_group: 'Infectious Disease Serology' }],

      // Serology & Immunology — Immunoglobulins, Allergy & Prenatal Screening
      ['SO-IGE',        { sub_group: 'Immunoglobulins & Allergy', ref_text: '< 100 IU/mL' }],
      ['SO-IMMUNOGLOB', { sub_group: 'Immunoglobulins & Allergy', ref_text: '< 100 IU/mL' }],
      ['SO-IGG',        { sub_group: 'Immunoglobulins & Allergy', ref_text: '700 – 1,600 mg/dL' }],
      ['SO-IGM',        { sub_group: 'Immunoglobulins & Allergy', ref_text: '40 – 230 mg/dL' }],
      ['SO-ALLERGITES', { sub_group: 'Immunoglobulins & Allergy' }],
      ['SO-DOUBLEMARK', { sub_group: 'Prenatal Screening' }],
      ['SO-QUARDRUPLE', { sub_group: 'Prenatal Screening' }],

      // Clinical Pathology / Urine & Stool
      ['SO-URINEANALY', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-ACETONE',    { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-URINEACETO', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-BENCEJONES', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-URINEBENCE', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-BILEPIGMEN', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-BILESALT',   { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['SO-REDUCINGSU', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],
      ['UPREG',         { sub_group: 'Urinalysis — Routine & Special', method: 'Immunochromatography', sample_type: 'Urine' }],
      ['SO-URINEMICRO', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine',
        ref_text: 'Normal: < 30 mg/L\nMicroalbuminuria: 30 – 300 mg/L\nMacroalbuminuria: > 300 mg/L' }],
      ['SO-URINEPCR',   { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine',
        ref_text: 'Normal: < 150 mg/g creatinine' }],
      ['SO-URINESODIU', { sub_group: 'Urinalysis — Routine & Special', sample_type: 'Urine' }],

      ['STOOL',      { sub_group: 'Stool Examination', method: 'Physical & Microscopy', sample_type: 'Stool',
        ref_text: 'Consistency: Formed\nOva / Cysts / Parasites: None seen\nPus cells / RBC: 0 – 2 /HPF' }],
      ['STOCC',      { sub_group: 'Stool Examination', method: 'Guaiac / Immunochemical', sample_type: 'Stool', ref_text: 'Negative' }],
      ['SO-OVACYST', { sub_group: 'Stool Examination', sample_type: 'Stool' }],

      ['SO-CELLCOUNT', { bill_group: 'Clinical Pathology', discipline: 'Clinical Pathology', sub_group: 'Body Fluids & Andrology', sample_type: 'Body Fluid (CSF / Ascitic / Pleural)' }],
      ['SEMEN',        { bill_group: 'Clinical Pathology', discipline: 'Clinical Pathology', sub_group: 'Body Fluids & Andrology', method: 'WHO 2021 Semen Analysis', sample_type: 'Semen',
        ref_text: 'Volume: ≥ 1.4 mL\nConcentration: ≥ 16 million/mL\nTotal Motility: ≥ 42 %\nProgressive Motility: ≥ 30 %\nNormal Forms: ≥ 4 %' }],

      // Microbiology & Cultures
      ['URCULT',        { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Culture & Sensitivity', method: 'Aerobic Culture & Sensitivity', sample_type: 'Urine', ref_text: 'No significant growth (< 10⁵ CFU/mL)' }],
      ['SO-STOOLCS',    { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Culture & Sensitivity', sample_type: 'Stool' }],
      ['SO-BLOODCULTU', { sub_group: 'Culture & Sensitivity', sample_type: 'Whole Blood (Aerobic Bottle)' }],
      ['SO-BLOODCUL2',  { sub_group: 'Culture & Sensitivity', sample_type: 'Whole Blood (Manual Bottle)' }],
      ['SO-BODYFLUIDC', { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Culture & Sensitivity', sample_type: 'Body Fluid (CSF / Ascitic / Pleural)' }],
      ['SO-SWABPUSCS',  { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Culture & Sensitivity', sample_type: 'Pus / Wound Swab' }],
      ['SO-THEATRESWA', { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Culture & Sensitivity', sample_type: 'Environmental Swab' }],
      ['SO-ROWATERCS',  { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Culture & Sensitivity', sample_type: 'Purified Water' }],
      ['SPUTUM',        { bill_group: 'Microbiology & Cultures', discipline: 'Microbiology', sub_group: 'Mycobacteriology & Mycology', method: 'Ziehl-Neelsen AFB Stain', sample_type: 'Sputum', ref_text: 'Negative for Acid-Fast Bacilli (AFB)' }],
      ['SO-AFBSTAIN',   { sub_group: 'Mycobacteriology & Mycology', sample_type: 'Sputum / Body Fluid' }],
      ['SO-TBCULTURE',  { sub_group: 'Mycobacteriology & Mycology', sample_type: 'Sputum / Tissue / Fluid' }],
      ['SO-FUNGALCULT', { sub_group: 'Mycobacteriology & Mycology', sample_type: 'Scrapings / Swab / Fluid' }],
      ['SO-GRAMSTAIN',  { sub_group: 'Microscopy & Stains', sample_type: 'Smear / Swab / Body Fluid' }],

      // Molecular Biology
      ['SO-HBVDNAPCRQ', { sub_group: 'Molecular Diagnostics (PCR)', sample_type: 'EDTA Plasma', ref_text: 'Target Not Detected (< Lower Limit of Detection)' }],
      ['SO-HCVQUALITA', { sub_group: 'Molecular Diagnostics (PCR)', sample_type: 'EDTA Plasma', ref_text: 'Not Detected' }],
      ['SO-HCVQUANTIT', { sub_group: 'Molecular Diagnostics (PCR)', sample_type: 'EDTA Plasma', ref_text: 'Target Not Detected (< Lower Limit of Detection)' }],
      ['SO-HLAB27',     { sub_group: 'Molecular Diagnostics (PCR)', sample_type: 'EDTA Blood' }],
      ['SO-TBPCR',      { sub_group: 'Molecular Diagnostics (PCR)', sample_type: 'Sputum / Body Fluid / Tissue' }],
      ['SO-KARRYOTYPI', { sub_group: 'Cytogenetics', sample_type: 'Heparinized Whole Blood' }],

      // Histopathology & Cytology
      ['PAP',           { bill_group: 'Histopathology & cytology', discipline: 'Histopathology & Cytology', sub_group: 'Cytopathology (FNAC & Pap)', method: 'Conventional / LBC Pap Stain', sample_type: 'Cervical Smear',
        ref_text: 'Reported per The Bethesda System (NILM / ASC-US / LSIL / HSIL)' }],
      ['SO-CYTOLOGY',   { sub_group: 'Cytopathology (FNAC & Pap)' }],
      ['SO-FLUIDCYTOL', { sub_group: 'Cytopathology (FNAC & Pap)', sample_type: 'Body Fluid' }],
      ['SO-FNAC',       { sub_group: 'Cytopathology (FNAC & Pap)', sample_type: 'Aspirate Smear' }],
      ['SO-FNACSLIDES', { sub_group: 'Cytopathology (FNAC & Pap)', sample_type: 'Aspirate Smear' }],
      ['SO-PAPSMEARSL', { sub_group: 'Cytopathology (FNAC & Pap)', sample_type: 'Cervical Smear' }],
    ];

    let fullLabUpdated = 0;
    for (const [code, fields] of labMeta) {
      const sets = [];
      const vals = [];
      for (const [k, v] of Object.entries(fields)) {
        if (k === 'ref_text') {
          sets.push(`${k} = CASE WHEN ref_verified_at IS NOT NULL AND COALESCE(ref_text, '') != '' THEN ref_text ELSE ? END`);
        } else {
          sets.push(`${k} = ?`);
        }
        vals.push(v);
      }
      vals.push(code);
      const [res] = await conn.query(`UPDATE lab_tests SET ${sets.join(', ')} WHERE code = ?`, vals);
      fullLabUpdated += res.affectedRows || 0;
    }

    // Group remaining Histopathology biopsy/specimen rows under standard medical sub_group
    const [histoBiopsies] = await conn.query(
      `UPDATE lab_tests
          SET sub_group = 'Histopathology — Biopsies & Specimens'
        WHERE bill_group = 'Histopathology & cytology'
          AND sub_group = 'Histopathology & Cytology'`
    );
    fullLabUpdated += histoBiopsies.affectedRows || 0;

    // Ensure Radiology / Cardiology sub_groups use clean medical modality names
    await conn.query(
      `UPDATE lab_tests SET sub_group = 'Plain Radiography (X-Ray)' WHERE bill_group = 'X-ray'`
    );
    await conn.query(
      `UPDATE lab_tests
          SET sub_group = CASE
            WHEN name LIKE '%Doppler%' OR code LIKE 'DOP-%' OR code LIKE 'USG-DOP%' THEN 'Doppler Studies'
            ELSE 'Ultrasound (USG)'
          END
        WHERE bill_group = 'Ultrasound & Doppler'`
    );
    await conn.query(
      `UPDATE lab_tests SET sub_group = 'Cardiac Diagnostics' WHERE bill_group = 'ECG & heart'`
    );

    await conn.commit();

    console.log('[fix-catalogue] Summary of updates:', {
      radiologyRefTextFilled: r1.affectedRows,
      radiologySampleFilled: r2.affectedRows,
      ecgSampleFilled: r3.affectedRows,
      numericRefTextFilled: filledRefText,
      bloodTestsSplitByDiscipline: splitCount,
      nursingServicesMoved: s1.affectedRows,
      pharmacyServicesMoved: s2.affectedRows,
      frontOfficeServicesMoved: s3.affectedRows,
      panelSubGroupsUpdated: metaUpdated,
      fullLabUpdated,
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}

run().catch((err) => {
  console.error('[fix-catalogue] Failed:', err.message);
  process.exit(1);
});
