'use strict';
/**
 * Putting the clinic's directory board into the ERP.
 *
 * The clinic drew up 399 lines across 21 departments — the list that goes
 * on the wall — and the ERP has to charge for the things that list names,
 * under the names it uses, at rates the clinic sets itself.
 *
 * Two rules decide where a line lands, and the second one is the important
 * one:
 *
 *   1. A line the ERP does not already sell becomes a service. Rate unset,
 *      not zero: the clinic prices its own board.
 *
 *   2. A line the ERP ALREADY sells is matched to what is there, not added
 *      beside it. Most of the board's laboratory, X-ray and ultrasound
 *      lines are tests the diagnostics catalogue already carries, and those
 *      rows are what an order, a sample and a report hang off. Adding a
 *      second billable "CBC" would give the counter two of everything at
 *      two different prices, and the one it picked would be the one it
 *      happened to click.
 *
 * Only an exact match counts — the same name once punctuation and wording
 * noise are taken out. A near match is left alone and reported instead: a
 * machine that guesses "Free T3 / Free T4" onto the wrong test has mispriced
 * the clinic in a way nobody will notice for months. What is left over is
 * shown on the rates screen as the board's own unfinished business, for
 * somebody who knows the clinic to match or add deliberately.
 */
const { DEPARTMENTS, SERVICES } = require('./serviceDirectory.data');

/* The departments whose lines are diagnostics the catalogue already holds. */
const DIAGNOSTIC = new Set(['LAB', 'XRY', 'USG', 'ECG']);

/**
 * Two names for the same thing.
 *
 * Case, punctuation, bracketed asides and the filler words a catalogue
 * varies on ("test", "profile", "study") are taken out, because "CBC
 * (Complete Blood Count)" and "Complete blood count" are one test and a
 * clinic should not end up with both.
 */
const norm = (s) => String(s || '')
  .toLowerCase()
  .replace(/\(.*?\)/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ')
  .replace(/\b(test|profile|study|scan|view|each|per)\b/g, ' ')
  .trim()
  .replace(/\s+/g, ' ');

/**
 * Where the cashier looks for it.
 *
 * The bill groups the counter already works in, so a line off the board
 * lands in the drawer a cashier already opens rather than starting a new
 * one next to it.
 */
function billGroupFor(deptCode, subGroup) {
  if (deptCode === 'PKG') return 'Health packages';
  if (deptCode === 'LAB') return 'Blood tests';
  if (deptCode === 'XRY') return 'X-ray';
  if (deptCode === 'USG') return 'Ultrasound & Doppler';
  if (deptCode === 'ECG') return 'ECG & heart';
  if (deptCode === 'ADM') return 'Front office & records';
  if (deptCode === 'DCR' || subGroup === 'Nursing') return 'Nursing & ward';
  if (deptCode === 'PHA') return 'Pharmacy services';
  if (subGroup === 'Consultation') return 'Consultation';
  return 'Procedures & treatment';
}

/** What kind of thing it is, in the terms the rest of the system uses. */
function categoryFor(deptCode, subGroup) {
  if (subGroup === 'Consultation') return 'consultation';
  if (deptCode === 'LAB') return 'lab';
  if (['XRY', 'USG', 'ECG'].includes(deptCode)) return 'radiology';
  if (deptCode === 'PHA') return 'pharmacy';
  if (deptCode === 'ADM' || deptCode === 'PKG') return 'other';
  if (deptCode === 'DCR') return subGroup === 'Bed' ? 'room' : 'nursing';
  if (subGroup === 'Nursing') return 'nursing';
  return 'procedure';
}

const deptName = new Map(DEPARTMENTS.map((d) => [d[0], d[1]]));
const deptTamil = new Map(DEPARTMENTS.map((d) => [d[0], d[2]]));

/**
 * Load the board.
 *
 * Runs on every boot and is safe to: a line already placed is updated in
 * its directory columns only. Nothing here ever touches a rate, a name the
 * clinic has corrected, or whether an item is switched on — those are the
 * clinic's, and a restart that quietly undid them would be worse than no
 * directory at all.
 */
function sync(db, { quiet = false } = {}) {
  const out = { added: 0, matched: 0, unmatched: [], departments: 0 };

  // The board's own departments, so a screen can group by them even where
  // the clinic has no such department in its staff records.
  db.exec(`CREATE TABLE IF NOT EXISTS service_departments (
    code       VARCHAR(100) PRIMARY KEY,
    name       TEXT NOT NULL,
    name_ta    TEXT,
    section    TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  )`);
  DEPARTMENTS.forEach(([code, name, ta, section], i) => {
    db.prepare(`INSERT INTO service_departments (code, name, name_ta, section, sort_order)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(code) DO UPDATE SET name = excluded.name,
                  name_ta = excluded.name_ta, section = excluded.section,
                  sort_order = excluded.sort_order`).run(code, name, ta, section, i);
    out.departments += 1;
  });

  /* What the ERP already sells, by normalised name and by directory code. */
  const index = new Map();
  for (const table of ['services', 'lab_tests']) {
    for (const r of db.prepare(`SELECT id, code, name, directory_code FROM ${table}`).all()) {
      const key = norm(r.name);
      if (key && !index.has(key)) index.set(key, { table, ...r });
    }
  }
  const placed = new Set();
  for (const table of ['services', 'lab_tests']) {
    for (const r of db.prepare(
      `SELECT directory_code FROM ${table} WHERE directory_code IS NOT NULL`).all()) {
      placed.add(r.directory_code);
    }
  }

  const stamper = (table) => db.prepare(`UPDATE ${table} SET directory_code = ?,
      department_code = ?, department_name = ?, section = ?, sub_group = ?, uom = ?,
      performed_by = ?, directory_note = ? WHERE id = ?`);
  const stamp = { services: stamper('services'), lab_tests: stamper('lab_tests') };

  const write = db.transaction(() => {
    for (const [code, name, , section, subGroup, uom, performedBy, note] of SERVICES) {
      const deptCode = code.split('-')[1];
      const dept = deptName.get(deptCode) || deptCode;
      const meta = [code, deptCode, dept, section, subGroup, uom, performedBy, note || null];

      if (placed.has(code)) { out.matched += 1; continue; }

      const hit = index.get(norm(name));
      if (hit) {
        // Already sold under this name: the board's line is the same thing.
        stamp[hit.table].run(...meta, hit.id);
        placed.add(code);
        out.matched += 1;
        continue;
      }

      if (DIAGNOSTIC.has(deptCode)) {
        /*
         * A test the catalogue may well already have under another wording
         * — "Free T3 / Free T4" against "Free T3" and "Free T4", say. Not
         * guessed at and not quietly added as a second way to bill the
         * same blood: reported, for somebody who knows the clinic.
         */
        out.unmatched.push({ code, name, department: dept, section, subGroup, uom });
        continue;
      }

      const id = db.prepare(
        `INSERT INTO services (code, name, category, bill_group, price, tax_pct, active,
           directory_code, department_code, department_name, section, sub_group, uom,
           performed_by, directory_note)
         VALUES (?, ?, ?, ?, 0, 0, 1, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(code, name, categoryFor(deptCode, subGroup), billGroupFor(deptCode, subGroup),
        ...meta).lastInsertRowid;
      index.set(norm(name), { table: 'services', id, code, name });
      placed.add(code);
      out.added += 1;
    }

    /*
     * What is still waiting to be priced, kept where a screen can read it
     * without working the whole board out again.
     */
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run('services.directory_unmatched', JSON.stringify(out.unmatched));
  });
  write();

  if (!quiet && (out.added || out.unmatched.length)) {
    console.log(`[directory] ${out.added} service(s) added from the clinic's board, `
      + `${out.matched} already in the catalogue, ${out.unmatched.length} to match by hand.`);
  }
  return out;
}

/** The lines the clinic still has to place, for the rates screen to show. */
function unmatched(db) {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'services.directory_unmatched'").get();
  if (!row) return [];
  try { return JSON.parse(row.value) || []; } catch { return []; }
}

module.exports = {
  sync, unmatched, norm, billGroupFor, categoryFor, DEPARTMENTS, SERVICES, DIAGNOSTIC,
  departmentTamil: (code) => deptTamil.get(code) || null,
};
