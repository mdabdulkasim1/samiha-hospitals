'use strict';
const express = require('express');
const { db } = require('../db');
const { wrap, notFound, badRequest, conflict, requestBaseUrl } = require('../lib/http');
const { requireRole, seesPrices } = require('../lib/auth');
const { required, str, int, num, money, phone, paging } = require('../lib/validate');
const { generate } = require('../lib/ids');
const pharmacy = require('../services/pharmacy');
const billing = require('../services/billing');
const whatsapp = require('../services/whatsapp');
const audit = require('../lib/audit');
const config = require('../config');
const billShare = require('../services/billShare');
const clinic = require('../services/clinic');
const upi = require('../services/upi');

const router = express.Router();
const rxRoles = requireRole('pharmacy', 'pharmacy_sales', 'doctor', 'nurse', 'reception', 'cashier');

function unitRate(stripPrice, upp) {
  if (!(stripPrice > 0)) return 0;
  if (upp <= 1) return pharmacy.round2(stripPrice);
  const u = pharmacy.round2(stripPrice / upp);
  return u > 0 ? u : 0.01;
}

function isWholePackUnit(unitStr) {
  return ['strip', 'pack', 'bottle', 'vial', 'box', 'ampoule']
    .includes(String(unitStr || '').toLowerCase().trim());
}

/**
 * Allocate stock across FEFO batches for one requested sale/dispense line.
 * Supports both whole-pack units ('strip', 'bottle', 'vial', 'pack') and
 * dispensable base units ('ml', 'tablet', 'capsule', 'unit').
 */
function allocateSaleLines(items) {
  const lines = [];
  for (const it of items) {
    const drugId = int(it.drugId);
    const rawQty = num(it.qty);
    pharmacy.assertPositive(rawQty, `Quantity for medicine #${drugId}`);
    const drug = db.prepare('SELECT * FROM drugs WHERE id = ?').get(drugId);
    if (!drug) throw notFound(`Medicine #${drugId} not found`);

    const meta = pharmacy.drugUnitMeta(drug);
    const upp = meta.units_per_pack;
    const wholePack = upp > 1 && isWholePackUnit(it.unit);
    const packQtyNeeded = wholePack ? rawQty : (upp > 1 ? pharmacy.round6(rawQty / upp) : rawQty);
    const dispensedUnits = wholePack ? pharmacy.round2(rawQty * upp) : rawQty;

    const itemLines = [];
    for (const pick of pharmacy.allocate(drugId, packQtyNeeded)) {
      const stripPrice = pick.batch.mrp || drug.mrp;
      if (!(stripPrice > 0)) {
        throw conflict(`${drug.name} has no rate set. Put the MRP printed on the pack `
          + 'against its batch in the stock register before selling it.');
      }
      const billQty = wholePack
        ? pharmacy.round6(pick.qty)
        : (upp > 1 ? Math.round(pick.qty * upp * 100) / 100 : pharmacy.round2(pick.qty));
      const billMrp = wholePack
        ? pharmacy.round2(stripPrice)
        : unitRate(stripPrice, upp);
      const billedUnit = wholePack
        ? meta.pack_label
        : (meta.is_ml ? 'ml' : meta.unit_label);

      itemLines.push({
        drugId,
        drug,
        meta,
        upp,
        pick,
        wholePack,
        unitPrice: billMrp,
        stripPrice,
        billQty,
        billedUnit,
        dispensedUnits,
        prescriptionId: int(it.prescriptionId) || null,
        listTotal: pharmacy.round2(billMrp * billQty),
        rowDiscount: 0,
      });
    }

    const rowDisc = money(it.discount, 0);
    if (rowDisc < 0) throw badRequest(`A discount for ${drug.name} cannot be negative.`);
    if (rowDisc > 0) {
      const itemTotal = pharmacy.round2(itemLines.reduce((a, l) => a + l.listTotal, 0));
      if (rowDisc > itemTotal + 0.009) {
        throw badRequest(`Discount for ${drug.name} (${rowDisc.toFixed(2)}) is more than the line amount (${itemTotal.toFixed(2)}).`);
      }
      const capped = Math.min(rowDisc, itemTotal);
      const rowShares = pharmacy.apportion(itemLines.map((l) => l.listTotal), capped);
      itemLines.forEach((l, i) => { l.rowDiscount = rowShares[i]; });
    }

    lines.push(...itemLines);
  }
  return lines;
}

function ledgerSaleNotes(prefix, billNo, l) {
  if (l.billedUnit === l.meta.pack_label) {
    return `${prefix} ${billNo} — ${l.billQty} ${l.meta.pack_label}(s)`;
  }
  if (l.upp > 1) {
    const unitText = l.meta.unit_label === 'ml' ? 'ml' : `${l.meta.unit_label}(s)`;
    return `${prefix} ${billNo} — ${l.billQty} ${unitText} (${pharmacy.round6(l.pick.qty)} ${l.meta.pack_label})`;
  }
  return `${prefix} ${billNo} — ${l.billQty} ${l.billedUnit}(s)`;
}

// -------------------------------------------------------------- drug master
router.get('/drugs', rxRoles, wrap((req, res) => {
  const q = str(req.query.q, '');
  const wantAll = req.query.limit === 'all' || req.query.all === '1' || req.query.all === 'true';
  const { limit, offset } = wantAll
    ? { limit: 10000, offset: 0 }
    : paging(req.query, 1000, 10000);
  const like = `%${q}%`;
  const rows = db.prepare(
    `SELECT d.*,
            COALESCE((SELECT SUM(b.qty_available) FROM drug_batches b
                       WHERE b.drug_id = d.id AND date(b.expiry_date) >= date('now')), 0) AS on_hand,
            (SELECT MIN(b.expiry_date) FROM drug_batches b
              WHERE b.drug_id = d.id AND b.qty_available > 0 AND date(b.expiry_date) >= date('now')) AS next_expiry
       FROM drugs d
      WHERE d.active = 1 AND (d.name LIKE ? OR d.generic_name LIKE ? OR COALESCE(d.combo,'') LIKE ? OR d.code LIKE ? OR COALESCE(d.mfr,'') LIKE ? OR COALESCE(d.manufacturer,'') LIKE ? OR COALESCE(d.hsn,'') LIKE ?)
      ORDER BY d.name LIMIT ? OFFSET ?`
  ).all(like, like, like, like, like, like, like, limit, offset);

  /*
   * What each medicine will actually be charged at, and out of which batches.
   *
   * A drug's own `mrp` is only a default for stock that arrived without one.
   * What the customer pays is the MRP printed on the pack in front of them,
   * which lives on the batch — and the counter takes the batches in expiry
   * order, so a sale can straddle two packs at different prices. Sending the
   * batch prices lets the till quote the figure the bill will actually carry
   * rather than a list price that may be years out of date.
   */
  const batchesOf = db.prepare(
    `SELECT id, batch_no, mrp, qty_available, expiry_date, mfr
       FROM drug_batches
      WHERE drug_id = ? AND qty_available > 0 AND date(expiry_date) >= date('now')
      ORDER BY date(expiry_date), id`
  );
  /*
   * A doctor, a nurse and a technician read this list to know what is on the
   * shelf — the name, the strength, and how many are left. What it costs is
   * the counter's business, and a price beside a medicine while it is being
   * chosen is a thumb on a clinical scale, so it does not travel to them.
   */
  const prices = seesPrices(req.user);
  for (const r of rows) {
    const meta = pharmacy.drugUnitMeta(r);
    const upp = meta.units_per_pack;
    r.units_per_pack = upp;
    r.is_ml = meta.is_ml;
    r.pack_label = meta.pack_label;
    r.pack_label_plural = meta.pack_label_plural;
    r.unit_label = meta.unit_label;
    r.unit_short = meta.unit_short;
    r.unit_label_plural = meta.unit_label_plural;
    r.strip_mrp = prices ? r.mrp : null;
    r.strip_purchase_price = prices ? r.purchase_price : null;
    r.unit_mrp = prices && r.mrp != null ? unitRate(r.mrp, upp) : null;
    r.unit_cost = prices && r.purchase_price != null ? unitRate(r.purchase_price, upp) : null;
    r.on_hand_strips = r.on_hand;
    r.on_hand_units = pharmacy.round2(r.on_hand * upp);

    r.batches = batchesOf.all(r.id).map((b) => {
      const bStripMrp = prices ? (b.mrp != null ? b.mrp : r.mrp) : null;
      const bUnitMrp = bStripMrp != null ? unitRate(bStripMrp, upp) : null;
      return {
        id: b.id, batchNo: b.batch_no, qty: b.qty_available,
        qtyUnits: pharmacy.round2(b.qty_available * upp),
        expiry: b.expiry_date, mfr: b.mfr,
        stripMrp: bStripMrp,
        mrp: bUnitMrp, // Unit MRP for sales/dispensing calculation
        unitMrp: bUnitMrp,
        unitCost: prices && b.purchase_price != null ? unitRate(b.purchase_price, upp) : null,
      };
    });
    r.sale_mrp = prices ? (r.batches.length ? r.batches[0].mrp : r.unit_mrp) : null;
    if (!prices) { r.mrp = null; r.purchase_price = null; }
  }
  res.json(rows);
}));

let rxColReady = false;
function ensureDrugRxColumn() {
  if (rxColReady) return;
  try {
    if (config.dbEngine === 'mysql') {
      const exists = db.prepare(
        `SELECT 1 AS ok FROM INFORMATION_SCHEMA.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'drugs' AND COLUMN_NAME = 'rx_required' LIMIT 1`
      ).get();
      if (!exists) {
        db.exec('ALTER TABLE drugs ADD COLUMN rx_required TINYINT(1) NOT NULL DEFAULT 0');
      }
    } else {
      const cols = db.prepare('PRAGMA table_info(drugs)').all();
      if (!cols.some((c) => c.name === 'rx_required')) {
        db.exec('ALTER TABLE drugs ADD COLUMN rx_required INTEGER NOT NULL DEFAULT 0');
      }
    }
    rxColReady = true;
  } catch (e) {
    // Column may already exist (race condition) or DB user may lack ALTER privilege.
    if (/duplicate column|already exists/i.test(String(e && e.message))) rxColReady = true;
  }
}

router.post('/drugs', requireRole('pharmacy'), wrap((req, res) => {
  ensureDrugRxColumn();
  required(req.body, ['code', 'name']);
  const upp = int(req.body.unitsPerPack) || pharmacy.parseUnitsPerPack(req.body.form, req.body.packSize, req.body.strength);
  const combo = str(req.body.combo, '');
  const genericName = str(req.body.genericName, '') || combo;
  const rxRequired = (req.body.rxRequired === true || req.body.rxRequired === 1 || req.body.rxRequired === '1' || req.body.rxRequired === 'true' || req.body.rxRequired === 'on') ? 1 : 0;
  const info = db.prepare(
    `INSERT INTO drugs (code, name, generic_name, combo, form, strength, mfr, manufacturer, hsn, tax_pct, mrp,
                        purchase_price, reorder_level, schedule_type, pack_size, units_per_pack, rx_required)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(str(req.body.code).toUpperCase(), str(req.body.name), genericName, combo, str(req.body.form),
        str(req.body.strength), str(req.body.mfr), str(req.body.manufacturer), str(req.body.hsn), num(req.body.taxPct, 12),
        num(req.body.mrp, 0), num(req.body.purchasePrice, 0), num(req.body.reorderLevel, 10), str(req.body.scheduleType),
        str(req.body.packSize), Math.max(1, upp), rxRequired);
  audit.log(req, 'create', 'drug', info.lastInsertRowid);
  res.status(201).json(db.prepare('SELECT * FROM drugs WHERE id = ?').get(info.lastInsertRowid));
}));

router.put('/drugs/:id', requireRole('pharmacy'), wrap((req, res) => {
  ensureDrugRxColumn();
  const id = int(req.params.id);
  const drug = db.prepare('SELECT * FROM drugs WHERE id = ?').get(id);
  if (!drug) throw notFound('Drug not found');

  const nextForm = req.body.form !== undefined ? str(req.body.form, drug.form) : drug.form;
  const nextPackSize = req.body.packSize !== undefined ? str(req.body.packSize, '') : drug.pack_size;
  const nextStrength = req.body.strength !== undefined ? str(req.body.strength, '') : drug.strength;
  const upp = int(req.body.unitsPerPack) || pharmacy.parseUnitsPerPack(nextForm, nextPackSize, nextStrength);
  const combo = req.body.combo !== undefined ? str(req.body.combo, '') : (drug.combo || '');
  let genericName = req.body.genericName !== undefined ? str(req.body.genericName, '') : (drug.generic_name || '');
  if (!genericName && combo) genericName = combo;

  const fields = {
    code: str(req.body.code, drug.code).toUpperCase(),
    name: str(req.body.name, drug.name),
    generic_name: genericName,
    combo: combo || genericName,
    form: str(req.body.form, drug.form),
    strength: str(req.body.strength, drug.strength),
    mfr: str(req.body.mfr, drug.mfr),
    manufacturer: str(req.body.manufacturer, drug.manufacturer),
    hsn: str(req.body.hsn, drug.hsn),
    tax_pct: num(req.body.taxPct, drug.tax_pct),
    mrp: num(req.body.mrp, drug.mrp),
    purchase_price: num(req.body.purchasePrice, drug.purchase_price),
    reorder_level: num(req.body.reorderLevel, drug.reorder_level),
    schedule_type: str(req.body.scheduleType, drug.schedule_type),
    pack_size: str(req.body.packSize, drug.pack_size),
    units_per_pack: Math.max(1, upp),
    category: str(req.body.category, drug.category),
    barcode: str(req.body.barcode, drug.barcode),
    rx_required: req.body.rxRequired !== undefined
      ? ((req.body.rxRequired === true || req.body.rxRequired === 1 || req.body.rxRequired === '1' || req.body.rxRequired === 'true' || req.body.rxRequired === 'on') ? 1 : 0)
      : (drug.rx_required ? 1 : 0),
  };

  db.prepare(
    `UPDATE drugs SET code = ?, name = ?, generic_name = ?, combo = ?, form = ?, strength = ?,
            mfr = ?, manufacturer = ?, hsn = ?, tax_pct = ?, mrp = ?,
            purchase_price = ?, reorder_level = ?, schedule_type = ?,
            pack_size = ?, units_per_pack = ?, category = ?, barcode = ?, rx_required = ?
      WHERE id = ?`
  ).run(fields.code, fields.name, fields.generic_name, fields.combo, fields.form, fields.strength,
        fields.mfr, fields.manufacturer, fields.hsn, fields.tax_pct, fields.mrp,
        fields.purchase_price, fields.reorder_level, fields.schedule_type,
        fields.pack_size, fields.units_per_pack, fields.category, fields.barcode, fields.rx_required, id);

  // When updating prices or details on the drug master, keep active batches aligned
  try {
    if (fields.mrp > 0) {
      db.prepare('UPDATE drug_batches SET mrp = ?, purchase_price = ? WHERE drug_id = ? AND qty_available > 0')
        .run(fields.mrp, fields.purchase_price, id);
    }
  } catch (_) {}

  audit.log(req, 'update', 'drug', id, fields);
  res.json(db.prepare('SELECT * FROM drugs WHERE id = ?').get(id));
}));

router.get('/drugs/:id/batches', rxRoles, wrap((req, res) => {
  res.json(db.prepare(
    'SELECT * FROM drug_batches WHERE drug_id = ? ORDER BY date(expiry_date)'
  ).all(int(req.params.id)));
}));

// ------------------------------------------------------------------- stock
router.post('/stock/receive', requireRole('pharmacy'), wrap((req, res) => {
  required(req.body, ['drugId', 'batchNo', 'expiryDate', 'qty']);
  const qty = num(req.body.qty);
  pharmacy.assertPositive(qty, 'Quantity');
  const drug = db.prepare('SELECT * FROM drugs WHERE id = ?').get(int(req.body.drugId));
  if (!drug) throw notFound('Drug not found');

  const batch = pharmacy.receiveStock({
    drugId: drug.id, batchNo: str(req.body.batchNo), expiryDate: str(req.body.expiryDate), qty,
    mrp: num(req.body.mrp, drug.mrp), purchasePrice: num(req.body.purchasePrice, drug.purchase_price),
    supplier: str(req.body.supplier), userId: req.user.id,
  });
  audit.log(req, 'receive_stock', 'drug_batch', batch.id, { qty });
  res.status(201).json(batch);
}));

router.post('/stock/adjust', requireRole('pharmacy'), wrap((req, res) => {
  required(req.body, ['batchId', 'qtyDelta', 'reason']);
  const batchId = int(req.body.batchId);
  const delta = num(req.body.qtyDelta);
  const batch = db.prepare('SELECT * FROM drug_batches WHERE id = ?').get(batchId);
  if (!batch) throw notFound('Batch not found');
  if (batch.qty_available + delta < 0) throw badRequest('Adjustment would make stock negative.');

  db.prepare('UPDATE drug_batches SET qty_available = qty_available + ? WHERE id = ?').run(delta, batchId);
  pharmacy.writeLedger({
    drugId: batch.drug_id, batchId, txnType: 'adjustment', qtyDelta: delta,
    refType: 'manual', refId: null, notes: str(req.body.reason), userId: req.user.id,
  });
  audit.log(req, 'adjust_stock', 'drug_batch', batchId, { delta, reason: req.body.reason });
  res.json(db.prepare('SELECT * FROM drug_batches WHERE id = ?').get(batchId));
}));

router.get('/stock/alerts', rxRoles, wrap((_req, res) => {
  res.json({ lowStock: pharmacy.lowStock(), expiringSoon: pharmacy.expiringSoon(90) });
}));

router.get('/stock/ledger', requireRole('pharmacy'), wrap((req, res) => {
  const drugId = req.query.drugId ? int(req.query.drugId) : null;
  res.json(db.prepare(
    `SELECT l.*, d.name AS drug_name, b.batch_no, u.name AS by_name
       FROM stock_ledger l JOIN drugs d ON d.id = l.drug_id
       LEFT JOIN drug_batches b ON b.id = l.batch_id LEFT JOIN users u ON u.id = l.created_by
      WHERE (? IS NULL OR l.drug_id = ?)
      ORDER BY l.id DESC LIMIT 200`
  ).all(drugId, drugId));
}));

// -------------------------------------------------------------- dispensing
/** The pharmacy work queue: prescriptions written but not yet handed over. */
/*
 * The pharmacy work queue.
 *
 * Grouped by the prescription sheet rather than by the visit, because not
 * every prescription has one: a doctor writes for a patient who was never
 * booked in, and that paper should still reach our own counter rather than
 * only somebody else's. And it does not empty when the clinic closes — a
 * patient may take the prescription and come back for it on Friday, so a sheet
 * stays here until it is dispensed or somebody says it was filled elsewhere.
 */
router.get('/queue', rxRoles, wrap((req, res) => {
  const date = str(req.query.date);
  const from = str(req.query.from) || date;
  const to = str(req.query.to) || date;
  const rows = db.prepare(
    `SELECT s.id AS sheet_id, s.rx_no, s.created_at,
            v.id AS visit_id, v.visit_no, v.status AS visit_status, v.token_no,
            p.id AS patient_id, p.uhid, p.age_years, p.gender, p.phone,
            (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name, p.allergies,
            p.pharmacy_name, u.name AS doctor_name, dp.doctor_code,
            COUNT(rx.id) AS pending_items,
            CAST(julianday('now') - julianday(s.created_at) AS INTEGER) AS days_waiting
       FROM prescriptions rx
       JOIN prescription_sheets s ON s.id = rx.sheet_id
       JOIN patients p ON p.id = rx.patient_id
       LEFT JOIN visits v ON v.id = rx.visit_id
       LEFT JOIN users u ON u.id = s.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = s.doctor_id
      WHERE rx.status IN ('pending','partially_dispensed') AND s.status != 'cancelled'
        AND (? IS NULL OR date(s.created_at) >= ?)
        AND (? IS NULL OR date(s.created_at) <= ?)
      GROUP BY s.id
      ORDER BY (v.token_no IS NULL), v.token_no, s.id`
  ).all(from, from, to, to);
  res.json(rows);
}));

/**
 * The patient is not buying here.
 *
 * They took the paper to a shop outside, or decided against it, or the
 * medicine is one we do not stock. Either way the pharmacist says so and the
 * sheet leaves the queue — recorded as filled elsewhere, with the reason,
 * rather than deleted or left to sit there for ever pretending to be work.
 */
router.post('/prescriptions/:sheetId/decline', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  const sheetId = int(req.params.sheetId);
  const sheet = db.prepare('SELECT * FROM prescription_sheets WHERE id = ?').get(sheetId);
  if (!sheet) throw notFound('Prescription not found');

  const reason = str(req.body.reason);
  if (!reason) throw badRequest('Say why it is not being dispensed here — it goes on the record.');

  const out = db.prepare(
    `UPDATE prescriptions SET status = 'external'
      WHERE sheet_id = ? AND status IN ('pending','partially_dispensed')`
  ).run(sheetId);
  if (!out.changes) throw conflict('Nothing on this prescription is still waiting.');

  db.prepare(
    `INSERT INTO visit_events (visit_id, stage, detail, actor_id)
     SELECT visit_id, 'prescription_not_dispensed', ?, ?
       FROM prescription_sheets WHERE id = ? AND visit_id IS NOT NULL`
  ).run(`${sheet.rx_no} — ${reason}`, req.user.id, sheetId);

  audit.log(req, 'decline_prescription', 'prescription_sheet', sheetId,
    { reason, items: out.changes });
  res.json({ ok: true, rxNo: sheet.rx_no, items: out.changes, reason });
}));

/**
 * The same dispensing view, for a prescription written without a visit.
 *
 * A doctor writes for somebody who was never booked in, or the patient comes
 * back a week later when the visit is long closed. Either way the counter
 * needs the lines, the stock against each, and who it is for.
 */
/**
 * The lines of a prescription as the counter needs to see them: what was
 * written, what is left to give, and the batches it would come out of.
 *
 * The batches are carried because the price on the bill is the batch's MRP and
 * not the formulary's — a strip bought last year is sold at what is printed on
 * it — so a till that quotes the master rate quotes a figure the bill will not
 * match. Oldest expiry first, which is the order the sale will take them in.
 */
function rxLines(column, id, prices = true) {
  // Named, not interpolated: the two ways in are a visit and a sheet, and a
  // column name is not something a request gets to choose.
  const SQL = {
    visit_id: `SELECT rx.*, d.name AS master_name, d.form, d.strength, d.mrp, d.purchase_price,
                      d.tax_pct, d.schedule_type, d.pack_size, d.units_per_pack,
                      COALESCE((SELECT SUM(b.qty_available) FROM drug_batches b
                                 WHERE b.drug_id = rx.drug_id
                                   AND date(b.expiry_date) >= date('now')), 0) AS on_hand
                 FROM prescriptions rx LEFT JOIN drugs d ON d.id = rx.drug_id
                WHERE rx.visit_id = ? ORDER BY rx.id`,
    sheet_id: `SELECT rx.*, d.name AS master_name, d.form, d.strength, d.mrp, d.purchase_price,
                      d.tax_pct, d.schedule_type, d.pack_size, d.units_per_pack,
                      COALESCE((SELECT SUM(b.qty_available) FROM drug_batches b
                                 WHERE b.drug_id = rx.drug_id
                                   AND date(b.expiry_date) >= date('now')), 0) AS on_hand
                 FROM prescriptions rx LEFT JOIN drugs d ON d.id = rx.drug_id
                WHERE rx.sheet_id = ? ORDER BY rx.id`,
  };
  const rows = db.prepare(SQL[column]).all(id);

  const batches = db.prepare(
    `SELECT id, batch_no, expiry_date, qty_available AS qty, mrp
       FROM drug_batches
      WHERE drug_id = ? AND qty_available > 0 AND date(expiry_date) >= date('now')
      ORDER BY date(expiry_date), id`
  );
  for (const r of rows) {
    const meta = pharmacy.drugUnitMeta(r);
    const upp = meta.units_per_pack;
    r.units_per_pack = upp;
    r.is_ml = meta.is_ml;
    r.pack_label = meta.pack_label;
    r.pack_label_plural = meta.pack_label_plural;
    r.unit_label = meta.unit_label;
    r.unit_short = meta.unit_short;
    r.unit_label_plural = meta.unit_label_plural;
    r.strip_mrp = prices ? r.mrp : null;
    r.unit_mrp = prices && r.mrp != null ? unitRate(r.mrp, upp) : null;
    r.on_hand_strips = r.on_hand;
    r.on_hand_units = pharmacy.round2(r.on_hand * upp);

    r.batches = r.drug_id ? batches.all(r.drug_id).map((b) => {
      const bStripMrp = prices ? (b.mrp != null ? b.mrp : r.mrp) : null;
      const bUnitMrp = bStripMrp != null ? unitRate(bStripMrp, upp) : null;
      return {
        id: b.id,
        batch_no: b.batch_no,
        batchNo: b.batch_no,
        expiry_date: b.expiry_date,
        expiry: b.expiry_date,
        qty: b.qty,
        qtyUnits: pharmacy.round2(b.qty * upp),
        stripMrp: bStripMrp,
        unitMrp: bUnitMrp,
        mrp: bUnitMrp,
      };
    }) : [];
    if (!prices) { r.mrp = null; r.purchase_price = null; }
  }
  return rows;
}

router.get('/sheet/:sheetId', rxRoles, wrap((req, res) => {
  const sheetId = int(req.params.sheetId);
  const sheet = db.prepare(
    `SELECT s.*, p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name,
            p.allergies, p.phone, u.name AS doctor_name, dp.doctor_code
       FROM prescription_sheets s
       JOIN patients p ON p.id = s.patient_id
       LEFT JOIN users u ON u.id = s.doctor_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = s.doctor_id
      WHERE s.id = ?`
  ).get(sheetId);
  if (!sheet) throw notFound('Prescription not found');

  const rows = rxLines('sheet_id', sheetId, seesPrices(req.user));

  res.json({
    visit: {
      id: sheet.visit_id, patient_id: sheet.patient_id, patient_name: sheet.patient_name,
      uhid: sheet.uhid, allergies: sheet.allergies, visit_no: sheet.rx_no,
    },
    sheet,
    prescriptions: rows,
  });
}));

router.get('/prescriptions/:visitId', rxRoles, wrap((req, res) => {
  const visitId = int(req.params.visitId);
  const rows = rxLines('visit_id', visitId, seesPrices(req.user));
  const visit = db.prepare(
    `SELECT v.*, p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name, p.allergies
       FROM visits v JOIN patients p ON p.id = v.patient_id WHERE v.id = ?`
  ).get(visitId);
  res.json({ visit, prescriptions: rows });
}));

/**
 * Dispense against a prescription. Stock is allocated FEFO, a pharmacy bill is
 * raised. An in-patient's medicines join that admission's hospital bill; an
 * out-patient's are billed and settled at the pharmacy counter itself.
 */
router.post('/dispense', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  required(req.body, ['patientId', 'items']);
  const patientId = int(req.body.patientId);
  const visitId = int(req.body.visitId) || null;
  const admissionId = int(req.body.admissionId) || null;
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) throw badRequest('Nothing to dispense.');

  const warnings = pharmacy.safetyCheck(patientId, items.map((i) => int(i.drugId)));
  if (warnings.length && !req.body.acknowledgeWarnings) {
    throw conflict(`Safety check: ${warnings.join(' ')} Resend with acknowledgeWarnings=true to proceed.`);
  }

  const billNo = generate('pharmacyBill');
  const out = db.transaction(() => {
    const saleInfo = db.prepare(
      `INSERT INTO pharmacy_sales (bill_no, patient_id, visit_id, admission_id, created_by)
       VALUES (?, ?, ?, ?, ?)`
    ).run(billNo, patientId, visitId, admissionId, req.user.id);
    const saleId = saleInfo.lastInsertRowid;

    // Allocate first, price second — a discount on the bill is shared across
    // the lines, and each line's GST is charged on its own discounted value.
    const lines = allocateSaleLines(items);
    for (const it of items) {
      if (it.prescriptionId) {
        const rx = db.prepare('SELECT * FROM prescriptions WHERE id = ?').get(int(it.prescriptionId));
        if (rx) {
          const drug = db.prepare('SELECT * FROM drugs WHERE id = ?').get(int(it.drugId));
          const upp = drug ? Math.max(1, Number(drug.units_per_pack) || 1) : 1;
          const rawQty = num(it.qty);
          const dispensedUnits = (upp > 1 && isWholePackUnit(it.unit)) ? pharmacy.round2(rawQty * upp) : rawQty;
          const dispensed = rx.dispensed_qty + dispensedUnits;
          db.prepare('UPDATE prescriptions SET dispensed_qty = ?, status = ? WHERE id = ?')
            .run(dispensed, dispensed >= rx.quantity ? 'dispensed' : 'partially_dispensed', rx.id);
        }
      }
    }

    const asked = num(req.body.discount, 0);
    if (asked < 0) throw badRequest('A discount cannot be negative.');
    const mrpTotal = pharmacy.round2(lines.reduce((a, l) => a + l.listTotal, 0));
    if (asked > mrpTotal) {
      throw badRequest(`That is more than the bill. At most ${mrpTotal.toFixed(2)} can be taken off.`);
    }
    const shares = pharmacy.apportion(lines.map((l) => l.listTotal), asked);

    let gross = 0;
    let tax = 0;
    let discount = 0;
    lines.forEach((l, idx) => {
      const g = pharmacy.gstOnLine({
        mrp: l.unitPrice, qty: l.billQty, taxPct: l.drug.tax_pct, discount: shares[idx],
      });
      gross += g.taxable;
      tax += g.tax;
      discount = pharmacy.round2(discount + g.discount);

      db.prepare(
        `INSERT INTO pharmacy_sale_items (sale_id, prescription_id, drug_id, batch_id, drug_name,
                                          batch_no, expiry_date, qty, unit, mrp, tax_pct, amount, discount,
                                          hsn, taxable, cgst, sgst)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(saleId, l.prescriptionId, l.drugId, l.pick.batch.id, l.drug.name,
            l.pick.batch.batch_no, l.pick.batch.expiry_date, l.billQty, l.billedUnit, l.unitPrice,
            l.drug.tax_pct, g.lineTotal, g.discount, l.drug.hsn, g.taxable, g.cgst, g.sgst);

      pharmacy.consume(l.pick.batch.id, l.pick.qty);
      pharmacy.writeLedger({
        drugId: l.drugId, batchId: l.pick.batch.id, txnType: admissionId ? 'ip_issue' : 'sale',
        qtyDelta: -l.pick.qty, refType: 'pharmacy_sale', refId: saleId, userId: req.user.id,
        notes: ledgerSaleNotes('Bill', billNo, l),
      });
    });

    // Taxable plus tax is already net of the discount. This bill is settled to
    // the paisa — at the counter for an out-patient, on the hospital bill for
    // an in-patient — so there is no rupee rounding here.
    const net = pharmacy.round2(gross + tax);
    db.prepare('UPDATE pharmacy_sales SET gross = ?, discount = ?, tax = ?, net = ? WHERE id = ?')
      .run(pharmacy.round2(gross), discount, pharmacy.round2(tax), net, saleId);
    return { saleId, net };
  })();

  /*
   * Where the money lands, and it depends entirely on whether the patient is
   * admitted.
   *
   * An in-patient's medicines are part of what the hospital is treating them
   * with, so they go onto that admission's running bill and are settled once,
   * at discharge, with the bed and the nursing.
   *
   * An out-patient's medicines are a counter sale. The pharmacy prints its own
   * bill, hands it over with the medicines, and takes the money there — the
   * medicines leave with the patient whether or not they ever reach the
   * cashier, so the charge cannot sit on a hospital invoice waiting to be
   * settled at a desk they have already walked past. This holds even when the
   * dispense is against a visit: the visit bill carries the consultation and
   * the diagnostics, the pharmacy bill carries the medicines.
   */
  let invoice = null;
  if (admissionId) {
    invoice = db.prepare(
      "SELECT * FROM invoices WHERE admission_id = ? AND status NOT IN ('cancelled') ORDER BY id DESC LIMIT 1"
    ).get(admissionId);
    if (!invoice) {
      invoice = billing.createInvoice({ patientId, admissionId, kind: 'ipd', createdBy: req.user.id });
    }
    billing.addItem(invoice.id, {
      refType: 'pharmacy', refId: out.saleId,
      description: `Pharmacy — bill ${billNo}`, qty: 1, unitPrice: out.net,
    });
  } else {
    invoice = billing.createInvoice({
      patientId, visitId, kind: 'pharmacy', createdBy: req.user.id,
      notes: 'Settled at the pharmacy counter',
    });
    billing.addItem(invoice.id, {
      refType: 'pharmacy', refId: out.saleId,
      description: `Medicines — bill ${billNo}`, qty: 1, unitPrice: out.net,
    });
  }
  db.prepare('UPDATE pharmacy_sales SET invoice_id = ? WHERE id = ?').run(invoice.id, out.saleId);

  /*
   * The money, taken here and now.
   *
   * An out-patient pays the pharmacist as the medicines are handed over, so the
   * bill is settled at this counter and the payment is written against it. Left
   * unrecorded it would sit in the ledger as money the clinic is still owed by
   * a patient who has already paid and gone home.
   *
   * An in-patient pays nothing here: the charge has just been added to the
   * admission's running bill and is settled once, at discharge.
   */
  let receipt = null;
  if (!admissionId) {
    const due = billing.fullInvoice(invoice.id).balance;
    const paid = req.body.paidAmount === undefined ? due : money(req.body.paidAmount);
    if (paid > due + 0.009) throw badRequest('Amount received is more than the bill.');
    if (paid > 0) {
      const done = billing.addPayment(invoice.id, {
        patientId, amount: paid, mode: str(req.body.paymentMode, 'cash'),
        reference: str(req.body.paymentReference) || null,
        notes: `Pharmacy bill ${billNo}`, receivedBy: req.user.id,
      });
      receipt = done.receiptNo;
    }
    db.prepare('UPDATE pharmacy_sales SET paid_amount = ?, payment_mode = ?, payment_reference = ? WHERE id = ?')
      .run(paid, str(req.body.paymentMode, 'cash'), str(req.body.paymentReference), out.saleId);
  }

  if (visitId) {
    db.prepare("INSERT INTO visit_events (visit_id, stage, detail, actor_id) VALUES (?, 'medicines_dispensed', ?, ?)")
      .run(visitId, `${billNo} — ${items.length} item(s)`, req.user.id);
    /*
     * The pharmacy is the last lane. Once every prescription on the visit has
     * been handed over there is nothing else the patient is waiting for, so
     * the visit closes here rather than being sent back to a desk they have
     * already been through.
     */
    const stillPending = db.prepare("SELECT COUNT(*) AS c FROM prescriptions WHERE visit_id = ? AND status = 'pending'").get(visitId).c;
    if (!stillPending) {
      db.prepare(
        `UPDATE visits
            SET status = 'checked_out',
                checked_out_at = COALESCE(checked_out_at, datetime('now'))
          WHERE id = ? AND status = 'pharmacy_pending'`
      ).run(visitId);
    }
  }

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  const to = patient.whatsapp || patient.phone;
  if (to) {
    whatsapp.notify({ to, template: 'pharmacy_ready', refType: 'pharmacy_sale', refId: out.saleId,
      data: { billNo, items: items.length } });
  }

  audit.log(req, 'dispense', 'pharmacy_sale', out.saleId, { billNo, net: out.net, receipt });
  res.status(201).json({
    sale: db.prepare('SELECT * FROM pharmacy_sales WHERE id = ?').get(out.saleId),
    items: db.prepare('SELECT * FROM pharmacy_sale_items WHERE sale_id = ?').all(out.saleId),
    invoice: billing.fullInvoice(invoice.id),
    receiptNo: receipt,
    warnings,
  });
}));

/**
 * Counter sale — a walk-in buying medicines who is not our patient.
 *
 * No visit, no patient record and no clinic invoice: the pharmacy bill stands
 * on its own and is settled at the counter. Schedule H medicines still need a
 * prescription reference, because selling them without one is not lawful.
 */
let heldTableReady = false;
function ensureHeldSalesTable() {
  if (heldTableReady) return;
  if (config.dbEngine === 'mysql') {
    db.exec(`CREATE TABLE IF NOT EXISTS pharmacy_held_sales (
      id             INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      hold_no        VARCHAR(100) NOT NULL UNIQUE,
      customer_name  VARCHAR(255) DEFAULT NULL,
      customer_phone VARCHAR(100) DEFAULT NULL,
      rx_reference   VARCHAR(255) DEFAULT NULL,
      discount_mode  VARCHAR(20) NOT NULL DEFAULT 'amount',
      discount_value DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      note           VARCHAR(255) DEFAULT NULL,
      items_json     TEXT NOT NULL,
      item_count     INT NOT NULL DEFAULT 0,
      total_estimate DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      branch_id      INT DEFAULT NULL,
      created_by     INT DEFAULT NULL,
      created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_ph_held_branch (branch_id, id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  } else {
    db.exec(`CREATE TABLE IF NOT EXISTS pharmacy_held_sales (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      hold_no        TEXT NOT NULL UNIQUE,
      customer_name  TEXT,
      customer_phone TEXT,
      rx_reference   TEXT,
      discount_mode  TEXT NOT NULL DEFAULT 'amount',
      discount_value REAL NOT NULL DEFAULT 0,
      note           TEXT,
      items_json     TEXT NOT NULL,
      item_count     INTEGER NOT NULL DEFAULT 0,
      total_estimate REAL NOT NULL DEFAULT 0,
      branch_id      INTEGER REFERENCES branches(id),
      created_by     INTEGER REFERENCES users(id),
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_ph_held_branch ON pharmacy_held_sales(branch_id, id)');
  }
  heldTableReady = true;
}

function shapeHeldRow(r) {
  if (!r) return null;
  let items = [];
  try { items = JSON.parse(r.items_json || '[]') || []; } catch { items = []; }
  return {
    id: r.id,
    hold_no: r.hold_no,
    customer_name: r.customer_name || null,
    customer_phone: r.customer_phone || null,
    rx_reference: r.rx_reference || null,
    discount_mode: r.discount_mode || 'amount',
    discount_value: Number(r.discount_value || 0),
    note: r.note || null,
    items,
    item_count: Number(r.item_count || items.length || 0),
    total_estimate: Number(r.total_estimate || 0),
    branch_id: r.branch_id || null,
    held_by_name: r.held_by_name || null,
    created_at: r.created_at,
  };
}

router.get('/counter-sale/holds', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  ensureHeldSalesTable();
  const branchId = req.branchId ?? null;
  const rows = db.prepare(
    `SELECT h.*, u.name AS held_by_name
       FROM pharmacy_held_sales h
       LEFT JOIN users u ON u.id = h.created_by
      WHERE (? IS NULL OR h.branch_id IS NULL OR h.branch_id = ?)
      ORDER BY h.id DESC`
  ).all(branchId, branchId).map(shapeHeldRow);
  res.json(rows);
}));

router.post('/counter-sale/holds', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  ensureHeldSalesTable();
  required(req.body, ['items']);
  const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
  if (!rawItems.length) throw badRequest('Add at least one medicine before holding the bill.');
  const note = str(req.body.note ?? req.body.reference);
  if (!note) throw badRequest('Enter a reference before holding the bill.');

  const items = [];
  for (const it of rawItems) {
    const drugId = int(it.drugId);
    const qty = num(it.qty);
    pharmacy.assertPositive(qty, `Quantity for medicine #${drugId}`);
    const drug = db.prepare('SELECT id, name FROM drugs WHERE id = ?').get(drugId);
    if (!drug) throw notFound(`Medicine #${drugId} not found`);
    items.push({
      drugId: drug.id,
      drugName: drug.name,
      qty,
      unit: str(it.unit) || null,
      discMode: str(it.discMode) === 'pct' ? 'pct' : 'amount',
      discValue: Math.max(num(it.discValue, 0), 0),
    });
  }

  const discountMode = str(req.body.discountMode) === 'pct' ? 'pct' : 'amount';
  const discountValue = Math.max(num(req.body.discountValue, 0), 0);
  const totalEstimate = Math.max(money(req.body.totalEstimate, 0), 0);
  const holdNo = `HOLD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const branchId = req.branchId ?? null;

  const info = db.prepare(
    `INSERT INTO pharmacy_held_sales
       (hold_no, customer_name, customer_phone, rx_reference, discount_mode, discount_value,
        note, items_json, item_count, total_estimate, branch_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    holdNo,
    str(req.body.customerName),
    str(req.body.customerPhone),
    str(req.body.rxReference),
    discountMode,
    discountValue,
    note,
    JSON.stringify(items),
    items.length,
    totalEstimate,
    branchId,
    req.user.id
  );
  const created = db.prepare(
    `SELECT h.*, u.name AS held_by_name
       FROM pharmacy_held_sales h LEFT JOIN users u ON u.id = h.created_by
      WHERE h.id = ?`
  ).get(info.lastInsertRowid);
  audit.log(req, 'hold', 'pharmacy_sale', info.lastInsertRowid, { holdNo, items: items.length });
  res.status(201).json(shapeHeldRow(created));
}));

router.post('/counter-sale/holds/:id/reopen', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  ensureHeldSalesTable();
  const id = int(req.params.id);
  const row = db.prepare(
    `SELECT h.*, u.name AS held_by_name
       FROM pharmacy_held_sales h LEFT JOIN users u ON u.id = h.created_by
      WHERE h.id = ?`
  ).get(id);
  if (!row) throw notFound('Held bill not found');
  if (req.branchId && row.branch_id && Number(row.branch_id) !== Number(req.branchId)) {
    throw notFound('Held bill not found in this branch');
  }
  const shaped = shapeHeldRow(row);
  db.prepare('DELETE FROM pharmacy_held_sales WHERE id = ?').run(id);
  audit.log(req, 'reopen', 'pharmacy_sale', id, { holdNo: row.hold_no });
  res.json(shaped);
}));

router.delete('/counter-sale/holds/:id', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  ensureHeldSalesTable();
  const id = int(req.params.id);
  const row = db.prepare('SELECT * FROM pharmacy_held_sales WHERE id = ?').get(id);
  if (!row) throw notFound('Held bill not found');
  if (req.branchId && row.branch_id && Number(row.branch_id) !== Number(req.branchId)) {
    throw notFound('Held bill not found in this branch');
  }
  db.prepare('DELETE FROM pharmacy_held_sales WHERE id = ?').run(id);
  audit.log(req, 'discard_hold', 'pharmacy_sale', id, { holdNo: row.hold_no });
  res.json({ removed: true, id, holdNo: row.hold_no });
}));

router.post('/counter-sale', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  required(req.body, ['items']);
  const items = Array.isArray(req.body.items) ? req.body.items : [];
  if (!items.length) throw badRequest('Add at least one medicine to the bill.');

  // Schedule H cannot go over the counter on a nod.
  const scheduled = [];
  for (const it of items) {
    const drug = db.prepare('SELECT * FROM drugs WHERE id = ?').get(int(it.drugId));
    if (!drug) throw notFound(`Medicine #${it.drugId} not found`);
    if (['H', 'H1', 'X'].includes(String(drug.schedule_type || '').toUpperCase())) scheduled.push(drug.name);
  }
  const rxReference = str(req.body.rxReference);
  if (scheduled.length && !rxReference) {
    throw conflict(
      `${scheduled.join(', ')} ${scheduled.length > 1 ? 'are' : 'is'} a prescription-only medicine. ` +
      'Record the prescribing doctor and prescription date before selling it over the counter.'
    );
  }

  const billNo = generate('pharmacyBill');
  const out = db.transaction(() => {
    const saleInfo = db.prepare(
      `INSERT INTO pharmacy_sales (bill_no, sale_type, customer_name, customer_phone, rx_reference, created_by)
       VALUES (?, 'counter', ?, ?, ?, ?)`
    ).run(billNo, str(req.body.customerName), phone(req.body.customerPhone), rxReference, req.user.id);
    const saleId = saleInfo.lastInsertRowid;

    /*
     * Allocate first, bill second. A discount given on the whole bill has to be
     * shared out across the lines before any of them can be priced, because
     * each line's GST is charged on its own discounted value — so nothing can
     * be written until every line is known.
     */
    const lines = allocateSaleLines(items);

    const asked = money(req.body.discount, 0);
    if (asked < 0) throw badRequest('A discount cannot be negative.');
    const afterRow = lines.map((l) => pharmacy.round2(Math.max(l.listTotal - (l.rowDiscount || 0), 0)));
    const remainingTotal = pharmacy.round2(afterRow.reduce((a, n) => a + n, 0));
    if (asked > remainingTotal + 0.009) {
      throw badRequest(`That is more than the remaining bill. At most ${remainingTotal.toFixed(2)} can be taken off.`);
    }
    const billShares = pharmacy.apportion(afterRow, Math.min(asked, remainingTotal));

    let gross = 0;
    let tax = 0;
    let discount = 0;
    lines.forEach((l, idx) => {
      // MRP already contains the GST, so it is extracted, never added on top —
      // and it is extracted from what the customer actually pays for the line.
      const lineDiscount = pharmacy.round2((l.rowDiscount || 0) + billShares[idx]);
      const g = pharmacy.gstOnLine({
        mrp: l.unitPrice, qty: l.billQty, taxPct: l.drug.tax_pct, discount: lineDiscount,
      });
      gross += g.taxable;
      tax += g.tax;
      discount = pharmacy.round2(discount + g.discount);

      db.prepare(
        `INSERT INTO pharmacy_sale_items (sale_id, drug_id, batch_id, drug_name, batch_no,
                                          expiry_date, qty, unit, mrp, tax_pct, amount, discount,
                                          hsn, taxable, cgst, sgst)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(saleId, l.drugId, l.pick.batch.id, l.drug.name, l.pick.batch.batch_no,
            l.pick.batch.expiry_date, l.billQty, l.billedUnit, l.unitPrice, l.drug.tax_pct, g.lineTotal,
            g.discount, l.drug.hsn, g.taxable, g.cgst, g.sgst);

      pharmacy.consume(l.pick.batch.id, l.pick.qty);
      pharmacy.writeLedger({
        drugId: l.drugId, batchId: l.pick.batch.id, txnType: 'sale', qtyDelta: -l.pick.qty,
        refType: 'counter_sale', refId: saleId, userId: req.user.id,
        notes: ledgerSaleNotes('Counter bill', billNo, l),
      });
    });

    // Taxable plus tax is already net of the discount, so nothing more comes off.
    const payable = pharmacy.round2(gross + tax);
    // Thermal bills are settled in cash, so the total is rounded to the rupee
    // and the adjustment is declared on the invoice rather than hidden.
    const net = Math.round(payable);
    const roundOff = pharmacy.round2(net - payable);
    const paid = req.body.paidAmount === undefined ? net : money(req.body.paidAmount);
    if (paid > net + 0.009) throw badRequest('Amount paid is more than the bill total.');

    db.prepare(
      `UPDATE pharmacy_sales SET gross = ?, discount = ?, tax = ?, net = ?, round_off = ?,
              paid_amount = ?, payment_mode = ?, payment_reference = ?,
              customer_gstin = ?, customer_address = ?
        WHERE id = ?`
    ).run(pharmacy.round2(gross), discount, pharmacy.round2(tax), net, roundOff,
          paid, str(req.body.paymentMode, 'cash'), str(req.body.paymentReference),
          str(req.body.customerGstin), str(req.body.customerAddress), saleId);

    return { saleId, net, paid };
  })();

  audit.log(req, 'counter_sale', 'pharmacy_sale', out.saleId, { billNo, net: out.net });
  res.status(201).json({
    sale: db.prepare('SELECT * FROM pharmacy_sales WHERE id = ?').get(out.saleId),
    items: db.prepare('SELECT * FROM pharmacy_sale_items WHERE sale_id = ?').all(out.saleId),
    balance: pharmacy.round2(out.net - out.paid),
    scheduledMedicines: scheduled,
  });
}));

// ----------------------------------------------------- counter sale returns
let returnTablesReady = false;
function ensureReturnTables() {
  if (returnTablesReady) return;
  if (config.dbEngine === 'mysql') {
    db.exec(`CREATE TABLE IF NOT EXISTS pharmacy_returns (
      id              INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      return_no       VARCHAR(100) NOT NULL UNIQUE,
      sale_id         INT NOT NULL,
      bill_no         VARCHAR(100) NOT NULL,
      customer_name   VARCHAR(255) DEFAULT NULL,
      customer_phone  VARCHAR(100) DEFAULT NULL,
      refund_amount   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      refund_mode     VARCHAR(40) NOT NULL DEFAULT 'cash',
      reason          TEXT DEFAULT NULL,
      branch_id       INT DEFAULT NULL,
      created_by      INT DEFAULT NULL,
      created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      KEY idx_ph_ret_sale (sale_id),
      KEY idx_ph_ret_bill (bill_no)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    db.exec(`CREATE TABLE IF NOT EXISTS pharmacy_return_items (
      id              INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
      return_id       INT NOT NULL,
      sale_item_id    INT NOT NULL,
      drug_id         INT NOT NULL,
      batch_id        INT NOT NULL,
      drug_name       VARCHAR(255) NOT NULL,
      batch_no        VARCHAR(100) DEFAULT NULL,
      expiry_date     VARCHAR(40) DEFAULT NULL,
      qty             DECIMAL(12,4) NOT NULL DEFAULT 0,
      pack_qty        DECIMAL(12,6) NOT NULL DEFAULT 0,
      unit            VARCHAR(40) DEFAULT NULL,
      unit_mrp        DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      refund_amount   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
      KEY idx_ph_ret_it_ret (return_id),
      KEY idx_ph_ret_it_si (sale_item_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  } else {
    db.exec(`CREATE TABLE IF NOT EXISTS pharmacy_returns (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      return_no       TEXT NOT NULL UNIQUE,
      sale_id         INTEGER NOT NULL REFERENCES pharmacy_sales(id),
      bill_no         TEXT NOT NULL,
      customer_name   TEXT,
      customer_phone  TEXT,
      refund_amount   REAL NOT NULL DEFAULT 0,
      refund_mode     TEXT NOT NULL DEFAULT 'cash',
      reason          TEXT,
      branch_id       INTEGER REFERENCES branches(id),
      created_by      INTEGER REFERENCES users(id),
      created_at      TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_ph_ret_sale ON pharmacy_returns(sale_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_ph_ret_bill ON pharmacy_returns(bill_no)');
    db.exec(`CREATE TABLE IF NOT EXISTS pharmacy_return_items (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      return_id       INTEGER NOT NULL REFERENCES pharmacy_returns(id),
      sale_item_id    INTEGER NOT NULL,
      drug_id         INTEGER NOT NULL,
      batch_id        INTEGER NOT NULL,
      drug_name       TEXT NOT NULL,
      batch_no        TEXT,
      expiry_date     TEXT,
      qty             REAL NOT NULL DEFAULT 0,
      pack_qty        REAL NOT NULL DEFAULT 0,
      unit            TEXT,
      unit_mrp        REAL NOT NULL DEFAULT 0,
      refund_amount   REAL NOT NULL DEFAULT 0
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_ph_ret_it_ret ON pharmacy_return_items(return_id)');
    db.exec('CREATE INDEX IF NOT EXISTS idx_ph_ret_it_si ON pharmacy_return_items(sale_item_id)');
  }
  returnTablesReady = true;
}

router.get('/counter-sale/returns', rxRoles, wrap((req, res) => {
  ensureReturnTables();
  const q = str(req.query.q, '');
  const like = `%${q}%`;
  const rows = db.prepare(
    `SELECT r.*, u.name AS by_name,
            (SELECT COUNT(*) FROM pharmacy_return_items i WHERE i.return_id = r.id) AS item_count
       FROM pharmacy_returns r
       LEFT JOIN users u ON u.id = r.created_by
      WHERE (? = '' OR r.return_no LIKE ? OR r.bill_no LIKE ?
             OR COALESCE(r.customer_name,'') LIKE ? OR COALESCE(r.customer_phone,'') LIKE ?)
      ORDER BY r.id DESC LIMIT 200`
  ).all(q, like, like, like, like);
  const itemsOf = db.prepare('SELECT * FROM pharmacy_return_items WHERE return_id = ? ORDER BY id');
  for (const r of rows) r.items = itemsOf.all(r.id);
  res.json(rows);
}));

router.get('/counter-sale/return-lookup', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  ensureReturnTables();
  const billNo = str(req.query.billNo, '').trim();
  if (!billNo) throw badRequest('Enter the invoice / bill number.');
  const sale = db.prepare(
    `SELECT s.*, u.name AS by_name
       FROM pharmacy_sales s
       LEFT JOIN users u ON u.id = s.created_by
      WHERE LOWER(s.bill_no) = LOWER(?) AND s.sale_type = 'counter'
      ORDER BY s.id DESC LIMIT 1`
  ).get(billNo);
  if (!sale) throw notFound(`No counter sale invoice found for "${billNo}".`);

  const rawItems = db.prepare(
    `SELECT i.*, dr.form, dr.strength, dr.pack_size, dr.units_per_pack
       FROM pharmacy_sale_items i
       LEFT JOIN drugs dr ON dr.id = i.drug_id
      WHERE i.sale_id = ?
      ORDER BY i.id`
  ).all(sale.id);

  const returnedMap = new Map();
  for (const rr of db.prepare(
    `SELECT ri.sale_item_id, COALESCE(SUM(ri.qty), 0) AS qty
       FROM pharmacy_return_items ri
       JOIN pharmacy_returns r ON r.id = ri.return_id
      WHERE r.sale_id = ?
      GROUP BY ri.sale_item_id`
  ).all(sale.id)) {
    returnedMap.set(Number(rr.sale_item_id), Number(rr.qty || 0));
  }

  const items = rawItems.map((it) => {
    const soldQty = Number(it.qty || 0);
    const returnedQty = pharmacy.round2(returnedMap.get(Number(it.id)) || 0);
    const returnableQty = pharmacy.round2(Math.max(0, soldQty - returnedQty));
    const unitRefund = soldQty > 0 ? pharmacy.round2(Number(it.amount || 0) / soldQty) : 0;
    return {
      ...it,
      sold_qty: soldQty,
      returned_qty: returnedQty,
      returnable_qty: returnableQty,
      unit_refund: unitRefund,
    };
  });

  const previousReturns = db.prepare(
    `SELECT r.*, u.name AS by_name
       FROM pharmacy_returns r LEFT JOIN users u ON u.id = r.created_by
      WHERE r.sale_id = ? ORDER BY r.id DESC`
  ).all(sale.id);

  res.json({ sale, items, previousReturns });
}));

router.post('/counter-sale/returns', requireRole('pharmacy', 'pharmacy_sales'), wrap((req, res) => {
  ensureReturnTables();
  const billNo = str(req.body.billNo, '').trim();
  const saleId = req.body.saleId ? int(req.body.saleId) : null;
  const sale = saleId
    ? db.prepare("SELECT * FROM pharmacy_sales WHERE id = ? AND sale_type = 'counter'").get(saleId)
    : db.prepare("SELECT * FROM pharmacy_sales WHERE LOWER(bill_no) = LOWER(?) AND sale_type = 'counter' ORDER BY id DESC LIMIT 1").get(billNo);
  if (!sale) throw notFound('Counter sale invoice not found.');
  if (sale.status === 'cancelled') throw conflict('Cancelled invoices cannot be returned.');

  const requested = Array.isArray(req.body.items) ? req.body.items : [];
  if (!requested.length) throw badRequest('Select at least one medicine quantity to return.');

  const reason = str(req.body.reason) || null;
  const refundMode = str(req.body.refundMode, 'cash') || 'cash';
  const returnNo = generate('pharmacyReturn');

  const out = db.transaction(() => {
    const returnedMap = new Map();
    for (const rr of db.prepare(
      `SELECT ri.sale_item_id, COALESCE(SUM(ri.qty), 0) AS qty
         FROM pharmacy_return_items ri
         JOIN pharmacy_returns r ON r.id = ri.return_id
        WHERE r.sale_id = ?
        GROUP BY ri.sale_item_id`
    ).all(sale.id)) {
      returnedMap.set(Number(rr.sale_item_id), Number(rr.qty || 0));
    }

    const prepared = [];
    let totalRefund = 0;

    for (const reqIt of requested) {
      const saleItemId = int(reqIt.saleItemId);
      const qty = num(reqIt.qty, 0);
      if (!(qty > 0)) continue;

      const si = db.prepare(
        `SELECT i.*, dr.form, dr.strength, dr.pack_size, dr.units_per_pack
           FROM pharmacy_sale_items i
           LEFT JOIN drugs dr ON dr.id = i.drug_id
          WHERE i.id = ? AND i.sale_id = ?`
      ).get(saleItemId, sale.id);
      if (!si) throw notFound(`Invoice line #${saleItemId} not found.`);

      const soldQty = Number(si.qty || 0);
      const already = Number(returnedMap.get(Number(si.id)) || 0);
      const maxRet = pharmacy.round2(Math.max(0, soldQty - already));
      if (qty > maxRet + 0.0001) {
        throw badRequest(`Cannot return ${qty} of ${si.drug_name}; only ${maxRet} remaining on ${sale.bill_no}.`);
      }

      const meta = pharmacy.drugUnitMeta(si);
      const upp = meta.units_per_pack;
      const wholePack = upp > 1 && isWholePackUnit(si.unit);
      const packQty = wholePack ? pharmacy.round6(qty) : (upp > 1 ? pharmacy.round6(qty / upp) : pharmacy.round6(qty));
      const lineRefund = soldQty > 0 ? pharmacy.round2((Number(si.amount || 0) * qty) / soldQty) : 0;
      totalRefund = pharmacy.round2(totalRefund + lineRefund);

      prepared.push({ si, qty: pharmacy.round2(qty), packQty, lineRefund, meta, wholePack });
    }

    if (!prepared.length) throw badRequest('Enter a return quantity greater than 0.');

    const retInfo = db.prepare(
      `INSERT INTO pharmacy_returns
         (return_no, sale_id, bill_no, customer_name, customer_phone, refund_amount,
          refund_mode, reason, branch_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      returnNo, sale.id, sale.bill_no, sale.customer_name || null, sale.customer_phone || null,
      totalRefund, refundMode, reason, req.branchId ?? null, req.user.id
    );
    const returnId = retInfo.lastInsertRowid;

    for (const p of prepared) {
      db.prepare(
        `INSERT INTO pharmacy_return_items
           (return_id, sale_item_id, drug_id, batch_id, drug_name, batch_no, expiry_date,
            qty, pack_qty, unit, unit_mrp, refund_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        returnId, p.si.id, p.si.drug_id, p.si.batch_id, p.si.drug_name, p.si.batch_no,
        p.si.expiry_date, p.qty, p.packQty, p.si.unit || p.meta.unit_label, p.si.mrp, p.lineRefund
      );

      // Put returned medicine back into the exact batch it came from.
      db.prepare(
        'UPDATE drug_batches SET qty_available = ROUND(qty_available + ?, 6) WHERE id = ?'
      ).run(p.packQty, p.si.batch_id);

      const unitTxt = p.wholePack
        ? `${p.qty} ${p.meta.pack_label}(s)`
        : `${p.qty} ${p.si.unit || p.meta.unit_label}`;
      pharmacy.writeLedger({
        drugId: p.si.drug_id,
        batchId: p.si.batch_id,
        txnType: 'return',
        qtyDelta: p.packQty,
        refType: 'pharmacy_return',
        refId: returnId,
        userId: req.user.id,
        notes: `Return bill ${returnNo} (Invoice ${sale.bill_no}) — ${unitTxt}${reason ? ` · ${reason}` : ''}`,
      });
    }

    // Check if the entire invoice has now been returned.
    const allItems = db.prepare('SELECT id, qty FROM pharmacy_sale_items WHERE sale_id = ?').all(sale.id);
    const afterMap = new Map();
    for (const rr of db.prepare(
      `SELECT ri.sale_item_id, COALESCE(SUM(ri.qty), 0) AS qty
         FROM pharmacy_return_items ri
         JOIN pharmacy_returns r ON r.id = ri.return_id
        WHERE r.sale_id = ?
        GROUP BY ri.sale_item_id`
    ).all(sale.id)) {
      afterMap.set(Number(rr.sale_item_id), Number(rr.qty || 0));
    }
    const fullyReturned = allItems.length > 0 && allItems.every(
      (it) => (afterMap.get(Number(it.id)) || 0) >= Number(it.qty || 0) - 0.0001
    );
    if (fullyReturned) {
      db.prepare("UPDATE pharmacy_sales SET status = 'returned' WHERE id = ?").run(sale.id);
    }

    return { returnId, returnNo, totalRefund, fullyReturned, itemsCount: prepared.length };
  })();

  audit.log(req, 'counter_return', 'pharmacy_return', out.returnId, {
    returnNo: out.returnNo, billNo: sale.bill_no, refund: out.totalRefund, items: out.itemsCount,
  });

  const created = db.prepare(
    `SELECT r.*, u.name AS by_name
       FROM pharmacy_returns r LEFT JOIN users u ON u.id = r.created_by
      WHERE r.id = ?`
  ).get(out.returnId);
  created.items = db.prepare('SELECT * FROM pharmacy_return_items WHERE return_id = ? ORDER BY id').all(out.returnId);

  res.status(201).json({ returnBill: created, fullyReturned: out.fullyReturned });
}));

router.get('/sales', rxRoles, wrap((req, res) => {
  const { limit, offset } = paging(req.query, 50);
  const type = str(req.query.type);
  const date = str(req.query.date);
  const from = str(req.query.from) || date;
  const to = str(req.query.to) || date;
  const rows = db.prepare(
    `SELECT s.*, p.uhid, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name,
            p.phone AS patient_phone, p.whatsapp AS patient_whatsapp, u.name AS by_name,
            inv.status AS invoice_status, inv.net AS invoice_net, inv.paid AS invoice_paid, inv.balance AS invoice_balance,
            (SELECT COUNT(*) FROM pharmacy_sale_items i WHERE i.sale_id = s.id) AS item_count
       FROM pharmacy_sales s
       LEFT JOIN patients p ON p.id = s.patient_id
       LEFT JOIN users u ON u.id = s.created_by
       LEFT JOIN invoices inv ON inv.id = s.invoice_id
      WHERE (? IS NULL OR s.sale_type = ?)
        AND (? IS NULL OR date(s.created_at) >= ?)
        AND (? IS NULL OR date(s.created_at) <= ?)
      ORDER BY s.id DESC LIMIT ? OFFSET ?`
  ).all(type, type, from, from, to, to, limit, offset);

  const invIds = [...new Set(rows.filter((r) => r.sale_type !== 'counter' && r.invoice_id).map((r) => r.invoice_id))];
  const payByInv = {};
  if (invIds.length) {
    const ph = invIds.map(() => '?').join(',');
    const payRows = db.prepare(
      `SELECT invoice_id, LOWER(mode) AS mode, COALESCE(SUM(amount), 0) AS amt
         FROM payments WHERE invoice_id IN (${ph}) GROUP BY invoice_id, LOWER(mode)`
    ).all(...invIds);
    for (const pr of payRows) {
      if (!payByInv[pr.invoice_id]) payByInv[pr.invoice_id] = {};
      payByInv[pr.invoice_id][pr.mode || 'cash'] = Number(pr.amt || 0);
    }
  }
  for (const r of rows) {
    const net = Number(r.net || 0);
    if (r.status === 'cancelled') {
      r.paid = 0;
      r.balance = 0;
      r.payments_by_mode = {};
      continue;
    }
    if (r.sale_type === 'counter' || !r.invoice_id) {
      const pd = pharmacy.round2(Number(r.paid_amount || 0));
      r.paid = pd;
      r.balance = pharmacy.round2(Math.max(0, net - pd));
      const m = String(r.payment_mode || 'cash').toLowerCase();
      r.payments_by_mode = pd > 0 ? { [m]: pd } : {};
    } else {
      const invNet = Number(r.invoice_net || 0);
      const invPaid = Number(r.invoice_paid || 0);
      const pd = r.invoice_status === 'cancelled'
        ? 0
        : pharmacy.round2(invNet > 0 ? Math.min(net, net * Math.min(1, invPaid / invNet)) : 0);
      r.paid = pd;
      r.balance = pharmacy.round2(Math.max(0, net - pd));
      const modes = {};
      const invModes = payByInv[r.invoice_id] || {};
      if (pd > 0 && invPaid > 0) {
        const share = pd / invPaid;
        for (const [m, amt] of Object.entries(invModes)) {
          const alloc = pharmacy.round2(amt * share);
          if (alloc > 0) modes[m] = alloc;
        }
      }
      r.payments_by_mode = modes;
    }
  }

  const today = db.prepare(
    `SELECT sale_type, COUNT(*) AS bills, COALESCE(SUM(net), 0) AS total
       FROM pharmacy_sales WHERE date(created_at) = date('now') GROUP BY sale_type`
  ).all().reduce((a, r) => ({ ...a, [r.sale_type]: { bills: r.bills, total: r.total } }), {});

  res.json({
    rows,
    today: {
      prescription: today.prescription || { bills: 0, total: 0 },
      counter: today.counter || { bills: 0, total: 0 },
    },
  });
}));

router.get('/sales/:id', rxRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const sale = db.prepare(
    `SELECT s.*, p.uhid, p.first_name, p.last_name, p.phone, p.whatsapp FROM pharmacy_sales s
       LEFT JOIN patients p ON p.id = s.patient_id WHERE s.id = ?`
  ).get(id);
  if (!sale) throw notFound('Pharmacy bill not found');
  sale.items = db.prepare('SELECT * FROM pharmacy_sale_items WHERE sale_id = ? ORDER BY id').all(id);
  res.json(sale);
}));

/**
 * Everything a GST tax invoice must carry, assembled server-side so the printed
 * bill and the books can never drift apart. Rule 46 of the CGST Rules wants the
 * supplier's name/address/GSTIN, a consecutive serial number and date, the
 * recipient's details, HSN, taxable value, the rate-wise tax split, the total
 * in words, the place of supply and whether reverse charge applies. A chemist
 * additionally shows batch, expiry and the drug licence numbers.
 */
router.get('/sales/:id/invoice', rxRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const sale = db.prepare(
    `SELECT s.*, u.name AS billed_by,
            p.uhid, p.address AS patient_address,
            p.first_name, p.last_name, p.dob, p.gender, p.aadhaar_number,
            (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name,
            p.phone AS patient_phone, p.whatsapp AS patient_whatsapp,
            v.visit_no, d.name AS doctor_name, d.staff_code AS doctor_code
       FROM pharmacy_sales s
       LEFT JOIN users u ON u.id = s.created_by
       LEFT JOIN patients p ON p.id = s.patient_id
       LEFT JOIN visits v ON v.id = s.visit_id
       LEFT JOIN users d ON d.id = v.doctor_id
      WHERE s.id = ?`
  ).get(id);
  if (!sale) throw notFound('Pharmacy bill not found');

  const items = db.prepare(
    `SELECT i.*, dr.generic_name, dr.form, dr.strength, dr.manufacturer, dr.schedule_type,
            dr.pack_size, dr.units_per_pack,
            COALESCE(dr.mfr, b.mfr, '') AS mfr,
            COALESCE(i.hsn, dr.hsn, '3004') AS hsn_code
       FROM pharmacy_sale_items i
       LEFT JOIN drugs dr ON dr.id = i.drug_id
       LEFT JOIN drug_batches b ON b.id = i.batch_id
      WHERE i.sale_id = ? ORDER BY i.id`
  ).all(id);

  // Older bills predate the stored split; derive it so they still print.
  for (const it of items) {
    if (!it.taxable) {
      const g = pharmacy.gstOnLine({ mrp: it.mrp, qty: it.qty, taxPct: it.tax_pct });
      Object.assign(it, { taxable: g.taxable, cgst: g.cgst, sgst: g.sgst });
    }
    if (!it.unit && it.form) {
      const meta = pharmacy.drugUnitMeta(it);
      if (meta.units_per_pack > 1) it.unit = meta.unit_label;
      else if (meta.is_ml) it.unit = 'ml';
    }
    it.tax = pharmacy.round2(it.cgst + it.sgst);
  }

  const summary = items.reduce((a, i) => ({
    taxable: pharmacy.round2(a.taxable + i.taxable),
    cgst: pharmacy.round2(a.cgst + i.cgst),
    sgst: pharmacy.round2(a.sgst + i.sgst),
    mrpTotal: pharmacy.round2(a.mrpTotal + i.mrp * i.qty),
    qty: pharmacy.round2(a.qty + i.qty),
  }), { taxable: 0, cgst: 0, sgst: 0, mrpTotal: 0, qty: 0 });

  // Rate-wise HSN table, from what was actually charged.
  const byRate = new Map();
  for (const i of items) {
    const key = `${i.tax_pct}|${i.hsn_code || ''}`;
    const row = byRate.get(key) || { rate: i.tax_pct, hsn: i.hsn_code || '3004', taxable: 0, cgst: 0, sgst: 0 };
    row.taxable = pharmacy.round2(row.taxable + i.taxable);
    row.cgst = pharmacy.round2(row.cgst + i.cgst);
    row.sgst = pharmacy.round2(row.sgst + i.sgst);
    byRate.set(key, row);
  }

  let payments = [];
  if (sale.invoice_id) {
    try {
      payments = db.prepare('SELECT * FROM invoice_payments WHERE invoice_id = ? ORDER BY id').all(sale.invoice_id);
    } catch (e) { payments = []; }
  }
  if (!payments.length && Number(sale.paid_amount) > 0) {
    payments = [{
      paid_at: sale.created_at,
      mode: sale.payment_mode || 'cash',
      reference: sale.payment_reference || '',
      amount: sale.paid_amount,
      receipt_no: sale.bill_no,
    }];
  }
  sale.payments = payments;
  sale.balance = Math.round((Number(sale.net || 0) - Number(sale.paid_amount || 0)) * 100) / 100;

  res.json({
    supplier: {
      ...config.pharmacy,
      state: config.clinic.state,
      stateCode: config.clinic.stateCode,
      clinicName: config.clinic.name,
    },
    clinic: clinic.profile(),
    sale,
    items,
    summary,
    hsnSummary: [...byRate.values()].sort((a, b) => a.rate - b.rate),
    amountInWords: pharmacy.amountInWords(sale.net),
    placeOfSupply: `${config.clinic.state} (${config.clinic.stateCode})`,
    reverseCharge: 'No',
    currencySymbol: config.clinic.currencySymbol,
  });
}));

router.get('/sales/:id/upi', rxRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const sale = db.prepare('SELECT * FROM pharmacy_sales WHERE id = ?').get(id);
  if (!sale) throw notFound('Pharmacy bill not found');

  const profile = clinic.profile();
  const balance = Math.max(0, pharmacy.round2(Number(sale.net || 0) - Number(sale.paid_amount || 0)));
  const uri = balance > 0 ? upi.link({
    upiId: profile.upiId, payeeName: profile.upiName, amount: balance,
    invoiceNo: sale.bill_no, note: `${sale.bill_no} ${profile.name || ''}`.trim(),
  }) : null;

  res.json({
    configured: Boolean(profile.upiId),
    invoiceNo: sale.bill_no,
    payee: profile.upiName || profile.name,
    upiId: profile.upiId || null,
    amount: balance,
    uri,
    svg: uri ? upi.qrSvg(uri) : null,
  });
}));

/*
 * ----------------------------------------------------- the bill, as a file
 *
 * The chemist's counter hands over a thermal roll. A patient who would rather
 * have the bill on their phone — to claim it, to show a relative, or simply
 * not to lose it — gets the same tax invoice as a PDF, with the batch numbers
 * and the tax split the printed one carries.
 *
 * Who may send it: the pharmacist who raised it and the cashier who may be
 * settling it, which is the counter either way.
 */
const billRoles = requireRole('pharmacy', 'pharmacy_sales', 'cashier');

router.get('/sales/:id/pdf', rxRoles, wrap((req, res) => {
  const doc = billShare.build('pharmacy_sale', int(req.params.id));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${doc.filename}"`);
  res.end(doc.content);
}));

/**
 * Send the pharmacy bill to a WhatsApp number.
 *
 * As with the clinic's bill, a refusal comes back as `sent: false` and a
 * reason rather than as an error: the counter has to hear it immediately,
 * because the alternative is a printed roll and the patient is still there.
 */
router.post('/sales/:id/whatsapp', billRoles, wrap(async (req, res) => {
  const id = int(req.params.id);
  const out = await billShare.sendToWhatsApp({
    kind: 'pharmacy_sale', refId: id, to: str(req.body.to), userId: req.user.id, baseUrl: requestBaseUrl(req),
  });
  audit.log(req, 'share', 'pharmacy_sale', id, {
    channel: 'whatsapp', to: out.to, sent: out.sent, docNo: out.docNo, error: out.error,
  });
  res.json(out);
}));

router.post('/sales/:id/share-link', billRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const out = billShare.linkOnly({ kind: 'pharmacy_sale', refId: id, userId: req.user.id, baseUrl: requestBaseUrl(req) });
  audit.log(req, 'share', 'pharmacy_sale', id, { channel: 'link', docNo: out.docNo });
  res.json(out);
}));

router.get('/sales/:id/shares', rxRoles, wrap((req, res) => {
  res.json(billShare.history('pharmacy_sale', int(req.params.id)));
}));

module.exports = router;
