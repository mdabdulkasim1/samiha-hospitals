/* Nurse station and the doctor's consultation desk. */
(function () {
  'use strict';

  const pickVisit = async (el, statuses, label, onPick) => {
    const board = await API.get('/api/visits/board');
    const rows = board.rows.filter((r) => statuses.includes(r.status));
    el.innerHTML = `<div class="card">
      <div class="card-head"><h3>${UI.esc(label)}</h3><span class="muted">${rows.length} waiting</span></div>
      <div class="card-body tight" id="pick-list"></div></div>`;
    const host = el.querySelector('#pick-list');
    host.innerHTML = UI.table([
      { label: 'Token', render: (r) => `<span class="badge crimson">#${UI.esc(r.token_no || '—')}</span>` },
      { label: 'Patient', render: (r) => `<b>${UI.esc(r.patient_name)}</b><div class="muted small">${UI.esc(r.uhid)} · ${UI.esc(r.age_years || '—')}${UI.esc((r.gender || '').charAt(0).toUpperCase())}</div>` },
      { label: 'Doctor', render: (r) => UI.esc(r.doctor_name || '—') },
      { label: 'Reason', render: (r) => UI.esc(r.reason_for_visit || '—') },
      { label: 'Flags', render: (r) => [r.allergies ? UI.badge('⚠ Allergy', 'danger') : '',
          r.screening_due ? UI.badge('Screening due', 'orange') : ''].join(' ') },
      { label: 'Waiting', render: (r) => UI.esc(UI.ago(r.arrived_at)) },
      { label: '', render: (r) => `<button class="btn sm" data-open="${r.id}">Open</button>` },
    ], rows, { emptyText: 'Nobody is waiting at this station.' });
    if (!host._clinOpenBound) {
      host._clinOpenBound = true;
      host.addEventListener('click', (e) => {
        const b = e.target.closest('[data-open]');
        if (b) onPick(Number(b.dataset.open));
      });
    }
    UI.bindRows(host, rows, (r) => onPick(r.id));
  };

  // -------------------------------------------------------- 1-0-1 dosage builder helpers
  const RX_SLOTS = [
    { key: 'doseMorning', label: 'Morning', hint: 'காலை' },
    { key: 'doseAfternoon', label: 'Noon', hint: 'மதியம்' },
    { key: 'doseNight', label: 'Night', hint: 'இரவு' },
  ];

  const RX_FOOD = [
    { value: 'after_food', label: 'After food', plain: 'after food' },
    { value: 'before_food', label: 'Before food', plain: 'before food' },
    { value: 'with_food', label: 'With food', plain: 'with food' },
    { value: 'empty_stomach', label: 'Empty stomach', plain: 'on an empty stomach' },
    { value: 'bedtime', label: 'At bedtime', plain: 'at bedtime' },
    { value: 'anytime', label: 'Any time', plain: 'at any time' },
  ];

  const RX_ROUTES = ['oral', 'topical', 'inhalation', 'eye', 'ear', 'nasal', 'iv', 'im', 'sc', 'rectal'];

  const RX_UNIT_BY_FORM = {
    tablet: 'tablet', capsule: 'capsule', syrup: 'ml', suspension: 'ml', solution: 'ml',
    drops: 'drop', injection: 'vial', ointment: 'application', cream: 'application',
    gel: 'application', sachet: 'sachet', inhaler: 'puff', spray: 'spray',
    lotion: 'application', suppository: 'suppository',
  };
  const rxUnitFor = (form) => RX_UNIT_BY_FORM[String(form || '').toLowerCase()] || 'dose';

  const rxUnitLabel = (n, unit) =>
    (['ml', 'puff', 'spray', 'application'].includes(unit) || Number(n) === 1) ? (unit || 'dose') : `${unit || 'dose'}s`;

  const rxPattern = (l) => [l.doseMorning, l.doseAfternoon, l.doseNight]
    .map((n) => (Number(n) === 0 ? '0' : String(Number(n)))).join(' - ');

  const rxPerDayOf = (l) => Number(l.doseMorning || 0) + Number(l.doseAfternoon || 0) + Number(l.doseNight || 0);

  function rxPlainDirection(l) {
    const food = (RX_FOOD.find((f) => f.value === l.foodRelation) || {}).plain;
    if (rxPerDayOf(l) <= 0) {
      const when = l.frequency === 'STAT' ? 'Take one dose now' : 'Take only when needed';
      return `${when}${food && food !== 'at any time' ? ', ' + food : ''}`;
    }
    const parts = RX_SLOTS
      .filter((sl) => Number(l[sl.key]) > 0)
      .map((sl) => `${Number(l[sl.key])} ${rxUnitLabel(l[sl.key], l.unit || 'tablet')} in the ${sl.label.toLowerCase()}`);
    const joined = parts.length > 1
      ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
      : parts[0];
    return `${joined}${food ? ', ' + food : ''}`;
  }

  function rxMapItem(p) {
    const morning = (p.dose_morning !== undefined && p.dose_morning !== null) ? Number(p.dose_morning)
      : (p.doseMorning !== undefined && p.doseMorning !== null ? Number(p.doseMorning)
      : (p.dose && /^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?/.test(p.dose)
          ? Number(p.dose.split('-')[0].trim()) : 1));
    const noon = (p.dose_afternoon !== undefined && p.dose_afternoon !== null) ? Number(p.dose_afternoon)
      : (p.doseAfternoon !== undefined && p.doseAfternoon !== null ? Number(p.doseAfternoon)
      : (p.dose && /^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?/.test(p.dose)
          ? Number(p.dose.split('-')[1].trim()) : 0));
    const night = (p.dose_night !== undefined && p.dose_night !== null) ? Number(p.dose_night)
      : (p.doseNight !== undefined && p.doseNight !== null ? Number(p.doseNight)
      : (p.dose && /^\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?/.test(p.dose)
          ? Number(p.dose.split('-')[2].trim().split(' ')[0]) : 1));
    const unit = p.dose_unit || p.doseUnit || p.unit || 'tablet';
    const foodRelation = p.food_relation || p.foodRelation || 'after_food';
    const lineObj = {
      doseMorning: morning, doseAfternoon: noon, doseNight: night,
      unit, foodRelation, frequency: p.frequency || (rxPerDayOf({ doseMorning: morning, doseAfternoon: noon, doseNight: night }) === 2 ? 'BD' : 'SOS')
    };
    return {
      id: p.id,
      drugId: p.drug_id || p.drugId,
      drugName: p.drug_name || p.drugName,
      doseMorning: morning,
      doseAfternoon: noon,
      doseNight: night,
      doseUnit: unit,
      unit,
      foodRelation,
      pattern: rxPattern(lineObj),
      dose: p.dose || `${rxPattern(lineObj)} ${unit}`,
      frequency: lineObj.frequency,
      route: p.route || 'oral',
      durationDays: p.duration_days ?? p.durationDays ?? 5,
      quantity: p.quantity ?? 10,
      instructions: p.instructions || '',
      plainDirection: rxPlainDirection(lineObj),
    };
  }

  // -------------------------------------------------------- nurse station
  APP.register('vitals', {
    title: 'Nurse Station',
    subtitle: 'Check vitals before the patient sees the provider',

    async render(el, params) {
      if (params.visitId) return renderVitalsForm(el, Number(params.visitId));
      if (params.patientId) return renderWalkInVitals(el, Number(params.patientId));

      /*
       * The queue is the usual way in, but it is not the only one. A patient
       * comes to this counter to have a blood pressure checked without seeing
       * anybody, a diabetic drops in for a sugar reading, and a ward patient
       * needs an observation taken between rounds — none of which appear in a
       * visit queue. Leaving the station empty in those cases meant the
       * reading was written on paper and never reached the record.
       */
      el.innerHTML = `
        <div class="card mb">
          <div class="card-head"><h3>Anyone else</h3>
            <span class="muted small">Search by name, UHID or mobile — no appointment needed</span></div>
          <div class="card-body">
            <div class="search-row">
              <input type="search" id="vs-q" placeholder="Name, UHID or mobile number…" autocomplete="off">
            </div>
            <div id="vs-results"></div>
          </div>
        </div>
        <div id="vs-queue"></div>
        ${APP.can(['nurse', 'cashier']) ? '<div id="vs-bills" class="mt"></div>' : ''}`;

      let t;
      const results = el.querySelector('#vs-results');
      el.querySelector('#vs-q').addEventListener('input', (e) => {
        clearTimeout(t);
        t = setTimeout(async () => {
          const q = e.target.value.trim();
          if (q.length < 2) return void (results.innerHTML = '');
          let rows = [];
          try { rows = (await API.get('/api/patients' + API.qs({ q, limit: 8 }))).rows; }
          catch (err) { return void (results.innerHTML = `<div class="alert warn">${UI.esc(err.message)}</div>`); }
          results.innerHTML = rows.length ? rows.map((p) => `
            <div class="row-between mb" style="gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg-card,#fff)">
              <div>
                <b>${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}</b>
                <span class="muted small"> ${UI.esc(p.uhid)} · ${UI.esc(p.age_years || '—')}${
                  UI.esc((p.gender || '').charAt(0).toUpperCase())}</span>
                ${p.phone ? `<div class="muted small">${UI.esc(p.phone)}</div>` : ''}
              </div>
              <div class="btn-row">
                <button type="button" class="btn ghost sm" data-pt="${p.id}">Vitals / chart</button>
                ${APP.can(['nurse', 'cashier']) ? `<button type="button" class="btn teal sm" data-raise-pt="${p.id}">Raise service bill</button>` : ''}
              </div>
            </div>`).join('')
            : '<div class="muted small">Nobody matched. Register them at the front desk first.</div>';
          results.querySelectorAll('[data-pt]').forEach((b) => b.addEventListener('click', () =>
            APP.navigate('vitals', { patientId: b.dataset.pt })));
          results.querySelectorAll('[data-raise-pt]').forEach((b) => b.addEventListener('click', () => {
            const patient = rows.find((r) => r.id === Number(b.dataset.raisePt));
            if (patient) {
              openNurseServiceBill({
                patient,
                onRaised: () => APP.reload(),
              });
            }
          }));
        }, 220);
      });

      await pickVisit(el.querySelector('#vs-queue'), ['checked_in', 'vitals_done'],
        'Patients ready for vitals', (id) => APP.navigate('vitals', { visitId: id }));

      const billsHost = el.querySelector('#vs-bills');
      if (billsHost) {
        billsHost.innerHTML = `
          <div class="card">
            <div class="card-head"><h3>Bills raised at Nurse Station</h3>
              <span class="muted small" id="vs-bills-count"></span></div>
            <div class="card-body tight" id="vs-bills-table"></div>
          </div>`;
        const tblHost = billsHost.querySelector('#vs-bills-table');
        const cntEl = billsHost.querySelector('#vs-bills-count');
        const nbDr = UI.dateRangeFilter({
          id: 'vs-bill-date',
          defaultToday: true,
          onChange: () => loadNurseBills(),
        });

        const loadNurseBills = async () => {
          tblHost.innerHTML = UI.loading();
          try {
            const d = nbDr.get();
            const nb = await API.get('/api/billing/nurse-bills' + API.qs({ from: d.from, to: d.to, limit: 100 }));
            const rows = nb.rows || [];
            if (cntEl) cntEl.textContent = `${UI.num(rows.length)} bill(s)`;
            tblHost.innerHTML = UI.table([
              { label: 'Bill', render: (r) => `<code>${UI.esc(r.invoice_no)}</code>` },
              { label: 'Patient', render: (r) => `<b>${UI.esc(r.patient_name)}</b><div class="muted small">${UI.esc(r.uhid || '')}${r.visit_no ? ' · ' + UI.esc(r.visit_no) : ' · Walk-in'}</div>` },
              { label: 'Services', render: (r) => `<div class="small">${UI.esc(r.items_summary || r.notes || '—')}</div>` },
              { label: 'Total', num: true, render: (r) => `<b>${UI.money(r.net)}</b>` },
              { label: 'Status', render: (r) => UI.statusBadge(r.status) },
              { label: 'Raised', render: (r) => UI.esc(UI.ago(r.created_at)) },
              { label: '', render: (r) => `<div class="btn-row"><button type="button" class="btn ghost sm" data-nb-view="${r.id}">View</button><button type="button" class="btn ghost sm" data-nb-print="${r.id}">Print</button></div>` },
            ], rows, {
              emptyText: 'No service bills raised from Nurse Station for this date range.',
              prependFilters: nbDr.render(),
              keepBar: true,
            });
            UI.bindRows(tblHost, rows, (r) => openNurseBillView(r.id));
            tblHost.querySelectorAll('[data-nb-view]').forEach((b) => b.addEventListener('click', (e) => {
              e.stopPropagation();
              openNurseBillView(Number(b.dataset.nbView));
            }));
            tblHost.querySelectorAll('[data-nb-print]').forEach((b) => b.addEventListener('click', async (e) => {
              e.stopPropagation();
              const win = UI.openPrintWindow();
              try {
                const inv = await API.get(`/api/billing/invoices/${b.dataset.nbPrint}`);
                if (APP.printInvoice) await APP.printInvoice(inv, win);
                else { if (win) win.close(); UI.err('Print helper unavailable.'); }
              } catch (err) { if (win) win.close(); UI.err(err.message); }
            }));
          } catch (err) {
            billsHost.innerHTML = '';
          }
        };

        nbDr.bind(tblHost);
        await loadNurseBills();
      }
    },
  });

  /*
   * The vitals form, shared by the queue and the walk-in counter.
   *
   * Every field carries the range it is read against. A nurse taking a hundred
   * readings a week knows them; the person covering the counter on a Saturday
   * may not, and a reading nobody recognises as abnormal is a reading that does
   * not get escalated. The ranges are the adult resting ones, and the BMI band
   * follows the Indian cut-offs the rest of the system uses.
   */
  const VITAL_FIELDS = [
    { name: 'bpSystolic', col: 'bp_systolic', label: 'BP systolic', unit: 'mmHg', hint: 'under 120' },
    { name: 'bpDiastolic', col: 'bp_diastolic', label: 'BP diastolic', unit: 'mmHg', hint: 'under 80' },
    { name: 'pulse', col: 'pulse', label: 'Pulse', unit: 'bpm', hint: '60 – 100' },
    { name: 'respRate', col: 'resp_rate', label: 'Respiratory rate', unit: '/min', hint: '12 – 20' },
    { name: 'tempC', col: 'temp_c', label: 'Temperature', unit: '°F', step: '0.1', hint: '97.0 – 99.0' },
    { name: 'spo2', col: 'spo2', label: 'SpO₂', unit: '%', hint: '95 – 100', min: 0, max: 100 },
    { name: 'heightCm', col: 'height_cm', label: 'Height', unit: 'cm', step: '0.1', hint: 'for BMI' },
    { name: 'weightKg', col: 'weight_kg', label: 'Weight', unit: 'kg', step: '0.1', hint: 'each visit' },
    { name: 'bloodSugar', col: 'blood_sugar', label: 'Blood sugar', unit: 'mg/dL', step: '0.1', hint: 'fasting 70 – 100' },
    { name: 'painScore', col: 'pain_score', label: 'Pain score', unit: '0–10', hint: '0 is none', min: 0, max: 10 },
  ];

  const vitalsFields = (last = null, existing = null) => `
    <div class="grid c4">
      ${VITAL_FIELDS.map((f) => UI.field({
        name: f.name,
        label: `${f.label} (${f.unit})`,
        type: 'number',
        step: f.step || '1',
        min: f.min,
        max: f.max,
        hint: f.hint,
        // Height is the one reading that barely moves, so it is carried
        // forward — the counter should not have to measure it every time.
        value: existing
          ? (existing[f.col] ?? '')
          : (f.name === 'heightCm' && last ? (last.height_cm || '') : ''),
      })).join('')}
    </div>`;

  /** BMI as the nurse types, banded the way every printed sheet bands it. */
  function wireBmi(form, out) {
    const show = () => {
      const h = Number(form.heightCm.value);
      const w = Number(form.weightKg.value);
      if (!(h > 0 && w > 0)) return void (out.innerHTML = '');
      const bmi = Math.round((w / ((h / 100) ** 2)) * 10) / 10;
      const band = bmi < 18.5 ? ['Underweight', 'warn']
        : bmi < 23 ? ['Normal', 'ok']
          : bmi < 25 ? ['Overweight', 'warn'] : ['Obese', 'danger'];
      out.innerHTML = `<div class="alert ${band[1]}">BMI <b>${bmi}</b> — ${band[0]}
        <span class="muted small">(Indian cut-offs: overweight 23, obesity 25)</span></div>`;
    };
    form.heightCm.addEventListener('input', show);
    form.weightKg.addEventListener('input', show);
    show();
  }

  /** The flags the server sends back, shown the way the station shows them. */
  function showAlerts(host, alerts) {
    host.innerHTML = (alerts && alerts.length)
      ? alerts.map((a) => `<div class="alert ${
        a.level === 'critical' ? 'danger' : a.level === 'warn' ? 'warn' : 'info'}">
        ${a.level === 'critical' ? '🚨' : a.level === 'warn' ? '⚠' : 'ℹ'} ${UI.esc(a.text)}</div>`).join('')
      : '<div class="alert ok">All readings within normal limits.</div>';
    if ((alerts || []).some((a) => a.level === 'critical')) {
      UI.err('Critical reading — inform the doctor immediately.');
    }
  }

  async function openNurseBillView(invoiceId) {
    let inv;
    try { inv = await API.get(`/api/billing/invoices/${invoiceId}`); }
    catch (err) { return void UI.err(err.message); }
    const ptName = `${inv.first_name || ''} ${inv.last_name || ''}`.trim() || 'Patient';
    UI.modal({
      title: `${inv.invoice_no} — ${ptName}`,
      size: 'wide',
      body: `
        <div class="row-between mb">
          <div>${UI.statusBadge(inv.status)}
            ${inv.uhid ? UI.badge(inv.uhid, 'teal') : ''}
            ${inv.visit_no ? UI.badge(inv.visit_no, 'info') : UI.badge('Walk-in', 'ghost')}</div>
          <span class="muted small">Raised ${UI.esc(UI.dateTime(inv.created_at))}</span>
        </div>
        ${inv.notes ? `<div class="alert info mb"><b>Note:</b> ${UI.esc(inv.notes)}</div>` : ''}
        <div class="table-wrap"><table class="table tight">
          <thead><tr><th>Service / Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
          <tbody>${(inv.items || []).map((it) => `
            <tr>
              <td><b>${UI.esc(it.description)}</b></td>
              <td class="num">${UI.num(it.qty)}</td>
              <td class="num">${UI.money(it.unit_price)}</td>
              <td class="num">${UI.money(it.amount)}</td>
            </tr>`).join('') || '<tr><td colspan="4" class="muted">No items on this bill.</td></tr>'}</tbody>
        </table></div>
        <div class="mt" style="max-width:260px;margin-left:auto">
          <div class="row-between"><span>Total</span><b>${UI.money(inv.net)}</b></div>
          <div class="row-between muted small"><span>Paid</span><span>${UI.money(inv.paid)}</span></div>
          <div class="row-between" style="border-top:1px solid var(--line);margin-top:4px;padding-top:4px">
            <b>Balance due</b><b>${UI.money(inv.balance)}</b>
          </div>
        </div>`,
      footer: `<button type="button" class="btn ghost" data-act="__close">Close</button>
               <button type="button" class="btn teal" data-act="print">Print bill</button>`,
      async onAction(act) {
        if (act === 'print') {
          const win = UI.openPrintWindow();
          if (APP.printInvoice) await APP.printInvoice(inv, win);
          else { if (win) win.close(); UI.err('Print helper unavailable.'); }
          return 'keep';
        }
      },
    });
  }

  /**
   * Raise a service bill from Nurse Station (walk-in bandage, dressing, injection,
   * or extra nursing service on an active visit) to be settled at the cash counter.
   */
  function openNurseServiceBill({ patient, visitId = null, existingInvoices = [], onRaised = null }) {
    const draft = []; // { kind, id, name, price, taxPct, qty }
    const ptName = `${patient.first_name || patient.patient_name || ''} ${patient.last_name || ''}`.trim();

    UI.modal({
      title: `Raise service bill — ${ptName || patient.uhid}`,
      size: 'wide',
      body: `
        <div class="alert info mb">
          <b>${UI.esc(ptName)}</b>${patient.uhid ? ` · ${UI.esc(patient.uhid)}` : ''}
          ${visitId ? ' · <span class="muted">Adding charges to this visit bill</span>'
            : ' · <span class="muted">Walk-in service bill (patient pays at the cash counter)</span>'}
        </div>
        <div class="grid sidebar-right">
          <div>
            <div class="card">
              <div class="card-head"><h3>Select services</h3>
                <span class="muted small">Bandage, injection, dressing, nursing</span></div>
              <div class="card-body" id="nsb-board">${UI.loading()}</div>
            </div>
            <div class="card mt">
              <div class="card-head"><h3>Or enter custom service</h3></div>
              <div class="card-body">
                <div class="grid c3">
                  ${UI.field({ name: 'customName', label: 'Service / procedure', placeholder: 'e.g. Wound bandage / IM Injection' })}
                  ${UI.field({ name: 'customRate', label: 'Rate (₹)', type: 'number', min: '0.01', step: '0.01', placeholder: '0.00' })}
                  ${UI.field({ name: 'customQty', label: 'Qty', type: 'number', min: '1', step: '1', value: 1 })}
                </div>
                <button type="button" class="btn ghost sm" id="nsb-add-custom">+ Add to bill</button>
              </div>
            </div>
          </div>
          <div>
            <div class="card">
              <div class="card-head"><h3>Bill lines</h3>
                <button type="button" class="btn ghost sm" id="nsb-clear">Clear</button></div>
              <div class="card-body tight" id="nsb-lines"></div>
              <div class="card-body">
                <div id="nsb-total"></div>
                ${UI.field({ name: 'billNotes', label: 'Note for cash counter (optional)', placeholder: 'e.g. Dressing & tetanus injection given' })}
              </div>
            </div>
          </div>
        </div>`,
      footer: `<button type="button" class="btn ghost" data-act="__close">Cancel</button>
               <button type="button" class="btn teal" data-act="submit" disabled>Raise bill for cash counter</button>`,
      onMount(modal) {
        const submitBtn = modal.querySelector('[data-act=submit]');
        const lineTotal = (l) => UI.round2(Number(l.price || 0) * Number(l.qty || 1));

        const refresh = () => {
          modal.querySelector('#nsb-lines').innerHTML = draft.length
            ? `<div style="max-height:240px;overflow-y:auto"><table class="table tight">
                <thead><tr><th>Service</th><th class="num">Rate</th><th class="num">Qty</th><th class="num">Amt</th><th></th></tr></thead>
                <tbody>${draft.map((l, i) => `
                  <tr>
                    <td><b>${UI.esc(l.name)}</b></td>
                    <td class="num"><input type="number" min="0" step="0.01" data-p="${i}" value="${l.price}" style="width:66px;text-align:right;padding:3px 5px"></td>
                    <td class="num"><input type="number" min="1" step="1" data-q="${i}" value="${l.qty}" style="width:46px;text-align:right;padding:3px 5px"></td>
                    <td class="num">${UI.money(lineTotal(l))}</td>
                    <td><button type="button" class="btn ghost sm" data-rm="${i}" style="padding:2px 6px">×</button></td>
                  </tr>`).join('')}</tbody>
              </table></div>`
            : '<div class="muted small" style="padding:12px">Select a service on the left or add a custom service.</div>';

          const gross = UI.round2(draft.reduce((s, l) => s + lineTotal(l), 0));
          const tax = UI.round2(draft.reduce((s, l) => s + lineTotal(l) * ((Number(l.taxPct) || 0) / 100), 0));
          const total = UI.round2(gross + tax);
          modal.querySelector('#nsb-total').innerHTML = `
            ${tax ? `<div class="row-between muted small"><span>Tax</span><span>${UI.money(tax)}</span></div>` : ''}
            <div class="row-between mb" style="font-size:16px;padding-top:4px">
              <b>To collect at cash counter</b><b>${UI.money(total)}</b>
            </div>`;

          modal.querySelectorAll('[data-p]').forEach((inp) => inp.addEventListener('input', () => {
            draft[Number(inp.dataset.p)].price = Math.max(Number(inp.value) || 0, 0);
            refresh();
          }));
          modal.querySelectorAll('[data-q]').forEach((inp) => inp.addEventListener('input', () => {
            draft[Number(inp.dataset.q)].qty = Math.max(Number(inp.value) || 1, 1);
            refresh();
          }));
          modal.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
            draft.splice(Number(b.dataset.rm), 1);
            refresh();
          }));

          submitBtn.disabled = !(draft.length && draft.every((l) => Number(l.price) >= 0));
        };

        BillingTools.quickAdd(modal.querySelector('#nsb-board'), {
          defaultGroup: 'Procedures & treatment',
          searchable: true,
          allowQuote: true,
          async onAdd(item) {
            const existing = draft.find((l) => l.id && l.kind === item.kind && l.id === item.id && Number(l.price) === Number(item.price));
            if (existing) existing.qty += 1;
            else draft.push({ ...item, qty: 1 });
            refresh();
          },
        });

        modal.querySelector('#nsb-add-custom').addEventListener('click', () => {
          const nameEl = modal.querySelector('[name=customName]');
          const rateEl = modal.querySelector('[name=customRate]');
          const qtyEl = modal.querySelector('[name=customQty]');
          const name = nameEl.value.trim();
          const price = Number(rateEl.value);
          const qty = Math.max(Number(qtyEl.value) || 1, 1);
          if (!name) return UI.warn('Enter a service name.');
          if (!Number.isFinite(price) || price <= 0) return UI.warn('Enter a valid rate greater than zero.');
          draft.push({ kind: 'custom', id: null, name, price: Math.round(price * 100) / 100, taxPct: 0, qty });
          nameEl.value = '';
          rateEl.value = '';
          qtyEl.value = 1;
          refresh();
        });

        modal.querySelector('#nsb-clear').addEventListener('click', () => {
          draft.length = 0;
          refresh();
        });

        refresh();
      },
      async onAction(act, modal) {
        if (act !== 'submit') return;
        if (!draft.length) { UI.warn('Add at least one service first.'); return 'keep'; }
        const notes = modal.querySelector('[name=billNotes]').value.trim() || undefined;
        let inv = visitId
          ? (existingInvoices || []).find((i) => !['cancelled', 'paid'].includes(i.status) && i.kind !== 'pharmacy')
          : null;
        if (!inv) {
          inv = await API.post('/api/billing/invoices', {
            patientId: patient.id,
            visitId: visitId || undefined,
            kind: 'opd',
            notes,
          });
        }
        let latest = inv;
        for (const l of draft) {
          latest = await API.post(`/api/billing/invoices/${inv.id}/items`, {
            refType: l.id ? (l.kind === 'test' ? 'test' : 'service') : 'custom',
            refId: l.id || undefined,
            description: l.name,
            qty: l.qty,
            unitPrice: l.price,
            taxPct: l.taxPct || 0,
          });
        }
        UI.ok(`Bill ${latest.invoice_no} raised (${UI.money(latest.net)}) — patient can settle at the cash counter.`);
        if (onRaised) onRaised(latest);
      },
    });
  }

  /**
   * Vitals for somebody who is not in a queue: a blood-pressure check at the
   * counter, a sugar reading, an observation between rounds, or walk-in nursing
   * services (bandage, dressing, injection).
   */
  async function renderWalkInVitals(el, patientId) {
    const patient = await API.get(`/api/patients/${patientId}`);
    APP.setSubtitle(`${patient.first_name} ${patient.last_name || ''} · ${patient.uhid}`);
    const actions = [{ id: 'back', label: '← Nurse station', onClick: () => APP.navigate('vitals') }];
    if (APP.can(['nurse', 'cashier'])) {
      actions.push({
        id: 'raise-bill',
        label: '+ Raise service bill',
        kind: 'teal',
        onClick: () => openNurseServiceBill({ patient, onRaised: () => APP.reload() }),
      });
    }
    APP.actions(actions);

    const chart = patient.vitals || [];
    const last = chart[0] || null;
    const walkinInvoices = patient.walkinInvoices || [];

    el.innerHTML = `
      ${patient.allergies ? `<div class="alert danger">⚠ <b>Allergies:</b> ${UI.esc(patient.allergies)}</div>` : ''}
      <div class="alert info">No doctor visit is open for this patient. Record walk-in vitals on their chart,
        or raise a service bill (bandage, dressing, injection) for the cash counter.</div>

      <div class="grid sidebar-right">
        <div class="card">
          <div class="card-head"><h3>Record vitals</h3>
            <span class="muted small">${UI.esc(patient.first_name)} ${UI.esc(patient.last_name || '')} ·
              ${UI.esc(patient.age_years || '—')} yrs · ${UI.esc(UI.titleise(patient.gender || '—'))}</span></div>
          <div class="card-body">
            <form id="v-form">
              ${vitalsFields(last)}
              <div id="bmi-out"></div>
              <div class="grid c2">
                ${UI.field({ name: 'purpose', label: 'Why they came',
                  placeholder: 'BP check, sugar review, dressing — it goes on the chart' })}
                ${UI.field({ name: 'notes', label: 'Notes' })}
              </div>
              <button class="btn block" type="submit">Save to the chart</button>
            </form>
            <div id="v-alerts" class="mt"></div>
          </div>
        </div>

        <div>
          ${APP.can(['nurse', 'cashier']) ? `
          <div class="card mb">
            <div class="card-head"><h3>Walk-in services &amp; bills</h3>
              <button type="button" class="btn teal sm" id="vs-raise-bill">+ Raise service bill</button></div>
            <div class="card-body tight" id="vs-walkin-bills">
              ${walkinInvoices.length ? UI.table([
                { label: 'Bill', render: (i) => `<code>${UI.esc(i.invoice_no)}</code><div class="muted small">${UI.esc(UI.dateShort(i.created_at))}</div>` },
                { label: 'Total', num: true, render: (i) => UI.money(i.net) },
                { label: 'Status', render: (i) => UI.statusBadge(i.status) },
                { label: '', render: (i) => `<div class="btn-row"><button type="button" class="btn ghost sm" data-view-inv="${i.id}">View</button><button type="button" class="btn ghost sm" data-print-inv="${i.id}">Print</button></div>` },
              ], walkinInvoices) : '<div class="muted small" style="padding:12px">No walk-in service bills raised yet. Click <b>+ Raise service bill</b> for bandage, injection or dressing.</div>'}
            </div>
          </div>` : ''}

          ${chart.length ? `<div class="card"><div class="card-head"><h3>Previous readings</h3></div>
            <div class="card-body tight">${UI.table([
              { label: 'When', render: (v) => UI.esc(UI.dateShort(v.recorded_at)) },
              { label: 'BP', render: (v) => `${UI.esc(v.bp_systolic || '—')}/${UI.esc(v.bp_diastolic || '—')}` },
              { label: 'Pulse', render: (v) => UI.esc(v.pulse || '—') },
              { label: 'Temp', render: (v) => UI.esc(v.temp_c || '—') },
              { label: 'SpO₂', render: (v) => UI.esc(v.spo2 || '—') },
              { label: 'Wt', render: (v) => UI.esc(v.weight_kg || '—') },
              { label: 'BMI', render: (v) => UI.esc(v.bmi || '—') },
            ], chart.slice(0, 10))}</div></div>`
            : `<div class="card"><div class="card-body">${
              UI.empty('No readings on this chart yet.', '📋')}</div></div>`}
        </div>
      </div>`;

    const raiseBtn = el.querySelector('#vs-raise-bill');
    if (raiseBtn) {
      raiseBtn.addEventListener('click', () => openNurseServiceBill({
        patient,
        onRaised: () => APP.reload(),
      }));
    }
    const wiHost = el.querySelector('#vs-walkin-bills');
    if (wiHost && walkinInvoices.length) {
      UI.bindRows(wiHost, walkinInvoices, (i) => openNurseBillView(i.id));
      wiHost.querySelectorAll('[data-view-inv]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        openNurseBillView(Number(b.dataset.viewInv));
      }));
    }
    el.querySelectorAll('[data-print-inv]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const win = UI.openPrintWindow();
      try {
        const inv = await API.get(`/api/billing/invoices/${b.dataset.printInv}`);
        if (APP.printInvoice) await APP.printInvoice(inv, win);
        else { if (win) win.close(); UI.err('Print helper unavailable.'); }
      } catch (err) {
        if (win) win.close();
        UI.err(err.message);
      }
    }));

    const form = el.querySelector('#v-form');
    wireBmi(form, el.querySelector('#bmi-out'));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const res = await API.post(`/api/patients/${patientId}/vitals`, UI.formValues(form));
        showAlerts(el.querySelector('#v-alerts'), res.alerts);
        UI.ok('Reading saved to the chart.');
        setTimeout(() => APP.navigate('vitals', { patientId }), 900);
      } catch (err) {
        UI.err(err.message);
        btn.disabled = false;
      }
    });
  }

  async function renderVitalsForm(el, visitId) {
    const visit = await API.get(`/api/visits/${visitId}`);
    APP.setSubtitle(`${visit.patient_name} · ${visit.uhid} · token #${visit.token_no || '—'}`);
    const actions = [{ id: 'back', label: '← Vitals queue', onClick: () => APP.navigate('vitals') }];
    const visitInvoices = (visit.invoices || []).filter((i) => i.status !== 'cancelled' && i.kind !== 'pharmacy');
    if (APP.can(['nurse', 'cashier'])) {
      actions.push({
        id: 'add-svc',
        label: '+ Add service bill',
        kind: 'teal',
        onClick: () => openNurseServiceBill({
          patient: { id: visit.patient_id, patient_name: visit.patient_name, uhid: visit.uhid },
          visitId: visit.id,
          existingInvoices: visitInvoices,
          onRaised: () => APP.reload(),
        }),
      });
    }
    APP.actions(actions);

    const last = visit.vitals[0];
    el.innerHTML = `
      ${visit.allergies ? `<div class="alert danger">⚠ <b>Allergies:</b> ${UI.esc(visit.allergies)}</div>` : ''}
      ${visit.screening_due ? '<div class="alert warn">⏰ <b>Yearly screening is due</b> — flag this to the doctor.</div>' : ''}

      <div class="grid sidebar-right">
        <div class="card">
          <div class="card-head"><h3>Record vitals</h3></div>
          <div class="card-body">
            <form id="v-form">
              ${vitalsFields(last)}
              <div id="bmi-out"></div>
              ${UI.field({ name: 'notes', label: 'Notes', type: 'textarea', rows: 2 })}
              <button class="btn block" type="submit">Save vitals</button>
            </form>
            <div id="v-alerts" class="mt"></div>
          </div>
        </div>

        <div>
          ${visit.vitals.length ? `<div class="card mb"><div class="card-head"><h3>Previous readings</h3></div>
            <div class="card-body tight">${UI.table([
              { label: 'When', render: (v) => UI.esc(UI.dateShort(v.recorded_at)) },
              { label: 'BP', render: (v) => `${UI.esc(v.bp_systolic || '—')}/${UI.esc(v.bp_diastolic || '—')}` },
              { label: 'Pulse', render: (v) => UI.esc(v.pulse || '—') },
              { label: 'Wt', render: (v) => UI.esc(v.weight_kg || '—') },
              { label: 'BMI', render: (v) => UI.esc(v.bmi || '—') },
            ], visit.vitals)}</div></div>` : ''}

          ${APP.can(['nurse', 'cashier']) ? `
          <div class="card mb">
            <div class="card-head"><h3>Services &amp; bills</h3>
              <button type="button" class="btn teal sm" id="vf-add-svc">+ Add service bill</button></div>
            <div class="card-body tight" id="vf-bills">
              ${visitInvoices.length ? UI.table([
                { label: 'Bill', render: (i) => `<code>${UI.esc(i.invoice_no)}</code>` },
                { label: 'Total', num: true, render: (i) => UI.money(i.net) },
                { label: 'Status', render: (i) => UI.statusBadge(i.status) },
                { label: '', render: (i) => `<div class="btn-row"><button type="button" class="btn ghost sm" data-vf-view="${i.id}">View</button><button type="button" class="btn ghost sm" data-vf-print="${i.id}">Print</button></div>` },
              ], visitInvoices) : '<div class="muted small" style="padding:12px">No service bills raised on this visit yet.</div>'}
            </div>
          </div>` : ''}

          <div class="card"><div class="card-head"><h3>Update pharmacy details</h3></div>
            <div class="card-body">
              <div class="muted small mb">Workflow step: “Update patient pharmacy information”.</div>
              <form id="ph-form">
                ${UI.field({ name: 'pharmacyName', label: 'Preferred pharmacy', value: visit.pharmacy_name || '' })}
                ${UI.field({ name: 'pharmacyPhone', label: 'Pharmacy phone', value: visit.pharmacy_phone || '' })}
                <button class="btn ghost block" type="submit">Save</button>
              </form>
            </div>
          </div>
        </div>
      </div>`;

    const form = el.querySelector('#v-form');
    wireBmi(form, el.querySelector('#bmi-out'));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const res = await API.post(`/api/visits/${visitId}/vitals`, UI.formValues(form));
        showAlerts(el.querySelector('#v-alerts'), res.alerts);
        UI.ok('Vitals recorded — the patient can go through to the exam room.');
      } catch (err) {
        UI.err(err.message);
      } finally { btn.disabled = false; }
    });

    el.querySelector('#ph-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await API.patch(`/api/patients/${visit.patient_id}`, UI.formValues(e.target));
      UI.ok('Pharmacy details updated.');
    });

    const vfAdd = el.querySelector('#vf-add-svc');
    if (vfAdd) {
      vfAdd.addEventListener('click', () => openNurseServiceBill({
        patient: { id: visit.patient_id, patient_name: visit.patient_name, uhid: visit.uhid },
        visitId: visit.id,
        existingInvoices: visitInvoices,
        onRaised: () => APP.reload(),
      }));
    }
    const vfHost = el.querySelector('#vf-bills');
    if (vfHost && visitInvoices.length) {
      UI.bindRows(vfHost, visitInvoices, (i) => openNurseBillView(i.id));
      vfHost.querySelectorAll('[data-vf-view]').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        openNurseBillView(Number(b.dataset.vfView));
      }));
      vfHost.querySelectorAll('[data-vf-print]').forEach((b) => b.addEventListener('click', async (e) => {
        e.stopPropagation();
        const win = UI.openPrintWindow();
        try {
          const inv = await API.get(`/api/billing/invoices/${b.dataset.vfPrint}`);
          if (APP.printInvoice) await APP.printInvoice(inv, win);
          else { if (win) win.close(); UI.err('Print helper unavailable.'); }
        } catch (err) { if (win) win.close(); UI.err(err.message); }
      }));
    }
  }

  // ------------------------------------------------------------ consultation
  APP.register('consult', {
    title: 'Consultation',
    subtitle: 'Clinical care, diagnoses, prescriptions and orders',

    async render(el, params) {
      if (params.visitId) return renderConsult(el, Number(params.visitId));

      /*
       * The queue is the usual way in and not the only one.
       *
       * A review patient rings to say the sugars are up and needs a repeat
       * panel; a film has to be repeated a week after the clinic; a colleague
       * asks for a test on somebody who was seen yesterday. None of those is
       * in today's queue, and an empty station used to mean the doctor had no
       * way to order anything at all — so the request went on paper, or by
       * phone to the lab, and nothing about it reached the record.
       *
       * Searching finds any registered patient. From there a doctor can order
       * diagnostics or open the full record, both of which stand on their own
       * without a visit.
       */
      /*
       * A doctor's own list comes first.
       *
       * Everyone booked with them today is on it, whether or not they have
       * walked in yet — the queue only holds people who have arrived and been
       * through the desk, and a doctor wanting to look at their two o'clock
       * before the clinic starts should not have to go and search for them by
       * name. Their own patients, then whoever is waiting, then everybody else.
       */
      const mine = APP.user.role === 'doctor'
        ? await API.get('/api/appointments/my-day').catch(() => null)
        : null;

      el.innerHTML = `
        ${mine ? '<div id="cs-mine" class="mb"></div>' : ''}
        <div id="cs-queue" class="mb"></div>
        <div class="card">
          <div class="card-head"><h3>Anyone else</h3>
            <span class="muted small">Search by name, UHID or mobile — order tests without a visit</span></div>
          <div class="card-body">
            <div class="search-row">
              <input type="search" id="cs-q" placeholder="Name, UHID or mobile number…" autocomplete="off">
            </div>
            <div id="cs-results"></div>
          </div>
        </div>`;

      if (mine) drawMyList(el.querySelector('#cs-mine'), mine);

      let t;
      const results = el.querySelector('#cs-results');
      el.querySelector('#cs-q').addEventListener('input', (e) => {
        clearTimeout(t);
        t = setTimeout(async () => {
          const q = e.target.value.trim();
          if (q.length < 2) return void (results.innerHTML = '');
          let rows = [];
          try { rows = (await API.get('/api/patients' + API.qs({ q, limit: 8 }))).rows; }
          catch (err) { return void (results.innerHTML = `<div class="alert warn">${UI.esc(err.message)}</div>`); }
          results.innerHTML = rows.length ? rows.map((p) => `
            <div class="row-between mb" style="gap:8px;align-items:center">
              <span><b>${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}</b>
                <span class="muted small"> ${UI.esc(p.uhid)} · ${UI.esc(p.age_years || '—')}${
                  UI.esc((p.gender || '').charAt(0).toUpperCase())}${
                  p.phone ? ' · ' + UI.esc(p.phone) : ''}</span>
                ${p.allergies ? ' ' + UI.badge('⚠ Allergy', 'danger') : ''}</span>
              <span style="flex:none">
                <button class="btn sm" data-order="${p.id}"
                  data-name="${UI.esc(p.first_name + ' ' + (p.last_name || ''))}">Order tests</button>
                <button class="btn ghost sm" data-record="${p.id}">Record</button>
              </span>
            </div>`).join('')
            : '<div class="muted small">Nobody matched. Register them at the front desk first.</div>';

          results.querySelectorAll('[data-order]').forEach((b) => b.addEventListener('click', () =>
            openLabOrder({
              patientId: Number(b.dataset.order),
              patientName: b.dataset.name.trim(),
              onPlaced: () => APP.navigate('lab'),
            })));
          results.querySelectorAll('[data-record]').forEach((b) => b.addEventListener('click', () =>
            APP.navigate('patients', { id: b.dataset.record })));
        }, 220);
      });

      await pickVisit(el.querySelector('#cs-queue'),
        ['vitals_done', 'with_provider', 'checked_in'], 'Patients ready to be seen',
        (id) => APP.navigate('consult', { visitId: id }));
    },
  });

  /**
   * The doctor's own list for today: everybody booked with them, arrived or
   * not, in the order they are due.
   *
   * A row is a patient rather than a stage, because that is the question the
   * doctor is asking — who am I seeing, and what for. What they have not done
   * yet is on the row too, so the list doubles as the running order: no
   * vitals, no note written, nothing ordered.
   */
  function drawMyList(host, day) {
    const live = day.rows.filter((r) => !['cancelled', 'no_show'].includes(r.status));
    host.innerHTML = `<div class="card">
      <div class="card-head"><h3>My patients today</h3>
        <span class="muted small">${UI.esc(day.label)}${day.hours ? ' · ' + UI.esc(day.hours) : ''} ·
          ${UI.num(day.summary.booked)} booked, ${UI.num(day.summary.arrived)} arrived</span>
        <a class="btn ghost sm" href="#/myclinic">My clinic</a></div>
      <div class="card-body tight" id="cs-mine-list"></div></div>`;

    const list = host.querySelector('#cs-mine-list');
    list.innerHTML = UI.table([
      { label: 'Time', render: (r) => `<b>${UI.esc(r.time)}</b>` +
        (r.token_no ? `<div class="muted small">Token ${UI.esc(r.token_no)}</div>` : '') },
      { label: 'Patient', render: (r) => `<b>${UI.esc(r.display_name)}</b>` +
        `<div class="muted small">${UI.esc(r.uhid || 'not registered')}${
          r.age_years ? ' · ' + UI.esc(r.age_years) + UI.esc((r.gender || '').charAt(0).toUpperCase()) : ''}</div>` },
      { label: 'For', render: (r) => UI.esc(UI.titleise(r.visit_kind || '')) +
        (r.reason ? `<div class="muted small">${UI.esc(r.reason)}</div>` : '') },
      { label: 'Flags', render: (r) => (r.allergies ? UI.badge('⚠ Allergy', 'danger') : '') },
      { label: 'Where', render: (r) => (r.visit_status
        ? UI.statusBadge(r.visit_status)
        : UI.badge(UI.titleise(r.status), r.status === 'checked_in' ? 'teal' : 'info')) },
      { label: '', render: (r) => (r.patient_id
        ? `<button class="btn sm" data-summary="${r.patient_id}" data-appt="${r.id}"
             data-visit="${r.visit_id || ''}">Open</button>`
        : '<span class="muted small">Register first</span>') },
    ], live, { emptyText: 'Nobody is booked with you today.' });

    const open = (b) => openPatientSummary({
      patientId: Number(b.dataset.summary),
      appointmentId: Number(b.dataset.appt) || null,
      visitId: Number(b.dataset.visit) || null,
    });
    if (!list._clinSumBound) {
      list._clinSumBound = true;
      list.addEventListener('click', (e) => {
        const b = e.target.closest('[data-summary]');
        if (!b) return;
        e.stopPropagation();
        open(b);
      });
    }
    UI.bindRows(list, live, (r) => {
      if (!r.patient_id) return;
      openPatientSummary({
        patientId: r.patient_id, appointmentId: r.id, visitId: r.visit_id || null,
      });
    });
  }

  /**
   * The patient in front of the doctor, on one screen.
   *
   * Two things happen here and they are the two the doctor actually needs
   * before anything else: a line about why the patient came, and the tests
   * that line calls for.
   *
   * The note is the hospital's own record. It is not the prescription's
   * "complaints" box — that one is printed on a sheet the patient carries out
   * to a pharmacist — and it is not the consultation's chief complaint, which
   * needs a visit to exist at all. This can be written about a patient who has
   * not arrived yet, and the screen says plainly where it does and does not go.
   */
  async function openPatientSummary({ patientId, appointmentId = null, visitId = null }) {
    let patient;
    let notes = [];
    try {
      [patient, notes] = await Promise.all([
        API.get(`/api/patients/${patientId}`),
        API.get(`/api/patients/${patientId}/notes`).catch(() => []),
      ]);
    } catch (err) { return void UI.err(err.message); }

    const noteList = (rows) => (rows.length
      ? rows.map((n) => `<div class="mb small" style="border-left:2px solid var(--line);padding-left:10px">
          ${UI.esc(n.note)}
          <div class="muted small">${UI.esc(n.by_name || 'Staff')} · ${UI.esc(UI.dateTime(n.created_at))}${
            n.visit_no ? ' · ' + UI.esc(n.visit_no) : ''}</div>
        </div>`).join('')
      : '<div class="muted small">Nothing on file yet.</div>');

    UI.modal({
      title: `${patient.first_name} ${patient.last_name || ''} — ${patient.uhid}`,
      size: 'wide',
      body: `
        ${patient.allergies ? `<div class="alert danger">⚠ <b>Allergies:</b> ${UI.esc(patient.allergies)}</div>` : ''}
        ${patient.chronic_conditions ? `<div class="alert info"><b>Chronic:</b> ${UI.esc(patient.chronic_conditions)}</div>` : ''}
        <div class="grid c2">
          <div>
            <dl class="kv">
              <dt>Age / Sex</dt><dd>${UI.esc(patient.age_years || '—')} / ${UI.esc(UI.titleise(patient.gender || '—'))}</dd>
              <dt>Phone</dt><dd>${UI.esc(patient.phone || '—')}</dd>
              <dt>Blood group</dt><dd>${UI.esc(patient.blood_group || '—')}</dd>
              <dt>Last seen</dt><dd>${patient.visits && patient.visits.length
                ? UI.esc(UI.date(patient.visits[0].arrived_at)) : 'First visit'}</dd>
            </dl>
          </div>
          <div>
            <h4>On file</h4>
            <div id="ps-notes" style="max-height:170px;overflow-y:auto">${noteList(notes)}</div>
          </div>
        </div>

        <h4 class="mt">Why they came today</h4>
        <textarea id="ps-note" rows="3" style="width:100%"
          placeholder="e.g. Fever four days, not settling with paracetamol. Sugars up since Deepavali."></textarea>
        <div class="muted small">Kept on the hospital record. It is not printed on the prescription —
          what goes on that sheet is written on the prescription itself.</div>
        <div id="ps-out"></div>`,
      footer: `<button class="btn ghost" data-act="__close">Close</button>
        <button class="btn ghost" data-act="record">Full record</button>
        ${visitId ? '<button class="btn ghost" data-act="consult">Open consultation</button>' : ''}
        <button class="btn ghost" data-act="labs">+ Order tests</button>
        <button class="btn" data-act="save">Save note</button>`,
      async onAction(act, modal) {
        const out = modal.querySelector('#ps-out');

        if (act === 'record') { UI.closeAllModals(); APP.navigate('patients', { id: patientId }); return; }
        if (act === 'consult') { UI.closeAllModals(); APP.navigate('consult', { visitId }); return; }

        if (act === 'labs') {
          /*
           * Saving first, so a doctor who typed the reason and then reached
           * for the tests does not lose the line they just wrote. Ordering is
           * usually the next thing after writing it, which is why the button
           * is here rather than a screen away.
           */
          const typed = modal.querySelector('#ps-note').value.trim();
          if (typed) {
            try {
              await API.post(`/api/patients/${patientId}/notes`, { note: typed, visitId, appointmentId });
              modal.querySelector('#ps-note').value = '';
            } catch (err) { UI.err(err.message); }
          }
          openLabOrder({
            patientId, visitId,
            patientName: `${patient.first_name} ${patient.last_name || ''}`.trim(),
            onPlaced: () => { UI.closeAllModals(); APP.reload(); },
          });
          return 'keep';
        }

        if (act !== 'save') return;
        const note = modal.querySelector('#ps-note').value.trim();
        if (!note) { out.innerHTML = '<div class="alert warn mt">Write the note first.</div>'; return 'keep'; }
        try {
          await API.post(`/api/patients/${patientId}/notes`, { note, visitId, appointmentId });
          UI.ok('Noted on the record.');
          modal.querySelector('#ps-note').value = '';
          modal.querySelector('#ps-notes').innerHTML =
            noteList(await API.get(`/api/patients/${patientId}/notes`).catch(() => []));
          out.innerHTML = '';
          return 'keep';
        } catch (err) { out.innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`; return 'keep'; }
      },
    });
  }

  async function renderConsult(el, visitId) {
    const [visit, drugs, tests] = await Promise.all([
      API.get(`/api/visits/${visitId}`),
      API.get('/api/pharmacy/drugs?limit=all'),
      API.get('/api/masters/lab-tests'),
    ]);
    const c = visit.consultation;
    const v = visit.vitals && visit.vitals.length ? visit.vitals[0] : null;

    APP.setSubtitle(`${visit.patient_name} · ${visit.uhid} · ${visit.age_years || '—'}/${(visit.gender || '').charAt(0).toUpperCase()}`);
    APP.actions([
      { id: 'back', label: '← Consultation queue', onClick: () => APP.navigate('consult') },
      { id: 'record', label: 'Patient record', onClick: () => APP.navigate('patients', { id: visit.patient_id }) },
    ]);

    el.innerHTML = `
      ${visit.allergies ? `<div class="alert danger">⚠ <b>Allergies:</b> ${UI.esc(visit.allergies)}</div>` : ''}
      ${visit.chronic_conditions ? `<div class="alert info"><b>Chronic conditions:</b> ${UI.esc(visit.chronic_conditions)}</div>` : ''}
      ${visit.screening_due ? '<div class="alert warn">⏰ Yearly screening is due — tick “screening done” once completed.</div>' : ''}
      ${c && c.signed_at ? '<div class="alert ok">This note is <b>signed</b>. Further edits will not change the signature time.</div>' : ''}

      <div class="grid sidebar-right">
        <div>
          <div class="card">
            <div class="card-head"><h3>Clinical note</h3><span class="muted small">SOAP</span></div>
            <div class="card-body">
              <form id="c-form">
                ${UI.field({ name: 'chiefComplaint', label: 'Chief complaint', value: c ? c.chief_complaint || '' : visit.reason_for_visit || '' })}
                ${UI.field({ name: 'subjective', label: 'S — history of present illness', type: 'textarea', rows: 3, value: c ? c.subjective || '' : '' })}
                ${UI.field({ name: 'objective', label: 'O — examination findings', type: 'textarea', rows: 3, value: c ? c.objective || '' : '' })}
                ${UI.field({ name: 'assessment', label: 'A — assessment', type: 'textarea', rows: 2, value: c ? c.assessment || '' : '' })}
                ${UI.field({ name: 'plan', label: 'P — plan', type: 'textarea', rows: 2, value: c ? c.plan || '' : '' })}
                ${UI.field({ name: 'advice', label: 'Advice to the patient', type: 'textarea', rows: 2, value: c ? c.advice || '' : '' })}
                <div class="grid c3">
                  ${UI.field({ name: 'followUpDays', label: 'Review in (days)', type: 'number', min: 0, value: c ? c.follow_up_days || '' : '' })}
                  ${UI.field({ name: 'referredTo', label: 'Referred to', value: c ? c.referred_to || '' : '' })}
                  <div>${UI.checkbox({ name: 'screeningDone', label: 'Yearly screening done', checked: c ? !!c.screening_done : false })}</div>
                </div>
              </form>
            </div>
          </div>

          <div class="card">
            <div class="card-head"><h3>Diagnoses</h3>
              <button class="btn ghost sm" id="add-dx">+ Add diagnosis</button></div>
            <div class="card-body" id="dx-list"></div>
          </div>

          <div class="card">
            <div class="card-head"><h3>Prescription</h3>
              <button class="btn ghost sm" id="add-rx">+ Add medicine</button></div>
            <div class="card-body" id="rx-list"></div>
          </div>

          <div class="card">
            <div class="card-head"><h3>External Referrals</h3>
              <span class="muted small">MRI, CT, scan centres, outside labs &amp; specialists</span></div>
            <div class="card-body" id="ref-box"></div>
          </div>
        </div>

        <div>
          <div class="card">
            <div class="card-head"><h3>Vitals today</h3>
              <button type="button" class="btn ghost sm" id="edit-vitals">${v ? 'Update' : '+ Add vitals'}</button></div>
            <div class="card-body" id="consult-vitals-body"></div>
          </div>

          <div class="card"><div class="card-head"><h3>Diagnostic orders</h3>
            <button class="btn ghost sm" id="order-labs">+ Order tests</button></div>
            <div class="card-body" id="lab-list"></div>
          </div>

          <div class="card"><div class="card-head"><h3>Actions</h3></div>
            <div class="card-body">
              <button class="btn block mb" id="save-note">Save clinical note</button>
              <button class="btn teal block mb" id="sign-note">Sign &amp; send to check-out</button>
              <button class="btn ghost block" id="print-rx">Print prescription</button>
            </div>
          </div>
        </div>
      </div>`;

    // ---- vitals today (add or update in place without losing unsaved notes)
    let currentVitals = v;
    const drawConsultVitals = () => {
      const btn = el.querySelector('#edit-vitals');
      const host = el.querySelector('#consult-vitals-body');
      if (btn) btn.textContent = currentVitals ? 'Update' : '+ Add vitals';
      if (!host) return;
      if (!currentVitals) {
        host.innerHTML = '<div class="alert warn">No vitals recorded yet.</div>';
        return;
      }
      const cv = currentVitals;
      host.innerHTML = `
        <div class="muted small mb" style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap">
          <span>Taken ${UI.esc(UI.time(cv.recorded_at))}${cv.amended_at ? ' · updated' : ''}</span>
          ${cv.purpose ? `<span class="badge ghost">${UI.esc(cv.purpose)}</span>` : ''}
        </div>
        <dl class="kv">
          <dt>BP</dt><dd><b>${UI.esc(cv.bp_systolic || '—')}/${UI.esc(cv.bp_diastolic || '—')}</b> mmHg</dd>
          <dt>Pulse</dt><dd>${UI.esc(cv.pulse || '—')} bpm</dd>
          ${cv.resp_rate ? `<dt>Resp rate</dt><dd>${UI.esc(cv.resp_rate)} /min</dd>` : ''}
          <dt>Temp</dt><dd>${UI.esc(cv.temp_c || '—')}${cv.temp_c ? (Number(cv.temp_c) > 45 ? ' °F' : ' °C') : ''}</dd>
          <dt>SpO₂</dt><dd>${UI.esc(cv.spo2 || '—')}%</dd>
          <dt>Wt / BMI</dt><dd>${UI.esc(cv.weight_kg || '—')} kg / ${UI.esc(cv.bmi || '—')}</dd>
          <dt>Sugar</dt><dd>${UI.esc(cv.blood_sugar || '—')}${cv.blood_sugar ? ' mg/dL' : ''}</dd>
          ${cv.pain_score != null ? `<dt>Pain</dt><dd>${UI.esc(cv.pain_score)}/10</dd>` : ''}
          ${cv.notes ? `<dt>Notes</dt><dd>${UI.esc(cv.notes)}</dd>` : ''}
        </dl>`;
    };
    drawConsultVitals();

    el.querySelector('#edit-vitals').addEventListener('click', () => {
      const existing = currentVitals;
      UI.modal({
        title: `${existing ? 'Update vitals' : 'Add vitals'} — ${visit.patient_name}`,
        size: 'wide',
        body: `
          <form id="cv-form">
            ${vitalsFields(existing, existing)}
            <div id="cv-bmi" class="mb"></div>
            ${UI.field({ name: 'notes', label: 'Clinical notes', value: existing ? existing.notes || '' : '', placeholder: 'Observations…' })}
          </form>`,
        footer: `<button type="button" class="btn ghost" data-act="__close">Cancel</button>
                 <button type="button" class="btn teal" data-act="save">${existing ? 'Update vitals' : 'Save vitals'}</button>`,
        onMount(modal) {
          wireBmi(modal.querySelector('#cv-form'), modal.querySelector('#cv-bmi'));
        },
        async onAction(act, modal) {
          if (act !== 'save') return;
          const form = modal.querySelector('#cv-form');
          if (!form.reportValidity()) return 'keep';
          const values = UI.formValues(form);
          let res;
          if (existing) {
            res = await API.patch(`/api/patients/${visit.patient_id}/vitals/${existing.id}`, values);
            UI.ok('Vitals updated.');
          } else {
            res = await API.post(`/api/patients/${visit.patient_id}/vitals`, { ...values, visitId: visit.id });
            UI.ok('Vitals saved.');
          }
          currentVitals = res;
          drawConsultVitals();
          if ((res.alerts || []).some((a) => a.level === 'critical')) {
            UI.err('Critical reading flagged in vitals.');
          }
        },
      });
    });

    // ---- diagnoses -------------------------------------------------------
    let diagnoses = c && c.diagnoses ? c.diagnoses.map((d) => ({ icdCode: d.icd_code, title: d.title, kind: d.kind })) : [];
    const drawDx = () => {
      const host = el.querySelector('#dx-list');
      host.innerHTML = diagnoses.length ? diagnoses.map((d, i) =>
        `<div class="row-between mb"><span>${UI.badge(d.kind, 'teal')}
          <b>${UI.esc(d.icdCode || '')}</b> ${UI.esc(d.title)}</span>
          <button class="btn ghost sm" data-rm-dx="${i}">Remove</button></div>`).join('')
        : '<div class="muted small">No diagnosis recorded.</div>';
      host.querySelectorAll('[data-rm-dx]').forEach((b) => b.addEventListener('click', () => {
        diagnoses.splice(Number(b.dataset.rmDx), 1); drawDx();
      }));
    };
    drawDx();

    el.querySelector('#add-dx').addEventListener('click', () => {
      UI.modal({
        title: 'Add a diagnosis', size: 'narrow',
        body: `<div class="search-row"><input type="search" id="icd-q" placeholder="Search ICD-10 code or term…" autofocus></div>
               <div id="icd-res"></div>
               <fieldset class="mt"><legend>Or type it freely</legend>
                 ${UI.field({ name: 'title', label: 'Diagnosis' })}
                 ${UI.field({ name: 'kind', label: 'Type', value: 'provisional',
                   options: ['provisional','final','differential','comorbidity'].map((k) => ({ value: k, label: UI.titleise(k) })) })}
               </fieldset>`,
        footer: `<button class="btn ghost" data-act="__close">Cancel</button><button class="btn" data-act="add">Add</button>`,
        onMount(modal) {
          let t;
          modal.querySelector('#icd-q').addEventListener('input', (e) => {
            clearTimeout(t);
            t = setTimeout(async () => {
              const res = await API.get('/api/masters/icd' + API.qs({ q: e.target.value.trim() }));
              const host = modal.querySelector('#icd-res');
              host.innerHTML = res.map((r) =>
                `<button type="button" class="btn ghost sm block mb" data-icd="${UI.esc(r.code)}" data-title="${UI.esc(r.title)}"
                  style="justify-content:flex-start"><b>${UI.esc(r.code)}</b>&nbsp;${UI.esc(r.title)}</button>`).join('')
                || '<div class="muted small">No match.</div>';
              host.querySelectorAll('[data-icd]').forEach((b) => b.addEventListener('click', () => {
                diagnoses.push({ icdCode: b.dataset.icd, title: b.dataset.title,
                  kind: modal.querySelector('[name=kind]').value });
                UI.closeModal(); drawDx();
              }));
            }, 200);
          });
        },
        onAction(act, modal) {
          if (act !== 'add') return;
          const values = UI.formValues(modal);
          if (!values.title) { UI.err('Enter a diagnosis.'); return 'keep'; }
          diagnoses.push({ icdCode: null, title: values.title, kind: values.kind });
          drawDx();
        },
      });
    });

    // ---- prescriptions ---------------------------------------------------
    let prescriptions = c ? c.prescriptions.map((p) => rxMapItem(p)) : [];

    const drawRx = () => {
      const host = el.querySelector('#rx-list');
      if (!prescriptions.length) {
        host.innerHTML = '<div class="muted small" style="padding:10px 0">No medicines prescribed. Click "+ Add medicine" above.</div>';
        return;
      }
      host.innerHTML = `
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:28px">#</th>
                <th>Medicine</th>
                <th>Dosage (Morning - Noon - Night)</th>
                <th>Directions & Food</th>
                <th>Route</th>
                <th class="num">Days</th>
                <th class="num">Qty</th>
                <th style="width:36px"></th>
              </tr>
            </thead>
            <tbody>
              ${prescriptions.map((r, i) => `
                <tr style="vertical-align:top">
                  <td style="color:#888;padding-top:10px">${i + 1}</td>
                  <td>
                    <b style="font-size:13.5px">${UI.esc(r.drugName)}</b>
                    ${r.instructions ? `<div class="muted small" style="color:#0284c7;margin-top:2px">📝 ${UI.esc(r.instructions)}</div>` : ''}
                  </td>
                  <td>
                    <span class="badge" style="background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;font-weight:800;font-size:12px;padding:3px 8px;border-radius:4px">
                      ${UI.esc(r.pattern || r.dose || '1 - 0 - 1')}
                    </span>
                    <span class="muted small" style="margin-left:4px">${UI.esc(rxUnitLabel(2, r.unit || r.doseUnit || 'tablet'))}</span>
                  </td>
                  <td>
                    <div style="font-size:12.5px;font-weight:500">${UI.esc(r.plainDirection || r.foodRelation || '')}</div>
                  </td>
                  <td>
                    <span class="badge ghost" style="font-size:10.5px;font-weight:700">${UI.esc((r.route || 'oral').toUpperCase())}</span>
                  </td>
                  <td class="num" style="padding-top:10px">${UI.esc(r.durationDays || '—')}</td>
                  <td class="num" style="padding-top:10px"><b>${UI.esc(r.quantity || 0)}</b> <span class="muted small">${UI.esc(rxUnitLabel(r.quantity, r.unit || r.doseUnit || 'tablet'))}</span></td>
                  <td>
                    <button type="button" class="btn ghost sm" data-rm-rx="${i}" style="color:var(--danger,#dc2626);font-size:16px;padding:2px 8px" title="Remove">×</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`;
      host.querySelectorAll('[data-rm-rx]').forEach((b) => b.addEventListener('click', () => {
        prescriptions.splice(Number(b.dataset.rmRx), 1);
        drawRx();
      }));
    };
    drawRx();

    el.querySelector('#add-rx').addEventListener('click', () => {
      UI.modal({
        title: 'Add a medicine',
        size: 'wide',
        body: `<form id="rx-form">
          <div class="field mb">
            <label>Medicine <span class="req">*</span></label>
            <input type="hidden" name="drugId" id="rx-drug-id" value="">
            
            <div id="rx-chosen" style="display:none;margin-bottom:12px">
              <div class="alert ok" style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-radius:8px">
                <div>
                  <div id="rx-chosen-name" style="font-size:14.5px;font-weight:700"></div>
                  <div id="rx-chosen-desc" class="muted small"></div>
                </div>
                <button type="button" class="btn ghost sm" id="rx-btn-change" style="margin-left:12px">Change medicine</button>
              </div>
            </div>

            <div id="rx-picker-container" class="picker" style="border:1px solid var(--line);border-radius:8px;background:var(--surface)">
              <div>
                <input type="search" id="rx-search-input" placeholder="🔍 Type to search medicine name, generic formula, brand..." autocomplete="off" autofocus
                  style="width:100%;border:0;border-bottom:1px solid var(--line);padding:10px 12px;font-size:13.5px;border-radius:8px 8px 0 0;box-sizing:border-box">
              </div>
              <div class="picker-list" id="rx-picker-list" style="max-height:200px;overflow-y:auto"></div>
            </div>
          </div>

          <div id="rx-warn"></div>

          <div id="rx-builder" style="display:none;margin-top:10px">
            <div style="background:var(--bg,#f8fafc);border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin-bottom:12px">
              <div style="font-size:12px;font-weight:700;color:var(--text);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.5px">
                How much, and when
              </div>
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
                <div style="display:flex;align-items:center;gap:8px">
                  <label style="display:flex;flex-direction:column;align-items:center;gap:3px">
                    <span style="font-size:11px;font-weight:600;color:var(--muted)">Morning</span>
                    <input type="number" id="rx-slot-morning" name="doseMorning" min="0" step="0.5" value="1"
                      style="width:72px;text-align:center;font-size:16px;font-weight:700;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--surface)">
                  </label>
                  <span style="font-weight:700;color:var(--muted);font-size:16px;margin-top:14px">-</span>
                  <label style="display:flex;flex-direction:column;align-items:center;gap:3px">
                    <span style="font-size:11px;font-weight:600;color:var(--muted)">Noon</span>
                    <input type="number" id="rx-slot-noon" name="doseAfternoon" min="0" step="0.5" value="0"
                      style="width:72px;text-align:center;font-size:16px;font-weight:700;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--surface)">
                  </label>
                  <span style="font-weight:700;color:var(--muted);font-size:16px;margin-top:14px">-</span>
                  <label style="display:flex;flex-direction:column;align-items:center;gap:3px">
                    <span style="font-size:11px;font-weight:600;color:var(--muted)">Night</span>
                    <input type="number" id="rx-slot-night" name="doseNight" min="0" step="0.5" value="1"
                      style="width:72px;text-align:center;font-size:16px;font-weight:700;padding:6px;border:1px solid var(--line);border-radius:6px;background:var(--surface)">
                  </label>
                  <span id="rx-unit-text" class="badge" style="background:#e0f2fe;color:#0369a1;font-weight:700;padding:4px 8px;margin-top:14px;border-radius:4px;font-size:12px">tablets</span>
                </div>
              </div>
            </div>

            <div class="grid c3 mb">
              <label class="field">
                <span>Food</span>
                <select id="rx-food-relation" name="foodRelation">
                  <option value="after_food" selected>After food</option>
                  <option value="before_food">Before food</option>
                  <option value="with_food">With food</option>
                  <option value="empty_stomach">Empty stomach</option>
                  <option value="bedtime">At bedtime</option>
                  <option value="anytime">Any time</option>
                </select>
              </label>
              <label class="field">
                <span>For how many days</span>
                <input type="number" id="rx-duration-days" name="durationDays" min="1" value="5">
              </label>
              <label class="field">
                <span>Total to dispense</span>
                <input type="number" id="rx-quantity" name="quantity" min="0" step="0.5" value="10">
              </label>
            </div>

            <div class="grid c2 mb">
              <label class="field">
                <span>Route</span>
                <select id="rx-route" name="route">
                  <option value="oral" selected>ORAL</option>
                  <option value="topical">TOPICAL</option>
                  <option value="inhalation">INHALATION</option>
                  <option value="eye">EYE</option>
                  <option value="ear">EAR</option>
                  <option value="nasal">NASAL</option>
                  <option value="iv">IV</option>
                  <option value="im">IM</option>
                  <option value="sc">SC</option>
                  <option value="rectal">RECTAL</option>
                </select>
              </label>
              <label class="field">
                <span>Only when needed?</span>
                <select id="rx-as-needed" name="frequency">
                  <option value="regular" selected>Regular schedule (1-0-1)</option>
                  <option value="SOS">SOS — only if needed</option>
                  <option value="STAT">STAT — one dose, at once</option>
                </select>
              </label>
            </div>

            <div class="field mb">
              <label><span>Note for the patient</span></label>
              <input type="text" id="rx-instructions" name="instructions" placeholder="Finish the full course · plenty of water · do not chew" value="">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">
                <button type="button" class="btn ghost sm rx-quick-chip" style="font-size:11px;padding:2px 8px;border-radius:12px" data-val="Finish the full course">Finish full course</button>
                <button type="button" class="btn ghost sm rx-quick-chip" style="font-size:11px;padding:2px 8px;border-radius:12px" data-val="Plenty of water">Plenty of water</button>
                <button type="button" class="btn ghost sm rx-quick-chip" style="font-size:11px;padding:2px 8px;border-radius:12px" data-val="Do not chew">Do not chew</button>
                <button type="button" class="btn ghost sm rx-quick-chip" style="font-size:11px;padding:2px 8px;border-radius:12px" data-val="Take after meals">After meals</button>
                <button type="button" class="btn ghost sm rx-quick-chip" style="font-size:11px;padding:2px 8px;border-radius:12px" data-val="Apply thin layer locally">Apply thin layer</button>
              </div>
            </div>

            <div id="rx-preview-box" style="margin-top:12px;padding:12px 14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;font-size:13px;color:#166534">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span id="rx-prev-pat" style="font-weight:800;background:#15803d;color:#fff;padding:2px 8px;border-radius:4px;font-size:12.5px">1 - 0 - 1</span>
                <span id="rx-prev-text" style="font-weight:600">1 tablet in the morning and 1 tablet in the night, after food</span>
                <span id="rx-prev-extra" style="color:#14532d">· for 5 day(s) · 10 tablets in all</span>
              </div>
            </div>
          </div>
        </form>`,
        footer: `<button class="btn ghost" data-act="__close">Cancel</button><button class="btn" data-act="add" id="rx-submit-btn" disabled>Add to prescription</button>`,
        onMount(modal) {
          const drugIdInput = modal.querySelector('#rx-drug-id');
          const chosenBox = modal.querySelector('#rx-chosen');
          const chosenName = modal.querySelector('#rx-chosen-name');
          const chosenDesc = modal.querySelector('#rx-chosen-desc');
          const changeBtn = modal.querySelector('#rx-btn-change');
          const pickerContainer = modal.querySelector('#rx-picker-container');
          const searchInput = modal.querySelector('#rx-search-input');
          const pickerList = modal.querySelector('#rx-picker-list');
          const warn = modal.querySelector('#rx-warn');
          const builder = modal.querySelector('#rx-builder');
          const submitBtn = modal.querySelector('#rx-submit-btn');

          const mInput = modal.querySelector('#rx-slot-morning');
          const nInput = modal.querySelector('#rx-slot-noon');
          const eInput = modal.querySelector('#rx-slot-night');
          const unitBadge = modal.querySelector('#rx-unit-text');
          const foodSelect = modal.querySelector('#rx-food-relation');
          const daysInput = modal.querySelector('#rx-duration-days');
          const qtyInput = modal.querySelector('#rx-quantity');
          const routeSelect = modal.querySelector('#rx-route');
          const asNeededSelect = modal.querySelector('#rx-as-needed');
          const instInput = modal.querySelector('#rx-instructions');

          const prevPat = modal.querySelector('#rx-prev-pat');
          const prevText = modal.querySelector('#rx-prev-text');
          const prevExtra = modal.querySelector('#rx-prev-extra');

          let selectedDrug = null;
          let qtyTouched = false;

          const updatePreview = () => {
            const m = Number(mInput.value) || 0;
            const n = Number(nInput.value) || 0;
            const e = Number(eInput.value) || 0;
            const unit = selectedDrug ? rxUnitFor(selectedDrug.form) : 'tablet';
            unitBadge.textContent = rxUnitLabel(2, unit);

            const days = Math.max(Number(daysInput.value) || 1, 1);
            if (!qtyTouched) {
              const perDay = Math.max(m + n + e, (asNeededSelect.value === 'regular' ? 1 : 1));
              qtyInput.value = Math.ceil(perDay * days);
            }
            const qty = Number(qtyInput.value) || 0;

            const lineObj = {
              doseMorning: m, doseAfternoon: n, doseNight: e,
              unit, foodRelation: foodSelect.value,
              frequency: asNeededSelect.value !== 'regular' ? asNeededSelect.value : (m + n + e === 2 ? 'BD' : (m + n + e === 3 ? 'TDS' : 'OD'))
            };

            prevPat.textContent = rxPattern(lineObj);
            prevText.textContent = rxPlainDirection(lineObj);
            prevExtra.textContent = `· for ${days} day(s) · ${qty} ${rxUnitLabel(qty, unit)} in all`;
          };

          qtyInput.addEventListener('input', () => { qtyTouched = true; updatePreview(); });
          [mInput, nInput, eInput, foodSelect, daysInput, asNeededSelect].forEach((el) => {
            el.addEventListener('input', updatePreview);
            el.addEventListener('change', updatePreview);
          });

          // Quick note chips
          modal.querySelectorAll('.rx-quick-chip').forEach((chip) => {
            chip.addEventListener('click', () => {
              const val = chip.dataset.val;
              const cur = instInput.value.trim();
              if (!cur) instInput.value = val;
              else if (!cur.includes(val)) instInput.value = `${cur} · ${val}`;
            });
          });

          // Render filtered list of medicines
          const renderList = (filterText = '') => {
            const q = filterText.trim().toLowerCase();
            const hits = !q ? drugs : drugs.filter((d) => {
              const str = `${d.name} ${d.generic_name || ''} ${d.mfr || ''} ${d.strength || ''} ${d.form || ''} ${d.code || ''}`.toLowerCase();
              return str.includes(q);
            });

            if (!hits.length) {
              pickerList.innerHTML = `<div class="muted small" style="padding:16px 12px;text-align:center">No medicines found matching "<b>${UI.esc(filterText)}</b>".</div>`;
              return;
            }

            pickerList.innerHTML = hits.map((d) => {
              const inStock = d.on_hand > 0;
              const isSelected = String(drugIdInput.value) === String(d.id);
              const isSch = ['H', 'H1', 'X'].includes(String(d.schedule_type || '').toUpperCase());
              return `
                <button type="button" class="picker-item${isSelected ? ' on' : ''}" data-drug-id="${d.id}"
                  style="display:flex;align-items:center;justify-content:space-between;width:100%;padding:9px 12px;border:0;border-bottom:1px solid var(--line);background:transparent;text-align:left;cursor:pointer">
                  <span class="picker-text" style="flex:1;min-width:0">
                    <b style="font-size:13.5px">${UI.esc(d.name)} ${UI.esc(d.strength || '')}</b>
                    ${d.mfr ? `<span class="badge" style="background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700;margin-left:4px">${UI.esc(d.mfr)}</span>` : ''}
                    <span class="muted small" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">
                      ${UI.esc(d.form || 'medicine')}${d.generic_name ? ' · ' + UI.esc(d.generic_name) : ''}
                    </span>
                  </span>
                  <span style="display:flex;gap:6px;align-items:center;flex-shrink:0;margin-left:8px">
                    ${isSch ? `<span class="badge warn" style="font-size:11px">Sch ${UI.esc(d.schedule_type)}</span>` : ''}
                    <span class="badge ${inStock ? 'ok' : 'danger'}" style="font-size:11px">${inStock ? `${d.on_hand} in stock` : 'Out of stock'}</span>
                  </span>
                </button>`;
            }).join('');

            pickerList.querySelectorAll('[data-drug-id]').forEach((btn) => {
              btn.addEventListener('click', () => {
                selectDrug(Number(btn.dataset.drugId));
              });
            });
          };

          // Selection logic
          const selectDrug = (id) => {
            selectedDrug = drugs.find((d) => d.id === id);
            if (!selectedDrug) return;

            drugIdInput.value = selectedDrug.id;
            chosenName.innerHTML = `💊 ${UI.esc(selectedDrug.name)} ${UI.esc(selectedDrug.strength || '')} ` +
              (selectedDrug.mfr ? `<span class="badge" style="background:#e0f2fe;color:#0369a1;font-weight:700;font-size:10.5px">${UI.esc(selectedDrug.mfr)}</span> ` : '') +
              `<span class="badge teal">${UI.esc(selectedDrug.form || 'medicine')}</span>`;
            chosenDesc.innerHTML = `${selectedDrug.generic_name ? UI.esc(selectedDrug.generic_name) + ' · ' : ''}<b>${selectedDrug.on_hand > 0 ? `${selectedDrug.on_hand} in stock` : '<span style="color:var(--danger)">Out of stock in clinic</span>'}</b>`;
            
            chosenBox.style.display = 'block';
            pickerContainer.style.display = 'none';
            builder.style.display = 'block';
            submitBtn.disabled = false;

            // Allergy warning
            const allergies = (visit.allergies || '').toLowerCase();
            const hit = selectedDrug && allergies && allergies.split(/[,;]/).some((a) =>
              a.trim().length > 2 && `${selectedDrug.name} ${selectedDrug.generic_name || ''}`.toLowerCase().includes(a.trim()));
            warn.innerHTML = hit
              ? `<div class="alert danger mb">⚠ This may conflict with a recorded allergy: <b>${UI.esc(visit.allergies)}</b></div>`
              : (selectedDrug.on_hand <= 0 ? '<div class="alert warn mb">Out of stock in the clinic pharmacy.</div>' : '');

            // Form-specific route default
            const form = (selectedDrug.form || '').toLowerCase();
            if (form.includes('inj')) routeSelect.value = 'iv';
            else if (form.includes('ointment') || form.includes('cream') || form.includes('gel') || form.includes('lotion')) routeSelect.value = 'topical';
            else if (form.includes('inhal') || form.includes('spray')) routeSelect.value = 'inhalation';
            else if (form.includes('eye') || selectedDrug.name.toLowerCase().includes('eye')) routeSelect.value = 'eye';
            else if (form.includes('ear') || selectedDrug.name.toLowerCase().includes('ear')) routeSelect.value = 'ear';
            else routeSelect.value = 'oral';

            qtyTouched = false;
            updatePreview();
          };

          changeBtn.addEventListener('click', () => {
            drugIdInput.value = '';
            selectedDrug = null;
            chosenBox.style.display = 'none';
            builder.style.display = 'none';
            pickerContainer.style.display = 'block';
            warn.innerHTML = '';
            searchInput.value = '';
            submitBtn.disabled = true;
            renderList('');
            searchInput.focus();
          });

          searchInput.addEventListener('input', (e) => {
            renderList(e.target.value);
          });

          searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const first = pickerList.querySelector('[data-drug-id]');
              if (first) selectDrug(Number(first.dataset.drugId));
            }
          });

          renderList('');
        },
        onAction(act, modal) {
          if (act !== 'add') return;
          const drugId = modal.querySelector('#rx-drug-id').value;
          if (!drugId) {
            UI.err('Please search and select a medicine from the list.');
            modal.querySelector('#rx-search-input').focus();
            return 'keep';
          }
          const drug = drugs.find((d) => d.id === Number(drugId));
          const fullName = drug ? `${drug.name} ${drug.strength || ''}`.trim() : 'Medicine';
          const morning = Number(modal.querySelector('#rx-slot-morning').value) || 0;
          const noon = Number(modal.querySelector('#rx-slot-noon').value) || 0;
          const night = Number(modal.querySelector('#rx-slot-night').value) || 0;
          const foodRelation = modal.querySelector('#rx-food-relation').value;
          const durationDays = Number(modal.querySelector('#rx-duration-days').value) || 1;
          const quantity = Number(modal.querySelector('#rx-quantity').value) || 0;
          const instructions = modal.querySelector('#rx-instructions').value.trim();
          const route = modal.querySelector('#rx-route').value;
          const asNeeded = modal.querySelector('#rx-as-needed').value;

          const unit = drug ? rxUnitFor(drug.form) : 'tablet';
          const lineObj = {
            doseMorning: morning,
            doseAfternoon: noon,
            doseNight: night,
            unit,
            foodRelation,
            frequency: asNeeded !== 'regular' ? asNeeded : (morning + noon + night === 2 ? 'BD' : (morning + noon + night === 3 ? 'TDS' : 'OD')),
          };

          const pat = rxPattern(lineObj);
          const dir = rxPlainDirection(lineObj);

          prescriptions.push({
            drugId: Number(drugId),
            drugName: fullName,
            form: drug ? drug.form : null,
            scheduleType: drug ? drug.schedule_type : null,
            dose: `${pat} ${unit}`,
            pattern: pat,
            doseMorning: morning,
            doseAfternoon: noon,
            doseNight: night,
            doseUnit: unit,
            unit,
            foodRelation,
            frequency: lineObj.frequency,
            route,
            durationDays,
            quantity,
            instructions,
            plainDirection: dir,
          });
          drawRx();
        },
      });
    });

    // ---- lab ordering ----------------------------------------------------
    const drawLabs = () => {
      const host = el.querySelector('#lab-list');
      const active = (visit.labOrders || []).filter((o) => o.status !== 'cancelled');
      if (!active.length) {
        host.innerHTML = '<div class="muted small">None ordered.</div>';
        return;
      }
      const isSigned = !!(c && c.signed_at);
      host.innerHTML = active.map((o) => {
        const canModify = !isSigned && !o.released_at && !['sample_collected', 'in_process', 'result_entered', 'reported'].includes(o.status);
        return `
          <div class="mb small" style="border-bottom:1px solid var(--line);padding-bottom:8px">
            <div class="row-between">
              <span><b>${UI.esc(o.order_no)}</b> ${UI.statusBadge(o.status || 'pending')}</span>
              ${canModify ? `
                <span class="btn-row">
                  <button type="button" class="btn ghost sm" data-change-order="${o.id}" title="Change tests">Change</button>
                  <button type="button" class="btn ghost sm" data-remove-order="${o.id}" style="color:var(--danger)" title="Remove order">Remove</button>
                </span>` : ''}
            </div>
            <div class="muted">${UI.esc(o.tests || '')}</div>
          </div>`;
      }).join('');

      host.querySelectorAll('[data-remove-order]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const orderId = Number(btn.dataset.removeOrder);
          const order = (visit.labOrders || []).find((x) => x.id === orderId);
          if (!(await UI.confirm(`Remove diagnostic order ${order ? order.order_no : ''}?`))) return;
          try {
            try {
              await API.delete(`/api/lab/orders/${orderId}`);
            } catch {
              await API.post(`/api/lab/orders/${orderId}/cancel`, { reason: 'Removed by consulting doctor' });
            }
            visit.labOrders = (visit.labOrders || []).filter((x) => x.id !== orderId);
            drawLabs();
            UI.ok('Diagnostic order removed.');
          } catch (err) {
            UI.err(err.message);
          }
        });
      });

      host.querySelectorAll('[data-change-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const orderId = Number(btn.dataset.changeOrder);
          const order = (visit.labOrders || []).find((x) => x.id === orderId);
          openLabOrder({
            patientId: visit.patient_id, visitId, patientName: visit.patient_name, tests,
            existingOrder: order,
            onPlaced: (updated) => {
              if (updated) {
                const idx = (visit.labOrders || []).findIndex((x) => x.id === orderId);
                if (idx !== -1) visit.labOrders[idx] = { ...visit.labOrders[idx], ...updated };
              }
              drawLabs();
            },
          });
        });
      });
    };
    drawLabs();

    el.querySelector('#order-labs').addEventListener('click', () => openLabOrder({
      patientId: visit.patient_id, visitId, patientName: visit.patient_name, tests,
      onPlaced: (newOrder) => {
        if (newOrder) {
          visit.labOrders = visit.labOrders || [];
          visit.labOrders.push(newOrder);
        }
        drawLabs();
      },
    }));

    // ---- external referrals ----------------------------------------------
    const refWidget = window.ReferralUI ? ReferralUI.mount(
      el.querySelector('#ref-box'),
      c && c.referrals ? c.referrals : [],
      {
        onPrint: (refs) => {
          const formVals = UI.formValues(el.querySelector('#c-form'));
          ReferralUI.printReferralSlip({
            patient: {
              first_name: visit.patient_name,
              uhid: visit.uhid,
              age_years: visit.age_years,
              gender: visit.gender,
              phone: visit.phone,
              allergies: visit.allergies,
            },
            doctorName: visit.doctor_name || APP.user.name,
            vitals: visit.vitals && visit.vitals[0] ? visit.vitals[0] : null,
            diagnoses,
            referrals: refs,
            chiefComplaint: formVals.chiefComplaint || (c && c.chief_complaint) || visit.reason_for_visit || '',
            date: visit.arrived_at || new Date(),
            docNo: visit.visit_no || '',
          });
        },
      }
    ) : null;

    // ---- save / sign -----------------------------------------------------
    const collect = () => {
      const refs = refWidget ? refWidget.collect() : [];
      if (refs === null) return null;
      return { ...UI.formValues(el.querySelector('#c-form')), diagnoses, prescriptions, referrals: refs };
    };

    el.querySelector('#save-note').addEventListener('click', async (e) => {
      const payload = collect();
      if (!payload) return;
      e.target.disabled = true;
      try {
        const res = await API.post(`/api/visits/${visitId}/consultation`, payload);
        if (window.ReferralUI) ReferralUI.clearFacilitiesCache();
        UI.ok('Clinical note saved.');
        if (res && Array.isArray(res.prescriptions)) {
          prescriptions = res.prescriptions.map((p) => rxMapItem(p));
          drawRx();
        }
        if (refWidget && res && Array.isArray(res.referrals)) {
          refWidget.setItems(res.referrals);
        }
      } catch (err) { UI.err(err.message); } finally { e.target.disabled = false; }
    });

    el.querySelector('#sign-note').addEventListener('click', async (e) => {
      const payload = collect();
      if (!payload) return;
      if (!(await UI.confirm('Sign this note and send the patient to the next step?'))) return;
      e.target.disabled = true;
      try {
        await API.post(`/api/visits/${visitId}/consultation`, payload);
        if (window.ReferralUI) ReferralUI.clearFacilitiesCache();
        const res = await API.post(`/api/visits/${visitId}/consultation/sign`);
        UI.ok(`Signed. Next: ${UI.titleise(res.nextStep)}${res.labsOpen ? ` (${res.labsOpen} lab order open)` : ''}.`);
        APP.navigate('consult');
      } catch (err) { UI.err(err.message); e.target.disabled = false; }
    });

    el.querySelector('#print-rx').addEventListener('click', () => {
      const formVals = UI.formValues(el.querySelector('#c-form'));
      printPrescription(visit, diagnoses, prescriptions, formVals, c);
    });
  }

  /**
   * Order diagnostics for a patient.
   *
   * Shared by the consultation and by the "anyone else" search on the
   * Consultation landing page, because ordering a test is not always part of
   * writing a note: a patient rings up about a sugar reading, a review patient
   * needs a repeat film, a colleague asks for a panel before the next clinic.
   * None of those has a visit open, and a lab order does not need one.
   *
   * What is deliberately not here is a rate. The doctor picks what the patient
   * needs; the cashier prices it and takes the money; the bench sees it after
   * that. The dialog says so rather than letting the order look finished.
   */
  async function openLabOrder({ patientId, visitId = null, patientName = '', tests = null, existingOrder = null, onPlaced }) {
    const catalogue = tests || await API.get('/api/masters/lab-tests');
    const chosen = new Set();
    if (existingOrder && existingOrder.test_ids) {
      String(existingOrder.test_ids).split(',').forEach((id) => {
        const n = Number(id.trim());
        if (n) chosen.add(n);
      });
    }
    const prices = APP.seesPrices();

    UI.modal({
      title: existingOrder ? `Change diagnostics — ${existingOrder.order_no}` : `Order diagnostics${patientName ? ' — ' + patientName : ''}`,
      size: 'wide',
      body: `<div class="search-row"><input type="search" id="lt-q" placeholder="Filter tests…" autofocus>
          <select name="priority">
            <option value="routine"${existingOrder && existingOrder.priority === 'routine' ? ' selected' : ''}>Routine</option>
            <option value="urgent"${existingOrder && existingOrder.priority === 'urgent' ? ' selected' : ''}>Urgent</option>
            <option value="stat"${existingOrder && existingOrder.priority === 'stat' ? ' selected' : ''}>STAT</option>
          </select></div>
        <div id="lt-list" class="table-wrap" style="max-height:340px;overflow-y:auto"></div>
        ${UI.field({ name: 'clinicalNotes', label: 'Clinical notes for the lab', placeholder: 'e.g. fasting sample, suspected anaemia', value: existingOrder ? existingOrder.clinical_notes || '' : '' })}
        <div id="lt-total" class="alert info" ${chosen.size ? '' : 'hidden'}></div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button><button class="btn" data-act="order">${existingOrder ? 'Update order' : 'Place order'}</button>`,
      onMount(modal) {
        const updateTotal = () => {
          const total = catalogue.filter((t) => chosen.has(t.id)).reduce((sum, t) => sum + (t.price || 0), 0);
          const out = modal.querySelector('#lt-total');
          out.hidden = !chosen.size;
          out.innerHTML = prices
            ? `${chosen.size} test(s) selected — <b>${UI.money(total)}</b> will be added to the bill.`
            : `${chosen.size} test(s) selected. The cashier prices these and takes the payment;
               the lab starts once the bill is settled.`;
        };
        const draw = (filter = '') => {
          const rows = catalogue.filter((t) => !filter
            || `${t.name || ''} ${t.code || ''} ${t.sub_group || ''} ${t.bill_group || ''} ${t.sample_type || ''}`
              .toLowerCase().includes(filter));
          modal.querySelector('#lt-list').innerHTML = `<table><thead><tr>
            <th></th><th>Test</th><th>Category / Sub-group</th><th>Sample</th>${
              prices ? '<th class="num">Price</th>' : ''}<th class="num">TAT</th></tr></thead><tbody>
            ${rows.map((t) => `<tr><td><input type="checkbox" data-test="${t.id}"${chosen.has(t.id) ? ' checked' : ''}></td>
              <td><b>${UI.esc(t.name)}</b><div class="muted small">${UI.esc(t.code)}</div></td>
              <td><div>${UI.esc(t.sub_group || t.bill_group || UI.titleise(t.category))}</div>
                  ${t.bill_group && t.sub_group && t.bill_group !== t.sub_group ? `<div class="muted small">${UI.esc(t.bill_group)}</div>` : ''}</td>
              <td>${UI.esc(t.sample_type || '—')}</td>
              ${prices ? `<td class="num">${UI.money(t.price)}</td>` : ''}<td class="num">${UI.esc(t.tat_hours)}h</td></tr>`).join('')}
            </tbody></table>`;
          modal.querySelectorAll('[data-test]').forEach((cb) => cb.addEventListener('change', () => {
            const id = Number(cb.dataset.test);
            if (cb.checked) chosen.add(id); else chosen.delete(id);
            updateTotal();
          }));
        };
        draw();
        updateTotal();
        modal.querySelector('#lt-q').addEventListener('input', (e) => draw(e.target.value.trim().toLowerCase()));
      },
      async onAction(act, modal) {
        if (act !== 'order') return;
        if (!chosen.size) { UI.err('Select at least one test.'); return 'keep'; }
        const values = UI.formValues(modal);
        if (existingOrder) {
          await API.put(`/api/lab/orders/${existingOrder.id}`, {
            tests: [...chosen].map((id) => ({ testId: id })),
            priority: values.priority, clinicalNotes: values.clinicalNotes,
          });
          const chosenTests = catalogue.filter((t) => chosen.has(t.id));
          const updated = {
            ...existingOrder,
            tests: chosenTests.map((t) => t.name).join(', '),
            test_ids: [...chosen].join(','),
            priority: values.priority,
            clinical_notes: values.clinicalNotes,
          };
          UI.ok(`Order ${existingOrder.order_no} updated.`);
          if (onPlaced) onPlaced(updated);
        } else {
          const order = await API.post('/api/lab/orders', {
            patientId, visitId,
            tests: [...chosen].map((id) => ({ testId: id })),
            priority: values.priority, clinicalNotes: values.clinicalNotes,
          });
          const chosenTests = catalogue.filter((t) => chosen.has(t.id));
          order.tests = chosenTests.map((t) => t.name).join(', ');
          order.test_ids = [...chosen].join(',');
          UI.ok(`Order ${order.order_no} placed — it goes to the cashier, then the lab.`);
          if (onPlaced) onPlaced(order);
        }
      },
    });
  }

  function printPrescription(visit, diagnoses, prescriptions, formVals = {}, consultation = null) {
    const complaints = formVals.chiefComplaint || (consultation && consultation.chief_complaint) || visit.reason_for_visit || '';
    const findings = formVals.objective || (consultation && consultation.objective) || '';
    const advice = formVals.advice || (consultation && consultation.advice) || '';
    const followUpDays = formVals.followUpDays || (consultation && consultation.follow_up_days) || '';

    const html = `
      <style id="page-style">
        @page { size: 212mm 284mm; margin: 57mm 14mm 46mm 14mm; }
        html, body {
          margin: 0; padding: 0; background: transparent;
          font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
          font-size: 11.5px; line-height: 1.38;
          font-variant-numeric: lining-nums tabular-nums;
          -webkit-font-smoothing: antialiased;
        }
        .sheet {
          box-sizing: border-box;
          color: #16232B;
        }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; background: transparent !important; }
          .sheet { width: 100% !important; padding: 0 !important; margin: 0 !important; box-shadow: none !important; }
          .letterhead-guide, .letterfoot-guide, .no-print { display: none !important; }
          .plain-header { display: none !important; }
          .sheet.plain-mode .plain-header { display: block !important; }
          tr { page-break-inside: avoid; }
          .sheet .block, .stamp-row { page-break-inside: avoid; }
        }
        @media screen {
          html, body { margin: 0; background: #eef1f3; }
          body { padding: 14px 0 30px; }
          .sheet {
            width: 212mm; min-height: 284mm; box-sizing: border-box;
            padding: 57mm 14mm 46mm 14mm; background: #fff;
            box-shadow: 0 4px 18px rgba(0,0,0,0.18); margin: 0 auto;
            position: relative;
          }
          .sheet.plain-mode {
            width: 210mm; min-height: 297mm;
            padding: 10mm 14mm 12mm 14mm;
          }
          .sheet.plain-mode .plain-header {
            display: block !important;
          }
          .sheet.plain-mode .letterhead-guide,
          .sheet.plain-mode .letterfoot-guide {
            display: none !important;
          }
          .letterhead-guide {
            position: absolute; top: 0; left: 0; right: 0; height: 55mm;
            border-bottom: 2px dashed #9E1B34; background: rgba(158, 27, 52, 0.04);
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            color: #9E1B34; font-size: 11px; font-weight: 700; letter-spacing: 0.8px;
            box-sizing: border-box; text-align: center; line-height: 1.4;
            pointer-events: none;
          }
          .letterhead-guide .sub { font-size: 8.5px; font-weight: normal; opacity: 0.8; }
          .letterfoot-guide {
            position: absolute; bottom: 0; left: 0; right: 0; height: 44mm;
            border-top: 2px dashed #176B7C; background: rgba(23, 107, 124, 0.04);
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            color: #176B7C; font-size: 11px; font-weight: 700; letter-spacing: 0.8px;
            box-sizing: border-box; text-align: center; line-height: 1.4;
            pointer-events: none;
          }
          .letterfoot-guide .sub { font-size: 8.5px; font-weight: normal; opacity: 0.8; }
          .no-print-bar {
            width: 212mm; margin: 0 auto 10px; display: flex; align-items: center;
            justify-content: space-between; background: #fff; padding: 10px 16px;
            border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,0.1); font-size: 12px;
            box-sizing: border-box;
          }
        }

        .plain-header .head { text-align: center; border-bottom: 2px solid #9E1B34; padding-bottom: 6px; margin-bottom: 8px; }
        .plain-header .clinic {
          font-family: Georgia, "Times New Roman", serif; font-size: 20px; font-weight: 700;
          letter-spacing: .3px; color: #9E1B34; line-height: 1.2;
        }
        .plain-header .tag {
          font-size: 9px; letter-spacing: 2.2px; text-transform: uppercase;
          color: #176B7C; margin-top: 3px; font-weight: 600;
        }
        .plain-header .addr { font-size: 10.5px; color: #5A6B74; margin-top: 4px; }
        .plain-header .doc-title {
          margin-top: 7px; font-size: 13px; font-weight: 700; letter-spacing: 3px;
          text-transform: uppercase; color: #176B7C;
        }

        /* The patient strip: label above value */
        .sheet .who {
          display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px 12px;
          padding: 5px 0 7px; border-bottom: 1.5px solid #D5DEE2;
        }
        .sheet .who > div { min-width: 0; }
        .sheet .who .k {
          font-size: 8.5px; letter-spacing: .8px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700; line-height: 1.2;
        }
        .sheet .who .v { font-size: 12px; font-weight: 600; margin-top: 1px; line-height: 1.25; }
        .sheet .who .v.lead { font-size: 14.5px; font-weight: 800; }

        .sheet .block { margin-top: 6px; }
        .sheet .block .k {
          font-size: 8.5px; letter-spacing: .8px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700;
        }
        .sheet .block p { margin: 1px 0 0; white-space: pre-wrap; font-size: 11.5px; line-height: 1.35; }
        .sheet .warn { color: #B03A2E; font-weight: 700; margin-top: 6px; font-size: 11.5px; }

        .rx-symbol {
          font-family: Georgia, "Times New Roman", serif; font-size: 22px; line-height: 1;
          margin: 7px 0 2px; color: #9E1B34; font-weight: 700;
        }
        .sheet table { width: 100%; border-collapse: collapse; margin-top: 4px; }
        .sheet table th {
          text-align: left; font-size: 8.5px; letter-spacing: .8px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700; border-bottom: 1.5px solid #16232B; padding: 3px 5px 4px;
        }
        .sheet table td { padding: 4.5px 5px; border-bottom: 1px solid #EDF1F3; vertical-align: top; font-size: 11.5px; }
        .sheet table tr:last-child td { border-bottom: 0; }
        .sheet .num { text-align: right; white-space: nowrap; }

        .rx-med { font-weight: 700; font-size: 12.5px; }
        .rx-how { margin-top: 1px; font-size: 11.5px; }
        .rx-pat {
          display: inline-block; font-weight: 800; letter-spacing: 0.5px; color: #9E1B34;
          border: 1.2px solid #9E1B34; border-radius: 3px; padding: 0 5px; margin-right: 5px;
          font-size: 10px;
        }
        .rx-sig { color: #5A6B74; font-size: 10px; margin-top: 2px; }
        .rx-key { margin-top: 4px; font-size: 8.5px; color: #8B9AA2; font-style: italic; }
        .sheet table.dx { width: 100%; border-collapse: collapse; margin-top: 2px; }
        .sheet table.dx td { border: 0; padding: 1.5px 0; vertical-align: top; }
        .dx-rank { width: 76px; font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase;
                   color: #6C7D86; font-weight: 600; padding-top: 2px !important; }
        .dx-code { width: 64px; font-weight: 700; font-variant-numeric: lining-nums tabular-nums; font-size: 11.5px; }
        .dx-term { font-weight: 600; font-size: 11.5px; }
        .rx-qty { font-weight: 700; white-space: nowrap; }

        .sheet .stamp-row {
          margin-top: 10px; display: flex; justify-content: flex-end;
        }
        .sheet .stamp { text-align: center; width: 58mm; }
        .sheet .stamp .box {
          height: 14mm; border: 1px dashed #B9C6CC; border-radius: 3px;
          display: flex; align-items: center; justify-content: center;
        }
        .sheet .stamp .cap {
          margin-top: 3px; font-size: 8.5px; color: #6C7D86;
          letter-spacing: .8px; text-transform: uppercase; font-weight: 600;
        }
        .sheet .note {
          margin-top: 8px; border-top: 1px solid #E4EAED; padding-top: 4px;
          font-size: 8.5px; color: #8B9AA2; text-align: center; line-height: 1.35;
        }
      </style>

      <script>
        function setPrintMode(mode) {
          var sheet = document.querySelector('.sheet');
          var plainStyle = document.getElementById('plain-page-style');
          if (mode === 'plain') {
            sheet.classList.add('plain-mode');
            if (!plainStyle) {
              plainStyle = document.createElement('style');
              plainStyle.id = 'plain-page-style';
              plainStyle.innerHTML = '@page { size: A4 portrait; margin: 10mm 14mm 12mm 14mm; }';
              document.head.appendChild(plainStyle);
            }
          } else {
            sheet.classList.remove('plain-mode');
            if (plainStyle) plainStyle.remove();
          }
        }
      </script>

      <div class="no-print no-print-bar">
        <div style="display:flex;align-items:center;gap:12px">
          <span style="font-weight:700;color:#16232B">Stationery:</span>
          <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
            <input type="radio" name="rx_stationery" value="letterhead" checked onchange="setPrintMode(this.value)">
            <b>Pre-printed Letterhead (A4 · 212×284mm · 55mm header / 44mm footer)</b>
          </label>
          <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
            <input type="radio" name="rx_stationery" value="plain" onchange="setPrintMode(this.value)">
            <span>Plain Paper (A4 · with header)</span>
          </label>
        </div>
        <button type="button" onclick="window.print()" style="background:#9E1B34;color:#fff;border:0;padding:6px 16px;border-radius:4px;font-weight:700;cursor:pointer;font-size:12px;white-space:nowrap;flex-shrink:0">🖨️ Print</button>
      </div>

      <div class="sheet">
        <div class="letterhead-guide">
          <span>✂ 55mm PRE-PRINTED LETTERHEAD ZONE</span>
          <span class="sub">Hospital name &amp; logo already printed on physical stationery (212mm × 284mm)</span>
        </div>

        <div class="letterfoot-guide">
          <span>✂ 44mm PRE-PRINTED FOOTER ZONE</span>
          <span class="sub">Services &amp; contact info already printed on physical stationery</span>
        </div>

        <div class="plain-header" style="display:none">
          ${UI.sheetHead('Prescription')}
        </div>

        <div class="who">
          <div style="grid-column:span 2">
            <div class="k">Patient</div>
            <div class="v lead">${UI.esc(visit.patient_name)}</div>
          </div>
          <div>
            <div class="k">Age / Sex</div>
            <div class="v">${UI.esc(visit.age_years ? `${visit.age_years} yrs` : '—')} · ${UI.esc(UI.titleise(visit.gender || '—'))}</div>
          </div>
          <div>
            <div class="k">UHID</div>
            <div class="v">${UI.esc(visit.uhid || '—')}</div>
          </div>
          <div>
            <div class="k">Visit</div>
            <div class="v">${UI.esc(visit.visit_no || '—')}</div>
          </div>
          <div>
            <div class="k">Date</div>
            <div class="v">${UI.esc(UI.date(visit.arrived_at || new Date()))}</div>
          </div>
          <div>
            <div class="k">Doctor</div>
            <div class="v">${UI.esc(visit.doctor_name || 'Consulting doctor')}</div>
          </div>
          ${visit.vitals && visit.vitals.length ? (() => {
            const vt = visit.vitals[0];
            return `
              <div><div class="k">BP</div><div class="v">${vt.bp_systolic && vt.bp_diastolic ? `${vt.bp_systolic}/${vt.bp_diastolic} mmHg` : '—'}</div></div>
              <div><div class="k">Pulse / SpO₂</div><div class="v">${vt.pulse ? `${vt.pulse} bpm` : '—'}${vt.spo2 ? ` · ${vt.spo2}%` : ''}</div></div>
              <div><div class="k">Weight</div><div class="v">${vt.weight_kg ? `${vt.weight_kg} kg` : '—'}</div></div>
              <div><div class="k">Height / BMI</div><div class="v">${vt.height_cm ? `${vt.height_cm} cm` : '—'}${vt.bmi ? ` · ${vt.bmi}` : ''}</div></div>
            `;
          })() : ''}
        </div>

        ${visit.allergies ? `<div class="warn" style="margin-top:8px"><b>Allergies:</b> ${UI.esc(visit.allergies)}</div>` : ''}
        ${complaints ? `<div class="block"><div class="k">Complaints</div><p style="margin:2px 0">${UI.esc(complaints)}</p></div>` : ''}
        ${findings ? `<div class="block"><div class="k">On Examination</div><p style="margin:2px 0">${UI.esc(findings)}</p></div>` : ''}

        ${diagnoses && diagnoses.length ? `
          <div class="block">
            <div class="k">Diagnosis</div>
            <table class="dx">
              <tbody>
                ${diagnoses.map((d) => `<tr>
                  <td class="dx-rank">${UI.esc(UI.titleise(d.kind || 'Primary'))}</td>
                  <td class="dx-code">${UI.esc(d.icdCode || '—')}</td>
                  <td class="dx-term">${UI.esc(d.title)}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>` : ''}

        <div class="rx-symbol">℞</div>
        <table>
          <thead>
            <tr>
              <th style="width:24px">#</th>
              <th>Medicine &amp; Instructions</th>
              <th style="width:135px">Dosage</th>
              <th class="num" style="width:85px">Duration</th>
              <th class="num" style="width:95px">Total</th>
            </tr>
          </thead>
          <tbody>
            ${prescriptions.map((it, i) => {
              const line = {
                doseMorning: it.doseMorning ?? it.dose_morning,
                doseAfternoon: it.doseAfternoon ?? it.dose_afternoon,
                doseNight: it.doseNight ?? it.dose_night,
                unit: it.unit || it.doseUnit || it.dose_unit || 'tablet',
                foodRelation: it.foodRelation || it.food_relation,
                frequency: it.frequency,
              };
              const pat = it.pattern || rxPattern(line);
              const dir = it.plainDirection || rxPlainDirection(line);
              const days = it.durationDays || it.duration_days;
              const totalUnit = rxUnitLabel(it.quantity, line.unit);
              return `
                <tr>
                  <td style="color:#8B9AA2;padding-top:8px">${i + 1}.</td>
                  <td>
                    <div class="rx-med">${UI.esc(it.drugName || it.drug_name)}</div>
                    <div class="rx-how">${UI.esc(dir)}</div>
                    <div class="rx-sig">${[
                      it.route && it.route !== 'oral' ? UI.esc(it.route.toUpperCase()) : '',
                      it.instructions ? UI.esc(it.instructions) : '',
                    ].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td>
                    <span class="rx-pat">${UI.esc(pat)}</span>
                    <span style="font-size:11px;color:#64748b;display:block;margin-top:2px">${UI.esc(rxUnitLabel(2, line.unit))}</span>
                  </td>
                  <td class="num" style="padding-top:8px">${days ? `${UI.esc(days)} days` : '—'}</td>
                  <td class="num rx-qty" style="padding-top:8px">${it.quantity ? `<b>${UI.esc(it.quantity)}</b> <span style="font-size:11px;color:#64748b">${UI.esc(totalUnit)}</span>` : '—'}</td>
                </tr>`;
            }).join('')}
          </tbody>
        </table>
        <div class="rx-key">1 - 0 - 1 means morning – noon – night.</div>

        ${advice ? `<div class="block"><div class="k">Advice</div><p style="margin:2px 0">${UI.esc(advice)}</p></div>` : ''}
        ${followUpDays ? `<div class="block"><div class="k">Review In</div><p style="margin:2px 0;font-weight:600">${UI.esc(followUpDays)} days</p></div>` : ''}

        <div class="stamp-row">
          <div class="stamp">
            <div class="box"></div>
            <div class="cap">${UI.esc(visit.doctor_name || 'Doctor')}'s stamp &amp; signature</div>
          </div>
        </div>

        <div class="note">
          Not valid for medico-legal purposes. Take the medicines only as directed above and complete the full course.
        </div>
      </div>`;
    UI.printSheet(html, 'Prescription ' + visit.visit_no, null, { watermark: false, width: 900, height: 1150 });
  }
})();
