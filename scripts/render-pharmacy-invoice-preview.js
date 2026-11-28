const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { db } = require(path.resolve(__dirname, '../src/db'));
const clinic = require(path.resolve(__dirname, '../src/services/clinic'));
const pharmacy = require(path.resolve(__dirname, '../src/services/pharmacy'));
const upi = require(path.resolve(__dirname, '../src/services/upi'));
const invoicePdf = require(path.resolve(__dirname, '../src/lib/invoicePdf'));
const billShare = require(path.resolve(__dirname, '../src/services/billShare'));

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(process.env.TEMP, 'chrome_cdp_profile_inv_' + Date.now());
const PORT = 9334;
const ARTIFACT_DIR = 'C:\\Users\\madha\\.gemini\\antigravity\\brain\\62d696ed-9da0-4fb2-89f3-652863793ac9';

function aadhaarDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length !== 12) return '—';
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

function payMode(mode) {
  const m = String(mode || '').toLowerCase();
  if (m === 'upi') return 'UPI';
  if (m === 'card') return 'Card';
  if (m === 'cash') return 'Cash';
  if (m === 'cheque') return 'Cheque';
  if (m === 'bank_transfer' || m === 'neft' || m === 'rtgs') return 'Bank transfer';
  return (m || 'cash').charAt(0).toUpperCase() + (m || 'cash').slice(1);
}

function rupeesInWords(amount) {
  return invoicePdf.rupeesInWords(amount);
}

function monthYear(dateStr) {
  const d = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return dateStr;
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${m[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
}

function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function money(v) {
  return '₹' + Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function dmy(value) {
  if (!value) return '—';
  const d = new Date(String(value).replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return String(value);
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  return `${d.getDate()} ${m} ${d.getFullYear()}`;
}

async function main() {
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
      WHERE s.id = 1`
  ).get();

  const items = db.prepare(
    `SELECT i.*, dr.generic_name, dr.form, dr.strength, dr.manufacturer, dr.schedule_type,
            COALESCE(dr.mfr, b.mfr, '') AS mfr,
            COALESCE(i.hsn, dr.hsn, '3004') AS hsn_code
       FROM pharmacy_sale_items i
       LEFT JOIN drugs dr ON dr.id = i.drug_id
       LEFT JOIN drug_batches b ON b.id = i.batch_id
      WHERE i.sale_id = 1 ORDER BY i.id`
  ).all();

  const c = clinic.profile();
  const patientName = `${sale.first_name || ''} ${sale.last_name || ''}`.trim()
    || sale.patient_name || sale.customer_name || 'Rafeek';
  const age = sale.age_years ? `${sale.age_years} yrs` : '—';
  const paid = sale.paid_amount || sale.net;
  const gross = items.reduce((s, x) => s + (Number(x.mrp) * Number(x.qty)), 0);

  const payments = [{
    paid_at: sale.created_at,
    mode: 'Card',
    reference: '',
    amount: paid,
    receipt_no: 'RCP261100107',
  }];

  const sheetStyles = `
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Playfair+Display:wght@700&display=swap');
      * { box-sizing: border-box; }
      body {
        margin: 0; background: #eef1f3; padding: 14px 0;
        font-family: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
        color: #16232B; font-size: 10px; line-height: 1.4;
      }
      .sheet {
        width: 148mm; min-height: 210mm; box-sizing: border-box; padding: 9mm;
        margin: 0 auto; background: #fff; box-shadow: 0 2px 14px rgba(0,0,0,.18);
        position: relative;
      }
      .head { text-align: center; border-bottom: 2px solid #9E1B34; padding-bottom: 7px; }
      .head .clinic {
        font-family: "Playfair Display", Georgia, serif;
        font-size: 14px; font-weight: 700; color: #9E1B34; letter-spacing: .5px;
      }
      .head .tag {
        font-size: 7.5px; letter-spacing: 2px; text-transform: uppercase;
        color: #176B7C; font-weight: 600; margin-top: 2px;
      }
      .head .addr { font-size: 8px; color: #5A6B74; margin-top: 2px; }
      .head .doc-title {
        font-size: 9.5px; font-weight: 700; letter-spacing: 3px;
        text-transform: uppercase; color: #176B7C; margin-top: 6px;
      }
      .who {
        margin-top: 8px; padding-bottom: 8px; border-bottom: 1px solid #E4EAED;
        display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px 10px;
      }
      .who .k {
        font-size: 7px; letter-spacing: .9px; text-transform: uppercase;
        color: #8B9AA2; font-weight: 600;
      }
      .who .v { font-weight: 600; font-size: 9.5px; margin-top: 1px; color: #16232B; }
      .who .v.lead { font-size: 12.5px; font-weight: 700; }
      table { width: 100%; border-collapse: collapse; margin-top: 8px; }
      table th {
        text-align: left; font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
        color: #8B9AA2; font-weight: 600; border-bottom: 1px solid #16232B; padding: 0 4px 4px;
      }
      table td { padding: 6px 4px; border-bottom: 1px solid #EDF1F3; vertical-align: top; }
      .num { text-align: right; white-space: nowrap; }
      .inv-tot { margin-top: 10px; margin-left: auto; width: 62mm; }
      .inv-tot .line { display: flex; justify-content: space-between; padding: 2px 0; font-size: 9.5px; }
      .inv-tot .line.off { color: #B06A00; }
      .inv-tot .line.grand {
        border-top: 1px solid #16232B; margin-top: 4px; padding-top: 5px;
        font-size: 13px; font-weight: 700;
      }
      .inv-tot .line.due { font-weight: 700; color: #9E1B34; }
      .inv-words { margin-top: 6px; font-size: 9px; color: #5A6B74; font-style: italic; }
      .inv-paid {
        margin-top: 12px; text-align: center; font-weight: 700; color: #1B7A4B;
        border: 1px dashed #1B7A4B; border-radius: 4px; padding: 6px; letter-spacing: 2px;
      }
      .block { margin-top: 12px; }
      .block .k {
        font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
        color: #8B9AA2; font-weight: 600;
      }
      .stamp-row { margin-top: 24px; display: flex; justify-content: flex-end; }
      .stamp { text-align: center; width: 58mm; }
      .stamp .box {
        height: 21mm; border: 1px dashed #B9C6CC; border-radius: 3px;
        display: flex; align-items: center; justify-content: center;
      }
      .stamp .cap {
        margin-top: 4px; font-size: 7.5px; color: #8B9AA2;
        letter-spacing: .9px; text-transform: uppercase; font-weight: 600; line-height: 1.5;
      }
      .note {
        margin-top: 16px; border-top: 1px solid #E4EAED; padding-top: 6px;
        font-size: 8px; color: #8B9AA2; text-align: center; line-height: 1.5;
      }
    </style>
  `;

  const html = `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8">
    <title>Tax Invoice ${sale.bill_no}</title>
    ${sheetStyles}
  </head>
  <body>
    <div class="sheet">
      <div class="head">
        <div class="clinic">${esc(c.name || 'SAMIHA POLYCLINIC & DIAGNOSTICS')}</div>
        <div class="tag">Care • Compassion • Commitment</div>
        <div class="addr">${esc(c.address || 'Nethaji Road, Melapalayam — 627 005')}${c.phone ? ' · ' + esc(c.phone) : ' · +91 72007 50420'}</div>
        <div class="doc-title">TAX INVOICE</div>
      </div>

      <div class="who">
        <div style="grid-column:span 2">
          <div class="k">Patient</div>
          <div class="v lead">${esc(patientName)}</div>
        </div>
        <div><div class="k">Age / Sex</div>
          <div class="v">${esc(age)} · Male</div></div>
        <div><div class="k">UHID</div><div class="v">SPD26000196</div></div>
        <div><div class="k">Invoice</div><div class="v">${esc(sale.bill_no)}</div></div>
        <div><div class="k">Date</div><div class="v">${esc(dmy(sale.created_at))}</div></div>
        <div><div class="k">Mobile</div><div class="v">919000000077</div></div>
        <div><div class="k">Aadhaar</div><div class="v">—</div></div>
        <div><div class="k">Bill type</div><div class="v">Pharmacy</div></div>
      </div>

      <table><thead><tr>
        <th style="width:16px">#</th><th>Particulars</th>
        <th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>
      </tr></thead><tbody>
        ${items.map((i, n) => {
          const details = [
            i.batch_no ? `Batch: ${esc(i.batch_no)}` : '',
            i.expiry_date ? `Exp: ${monthYear(i.expiry_date)}` : '',
            i.hsn_code ? `HSN: ${esc(i.hsn_code)}` : '',
            i.mfr ? `MFR: ${esc(i.mfr)}` : '',
          ].filter(Boolean).join(' · ');
          return `<tr>
            <td>${n + 1}</td>
            <td>
              <div style="font-weight:600">${esc(i.drug_name)}${i.strength ? ' ' + esc(i.strength) : ''}</div>
              ${details ? `<div style="font-size:8.5px;color:#5A6B74;margin-top:2px">${details}</div>` : ''}
            </td>
            <td class="num">${esc(i.qty)}</td>
            <td class="num">${money(i.mrp)}</td>
            <td class="num">${money(Number(i.mrp) * Number(i.qty))}</td>
          </tr>`;
        }).join('')}
      </tbody></table>

      <div class="inv-tot">
        <div class="line"><span>Gross</span><span>${money(gross)}</span></div>
        <div class="line grand"><span>Net payable</span><span>${money(sale.net)}</span></div>
        <div class="line"><span>Paid</span><span>${money(paid)}</span></div>
      </div>
      <div class="inv-words">Rupees ${esc(rupeesInWords(sale.net))} only.</div>

      <div class="inv-paid">PAID IN FULL</div>

      <div class="block">
        <div class="k">Payments received</div>
        <table><tbody>
          ${payments.map((p) => `<tr>
            <td>${esc(dmy(p.paid_at))} · ${esc(payMode(p.mode))}</td>
            <td class="num">${money(p.amount)}</td>
            <td class="num">${esc(p.receipt_no)}</td>
          </tr>`).join('')}
        </tbody></table>
      </div>

      <div class="stamp-row">
        <div class="stamp">
          <div class="box"></div>
          <div class="cap">For ${esc(c.name || 'SAMIHA POLYCLINIC & DIAGNOSTICS')}</div>
        </div>
      </div>

      <div class="note">Computer-generated invoice — valid without a signature.
        Please keep it for your records and for any insurance reimbursement.</div>
    </div>
  </body>
  </html>`;

  const htmlPath = path.join(ARTIFACT_DIR, 'pharmacy_invoice_preview.html');
  fs.writeFileSync(htmlPath, html);
  console.log('Saved preview HTML to:', htmlPath);

  console.log('Spawning Chrome for CDP screenshot...');
  const proc = spawn(
    CHROME,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${USER_DATA}`,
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
      const res = await fetch(`http://127.0.0.1:${PORT}/json`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch (e) {}
  }
  if (!wsUrl) throw new Error('Could not get CDP WebSocket URL');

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
  await send('Page.navigate', { url: 'file:///' + htmlPath.replace(/\\/g, '/') });
  await new Promise((r) => setTimeout(r, 1500));

  const screenshotPath = path.join(ARTIFACT_DIR, 'pharmacy_invoice_preview.png');
  const res = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(screenshotPath, Buffer.from(res.data, 'base64'));
  console.log('Saved screenshot of pharmacy invoice:', screenshotPath);

  ws.close();
  try { proc.kill(); } catch (e) {}
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
