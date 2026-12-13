'use strict';
/**
 * Diagnostic / Laboratory report as an A4 PDF on the Samiha Polyclinic
 * letterhead (header, center building watermark, and services footer on
 * every page).
 *
 * Built with the zero-dependency Document writer in ./pdf.js so the exact same
 * PDF can be served inline to the browser ("Print PDF") and attached as a
 * document on WhatsApp ("Send to WhatsApp").
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');
const { Document } = require('./pdf');

const INK = '#16232B';
const SLATE = '#37474F';
const MUTED = '#546E7A';
const LABEL = '#6C7D86';
const SUBTLE = '#78909C';
const RULE = '#D5DEE2';
const HAIR = '#E4EAED';
const BRAND = '#9E1B34';
const TEAL = '#176B7C';
const HIGH_COL = '#B03A2E';
const LOW_COL = '#B26A00';
const SUBGRP_BG = '#F4F7F9';
const ABNORMAL_BG = '#FAF3F4';

const ASSETS_DIR = path.join(config.root, 'public', 'assets');
let cachedAssets = null;

function loadLetterheadAssets() {
  if (cachedAssets) return cachedAssets;
  cachedAssets = {
    header: fs.readFileSync(path.join(ASSETS_DIR, 'letterhead-header.jpg')),
    footer: fs.readFileSync(path.join(ASSETS_DIR, 'letterhead-footer.jpg')),
    watermark: fs.readFileSync(path.join(ASSETS_DIR, 'letterhead-watermark.jpg')),
  };
  return cachedAssets;
}

/** Normalize characters outside WinAnsi so clinical units/operators stay legible. */
function cleanText(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/\u03bc/g, '\u00b5') // Greek mu -> micro sign
    .replace(/\u2264/g, '<=')
    .replace(/\u2265/g, '>=')
    .replace(/\u2192/g, '->')
    .replace(/\u2191/g, '(H)')
    .replace(/\u2193/g, '(L)');
}

function wrapLines(doc, text, maxWidth, font = 'regular', size = 8.5) {
  const s = cleanText(text);
  if (!s.trim()) return [];
  const out = [];
  for (const rawLine of s.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const wrapped = doc.wrap(trimmed, maxWidth, font, size);
    for (const w of wrapped) out.push(w);
  }
  return out;
}

const titleise = (s) => String(s || '')
  .replace(/[_-]+/g, ' ')
  .replace(/\b\w/g, (c) => c.toUpperCase());

function formatDateTime(value) {
  if (!value) return '—';
  const iso = String(value).includes('T') ? String(value) : String(value).replace(' ', 'T');
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return cleanText(value);
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true,
  });
}

function formatAadhaar(value) {
  const raw = String(value || '').replace(/[\s-]/g, '');
  if (!/^\d{12}$/.test(raw)) return '—';
  return `${raw.slice(0, 4)} ${raw.slice(4, 8)} ${raw.slice(8)}`;
}

function bmiBand(bmi) {
  const n = Number(bmi) || 0;
  if (!n) return '';
  if (n < 18.5) return 'underweight';
  if (n < 23) return 'normal';
  if (n < 25) return 'overweight';
  return 'obese';
}

const isImaging = (item) => ['radiology', 'cardiology'].includes(String(item.category || '').toLowerCase());

const byTestOrder = (a, b) =>
  ((a.test_sort_order ?? a.sort_order ?? 0) - (b.test_sort_order ?? b.sort_order ?? 0))
  || (a.id - b.id);

const distinctSubGroup = (child, parent) => {
  const sg = String((child && child.sub_group) || '').trim();
  if (!sg) return '';
  if (parent && (sg === parent.sub_group || sg === parent.name || sg === parent.discipline)) return '';
  return sg;
};

const DISCIPLINE_ORDER = [
  'Haematology', 'Clinical Biochemistry', 'Serology & Immunology',
  'Clinical Pathology', 'Microbiology', 'Molecular Biology',
  'Histopathology & Cytology', 'Cardiology', 'Radiology',
];

/** Stamp the clinic's letterhead header, center building watermark, and footer on the active page. */
function drawLetterheadPage(doc, imgs) {
  // 1. Watermark first so all content paints cleanly on top of it.
  const wmW = 489.6;
  const wmH = wmW * (imgs.watermark.height / imgs.watermark.width);
  const wmX = (doc.width - wmW) / 2;
  const wmY = 252;
  doc.image(imgs.watermark, wmX, wmY, wmW, wmH);

  // 2. Top letterhead header (full A4 width).
  const hdrH = doc.width * (imgs.header.height / imgs.header.width);
  doc.image(imgs.header, 0, 0, doc.width, hdrH);

  // 3. Bottom letterhead footer (full A4 width).
  const ftrH = doc.width * (imgs.footer.height / imgs.footer.width);
  doc.image(imgs.footer, 0, doc.height - ftrH, doc.width, ftrH);
}

/** 4-column patient demographic & order header strip. */
function drawPatientStrip(doc, o) {
  const age = o.age_years ? `${o.age_years} yrs` : '—';
  const vt = o.vitals || {};
  const weightStr = vt.weight_kg ? `${Number(vt.weight_kg).toFixed(1)} kg` : '—';
  const heightStr = vt.height_cm ? `${Math.round(Number(vt.height_cm))} cm` : '—';
  const bmiStr = vt.bmi ? `${Number(vt.bmi).toFixed(1)} (${bmiBand(vt.bmi)})` : '—';
  const patientName = `${o.first_name || ''} ${o.last_name || ''}`.trim() || o.patient_name || '—';
  const referred = o.doctor_name || o.doctor_code || (
    o.referred_by === 'external'
      ? (o.referrer_name || 'Outside referral')
      : (o.referred_by === 'self' ? 'Self' : '—')
  );

  const cells = [
    { label: 'Patient', value: patientName, span: 2, lead: true },
    { label: 'Age / Sex', value: `${age} · ${titleise(o.gender || '—')}`, span: 1 },
    { label: 'Weight', value: weightStr, span: 1 },
    { label: 'Height', value: heightStr, span: 1 },
    { label: 'BMI', value: bmiStr, span: 1 },
    { label: 'UHID', value: o.uhid || '—', span: 1 },
    { label: 'Aadhaar', value: formatAadhaar(o.aadhaar_number), span: 1 },
    { label: 'Reported', value: formatDateTime(o.reported_at || o.ordered_at), span: 1 },
    { label: 'Order', value: o.order_no || '—', span: 1 },
    { label: 'Referred by', value: referred, span: 2 },
  ];

  const cols = 4;
  const gap = 10;
  const colW = (doc.inner - gap * (cols - 1)) / cols;
  let col = 0;
  let rowY = doc.y;
  let rowH = 22;

  const flushRow = () => {
    rowY += rowH + 3;
    col = 0;
    rowH = 22;
  };

  for (const cell of cells) {
    if (col + cell.span > cols) flushRow();
    const x = doc.margin + col * (colW + gap);
    const w = cell.span === 2 ? colW * 2 + gap : colW;
    doc.text(cleanText(cell.label).toUpperCase(), x, rowY + 6, {
      font: 'bold', size: 6.4, color: LABEL, letterSpacing: 0.6,
    });
    const valSize = cell.lead ? 11.5 : 8.6;
    const lines = wrapLines(doc, cell.value || '—', w - 2, 'bold', valSize);
    const showLines = lines.length ? lines.slice(0, 2) : ['—'];
    showLines.forEach((ln, idx) => {
      doc.text(ln, x, rowY + 15 + idx * (valSize * 1.2), {
        font: 'bold', size: valSize, color: INK,
      });
    });
    rowH = Math.max(rowH, 16 + showLines.length * (valSize * 1.25));
    col += cell.span;
    if (col >= cols) flushRow();
  }
  if (col > 0) flushRow();

  doc.y = rowY + 2;
  doc.line(doc.margin, doc.y, doc.right, doc.y, { color: RULE, width: 1 });
  doc.y += 10;
}

/** Build the ordered flat render list for one discipline table. */
function buildMeasuredRows(blocks, kidsMap) {
  const rows = [];

  const pushItem = (item, indent) => {
    rows.push({ kind: 'item', item, indent });
  };

  const pushGroup = (panel, under) => {
    let lastGrp = '';
    for (const k of under) {
      const subKids = kidsMap.get(k.id) || [];
      if (subKids.length) {
        pushNode(k);
        continue;
      }
      const grp = distinctSubGroup(k, panel);
      if (grp && grp !== lastGrp) {
        rows.push({ kind: 'subgrp', title: grp });
        lastGrp = grp;
      }
      pushItem(k, true);
    }
  };

  const pushNode = (i) => {
    const under = (kidsMap.get(i.id) || []).slice().sort(byTestOrder);
    if (!under.length) {
      pushItem(i, false);
      return;
    }
    const isPkg = under.some((k) => (kidsMap.get(k.id) || []).length > 0)
      || i.bill_group === 'Health packages';
    if (isPkg) {
      rows.push({ kind: 'panel', title: i.test_name });
      for (const k of under) pushNode(k);
      return;
    }
    if (i.result_value) {
      pushItem(i, false);
    } else {
      rows.push({ kind: 'panel', title: i.test_name });
    }
    pushGroup(i, under);
    if (i.sample_type) {
      rows.push({ kind: 'sample', text: i.sample_type });
    }
  };

  for (const b of blocks) pushNode(b);
  return rows;
}

/** Draw all measured disciplines in order. */
function drawMeasuredSections(doc, measured) {
  const kidsMap = new Map();
  for (const i of measured) {
    if (!i.parent_item_id) continue;
    if (!kidsMap.has(i.parent_item_id)) kidsMap.set(i.parent_item_id, []);
    kidsMap.get(i.parent_item_id).push(i);
  }
  for (const arr of kidsMap.values()) arr.sort(byTestOrder);

  const topItems = [];
  for (const i of measured) {
    if (i.parent_item_id) continue;
    const kids = kidsMap.get(i.id) || [];
    const isPkg = kids.length && (i.bill_group === 'Health packages'
      || kids.some((k) => (kidsMap.get(k.id) || []).length > 0));
    if (isPkg) {
      for (const k of kids) topItems.push(k);
    } else {
      topItems.push(i);
    }
  }

  const groups = new Map();
  for (const block of topItems) {
    const key = block.discipline || 'Laboratory';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(block);
  }
  const order = [...groups.keys()].sort((a, b) => {
    const ia = DISCIPLINE_ORDER.indexOf(a);
    const ib = DISCIPLINE_ORDER.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.localeCompare(b);
  });

  // Column widths summing to doc.inner (523.276 pt on A4 with 36 pt side margins)
  const wTotal = doc.inner;
  const cols = [
    { key: 'test', title: 'TEST DESCRIPTION', width: Math.round(wTotal * 0.35), align: 'left' },
    { key: 'val', title: 'VALUE(S)', width: Math.round(wTotal * 0.14), align: 'right' },
    { key: 'unit', title: 'UNIT(S)', width: Math.round(wTotal * 0.13), align: 'left' },
    { key: 'ref', title: 'BIOLOGICAL REFERENCE INTERVAL', width: Math.round(wTotal * 0.28), align: 'left' },
  ];
  cols.push({
    key: 'flag',
    title: 'FLAG',
    width: wTotal - cols.reduce((s, c) => s + c.width, 0),
    align: 'right',
  });

  const colX = [];
  let cx = doc.margin;
  for (const c of cols) { colX.push(cx); cx += c.width; }

  const drawTableHeader = () => {
    cols.forEach((c, idx) => {
      const padL = idx === 2 ? 10 : 4;
      const padR = idx === 1 ? 8 : 4;
      const tx = c.align === 'right' ? colX[idx] + c.width - padR : colX[idx] + padL;
      doc.text(c.title, tx, doc.y + 7, {
        font: 'bold', size: 7, color: SLATE, letterSpacing: 0.4, align: c.align,
      });
    });
    doc.y += 11;
    doc.line(doc.margin, doc.y, doc.right, doc.y, { color: INK, width: 1.1 });
    doc.y += 3;
  };

  for (const secName of order) {
    const blocks = groups.get(secName);
    const renderRows = buildMeasuredRows(blocks, kidsMap);
    const standaloneSamples = [...new Set(
      blocks.filter((b) => !(kidsMap.get(b.id) || []).length && b.sample_type).map((b) => b.sample_type)
    )];

    doc.ensure(46);
    doc.y += 4;
    doc.text(cleanText(secName).toUpperCase(), doc.margin, doc.y + 9, {
      font: 'bold', size: 9.5, color: BRAND, align: 'center', width: doc.inner, letterSpacing: 0.9,
    });
    doc.y += 13;
    doc.line(doc.margin, doc.y, doc.right, doc.y, { color: '#C9D4D9', width: 0.9 });
    doc.y += 5;

    drawTableHeader();

    for (let ri = 0; ri < renderRows.length; ri += 1) {
      const entry = renderRows[ri];

      if (entry.kind === 'panel') {
        const h = 18;
        if (doc.y + h + 20 > doc.bottom) {
          doc.newPage();
          drawTableHeader();
        }
        doc.text(cleanText(entry.title), doc.margin + 4, doc.y + 11, {
          font: 'bold', size: 9.2, color: TEAL,
        });
        const tw = doc.widthOf(cleanText(entry.title), 'bold', 9.2);
        doc.line(doc.margin + 4, doc.y + 13, doc.margin + 4 + tw, doc.y + 13, { color: TEAL, width: 0.7 });
        doc.y += h;
        doc.line(doc.margin, doc.y - 1, doc.right, doc.y - 1, { color: '#B0BEC5', width: 0.8 });
        continue;
      }

      if (entry.kind === 'subgrp') {
        const h = 16;
        if (doc.y + h + 18 > doc.bottom) {
          doc.newPage();
          drawTableHeader();
        }
        doc.rect(doc.margin, doc.y, doc.inner, h - 1, { fill: SUBGRP_BG });
        doc.text(cleanText(entry.title), doc.margin + 8, doc.y + 10.5, {
          font: 'bold', size: 8.2, color: INK,
        });
        doc.y += h;
        doc.line(doc.margin, doc.y - 1, doc.right, doc.y - 1, { color: RULE, width: 0.6 });
        continue;
      }

      if (entry.kind === 'sample') {
        const h = 16;
        if (doc.y + h > doc.bottom) {
          doc.newPage();
          drawTableHeader();
        }
        const lbl = 'Sample Type: ';
        doc.text(lbl, doc.margin + 4, doc.y + 10, { font: 'bold', size: 7.6, color: '#4A5A62' });
        const lw = doc.widthOf(lbl, 'bold', 7.6);
        doc.text(cleanText(entry.text), doc.margin + 4 + lw, doc.y + 10, {
          font: 'regular', size: 7.6, color: '#4A5A62',
        });
        doc.y += h;
        doc.line(doc.margin, doc.y - 1, doc.right, doc.y - 1, { color: RULE, width: 0.8 });
        continue;
      }

      // Measured test parameter row
      const i = entry.item;
      const padLeft = entry.indent ? 12 : 4;
      const nameLines = wrapLines(doc, i.test_name, cols[0].width - padLeft - 6, entry.indent ? 'regular' : 'bold', 8.5);
      const methodLines = i.method
        ? wrapLines(doc, `Method: ${i.method}`, cols[0].width - padLeft - 6, 'regular', 6.8)
        : [];
      const hasVal = i.result_value !== null && i.result_value !== undefined && String(i.result_value).trim() !== '';
      const valText = hasVal ? cleanText(i.result_value) : '—';
      const valLines = wrapLines(doc, valText, cols[1].width - 12, 'bold', 9);
      const unitLines = wrapLines(doc, i.unit || '', cols[2].width - 12, 'regular', 8.2);
      const refLines = wrapLines(doc, i.ref_range || '', cols[3].width - 8, 'regular', 7.6);

      const leftH = nameLines.length * 10.5 + (methodLines.length ? methodLines.length * 8.5 + 1 : 0);
      const midH = Math.max(valLines.length * 11, unitLines.length * 10.5, refLines.length * 9.5, 11);
      const rowH = Math.max(leftH, midH) + 7;

      if (doc.y + rowH > doc.bottom) {
        doc.newPage();
        drawTableHeader();
      }

      const flag = String(i.abnormal_flag || '').toLowerCase();
      const valColor = (flag === 'high' || flag === 'critical')
        ? HIGH_COL
        : (flag === 'low' ? LOW_COL : INK);

      let ly = doc.y + 9.5;
      nameLines.forEach((ln) => {
        doc.text(ln, colX[0] + padLeft, ly, {
          font: entry.indent ? 'regular' : 'bold', size: 8.5, color: INK,
        });
        ly += 10.5;
      });
      methodLines.forEach((ln) => {
        doc.text(ln, colX[0] + padLeft, ly - 1, {
          font: 'italic', size: 6.8, color: '#64748B',
        });
        ly += 8.5;
      });

      const vyStart = doc.y + 10;
      valLines.forEach((ln, k) => {
        doc.text(ln, colX[1] + cols[1].width - 8, vyStart + k * 11, {
          font: 'bold', size: 9, color: valColor, align: 'right',
        });
      });
      unitLines.forEach((ln, k) => {
        doc.text(ln, colX[2] + 10, vyStart + k * 10.5, {
          font: 'regular', size: 8.2, color: INK,
        });
      });
      refLines.forEach((ln, k) => {
        doc.text(ln, colX[3] + 4, doc.y + 9 + k * 9.5, {
          font: 'regular', size: 7.6, color: '#455A64',
        });
      });
      if (flag && flag !== 'normal') {
        doc.text(flag.toUpperCase(), colX[4] + cols[4].width - 4, vyStart, {
          font: 'bold', size: 7.8, color: valColor, align: 'right',
        });
      }

      doc.y += rowH;
      doc.line(doc.margin, doc.y - 1.5, doc.right, doc.y - 1.5, { color: '#E0E7EA', width: 0.45 });
    }

    if (standaloneSamples.length) {
      doc.ensure(15);
      const lbl = 'Sample type: ';
      doc.text(lbl, doc.margin + 4, doc.y + 9, { font: 'bold', size: 7.6, color: '#4A5A62' });
      const lw = doc.widthOf(lbl, 'bold', 7.6);
      doc.text(cleanText(standaloneSamples.join(', ')), doc.margin + 4 + lw, doc.y + 9, {
        font: 'regular', size: 7.6, color: '#4A5A62',
      });
      doc.y += 14;
    }
    doc.y += 6;
  }
}

/** Imaging / narrative scan sections (X-ray, ultrasound, ECG, echo). */
function drawImagingScans(doc, scans) {
  for (const s of scans) {
    doc.ensure(60);
    doc.y += 4;
    doc.text(cleanText(s.test_name).toUpperCase(), doc.margin, doc.y + 9, {
      font: 'bold', size: 9.5, color: TEAL, letterSpacing: 0.7,
    });
    doc.y += 13;
    doc.line(doc.margin, doc.y, doc.right, doc.y, { color: HAIR, width: 0.9 });
    doc.y += 6;

    doc.text('FINDINGS', doc.margin, doc.y + 6, { font: 'bold', size: 6.8, color: LABEL, letterSpacing: 0.6 });
    doc.y += 10;
    const findLines = wrapLines(doc, s.result_value || 'Not reported.', doc.inner, 'regular', 8.6);
    for (const ln of findLines) {
      doc.ensure(13);
      doc.text(ln, doc.margin, doc.y + 8, { font: 'regular', size: 8.6, color: INK });
      doc.y += 11.5;
    }

    if (s.result_notes) {
      doc.ensure(24);
      doc.y += 4;
      doc.text('IMPRESSION', doc.margin, doc.y + 6, { font: 'bold', size: 6.8, color: LABEL, letterSpacing: 0.6 });
      doc.y += 10;
      const impLines = wrapLines(doc, s.result_notes, doc.inner, 'bold', 9);
      for (const ln of impLines) {
        doc.ensure(14);
        doc.text(ln, doc.margin, doc.y + 8.5, { font: 'bold', size: 9, color: INK });
        doc.y += 12;
      }
    }
    doc.y += 8;
  }
}

/** Abnormal values callout box. */
function drawAbnormalSummary(doc, abnormalMeasured) {
  if (!abnormalMeasured.length) return;
  const rows = abnormalMeasured.map((i) => {
    const flag = String(i.abnormal_flag || '').toLowerCase();
    const txt = `• ${cleanText(i.test_name)} — ${cleanText(i.result_value)} ${cleanText(i.unit || '')}`.trim();
    return { txt, flag };
  });
  const boxH = 22 + rows.length * 14 + 4;
  doc.ensure(boxH);
  doc.y += 4;
  const top = doc.y;
  doc.rect(doc.margin, top, doc.inner, boxH, { fill: ABNORMAL_BG });
  doc.rect(doc.margin, top, 3, boxH, { fill: BRAND });
  doc.text('OUTSIDE THE REFERENCE RANGE', doc.margin + 10, top + 12, {
    font: 'bold', size: 7.6, color: BRAND, letterSpacing: 0.8,
  });
  let ry = top + 25;
  for (const r of rows) {
    const col = (r.flag === 'high' || r.flag === 'critical') ? HIGH_COL : (r.flag === 'low' ? LOW_COL : INK);
    const lines = wrapLines(doc, r.txt, doc.inner - 74, 'bold', 8.8);
    doc.text(lines[0] || r.txt, doc.margin + 10, ry, { font: 'bold', size: 8.8, color: INK });
    if (r.flag && r.flag !== 'normal') {
      doc.text(`[${r.flag.toUpperCase()}]`, doc.right - 8, ry, {
        font: 'bold', size: 7.4, color: col, align: 'right',
      });
    }
    ry += 14;
  }
  doc.y = top + boxH + 8;
}

/** Clinical interpretation / low & high notes for entered tests. */
function drawInterpretationNotes(doc, measured) {
  const kidsMap = new Map();
  for (const i of measured) {
    if (!i.parent_item_id) continue;
    if (!kidsMap.has(i.parent_item_id)) kidsMap.set(i.parent_item_id, []);
    kidsMap.get(i.parent_item_id).push(i);
  }
  const hasEntered = (item) => {
    if (item.result_value !== null && item.result_value !== undefined && String(item.result_value).trim() !== '') return true;
    return (kidsMap.get(item.id) || []).some(hasEntered);
  };

  const seen = new Set();
  for (const i of measured) {
    if (!hasEntered(i) || seen.has(i.test_id)) continue;
    if (!i.interpretation && !i.low_note && !i.high_note) continue;
    seen.add(i.test_id);
    const flag = String(i.abnormal_flag || '').toLowerCase();

    doc.ensure(34);
    doc.y += 4;
    doc.text(`${cleanText(i.test_name).toUpperCase()} — CLINICAL INTERPRETATION`, doc.margin, doc.y + 8, {
      font: 'bold', size: 7.8, color: TEAL, letterSpacing: 0.4,
    });
    doc.y += 12;

    const writeNote = (txt, bold = false) => {
      for (const ln of wrapLines(doc, txt, doc.inner, bold ? 'bold' : 'regular', 8)) {
        doc.ensure(12);
        doc.text(ln, doc.margin, doc.y + 7.5, {
          font: bold ? 'bold' : 'regular', size: 8, color: bold ? '#111111' : '#3A4A52',
        });
        doc.y += 10.5;
      }
    };
    if (i.interpretation) writeNote(i.interpretation, false);
    if (i.low_note) writeNote(`Low values: ${i.low_note}`, flag === 'low');
    if (i.high_note) writeNote(`High values: ${i.high_note}`, flag === 'high' || flag === 'critical');
  }
}

/**
 * Build the complete A4 Lab Report PDF buffer for an order payload
 * (the same structure returned by GET /api/lab/orders/:id/report).
 */
function labReportPdf(o) {
  const assets = loadLetterheadAssets();
  const doc = new Document({
    size: 'A4',
    margin: 36,
    marginTop: 164,
    marginBottom: 138,
  });

  const imgs = {
    header: doc.registerJpeg(assets.header),
    footer: doc.registerJpeg(assets.footer),
    watermark: doc.registerJpeg(assets.watermark),
  };

  // Paint the letterhead on page 1 (created inside constructor) and every subsequent page.
  drawLetterheadPage(doc, imgs);
  doc.onPage = (d) => drawLetterheadPage(d, imgs);

  const measured = (o.items || []).filter((i) => !isImaging(i));
  const scans = (o.items || []).filter(isImaging);
  const allCardiac = scans.length && scans.every((i) => String(i.category || '').toLowerCase() === 'cardiology');
  const title = scans.length && !measured.length
    ? (allCardiac ? 'Cardiology Report'
      : scans.every((i) => /ultrasound|usg|doppler/i.test(i.test_name)) ? 'Ultrasound Report'
        : scans.every((i) => /x-ray|xray|iopa/i.test(i.test_name)) ? 'Radiology Report'
          : 'Imaging Report')
    : 'Diagnostic Report';

  // Report title banner
  doc.text(title.toUpperCase(), doc.margin, doc.y + 11, {
    font: 'bold', size: 12, color: TEAL, align: 'center', width: doc.inner, letterSpacing: 1.5,
  });
  doc.y += 16;
  doc.line(doc.margin, doc.y, doc.right, doc.y, { color: TEAL, width: 1.4 });
  doc.y += 8;

  // Patient demographics & order info
  drawPatientStrip(doc, o);

  // Measured tests
  if (measured.length) drawMeasuredSections(doc, measured);

  // Imaging / narrative sections
  if (scans.length) drawImagingScans(doc, scans);

  // Abnormal summary box
  const abnormalMeasured = (o.items || []).filter(
    (i) => !isImaging(i) && i.abnormal_flag && i.abnormal_flag !== 'normal'
  );
  drawAbnormalSummary(doc, abnormalMeasured);

  // Clinical notes
  if (o.clinical_notes) {
    doc.ensure(28);
    doc.y += 4;
    doc.text('CLINICAL NOTES', doc.margin, doc.y + 6, {
      font: 'bold', size: 6.8, color: LABEL, letterSpacing: 0.6,
    });
    doc.y += 10;
    for (const ln of wrapLines(doc, o.clinical_notes, doc.inner, 'regular', 8.4)) {
      doc.ensure(12);
      doc.text(ln, doc.margin, doc.y + 8, { font: 'regular', size: 8.4, color: INK });
      doc.y += 11;
    }
    doc.y += 4;
  }

  // Clinical interpretation notes
  drawInterpretationNotes(doc, measured);

  // End of report + signatures + disclaimer
  doc.ensure(96);
  doc.y += 8;
  doc.text('— End of report —', doc.margin, doc.y + 8, {
    font: 'regular', size: 8, color: '#64748B', align: 'center', width: doc.inner, letterSpacing: 0.8,
  });
  doc.y += 18;

  const boxW = 156;
  const boxH = 34;
  const gap = 28;
  const x2 = doc.right - boxW;
  const x1 = x2 - gap - boxW;
  const boxY = doc.y;

  doc.rect(x1, boxY, boxW, boxH, { stroke: '#9EACB4', width: 0.8, dash: '3 2' });
  doc.rect(x2, boxY, boxW, boxH, { stroke: '#9EACB4', width: 0.8, dash: '3 2' });

  let capY = boxY + boxH + 10;
  if (o.performed_by && o.performed_by.name) {
    doc.text(cleanText(o.performed_by.name), x1, capY, {
      font: 'bold', size: 7.8, color: INK, align: 'center', width: boxW,
    });
    doc.text('PERFORMED BY', x1, capY + 9.5, {
      font: 'bold', size: 6.8, color: MUTED, align: 'center', width: boxW, letterSpacing: 0.5,
    });
  } else {
    doc.text('PERFORMED BY', x1, capY, {
      font: 'bold', size: 6.8, color: MUTED, align: 'center', width: boxW, letterSpacing: 0.5,
    });
  }

  if (o.verified_by && o.verified_by.name) {
    doc.text(cleanText(o.verified_by.name), x2, capY, {
      font: 'bold', size: 7.8, color: INK, align: 'center', width: boxW,
    });
    const rel = `VERIFIED & RELEASED${o.reported_at ? ` · ${formatDateTime(o.reported_at)}` : ''}`;
    doc.text(rel, x2, capY + 9.5, {
      font: 'bold', size: 6.4, color: MUTED, align: 'center', width: boxW, letterSpacing: 0.3,
    });
  } else {
    doc.text('LAB IN-CHARGE · STAMP & SIGNATURE', x2, capY, {
      font: 'bold', size: 6.8, color: MUTED, align: 'center', width: boxW, letterSpacing: 0.4,
    });
  }

  doc.y = capY + 20;
  doc.line(doc.margin, doc.y, doc.right, doc.y, { color: HAIR, width: 0.7 });
  const disclaimer = scans.length && !measured.length
    ? (allCardiac
      ? 'This report is an interpretation of the tracing recorded at the time and is not a diagnosis on its own. Please correlate clinically.'
      : 'This report is an opinion on the images acquired and is not a diagnosis on its own. Please correlate clinically.')
    : 'Results relate only to the sample received. Please correlate clinically.';
  doc.text(disclaimer, doc.margin, doc.y + 10, {
    font: 'regular', size: 7.2, color: SUBTLE, align: 'center', width: doc.inner,
  });

  // Stamp page count on every page just above the footer
  const totalPages = doc.pages.length;
  for (let p = 0; p < totalPages; p += 1) {
    doc.onPageAt(p, (d) => {
      d.text(`${o.order_no || 'Lab Report'}  ·  Page ${p + 1} of ${totalPages}`, d.right, d.height - 130, {
        font: 'regular', size: 7, color: SUBTLE, align: 'right',
      });
    });
  }

  return doc.end();
}

module.exports = { labReportPdf };
