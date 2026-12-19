'use strict';
/**
 * Sending a bill to a patient's phone instead of printing it.
 *
 * The clinic prints two or three hundred bills a month, nearly all of which
 * are read once and thrown away before the patient reaches the gate. This is
 * the other way out of the counter: the same bill, as a PDF, sent to a
 * WhatsApp number the cashier types in.
 *
 * Three things matter here beyond the sending.
 *
 * The file is built once and kept. WhatsApp fetches the link to attach the
 * document, but the patient keeps that link in their chat and may open it a
 * year later; what they get then must be the bill that was sent, not the
 * bill as the system would draw it today.
 *
 * The link is the only key to it, so it is 22 random characters and it
 * expires. A patient's medical spending should not sit on the open internet
 * for ever because nobody thought about the end of it.
 *
 * And a send that fails has to be said out loud. WhatsApp will not deliver a
 * free-form message to somebody who has not written to the clinic in the last
 * 24 hours, which is most patients at a counter. When that happens the
 * cashier needs to know at once, while the patient is still standing there
 * and paper is still an option.
 */
const crypto = require('crypto');
const { db } = require('../db');
const config = require('../config');
const billing = require('./billing');
const clinic = require('./clinic');
const pharmacy = require('./pharmacy');
const upi = require('./upi');
const whatsapp = require('./whatsapp');
const invoicePdf = require('../lib/invoicePdf');
const { labReportPdf } = require('../lib/labReportPdf');
const labOrders = require('./labOrders');
const { badRequest, notFound } = require('../lib/http');

/** How long a sent bill stays fetchable. Long enough for a reimbursement. */
const LINK_DAYS = Number(process.env.BILL_LINK_DAYS || 90);

const KINDS = {
  invoice: { label: 'Invoice', prefix: 'Invoice' },
  pharmacy_sale: { label: 'Pharmacy bill', prefix: 'Pharmacy-bill' },
  lab_report: { label: 'Diagnostic report', prefix: 'Lab-Report' },
};

/**
 * The number WhatsApp will accept.
 *
 * A cashier types what the patient reads off their phone: ten digits, or
 * with a zero in front, or with +91 already on it. WhatsApp wants the country
 * code and nothing else, and will silently fail to deliver to a bare
 * ten-digit number — the kind of failure nobody finds out about — so it is
 * put on here rather than hoped for.
 */
function dial(value) {
  const digits = String(value === null || value === undefined ? '' : value).replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

/** 128 bits of randomness, URL-safe: the only thing guarding the document. */
const newToken = () => crypto.randomBytes(16).toString('base64url');

const money = (v) => `${config.clinic.currencySymbol}${Number(v || 0).toLocaleString('en-IN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
})}`;

/**
 * The clinic's tax invoice as a PDF, with its UPI square if anything is owed.
 */
function buildInvoice(id) {
  const inv = billing.fullInvoice(id);
  if (!inv) throw notFound('Invoice not found');

  const profile = clinic.profile();
  const amount = billing.round2(Math.max(inv.balance, 0));
  const uri = amount > 0 && profile.upiId ? upi.link({
    upiId: profile.upiId, payeeName: profile.upiName, amount,
    invoiceNo: inv.invoice_no, note: `${inv.invoice_no} ${profile.name || ''}`.trim(),
  }) : null;

  return {
    docNo: inv.invoice_no,
    filename: `${KINDS.invoice.prefix}-${inv.invoice_no}.pdf`,
    content: invoicePdf.clinicInvoice(inv, {
      clinic: profile,
      pay: uri ? {
        matrix: upi.qrMatrix(uri), amount, upiId: profile.upiId, payee: profile.upiName,
      } : null,
    }),
    patientName: `${inv.first_name || ''} ${inv.last_name || ''}`.trim(),
    suggestedNumber: inv.whatsapp || inv.phone || null,
    net: inv.net,
    balance: inv.balance,
  };
}

/**
 * The pharmacy's GST tax invoice as a PDF.
 *
 * Assembled the same way the printed one is — rate-wise tax split and all —
 * rather than read off the sale row, because a bill raised before the stored
 * split existed still has to come out right.
 */
function buildPharmacySale(id) {
  const sale = db.prepare(
    `SELECT s.*, u.name AS billed_by, p.uhid, p.address AS patient_address,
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
  }), { taxable: 0, cgst: 0, sgst: 0 });

  const byRate = new Map();
  for (const i of items) {
    const key = `${i.tax_pct}|${i.hsn_code || ''}`;
    const row = byRate.get(key)
      || { rate: i.tax_pct, hsn: i.hsn_code || '3004', taxable: 0, cgst: 0, sgst: 0 };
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

  const profile = clinic.profile();
  const balance = pharmacy.round2(Number(sale.net || 0) - Number(sale.paid_amount || 0));
  const uri = balance > 0.009 ? upi.uri({
    vpa: profile.upiId, payee: profile.upiName || profile.name,
    amount: balance,
    invoiceNo: sale.bill_no, note: `${sale.bill_no} ${profile.name || ''}`.trim(),
  }) : null;
  const pay = uri ? {
    uri,
    upiId: profile.upiId,
    payee: profile.upiName || profile.name,
    amount: balance,
    matrix: upi.matrix ? upi.matrix(uri) : null,
    svg: upi.qrSvg ? upi.qrSvg(uri) : null,
  } : null;

  const data = {
    supplier: {
      ...config.pharmacy,
      state: config.clinic.state,
      stateCode: config.clinic.stateCode,
    },
    clinic: profile,
    sale,
    items,
    summary,
    hsnSummary: [...byRate.values()].sort((a, b) => a.rate - b.rate),
    amountInWords: pharmacy.amountInWords(sale.net),
    placeOfSupply: `${config.clinic.state} (${config.clinic.stateCode})`,
    reverseCharge: 'No',
    pay,
  };

  return {
    docNo: sale.bill_no,
    filename: `${KINDS.pharmacy_sale.prefix}-${sale.bill_no}.pdf`,
    content: invoicePdf.pharmacyInvoice(data),
    patientName: (sale.patient_name || '').trim() || sale.customer_name || '',
    suggestedNumber: sale.patient_whatsapp || sale.patient_phone || sale.customer_phone || null,
    net: sale.net,
    balance,
  };
}

/** The diagnostic report as an A4 letterhead PDF. */
function buildLabReport(id) {
  const order = labOrders.reportData(id);
  const patientName = `${order.first_name || ''} ${order.last_name || ''}`.trim();
  return {
    docNo: order.order_no,
    filename: `${KINDS.lab_report.prefix}-${order.order_no}.pdf`,
    content: labReportPdf(order),
    patientName,
    suggestedNumber: order.whatsapp || order.phone || null,
    net: 0,
    balance: 0,
  };
}

/** The PDF for a document of any supported kind, built fresh. */
function build(kind, refId) {
  if (kind === 'invoice') return buildInvoice(refId);
  if (kind === 'pharmacy_sale') return buildPharmacySale(refId);
  if (kind === 'lab_report') return buildLabReport(refId);
  throw badRequest(`Unknown document kind: ${kind}`);
}

const linkFor = (token, baseUrl = config.appUrl) => `${String(baseUrl || config.appUrl).replace(/\/$/, '')}/d/${token}`;
const isLocalUrl = (u) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(u || ''));

/**
 * Empty out the bills whose links have run out.
 *
 * The row stays, so the counter can still see that a bill was sent, to whom
 * and when. The document itself goes: once nobody can open it there is no
 * reason for the clinic to keep a copy of a patient's bill in a column, and
 * a few hundred a month would otherwise grow the database for ever.
 */
function prune() {
  return db.prepare(
    `UPDATE document_shares SET content = NULL
      WHERE content IS NOT NULL AND expires_at IS NOT NULL
        AND datetime(expires_at) < datetime('now')`
  ).run().changes;
}

/** Store a built bill against a fresh token and return the row. */
function store({ kind, refId, doc, waNumber, channel, userId }) {
  prune();
  const token = newToken();
  const expires = new Date(Date.now() + LINK_DAYS * 86400000).toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const info = db.prepare(
    `INSERT INTO document_shares
       (token, kind, ref_id, doc_no, filename, content, bytes, wa_number, channel, sent_by, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(token, kind, refId, doc.docNo, doc.filename, doc.content, doc.content.length,
    waNumber || null, channel, userId || null, expires);
  return db.prepare('SELECT * FROM document_shares WHERE id = ?').get(info.lastInsertRowid);
}

/**
 * What the patient reads above the attachment.
 *
 * It says what is still owed, because a bill sent to a phone is often read
 * after the patient has left, and "nothing further to pay" is the single
 * thing they most want to know.
 */
function caption(kind, doc) {
  const name = clinic.profile().name;
  if (kind === 'lab_report') {
    return `${name} — Diagnostic Report ${doc.docNo}`
      + (doc.patientName ? `\nPatient: ${doc.patientName}` : '')
      + '\nYour diagnostic report is attached as a PDF.';
  }
  const head = kind === 'pharmacy_sale'
    ? `${config.pharmacy.name} — bill ${doc.docNo}`
    : `${name} — bill ${doc.docNo}`;
  const owed = Number(doc.balance) > 0.009
    ? `Balance to pay: ${money(doc.balance)}.`
    : 'Paid in full — nothing further to pay.';
  return `${head}\nTotal ${money(doc.net)}. ${owed}\nThe bill is attached as a PDF.`;
}

/**
 * Send a bill to a number.
 *
 * The document goes first and a short line follows it with the link, so the
 * bill is still reachable if the patient clears the attachment or reads it on
 * a device that will not open one. Both are recorded in the conversation.
 */
/**
 * What goes into the approved template's {{1}}, {{2}}…
 *
 * The order is set in configuration rather than here, because the template
 * is written and approved in Meta Business Manager by whoever set the
 * account up, and a clinic whose approved wording has three variables
 * instead of four should not need the code changed.
 */
function templateParams(kind, doc, url = '') {
  const owed = Number(doc.balance) > 0.009
    ? `Balance to pay: ${money(doc.balance)}`
    : 'Paid in full - nothing further to pay';
  const values = {
    patient: doc.patientName || 'Patient',
    billNo: doc.docNo,
    orderNo: doc.docNo,
    total: money(doc.net),
    balance: owed,
    clinic: kind === 'pharmacy_sale' ? config.pharmacy.name : clinic.profile().name,
    date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    url,
  };
  const tpl = kind === 'lab_report' ? config.whatsapp.labTemplate : config.whatsapp.billTemplate;
  return String((tpl && tpl.body) || '')
    .split('|').map((part) => part.trim()).filter(Boolean)
    .map((part) => part.replace(/\{(\w+)\}/g, (_, key) => (
      values[key] === undefined ? '' : String(values[key]))));
}

/** Whether a template has been named for this document kind, and is therefore available. */
const templateReady = (kind = 'invoice') => Boolean(String(
  (kind === 'lab_report' ? config.whatsapp.labTemplate?.name : config.whatsapp.billTemplate?.name) || ''
).trim());

async function sendToWhatsApp({ kind, refId, to, userId, baseUrl = null }) {
  const number = dial(to);
  if (!number) throw badRequest('Enter the patient\'s WhatsApp number — ten digits, or with its country code.');

  const doc = build(kind, refId);
  const share = store({ kind, refId, doc, waNumber: number, channel: 'whatsapp', userId });
  const effectiveBase = baseUrl || config.appUrl;
  const url = linkFor(share.token, effectiveBase);
  const note = caption(kind, doc);
  const windowOpen = whatsapp.hasRecentInbound(number, 24);
  const canTemplate = templateReady(kind);
  const tpl = kind === 'lab_report' ? config.whatsapp.labTemplate : config.whatsapp.billTemplate;

  let via = 'document';
  let message;
  // If we know the 24-hour window isn't open on this DB and a template is configured,
  // send via the approved template straight away so Meta doesn't drop a free-form message.
  if (!windowOpen && canTemplate) {
    via = 'template';
    message = await whatsapp.sendDocumentTemplate(number, {
      name: tpl.name.trim(),
      language: tpl.language,
      link: url,
      filename: doc.filename,
      params: templateParams(kind, doc, url),
      body: note,
      content: doc.content,
    });
  } else {
    message = await whatsapp.sendDocument(number, {
      link: url, filename: doc.filename, caption: note, content: doc.content,
    });
  }
  let failed = Boolean(message && message.status === 'failed');

  const windowClosed = failed && whatsapp.isWindowClosed({ message: message.error });
  if (windowClosed && canTemplate && via !== 'template') {
    const sentUnder = await whatsapp.sendDocumentTemplate(number, {
      name: tpl.name.trim(),
      language: tpl.language,
      link: url,
      filename: doc.filename,
      params: templateParams(kind, doc, url),
      body: note,
      content: doc.content,
    });
    if (sentUnder) {
      message = sentUnder;
      via = 'template';
      failed = sentUnder.status === 'failed';
    }
  }

  if (message) {
    db.prepare('UPDATE document_shares SET message_id = ? WHERE id = ?').run(message.id, share.id);
  }
  const localOnly = isLocalUrl(effectiveBase);
  if (!failed && !localOnly && via === 'document') {
    // Only send the clickable URL as free-form text when the 24-hour window is open
    // and the URL is reachable from a patient's phone (non-localhost).
    const docLabel = kind === 'lab_report' ? 'diagnostic report' : 'bill';
    await whatsapp.send(number, `Your ${docLabel} ${doc.docNo} can also be opened here:\n${url}\n`
      + `The link works for ${LINK_DAYS} days.`);
  }

  return {
    sent: !failed,
    via: failed ? null : via,
    token: share.token,
    url,
    filename: doc.filename,
    docNo: doc.docNo,
    to: number,
    provider: config.whatsapp.provider,
    expiresAt: share.expires_at,
    error: failed ? message.error : null,
    windowClosed: Boolean(windowClosed),
    windowOpen: Boolean(windowOpen),
    isLocalUrl: localOnly,
    clinicNumber: config.clinic.whatsappNumber || config.clinic.phone || '',
    templateReady: canTemplate,
    templateName: canTemplate && tpl ? tpl.name.trim() : '',
  };
}

/** A link with nothing sent: the counter shows the patient a QR, or copies it. */
function linkOnly({ kind, refId, userId, baseUrl = null }) {
  const doc = build(kind, refId);
  const share = store({ kind, refId, doc, waNumber: null, channel: 'link', userId });
  return {
    token: share.token, url: linkFor(share.token, baseUrl || config.appUrl), filename: doc.filename,
    docNo: doc.docNo, expiresAt: share.expires_at,
  };
}

/**
 * The stored file behind a token, if the link is still good.
 *
 * Expiry is checked in SQLite rather than in JavaScript so it is decided by
 * the same clock that wrote the row.
 */
function fetch(token) {
  const row = db.prepare(
    `SELECT * FROM document_shares
      WHERE token = ? AND content IS NOT NULL
        AND (expires_at IS NULL OR datetime(expires_at) >= datetime('now'))`
  ).get(String(token || ''));
  if (!row) return null;
  db.prepare(
    "UPDATE document_shares SET downloads = downloads + 1, last_seen_at = datetime('now') WHERE id = ?"
  ).run(row.id);
  return row;
}

/** Whether a token exists at all — so an expired link can say so. */
const expired = (token) => Boolean(
  db.prepare('SELECT 1 FROM document_shares WHERE token = ?').get(String(token || ''))
);

/** Every copy of one bill that has gone out, newest first. */
function history(kind, refId) {
  return db.prepare(
    `SELECT s.id, s.token, s.wa_number, s.channel, s.created_at, s.expires_at, s.downloads,
            s.last_seen_at, u.name AS sent_by, m.status, m.error
       FROM document_shares s
       LEFT JOIN users u ON u.id = s.sent_by
       LEFT JOIN whatsapp_messages m ON m.id = s.message_id
      WHERE s.kind = ? AND s.ref_id = ?
      ORDER BY s.id DESC`
  ).all(kind, refId).map((r) => ({ ...r, url: linkFor(r.token) }));
}

module.exports = {
  build, sendToWhatsApp, linkOnly, fetch, expired, history, linkFor, dial, prune,
  templateParams, templateReady, LINK_DAYS,
};
