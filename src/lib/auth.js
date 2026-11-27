'use strict';
const crypto = require('crypto');
const { db } = require('../db');
const config = require('../config');
const { unauthorized, forbidden } = require('./http');

// ------------------------------------------------------------------ passwords
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
  if (!stored) return false;
  const [scheme, salt, expected] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !expected) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const a = Buffer.from(derived, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ------------------------------------------------------------------- sessions
/**
 * A session belongs to a person AND to a branch.
 *
 * Which branch somebody is standing in decides what they see and what
 * their work is stamped with, so it is part of being signed in rather than
 * a preference remembered somewhere. Null while the person has not chosen
 * yet, which is the state the branch picker exists to resolve.
 */
function createSession(userId, branchId = null) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + config.session.ttlHours * 3600_000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, branch_id, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, branchId || null, expires);
  return { token, expiresAt: expires };
}

/** Move this session to another branch, once it is known to be allowed. */
function setSessionBranch(token, branchId) {
  db.prepare('UPDATE sessions SET branch_id = ? WHERE token = ?').run(branchId || null, token);
}

function destroySession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

function purgeExpiredSessions() {
  db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
}

function userForToken(token) {
  if (!token) return null;
  const row = db.prepare(
    `SELECT u.id, u.staff_code, u.name, u.email, u.role, u.department_id, u.active,
            u.branch_id AS home_branch_id, s.branch_id, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > datetime('now')`
  ).get(token);
  if (!row || !row.active) return null;
  return row;
}

// ------------------------------------------------------------------ middleware
function readToken(req) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  const cookie = req.headers.cookie || '';
  const match = cookie.split(';').map((c) => c.trim())
    .find((c) => c.startsWith(config.session.cookieName + '='));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : null;
}

/** Attaches req.user when a valid session exists; does not reject. */
function attachUser(req, _res, next) {
  req.sessionToken = readToken(req);
  req.user = userForToken(req.sessionToken);
  /*
   * The branch this request is happening in, on the request itself.
   *
   * Everything written during it is stamped with this, and the operational
   * screens are scoped to it. It is read from the session rather than from
   * the user's record, because staff move between branches and what
   * matters is where they are standing now.
   */
  req.branchId = req.user ? (req.user.branch_id || null) : null;
  /*
   * Hand the branch to the database for the duration of this request, so
   * that anything inserted during it is stamped without every insert site
   * having to remember. See the triggers in src/db/index.js.
   */
  db.prepare('INSERT OR REPLACE INTO request_context (key, value) VALUES (?, ?)')
    .run('branch_id', req.branchId === null ? null : String(req.branchId));
  next();
}

/** Rejects unauthenticated requests. */
function requireAuth(req, _res, next) {
  // Allow TV display PIN verification, queue display, and slide images without staff login
  if (req.path === '/queue/display' || req.path === '/queue/display/verify-pin' || /^\/queue\/slides\/\d+\/image$/.test(req.path)) {
    return next();
  }
  if (!req.user) return next(unauthorized());
  next();
}

/*
 * The two roles that pass every gate.
 *
 * Admin, because a single admin account can operate every desk, which matters
 * for a small polyclinic running short-staffed shifts. Owner, because the
 * clinic belongs to them: there is no screen in it they are not entitled to,
 * and they are the one who decides what everybody else may see.
 */
const FULL_ACCESS = ['owner', 'admin'];
const hasFullAccess = (user) => Boolean(user) && FULL_ACCESS.includes(user.role);

/**
 * The owner, and nobody standing in for them.
 *
 * Deliberately not requireRole('owner'), because that lets an administrator
 * through — admin bypasses every role gate, which is right for running a
 * desk and wrong for this. What the owner sets here includes what the
 * administrator is shown, so an administrator who could edit it could simply
 * switch their own screens back on, and the setting would mean nothing.
 */
function requireOwner(req, _res, next) {
  if (!req.user) return next(unauthorized());
  if (req.user.role === 'owner') return next();
  next(forbidden('Only the owner can change this.'));
}

/** Role gate. Owner and admin always pass. */
function requireRole(...roles) {
  const allowed = new Set(roles.flat());
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (hasFullAccess(req.user) || allowed.has(req.user.role)) return next();
    next(forbidden(`This action is restricted to: ${[...allowed].join(', ')}`));
  };
}

// ------------------------------------------------------------ password rules
/** Rejects passwords that would not survive a determined guess. */
function passwordProblems(password) {
  const value = String(password || '');
  const problems = [];
  if (value.length < 8) problems.push('be at least 8 characters long');
  if (!/[A-Za-z]/.test(value)) problems.push('contain a letter');
  if (!/[0-9]/.test(value)) problems.push('contain a number');
  if (/^[0-9]+$/.test(value)) problems.push('not be only numbers');
  const common = ['password', '12345678', 'samiha@123', 'qwerty123', 'admin123', 'welcome1'];
  if (common.includes(value.toLowerCase())) problems.push('not be a commonly used password');
  return problems;
}

// ------------------------------------------------------------- reset tokens
/** Only the hash is stored; the raw token exists solely in the emailed link. */
function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function createResetToken(userId, { requestedBy = null, ip = null, ttlMinutes = 30 } = {}) {
  // One live token per account — issuing a new link invalidates the old one.
  db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE user_id = ? AND used_at IS NULL")
    .run(userId);
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();
  db.prepare(
    'INSERT INTO password_resets (user_id, token_hash, requested_by, ip, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, hashToken(token), requestedBy, ip, expiresAt);
  return { token, expiresAt };
}

/** Returns the user for a live token, or null. Does not consume it. */
function userForResetToken(token) {
  if (!token) return null;
  const row = db.prepare(
    `SELECT r.id AS reset_id, u.id, u.name, u.email, u.staff_code, u.role, u.active
       FROM password_resets r JOIN users u ON u.id = r.user_id
      WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > datetime('now')`
  ).get(hashToken(token));
  if (!row || !row.active) return null;
  return row;
}

function consumeResetToken(resetId) {
  db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(resetId);
}

function purgeExpiredResets() {
  db.prepare("DELETE FROM password_resets WHERE expires_at < datetime('now', '-7 days')").run();
}

/*
 * Who may see rupees, anywhere in the system.
 *
 * A clinic is read by everybody in it — the technician at the bench, the nurse
 * at the station, the desk that books the appointment — and what a patient
 * owes is not their work. Money belongs to the people who handle it: the
 * cashier who takes it, the counsellor who decides what to waive, and the
 * administrator who answers for both.
 *
 * One list, exported once, so a screen and its endpoint cannot disagree about
 * who is allowed to see a figure.
 */
const MONEY_ROLES = ['owner', 'admin', 'cashier', 'counselor'];
const seesMoney = (user) => Boolean(user) && MONEY_ROLES.includes(user.role);

/*
 * Who may see a price.
 *
 * Wider than the money desks, because a price is not the same as the clinic's
 * takings: the pharmacist reads an MRP off every pack, the ward needs the
 * running total before a discharge, and the front desk is asked what a
 * consultation costs a dozen times a day.
 *
 * The nurse station is on the list because it books beds and posts ward
 * charges alongside the front desk, and cannot do either blind.
 *
 * Not the prescribing roles. A doctor decides what a patient needs and the
 * lab carries it out; what any of it costs belongs to the desk that collects
 * it, and a rate on the screen while a treatment is being chosen is a thumb
 * on that scale.
 */
const PRICE_ROLES = ['owner', 'admin', 'cashier', 'counselor', 'pharmacy', 'pharmacy_sales', 'ward', 'nurse', 'reception'];
const seesPrices = (user) => Boolean(user) && PRICE_ROLES.includes(user.role);

module.exports = {
  FULL_ACCESS, hasFullAccess,
  MONEY_ROLES, seesMoney, PRICE_ROLES, seesPrices,
  hashPassword, verifyPassword, passwordProblems,
  createResetToken, userForResetToken, consumeResetToken, purgeExpiredResets, hashToken,
  createSession, setSessionBranch, destroySession, purgeExpiredSessions, userForToken,
  attachUser, requireAuth, requireRole, requireOwner, readToken,
};
