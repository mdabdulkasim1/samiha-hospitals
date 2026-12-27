'use strict';
/**
 * Reusable clinical templates for Consultation and Prescription screens.
 *
 * Scoped per doctor so each clinician manages their own shortcuts for:
 *   - 'diagnosis'  — diagnosis list & free-text note
 *   - 'medication' — medication (Rx) lines with doses & directions
 *   - 'full'       — combined diagnosis + medications template
 */
const express = require('express');
const { db } = require('../db');
const { wrap, notFound, badRequest, forbidden, conflict } = require('../lib/http');
const { requireRole } = require('../lib/auth');
const { str, int } = require('../lib/validate');

const router = express.Router();

const ALLOWED_SCOPES = new Set(['diagnosis', 'medication', 'full']);
const templateRoles = requireRole('doctor', 'admin');

function parseRow(row) {
  if (!row) return null;
  let payload = {};
  try {
    payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : (row.payload || {});
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    doctor_id: row.doctor_id,
    scope: row.scope,
    name: row.name,
    payload,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function normalisePayload(scope, raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  if (scope === 'diagnosis') {
    const diagnoses = Array.isArray(src.diagnoses) ? src.diagnoses : [];
    const freeText = str(src.freeText || '');
    return {
      diagnoses: diagnoses
        .map((d) => ({
          icdCode: str(d.icdCode || d.code || '') || null,
          title: str(d.title || ''),
          kind: str(d.kind || 'provisional'),
        }))
        .filter((d) => d.title),
      freeText,
    };
  }
  if (scope === 'medication') {
    const prescriptions = Array.isArray(src.prescriptions) ? src.prescriptions : [];
    return {
      prescriptions: prescriptions
        .map((p) => ({
          drugId: p.drugId ? int(p.drugId) : null,
          drugName: str(p.drugName || ''),
          form: str(p.form || ''),
          isMl: Boolean(p.isMl),
          scheduleType: str(p.scheduleType || '') || null,
          unit: str(p.unit || p.doseUnit || 'tablet'),
          doseUnit: str(p.doseUnit || p.unit || 'tablet'),
          doseMorning: Number(p.doseMorning ?? 0) || 0,
          doseAfternoon: Number(p.doseAfternoon ?? 0) || 0,
          doseNight: Number(p.doseNight ?? 0) || 0,
          foodRelation: str(p.foodRelation || 'after_food'),
          frequency: str(p.frequency || 'SOS'),
          route: str(p.route || 'oral'),
          durationDays: Number(p.durationDays ?? 0) || 0,
          quantity: Number(p.quantity ?? 0) || 0,
          qtyTouched: Boolean(p.qtyTouched),
          instructions: str(p.instructions || ''),
        }))
        .filter((p) => p.drugName || p.drugId),
    };
  }
  // full
  const dx = normalisePayload('diagnosis', src);
  const rx = normalisePayload('medication', src);
  return { ...dx, ...rx };
}

function hasContent(scope, payload) {
  if (scope === 'diagnosis') {
    return (payload.diagnoses && payload.diagnoses.length > 0) || Boolean(payload.freeText);
  }
  if (scope === 'medication') {
    return payload.prescriptions && payload.prescriptions.length > 0;
  }
  return (payload.diagnoses && payload.diagnoses.length > 0)
    || Boolean(payload.freeText)
    || (payload.prescriptions && payload.prescriptions.length > 0);
}

// ------------------------------------------------------------------ list
router.get('/', templateRoles, wrap((req, res) => {
  const scope = str(req.query.scope || '').toLowerCase();
  if (scope && !ALLOWED_SCOPES.has(scope)) {
    throw badRequest('Invalid template scope.');
  }
  const rows = scope
    ? db.prepare(
      `SELECT * FROM clinical_templates
        WHERE doctor_id = ? AND scope = ?
        ORDER BY LOWER(name) ASC, id ASC`
    ).all(req.user.id, scope)
    : db.prepare(
      `SELECT * FROM clinical_templates
        WHERE doctor_id = ?
        ORDER BY scope ASC, LOWER(name) ASC, id ASC`
    ).all(req.user.id);
  res.json(rows.map(parseRow));
}));

// ------------------------------------------------------------------ create
router.post('/', templateRoles, wrap((req, res) => {
  const scope = str(req.body.scope || '').toLowerCase();
  const name = str(req.body.name || '');
  if (!ALLOWED_SCOPES.has(scope)) throw badRequest('Invalid template scope.');
  if (!name) throw badRequest('Enter a template name.');
  if (name.length > 150) throw badRequest('Template name must be 150 characters or fewer.');

  const payload = normalisePayload(scope, req.body.payload);
  if (!hasContent(scope, payload)) {
    throw badRequest('Add at least one item before saving a template.');
  }

  const existing = db.prepare(
    'SELECT id FROM clinical_templates WHERE doctor_id = ? AND scope = ? AND LOWER(name) = LOWER(?)'
  ).get(req.user.id, scope, name);
  if (existing) {
    throw conflict(`A template named "${name}" already exists. Use "Update existing" to overwrite it.`);
  }

  const info = db.prepare(
    `INSERT INTO clinical_templates (doctor_id, scope, name, payload)
     VALUES (?, ?, ?, ?)`
  ).run(req.user.id, scope, name, JSON.stringify(payload));

  const created = db.prepare('SELECT * FROM clinical_templates WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json(parseRow(created));
}));

// ------------------------------------------------------------------ update
router.put('/:id', templateRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM clinical_templates WHERE id = ?').get(id);
  if (!row) throw notFound('Template not found.');
  if (row.doctor_id !== req.user.id) throw forbidden('You can only update your own templates.');

  const name = req.body.name !== undefined ? str(req.body.name) : row.name;
  if (!name) throw badRequest('Template name cannot be empty.');
  if (name.length > 150) throw badRequest('Template name must be 150 characters or fewer.');

  const payload = normalisePayload(row.scope, req.body.payload);
  if (!hasContent(row.scope, payload)) {
    throw badRequest('Add at least one item before updating this template.');
  }

  if (name.toLowerCase() !== String(row.name).toLowerCase()) {
    const dup = db.prepare(
      'SELECT id FROM clinical_templates WHERE doctor_id = ? AND scope = ? AND LOWER(name) = LOWER(?) AND id != ?'
    ).get(req.user.id, row.scope, name, id);
    if (dup) throw conflict(`A template named "${name}" already exists.`);
  }

  db.prepare(
    `UPDATE clinical_templates
        SET name = ?, payload = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?`
  ).run(name, JSON.stringify(payload), id);

  const updated = db.prepare('SELECT * FROM clinical_templates WHERE id = ?').get(id);
  res.json(parseRow(updated));
}));

// ------------------------------------------------------------------ delete
router.delete('/:id', templateRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM clinical_templates WHERE id = ?').get(id);
  if (!row) throw notFound('Template not found.');
  if (row.doctor_id !== req.user.id) throw forbidden('You can only delete your own templates.');

  db.prepare('DELETE FROM clinical_templates WHERE id = ?').run(id);
  res.json({ ok: true, id });
}));

module.exports = router;
