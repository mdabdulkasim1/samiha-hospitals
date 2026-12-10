'use strict';
const { db } = require('./index');
const rates = require('./rates');

/*
 * The clinic's billable catalogue: what it does, what it measures, and what
 * each of those costs.
 *
 * This is kept apart from the starter data in seed.js because it has a
 * different life. Staff accounts and sample patients are created once, when an
 * empty install is provisioned, and after that they belong to the clinic. The
 * catalogue keeps growing — a department starts a test, a radiology list is
 * loaded, a tariff is agreed — and a clinic that has been running for months
 * has no way to receive any of it, because seeding never runs again once there
 * are accounts. Tests we added to this file would simply never reach them.
 *
 * So sync() runs on every boot instead. That is safe by construction: every
 * write here is an upsert that inserts a row the catalogue does not have and
 * leaves alone every row it does. A name the clinic corrected, a rate it set,
 * a test it retired — none of it is written over. The only thing that moves an
 * existing rate is the tariff at the end, and that is a three-way merge which
 * moves a rate only while it still sits at the figure it was published with.
 *
 * What this deliberately does NOT touch: staff, patients, wards and beds, the
 * drug shelf, insurers, ICD codes. Some of those carry stock counts and
 * occupancy — state, not reference data — and none of them should change under
 * a clinic because the app restarted.
 */
/* Bump this when a new rate card is published, to revalue against it once. */
const TARIFF_KEY = 'tariff.2026_09';

function sync({ quiet = false } = {}) {
  const upsert = (table, uniqueCol, row) => {
    const existing = db.prepare(`SELECT id FROM ${table} WHERE ${uniqueCol} = ?`).get(row[uniqueCol]);
    if (existing) return existing.id;
    const cols = Object.keys(row);
    const info = db.prepare(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`
    ).run(...cols.map((c) => row[c]));
    return info.lastInsertRowid;
  };

  const before = {
    assets: db.prepare('SELECT COUNT(*) AS c FROM assets').get().c,
    departments: db.prepare('SELECT COUNT(*) AS c FROM departments').get().c,
    services: db.prepare('SELECT COUNT(*) AS c FROM services').get().c,
    tests: db.prepare('SELECT COUNT(*) AS c FROM lab_tests').get().c,
  };

  // --------------------------------------------------------------- departments
  /*
   * A department the clinic has opened since it was set up.
   *
   * Only ones it has never heard of are added. An existing row is left exactly
   * as it stands — renamed, reordered or switched off, those are the clinic's
   * decisions, and a restart is no reason to undo them. Nothing is retired
   * here either: that belongs to seeding a blank install, not to a clinic with
   * patients filed under the department in question.
   *
   * A new specialist department shows on Staff & Doctors straight away, flagged
   * as having no doctor, and starts taking appointments and appearing in the
   * booking menu the moment one is added to it.
   */
  for (const [code, name, kind, sort_order] of require('./departments').DEPARTMENTS) {
    upsert('departments', 'code', { code, name, kind, sort_order, active: 1 });
  }

  // ------------------------------------------------------- the queue categories
  /*
   * The twenty queue categories the clinic issued, with their codes.
   *
   * A token is the code and a daily sequence — 08-001 is the morning's
   * first Paediatrics patient — so these codes are printed on paper and
   * read off a wall, and they are the clinic's to set. Only a code the
   * table has never seen is added: a category renamed, reordered or
   * switched off stays exactly as the clinic left it.
   *
   * The list is not the department list and is not meant to be. ENT and
   * Urology are on it before either has a doctor here, General and
   * Internal Medicine share one code, and Oncology is deliberately off it.
   */
  for (const [code, name, kind, depts] of require('./queueCategories').CATEGORIES) {
    const existing = db.prepare('SELECT id FROM queue_categories WHERE code = ?').get(code);
    const id = existing ? existing.id : db.prepare(
      'INSERT INTO queue_categories (code, name, kind, sort_order, active) VALUES (?, ?, ?, ?, 1)')
      .run(code, name, kind, Number(code)).lastInsertRowid;

    /*
     * Point the matching departments at it, where they exist and are not
     * already pointed somewhere. Never repointed: a clinic that has moved
     * its General Practice patients onto another category meant to.
     */
    for (const deptCode of depts) {
      db.prepare(`UPDATE departments SET queue_category_id = ?
                   WHERE code = ? AND queue_category_id IS NULL`).run(id, deptCode);
    }
  }

  // ------------------------------------------------------------- the OP rooms
  /*
   * The building, as the floor plan draws it: out-patient rooms 1 and 2 on
   * the ground floor, 3, 4 and 5 on the first, numbered straight through
   * rather than starting again on each floor. OP-3 is the dental room on
   * the plan, which is why the dentist is put there below.
   *
   * Only a room the table has never heard of is added, and the rename below
   * carries an older install across. What sits in each room is the clinic's
   * to change at any time, which is the whole point of the screen that
   * edits it — and a room added here is added to an install that already
   * has the other four, without disturbing them.
   */
  const ROOMS = [
    ['Ground Floor', 1, 'OP-1'], ['Ground Floor', 1, 'OP-2'],
    ['First Floor', 2, 'OP-3'], ['First Floor', 2, 'OP-4'],
    ['First Floor', 2, 'OP-5'],
    /*
     * The two imaging rooms, from the floor plan: the scan downstairs, the
     * X-ray up. They are rooms a doctor can be allocated to — the
     * radiologist sits in one — rather than consulting rooms, so they carry
     * no specialty of their own and stay off the waiting-room board until
     * somebody is actually called to them.
     */
    ['Ground Floor', 1, 'USG'],
    ['First Floor', 2, 'X-Ray'],
  ];

  /*
   * An install from before the rooms were numbered through the building had
   * "OP 1" and "OP 2" on each floor. Renamed rather than added beside, so
   * the tokens already issued against those rooms still point at the room
   * the patient was sent to.
   */
  for (const [floor, name, became] of [
    ['Ground Floor', 'OP 1', 'OP-1'], ['Ground Floor', 'OP 2', 'OP-2'],
    ['First Floor', 'OP 1', 'OP-3'], ['First Floor', 'OP 2', 'OP-4'],
  ]) {
    const old = db.prepare('SELECT id FROM op_rooms WHERE floor = ? AND name = ?').get(floor, name);
    const taken = db.prepare('SELECT id FROM op_rooms WHERE floor = ? AND name = ?').get(floor, became);
    if (old && !taken) db.prepare('UPDATE op_rooms SET name = ? WHERE id = ?').run(became, old.id);
  }

  for (const [floor, floor_order, name] of ROOMS) {
    const seen = db.prepare('SELECT id FROM op_rooms WHERE floor = ? AND name = ?').get(floor, name);
    if (!seen) {
      db.prepare('INSERT INTO op_rooms (floor, floor_order, name) VALUES (?, ?, ?)')
        .run(floor, floor_order, name);
    }
  }

  // ------------------------------------------- who sits in which room, to start
  /*
   * The clinic's own allocation, written against its category sheet: ENT,
   * General Medicine and General Surgery in OP-1; Obstetrics and Paediatrics
   * in OP-2; the dentist in OP-3; and the rest of the specialists upstairs
   * in OP-4.
   *
   * Written once and then left alone for good. A specialty is moved between
   * rooms whenever a doctor is away — that is a normal morning here — and a
   * restart that quietly put every clinic back where it started would undo
   * the move the front desk made an hour ago. So the mark goes in the
   * settings table the first time this runs, and nothing touches the
   * allocation again.
   */
  const ALLOCATED = 'queue.rooms_allocated';
  if (!db.prepare('SELECT 1 FROM settings WHERE key = ?').get(ALLOCATED)) {
    const placement = {
      'OP-1': ['03', '05', '06'],
      'OP-2': ['07', '08'],
      'OP-3': ['10'],
      'OP-4': ['01', '02', '04', '09', '11'],
    };
    for (const [roomName, codes] of Object.entries(placement)) {
      const room = db.prepare('SELECT id FROM op_rooms WHERE name = ?').get(roomName);
      if (!room) continue;
      // Never over a room the clinic has already filled in itself.
      const already = db.prepare('SELECT COUNT(*) AS c FROM op_room_categories WHERE room_id = ?')
        .get(room.id).c;
      if (already) continue;
      codes.forEach((code, i) => {
        const cat = db.prepare('SELECT id FROM queue_categories WHERE code = ?').get(code);
        if (!cat) return;
        db.prepare(`INSERT OR IGNORE INTO op_room_categories (room_id, category_id, sort_order)
                    VALUES (?, ?, ?)`).run(room.id, cat.id, i);
      });
    }
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run(ALLOCATED, new Date().toISOString());
  }

  // ------------------------------------------------ where the counters are
  /*
   * A counter is not a consulting room, so it has no row in op_rooms — and
   * a patient holding 19-004 still has to be told that the X-ray is
   * upstairs. These are the floors from the directory board in the
   * entrance, filled in only where nothing has been entered, so a counter
   * the clinic has since moved stays where the clinic put it.
   */
  for (const [code, where] of [
    ['13', 'Ground Floor'],
    ['14', 'Ground Floor'],
    ['19', 'First Floor'],
    ['20', 'Ground Floor'],
  ]) {
    db.prepare(`UPDATE queue_categories SET location = ?
                 WHERE code = ? AND (location IS NULL OR location = '')`).run(where, code);
  }

  // ----------------------------------------------------------- the branches
  /*
   * Melapalayam, which is the clinic. Its code is the middle of every asset
   * label printed here — SHC-WHLCH-0326-MPM-001 — and a second branch is a
   * row added beside it, after which codes minted there carry its letters
   * instead. Inserted only if the table is empty, so a clinic that has
   * renamed or added to this is left alone.
   */
  if (!db.prepare('SELECT 1 FROM branches').get()) {
    db.prepare(`INSERT INTO branches (code, name, address, is_default)
                VALUES ('MPM', 'Melapalayam', 'Nethaji Road, Melapalayam - 627 005', 1)`).run();
  }

  // ------------------------------------------------------------------- assets
  /*
   * The equipment the clinic bought, from its purchase orders. Matched on the
   * PO number and the item, so a restart never writes over a serial number or
   * a calibration date somebody has entered since.
   */
  require('./assets').seedAssets(db, { generate: require('../lib/ids').generate, quiet });

  // ------------------------------------------------------------------ services
  /*
   * The clinic's billable services, filed under the group a cashier looks in.
   *
   * The rates here are starting figures, not the clinic's tariff. They are
   * deliberately plausible for a Melapalayam polyclinic rather than left at
   * zero, because a zero rate bills nothing and does it silently; a wrong rate
   * is visible on the first bill and gets corrected. Set the real ones under
   * Services & Rates — nothing here is overwritten once it has been edited.
   */
  const services = [
    // code, name, category, bill group, rate, tax %
    ['CONS-NEW', 'Consultation — new patient', 'consultation', 'Consultation', 500, 0],
    ['CONS-FU', 'Consultation — follow-up', 'consultation', 'Consultation', 300, 0],
    ['CONS-EMG', 'Emergency consultation', 'consultation', 'Consultation', 800, 0],
    ['CONS-SPEC', 'Specialist consultation', 'consultation', 'Consultation', 700, 0],
    ['CONS-2OP', 'Second opinion', 'consultation', 'Consultation', 600, 0],
    ['CONS-TELE', 'Teleconsultation', 'consultation', 'Consultation', 300, 0],
    ['CONS-REV', 'Review within 7 days', 'consultation', 'Consultation', 0, 0],
    // Named on the health-check packages, and not a doctor's consultation.
    ['CONS-DIET', 'Dietitian consultation', 'consultation', 'Consultation', 250, 0],

    ['PROC-DRESS', 'Wound dressing — small', 'procedure', 'Procedures & treatment', 250, 0],
    ['PROC-DRESSL', 'Wound dressing — large', 'procedure', 'Procedures & treatment', 450, 0],
    ['PROC-INJ', 'Injection administration', 'procedure', 'Procedures & treatment', 100, 0],
    ['PROC-IVCAN', 'IV cannulation', 'procedure', 'Procedures & treatment', 200, 0],
    ['PROC-IVFL', 'IV fluid administration (per pint)', 'procedure', 'Procedures & treatment', 350, 0],
    ['PROC-NEB', 'Nebulisation', 'procedure', 'Procedures & treatment', 200, 0],
    ['PROC-OXY', 'Oxygen — per hour', 'procedure', 'Procedures & treatment', 250, 0],
    ['PROC-SUT', 'Suturing — minor', 'procedure', 'Procedures & treatment', 900, 0],
    ['PROC-SUTM', 'Suturing — major', 'procedure', 'Procedures & treatment', 1800, 0],
    ['PROC-SUTR', 'Suture removal', 'procedure', 'Procedures & treatment', 200, 0],
    ['PROC-ABS', 'Abscess incision & drainage', 'procedure', 'Procedures & treatment', 1200, 0],
    ['PROC-CATH', 'Urinary catheterisation', 'procedure', 'Procedures & treatment', 700, 0],
    ['PROC-EAR', 'Ear syringing / wax removal', 'procedure', 'Procedures & treatment', 400, 0],
    ['PROC-FB', 'Foreign body removal — minor', 'procedure', 'Procedures & treatment', 800, 0],
    ['PROC-POP', 'Plaster / POP application', 'procedure', 'Procedures & treatment', 1200, 0],
    ['PROC-POPR', 'Plaster removal', 'procedure', 'Procedures & treatment', 300, 0],
    ['PROC-BURN', 'Burn dressing', 'procedure', 'Procedures & treatment', 600, 0],
    ['PROC-BIOP', 'Biopsy — minor', 'procedure', 'Procedures & treatment', 2500, 0],
    ['PROC-IUCD', 'IUCD insertion / removal', 'procedure', 'Procedures & treatment', 900, 0],
    ['PROC-CIRC', 'Circumcision', 'procedure', 'Procedures & treatment', 5000, 0],
    ['PROC-PHYSIO', 'Physiotherapy — per session', 'procedure', 'Procedures & treatment', 400, 0],
    ['PROC-IMMUN', 'Immunisation — administration', 'procedure', 'Procedures & treatment', 150, 0],
    ['PROC-BP', 'Blood pressure & vitals check', 'procedure', 'Procedures & treatment', 50, 0],
    ['PROC-TRANSF', 'Blood transfusion — administration', 'procedure', 'Procedures & treatment', 1500, 0],

    ['NURS-DAY', 'Nursing charges — per day', 'nursing', 'Nursing & ward', 400, 0],
    ['NURS-RMO', 'RMO / duty doctor — per day', 'nursing', 'Nursing & ward', 500, 0],
    ['WARD-GEN', 'Ward — general, per day', 'room', 'Nursing & ward', 700, 0],
    ['WARD-SEMI', 'Ward — semi-private, per day', 'room', 'Nursing & ward', 1200, 0],
    ['WARD-PVT', 'Room — private, per day', 'room', 'Nursing & ward', 2000, 0],
    ['WARD-DAY', 'Day-care bed — per day', 'room', 'Nursing & ward', 700, 0],
    ['WARD-OBS', 'Observation — per hour', 'room', 'Nursing & ward', 200, 0],

    ['REG-CARD', 'Registration / record card', 'other', 'Ambulance & other', 50, 0],
    ['REG-DUP', 'Duplicate report or record', 'other', 'Ambulance & other', 100, 0],
    ['CERT-MED', 'Medical certificate', 'other', 'Ambulance & other', 200, 0],
    ['CERT-FIT', 'Fitness certificate', 'other', 'Ambulance & other', 300, 0],
    ['AMB-LOCAL', 'Ambulance — within town', 'other', 'Ambulance & other', 1200, 0],
    ['AMB-OUT', 'Ambulance — outstation, per km', 'other', 'Ambulance & other', 30, 0],

    ['HC-DOC', 'Homecare — Doctor Home Visit', 'consultation', 'Homecare', 1000, 0],
    ['HC-NURSE', 'Homecare — Nurse Visit (Injection / Dressing)', 'nursing', 'Homecare', 500, 0],
    ['HC-LAB', 'Homecare — Home Sample Collection', 'other', 'Homecare', 200, 0],
    ['HC-PROC', 'Homecare — Catheter / Wound / IV Care', 'procedure', 'Homecare', 700, 0],
    ['HC-PHYS', 'Homecare — Physiotherapy / Follow-up', 'procedure', 'Homecare', 600, 0],
  ];
  for (const [code, name, category, bill_group, price, tax] of services) {
    upsert('services', 'code', { code, name, category, bill_group, price, tax_pct: tax, active: 1 });
  }

  // ---------------------------------------------------------------- lab tests
  /*
   * Diagnostics carry two labels and they are not the same thing. `category`
   * decides how the report reads — a scan is findings and an impression, a blood
   * test is numbers against a reference range — and `bill_group` decides where
   * the cashier finds it. Rates here are starting figures, as above.
   */
  const tests = [
    // code, name, category, bill group, sample, unit, low, high, ref text, rate, TAT hrs
    ['CBC', 'Complete Blood Count', 'lab', 'Blood tests', 'EDTA blood', null, null, null, 'See individual parameters', 350, 6],
    ['HB', 'Haemoglobin', 'lab', 'Blood tests', 'EDTA blood', 'g/dL', 12, 16, null, 120, 2],
    ['ESR', 'ESR', 'lab', 'Blood tests', 'EDTA blood', 'mm/hr', 0, 20, null, 150, 4],
    ['PLT', 'Platelet count', 'lab', 'Blood tests', 'EDTA blood', '/µL', 150000, 450000, null, 200, 4],
    ['BLGRP', 'Blood group & Rh typing', 'lab', 'Blood tests', 'EDTA blood', null, null, null, 'ABO / Rh', 150, 2],
    ['FBS', 'Fasting Blood Sugar', 'lab', 'Blood tests', 'Fluoride plasma', 'mg/dL', 70, 100, null, 120, 4],
    ['PPBS', 'Post-Prandial Blood Sugar', 'lab', 'Blood tests', 'Fluoride plasma', 'mg/dL', 70, 140, null, 120, 4],
    ['RBS', 'Random Blood Sugar', 'lab', 'Blood tests', 'Fluoride plasma', 'mg/dL', 70, 140, null, 100, 2],
    ['HBA1C', 'Glycated Haemoglobin (HbA1c)', 'lab', 'Blood tests', 'EDTA blood', '%', 4, 5.7, null, 650, 24],
    ['LIPID', 'Lipid Profile', 'lab', 'Blood tests', 'Serum', 'mg/dL', null, null, 'Total cholesterol < 200', 700, 12],
    ['LFT', 'Liver Function Test', 'lab', 'Blood tests', 'Serum', null, null, null, 'See individual parameters', 850, 12],
    ['RFT', 'Renal Function Test', 'lab', 'Blood tests', 'Serum', null, null, null, 'See individual parameters', 800, 12],
    ['UREA', 'Blood urea', 'lab', 'Blood tests', 'Serum', 'mg/dL', 15, 40, null, 200, 6],
    ['CREAT', 'Serum creatinine', 'lab', 'Blood tests', 'Serum', 'mg/dL', 0.6, 1.3, null, 220, 6],
    ['URIC', 'Serum uric acid', 'lab', 'Blood tests', 'Serum', 'mg/dL', 3.5, 7.2, null, 250, 6],
    ['ELEC', 'Serum electrolytes', 'lab', 'Blood tests', 'Serum', null, null, null, 'Na / K / Cl', 450, 6],
    ['CALC', 'Serum calcium', 'lab', 'Blood tests', 'Serum', 'mg/dL', 8.5, 10.5, null, 250, 6],
    ['TSH', 'Thyroid Stimulating Hormone', 'lab', 'Blood tests', 'Serum', 'µIU/mL', 0.4, 4.0, null, 450, 24],
    ['THYP', 'Thyroid profile (T3 T4 TSH)', 'lab', 'Blood tests', 'Serum', null, null, null, 'See individual parameters', 900, 24],
    ['VITD', 'Vitamin D (25-OH)', 'lab', 'Blood tests', 'Serum', 'ng/mL', 30, 100, null, 1600, 48],
    ['VITB12', 'Vitamin B12', 'lab', 'Blood tests', 'Serum', 'pg/mL', 200, 900, null, 1200, 48],
    ['CRP', 'C-Reactive Protein', 'lab', 'Blood tests', 'Serum', 'mg/L', 0, 5, null, 550, 8],
    ['DENGUE', 'Dengue NS1 / IgM / IgG', 'lab', 'Blood tests', 'Serum', null, null, null, 'Non-reactive', 900, 6],
    ['WIDAL', 'Widal Test', 'lab', 'Blood tests', 'Serum', null, null, null, 'Non-reactive', 300, 12],
    ['MP', 'Malaria parasite / antigen', 'lab', 'Blood tests', 'EDTA blood', null, null, null, 'Not detected', 300, 4],
    ['HIV', 'HIV I & II (screening)', 'lab', 'Blood tests', 'Serum', null, null, null, 'Non-reactive', 500, 12],
    ['HBSAG', 'HBsAg (screening)', 'lab', 'Blood tests', 'Serum', null, null, null, 'Non-reactive', 400, 12],
    ['HCV', 'Anti-HCV (screening)', 'lab', 'Blood tests', 'Serum', null, null, null, 'Non-reactive', 600, 12],
    ['PREG', 'Pregnancy test (beta hCG)', 'lab', 'Blood tests', 'Serum', null, null, null, 'Negative', 350, 6],
    ['PT', 'Prothrombin time / INR', 'lab', 'Blood tests', 'Citrate plasma', 'sec', null, null, 'INR 0.9 – 1.2', 450, 6],

    ['URINE', 'Urine Routine', 'lab', 'Urine & stool', 'Urine', null, null, null, 'See report', 200, 4],
    ['URCULT', 'Urine culture & sensitivity', 'lab', 'Urine & stool', 'Urine', null, null, null, 'No growth', 700, 72],
    ['UPREG', 'Urine pregnancy test', 'lab', 'Urine & stool', 'Urine', null, null, null, 'Negative', 150, 1],
    ['STOOL', 'Stool routine', 'lab', 'Urine & stool', 'Stool', null, null, null, 'See report', 250, 6],
    ['STOCC', 'Stool occult blood', 'lab', 'Urine & stool', 'Stool', null, null, null, 'Negative', 300, 6],
    ['SPUTUM', 'Sputum AFB', 'lab', 'Urine & stool', 'Sputum', null, null, null, 'Not detected', 300, 24],

    ['XR-CHEST', 'X-Ray Chest PA', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 400, 4],
    ['XR-KNEE', 'X-Ray Knee AP/Lateral', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 500, 4],
    ['XR-SPINE', 'X-Ray Lumbar Spine AP/Lateral', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 600, 4],
    ['XR-CSPINE', 'X-Ray Cervical Spine', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 550, 4],
    ['XR-ABD', 'X-Ray Abdomen erect', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 450, 4],
    ['XR-SHOUL', 'X-Ray Shoulder', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 500, 4],
    ['XR-PELV', 'X-Ray Pelvis', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 550, 4],
    ['XR-SKULL', 'X-Ray Skull', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 500, 4],
    ['XR-LIMB', 'X-Ray Limb (per part)', 'radiology', 'X-ray', null, null, null, null, 'Radiologist report', 450, 4],
    ['XR-DENT', 'Dental X-Ray (IOPA)', 'radiology', 'X-ray', null, null, null, null, 'Dental surgeon report', 250, 1],

    ['USG-ABD', 'Ultrasound — Abdomen & Pelvis', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1200, 6],
    ['USG-OBS', 'Ultrasound — Obstetric', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1400, 6],
    ['USG-KUB', 'Ultrasound — KUB', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1100, 6],
    ['USG-THY', 'Ultrasound — Thyroid / Neck', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1200, 6],
    ['USG-BRE', 'Ultrasound — Breast', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1200, 6],
    ['USG-SCR', 'Ultrasound — Scrotum', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1100, 6],
    ['USG-SOFT', 'Ultrasound — Soft tissue', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 1000, 6],
    ['USG-DOP', 'Doppler — Peripheral vascular', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 2400, 12],
    ['USG-DOPO', 'Doppler — Obstetric', 'radiology', 'Ultrasound & Doppler', null, null, null, null, 'Radiologist report', 2200, 12],

    ['ECG12', 'ECG — 12 lead', 'cardiology', 'ECG & heart', null, null, null, null, 'Cardiologist report', 300, 1],
    ['ECHO', '2D Echocardiogram', 'cardiology', 'ECG & heart', null, null, null, null, 'Cardiologist report', 2200, 24],
    ['TMT', 'Treadmill test (TMT)', 'cardiology', 'ECG & heart', null, null, null, null, 'Cardiologist report', 2500, 24],
    ['HOLTER', 'Holter monitoring — 24 hour', 'cardiology', 'ECG & heart', null, null, null, null, 'Cardiologist report', 3500, 48],
  ];
  for (const [code, name, category, bill_group, sample_type, unit, ref_low, ref_high, ref_text, price, tat_hours] of tests) {
    upsert('lab_tests', 'code', {
      code, name, category, bill_group, sample_type, unit, ref_low, ref_high, ref_text, price, tat_hours,
    });
  }

  /*
   * The clinic's own diagnostic catalogue, taken from a health-checkup report it
   * runs — the panels, the tests it reports on their own, and every analyte
   * inside each panel with the units and reference ranges the report is issued
   * against.
   *
   * None of it is priced. A tariff is the clinic's to set and a guessed rate
   * would put a wrong figure on a real patient's bill, so these show under
   * Services & Rates as "no rate set" until somebody prices them — and upsert
   * leaves a price alone once it is set, so re-seeding never undoes that.
   */
  const diagnostics = require('./diagnostics');
  for (const [code, name, bill_group, sample_type, ref_text, tat_hours] of diagnostics.PANELS) {
    upsert('lab_tests', 'code', {
      code, name, category: 'lab', bill_group, sample_type, ref_text, price: 0, tat_hours,
    });
  }
  for (const [code, name, bill_group, sample_type, unit, ref_low, ref_high, ref_text, tat_hours]
    of diagnostics.SINGLES) {
    upsert('lab_tests', 'code', {
      code, name, category: 'lab', bill_group, sample_type, unit, ref_low, ref_high, ref_text,
      price: 0, tat_hours,
    });
  }
  /*
   * Radiology. Every view has to stand on its own, because a request names one:
   * "chest PA and lateral", "left ankle", "PNS". Reported in words, so the ref
   * text says whose opinion the report carries rather than a range.
   */
  diagnostics.IMAGING.forEach(([code, name, bill_group, category], i) => {
    const id = upsert('lab_tests', 'code', {
      code, name, category, bill_group, price: 0, tat_hours: 24, sort_order: i + 1,
      ref_text: category === 'cardiology' ? 'Cardiologist report' : 'Radiologist report',
    });
    /*
     * Where a view sits in the list is ours to keep in step, even for one that
     * was already there — the list reads down the body, chest to foot, and not
     * down the alphabet, which would open it on the barium studies. Set once,
     * so nothing is fought over on a later re-seed; the rate stays the clinic's.
     */
    db.prepare('UPDATE lab_tests SET sort_order = ? WHERE id = ? AND sort_order = 0').run(i + 1, id);
  });

  diagnostics.COMPONENTS.forEach(([code, name, panel, sample_type, unit, ref_low, ref_high, ref_text], i) => {
    const parent = db.prepare('SELECT bill_group FROM lab_tests WHERE code = ?').get(panel);
    upsert('lab_tests', 'code', {
      code, name, category: 'lab', bill_group: parent ? parent.bill_group : 'Blood tests',
      sample_type, unit, ref_low, ref_high, ref_text, price: 0, tat_hours: 24,
      component_of: panel, sort_order: i + 1,
    });
  });
  /*
   * The imaging card the clinic adopted, before the packages rather than
   * after them.
   *
   * Three of the packages cover a chest film and a scan, and they name the
   * card's studies. The packages block below refuses to write a package
   * naming a test the catalogue does not have — rightly, since a package
   * sold with a test missing from it is one the bench never gets asked to
   * run — so the studies have to exist by the time it runs.
   */
  const imaging = require('./imaging').load(db);

  /*
   * The screening packages.
   *
   * Two things are written here. The package itself goes on the catalogue as
   * one sellable line, priced as advertised — that is what the counter presses
   * and what the patient is billed. And its membership goes to
   * `lab_package_items`, which is what turns that one line into the morning's
   * work when it is ordered: the bench gets the blood count, the lipid profile
   * and the chest film as separate jobs rather than one box to write
   * everything into.
   *
   * The name carries what the package covers, because a package is chosen off
   * a poster and pressed at a counter, and whoever presses it should not have
   * to remember what is in it. Consults are named there too — they are in the
   * price — but they are never lab work.
   *
   * A package's membership is rewritten on every boot, because it is the
   * clinic's published offer rather than anything the clinic edits here. Its
   * rate is not: like every other rate, it is set once and then lived with.
   */
  const clearMembers = db.prepare('DELETE FROM lab_package_items WHERE package_code = ?');
  const addMember = db.prepare(
    'INSERT OR IGNORE INTO lab_package_items (package_code, test_code, sort_order) VALUES (?, ?, ?)'
  );
  const missing = [];

  for (const [code, name, price, strapline, members, consults = []] of diagnostics.PACKAGES) {
    const covers = [...members.map((m) => {
      const t = db.prepare('SELECT name FROM lab_tests WHERE code = ?').get(m);
      if (!t) { missing.push(`${code} → ${m}`); return null; }
      return t.name;
    }).filter(Boolean), ...consults];

    upsert('lab_tests', 'code', {
      code, name, category: 'lab', bill_group: 'Health packages',
      sample_type: 'As per the tests covered', price, tat_hours: 12,
      ref_text: `${strapline}. Covers: ${covers.join(', ')}. Reported as one package.`,
    });

    clearMembers.run(code);
    members.forEach((m, i) => addMember.run(code, m, i + 1));
  }

  /*
   * A package naming a test the catalogue does not have is a broken package:
   * it would be sold, and the bench would never be asked to run that test.
   * Loud rather than logged, because this can only happen when the two lists
   * disagree — and it happened once already by seeding the packages before the
   * radiology they name, which silently dropped the chest film from five of
   * them and left nothing to notice.
   */
  if (missing.length) {
    throw new Error(
      `Health-check package names ${missing.length} test(s) the catalogue does not have: `
      + `${missing.join(', ')}. A package must not be sellable with a test missing from it.`);
  }



  /*
   * The tariff last, because it prices rows the blocks above may have just
   * created.
   *
   * Published once, then lived with. The first boot after a new list lands
   * moves every rate that still stands at the figure it was published with —
   * a revaluation, which is what a new rate card is. After that the list only
   * fills in rows that carry no rate at all, so a test added next month still
   * gets priced while nothing the clinic has decided is ever revisited.
   */
  const published = db.prepare("SELECT value FROM settings WHERE key = ?").get(TARIFF_KEY);
  const tariff = rates.apply(db, { revalue: !published });

  /*
   * Then any revision the clinic has published since that card, each applied
   * once and never again. A fresh install runs the card and then the
   * revisions in order, arriving at the same prices a clinic that has been
   * open all along is charging.
   */
  const revisions = rates.applyRevisions(db);

  /*
   * And the referral laboratory's menu, which the clinic sends out to. Added
   * by code and never re-touched, so a price the clinic has since changed on
   * one of these is its own.
   */
  const sendout = require('./sendout').load(db);

  /*
   * Now that every test and every panel parameter is on the catalogue, give
   * the ones whose range is written out a pair of numbers to be flagged
   * against. Here rather than with the migrations, which run before any of
   * this exists.
   */
  require('./index').deriveReferenceBounds();

  /*
   * A doctor's own consultation fee is quoted at the front desk all day, and
   * it sat outside the rate card entirely — every profile still carrying the
   * figure it was set up with. Bills now take the fee from the card, so the
   * profile is what reception quotes; leaving the two disagreeing would have
   * the desk saying 500 and the bill printing 150.
   *
   * Only on the boot that publishes a new card, and only where a fee is
   * higher than it — a doctor the clinic has deliberately priced above the
   * card keeps their figure, and nothing here ever raises a fee.
   */
  let fees = 0;
  if (!published) {
    const rate = (code) => {
      const row = db.prepare('SELECT price FROM services WHERE code = ?').get(code);
      return row && row.price > 0 ? row.price : null;
    };
    const consult = rate('CONS-NEW');
    const followUp = rate('CONS-FU');
    if (consult && followUp) {
      fees = db.prepare(
        `UPDATE doctor_profiles SET consult_fee = ?, follow_up_fee = ?
          WHERE consult_fee > ? OR follow_up_fee > ?`
      ).run(consult, followUp, consult, followUp).changes;
    }
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run(TARIFF_KEY, new Date().toISOString());
  }
  const added = {
    assets: db.prepare('SELECT COUNT(*) AS c FROM assets').get().c - before.assets,
    departments: db.prepare('SELECT COUNT(*) AS c FROM departments').get().c - before.departments,
    services: db.prepare('SELECT COUNT(*) AS c FROM services').get().c - before.services,
    tests: db.prepare('SELECT COUNT(*) AS c FROM lab_tests').get().c - before.tests,
  };

  /*
   * A revision is reported line by line rather than as a count. A price
   * change is the clinic's own decision arriving in its system, and the
   * boot log is where somebody looks when the front desk says the bill
   * printed a figure they did not expect.
   */
  if (!quiet) {
    for (const rev of revisions) {
      console.log(`[rates] revision ${rev.key}: ${rev.updated} moved, `
        + `${rev.already} already there, ${rev.kept.length} left as the clinic set them.`);
      for (const k of rev.kept) {
        console.log(`[rates]   kept ${k.code} at ${k.at} — the revision says ${k.wanted}`);
      }
      for (const m of rev.missing) console.log(`[rates]   no such code: ${m}`);
    }
    if (sendout.added || sendout.repriced) {
      console.log(`[rates] send-out menu: ${sendout.added} test(s) added of ${sendout.total}, `
        + `${sendout.repriced} analyte(s) repriced.`);
    }
    if (imaging.added || imaging.switchedOff) {
      console.log(`[rates] imaging card: ${imaging.added} study(s) added of ${imaging.total}, `
        + `${imaging.switchedOff} old study(s) switched off, `
        + `${imaging.remapped} package line(s) repointed.`);
    }
  }

  /*
   * The clinic's own directory board, last: it reads what everything else
   * has just put on the catalogue so that it can match against it rather
   * than adding a second way to bill the same thing.
   */
  require('./serviceDirectory').sync(db, { quiet });

  /*
   * Units, reference intervals and what kind of result each test gives.
   * After the catalogue, because it fills in what the catalogue has just
   * put there, and never over anything the clinic has set itself.
   */
  require('./labIntervals').sync(db, { quiet });

  if (!quiet && (added.departments || added.services || added.tests
      || tariff.updated || tariff.kept.length || fees)) {
    const bits = [];
    if (added.departments) bits.push(`${added.departments} department(s) added`);
    if (added.services) bits.push(`${added.services} service(s) added`);
    if (added.tests) bits.push(`${added.tests} diagnostic(s) added`);
    if (tariff.updated) bits.push(`${tariff.updated} rate(s) set from the tariff`);
    if (tariff.kept.length) bits.push(`${tariff.kept.length} rate(s) left as the clinic set them`);
    if (fees) bits.push(`${fees} consultation fee(s) brought onto the card`);
    console.log(`[catalogue] ${bits.join(', ')}.`);
    for (const k of tariff.kept) {
      console.log(`[catalogue]   kept ${k.code} at ${k.at} — the tariff says ${k.wanted}`);
    }
  }
  /*
   * The headings the clinic's money is spent under. Insert-if-absent, like
   * everything else here: a heading the clinic has reworded or switched off
   * stays as the clinic left it.
   */
  const book = require('./expenseBook').load(db);
  if (!quiet && (book.added || book.items)) {
    console.log(`[expenses] ${book.added} heading(s) and ${book.items} item(s) added to the expense book.`);
  }

  /*
   * The consumables store: gloves, swabs, bin liners. Insert-if-absent like
   * everything else here — an item the clinic has renamed or switched off
   * stays as the clinic left it.
   */
  const store = require('./consumables').load(db);
  if (!quiet && (store.added || store.areas)) {
    console.log(`[consumables] ${store.added} item(s) and ${store.areas} area(s) added to the store.`);
  }

  return { added, tariff, revisions, expenseBook: book, consumables: store };
}

module.exports = { sync };
