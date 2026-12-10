'use strict';
/**
 * The clinic's service board, in one place.
 *
 * Two files need this list and they need the same one. seed.js lays it down on
 * an empty install; catalogue.js adds what is missing on every boot, which is
 * how a clinic that has been running for months receives a department opened
 * since it was set up. Keeping the list in both would mean adding a department
 * to one and quietly not to the other.
 *
 * Specialist departments take consultations and appear in the booking menu
 * once they have a doctor. Diagnostic departments are service counters.
 *
 * sort_order is the order they are listed in, and the gaps are deliberate:
 * a department added later slots into place without renumbering the ones the
 * clinic is already used to seeing.
 */
const DEPARTMENTS = [
  // code, name, kind, sort order
  ['GP',  'General Practitioner (GP)', 'specialist', 0],
  ['IM',  'Internal Medicine',  'specialist', 1],
  ['PED', 'Pediatrics',         'specialist', 2],
  ['GYN', 'Gynecology',         'specialist', 3],
  ['CAR', 'Cardiology',         'specialist', 4],
  ['DEN', 'Dentist',            'specialist', 5],
  ['DER', 'Dermatology',        'specialist', 6],
  ['ORT', 'Orthopedics',        'specialist', 7],
  ['ONC', 'Oncology',           'specialist', 8],
  ['NEU', 'Neurology',          'specialist', 9],
  ['SUR', 'General Surgeon',    'specialist', 10],
  /*
   * ENT and Urology were on the clinic's queue-category sheet before either
   * had a department here — the codes 03 and 04 were printed and waiting.
   * They are departments now, so a consultant can be put in one and the
   * duty chart stops showing them as awaiting a doctor.
   */
  ['ENT', 'ENT',                'specialist', 11],
  ['URO', 'Urology',            'specialist', 12],
  // On the clinic's own duty chart from the start, waiting for a consultant.
  ['DIA', 'Diabetology',        'specialist', 13],
  /*
   * Radiology is the doctor who reports the films, kept apart from the
   * X-Ray and USG counters that take them. The counters are where a patient
   * is sent; this is who reads the result and whom they see about it.
   */
  ['RAD', 'Radiology',          'specialist', 14],
  ['HMC', 'Homecare',           'specialist', 15],
  // Service counters rather than consulting rooms.
  ['LAB', 'Diagnostics / Lab',  'diagnostic', 20],
  ['PHA', 'Pharmacy',           'diagnostic', 21],
  ['DAY', 'Day Care / Ward',    'diagnostic', 22],
  ['XRY', 'X-Ray',              'diagnostic', 23],
  ['USG', 'USG (Ultrasound)',   'diagnostic', 24],
];

module.exports = { DEPARTMENTS };
