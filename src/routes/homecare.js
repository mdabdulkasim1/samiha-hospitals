'use strict';
/**
 * Homecare scheduling, dispatch, field vitals/notes, and billing.
 */
const express = require('express');
const { db } = require('../db');
const { wrap, badRequest } = require('../lib/http');
const { requireRole, seesPrices } = require('../lib/auth');
const { required, str, int, num, oneOf } = require('../lib/validate');
const audit = require('../lib/audit');
const branches = require('../services/branches');
const homecare = require('../services/homecare');
const whatsapp = require('../services/whatsapp');
const scheduling = require('../services/scheduling');

const router = express.Router();

const adminOnly = requireRole('admin');
const viewRoles = requireRole('doctor', 'nurse', 'reception', 'lab', 'cashier', 'counselor');
const manageRoles = requireRole('doctor', 'nurse', 'reception', 'lab', 'cashier');
const clinicalRoles = requireRole('doctor', 'nurse');
const billRoles = requireRole('cashier', 'nurse');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

function opdSummaryForDoctor(doctorId) {
  const wk = db.prepare(
    `SELECT weekday, start_time, end_time FROM doctor_schedules
      WHERE doctor_id = ? AND active = 1 ORDER BY weekday, start_time`
  ).all(doctorId);
  if (wk.length) {
    const first = wk[0];
    return `${scheduling.to12h(first.start_time)} – ${scheduling.to12h(first.end_time)} (${wk.length}d/wk)`;
  }
  const av = db.prepare(
    `SELECT DISTINCT start_time, end_time FROM doctor_availability
      WHERE doctor_id = ? AND avail_date >= date('now')
      ORDER BY start_time LIMIT 1`
  ).get(doctorId);
  if (av) return `${scheduling.to12h(av.start_time)} – ${scheduling.to12h(av.end_time)} (OPD)`;
  return 'Not set';
}

router.get('/meta', viewRoles, wrap((req, res) => {
  const { doctors: hcDoctors } = homecare.homecareDoctors();
  const hcMap = new Map(hcDoctors.map((d) => [d.id, {
    ...d,
    opd_summary: opdSummaryForDoctor(d.id),
  }]));

  const staff = db.prepare(
    `SELECT u.id, u.name, u.role, d.code AS dept_code, d.name AS dept_name,
            dp.qualification, dp.specialization,
            COALESCE(dp.homecare_enabled, 0) AS homecare_enabled,
            dp.homecare_days, dp.homecare_start, dp.homecare_end, dp.homecare_slot_minutes
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
      WHERE u.active = 1 AND u.role IN ('doctor', 'nurse', 'lab')
      ORDER BY CASE WHEN COALESCE(dp.homecare_enabled, 0) = 1 OR d.code = 'HMC' THEN 0 ELSE 1 END,
               CASE u.role WHEN 'doctor' THEN 0 WHEN 'nurse' THEN 1 ELSE 2 END, u.name`
  ).all().map((s) => {
    const hc = hcMap.get(s.id);
    const opdSummary = s.role === 'doctor' ? (hc ? hc.opd_summary : opdSummaryForDoctor(s.id)) : null;
    return hc ? {
      ...s,
      homecare_enabled: 1,
      weekly: hc.weekly,
      hc_days: hc.hc_days,
      hc_start: hc.hc_start,
      hc_end: hc.hc_end,
      hc_slot_minutes: hc.hc_slot_minutes,
      schedule_label: hc.schedule_label,
      hours_label: hc.hours_label,
      opd_summary: opdSummary,
    } : { ...s, opd_summary: opdSummary };
  });

  const services = db.prepare(
    `SELECT id, code, name, bill_group, price, tax_pct
       FROM services
      WHERE active = 1 AND (bill_group = 'Homecare' OR code LIKE 'HC-%' OR LOWER(name) LIKE '%home%')
      ORDER BY bill_group DESC, name`
  ).all();

  if (!seesPrices(req.user)) {
    for (const s of services) s.price = null;
  }

  res.json({
    serviceTypes: homecare.SERVICE_TYPES,
    statuses: homecare.STATUSES,
    homecareDoctors: [...hcMap.values()],
    staff,
    services,
  });
}));

router.put('/doctors/:id/schedule', adminOnly, wrap((req, res) => {
  const doctorId = int(req.params.id);
  const user = db.prepare("SELECT id, name, role, active FROM users WHERE id = ? AND role = 'doctor'").get(doctorId);
  if (!user) throw badRequest('Doctor not found.');

  const updatedDoc = homecare.setDoctorSchedule(doctorId, {
    homecareEnabled: req.body.homecareEnabled,
    windows: req.body.windows,
    homecareDays: req.body.homecareDays,
    homecareStart: str(req.body.homecareStart),
    homecareEnd: str(req.body.homecareEnd),
    homecareSlotMinutes: req.body.homecareSlotMinutes,
    capOpdBeforeHomecare: req.body.capOpdBeforeHomecare,
  });

  audit.log(req, 'homecare_doctor_schedule', 'doctor', doctorId, {
    enabled: Boolean(req.body.homecareEnabled),
    windows: Array.isArray(req.body.windows) ? req.body.windows.length : undefined,
  });

  const { doctors } = homecare.homecareDoctors();
  res.json({
    ok: true,
    doctor: updatedDoc ? { ...updatedDoc, opd_summary: opdSummaryForDoctor(doctorId) } : null,
    homecareDoctors: doctors.map((d) => ({ ...d, opd_summary: opdSummaryForDoctor(d.id) })),
  });
}));

router.get('/slots', viewRoles, wrap((req, res) => {
  const doctorId = int(req.query.doctorId);
  const date = str(req.query.date) || today();
  if (!doctorId) throw badRequest('doctorId is required');
  const out = homecare.availableWindowsForDoctor(doctorId, date, {
    ignoreLeadBuffer: req.query.desk === '1',
  });
  res.json({
    date,
    doctor: out.doctor ? {
      id: out.doctor.id,
      name: out.doctor.name,
      qualification: out.doctor.qualification,
      specialization: out.doctor.specialization,
      schedule_label: out.doctor.schedule_label,
      hours_label: out.doctor.hours_label,
      weekly: out.doctor.weekly,
      hc_days: out.doctor.hc_days,
    } : null,
    reason: out.reason,
    windows: out.windows,
    slots: out.slots,
  });
}));

router.get('/', viewRoles, wrap((req, res) => {
  const scope = branches.scope(req);
  const out = homecare.list({
    date: str(req.query.date) || undefined,
    from: str(req.query.from) || undefined,
    to: str(req.query.to) || undefined,
    status: str(req.query.status) || undefined,
    staffId: req.query.staffId ? int(req.query.staffId) : undefined,
    q: str(req.query.q) || undefined,
    branchSql: branches.clause(scope.branchId, 'h'),
  });
  if (!seesPrices(req.user)) {
    for (const r of out.rows) {
      r.service_price = null;
      r.invoice_net = null;
      r.invoice_balance = null;
    }
  }
  res.json({ ...out, branch: scope.branch || null });
}));

router.get('/:id', viewRoles, wrap((req, res) => {
  const row = homecare.getById(int(req.params.id));
  if (!seesPrices(req.user)) {
    row.service_price = null;
    row.invoice_net = null;
    row.invoice_balance = null;
  }
  res.json(row);
}));

router.post('/', manageRoles, wrap((req, res) => {
  required(req.body, ['address']);
  if (!req.body.patientId && (!req.body.patientName || !req.body.contactPhone)) {
    throw badRequest('Select a patient or enter patient name and contact phone.');
  }
  const scope = branches.scope(req);
  const created = homecare.createRequest({
    patientId: req.body.patientId ? int(req.body.patientId) : null,
    patientName: str(req.body.patientName),
    contactPhone: str(req.body.contactPhone),
    serviceType: oneOf(req.body.serviceType, homecare.SERVICE_TYPES.map((s) => s.value), 'serviceType') || 'doctor_visit',
    serviceId: req.body.serviceId ? int(req.body.serviceId) : null,
    assignedStaffId: req.body.assignedStaffId ? int(req.body.assignedStaffId) : null,
    scheduledDate: str(req.body.scheduledDate) || today(),
    timeSlot: str(req.body.timeSlot),
    address: str(req.body.address),
    landmark: str(req.body.landmark),
    notes: str(req.body.notes),
    source: 'desk',
    createdBy: req.user.id,
    branchId: req.branchId || scope.branchId || null,
  });
  audit.log(req, 'homecare_create', 'homecare_visits', created.id, { hcNo: created.hc_no });
  res.status(201).json(created);
}));

router.patch('/:id', manageRoles, wrap(async (req, res) => {
  const id = int(req.params.id);
  const before = homecare.getById(id);
  const updated = homecare.updateVisit(id, {
    serviceType: req.body.serviceType,
    serviceId: req.body.serviceId !== undefined ? (req.body.serviceId ? int(req.body.serviceId) : null) : undefined,
    assignedStaffId: req.body.assignedStaffId !== undefined ? (req.body.assignedStaffId ? int(req.body.assignedStaffId) : null) : undefined,
    scheduledDate: req.body.scheduledDate !== undefined ? str(req.body.scheduledDate) : undefined,
    timeSlot: req.body.timeSlot,
    address: req.body.address,
    landmark: req.body.landmark,
    notes: req.body.notes,
    visitSummary: req.body.visitSummary,
    status: req.body.status !== undefined ? oneOf(req.body.status, homecare.STATUSES, 'status') : undefined,
    cancelReason: req.body.cancelReason,
  });
  audit.log(req, 'homecare_update', 'homecare_visits', id, { status: updated.status });

  // Optional WhatsApp update when requested by user or transitioning to dispatched
  if (req.body.notifyWhatsapp && updated.contact_phone && before.status !== updated.status) {
    const statusText = updated.status === 'dispatched'
      ? `Our Homecare team${updated.assigned_staff_name ? ` (${updated.assigned_staff_name})` : ''} is on the way for your visit (${updated.hc_no}).`
      : updated.status === 'scheduled'
        ? `Your Homecare visit (${updated.hc_no}) is scheduled for ${updated.scheduled_date}${updated.time_slot ? ` (${updated.time_slot})` : ''}${updated.assigned_staff_name ? ` with ${updated.assigned_staff_name}` : ''}.`
        : updated.status === 'completed'
          ? `Your Homecare visit (${updated.hc_no}) has been completed. Wishing you a speedy recovery.`
          : null;
    if (statusText) {
      whatsapp.send(updated.contact_phone, statusText).catch((err) =>
        console.warn('[homecare] whatsapp notify:', err.message));
    }
  }
  res.json(updated);
}));

router.post('/:id/vitals', clinicalRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const updated = homecare.recordVitals(id, req.body, req.user.id);
  audit.log(req, 'homecare_vitals', 'homecare_visits', id, { vitalsId: updated.vitals_id });
  res.status(201).json(updated);
}));

router.post('/:id/bill', billRoles, wrap((req, res) => {
  const id = int(req.params.id);
  const result = homecare.createBill(id, {
    serviceId: req.body.serviceId ? int(req.body.serviceId) : null,
    extraDescription: str(req.body.extraDescription),
    extraAmount: num(req.body.extraAmount, 0),
    createdBy: req.user.id,
  });
  audit.log(req, 'homecare_bill', 'homecare_visits', id, { invoiceId: result.invoice.id });
  res.status(201).json(result);
}));

module.exports = router;
