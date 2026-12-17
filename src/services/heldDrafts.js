'use strict';
/**
 * Shared Hold & Reopen store for draft work across desks
 * (Diagnostics -> Record tests done, Billing -> Raise a bill).
 */
const { db } = require('../db');
const config = require('../config');
const { badRequest, notFound } = require('../lib/http');
const { str } = require('../lib/validate');

let ready = false;
function ensureTable() {
  if (ready) return;
  if (config.dbEngine === 'mysql') {
    db.exec(`CREATE TABLE IF NOT EXISTS held_drafts (
      id             INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      kind           VARCHAR(40) NOT NULL,
      hold_no        VARCHAR(100) NOT NULL UNIQUE,
      reference      VARCHAR(255) NOT NULL,
      patient_id     INT DEFAULT NULL,
      payload_json   TEXT NOT NULL,
      item_count     INT NOT NULL DEFAULT 0,
      total_estimate DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      branch_id      INT DEFAULT NULL,
      created_by     INT DEFAULT NULL,
      created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_held_drafts_kind_branch (kind, branch_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  } else {
    db.exec(`CREATE TABLE IF NOT EXISTS held_drafts (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      kind           TEXT NOT NULL,
      hold_no        TEXT NOT NULL UNIQUE,
      reference      TEXT NOT NULL,
      patient_id     INTEGER REFERENCES patients(id),
      payload_json   TEXT NOT NULL,
      item_count     INTEGER NOT NULL DEFAULT 0,
      total_estimate REAL NOT NULL DEFAULT 0,
      branch_id      INTEGER REFERENCES branches(id),
      created_by     INTEGER REFERENCES users(id),
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_held_drafts_kind_branch ON held_drafts(kind, branch_id, id)');
  }
  ready = true;
}

function shape(r) {
  if (!r) return null;
  let payload = {};
  try { payload = JSON.parse(r.payload_json || '{}') || {}; } catch { payload = {}; }
  return {
    id: r.id,
    kind: r.kind,
    hold_no: r.hold_no,
    reference: r.reference,
    patient_id: r.patient_id || null,
    patient_name: r.patient_name || null,
    uhid: r.uhid || null,
    phone: r.phone || null,
    payload,
    item_count: Number(r.item_count || 0),
    total_estimate: Number(r.total_estimate || 0),
    branch_id: r.branch_id || null,
    held_by_name: r.held_by_name || null,
    created_at: r.created_at,
  };
}

const SELECT = `
  SELECT h.*, u.name AS held_by_name,
         TRIM(CONCAT(p.first_name, ' ', COALESCE(p.last_name, ''))) AS patient_name,
         p.uhid, p.phone
    FROM held_drafts h
    LEFT JOIN users u ON u.id = h.created_by
    LEFT JOIN patients p ON p.id = h.patient_id`;

function list(kind, branchId = null) {
  ensureTable();
  return db.prepare(
    `${SELECT}
      WHERE h.kind = ? AND (? IS NULL OR h.branch_id IS NULL OR h.branch_id = ?)
      ORDER BY h.id DESC`
  ).all(kind, branchId, branchId).map(shape);
}

function create({ kind, reference, patientId = null, payload = {}, itemCount = 0, totalEstimate = 0, branchId = null, userId = null }) {
  ensureTable();
  const ref = str(reference);
  if (!ref) throw badRequest('Enter a reference before holding.');
  const holdNo = `HOLD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const info = db.prepare(
    `INSERT INTO held_drafts
       (kind, hold_no, reference, patient_id, payload_json, item_count, total_estimate, branch_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    kind, holdNo, ref, patientId || null,
    JSON.stringify(payload || {}),
    Number(itemCount) || 0,
    Math.max(Number(totalEstimate) || 0, 0),
    branchId ?? null,
    userId ?? null
  );
  return shape(db.prepare(`${SELECT} WHERE h.id = ?`).get(info.lastInsertRowid));
}

function getForBranch(kind, id, branchId = null) {
  ensureTable();
  const row = db.prepare(`${SELECT} WHERE h.id = ? AND h.kind = ?`).get(id, kind);
  if (!row) throw notFound('Held entry not found');
  if (branchId && row.branch_id && Number(row.branch_id) !== Number(branchId)) {
    throw notFound('Held entry not found in this branch');
  }
  return row;
}

function reopen(kind, id, branchId = null) {
  const row = getForBranch(kind, id, branchId);
  const out = shape(row);
  db.prepare('DELETE FROM held_drafts WHERE id = ?').run(id);
  return out;
}

function discard(kind, id, branchId = null) {
  const row = getForBranch(kind, id, branchId);
  db.prepare('DELETE FROM held_drafts WHERE id = ?').run(id);
  return { removed: true, id, holdNo: row.hold_no };
}

module.exports = { ensureTable, list, create, reopen, discard };
