const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { db } = require(path.resolve(__dirname, '../src/db'));
const clinic = require(path.resolve(__dirname, '../src/services/clinic'));
const invoicePdf = require(path.resolve(__dirname, '../src/lib/invoicePdf'));

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(process.env.TEMP, 'chrome_cdp_profile_bill_' + Date.now());
const PORT = 9335;
const ARTIFACT_DIR = 'C:\\Users\\madha\\.gemini\\antigravity\\brain\\62d696ed-9da0-4fb2-89f3-652863793ac9';

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function date(value) {
  if (!value) return '—';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(value);
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  return `${d.getDate()} ${m} ${d.getFullYear()}`;
}

function dateTime(value) {
  if (!value) return '—';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(value);
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${d.getDate()} ${m} ${d.getFullYear()} · ${time}`;
}

function aadhaarDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 12) return '—';
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

const PAY_MODES = { upi: 'UPI', neft: 'NEFT', imps: 'IMPS', rtgs: 'RTGS', emi: 'EMI', tpa: 'TPA' };
const payMode = (s) => PAY_MODES[String(s || '').toLowerCase()] || (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

function sheetHead(docTitle) {
  return `
    <div class="head">
      <div class="clinic">SAMIHA POLYCLINIC &amp; DIAGNOSTICS</div>
      <div class="tag">Care · Compassion · Commitment</div>
      <div class="addr">Nethaji Road, Melapalayam — 627 005 · +91 72007 50420</div>
      <div class="doc-title">${esc(docTitle)}</div>
    </div>`;
}

function sheetStyles() {
  return `<style>
    @page { size: A5 portrait; margin: 9mm; }
    * { box-sizing: border-box; }
    body { margin: 0; padding: 12px; background: #eaedf0; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
    .sheet {
      width: 148mm; min-height: 200mm; max-width: 100%; margin: 0 auto; background: #fff;
      padding: 10mm 9mm; box-shadow: 0 4px 15px rgba(0,0,0,0.1);
      color: #16232B; font-size: 10.5px; line-height: 1.45;
      font-variant-numeric: lining-nums tabular-nums;
      -webkit-font-smoothing: antialiased;
      position: relative;
    }
    .sheet .head { text-align: center; border-bottom: 1.6px solid #9E1B34; padding-bottom: 7px; }
    .sheet .head .clinic {
      font-family: Georgia, "Times New Roman", serif; font-size: 18px; font-weight: 700;
      letter-spacing: .3px; color: #9E1B34; line-height: 1.2;
    }
    .sheet .head .tag {
      font-size: 7.5px; letter-spacing: 2.2px; text-transform: uppercase;
      color: #176B7C; margin-top: 3px; font-weight: 600;
    }
    .sheet .head .addr { font-size: 9px; color: #5A6B74; margin-top: 4px; }
    .sheet .doc-title {
      margin-top: 7px; font-size: 10px; font-weight: 700; letter-spacing: 3px;
      text-transform: uppercase; color: #176B7C;
    }
    .sheet .who {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px 12px;
      padding: 9px 0; border-bottom: 1px solid #E4EAED;
    }
    .sheet .who > div { min-width: 0; }
    .sheet .who .k {
      font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
      color: #8B9AA2; font-weight: 600;
    }
    .sheet .who .v { font-size: 11px; font-weight: 600; margin-top: 1px; }
    .sheet .who .v.lead { font-size: 12.5px; font-weight: 700; }
    .sheet .block { margin-top: 9px; }
    .sheet .block .k {
      font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
      color: #8B9AA2; font-weight: 600;
    }
    .sheet table { width: 100%; border-collapse: collapse; }
    .sheet table th {
      text-align: left; font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
      color: #8B9AA2; font-weight: 600; border-bottom: 1px solid #16232B; padding: 0 4px 3px;
    }
    .sheet table td { padding: 6px 4px; border-bottom: 1px solid #EDF1F3; vertical-align: top; }
    .sheet table tr:last-child td { border-bottom: 0; }
    .sheet .num { text-align: right; white-space: nowrap; }
    .inv-tot, .rec-tot { margin-top: 8px; margin-left: auto; width: 62mm; }
    .inv-tot .line, .rec-tot .line { display: flex; justify-content: space-between; padding: 2px 0; }
    .inv-tot .line.off, .rec-tot .line.off { color: #B06A00; }
    .inv-tot .line.grand, .rec-tot .line.grand {
      border-top: 1px solid #16232B; margin-top: 4px; padding-top: 5px;
      font-size: 13px; font-weight: 700;
    }
    .inv-tot .line.due, .rec-tot .line.due { font-weight: 700; color: #9E1B34; }
    .rec-tot .line.paid { font-weight: 700; color: #1B7A4B; }
    .inv-words { margin-top: 6px; font-size: 9px; color: #5A6B74; font-style: italic; }
    .inv-paid { margin-top: 10px; text-align: center; font-weight: 700; color: #1B7A4B;
                border: 1px dashed #1B7A4B; border-radius: 4px; padding: 5px; letter-spacing: 2px; }
    .sheet .stamp-row {
      margin-top: 14px; display: flex; justify-content: flex-end; gap: 10mm;
    }
    .sheet .stamp { text-align: center; width: 58mm; }
    .sheet .stamp .box {
      height: 20mm; border: 1px dashed #B9C6CC; border-radius: 3px;
      display: flex; align-items: center; justify-content: center; overflow: hidden;
    }
    .sheet .stamp .cap { font-size: 8px; color: #5A6B74; margin-top: 4px; text-align: center; }
    .sheet .note {
      margin-top: 12px; font-size: 8px; color: #8B9AA2; border-top: 1px solid #E4EAED;
      padding-top: 6px; text-align: center;
    }
  </style>`;
}

async function renderInvoiceHtml(inv) {
  const age = inv.age_years ? `${inv.age_years} yrs` : '—';
  const concessions = [
    ['Line discounts', inv.discount],
    [`Discount${inv.bill_discount_reason ? ' — ' + inv.bill_discount_reason : ''}`, inv.bill_discount],
    ['Sliding-scale concession', inv.sliding_discount],
    ['Assistance programme', inv.assistance_covered],
    ['Insurance', inv.insurance_covered],
  ].filter(([, v]) => Number(v) > 0);

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Invoice ${esc(inv.invoice_no)}</title>
    ${sheetStyles()}
  </head><body>
    <div class="sheet">
      ${sheetHead('Tax Invoice')}

      <div class="who">
        <div style="grid-column:span 2">
          <div class="k">Patient</div>
          <div class="v lead">${esc(inv.first_name)} ${esc(inv.last_name || '')}</div>
        </div>
        <div><div class="k">Age / Sex</div>
          <div class="v">${esc(age)} · ${esc(inv.gender || '—')}</div></div>
        <div><div class="k">UHID</div><div class="v">${esc(inv.uhid || '—')}</div></div>
        <div><div class="k">Invoice</div><div class="v">${esc(inv.invoice_no)}</div></div>
        <div><div class="k">Date</div><div class="v">${esc(date(inv.created_at))}</div></div>
        <div><div class="k">Mobile</div><div class="v">${esc(inv.phone || '—')}</div></div>
        <div><div class="k">Aadhaar</div><div class="v">${aadhaarDigits(inv.aadhaar_number)}</div></div>
        ${inv.visit_no || inv.ip_no
          ? `<div><div class="k">${inv.ip_no ? 'Admission' : 'Visit'}</div>
               <div class="v">${esc(inv.ip_no || inv.visit_no)}</div></div>` : ''}
        ${inv.doctor_code ? `<div><div class="k">Doctor code</div>
          <div class="v">${esc(inv.doctor_code)}</div></div>` : ''}
        <div><div class="k">Bill type</div><div class="v">${esc(inv.kind ? inv.kind.toUpperCase() : 'OPD')}</div></div>
      </div>

      <table class="mt" style="margin-top:9px"><thead><tr>
        <th style="width:16px">#</th><th>Particulars</th>
        <th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>
      </tr></thead><tbody>
        ${(inv.items || []).map((i, n) => `<tr><td>${n + 1}</td>
          <td>${esc(i.description)}</td>
          <td class="num">${esc(i.qty)}</td>
          <td class="num">${money(i.unit_price)}</td>
          <td class="num">${money(i.amount)}</td></tr>`).join('')
          || '<tr><td colspan="5">No charges on this bill.</td></tr>'}
      </tbody></table>

      <div class="inv-tot">
        <div class="line"><span>Gross</span><span>${money(inv.gross)}</span></div>
        ${concessions.map(([label, v]) =>
          `<div class="line off"><span>${esc(label)}</span><span>− ${money(v)}</span></div>`).join('')}
        ${inv.tax ? `<div class="line"><span>Tax</span><span>${money(inv.tax)}</span></div>` : ''}
        <div class="line grand"><span>Net payable</span><span>${money(inv.net)}</span></div>
        ${inv.paid ? `<div class="line"><span>Paid</span><span>${money(inv.paid)}</span></div>` : ''}
        ${inv.balance > 0.009
          ? `<div class="line due"><span>Balance due</span><span>${money(inv.balance)}</span></div>` : ''}
      </div>
      <div class="inv-words">Rupees ${esc(invoicePdf.rupeesInWords(inv.net))} only.</div>

      ${inv.balance <= 0.009 && inv.net > 0 ? '<div class="inv-paid">PAID IN FULL</div>' : ''}

      ${inv.payments && inv.payments.length ? `
        <div class="block"><div class="k">Payments received</div>
          <table><tbody>
            ${inv.payments.map((p) => `<tr>
              <td>${esc(date(p.paid_at))} · ${esc(payMode(p.mode))}${
                p.reference ? ' · ' + esc(p.reference) : ''}</td>
              <td class="num">${money(p.amount)}</td>
              <td class="num">${esc(p.receipt_no)}</td></tr>`).join('')}
          </tbody></table></div>` : ''}

      <div class="stamp-row">
        <div class="stamp"><div class="box"></div>
          <div class="cap">For SAMIHA POLYCLINIC &amp; DIAGNOSTICS</div></div>
      </div>

      <div class="note">Computer-generated invoice — valid without a signature.
        Please keep it for your records and for any insurance reimbursement.</div>
    </div>
  </body></html>`;
}

async function renderReceiptHtml(r) {
  const items = r.items || [];
  const inv = r.invoice || {};
  const concession = (inv.discount || 0) + (inv.bill_discount || 0) + (inv.sliding_discount || 0);
  const covered = (inv.assistance_covered || 0) + (inv.insurance_covered || 0);
  const part = r.balance > 0.009 || (r.paid_before || 0) > 0.009;

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt ${esc(r.receipt_no)}</title>
    ${sheetStyles()}
  </head><body>
    <div class="sheet">
      ${sheetHead('Payment Receipt')}

      <div class="who">
        <div style="grid-column:span 2">
          <div class="k">Received from</div>
          <div class="v lead">${esc(r.first_name)} ${esc(r.last_name || '')}</div>
        </div>
        <div><div class="k">UHID</div><div class="v">${esc(r.uhid || '—')}</div></div>
        <div><div class="k">Receipt No</div><div class="v">${esc(r.receipt_no)}</div></div>
        <div><div class="k">Date &amp; Time</div><div class="v">${esc(dateTime(r.paid_at))}</div></div>
        <div><div class="k">Against invoice</div><div class="v">${esc(r.invoice_no)}${
          r.visit_no || r.ip_no ? ` · ${esc(r.visit_no || r.ip_no)}` : ''}</div></div>
        <div><div class="k">Payment Mode</div><div class="v">${esc(payMode(r.mode))}${r.reference ? ' · ' + esc(r.reference) : ''}</div></div>
        ${r.doctor_code ? `<div><div class="k">Treating doctor</div><div class="v">${esc(r.doctor_code)}</div></div>` : ''}
        <div><div class="k">Amount Received</div><div class="v" style="font-size:13px;font-weight:700;color:#1B7A4B">${money(r.amount)}</div></div>
        <div><div class="k">Invoice Balance</div><div class="v">${money(r.balance)}</div></div>
      </div>

      ${items.length ? `
        <div class="block" style="margin-top:10px">
          <div class="k" style="margin-bottom:4px">What this bill covers</div>
          <table><thead><tr>
            <th style="width:16px">#</th><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>
          </tr></thead><tbody>
            ${items.map((i, n) => `<tr>
              <td>${n + 1}</td>
              <td>${esc(i.description)}</td>
              <td class="num">${esc(i.qty)}</td>
              <td class="num">${money(i.unit_price)}</td>
              <td class="num">${money(i.amount)}</td></tr>`).join('')}
          </tbody></table>
        </div>` : ''}

      <div class="rec-tot">
        <div class="line"><span>Gross</span><span>${money(inv.gross)}</span></div>
        ${concession ? `<div class="line off"><span>Concession</span>
          <span>− ${money(concession)}</span></div>` : ''}
        ${covered ? `<div class="line off"><span>Assistance / insurer</span>
          <span>− ${money(covered)}</span></div>` : ''}
        ${inv.tax ? `<div class="line"><span>Tax</span><span>${money(inv.tax)}</span></div>` : ''}
        <div class="line grand"><span>Bill total</span><span>${money(inv.net)}</span></div>
        ${part ? `
          ${(r.paid_before || 0) > 0.009 ? `<div class="line"><span>Already paid</span>
            <span>${money(r.paid_before)}</span></div>` : ''}
          <div class="line paid"><span>Paid on this receipt</span><span>${money(r.amount)}</span></div>
          <div class="line ${r.balance > 0.009 ? 'due' : ''}"><span>${r.balance > 0.009 ? 'Still to pay' : 'Balance'}</span>
            <span>${money(r.balance)}</span></div>` : ''}
      </div>
      ${r.balance > 0.009
        ? `<div class="note" style="margin-top:8px"><b>${money(r.balance)} is still outstanding on
             ${esc(r.invoice_no)}.</b> This receipt is for the amount shown above, not the whole bill.</div>`
        : ''}

      <div class="stamp-row" style="margin-top:14px">
        <div class="stamp">
          <div class="box"></div>
          <div class="cap">${esc(r.received_by_name || 'Cashier')}<br>Received by</div>
        </div>
      </div>

      <div class="note">Thank you. Cheques are subject to realisation. Computer-generated receipt — valid without a signature.</div>
    </div>
  </body></html>`;
}

async function captureScreenshot(url, outputPath) {
  const port = 9336 + Math.floor(Math.random() * 50);
  const userData = path.join(process.env.TEMP, 'chrome_cdp_profile_bill_' + Date.now() + '_' + Math.random());
  const proc = spawn(
    CHROME,
    [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userData}`,
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=800,1050',
      'about:blank',
    ],
    { detached: true }
  );

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 400));
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch (e) {}
  }
  if (!wsUrl) {
    try { proc.kill(); } catch (e) {}
    throw new Error('Could not get CDP WebSocket URL');
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });

  let msgId = 1;
  const callbacks = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data.toString());
    if (msg.id && callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg);
      callbacks.delete(msg.id);
    }
  };

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      callbacks.set(id, (res) => {
        if (res.error) reject(new Error(res.error.message));
        else resolve(res.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Page.enable');
  await send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 1500));

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(outputPath, Buffer.from(shot.data, 'base64'));
  console.log(`Saved screenshot to ${outputPath}`);

  ws.close();
  try { proc.kill(); } catch (e) {}
}

async function main() {
  const invRow = db.prepare("SELECT * FROM invoices WHERE invoice_no = 'INV261100157' OR id = 141 OR status = 'paid' ORDER BY id DESC LIMIT 1").get();
  console.log('Selected invoice:', invRow.invoice_no, 'id:', invRow.id);

  const patient = db.prepare('SELECT * FROM patients WHERE id = ?').get(invRow.patient_id);
  const items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY id').all(invRow.id);
  const payments = db.prepare('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id').all(invRow.id);
  const visit = invRow.visit_id ? db.prepare('SELECT * FROM visits WHERE id = ?').get(invRow.visit_id) : null;
  const doc = visit && visit.doctor_id ? db.prepare('SELECT doctor_code FROM doctor_profiles WHERE user_id = ?').get(visit.doctor_id) : null;

  const inv = {
    ...invRow,
    ...patient,
    visit_no: visit ? visit.visit_no : null,
    doctor_code: doc ? doc.doctor_code : null,
    items,
    payments,
  };

  const invoiceHtml = await renderInvoiceHtml(inv);
  const invHtmlPath = path.join(ARTIFACT_DIR, 'paid_tax_invoice_preview.html');
  fs.writeFileSync(invHtmlPath, invoiceHtml);
  console.log('Wrote invoice HTML:', invHtmlPath);

  const invShotPath = path.join(ARTIFACT_DIR, 'paid_tax_invoice_preview.png');
  await captureScreenshot('file:///' + invHtmlPath.replace(/\\/g, '/'), invShotPath);

  // Also test receipt format
  const payRow = payments[0] || db.prepare('SELECT * FROM payments ORDER BY id DESC LIMIT 1').get();
  if (payRow) {
    const r = {
      ...payRow,
      ...patient,
      invoice_no: inv.invoice_no,
      balance: inv.balance,
      visit_no: inv.visit_no,
      doctor_code: inv.doctor_code,
      received_by_name: 'Kavitha Cashier',
      items,
      invoice: invRow,
      paid_before: 0,
      paid_total: payRow.amount,
    };
    const receiptHtml = await renderReceiptHtml(r);
    const recHtmlPath = path.join(ARTIFACT_DIR, 'payment_receipt_preview.html');
    fs.writeFileSync(recHtmlPath, receiptHtml);
    console.log('Wrote receipt HTML:', recHtmlPath);

    const recShotPath = path.join(ARTIFACT_DIR, 'payment_receipt_preview.png');
    await captureScreenshot('file:///' + recHtmlPath.replace(/\\/g, '/'), recShotPath);
  }

  console.log('Done verifying billing print previews!');
}

main().catch(console.error);
