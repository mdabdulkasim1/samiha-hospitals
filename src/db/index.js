'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

/** Add a column to an existing table if it is not there yet. */
/**
 * Give every doctor without one a code, in the order they joined, so the serial
 * numbers read as an appointment register. Runs once — a code, once issued, is
 * left alone for ever.
 */
function backfillDoctorCodes() {
  const config = require('../config');
  // Only the pure helper, because this runs while the database module is still
  // being set up and the id generators reach back into it.
  const { nameMnemonic } = require('../lib/ids');

  const pending = db.prepare(
    `SELECT u.id, u.name FROM users u
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.role = 'doctor' AND (dp.doctor_code IS NULL OR dp.doctor_code = '')
      ORDER BY u.id`
  ).all();
  if (!pending.length) return;

  // Continue the serial from whatever has already been issued, so re-running
  // never reuses a number that is out on a printed sheet.
  const highest = db.prepare(
    "SELECT doctor_code FROM doctor_profiles WHERE doctor_code IS NOT NULL ORDER BY doctor_code DESC"
  ).all().map((r) => Number(String(r.doctor_code).split('-').pop())).filter((n) => !Number.isNaN(n));
  let serial = highest.length ? Math.max(...highest) : 0;

  for (const d of pending) {
    serial += 1;
    const code = `${config.clinic.code}-${nameMnemonic(d.name)}-${String(serial).padStart(3, '0')}`;
    db.prepare('INSERT OR IGNORE INTO doctor_profiles (user_id) VALUES (?)').run(d.id);
    db.prepare('UPDATE doctor_profiles SET doctor_code = ? WHERE user_id = ?').run(code, d.id);
  }

  // Leave the shared counter past what has been issued, so the next doctor to
  // join never lands on a serial already printed on somebody's prescription.
  db.prepare(
    `INSERT INTO counters (name, value) VALUES ('doctor-serial', ?)
     ON CONFLICT(name) DO UPDATE SET value = MAX(value, excluded.value)`
  ).run(serial);
}

/** Adds the column if it is missing. Returns true when it actually added it. */
function ensureColumn(table, column, definition) {
  const exists = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (exists) return false;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  return true;
}

/** Run the schema file — safe to call repeatedly (everything is IF NOT EXISTS). */
function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(sql);
  // Columns added after the first release, for databases created earlier.
  ensureColumn('departments', 'kind', "TEXT NOT NULL DEFAULT 'specialist'");
  ensureColumn('departments', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('patients', 'stage', "TEXT NOT NULL DEFAULT 'registered'");
  ensureColumn('patients', 'enquiry_at', 'TEXT');
  for (const [col, def] of [
    ['sex_at_birth', 'TEXT'], ['billing_address', 'TEXT'],
    ['smoking_status', 'TEXT'], ['alcohol_use', 'TEXT'],
    ['current_medications', 'TEXT'], ['immunisations', 'TEXT'], ['presenting_complaint', 'TEXT'],
    ['consent_treatment', 'INTEGER NOT NULL DEFAULT 0'],
    ['consent_privacy', 'INTEGER NOT NULL DEFAULT 0'],
    ['consent_contact', 'INTEGER NOT NULL DEFAULT 0'],
    ['consent_signed_at', 'TEXT'], ['consent_signed_by', 'TEXT'],
    ['consent_taken_by', 'INTEGER'],
  ]) ensureColumn('patients', col, def);
  for (const [col, def] of [
    ['sale_type', "TEXT NOT NULL DEFAULT 'prescription'"],
    ['customer_name', 'TEXT'], ['customer_phone', 'TEXT'], ['rx_reference', 'TEXT'],
    ['paid_amount', 'REAL NOT NULL DEFAULT 0'], ['payment_mode', 'TEXT'],
    ['payment_reference', 'TEXT'],
  ]) ensureColumn('pharmacy_sales', col, def);
  // Barcodes: the printed code on the pack, and the label the clinic prints
  // for a specific batch.
  ensureColumn('drugs', 'barcode', 'TEXT');
  ensureColumn('drug_batches', 'barcode', 'TEXT');

  // Doctors get their own sign-in and their own alerts, so the profile carries
  // how each one wants to hear about a booking.
  ensureColumn('doctor_profiles', 'notify_whatsapp', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('doctor_profiles', 'notify_email', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'whatsapp', 'TEXT');

  // A tax invoice must be reproducible exactly as it was issued, so the GST
  // split is stored on the line rather than recomputed from today's rates.
  for (const [col, def] of [
    ['hsn', 'TEXT'],
    ['taxable', 'REAL NOT NULL DEFAULT 0'],
    ['cgst', 'REAL NOT NULL DEFAULT 0'],
    ['sgst', 'REAL NOT NULL DEFAULT 0'],
  ]) ensureColumn('pharmacy_sale_items', col, def);
  ensureColumn('pharmacy_sales', 'round_off', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('pharmacy_sales', 'customer_gstin', 'TEXT');
  ensureColumn('pharmacy_sales', 'customer_address', 'TEXT');

  // A prescription line now knows which sheet it belongs to and who signed it,
  // so a doctor's own prescriptions can be found without walking back through
  // the consultation and the visit.
  ensureColumn('prescriptions', 'sheet_id', 'INTEGER REFERENCES prescription_sheets(id)');
  ensureColumn('prescriptions', 'doctor_id', 'INTEGER REFERENCES users(id)');

  /*
   * How the medicine is actually taken, in the form an Indian patient reads it:
   * a dose per slot (the familiar 1-0-1 pattern), whether it goes before or
   * after food, and what one dose is measured in — a tablet, a spoon, a drop.
   * `frequency` stays as the clinical shorthand, derived from the slots.
   */
  for (const [col, def] of [
    ['dose_morning', 'REAL NOT NULL DEFAULT 0'],
    ['dose_afternoon', 'REAL NOT NULL DEFAULT 0'],
    ['dose_night', 'REAL NOT NULL DEFAULT 0'],
    ['dose_unit', 'TEXT'],
    ['food_relation', 'TEXT'],
  ]) ensureColumn('prescriptions', col, def);

  /*
   * A doctor's signature, stored once and stamped onto what they sign. It is an
   * image and nothing else — no name goes on a printed sheet — and the blank
   * box is still there for a physical stamp when a sheet is not signed here.
   */
  ensureColumn('doctor_profiles', 'signature_image', 'TEXT');
  ensureColumn('prescription_sheets', 'signed_at', 'TEXT');
  ensureColumn('prescription_sheets', 'signature_image', 'TEXT');

  // Why the reading was taken. A reading tied to a visit inherits the visit's
  // reason; one recorded at the desk carries its own.
  ensureColumn('vitals', 'purpose', 'TEXT');

  // One mobile number is often one household, so a patient can say how they
  // relate to the person the number belongs to.
  ensureColumn('patients', 'relationship_to_primary', 'TEXT');
  /*
   * Son of, daughter of, wife of — the line every Indian form and every
   * file sticker carries, and the one most often used to tell two patients
   * of the same name apart at a counter. Kept separate from the emergency
   * contact, which is who to ring and not who somebody is.
   */

  /*
   * Which queue category a department's patients are called under, and
   * which room a doctor sits in.
   *
   * Both are links to the clinic's own lists rather than facts about the
   * department or the doctor, and both are nullable on purpose. General and
   * Internal Medicine share one category, so the link cannot live on the
   * category; a locum with no fixed room is sent wherever their specialty
   * sits, so the room cannot be compulsory.
   */
  ensureColumn('departments', 'queue_category_id', 'INTEGER REFERENCES queue_categories(id)');
  ensureColumn('users', 'op_room_id', 'INTEGER REFERENCES op_rooms(id)');
  /*
   * Where a counter is, in the words the directory board in the entrance
   * uses. A consulting room says where it is because it is a room; the
   * pharmacy, the X-ray and the scan are not rooms in this sense and still
   * have to tell a patient which floor to walk to.
   */
  ensureColumn('queue_categories', 'location', 'TEXT');

  // =======================================================================
  // Branches
  // =======================================================================
  /*
   * The clinic is becoming a group.
   *
   * One building today, Melapalayam; another location is planned, and the
   * owner's question is what each one takes and what each one costs. That
   * makes the branch a fact about almost everything that happens — a visit
   * happened somewhere, a payment was taken somewhere, an expense was
   * incurred somewhere — rather than a setting.
   *
   * So the branch is stamped on the record at the moment it is made, from
   * the branch the person is signed in to. Never worked out afterwards from
   * who entered it: staff move between branches, and a figure that changes
   * when somebody transfers is not a figure anybody can act on.
   */
  ensureColumn('sessions', 'branch_id', 'INTEGER REFERENCES branches(id)');
  /* Where a staff member normally works. The branches they MAY work in are
   * a list of their own, below; this is the one they land in. */
  ensureColumn('users', 'branch_id', 'INTEGER REFERENCES branches(id)');

  db.exec(`CREATE TABLE IF NOT EXISTS user_branches (
    user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, branch_id)
  )`);

  /*
   * What happened, and where.
   *
   * These are the records the owner's questions are made of: who came, what
   * was billed, what was collected, what was spent. Everything else in the
   * system hangs off one of them.
   */
  const BRANCHED = ['patients', 'appointments', 'visits', 'queue_tokens', 'invoices',
    'payments', 'pharmacy_sales', 'cash_book', 'expenses',
    // The rest of the working day, stamped for the same reason: the owner's
    // question is "how did each place do", and a test ordered or an enquiry
    // answered is part of the answer.
    'lab_orders', 'enquiries', 'admissions'];
  for (const table of BRANCHED) {
    ensureColumn(table, 'branch_id', 'INTEGER REFERENCES branches(id)');
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_branch ON ${table}(branch_id)`);
  }

  /*
   * Where the stamping actually happens.
   *
   * There are some thirty places in this system that create one of the
   * rows above, and more will be written. Adding `branch_id` to each insert
   * by hand would work until somebody adds the thirty-first and forgets —
   * and the failure is silent and expensive: a row with no branch simply
   * stops appearing in the figures the owner reads, and nothing anywhere
   * says so.
   *
   * So the database does it. `request_context` holds the branch of the
   * request being served, set by one line of middleware; a trigger on each
   * table fills in a branch that was left empty. This is safe because the
   * whole ERP runs on one synchronous connection — a request's handler
   * runs to completion before another begins, so the context cannot belong
   * to somebody else's request halfway through an insert.
   *
   * Code that knows better still wins: a trigger only fires on NULL.
   */
  db.exec(`CREATE TABLE IF NOT EXISTS request_context (
    key   TEXT PRIMARY KEY,
    value TEXT
  )`);
  for (const table of BRANCHED) {
    db.exec(`DROP TRIGGER IF EXISTS trg_${table}_branch`);
    db.exec(`CREATE TRIGGER trg_${table}_branch AFTER INSERT ON ${table}
             WHEN NEW.branch_id IS NULL
             BEGIN
               UPDATE ${table}
                  SET branch_id = (SELECT CAST(value AS INTEGER) FROM request_context
                                    WHERE key = 'branch_id')
                WHERE rowid = NEW.rowid;
             END`);
  }

  /*
   * Making room in the token number for the branch.
   *
   * A token was unique by category, day and sequence, which was right while
   * there was one waiting room. With two, each calls its own numbers from
   * 001 every morning, so Melapalayam's 08-001 and Cheranmahadevi's 08-001
   * are different tokens and that constraint refuses the second one.
   *
   * SQLite cannot drop a table-level UNIQUE, so the table is rebuilt — once,
   * guarded by the constraint's own presence — and the rule is reinstated as
   * an index that counts the branch, with COALESCE so that rows which carry
   * no branch still collide with each other rather than slipping past on
   * SQLite's rule that two NULLs are different.
   *
   * Foreign keys are suspended for the swap and checked before the commit:
   * either the table comes out whole or the database is exactly as it was.
   */
  const tokensSql = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'queue_tokens'").get();
  const UQ = /,?\s*UNIQUE\s*\(\s*category_id\s*,\s*issue_date\s*,\s*seq\s*\)/i;
  if (tokensSql && UQ.test(tokensSql.sql)) {
    const columns = db.prepare('PRAGMA table_info(queue_tokens)').all().map((c) => c.name);
    const rebuilt = tokensSql.sql
      .replace(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`]?queue_tokens["`]?/i,
        'CREATE TABLE queue_tokens_rebuild')
      .replace(UQ, '');
    const wasOn = db.pragma('foreign_keys', { simple: true });
    db.pragma('foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      db.exec(rebuilt);
      const cols = columns.map((c) => `"${c}"`).join(', ');
      db.exec(`INSERT INTO queue_tokens_rebuild (${cols}) SELECT ${cols} FROM queue_tokens`);
      db.exec('DROP TABLE queue_tokens');
      db.exec('ALTER TABLE queue_tokens_rebuild RENAME TO queue_tokens');
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_queue_tokens_seq
                 ON queue_tokens(category_id, issue_date, seq, COALESCE(branch_id, 0))`);
      db.exec('CREATE INDEX IF NOT EXISTS idx_queue_tokens_day ON queue_tokens(issue_date, category_id, seq)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_queue_tokens_room ON queue_tokens(issue_date, room_id, status)');
      db.exec('CREATE INDEX IF NOT EXISTS idx_queue_tokens_visit ON queue_tokens(visit_id)');
      db.exec(`CREATE TRIGGER IF NOT EXISTS trg_queue_tokens_branch AFTER INSERT ON queue_tokens
               WHEN NEW.branch_id IS NULL
               BEGIN
                 UPDATE queue_tokens
                    SET branch_id = (SELECT CAST(value AS INTEGER) FROM request_context
                                      WHERE key = 'branch_id')
                  WHERE rowid = NEW.rowid;
               END`);
      const broken = db.pragma('foreign_key_check');
      if (broken.length) throw new Error(`${broken.length} reference(s) would be orphaned`);
      db.exec('COMMIT');
      console.log('[migrate] token numbers now start again at 001 in each branch.');
    } catch (err) {
      try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
      console.error('[migrate] token numbering migration failed, nothing changed:', err.message);
    } finally {
      if (wasOn) db.pragma('foreign_keys = ON');
    }
  }

  /*
   * One 08-001 per branch per day, for every install — the one above is
   * inside the rebuild, this is the one a database that never had the old
   * constraint gets. COALESCE so that rows carrying no branch still collide
   * with each other, rather than slipping past on SQLite's rule that two
   * NULLs are different.
   */
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_queue_tokens_seq
             ON queue_tokens(category_id, issue_date, seq, COALESCE(branch_id, 0))`);

  /*
   * When a poster plays.
   *
   * The clinic's posters are campaigns — an opening offer that runs from
   * the 29th to the 10th, a doctor's evening clinic that is only worth
   * announcing in the evening — so the library keeps many and each one
   * carries the dates it runs between and the hours of the day it is worth
   * showing. All four are optional: a poster with none set plays whenever
   * it is switched on, which is what most of them do.
   */
  ensureColumn('display_slides', 'from_date', 'TEXT');
  ensureColumn('display_slides', 'to_date', 'TEXT');
  ensureColumn('display_slides', 'from_time', 'TEXT');
  ensureColumn('display_slides', 'to_time', 'TEXT');
  /*
   * The room a doctor sits in for one set of hours.
   *
   * A doctor has a usual room, and a morning in OP-1 followed by an evening
   * clinic upstairs in OP-4 is still an ordinary week — so the hours carry a
   * room of their own, used when it is set and falling back to the doctor's
   * usual room and then to wherever the specialty sits. Fixing the hours and
   * saying which door is one act at the desk, so it is one row here.
   */
  ensureColumn('doctor_availability', 'op_room_id', 'INTEGER REFERENCES op_rooms(id)');
  /*
   * The same two facts on the weekly rota.
   *
   * The duty chart the clinic keeps is a weekly pattern — Dr Prathiba sits
   * in OP-3 from four to nine, Monday to Saturday — and the room belongs to
   * the pattern rather than to the doctor, because the evening clinic
   * upstairs and the morning one downstairs are the same doctor. `note` is
   * for what the chart's own cells carry: "alternate weeks", "camp day".
   */
  ensureColumn('doctor_schedules', 'op_room_id', 'INTEGER REFERENCES op_rooms(id)');
  ensureColumn('doctor_schedules', 'note', 'TEXT');

  /*
   * The asset's own code, the one printed on the sticker stuck to the thing
   * itself: SHC-WHLCH-0326-MPM-001. It is kept beside the register's
   * internal `asset_no` rather than replacing it, because the two answer
   * different questions — `asset_no` is this row, and the asset code is
   * that object in the store room, readable off a label by somebody holding
   * a scanner and nothing else.
   *
   * Nullable, because the clinic mints codes when it is ready to label
   * things, and an asset entered this morning is still an asset this
   * afternoon whether or not somebody has printed a sticker for it.
   */
  ensureColumn('assets', 'asset_code', 'TEXT');
  ensureColumn('assets', 'item_code', 'TEXT');
  ensureColumn('assets', 'branch_id', 'INTEGER REFERENCES branches(id)');
  ensureColumn('assets', 'code_serial', 'INTEGER');
  ensureColumn('assets', 'code_minted_at', 'TEXT');
  ensureColumn('assets', 'code_minted_by', 'INTEGER REFERENCES users(id)');
  // Two things cannot carry the same label. The index allows many assets
  // with no code yet, and exactly one holder of each code that exists.
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_assets_code ON assets(asset_code) '
    + 'WHERE asset_code IS NOT NULL');

  ensureColumn('patients', 'guardian_name', 'TEXT');
  ensureColumn('patients', 'guardian_relation', 'TEXT');

  /*
   * The code a doctor is known by on paper — SPC-MHD-002. It is the only thing
   * about a doctor that appears on a prescription or a report, so every doctor
   * needs one, and it must never change once it has been printed.
   */
  ensureColumn('doctor_profiles', 'doctor_code', 'TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_doctor_code ON doctor_profiles(doctor_code) '
    + 'WHERE doctor_code IS NOT NULL');
  backfillDoctorCodes();

  /*
   * How a billable item is filed on the cashier's screen.
   *
   * This is not the clinical category. A test's category says how its report
   * is laid out — an ultrasound reads as findings and an impression, a blood
   * test as numbers against a reference range — and that must not change to
   * suit a billing screen. The bill group says where the cashier looks for it:
   * "X-ray", "Blood tests", "Procedures & treatment". The two answer different
   * questions and are allowed to disagree.
   */
  /*
   * A discount the cashier gives on the whole bill, as against the per-line
   * discounts that `discount` already totals up. It needs its own column
   * because recalc derives `discount` from the lines every time it runs, and
   * would wipe out anything written there by hand.
   */
  /*
   * What a pharmacy item is filed under on the shelf, and what it comes in.
   * "Analgesics", "Emergency / Crash-cart" — the headings the clinic's own
   * stock list uses, so the register reads the way the pharmacist thinks.
   */
  // A line's share of a discount given on the whole pharmacy bill. It is kept
  // per line because the GST on that line is charged on the discounted value,
  // and the invoice has to be able to show its working.
  ensureColumn('pharmacy_sale_items', 'discount', 'REAL NOT NULL DEFAULT 0');

  /*
   * The patient's Aadhaar. Kept apart from the generic photo-ID fields because
   * it is the number every other record in India is matched on, it has a check
   * digit worth validating, and what may be shown of it is not a matter of
   * taste — see the masking on anything that gets printed.
   */
  ensureColumn('patients', 'aadhaar_number', 'TEXT');

  ensureColumn('drugs', 'category', 'TEXT');
  ensureColumn('drugs', 'pack_size', 'TEXT');

  ensureColumn('invoices', 'bill_discount', 'REAL NOT NULL DEFAULT 0');
  ensureColumn('invoices', 'bill_discount_reason', 'TEXT');

  ensureColumn('services', 'bill_group', 'TEXT');
  ensureColumn('lab_tests', 'bill_group', 'TEXT');
  /*
   * A panel's own analytes. A component is reported, not sold: it stays off
   * the charge board and the order list until the clinic gives it a rate, at
   * which point it is a test the clinic offers on its own.
   */
  /*
   * A reading that was completed or corrected after it was first taken. The
   * original recorder still owns the reading; these say somebody came back to
   * it, and when.
   */
  ensureColumn('vitals', 'amended_at', 'TEXT');
  ensureColumn('vitals', 'amended_by', 'INTEGER');
  // The same for a prescription a doctor went back and corrected.
  ensureColumn('prescription_sheets', 'amended_at', 'TEXT');
  ensureColumn('prescription_sheets', 'amended_by', 'INTEGER');

  /*
   * The counter gate on a diagnostic order, for databases made before it.
   *
   * Orders already on the books were placed under the old rule, where the
   * bench started work and the bill was assembled at check-out. Holding them
   * at a counter that never asked for the money would strand real patients
   * mid-test, so everything that already exists is let through once, on the
   * day the column appears. The gate applies to what is ordered from here on.
   */
  ensureColumn('lab_orders', 'billing_status', "TEXT NOT NULL DEFAULT 'pending'");
  ensureColumn('lab_orders', 'invoice_id', 'INTEGER REFERENCES invoices(id)');
  ensureColumn('lab_orders', 'released_by', 'INTEGER REFERENCES users(id)');
  ensureColumn('lab_orders', 'release_note', 'TEXT');
  if (ensureColumn('lab_orders', 'released_at', 'TEXT')) {
    const grandfathered = db.prepare(
      `UPDATE lab_orders
          SET released_at = COALESCE(ordered_at, datetime('now')),
              billing_status = 'waived',
              release_note = 'Ordered before diagnostics were billed up front'
        WHERE released_at IS NULL`
    ).run().changes;
    if (grandfathered) console.log(`[migrate] ${grandfathered} existing diagnostic order(s) let through the new counter gate.`);
  }
  ensureColumn('drugs', 'unit_rate', 'REAL NOT NULL DEFAULT 0');

  /*
   * Visits left standing in the screening lane, which no longer exists.
   *
   * It was entered on arrival whenever a patient was uninsured, and it is gone
   * — anybody still in it is waiting at a door that has been taken off its
   * hinges. They move to `checked_in`, which with the consultation fee still
   * uncollected is exactly where the new flow puts a patient the front desk
   * has finished with: at the cashier. Only open visits; a closed one is
   * history and keeps the lane it actually went through.
   */
  const stranded = db.prepare(
    "UPDATE visits SET status = 'checked_in' WHERE status = 'financial_screening'"
  ).run().changes;
  if (stranded) {
    console.log(`[migrate] ${stranded} visit(s) moved out of the retired screening lane to the cashier.`);
  }
  /*
   * When a password was last set, and by whom. Not the password — that is a
   * one-way hash and must stay one — but enough for an administrator to see
   * at a glance whose sign-in has never been set up, and when each was last
   * handed out.
   */
  /*
   * Letting an owner exist on a database created before the role did.
   *
   * `role` carries a CHECK constraint, and SQLite cannot alter one — the table
   * has to be rebuilt. That is worth doing carefully here, because fifty-odd
   * tables point at users(id): a patient's visits, a doctor's consultations,
   * every receipt. So the rebuild runs inside one transaction with foreign
   * keys suspended, and ends with a foreign_key_check that rolls the whole
   * thing back if a single reference failed to survive. Either the table comes
   * out whole or the database is exactly as it was.
   *
   * It runs once: after the first pass the constraint names 'owner' and the
   * guard below sees it and does nothing.
   */
  const usersSql = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'"
  ).get();
  /*
   * The store keeper's role is added the same way, and for the same reason:
   * the role list is a CHECK constraint, and SQLite can only change one by
   * rebuilding the table. Both are handled in one pass, so a database from
   * before either existed comes forward in a single rewrite.
   */
  const missingRole = usersSql && (!/'owner'/.test(usersSql.sql) || !/'store'/.test(usersSql.sql));
  if (missingRole) {
    const columns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    const rebuilt = usersSql.sql
      .replace(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?["`]?users["`]?/i, 'CREATE TABLE users_rebuild')
      .replace("role IN\n                   ('admin'", "role IN\n                   ('owner','admin'")
      .replace("role IN ('admin'", "role IN ('owner','admin'")
      .replace("'ward')", "'ward','store')");

    if (!/'owner'/.test(rebuilt) || !/'store'/.test(rebuilt)) {
      console.error('[migrate] could not extend the role list — users table left untouched.');
    } else {
      const wasOn = db.pragma('foreign_keys', { simple: true });
      db.pragma('foreign_keys = OFF');
      try {
        db.exec('BEGIN');
        db.exec(rebuilt);
        const cols = columns.map((c) => `"${c}"`).join(', ');
        db.exec(`INSERT INTO users_rebuild (${cols}) SELECT ${cols} FROM users`);
        db.exec('DROP TABLE users');
        db.exec('ALTER TABLE users_rebuild RENAME TO users');
        const broken = db.pragma('foreign_key_check');
        if (broken.length) throw new Error(`${broken.length} reference(s) would be orphaned`);
        db.exec('COMMIT');
        console.log('[migrate] users table rebuilt — the owner and store roles are now allowed.');
      } catch (err) {
        try { db.exec('ROLLBACK'); } catch { /* already rolled back */ }
        console.error('[migrate] role migration failed, nothing changed:', err.message);
      } finally {
        if (wasOn) db.pragma('foreign_keys = ON');
      }
    }
  }

  /*
   * The clinic's own service directory, on the rows it prices.
   *
   * Everything a patient can be charged for now carries the line it came
   * from on the board the clinic drew up: its code, the department it
   * belongs to, the section and sub-group it is filed under, the unit it
   * is charged by, and who performs it. That is what makes the bill and
   * the board say the same thing.
   */
  for (const table of ['services', 'lab_tests']) {
    ensureColumn(table, 'directory_code', 'TEXT');
    ensureColumn(table, 'department_code', 'TEXT');
    ensureColumn(table, 'department_name', 'TEXT');
    ensureColumn(table, 'section', 'TEXT');
    ensureColumn(table, 'sub_group', 'TEXT');
    ensureColumn(table, 'uom', 'TEXT');
    ensureColumn(table, 'performed_by', 'TEXT');
    ensureColumn(table, 'directory_note', 'TEXT');
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_dircode ON ${table}(directory_code)`);
    /*
     * When somebody last said what this costs — and therefore whether
     * anybody ever has.
     *
     * `price` cannot be null (bills, reports and twenty queries read it as
     * a number), so an unpriced item has always looked exactly like a free
     * one: zero. That was tolerable while every item shipped with a
     * starting figure. It is not tolerable now that the clinic has handed
     * over four hundred lines to price itself — a line nobody has reached
     * yet would go on a bill as nothing at all, silently, and the clinic
     * would find out at the month end.
     *
     * So the fact is recorded separately: null here means no rate has been
     * set, whatever `price` says, and the counter refuses the line rather
     * than charging zero for it.
     */
    ensureColumn(table, 'rate_set_at', 'TEXT');
    ensureColumn(table, 'rate_set_by', 'INTEGER REFERENCES users(id)');
  }

  /*
   * Everything already priced counts as priced.
   *
   * Run once. The items that were here before this column existed were
   * shipped with starting figures and some have been corrected by the
   * clinic since; either way a rate above zero is a rate somebody is
   * charging today, and refusing it at the counter tomorrow morning
   * because of a new column would be this change breaking the clinic.
   */
  const RATED = 'services.rates_backfilled';
  if (!db.prepare('SELECT 1 FROM settings WHERE key = ?').get(RATED)) {
    for (const table of ['services', 'lab_tests']) {
      db.prepare(`UPDATE ${table} SET rate_set_at = datetime('now')
                   WHERE rate_set_at IS NULL AND price > 0`).run();
    }
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
      .run(RATED, new Date().toISOString());
  }

  /*
   * Who sent the patient for the test.
   *
   * Until now every diagnostic order came from a doctor in this building,
   * so the ordering doctor was the whole answer. A patient can now walk in
   * off the street and ask for a health package without seeing anybody —
   * reception registers them, the counter bills it, the bench runs it — and
   * that order has no doctor at all. "Self" is then the honest answer, and
   * an outside doctor's name is worth keeping because the report goes back
   * to them and because the clinic wants to know who refers to it.
   */
  ensureColumn('lab_orders', 'referred_by', "TEXT");
  ensureColumn('lab_orders', 'referrer_name', 'TEXT');

  /*
   * What a result looks like, and what the report has to say about it.
   *
   * Until now every test was treated as a number with a range, and the rate
   * card showed "not set" against the four hundred that are not: a chest
   * X-ray, a culture, a biopsy and a dengue card have no lower and upper
   * limit and never will. Reading all of those as gaps buried the ones that
   * really were gaps — the hundred-odd hormones and enzymes with no
   * interval against them, which is where a wrong result goes unflagged.
   *
   *   numeric      a figure, flagged against an interval
   *   qualitative  reactive / non-reactive, positive / negative, a titre
   *   descriptive  findings in words: imaging, histopathology, a smear
   *
   * The rest is what a laboratory report carries beyond the figure itself,
   * and what the clinic's own reports were missing against the reports its
   * patients bring in from elsewhere: which discipline the test belongs to,
   * how it was measured, what the result means, and what a low or a high
   * one suggests.
   */
  ensureColumn('lab_tests', 'result_kind', "TEXT NOT NULL DEFAULT 'numeric'");
  ensureColumn('lab_tests', 'discipline', 'TEXT');
  ensureColumn('lab_tests', 'method', 'TEXT');
  ensureColumn('lab_tests', 'interpretation', 'TEXT');
  ensureColumn('lab_tests', 'low_note', 'TEXT');
  ensureColumn('lab_tests', 'high_note', 'TEXT');
  /*
   * Who last checked the interval and when — the record NABH asks for.
   * A laboratory verifies the intervals it reports against its own
   * analysers and methods and has the pathologist in charge authorise
   * them; the figures this system ships are a starting point, and the
   * difference between "shipped" and "ours" has to be visible.
   */
  ensureColumn('lab_tests', 'ref_verified_at', 'TEXT');
  ensureColumn('lab_tests', 'ref_verified_by', 'INTEGER REFERENCES users(id)');

  /*
   * The cash book's own headings, as rows rather than a list in the code.
   *
   * They were a fixed array, which meant that the day somebody wanted to
   * record what the pantry cost there was nowhere to put it and it went in
   * as "other expense" — where it stayed, invisible, along with everything
   * else nobody had thought of in advance. A clinic knows its own costs
   * better than this system does, so the desk adds a heading when it needs
   * one and the heading is there for everybody from then on.
   *
   * A code is kept beside the name because the name is the clinic's to
   * reword and the reports have to survive it being reworded.
   */
  db.exec(`CREATE TABLE IF NOT EXISTS cash_categories (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    direction  TEXT NOT NULL CHECK (direction IN ('in', 'out')),
    name       TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active     INTEGER NOT NULL DEFAULT 1,
    added_by   INTEGER REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (direction, name)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_cash_categories_dir
             ON cash_categories(direction, active, sort_order)`);

  ensureColumn('users', 'password_set_at', 'TEXT');
  ensureColumn('users', 'password_set_by', 'INTEGER REFERENCES users(id)');
  ensureColumn('lab_tests', 'component_of', 'TEXT');
  ensureColumn('lab_tests', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');
  /*
   * A panel ordered as one line is reported as many. A Complete Blood Count is
   * twenty-three parameters, each with its own unit and its own range, and the
   * bench needs a box for each of them rather than one box for the lot. The
   * panel's own row stays — it is what was ordered and what is charged — and
   * its parameters hang off it.
   */
  ensureColumn('lab_order_items', 'parent_item_id', 'INTEGER REFERENCES lab_order_items(id)');
  ensureColumn('lab_order_items', 'sort_order', 'INTEGER NOT NULL DEFAULT 0');
  /*
   * What a health-check package contains. A package is one line on the bill
   * and a morning's work for the laboratory, and this is the list that turns
   * the first into the second when one is ordered.
   */
  db.exec(`CREATE TABLE IF NOT EXISTS lab_package_items (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    package_code TEXT NOT NULL,
    test_code    TEXT NOT NULL,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    UNIQUE (package_code, test_code)
  )`);
  backfillBillGroups();

  /*
   * How long a machine is expected to earn its keep, for the depreciation
   * line in the owner's monthly comparison. Per asset rather than per
   * category because a category default is a guess and the invoice in the
   * clinic's file is not; where it is left blank the owner's report falls
   * back to a default by category and says which assets it had to guess for.
   */
  ensureColumn('assets', 'life_years', 'INTEGER');

  /*
   * Why a pack left the shelf without being sold.
   *
   * The ledger could say "expiry" and nothing else, so a crushed box, a
   * vial dropped on the floor and a strip that went out of date were all
   * one line. The stock reconciliation has to tell them apart — expiry is
   * a buying mistake, damage is a handling one, and they are fixed by
   * different people.
   */
  /*
   * A person taken out of the records by the owner.
   *
   * The row stays: a consultation, a prescription and a bill all point at
   * it, and those are the clinic's history, not the person's property. What
   * goes is everything that says who they were — the name, the contact
   * details, the signature, the way in. What is left is the staff code the
   * documents were printed with, which identifies the work without naming
   * the worker, and that is the posture every printed sheet here already
   * takes: a doctor's code, never their name.
   */
  ensureColumn('users', 'erased_at', 'TEXT');
  ensureColumn('users', 'erased_by', 'INTEGER REFERENCES users(id)');
  ensureColumn('users', 'erase_reason', 'TEXT');

  ensureColumn('stock_ledger', 'reason', 'TEXT');
  /*
   * What the supplier credited for a pack sent back. Kept beside the stock
   * movement because a return the clinic was never credited for is the one
   * worth chasing, and it is invisible if only the quantity is recorded.
   */
  ensureColumn('stock_ledger', 'credit_amount', 'REAL');

  // Medicaments sit under HSN 3004 unless the formulary says otherwise; a GST
  // invoice must show a code, so nothing is left without one.
  db.exec("UPDATE drugs SET hsn = '3004' WHERE hsn IS NULL OR hsn = ''");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_drugs_barcode ON drugs(barcode) WHERE barcode IS NOT NULL');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_batches_barcode ON drug_batches(barcode) WHERE barcode IS NOT NULL');
  return db;
}

/**
 * Give every catalogue item a bill group, without ever overwriting one that
 * has been set. An item added before this existed is filed from what we can
 * tell about it: its clinical category, and for imaging the name, because
 * "radiology" covers both the X-ray room and the ultrasound room and a cashier
 * looking for one does not want to wade through the other.
 */
/*
 * Reference bounds for the tests whose range is written out rather than
 * numbered.
 *
 * A good part of the catalogue publishes the clinical cut-off — "< 150 normal
 * · 150-199 borderline high" for triglycerides, "> 90" for eGFR — because that
 * is how the guideline states it and how the report should print it. It stayed
 * as text and no low or high was ever set, and the flagging compares numbers.
 * So every one of those results came back normal: an LDL of 250 printed with a
 * green "Normal" against it, which is worse than printing no flag at all.
 *
 * The text is left exactly as it is, since it is what the report prints and it
 * says more than a pair of numbers can. Only the bounds are filled in, and
 * only where they were empty, so anything the clinic has set stands. Run once
 * and remembered, so a bound a pathologist later clears stays cleared.
 *
 * Called at the end of the catalogue sync rather than alongside the other
 * migrations: on a fresh database those run before anything has been seeded,
 * so there would be no tests to read and the "already done" mark would be
 * written against an empty table — the bounds would never be filled at all.
 */
function deriveReferenceBounds() {
  const KEY = 'lab.ref_bounds_derived';
  if (db.prepare('SELECT 1 FROM settings WHERE key = ?').get(KEY)) return;

  const { parse } = require('../lib/refrange');
  const rows = db.prepare(
    `SELECT id, code, ref_text FROM lab_tests
      WHERE ref_low IS NULL AND ref_high IS NULL AND ref_text IS NOT NULL AND ref_text <> ''`
  ).all();

  const set = db.prepare('UPDATE lab_tests SET ref_low = ?, ref_high = ? WHERE id = ?');
  let filled = 0;
  for (const t of rows) {
    const { low, high } = parse(t.ref_text);
    if (low === null && high === null) continue;
    // A floor at or above the ceiling is a range read wrongly; leave it alone
    // rather than flag every result against nonsense.
    if (low !== null && high !== null && low >= high) continue;
    set.run(low, high, t.id);
    filled += 1;
  }

  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    .run(KEY, new Date().toISOString());
  if (filled) {
    console.log(`[migrate] ${filled} test(s) can now flag a result — bounds read from the range already published against them.`);
  }
}

function backfillBillGroups() {
  const set = (table, group, where, params = []) =>
    db.prepare(`UPDATE ${table} SET bill_group = ? WHERE (bill_group IS NULL OR bill_group = '') AND ${where}`)
      .run(group, ...params);

  set('services', 'Consultation', "category = 'consultation'");
  set('services', 'Procedures & treatment', "category IN ('procedure','treatment')");
  set('services', 'Nursing & ward', "category IN ('nursing','ward','room')");
  set('services', 'Ambulance & other', '1 = 1');

  set('lab_tests', 'ECG & heart', "category = 'cardiology'");
  set('lab_tests', 'Ultrasound & Doppler',
    "category = 'radiology' AND (name LIKE '%ltrasound%' OR name LIKE '%USG%' OR name LIKE '%oppler%')");
  set('lab_tests', 'X-ray', "category = 'radiology'");
  set('lab_tests', 'Urine & stool',
    "category = 'lab' AND (name LIKE '%Urine%' OR name LIKE '%Stool%' OR sample_type LIKE '%Urine%' OR sample_type LIKE '%Stool%')");
  set('lab_tests', 'Blood tests', '1 = 1');
}

/** Wrap a function in a transaction. */
function tx(fn) {
  return db.transaction(fn);
}

// Apply the schema on first load. Every statement is IF NOT EXISTS, so this is
// idempotent and removes any module-ordering hazard around prepared statements.
migrate();

module.exports = {
  db, migrate, tx, ensureColumn, backfillDoctorCodes, backfillBillGroups,
  deriveReferenceBounds,
};
