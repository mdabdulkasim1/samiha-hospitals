'use strict';
/**
 * The clinic's own money: what it spends, and what it takes in that no patient
 * was billed for.
 *
 * Two jobs, and deliberately two different sets of people.
 *
 * Writing the book down is the cashier's, the counsellor's and the
 * administrator's. Somebody has to enter the rent, the salaries, the
 * electricity bill and the cash paid to a supplier at the door, and the person
 * who handles the money is usually the person who knows what left the drawer.
 *
 * Reading the book as a whole is not. The overview — day by day, week by week,
 * what came in against what went out, which category is eating the month — is
 * the administrator's and the financial counsellor's, because that is the
 * picture a clinic is run from, and it answers questions ("can we afford
 * this", "are we losing money") that are not a counter's to be handed.
 *
 * The split is enforced here, on the server, not by leaving a chart off a
 * screen: the summary endpoint refuses the cashier outright.
 */
const express = require('express');
const config = require('../config');
const { db } = require('../db');
const { wrap, notFound, badRequest, conflict } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { required, str, int, money, oneOf, paging } = require('../lib/validate');
const { generate } = require('../lib/ids');
const audit = require('../lib/audit');
const branches = require('../services/branches');

const router = express.Router();

/** Who may write the book down. */
const entryRoles = requireRole('cashier', 'counselor');
/** Who may read it as a whole. */
const overviewRoles = requireRole('cashier', 'counselor');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/*
 * The headings a clinic's money actually falls under.
 *
 * A fixed list rather than a free-text box, because the whole point of the
 * overview is to total by heading, and "Electricity", "electricity bill" and
 * "EB" typed on three different days are three headings that add up to
 * nothing. "Other" is there so that nothing has to be forced into a box it
 * does not fit, and a note explains the one-off.
 */
const CATEGORIES = {
  out: [
    'Salaries & wages',
    'Doctor fees & honorarium',
    'Rent',
    'Electricity & water',
    'Medicines & consumables',
    'Lab reagents & kits',
    // What is used on a patient in the clinic, as against what the pharmacy
    // sells: a dressing and a cannula are a cost of treating somebody, and
    // were previously typed as "other expense" and lost among the overheads.
    'Treatment consumables',
    'Radiology & ECG supplies',
    'Home collection costs',
    'Equipment purchase',
    'Equipment maintenance',
    // The three headings a clinic only spends under once, while it is being
    // built. Kept apart from the running costs because an owner comparing
    // months needs the fit-out out of the way to see them.
    'Building & fit-out',
    'Furniture & IT hardware',
    'Pre-opening & inauguration',
    'Housekeeping & security',
    'Waste disposal',
    'Ambulance & transport',
    'Printing & stationery',
    'Telephone & internet',
    'Software & subscriptions',
    'Marketing & camps',
    'Travel & conveyance',
    'Professional & audit fees',
    'Licences, taxes & insurance',
    'Bank & payment charges',
    'Bank charges & interest',
    'Loan repayment',
    // Money out against something still owned or still owed, which is not a
    // cost of the month however much it feels like one on the day.
    'Deposit or advance paid',
    'Refund to patient',
    'Other expense',
  ],
  in: [
    'Other clinical income',
    'Health camp collection',
    'Rent received',
    'Interest received',
    'Grant or donation',
    'Owner capital introduced',
    'Insurance or TPA settlement',
    'Sale of scrap or asset',
    'Other income',
  ],
};

/*
 * The headings a clinic actually spends under, which the shipped list did
 * not cover. The pantry is the one that prompted this — a real, weekly,
 * entirely ordinary cost with nowhere to put it — and the rest are the
 * others in the same position.
 */
const ADDED = {
  out: [
    'Pantry & refreshments',
    'Staff welfare & uniforms',
    'Patient refreshments',
    'Repairs & minor works',
    'Linen & laundry',
    'Pest control',
    'Generator & fuel',
    'Water & drinking water cans',
    'Gas & oxygen refills',
    'Courier & postage',
    'Festival & staff bonus',
    'Training & conference',
    'Legal & statutory filing',
    'Advance to staff',
    'Petty cash — general',
  ],
  in: [
    'Pantry & canteen collection',
    'Ambulance collection',
    'Certificate & record fees',
    'Room rent collection',
    'Corporate or company settlement',
  ],
};

let categoriesTableReady = false;
function ensureCategoriesTable() {
  if (categoriesTableReady) return;
  if (config.dbEngine === 'mysql') {
    db.exec(`CREATE TABLE IF NOT EXISTS \`cash_categories\` (
      \`id\` INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      \`direction\` VARCHAR(16) NOT NULL,
      \`name\` VARCHAR(120) NOT NULL,
      \`sort_order\` INT NOT NULL DEFAULT 0,
      \`active\` TINYINT NOT NULL DEFAULT 1,
      \`added_by\` INT NULL,
      \`created_at\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY \`uq_cash_cat_dir_name\` (\`direction\`, \`name\`),
      KEY \`idx_cash_categories_dir\` (\`direction\`, \`active\`, \`sort_order\`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  categoriesTableReady = true;
}

/**
 * The headings, as rows.
 *
 * Seeded once from the two lists above, and from then on the clinic's.
 * Nothing here ever removes or renames a heading somebody has used — a
 * cash book whose headings move under it cannot be compared with last
 * month, which is most of what a cash book is for.
 */
function seedCategories() {
  ensureCategoriesTable();
  const have = db.prepare('SELECT COUNT(*) AS c FROM cash_categories').get().c;
  const insert = db.prepare(
    `INSERT OR IGNORE INTO cash_categories (direction, name, sort_order) VALUES (?, ?, ?)`);
  const write = db.transaction(() => {
    for (const direction of ['out', 'in']) {
      const names = [...CATEGORIES[direction], ...(ADDED[direction] || [])];
      names.forEach((name, i) => insert.run(direction, name, i));
    }
  });
  write();
  return db.prepare('SELECT COUNT(*) AS c FROM cash_categories').get().c - have;
}

const headings = (direction) => db.prepare(
  `SELECT name FROM cash_categories WHERE direction = ? AND active = 1
    ORDER BY sort_order, name`).all(direction).map((r) => r.name);

const MODES = ['cash', 'card', 'upi', 'netbanking', 'cheque', 'other'];

const SELECT = `
  SELECT c.*, u.name AS entered_by_name, v.name AS voided_by_name, s.name AS supplier_name
    FROM cash_book c
    LEFT JOIN users u ON u.id = c.created_by
    LEFT JOIN users v ON v.id = c.voided_by
    LEFT JOIN suppliers s ON s.id = c.supplier_id`;

const one = (id) => db.prepare(`${SELECT} WHERE c.id = ?`).get(id);

/** The headings and payment modes the entry form offers. */
router.get('/categories', entryRoles, wrap((req, res) => {
  seedCategories();
  res.json({ categories: { out: headings('out'), in: headings('in') }, modes: MODES });
}));

/**
 * Adding a heading, at the desk, in the middle of recording something.
 *
 * The cashier is the person who knows what the money was for, and the
 * moment they know it is the moment they are holding the bill. Sending
 * them to find an administrator means the entry goes under "other
 * expense" instead, and "other expense" is where a clinic's costs go to
 * become invisible.
 *
 * The one guard is against the same heading arriving three times in three
 * spellings, which would be worse than having none: a name that already
 * exists, however it was capitalised, returns the one that is there.
 */
router.post('/categories', entryRoles, wrap((req, res) => {
  seedCategories();
  const direction = oneOf(req.body.direction, ['in', 'out'], 'direction') || 'out';
  const name = str(req.body.name, '').replace(/\s+/g, ' ').trim();
  if (name.length < 2) throw badRequest('Give the heading a name.');
  if (name.length > 60) throw badRequest('Keep the heading short — under sixty characters.');

  const existing = db.prepare(
    `SELECT name, active FROM cash_categories
      WHERE direction = ? AND LOWER(name) = LOWER(?)`).get(direction, name);
  if (existing) {
    // Already there, perhaps switched off. Bring it back rather than
    // making a second one beside it.
    if (!existing.active) {
      db.prepare(`UPDATE cash_categories SET active = 1
                   WHERE direction = ? AND LOWER(name) = LOWER(?)`).run(direction, name);
    }
    return res.json({ name: existing.name, existed: true,
      categories: { out: headings('out'), in: headings('in') } });
  }

  const next = db.prepare(
    'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM cash_categories WHERE direction = ?')
    .get(direction).n;
  db.prepare(
    'INSERT INTO cash_categories (direction, name, sort_order, added_by) VALUES (?, ?, ?, ?)')
    .run(direction, name, next, req.user.id);
  audit.log(req, 'create', 'cash_category', null, { direction, name });
  return res.status(201).json({ name, existed: false,
    categories: { out: headings('out'), in: headings('in') } });
}));

// ------------------------------------------------------------- the cash book
router.get('/entries', entryRoles, wrap((req, res) => {
  const from = str(req.query.from) || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const to = str(req.query.to) || today();
  const direction = oneOf(req.query.direction, ['in', 'out'], 'direction');
  const category = str(req.query.category);
  const q = str(req.query.q, '');
  const { limit, offset, page } = paging(req.query, 50);

  /*
   * The book is the branch's book. Somebody at the counter in one place has
   * no business reading the other place's payments, and the owner comparing
   * the two asks for one at a time.
   */
  const scope = branches.scope(req);
  const clauses = ['date(c.entry_date) BETWEEN date(?) AND date(?)'];
  const params = [from, to];
  if (scope.branchId) clauses.push(`c.branch_id = ${Number(scope.branchId)}`);
  if (direction) { clauses.push('c.direction = ?'); params.push(direction); }
  if (category) { clauses.push('c.category = ?'); params.push(category); }
  if (q) {
    clauses.push(`(c.ref_no LIKE ? OR c.payee LIKE ? OR c.reference LIKE ? OR c.notes LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }
  const where = `WHERE ${clauses.join(' AND ')}`;

  const rows = db.prepare(
    `${SELECT} ${where} ORDER BY date(c.entry_date) DESC, c.id DESC LIMIT ? OFFSET ?`
  ).all(...params, limit, offset);

  // A voided line is shown struck through rather than hidden, and counts for
  // nothing — including in these totals.
  const totals = db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN c.direction = 'in' THEN c.amount END), 0) AS money_in,
            COALESCE(SUM(CASE WHEN c.direction = 'out' THEN c.amount END), 0) AS money_out,
            COUNT(*) AS entries
       FROM cash_book c ${where} AND c.voided_at IS NULL`
  ).get(...params);

  res.json({
    from, to, page, limit, rows,
    branch: scope.branch || null,
    total: db.prepare(`SELECT COUNT(*) AS c FROM cash_book c ${where}`).get(...params).c,
    totals: { ...totals, net: round2(totals.money_in - totals.money_out) },
  });
}));

router.post('/entries', entryRoles, wrap((req, res) => {
  required(req.body, ['direction', 'category', 'amount']);
  const direction = oneOf(req.body.direction, ['in', 'out'], 'direction');
  const amount = money(req.body.amount);
  if (!(amount > 0)) throw badRequest('An amount has to be more than nothing.');

  const category = str(req.body.category);
  seedCategories();
  if (!headings(direction).includes(category)) {
    throw badRequest(`"${category}" is not one of the headings for money ${direction === 'in' ? 'in' : 'out'}.`,
      { categories: headings(direction) });
  }

  /*
   * A date is allowed to be in the past — a bill paid last Tuesday is entered
   * on Thursday and belongs to Tuesday — but never in the future. Money that
   * has not moved yet is not a cash book entry, and a figure dated forward
   * quietly distorts every total it lands in until that day arrives.
   */
  const entryDate = str(req.body.entryDate) || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) throw badRequest('Give the date as YYYY-MM-DD.');
  if (entryDate > today()) throw badRequest('A cash book entry cannot be dated in the future.');

  const refNo = generate('cashEntry');
  const info = db.prepare(
    `INSERT INTO cash_book (ref_no, direction, category, amount, entry_date, mode,
                            payee, reference, notes, supplier_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(refNo, direction, category, amount, entryDate,
        oneOf(req.body.mode, MODES, 'mode') || 'cash',
        str(req.body.payee), str(req.body.reference), str(req.body.notes),
        req.body.supplierId ? int(req.body.supplierId) : null, req.user.id);

  audit.log(req, 'cash_entry', 'cash_book', info.lastInsertRowid,
    { refNo, direction, category, amount, entryDate });
  res.status(201).json(one(info.lastInsertRowid));
}));

/** Correcting an entry — the figures and the headings, never who wrote it. */
router.patch('/entries/:id', entryRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM cash_book WHERE id = ?').get(id);
  if (!row) throw notFound('Cash book entry not found');
  if (row.voided_at) throw conflict('That entry has been voided. Enter a new one instead.');

  const direction = req.body.direction === undefined
    ? row.direction : oneOf(req.body.direction, ['in', 'out'], 'direction');
  const category = req.body.category === undefined ? row.category : str(req.body.category);
  seedCategories();
  // An entry keeps whatever heading it was filed under, even if the
  // clinic has since switched that heading off.
  if (category !== row.category && !headings(direction).includes(category)) {
    throw badRequest(`"${category}" is not one of the headings for money ${direction === 'in' ? 'in' : 'out'}.`);
  }
  const amount = req.body.amount === undefined ? row.amount : money(req.body.amount);
  if (!(amount > 0)) throw badRequest('An amount has to be more than nothing.');
  const entryDate = req.body.entryDate === undefined ? row.entry_date : str(req.body.entryDate);
  if (entryDate > today()) throw badRequest('A cash book entry cannot be dated in the future.');

  db.prepare(
    `UPDATE cash_book SET direction = ?, category = ?, amount = ?, entry_date = ?, mode = ?,
            payee = ?, reference = ?, notes = ?, supplier_id = ?
      WHERE id = ?`
  ).run(direction, category, amount, entryDate,
        req.body.mode === undefined ? row.mode : (oneOf(req.body.mode, MODES, 'mode') || row.mode),
        req.body.payee === undefined ? row.payee : str(req.body.payee),
        req.body.reference === undefined ? row.reference : str(req.body.reference),
        req.body.notes === undefined ? row.notes : str(req.body.notes),
        req.body.supplierId === undefined ? row.supplier_id
          : (req.body.supplierId ? int(req.body.supplierId) : null),
        id);

  // What it was before, so a correction can be read as a correction.
  audit.log(req, 'cash_entry_edit', 'cash_book', id, {
    refNo: row.ref_no,
    was: { direction: row.direction, category: row.category, amount: row.amount, date: row.entry_date },
    now: { direction, category, amount, date: entryDate },
  });
  res.json(one(id));
}));

/**
 * Voiding, which is the only way a line leaves the totals.
 *
 * Not deletion. A cash book that can lose a row cannot be reconciled against
 * anything, and "that one was a mistake" is itself a fact the clinic may need
 * to produce later — with the reason, and the name of whoever decided it.
 */
router.post('/entries/:id/void', entryRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM cash_book WHERE id = ?').get(id);
  if (!row) throw notFound('Cash book entry not found');
  if (row.voided_at) throw conflict('That entry is already voided.');
  const reason = str(req.body.reason);
  if (!reason) throw badRequest('Say why the entry is being voided.');

  db.prepare(
    "UPDATE cash_book SET voided_at = datetime('now'), voided_by = ?, void_reason = ? WHERE id = ?"
  ).run(req.user.id, reason, id);

  audit.log(req, 'cash_entry_void', 'cash_book', id,
    { refNo: row.ref_no, amount: row.amount, reason });
  res.json(one(id));
}));

// ---------------------------------------------------------------- the picture
/*
 * What the clinic took, against what it spent.
 *
 * Money in is counted from where it already sits rather than from anything
 * retyped here: `payments` is every rupee a billed patient handed over, and a
 * pharmacy counter sale is money taken without an invoice ever being raised,
 * so it is added separately and would otherwise be missed. Entries in the cash
 * book marked "in" are the rest — a camp collection, rent received, a grant —
 * and they are kept as their own line so it is always visible how much of the
 * month was clinical work and how much was not.
 */
const takingsBetween = (from, to, branchId = null) => ({
  billed: db.prepare(
    `SELECT COALESCE(SUM(amount), 0) AS s FROM payments
      WHERE date(paid_at) BETWEEN date(?) AND date(?)${branches.clause(branchId)}`
  ).get(from, to).s,
  counter: db.prepare(
    `SELECT COALESCE(SUM(paid_amount), 0) AS s FROM pharmacy_sales
      WHERE sale_type = 'counter' AND status != 'cancelled'
        AND date(created_at) BETWEEN date(?) AND date(?)${branches.clause(branchId)}`
  ).get(from, to).s,
});

/**
 * The day, the week it falls in, or the month — one label the whole series
 * sorts by, and the same expression wherever a figure is bucketed.
 *
 * Weeks start on Monday: a clinic's week runs Monday to Sunday, and a Sunday
 * OPD belongs to the week it finished rather than the one about to start.
 * A month is labelled by its first day, so every bucket is a real date and
 * the series sorts as text without a special case.
 */
const bucketExpr = (by, column) => {
  if (by === 'week') return `date(${column}, 'weekday 1', '-7 days')`;
  if (by === 'month') return `date(${column}, 'start of month')`;
  return `date(${column})`;
};

/** How far back each view looks when no dates are given. */
const DEFAULT_SPAN = { day: 29, week: 83, month: 364 };

/**
 * What the money that came in was for.
 *
 * The figure on the board is one number and the question behind it is
 * always the next one: how much of that was consultations, how much the
 * laboratory, how much the pharmacy counter. See src/services/income.js
 * for how a receipt that covered three different things is split.
 */
router.get('/income', overviewRoles, wrap((req, res) => {
  const to = str(req.query.to) || today();
  const from = str(req.query.from)
    || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const scope = branches.scope(req);
  const out = require('../services/income')
    .breakdown(from, to, { branchSql: branches.clause(scope.branchId) });
  res.json({ ...out, branch: scope.branch || null });
}));

router.get('/summary', overviewRoles, wrap((req, res) => {
  const by = oneOf(req.query.by, ['day', 'week', 'month'], 'by') || 'day';
  const to = str(req.query.to) || today();
  const from = str(req.query.from)
    || new Date(Date.now() - DEFAULT_SPAN[by] * 86400000).toISOString().slice(0, 10);

  /*
   * One branch at a time, the one the reader is signed in to, unless the
   * owner asks for the group. A daily income that silently mixed two
   * buildings would be the one number in the system nobody could act on.
   */
  const scope = branches.scope(req);
  const B = (alias) => branches.clause(scope.branchId, alias);

  const series = new Map();
  const at = (key) => {
    if (!series.has(key)) {
      series.set(key, { at: key, billed: 0, counter: 0, otherIncome: 0, expense: 0 });
    }
    return series.get(key);
  };

  for (const r of db.prepare(
    `SELECT ${bucketExpr(by, 'paid_at')} AS at, COALESCE(SUM(amount), 0) AS s
       FROM payments WHERE date(paid_at) BETWEEN date(?) AND date(?)${B()} GROUP BY at`
  ).all(from, to)) at(r.at).billed = round2(r.s);

  for (const r of db.prepare(
    `SELECT ${bucketExpr(by, 'created_at')} AS at, COALESCE(SUM(paid_amount), 0) AS s
       FROM pharmacy_sales
      WHERE sale_type = 'counter' AND status != 'cancelled'
        AND date(created_at) BETWEEN date(?) AND date(?)${B()} GROUP BY at`
  ).all(from, to)) at(r.at).counter = round2(r.s);

  for (const r of db.prepare(
    `SELECT ${bucketExpr(by, 'entry_date')} AS at, direction, COALESCE(SUM(amount), 0) AS s
       FROM cash_book
      WHERE voided_at IS NULL AND date(entry_date) BETWEEN date(?) AND date(?)${B()}
      GROUP BY at, direction`
  ).all(from, to)) {
    if (r.direction === 'in') at(r.at).otherIncome = round2(r.s);
    else at(r.at).expense = round2(r.s);
  }

  const points = [...series.values()]
    .map((p) => {
      const income = round2(p.billed + p.counter + p.otherIncome);
      return { ...p, income, net: round2(income - p.expense) };
    })
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));

  const takings = takingsBetween(from, to, scope.branchId);
  const spend = db.prepare(
    `SELECT category, COUNT(*) AS entries, COALESCE(SUM(amount), 0) AS amount
       FROM cash_book
      WHERE direction = 'out' AND voided_at IS NULL
        AND date(entry_date) BETWEEN date(?) AND date(?)${B()}
      GROUP BY category ORDER BY amount DESC`
  ).all(from, to);
  const otherIncome = db.prepare(
    `SELECT category, COUNT(*) AS entries, COALESCE(SUM(amount), 0) AS amount
       FROM cash_book
      WHERE direction = 'in' AND voided_at IS NULL
        AND date(entry_date) BETWEEN date(?) AND date(?)${B()}
      GROUP BY category ORDER BY amount DESC`
  ).all(from, to);

  const income = round2(takings.billed + takings.counter
    + otherIncome.reduce((t, r) => t + r.amount, 0));
  const expense = round2(spend.reduce((t, r) => t + r.amount, 0));

  res.json({
    from, to, by, points, spend, otherIncome,
    branch: scope.branch || null,
    branches: branches.forUser(req.user),
    totals: {
      billed: round2(takings.billed),
      counter: round2(takings.counter),
      otherIncome: round2(otherIncome.reduce((t, r) => t + r.amount, 0)),
      income,
      expense,
      net: round2(income - expense),
      // What is still owed is not cash flow, but it is the first thing anybody
      // asks when the net looks thin.
      outstanding: db.prepare(
        `SELECT COALESCE(SUM(balance), 0) AS s FROM invoices
          WHERE status IN ('unpaid','partial')${B()}`
      ).get().s,
    },
  });
}));

module.exports = router;
