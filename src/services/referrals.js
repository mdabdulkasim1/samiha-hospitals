'use strict';
/**
 * Structured external referrals (MRI, CT Scan, USG, outside lab tests, specialist clinics).
 * Shared by Consultation notes and Prescription sheets so both flows save and print
 * consistent investigation referrals linked to the patient's record.
 */
const { db } = require('../db');
const { badRequest } = require('../lib/http');
const { str } = require('../lib/validate');

const MODALITIES = ['MRI', 'CT Scan', 'USG', 'X-Ray', 'Endoscopy', 'Outside Lab', 'Specialist', 'Other'];
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

/** Validate and normalize a list of referral items submitted by Consultation or Prescription. */
function clean(list) {
  const arr = Array.isArray(list) ? list : [];
  const out = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const testName = str(raw.testName || raw.test_name);
    const facilityName = str(raw.facilityName || raw.facility_name);
    if (!testName && !facilityName) continue;
    if (!testName || !facilityName) {
      throw badRequest('Each referral requires both the Test / Scan name and Clinic / Lab name.');
    }
    const modality = str(raw.modality) || 'MRI';
    const priority = String(raw.priority || '').toLowerCase() === 'urgent' ? 'urgent' : 'routine';
    out.push({
      modality,
      testName,
      facilityName,
      priority,
      clinicalNotes: str(raw.clinicalNotes || raw.clinical_notes) || null,
      facilityContact: str(raw.facilityContact || raw.facility_contact) || null,
      referredOn: str(raw.referredOn || raw.referred_on) || today(),
    });
  }
  return out;
}

const insertStmt = () => db.prepare(
  `INSERT INTO external_referrals
     (patient_id, visit_id, consultation_id, sheet_id, doctor_id,
      modality, test_name, facility_name, priority, clinical_notes, facility_contact, referred_on, sort_order)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
);

function insertList({ patientId, visitId, consultationId, sheetId, doctorId, items }) {
  const ins = insertStmt();
  items.forEach((it, idx) => {
    ins.run(
      patientId, visitId || null, consultationId || null, sheetId || null, doctorId || null,
      it.modality, it.testName, it.facilityName, it.priority,
      it.clinicalNotes, it.facilityContact, it.referredOn, idx
    );
  });
  return items;
}

function replaceForConsultation({ consultationId, visitId, patientId, doctorId, items }) {
  const cleaned = clean(items);
  db.prepare('DELETE FROM external_referrals WHERE consultation_id = ?').run(consultationId);
  return insertList({ consultationId, visitId, patientId, doctorId, items: cleaned });
}

function replaceForSheet({ sheetId, visitId, patientId, doctorId, items }) {
  const cleaned = clean(items);
  db.prepare('DELETE FROM external_referrals WHERE sheet_id = ?').run(sheetId);
  return insertList({ sheetId, visitId, patientId, doctorId, items: cleaned });
}

function forConsultation(consultationId, visitId) {
  if (visitId) {
    return db.prepare(
      `SELECT * FROM external_referrals
        WHERE consultation_id = ? OR (visit_id = ? AND consultation_id IS NULL)
        ORDER BY sort_order, id`
    ).all(consultationId, visitId);
  }
  return db.prepare(
    'SELECT * FROM external_referrals WHERE consultation_id = ? ORDER BY sort_order, id'
  ).all(consultationId);
}

function forSheet(sheetId, visitId) {
  const own = db.prepare(
    'SELECT * FROM external_referrals WHERE sheet_id = ? ORDER BY sort_order, id'
  ).all(sheetId);
  if (own.length || !visitId) return own;
  return db.prepare(
    'SELECT * FROM external_referrals WHERE visit_id = ? AND sheet_id IS NULL ORDER BY sort_order, id'
  ).all(visitId);
}

function forPatient(patientId) {
  return db.prepare(
    `SELECT er.*, u.name AS doctor_name, v.visit_no, ps.rx_no
       FROM external_referrals er
       LEFT JOIN users u ON u.id = er.doctor_id
       LEFT JOIN visits v ON v.id = er.visit_id
       LEFT JOIN prescription_sheets ps ON ps.id = er.sheet_id
      WHERE er.patient_id = ?
      ORDER BY er.id DESC`
  ).all(patientId);
}

function listFacilities() {
  return db.prepare(
    `SELECT facility_name, MAX(facility_contact) AS facility_contact, COUNT(*) AS uses
       FROM external_referrals
      WHERE facility_name IS NOT NULL AND TRIM(facility_name) <> ''
      GROUP BY facility_name
      ORDER BY uses DESC, MAX(id) DESC
      LIMIT 100`
  ).all();
}

module.exports = {
  MODALITIES,
  clean,
  replaceForConsultation,
  replaceForSheet,
  forConsultation,
  forSheet,
  forPatient,
  listFacilities,
};
