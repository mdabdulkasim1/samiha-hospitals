'use strict';
/**
 * Units, reference intervals, and what kind of result a test gives.
 *
 * The catalogue had a hundred and ninety tests with no unit and no interval
 * against them, and the rate card read every one as a gap. Most were not:
 * a chest X-ray, a culture and a biopsy have no lower and upper limit and
 * never will. Treating them as gaps hid the ones that were real — a
 * hundred-odd hormones, enzymes and markers where a result would print as
 * a bare number with nothing to flag it against.
 *
 * What is asserted here is the shape of the fix rather than the clinical
 * figures themselves, which belong to the pathologist: every test that
 * reports a number has something to measure it against, nothing that
 * reports words is asked for a number, and an interval the clinic sets is
 * never overwritten by a restart.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samiha-intervals-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.SESSION_SECRET = 'test-secret';
process.env.BACKUP_HOUR = '';

require('../src/db/seed');
require('../src/db/catalogue').sync({ quiet: true });
const { db } = require('../src/db');
const intervals = require('../src/db/labIntervals');

test.after(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

const count = (where, ...args) =>
  db.prepare(`SELECT COUNT(*) AS c FROM lab_tests WHERE active = 1 AND ${where}`).get(...args).c;

test('every test that reports a number has something to measure it against', () => {
  const bare = db.prepare(
    `SELECT code, name FROM lab_tests
      WHERE active = 1 AND result_kind = 'numeric'
        AND ref_low IS NULL AND ref_high IS NULL AND (ref_text IS NULL OR ref_text = '')`
  ).all();
  assert.deepStrictEqual(bare, [],
    'a number printed with nothing beside it is a number nobody can act on');
});

test('a number also carries the unit it was measured in', () => {
  /*
   * Two exceptions, and they are real ones: pH and specific gravity are
   * ratios and have no unit. Everything else that reports a figure says
   * what the figure is in.
   */
  const unitless = db.prepare(
    `SELECT code FROM lab_tests
      WHERE active = 1 AND result_kind = 'numeric' AND (unit IS NULL OR unit = '')`
  ).all().map((r) => r.code).sort();
  assert.deepStrictEqual(unitless, ['UR-PH', 'UR-SG']);
});

test('nothing that reports in words is asked for a lower and upper limit', () => {
  // A scan, a culture, a biopsy, a smear. There were a hundred and
  // seventy-five of these reading as unfinished work on the rate card.
  assert.strictEqual(count("category = 'radiology' AND result_kind != 'descriptive'"), 0);
  assert.strictEqual(count("category = 'cardiology' AND result_kind != 'descriptive'"), 0);

  const flagged = count(
    "result_kind != 'numeric' AND (ref_low IS NOT NULL OR ref_high IS NOT NULL)");
  assert.strictEqual(flagged, 0,
    'a bound on a test that is not a number would flag a result that is a word');
});

test('a test that holds others can still be measured itself', () => {
  /*
   * An HbA1c carries a percentage and an estimated average glucose hangs
   * off it. Calling it a container because something sits underneath
   * would drop the one figure the test was ordered for.
   */
  const hba1c = db.prepare("SELECT * FROM lab_tests WHERE code = 'HBA1C'").get();
  assert.strictEqual(hba1c.result_kind, 'numeric');
  assert.ok(hba1c.unit, 'and it keeps its unit');
  assert.ok(db.prepare("SELECT 1 FROM lab_tests WHERE component_of = 'HBA1C'").get(),
    'while still holding its derived value');

  // A true container reports through its parts and is not a number.
  const cbc = db.prepare("SELECT * FROM lab_tests WHERE code = 'CBC'").get();
  assert.strictEqual(cbc.result_kind, 'descriptive');
});

test('an answer is an answer, not a zero', () => {
  // Negative, non-reactive, no growth: printed as the expected result.
  for (const code of ['HIV', 'HBSAG', 'VDRL', 'SO-DENGUENS1A', 'URCULT']) {
    const t = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code);
    assert.ok(t, `${code} is on the catalogue`);
    assert.strictEqual(t.result_kind, 'qualitative', `${code} reports an answer`);
    assert.ok(t.ref_text, `${code} says what the expected answer is`);
    assert.strictEqual(t.ref_low, null);
    assert.strictEqual(t.ref_high, null);
  }
});

test('a sex-dependent interval is printed, never flagged', () => {
  /*
   * Testosterone, ferritin and prolactin differ between men and women by
   * more than the width of either interval. One pair of limits would flag
   * half the patients wrongly, and a flag the bench learns to ignore is
   * worse than no flag — so those carry the text and no bounds.
   */
  for (const code of ['SO-FREETESTOS', 'SO-PROLACTIN', 'SO-ESTRADIOL', 'SO-FSH', 'SO-LH']) {
    const t = db.prepare('SELECT * FROM lab_tests WHERE code = ?').get(code);
    assert.ok(t.ref_text && /male|female/i.test(t.ref_text),
      `${code} prints both intervals`);
    assert.strictEqual(t.ref_low, null, `${code} is not flagged against one of them`);
    assert.strictEqual(t.ref_high, null);
  }
});

test('every test sits under a discipline, so a report has sections', () => {
  assert.strictEqual(count('discipline IS NULL'), 0);
  const byName = (code) => db.prepare('SELECT discipline FROM lab_tests WHERE code = ?')
    .get(code).discipline;
  assert.strictEqual(byName('CBC'), 'Haematology');
  assert.strictEqual(byName('URINE'), 'Clinical Pathology');
  assert.strictEqual(byName('WIDAL'), 'Serology & Immunology');
  assert.strictEqual(byName('URCULT'), 'Microbiology');
  assert.strictEqual(byName('SO-TSH'), 'Clinical Biochemistry');
});

test('a report carries how the test was measured and what was drawn', () => {
  const t = db.prepare("SELECT * FROM lab_tests WHERE code = 'SO-TSH'").get();
  assert.strictEqual(t.method, 'CLIA');
  assert.strictEqual(t.sample_type, 'Serum');
  assert.ok(t.interpretation, 'and what the result means');
  assert.ok(t.low_note && t.high_note, 'both ways it can go');
});

test('what the clinic sets is never overwritten by a restart', () => {
  /*
   * The figures shipped here are the ordinary adult intervals. The
   * laboratory verifies them against its own analysers and the
   * pathologist authorises them — and an update that quietly put the
   * shipped figure back would be the worst bug this system could have.
   */
  const t = db.prepare("SELECT * FROM lab_tests WHERE code = 'SO-AMYLASE'").get();
  db.prepare(`UPDATE lab_tests SET unit = 'IU/L', ref_low = 30, ref_high = 110,
      ref_text = 'As verified on our analyser', method = 'Our own method',
      ref_verified_at = datetime('now') WHERE id = ?`).run(t.id);

  intervals.sync(db, { quiet: true });

  const after = db.prepare("SELECT * FROM lab_tests WHERE code = 'SO-AMYLASE'").get();
  assert.strictEqual(after.unit, 'IU/L');
  assert.strictEqual(after.ref_low, 30);
  assert.strictEqual(after.ref_high, 110);
  assert.strictEqual(after.ref_text, 'As verified on our analyser');
  assert.strictEqual(after.method, 'Our own method');
  assert.ok(after.ref_verified_at, 'and the record that somebody authorised it survives');
});

test('loading the intervals twice changes nothing', () => {
  const before = db.prepare(
    'SELECT COUNT(*) AS c, SUM(COALESCE(ref_low,0) + COALESCE(ref_high,0)) AS s FROM lab_tests').get();
  intervals.sync(db, { quiet: true });
  const after = db.prepare(
    'SELECT COUNT(*) AS c, SUM(COALESCE(ref_low,0) + COALESCE(ref_high,0)) AS s FROM lab_tests').get();
  assert.deepStrictEqual(after, before);
});
