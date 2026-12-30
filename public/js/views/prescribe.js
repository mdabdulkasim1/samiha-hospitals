/*
 * The doctor's prescription pad.
 *
 * Medicines come from the pharmacy's own formulary, so what is written is what
 * the counter can actually hand over â€” and when the prescription belongs to a
 * visit, the lines land in the pharmacy queue without anyone re-typing them.
 *
 * The printed sheet follows the form an Indian patient expects: the polyclinic's
 * name and address at the top, the â„ž and the medicines in the middle, and a
 * blank box at the bottom for the doctor to stamp and sign by hand. No prices,
 * no pharmacy details, and nothing that identifies the doctor to the patient.
 */
(function () {
  'use strict';

  /**
   * A medicine as it should read on a prescription. The clinic's own formulary
   * names carry the strength already ("Paracetamol 500 mg"), so adding it
   * again would print "Dolo 650 650 mg".
   */
  /**
   * The BMI bands used in India, which are not the WHO ones.
   *
   * South Asians carry more visceral fat and develop diabetes and heart
   * disease at a lower BMI, so the national guidelines cut overweight at 23
   * and obesity at 25 rather than 25 and 30. Printing a WHO band would tell a
   * patient at 24 that they are in the clear when they are not.
   */
  function bmiBand(bmi) {
    const n = Number(bmi) || 0;
    if (!n) return '';
    if (n < 18.5) return 'underweight';
    if (n < 23) return 'normal';
    if (n < 25) return 'overweight';
    return 'obese';
  }

  /**
   * Aadhaar, in the 4-4-4 grouping it is always written in.
   *
   * The clinic prints it whole: patients here are asked for it at the counter,
   * by the insurer and by the scheme desk, and a number they have to read back
   * off their own prescription is no use with two thirds of it crossed out.
   * That is the clinic's call to make, so the sheet carries it in the shape it
   * appears on the card, which is how somebody checks it at a glance.
   */
  function formatAadhaar(value) {
    const raw = String(value || '').replace(/[\s-]/g, '');
    if (!/^\d{12}$/.test(raw)) return '';
    return `${raw.slice(0, 4)} ${raw.slice(4, 8)} ${raw.slice(8)}`;
  }

  function drugLabel(drug) {
    const name = String(drug.name || '').trim();
    const strength = String(drug.strength || '').trim();
    if (!strength) return name;
    const squash = (x) => x.toLowerCase().replace(/\s+/g, '');
    if (squash(name).endsWith(squash(strength))) return name;
    // Dolo 650 with "650 mg" beside it is one strength, not two: the number is
    // already in the name, so only the unit goes after it. Same rule as the
    // server's, so the picker reads like the sheet it will print.
    const m = strength.match(/^(\d+(?:\.\d+)?)\s*(\S.*)$/);
    if (m && new RegExp(`(^|[^\\d.])${m[1].replace('.', '\\.')}$`).test(name)) {
      return `${name} ${m[2]}`;
    }
    return `${name} ${strength}`;
  }

  const ROUTES = ['oral', 'topical', 'inhalation', 'eye', 'ear', 'nasal', 'iv', 'im', 'sc', 'rectal'];

  /*
   * A prescription is only as good as the patient's understanding of it, so
   * this is written the way it is read across India: a dose for the morning,
   * for midday and for the night â€” the familiar 1-0-1 â€” and whether it goes
   * before or after food. The clinical shorthand (OD, BD, TDS) follows from
   * that rather than being typed.
   */
  const SLOTS = [
    { key: 'doseMorning', label: 'Morning', hint: 'ÄÂ§Ã¥' },
    { key: 'doseAfternoon', label: 'Noon', hint: '' },
    { key: 'doseNight', label: 'Night', hint: '' },
  ];

  const FOOD = [
    { value: 'after_food', label: 'After food', plain: 'after food' },
    { value: 'before_food', label: 'Before food', plain: 'before food' },
    { value: 'with_food', label: 'With food', plain: 'with food' },
    { value: 'empty_stomach', label: 'Empty stomach', plain: 'on an empty stomach' },
    { value: 'bedtime', label: 'At bedtime', plain: 'at bedtime' },
    { value: 'anytime', label: 'Any time', plain: 'at any time' },
  ];

  /** As-needed medicines have no slots â€” they keep a plain frequency. */
  const AS_NEEDED = [
    { value: 'SOS', label: 'SOS â€” only if needed' },
    { value: 'STAT', label: 'STAT â€” one dose, at once' },
  ];

  /** What one dose is measured in, so "1" is never left to guesswork. */
  const UNIT_BY_FORM = {
    tablet: 'tablet', capsule: 'capsule', syrup: 'ml', suspension: 'ml', solution: 'ml',
    infusion: 'ml', iv_fluid: 'ml', wash: 'ml', liquid: 'ml', respule: 'ml',
    drops: 'drop', injection: 'dose', ointment: 'application', cream: 'application',
    gel: 'application', sachet: 'sachet', inhaler: 'puff', spray: 'spray',
    lotion: 'application', suppository: 'suppository',
  };
  const unitFor = (formOrDrug) => {
    if (formOrDrug && typeof formOrDrug === 'object') {
      if (formOrDrug.is_ml) return 'ml';
      return UNIT_BY_FORM[String(formOrDrug.form || '').toLowerCase()] || 'dose';
    }
    return UNIT_BY_FORM[String(formOrDrug || '').toLowerCase()] || 'dose';
  };

  /** Plural only where a patient would say it: 2 tablets, but 5 ml. */
  const unitLabel = (n, unit) =>
    (['ml', 'puff', 'spray'].includes(unit) || Number(n) === 1) ? unit : `${unit}s`;

  /** "1-0-1" â€” the pattern every patient recognises. */
  const pattern = (l) => [l.doseMorning, l.doseAfternoon, l.doseNight]
    .map((n) => (Number(n) === 0 ? '0' : String(Number(n)))).join(' - ');

  const perDayOf = (l) => Number(l.doseMorning || 0) + Number(l.doseAfternoon || 0) + Number(l.doseNight || 0);

  /**
   * The line the patient actually follows: how much, when in the day, and
   * where food comes into it.
   */
  function plainDirection(l) {
    const food = (FOOD.find((f) => f.value === l.foodRelation) || {}).plain;
    if (perDayOf(l) <= 0) {
      const when = l.frequency === 'STAT' ? 'Take one dose now' : 'Take only when needed';
      return `${when}${food && food !== 'at any time' ? ', ' + food : ''}`;
    }
    const parts = SLOTS
      .filter((sl) => Number(l[sl.key]) > 0)
      .map((sl) => `${Number(l[sl.key])} ${unitLabel(l[sl.key], l.unit)} in the ${sl.label.toLowerCase()}`);
    const joined = parts.length > 1
      ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
      : parts[0];
    return `${joined}${food ? ', ' + food : ''}`;
  }

  /**
   * Open the pad for a patient. `context` may carry a visitId (which puts the
   * medicines into the pharmacy queue) and an appointmentId.
   */
    // Keep pending context so Prescribe.open() / Prescribe.edit() navigate cleanly to the full page.
    let _pending = null;
    let _lastHash = null;

    async function open(patient, context = {}) {
      _lastHash = window.location.hash || '#/myclinic';
      _pending = { patient, context };
      const params = {};
      if (patient && patient.id) params.patientId = patient.id;
      if (context && context.visitId) params.visitId = context.visitId;
      if (context && context.sheet && context.sheet.id) params.sheetId = context.sheet.id;
      APP.navigate('prescribe', params);
    }

    async function renderPage(el, params = {}) {
      let patient = _pending && _pending.patient ? _pending.patient : null;
      let context = _pending && _pending.context ? _pending.context : {};
      const returnTo = _lastHash || (params.visitId ? '#/consult' : '#/myclinic');
      _pending = null;

      // Support direct page reload using URL query params.
      if (!context.sheet && params.sheetId) {
        const sheet = await API.get(`/api/prescriptions/${Number(params.sheetId)}`);
        if (sheet.status === 'cancelled') {
          UI.err('This prescription was cancelled.');
          window.location.hash = returnTo;
          return;
        }
        context = { ...context, sheet, visitId: sheet.visit_id };
        if (!patient) {
          patient = {
            id: sheet.patient_id,
            first_name: sheet.first_name,
            last_name: sheet.last_name,
            uhid: sheet.uhid,
            age_years: sheet.age_years,
            gender: sheet.gender,
            allergies: sheet.allergies,
          };
        }
      }
      if (!patient && params.patientId) {
        const pRow = await API.get(`/api/patients/${Number(params.patientId)}`);
        patient = pRow;
        if (!context.visitId && params.visitId) context = { ...context, visitId: Number(params.visitId) };
      }
      if (!patient) {
        el.innerHTML = UI.empty('Select a patient from My Clinic or the queue to write a prescription.', '℞');
        return;
      }

      const [drugs, tests, patientFull, labOrdersRaw] = await Promise.all([
        API.get('/api/pharmacy/drugs?limit=all'),
        API.get('/api/masters/lab-tests').catch(() => []),
        API.get(`/api/patients/${patient.id}`).catch(() => null),
        API.get('/api/lab/orders' + API.qs(context.visitId ? { visitId: context.visitId } : { patientId: patient.id })).catch(() => []),
      ]);

      const editing = context.sheet || null;
      const lockedOf = (item) => item.dispensed_qty > 0 || item.status === 'external';
      const fullName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim();
      let currentVitals = (patientFull && Array.isArray(patientFull.vitals) && patientFull.vitals.length)
        ? patientFull.vitals[0]
        : (editing && editing.vitals ? editing.vitals : null);
      let labOrders = Array.isArray(labOrdersRaw) ? labOrdersRaw : [];

      const allergyHit = (drug) => {
        const terms = (patient.allergies || '').split(/[,;]/).map((a) => a.trim().toLowerCase()).filter(Boolean);
        const hay = `${drug.name} ${drug.generic_name || ''}`.toLowerCase();
        return terms.some((t) => t.length > 2 && hay.includes(t));
      };

      const lines = editing ? (editing.items || []).map((it) => {
        const drug = drugs.find((d) => d.id === it.drug_id) || null;
        return {
          id: it.id,
          locked: lockedOf(it),
          dispensedQty: it.dispensed_qty,
          drugId: it.drug_id,
          drugName: it.drug_name,
          form: drug ? drug.form : null,
          isMl: drug ? Boolean(drug.is_ml) : (it.dose_unit === 'ml'),
          scheduleType: drug ? drug.schedule_type : null,
          allergy: drug ? allergyHit(drug) : false,
          unit: it.dose_unit || (drug ? unitFor(drug) : 'dose'),
          doseMorning: it.dose_morning || 0,
          doseAfternoon: it.dose_afternoon || 0,
          doseNight: it.dose_night || 0,
          foodRelation: it.food_relation || 'after_food',
          frequency: it.frequency || 'SOS',
          route: it.route || 'oral',
          durationDays: it.duration_days || 1,
          quantity: it.quantity || 0,
          instructions: it.instructions || '',
        };
      }) : [];

      const diagnoses = editing
        ? (editing.diagnoses || []).map((d) => ({ code: d.code, title: d.title }))
        : [];

      let saved = null;
      let needsRefresh = false;

      const goBack = () => {
        if (needsRefresh && context.onDone) context.onDone();
        if (window.history.length > 1) window.history.back();
        else window.location.hash = returnTo;
      };

      const titleEl = document.getElementById('page-title');
      if (titleEl) titleEl.textContent = editing ? `Correcting ${editing.rx_no}` : 'Prescription';
      APP.setSubtitle(`${fullName}${patient.uhid ? ` · ${patient.uhid}` : ''} · ${patient.age_years || '—'}/${(patient.gender || '').charAt(0).toUpperCase()}${context.visitId ? ' · this visit' : ''}`);
      APP.actions([
        { id: 'back', label: '← Back', onClick: goBack },
        { id: 'record', label: 'Patient record', onClick: () => APP.navigate('patients', { id: patient.id }) },
      ]);

      el.innerHTML = `
        <div class="consult-tpl-bar">
          <div id="rx-tpl-full"></div>
        </div>

        ${patient.allergies ? `<div class="alert danger mb">
          <b>Recorded allergies:</b> ${UI.esc(patient.allergies)}</div>` : ''}
        ${editing ? `<div class="alert ${lines.some((l) => l.locked) ? 'warn' : 'info'} mb">
          Correcting <b>${UI.esc(editing.rx_no)}</b>, written
          ${UI.esc(UI.dateTime(editing.created_at))}. It keeps its number.
          ${lines.some((l) => l.locked)
            ? `<b>${UI.esc(lines.filter((l) => l.locked).map((l) => l.drugName).join(', '))}</b>
               ${lines.filter((l) => l.locked).length > 1 ? 'have' : 'has'} already left the pharmacy
               and cannot be changed.`
            : 'Nothing has been dispensed yet, so every line is still yours to change.'}
          ${editing.signed_at ? ' Saving clears the signature — sign and print it again.' : ''}
        </div>` : ''}

        <div class="grid sidebar-right">
          <div>
            <div class="card">
              <div class="card-body">
                <form id="rx-head">
                  <div class="grid c2">
                    ${UI.field({ name: 'complaints', label: 'Complaints', placeholder: 'Fever 3 days, dry cough',
                      value: editing ? editing.complaints || '' : '' })}
                    ${UI.field({ name: 'findings', label: 'Examination findings',
                      placeholder: 'Throat congested, chest clear',
                      value: editing ? editing.findings || '' : '' })}
                  </div>
                </form>
              </div>
            </div>

            <div class="card"><div class="card-head">
              <div><h3>Diagnosis</h3>
                <span class="muted small">Coded, so it can be claimed and counted later</span></div>
              <div class="card-head-right"><div id="rx-tpl-dx"></div></div>
            </div>
              <div class="card-body">
                <div class="search-row">
                  <input type="search" id="dx-q" placeholder="Search a diagnosis or an ICD-10 code…"
                    autocomplete="off">
                </div>
                <div id="dx-results"></div>
                <div id="dx-list" class="mt"></div>
                ${UI.field({ name: 'diagnosis', label: 'Anything the codes do not cover',
                  placeholder: 'In your own words — printed under the coded list' })}
              </div>
            </div>

            <div class="card"><div class="card-head">
              <div><h3>℞ Medicines</h3>
                <span class="muted small">From the clinic formulary — stock shown as you type</span></div>
              <div class="card-head-right"><div id="rx-tpl-rx"></div></div>
            </div>
              <div class="card-body">
                <div class="search-row">
                  <input type="search" id="rx-q" placeholder="Search a medicine to add…" autocomplete="off" autofocus>
                </div>
                <div id="rx-results"></div>
                <div id="rx-lines" class="mt"></div>
              </div>
            </div>

            <div class="card"><div class="card-head"><h3>External Referrals</h3>
              <span class="muted small">MRI, CT, scan centres, outside labs &amp; specialists</span></div>
              <div class="card-body" id="rx-referrals"></div>
            </div>

            <div class="card">
              <div class="card-body">
                <form id="rx-foot">
                  <div class="grid c2">
                    ${UI.field({ name: 'advice', label: 'Advice', rows: 2,
                      placeholder: 'Plenty of fluids, steam inhalation, rest',
                      value: editing ? editing.advice || '' : '' })}
                    ${UI.field({ name: 'followUpDate', label: 'Review on', type: 'date',
                      value: editing ? editing.follow_up_date || '' : '' })}
                  </div>
                </form>
              </div>
            </div>
          </div>

          <div>
            <div class="card">
              <div class="card-head"><h3>Vitals today</h3>
                <button type="button" class="btn ghost sm" id="rx-edit-vitals">${currentVitals ? 'Update' : '+ Add vitals'}</button></div>
              <div class="card-body" id="rx-vitals-body"></div>
            </div>

            <div class="card">
              <div class="card-head"><h3>Diagnostic orders</h3>
                <button type="button" class="btn ghost sm" id="rx-order-labs">+ Order tests</button></div>
              <div class="card-body" id="rx-lab-list"></div>
            </div>

            <div class="card">
              <div class="card-head"><h3>Actions</h3></div>
              <div class="card-body">
                <button type="button" class="btn ghost block mb" data-act="save">Save</button>
                <button type="button" class="btn teal block mb" data-act="sign">Sign</button>
                <button type="button" class="btn block mb" data-act="print">Print</button>
                <button type="button" class="btn ghost block" data-act="__close">Back</button>
              </div>
            </div>
          </div>
        </div>`;

      const modal = el;
      const saveBtn = el.querySelector('[data-act=save]');
      const signBtn = el.querySelector('[data-act=sign]');
      const printBtn = el.querySelector('[data-act=print]');
      const backBtn = el.querySelector('[data-act=__close]');
      const linesHost = el.querySelector('#rx-lines');
      const resultsHost = el.querySelector('#rx-results');
      const search = el.querySelector('#rx-q');
      const refHost = el.querySelector('#rx-referrals');
      let refWidget = null;
      const syncActionButtons = () => {
        [saveBtn, signBtn, printBtn].forEach((b) => {
          if (!b) return;
          b.disabled = false;
          b.removeAttribute('disabled');
        });
      };

      // ---- vitals today (add or update in place without losing unsaved Rx)
      const drawRxVitals = () => {
        const btn = el.querySelector('#rx-edit-vitals');
        const host = el.querySelector('#rx-vitals-body');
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
      drawRxVitals();

      const editVitalsBtn = el.querySelector('#rx-edit-vitals');
      if (editVitalsBtn && window.ClinicalHelpers) {
        editVitalsBtn.addEventListener('click', () => {
          const existing = currentVitals;
          UI.modal({
            title: `${existing ? 'Update vitals' : 'Add vitals'} — ${fullName}`,
            size: 'wide',
            body: `
              <form id="rx-cv-form">
                ${ClinicalHelpers.vitalsFields(existing, existing)}
                <div id="rx-cv-bmi" class="mb"></div>
                ${UI.field({ name: 'notes', label: 'Clinical notes', value: existing ? existing.notes || '' : '', placeholder: 'Observations…' })}
              </form>`,
            footer: `<button type="button" class="btn ghost" data-act="__close">Cancel</button>
                     <button type="button" class="btn teal" data-act="save">${existing ? 'Update vitals' : 'Save vitals'}</button>`,
            onMount(m) {
              ClinicalHelpers.wireBmi(m.querySelector('#rx-cv-form'), m.querySelector('#rx-cv-bmi'));
            },
            async onAction(act, m) {
              if (act !== 'save') return;
              const form = m.querySelector('#rx-cv-form');
              if (!form.reportValidity()) return 'keep';
              const values = UI.formValues(form);
              let res;
              if (existing) {
                res = await API.patch(`/api/patients/${patient.id}/vitals/${existing.id}`, values);
                UI.ok('Vitals updated.');
              } else {
                res = await API.post(`/api/patients/${patient.id}/vitals`, { ...values, visitId: context.visitId || undefined });
                UI.ok('Vitals saved.');
              }
              currentVitals = res;
              drawRxVitals();
              if ((res.alerts || []).some((a) => a.level === 'critical')) {
                UI.err('Critical reading flagged in vitals.');
              }
            },
          });
        });
      }

      // ---- diagnostic orders -----------------------------------------------
      const drawRxLabs = () => {
        const host = el.querySelector('#rx-lab-list');
        if (!host) return;
        const active = (labOrders || []).filter((o) => o.status !== 'cancelled');
        if (!active.length) {
          host.innerHTML = '<div class="muted small">None ordered.</div>';
          return;
        }
        const isSigned = !!(editing && editing.signed_at);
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
            const order = (labOrders || []).find((x) => x.id === orderId);
            if (!(await UI.confirm(`Remove diagnostic order ${order ? order.order_no : ''}?`))) return;
            try {
              try {
                await API.delete(`/api/lab/orders/${orderId}`);
              } catch {
                await API.post(`/api/lab/orders/${orderId}/cancel`, { reason: 'Removed by prescribing doctor' });
              }
              labOrders = (labOrders || []).filter((x) => x.id !== orderId);
              drawRxLabs();
              UI.ok('Diagnostic order removed.');
            } catch (err) {
              UI.err(err.message);
            }
          });
        });

        host.querySelectorAll('[data-change-order]').forEach((btn) => {
          btn.addEventListener('click', () => {
            if (!window.ClinicalHelpers) return;
            const orderId = Number(btn.dataset.changeOrder);
            const order = (labOrders || []).find((x) => x.id === orderId);
            ClinicalHelpers.openLabOrder({
              patientId: patient.id, visitId: context.visitId || null, patientName: fullName, tests,
              existingOrder: order,
              onPlaced: (updated) => {
                if (updated) {
                  const idx = (labOrders || []).findIndex((x) => x.id === orderId);
                  if (idx !== -1) labOrders[idx] = { ...labOrders[idx], ...updated };
                }
                drawRxLabs();
              },
            });
          });
        });
      };
      drawRxLabs();

      const orderLabsBtn = el.querySelector('#rx-order-labs');
      if (orderLabsBtn && window.ClinicalHelpers) {
        orderLabsBtn.addEventListener('click', () => ClinicalHelpers.openLabOrder({
          patientId: patient.id, visitId: context.visitId || null, patientName: fullName, tests,
          onPlaced: (newOrder) => {
            if (newOrder) {
              labOrders = labOrders || [];
              labOrders.push(newOrder);
            }
            drawRxLabs();
          },
        }));
      }

      if (backBtn) backBtn.addEventListener('click', goBack);

      refWidget = window.ReferralUI ? ReferralUI.mount(refHost, editing ? editing.referrals : [], {
        onChange: syncActionButtons,
        onPrint: (refs) => {
          const headVals = UI.formValues(modal.querySelector('#rx-head'));
          ReferralUI.printReferralSlip({
            patient,
            doctorName: APP.user.name,
            doctorCode: (editing && editing.doctor_code) || (saved && saved.doctor_code) || '',
            vitals: currentVitals,
            diagnoses,
            referrals: refs,
            chiefComplaint: headVals.complaints || '',
            date: editing ? editing.created_at : new Date(),
            docNo: (saved && saved.rx_no) || (editing && editing.rx_no) || '',
            signatureImage: (saved && saved.signature_image) || (editing && editing.signature_image) || '',
          });
        },
      }) : null;
      modal.__refWidget = refWidget;

        /* ---------------------------------------------------------- diagnosis
         * Coded, because a diagnosis written out in a doctor's own words
         * cannot be claimed against, counted, or looked up a year later. The
         * first one added is the primary â€” the complaint the visit was for â€”
         * and the doctor can move another into that place.
         */
        const dxSearch = modal.querySelector('#dx-q');
        const dxResults = modal.querySelector('#dx-results');
        const dxHost = modal.querySelector('#dx-list');

        const drawDx = () => {
          dxHost.innerHTML = diagnoses.length ? `
            <table class="dx-table"><tbody>${diagnoses.map((d, i) => `<tr>
              <td>${i === 0
                ? UI.badge('Primary', 'crimson')
                : `<button type="button" class="btn ghost sm" data-dx-primary="${i}"
                     title="Make this the primary diagnosis">Secondary</button>`}</td>
              <td><code>${UI.esc(d.code || 'â€”')}</code></td>
              <td><b>${UI.esc(d.title)}</b></td>
              <td class="num"><button type="button" class="btn ghost sm" data-dx-rm="${i}">Ã—</button></td>
            </tr>`).join('')}</tbody></table>`
            : '<div class="muted small">No diagnosis coded yet â€” search above.</div>';

          dxHost.querySelectorAll('[data-dx-rm]').forEach((b) => b.addEventListener('click', () => {
            diagnoses.splice(Number(b.dataset.dxRm), 1); drawDx();
          }));
          dxHost.querySelectorAll('[data-dx-primary]').forEach((b) => b.addEventListener('click', () => {
            const i = Number(b.dataset.dxPrimary);
            diagnoses.unshift(diagnoses.splice(i, 1)[0]);
            drawDx();
          }));
        };

        let dxTimer;
        dxSearch.addEventListener('input', () => {
          clearTimeout(dxTimer);
          dxTimer = setTimeout(async () => {
            const q = dxSearch.value.trim();
            if (q.length < 2) return void (dxResults.innerHTML = '');
            let hits = [];
            try { hits = await API.get('/api/masters/icd' + API.qs({ q })); }
            catch { hits = []; }
            const already = new Set(diagnoses.map((d) => d.code));
            dxResults.innerHTML = hits.length ? hits.slice(0, 8).map((h) => `
              <button type="button" class="btn ghost sm block mb" data-dx-add="${UI.esc(h.code)}"
                style="justify-content:space-between"${already.has(h.code) ? ' disabled' : ''}>
                <span><code>${UI.esc(h.code)}</code> ${UI.esc(h.title)}</span>
                <span class="muted small">${UI.esc(h.chapter || '')}</span>
              </button>`).join('')
              : `<div class="muted small">Nothing matched. Type it into
                 â€œanything the codes do not coverâ€ below instead.</div>`;

            dxResults.querySelectorAll('[data-dx-add]').forEach((b) => b.addEventListener('click', () => {
              const hit = hits.find((h) => h.code === b.dataset.dxAdd);
              if (hit) diagnoses.push({ code: hit.code, title: hit.title });
              dxSearch.value = '';
              dxResults.innerHTML = '';
              drawDx();
            }));
          }, 220);
        });
        drawDx();

        const draw = () => {
          if (!lines.length) {
            linesHost.innerHTML = UI.empty('Search above and add the medicines you are prescribing.', 'â„ž');
            syncActionButtons();
            return;
          }

          // A card per medicine rather than a row: there is too much that
          // matters here to squeeze into a table, and this is the part the
          // patient has to be able to follow.
          linesHost.innerHTML = lines.map((l, i) => `
            <div class="rx-line">
              <div class="rx-line-head">
                <span class="rx-n">${i + 1}</span>
                <span class="rx-med">
                  <b>${UI.esc(l.drugName)}</b>
                  <span class="muted small">${UI.esc(l.form || '')}
                    ${l.scheduleType && ['H', 'H1', 'X'].includes(String(l.scheduleType).toUpperCase())
                      ? UI.badge('Schedule ' + l.scheduleType, 'warn') : ''}
                    ${l.allergy ? UI.badge('âš  allergy', 'danger') : ''}</span>
                </span>
                ${l.locked
                  ? `<span class="badge ok" title="Already handed over â€” the record has to say what the patient was given">dispensed</span>`
                  : `<button type="button" class="btn ghost sm" data-rm="${i}" title="Remove">Ã—</button>`}
              </div>

              <div class="rx-line-grid">
                <div class="rx-slots">
                  <label class="field"><span>How much, and when</span></label>
                  <div class="rx-slot-row">
                    ${SLOTS.map((sl) => `
                      <label class="rx-slot">
                        <span>${sl.label}</span>
                        <input type="number" min="0" step="0.5" data-f="${sl.key}" data-i="${i}"
                               value="${UI.esc(l[sl.key])}">
                      </label>`).join('')}
                    ${(l.form === 'injection' || l.isMl || l.unit === 'ml')
                      ? `<select data-f="unit" data-i="${i}" style="padding:4px 6px;font-size:12px;border-radius:4px">
                          ${['ml', 'dose', 'vial', 'ampoule'].map((u) => `<option value="${u}"${l.unit === u ? ' selected' : ''}>${UI.esc(u)}</option>`).join('')}
                        </select>`
                      : `<span class="rx-unit">${UI.esc(unitLabel(2, l.unit))}</span>`}
                  </div>
                </div>

                <label class="field"><span>Food</span>
                  <select data-f="foodRelation" data-i="${i}">
                    ${FOOD.map((f) => `<option value="${f.value}"${
                      f.value === l.foodRelation ? ' selected' : ''}>${f.label}</option>`).join('')}
                  </select>
                </label>

                <label class="field"><span>For how many days</span>
                  <input type="number" min="1" data-f="durationDays" data-i="${i}" value="${UI.esc(l.durationDays)}">
                </label>

                <label class="field"><span>Total to dispense</span>
                  <input type="number" min="0" step="0.5" data-f="quantity" data-i="${i}" value="${UI.esc(l.quantity)}">
                </label>
              </div>

              <div class="rx-line-grid">
                <label class="field" style="grid-column:span 2"><span>Note for the patient</span>
                  <input type="text" data-f="instructions" data-i="${i}" value="${UI.esc(l.instructions)}"
                         placeholder="Finish the full course Â· plenty of water Â· do not chew">
                </label>
                <label class="field"><span>Only when needed?</span>
                  <select data-f="frequency" data-i="${i}"${perDayOf(l) > 0 ? ' disabled' : ''}>
                    ${AS_NEEDED.map((f) => `<option value="${f.value}"${
                      f.value === l.frequency ? ' selected' : ''}>${f.label}</option>`).join('')}
                  </select>
                </label>
                <label class="field"><span>Route</span>
                  <select data-f="route" data-i="${i}">
                    ${ROUTES.map((r) => `<option value="${r}"${r === l.route ? ' selected' : ''}>${
                      r.toUpperCase()}</option>`).join('')}
                  </select>
                </label>
              </div>

              <div class="rx-preview">
                <b>${UI.esc(pattern(l))}</b>
                <span>${UI.esc(plainDirection(l))}</span>
                <span class="muted">${l.durationDays ? `for ${UI.esc(l.durationDays)} day(s)` : ''}
                  ${l.quantity ? `Â· ${UI.esc(l.quantity)} ${UI.esc(unitLabel(l.quantity, l.unit))} in all` : ''}</span>
              </div>
            </div>`).join('');

          linesHost.querySelectorAll('[data-f]').forEach((input) => {
            if (lines[Number(input.dataset.i)].locked) input.disabled = true;
            input.addEventListener('change', () => {
              const line = lines[Number(input.dataset.i)];
              line[input.dataset.f] = input.value;
              if (input.dataset.f === 'quantity') line.qtyTouched = true;
              // Change how much or how long, and the total to dispense follows â€”
              // unless the doctor has set one of their own.
              if (!line.qtyTouched && input.dataset.f !== 'quantity') {
                line.quantity = Math.ceil(Math.max(perDayOf(line), 1) * (Number(line.durationDays) || 1));
              }
              setTimeout(draw, 0);
            });
          });
          linesHost.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
            lines.splice(Number(b.dataset.rm), 1);
            draw();

          }));
          syncActionButtons();
        };

        const add = (drug) => {
          if (lines.some((l) => l.drugId === drug.id)) return UI.warn(`${drug.name} is already on this prescription.`);
          // Twice a day after food for five days is the commonest thing an OPD
          // writes, so the line starts there and is changed from there.
          const isMl = Boolean(drug.is_ml);
          lines.push({
            drugId: drug.id,
            drugName: drugLabel(drug),
            form: drug.form, isMl, scheduleType: drug.schedule_type,
            allergy: allergyHit(drug),
            unit: unitFor(drug),
            doseMorning: isMl && String(drug.form || '').toLowerCase() === 'injection' ? 0 : 1,
            doseAfternoon: 0,
            doseNight: isMl && String(drug.form || '').toLowerCase() === 'injection' ? 0 : 1,
            foodRelation: 'after_food',
            frequency: isMl && String(drug.form || '').toLowerCase() === 'injection' ? 'STAT' : 'SOS',
            route: String(drug.form || '').toLowerCase() === 'injection' ? 'iv' : 'oral',
            durationDays: isMl && String(drug.form || '').toLowerCase() === 'injection' ? 1 : 5,
            quantity: isMl && String(drug.form || '').toLowerCase() === 'injection' ? 1 : 10,
            instructions: '',
          });
          if (allergyHit(drug)) UI.err(`âš  ${drug.name} may conflict with a recorded allergy.`);
          search.value = '';
          resultsHost.innerHTML = '';
          draw();

          search.focus();
        };

        let timer;
        search.addEventListener('input', () => {
          clearTimeout(timer);
          timer = setTimeout(() => {
            const q = search.value.trim().toLowerCase();
            if (q.length < 2) return void (resultsHost.innerHTML = '');
            const hits = drugs.filter((dg) =>
              `${dg.name} ${dg.generic_name || ''} ${dg.code}`.toLowerCase().includes(q)).slice(0, 8);
            resultsHost.innerHTML = hits.length ? hits.map((dg) => `
              <button type="button" class="btn ghost sm block mb" data-add="${dg.id}" style="justify-content:space-between">
                <span>${UI.esc(drugLabel(dg))}
                  <span class="muted">${UI.esc(dg.generic_name || '')}</span>
                  ${['H', 'H1', 'X'].includes(String(dg.schedule_type || '').toUpperCase())
                    ? `<span class="badge warn">Sch ${UI.esc(dg.schedule_type)}</span>` : ''}</span>
                <span class="muted small">${dg.on_hand > 0
                  ? (dg.is_ml && dg.units_per_pack > 1
                      ? `${UI.round2(dg.on_hand_units)} ml (${UI.round2(dg.on_hand)} ${dg.pack_label_plural || 'bottles'}) in stock`
                      : `${UI.round2(dg.on_hand)} in stock`)
                  : 'out of stock'}</span>
              </button>`).join('')
              : '<div class="muted small">Nothing in the formulary matched.</div>';
            resultsHost.querySelectorAll('[data-add]').forEach((b) =>
              b.addEventListener('click', () => add(drugs.find((dg) => dg.id === Number(b.dataset.add)))));
          }, 180);
        });
        search.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            const first = resultsHost.querySelector('[data-add]');
            if (first) first.click();
          }
        });

        draw();

        // ---- clinical templates ----------------------------------------------
        const dxFreeEl = modal.querySelector('[name=diagnosis]');
        const getDxTemplatePayload = () => ({
          diagnoses: diagnoses.map((d) => ({
            icdCode: d.code || d.icdCode || null,
            title: d.title,
            kind: d.kind || 'provisional',
          })),
          freeText: dxFreeEl ? dxFreeEl.value.trim() : '',
        });

        const appendDxFromTemplate = (payload) => {
          const p = payload || {};
          const incoming = Array.isArray(p.diagnoses) ? p.diagnoses : [];
          let added = 0;
          let skipped = 0;
          incoming.forEach((d) => {
            const title = String(d.title || '').trim();
            if (!title) return;
            const code = d.icdCode || d.code || null;
            const dup = diagnoses.some((ex) =>
              (code && ex.code && String(ex.code).toLowerCase() === String(code).toLowerCase())
              || (!code && !ex.code && String(ex.title || '').trim().toLowerCase() === title.toLowerCase())
              || (String(ex.title || '').trim().toLowerCase() === title.toLowerCase() && (!code || !ex.code)));
            if (dup) {
              skipped += 1;
              return;
            }
            diagnoses.push({ code, title });
            added += 1;
          });
          const ft = String(p.freeText || '').trim();
          if (ft && dxFreeEl) {
            const cur = dxFreeEl.value.trim();
            if (!cur) {
              dxFreeEl.value = ft;
              added += 1;
            } else if (!cur.toLowerCase().includes(ft.toLowerCase())) {
              dxFreeEl.value = `${cur}; ${ft}`;
              added += 1;
            }
          }
          if (added > 0) drawDx();
          return { added, skipped };
        };

        const getRxTemplatePayload = () => ({
          prescriptions: lines.map((l) => ({
            drugId: l.drugId || null,
            drugName: l.drugName,
            form: l.form || '',
            isMl: Boolean(l.isMl),
            scheduleType: l.scheduleType || null,
            unit: l.unit || 'tablet',
            doseUnit: l.unit || 'tablet',
            doseMorning: Number(l.doseMorning ?? 0) || 0,
            doseAfternoon: Number(l.doseAfternoon ?? 0) || 0,
            doseNight: Number(l.doseNight ?? 0) || 0,
            foodRelation: l.foodRelation || 'after_food',
            frequency: l.frequency || 'SOS',
            route: l.route || 'oral',
            durationDays: Number(l.durationDays ?? 0) || 0,
            quantity: Number(l.quantity ?? 0) || 0,
            qtyTouched: Boolean(l.qtyTouched),
            instructions: l.instructions || '',
          })),
        });

        const appendRxFromTemplate = (payload) => {
          const p = payload || {};
          const incoming = Array.isArray(p.prescriptions) ? p.prescriptions : [];
          let added = 0;
          let skipped = 0;
          const allergyWarnings = [];
          incoming.forEach((tplLine) => {
            const drug = tplLine.drugId ? drugs.find((d) => Number(d.id) === Number(tplLine.drugId)) : null;
            const drugId = drug ? drug.id : (tplLine.drugId || null);
            const drugName = drug ? drugLabel(drug) : String(tplLine.drugName || '').trim();
            if (!drugName) return;
            const dup = lines.some((ex) =>
              !ex.locked && (
                (drugId && ex.drugId && Number(ex.drugId) === Number(drugId))
                || (!drugId && !ex.drugId && String(ex.drugName || '').trim().toLowerCase() === drugName.toLowerCase())
                || (String(ex.drugName || '').trim().toLowerCase() === drugName.toLowerCase())
              ));
            if (dup) {
              skipped += 1;
              return;
            }
            const isAllergic = drug ? allergyHit(drug) : false;
            lines.push({
              drugId,
              drugName,
              form: drug ? drug.form : (tplLine.form || ''),
              isMl: drug ? Boolean(drug.is_ml) : Boolean(tplLine.isMl),
              scheduleType: drug ? drug.schedule_type : (tplLine.scheduleType || null),
              allergy: isAllergic,
              unit: tplLine.unit || tplLine.doseUnit || (drug ? unitFor(drug) : 'tablet'),
              doseMorning: Number(tplLine.doseMorning ?? 0) || 0,
              doseAfternoon: Number(tplLine.doseAfternoon ?? 0) || 0,
              doseNight: Number(tplLine.doseNight ?? 0) || 0,
              foodRelation: tplLine.foodRelation || 'after_food',
              frequency: tplLine.frequency || 'SOS',
              route: tplLine.route || 'oral',
              durationDays: Number(tplLine.durationDays ?? 0) || 5,
              quantity: Number(tplLine.quantity ?? 0) || 10,
              qtyTouched: Boolean(tplLine.qtyTouched),
              instructions: tplLine.instructions || '',
              locked: false,
            });
            if (isAllergic) allergyWarnings.push(drugName);
            added += 1;
          });
          if (added > 0) draw();
          if (allergyWarnings.length) {
            UI.err(`âš  ${allergyWarnings.join(', ')} may conflict with a recorded allergy.`);
          }
          return { added, skipped };
        };

        if (window.TemplateUI) {
          TemplateUI.mountSection(modal.querySelector('#rx-tpl-dx'), {
            scope: 'diagnosis',
            placeholder: 'e.g. Viral Fever',
            clearLabel: 'Clear all items in this section?',
            getPayload: getDxTemplatePayload,
            onApply(tpl) {
              const { added, skipped } = appendDxFromTemplate(tpl.payload);
              if (added) {
                UI.ok(`Appended ${added} diagnosis item(s) from "${tpl.name}"${skipped ? ` (${skipped} already added)` : ''}.`);
              } else {
                UI.warn(`All diagnoses from "${tpl.name}" are already added.`);
              }
            },
            onClear() {
              diagnoses.length = 0;
              if (dxFreeEl) dxFreeEl.value = '';
              drawDx();
              UI.ok('Cleared diagnoses.');
            },
          });

          TemplateUI.mountSection(modal.querySelector('#rx-tpl-rx'), {
            scope: 'medication',
            placeholder: 'e.g. Viral Fever Rx',
            clearLabel: 'Clear all items in this section?',
            getPayload: getRxTemplatePayload,
            onApply(tpl) {
              const { added, skipped } = appendRxFromTemplate(tpl.payload);
              if (added) {
                UI.ok(`Appended ${added} medicine(s) from "${tpl.name}"${skipped ? ` (${skipped} already added)` : ''}.`);
              } else {
                UI.warn(`All medicines from "${tpl.name}" are already added.`);
              }
            },
            onClear() {
              const kept = lines.filter((l) => l.locked);
              const removed = lines.length - kept.length;
              lines.length = 0;
              kept.forEach((l) => lines.push(l));
              draw();
              if (kept.length) {
                UI.warn(`Cleared ${removed} medicine(s). Dispensed items were kept.`);
              } else {
                UI.ok('Cleared medicines.');
              }
            },
          });

          TemplateUI.mountCombined(modal.querySelector('#rx-tpl-full'), {
            scope: 'full',
            placeholder: 'e.g. Dengue Fever',
            getPayload: () => ({
              ...getDxTemplatePayload(),
              ...getRxTemplatePayload(),
            }),
            onApply(tpl) {
              const dxRes = appendDxFromTemplate(tpl.payload);
              const rxRes = appendRxFromTemplate(tpl.payload);
              const totalAdded = dxRes.added + rxRes.added;
              if (totalAdded) {
                const parts = [];
                if (dxRes.added) parts.push(`${dxRes.added} diagnosis`);
                if (rxRes.added) parts.push(`${rxRes.added} medicine(s)`);
                UI.ok(`Appended ${parts.join(' and ')} from "${tpl.name}".`);
              } else {
                UI.warn(`All items from "${tpl.name}" are already added.`);
              }
            },
          });
        }
      /*
       * Three things a doctor does with a prescription, and they are not the
       * same thing:
       *   Save   — the pharmacy can see it and start dispensing
       *   Sign   — the doctor's own signature goes onto it
       *   Print  — the patient walks out with the paper
       *
       * Saving happens once; signing and printing act on what was saved, so a
       * doctor can save now, sign, and print later without a second sheet
       * being created.
       */
      const handleAction = async (act) => {
        if (!['save', 'sign', 'print'].includes(act)) return;
        const refs = modal.__refWidget ? modal.__refWidget.collect() : [];
        if (refs === null) return 'keep';
        if (!lines.length && !refs.length) { UI.err('Add at least one medicine or external referral.'); return 'keep'; }
        if (act === 'print' && !lines.length) {
          UI.err('Add at least one medicine to print a Prescription, or use "Print referral slip" in External Referrals.');
          return 'keep';
        }

        // Claimed here, while the browser is still handling the press. An
        // unsaved sheet has to be saved before it can be printed, and by the
        // time that returns the permission to open a window is gone.
        const printWindow = act === 'print' && !saved
          ? UI.openPrintWindow({ width: 900, height: 1150 }) : null;

        const save = async () => {
          if (saved && !editing) return saved;
          const payload = {
            patientId: patient.id,
            visitId: context.visitId || undefined,
            appointmentId: context.appointmentId || undefined,
            ...UI.formValues(modal.querySelector('#rx-head')),
            ...UI.formValues(modal.querySelector('#rx-foot')),
            // The free-text line sits in the diagnosis card, outside both
            // forms, so it is read on its own rather than swept up by one.
            diagnosis: (modal.querySelector('[name=diagnosis]') || {}).value || '',
            // First in the list is the primary; the rest follow it.
            diagnoses: diagnoses.map((d, i) => ({
              code: d.code, title: d.title, rank: i === 0 ? 'primary' : 'secondary',
            })),
            referrals: refs,
            items: lines.map((l) => ({
              id: l.id, drugId: l.drugId, route: l.route, durationDays: l.durationDays,
              quantity: l.quantity, instructions: l.instructions,
              doseMorning: l.doseMorning, doseAfternoon: l.doseAfternoon, doseNight: l.doseNight,
              doseUnit: l.unit, foodRelation: l.foodRelation,
              // Only meaningful when no slot is ticked.
              frequency: l.frequency,
            })),
          };
          const send = (body) => (editing
            ? API.patch(`/api/prescriptions/${editing.id}`, body)
            : API.post('/api/prescriptions', body));
          try {
            saved = await send(payload);
          } catch (err) {
            if (err.status === 409 && /Safety check/.test(err.message)) {
              if (!(await UI.confirm(err.message, { title: 'Allergy warning', danger: true }))) return null;
              saved = await send({ ...payload, acknowledgeWarnings: true });
            } else throw err;
          }
          if (editing && saved.signatureCleared) {
            UI.warn('The signature was cleared â€” sign and print it again.');
          }
          if (window.ReferralUI) ReferralUI.clearFacilitiesCache();
          // The caller usually refreshes the screen behind us, which would tear
          // this modal down mid-flow â€” so it is told once, on the way out.
          needsRefresh = true;
          return saved;
        };

        const sheet = await save();
        if (!sheet) {
          if (printWindow) printWindow.close();
          return 'keep';
        }

        if (act === 'save') {
          UI.ok(editing
            ? `Prescription ${sheet.rx_no} corrected â€” the pharmacy sees the new version.`
            : `Prescription ${sheet.rx_no} saved â€” the pharmacy can see it now.`);
          markSaved(modal, sheet, Boolean(editing));
          return 'keep';
        }

        if (act === 'sign') {
          let signed;
          try {
            signed = await API.post(`/api/prescriptions/${sheet.id}/sign`, {});
          } catch (err) {
            if (!/No signature on file/i.test(err.message)) throw err;
            // Nothing to sign with yet â€” take one now rather than sending them
            // away to a settings screen mid-consultation.
            const image = await captureSignature();
            if (!image) return 'keep';
            await API.put('/api/me/signature', { signature: image });
            signed = await API.post(`/api/prescriptions/${sheet.id}/sign`, {});
          }
          saved = signed;
          UI.ok(`Prescription ${signed.rx_no} signed.`);
          markSaved(modal, signed, Boolean(editing));
          return 'keep';
        }

        printSheet(saved, printWindow);
        markSaved(modal, saved, Boolean(editing));
      };

      [saveBtn, signBtn, printBtn].forEach((b) => {
        if (!b) return;
        b.addEventListener('click', () => handleAction(b.dataset.act).catch((err) => UI.err(err.message)));
      });
    }

  APP.register('prescribe', {
    title: 'Prescription',
    subtitle: 'Write and sign prescriptions, record vitals and order diagnostics',
    hidden: true,
    render: renderPage,
  });

  /** Once saved, the sheet has a number and a state the doctor can see. */
  function markSaved(modal, sheet, editing = false) {
    const saveBtn = modal.querySelector('[data-act=save]');
    // A new sheet is written once. A correction can be made twice â€” a doctor
    // who fixes the dose and then spots the duration should not have to close
    // the pad and open it again.
    if (saveBtn && !editing) { saveBtn.disabled = true; saveBtn.textContent = 'Saved'; }
    if (saveBtn && editing) { saveBtn.disabled = false; saveBtn.textContent = 'Save'; }
    const cancelBtn = modal.querySelector('[data-act=__close]');
    if (cancelBtn && cancelBtn.textContent === 'Cancel') cancelBtn.textContent = 'Close';
    const signBtn = modal.querySelector('[data-act=sign]');
    if (signBtn && sheet.signed_at) { signBtn.disabled = true; signBtn.textContent = 'Signed'; }

    let bar = modal.querySelector('#rx-state');
    if (!bar) {
      const head = modal.querySelector('#rx-head');
      bar = document.createElement('div');
      bar.id = 'rx-state';
      bar.className = 'alert ok mb';
      head.parentNode.insertBefore(bar, head);
    }
    bar.innerHTML = `<b>${UI.esc(sheet.rx_no)}</b> ${editing ? 'corrected' : 'saved'}
      â€” the pharmacy can see it.
      ${sheet.signed_at
        ? `Signed ${UI.esc(UI.dateTime(sheet.signed_at))}.`
        : 'Not signed yet â€” press <b>Sign</b> to add your signature, or stamp the printed sheet by hand.'}`;
  }

  /**
   * Take a signature. A doctor signs with a finger on a tablet or a mouse at a
   * desk, so the pad accepts either â€” and an uploaded scan of a signature they
   * already have, which is what most will do once.
   */
  function captureSignature() {
    return new Promise((resolve) => {
      let done = false;
      UI.modal({
        title: 'Your signature',
        size: 'narrow',
        body: `<p class="muted">Sign once and it goes onto everything you sign from now on.
          Draw it below, or upload a scan of your usual signature.</p>
          <canvas id="sig-pad" width="560" height="200" class="sig-pad"></canvas>
          <div class="btn-row mt">
            <button type="button" class="btn ghost sm" id="sig-clear">Clear</button>
            <label class="btn ghost sm" style="cursor:pointer">Upload an image
              <input type="file" id="sig-file" accept="image/png,image/jpeg" hidden>
            </label>
          </div>
          <div id="sig-out"></div>`,
        footer: `<button class="btn ghost" data-act="__close">Cancel</button>
                 <button class="btn" data-act="use">Use this signature</button>`,
        onMount(modal) {
          const canvas = modal.querySelector('#sig-pad');
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = '#16232B';

          let drawing = false;
          let drawn = false;
          const at = (e) => {
            const r = canvas.getBoundingClientRect();
            const p = e.touches ? e.touches[0] : e;
            return { x: (p.clientX - r.left) * (canvas.width / r.width),
                     y: (p.clientY - r.top) * (canvas.height / r.height) };
          };
          const start = (e) => { e.preventDefault(); drawing = true; drawn = true;
            const p = at(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
          const move = (e) => { if (!drawing) return; e.preventDefault();
            const p = at(e); ctx.lineTo(p.x, p.y); ctx.stroke(); };
          const end = () => { drawing = false; };
          canvas.addEventListener('mousedown', start);
          canvas.addEventListener('mousemove', move);
          window.addEventListener('mouseup', end);
          canvas.addEventListener('touchstart', start, { passive: false });
          canvas.addEventListener('touchmove', move, { passive: false });
          canvas.addEventListener('touchend', end);

          modal.querySelector('#sig-clear').addEventListener('click', () => {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            drawn = false;
            modal.__uploaded = null;
            modal.querySelector('#sig-out').innerHTML = '';
          });

          modal.querySelector('#sig-file').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            if (file.size > 300 * 1024) return UI.err('Keep the image under 300 KB.');
            const reader = new FileReader();
            reader.onload = () => {
              modal.__uploaded = reader.result;
              modal.querySelector('#sig-out').innerHTML =
                `<div class="alert ok mt">Using the uploaded image.
                   <img src="${reader.result}" alt="" style="max-height:60px;display:block;margin-top:6px"></div>`;
            };
            reader.readAsDataURL(file);
          });

          modal.__signature = () => modal.__uploaded || (drawn ? canvas.toDataURL('image/png') : null);
        },
        onAction(act, modal) {
          if (act !== 'use') return;
          const image = modal.__signature();
          if (!image) { UI.err('Draw or upload a signature first.'); return 'keep'; }
          done = true;
          resolve(image);
        },
        onClose() { if (!done) resolve(null); },
      });
    });
  }

  /**
   * The printed prescription.
   *
   * The page carries the polyclinic's name and address and nothing else that
   * identifies a doctor â€” no name, no qualification, no registration number and
   * no room. The doctor stamps and signs the sheet by hand after it comes off
   * the printer, which is what makes it theirs; the blank box at the bottom is
   * left for exactly that.
   *
   * A short doctor code is printed beside the prescription number so the clinic
   * can tell afterwards who wrote it. It means nothing to a patient, which is
   * the point: nobody should be able to read a doctor's details off a sheet
   * that leaves the building.
   */
  function printSheet(sheet, windowRef = null) {
    const c = APP.clinic || {};
    const age = sheet.age_years ? `${sheet.age_years} yrs` : 'â€”';
    const vt = sheet.vitals || {};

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

        .sheet .vitals-strip {
          display: flex; flex-wrap: wrap; gap: 4px 18px;
          margin-top: 2px; padding-bottom: 5px; border-bottom: 1px solid #E4EAED;
          font-size: 11px; color: #16232B;
        }
        .sheet .vitals-strip .vi { white-space: nowrap; }
        .sheet .vitals-strip .vi .vk {
          font-size: 8.5px; letter-spacing: .6px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700; margin-right: 4px;
        }
        .sheet .vitals-strip .vi .vv { font-weight: 700; }

        .sheet .block { margin-top: 6px; }
        .sheet .block .k {
          font-size: 8.5px; letter-spacing: .8px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700;
        }
        .sheet .block p { margin: 1px 0 0; white-space: pre-wrap; font-size: 11.5px; line-height: 1.35; }
        .sheet .block .strong { font-weight: 700; font-size: 12px; }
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
        .dx-note { margin-top: 3px; color: #5A6B74; font-size: 10.5px; }
        .rx-qty { font-weight: 700; white-space: nowrap; }

        .sheet .stamp-row {
          margin-top: 10px; display: flex; justify-content: flex-end; gap: 10mm;
        }
        .sheet .stamp { text-align: center; width: 58mm; }
        .sheet .stamp .box {
          height: 14mm; border: 1px dashed #B9C6CC; border-radius: 3px;
          display: flex; align-items: center; justify-content: center; overflow: hidden;
        }
        .sheet .stamp .box.signed { border: 0; border-bottom: 1px solid #16232B; border-radius: 0; }
        .sheet .stamp .box img { max-height: 13mm; max-width: 100%; object-fit: contain; }
        .sheet .stamp .cap {
          margin-top: 3px; font-size: 8.5px; color: #6C7D86;
          letter-spacing: .8px; text-transform: uppercase; font-weight: 600;
        }
        .sheet .stamp .cap b {
          display: block; font-size: 10px; color: #16232B;
          letter-spacing: 0; text-transform: none; font-weight: 700;
        }
        .sheet .bmi-band { color: #8B9AA2; font-weight: 500; font-size: 9.5px; }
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
            <b>Pre-printed Letterhead (A4 Â· 212Ã—284mm Â· 55mm header / 44mm footer)</b>
          </label>
          <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
            <input type="radio" name="rx_stationery" value="plain" onchange="setPrintMode(this.value)">
            <span>Plain Paper (A4 Â· with header)</span>
          </label>
        </div>
        <button type="button" onclick="window.print()" style="background:#9E1B34;color:#fff;border:0;padding:6px 16px;border-radius:4px;font-weight:700;cursor:pointer;font-size:12px;white-space:nowrap;flex-shrink:0">ðŸ–¨ï¸ Print</button>
      </div>

      <div class="sheet">
        <div class="letterhead-guide">
          <span>âœ‚ 55mm PRE-PRINTED LETTERHEAD ZONE</span>
          <span class="sub">Hospital name &amp; logo already printed on physical stationery (212mm Ã— 284mm)</span>
        </div>

        <div class="letterfoot-guide">
          <span>âœ‚ 44mm PRE-PRINTED FOOTER ZONE</span>
          <span class="sub">Services &amp; contact info already printed on physical stationery</span>
        </div>

        <div class="plain-header" style="display:none">
          ${UI.sheetHead('Prescription')}
        </div>

        <div class="who">
          <div style="grid-column:span 2">
            <div class="k">Patient</div>
            <div class="v lead">${UI.esc(sheet.first_name)} ${UI.esc(sheet.last_name || '')}</div>
          </div>
          <div><div class="k">Age / Sex</div>
            <div class="v">${UI.esc(age)} &middot; ${UI.esc(UI.titleise(sheet.gender || '\u2014'))}</div></div>
          <div><div class="k">Weight</div><div class="v">${vt.weight_kg
            ? `${UI.esc(UI.num(vt.weight_kg, 1))} kg` : '&mdash;'}</div></div>
          <div><div class="k">Height</div><div class="v">${vt.height_cm
            ? `${UI.esc(UI.num(vt.height_cm, 0))} cm` : '&mdash;'}</div></div>
          <div><div class="k">BMI</div><div class="v">${vt.bmi
            ? `${UI.esc(UI.num(vt.bmi, 1))}<span class="bmi-band"> ${UI.esc(bmiBand(vt.bmi))}</span>`
            : '&mdash;'}</div></div>
          <div><div class="k">UHID</div><div class="v">${UI.esc(sheet.uhid || '\u2014')}</div></div>
          <div><div class="k">Aadhaar</div><div class="v">${
            formatAadhaar(sheet.aadhaar_number) || '&mdash;'}</div></div>
          <div><div class="k">Date</div><div class="v">${UI.esc(UI.date(sheet.created_at))}</div></div>
          <div><div class="k">Prescription</div><div class="v">${UI.esc(sheet.rx_no)}</div></div>
          <div><div class="k">Doctor code</div><div class="v">${UI.esc(sheet.doctor_code || '\u2014')}</div></div>
        </div>

        ${(() => {
          const items = [
            (vt.bp_systolic || vt.bp_diastolic) ? ['BP', `${vt.bp_systolic || '?'}/${vt.bp_diastolic || '?'} mmHg`] : null,
            vt.pulse ? ['Pulse', `${vt.pulse} bpm`] : null,
            vt.temp_c ? ['Temp', `${UI.num(vt.temp_c, 1)} &deg;C`] : null,
            vt.spo2 ? ['SpO<sub>2</sub>', `${vt.spo2}%`] : null,
            vt.resp_rate ? ['RR', `${vt.resp_rate} /min`] : null,
            vt.blood_sugar ? ['Blood Sugar', `${UI.num(vt.blood_sugar, 0)} mg/dL`] : null,
            vt.pain_score != null ? ['Pain', `${vt.pain_score}/10`] : null,
          ].filter(Boolean);
          return items.length
            ? `<div class="block"><div class="k">Vitals</div>
                <div class="vitals-strip">${items.map(([k, v]) =>
                  `<span class="vi"><span class="vk">${k}</span><span class="vv">${v}</span></span>`
                ).join('')}</div></div>`
            : '';
        })()}

        ${sheet.allergies ? `<div class="warn">Allergic to: ${UI.esc(sheet.allergies)}</div>` : ''}
        ${sheet.complaints ? `<div class="block"><div class="k">Complaints</div>
          <p>${UI.esc(sheet.complaints)}</p></div>` : ''}
        ${sheet.findings ? `<div class="block"><div class="k">On examination</div>
          <p>${UI.esc(sheet.findings)}</p></div>` : ''}
        ${(sheet.diagnoses && sheet.diagnoses.length) ? `<div class="block">
          <div class="k">Diagnosis</div>
          <table class="dx"><tbody>${sheet.diagnoses.map((d) => `<tr>
            <td class="dx-rank">${d.rank === 'primary' ? 'Primary' : 'Secondary'}</td>
            <td class="dx-code">${UI.esc(d.code || '\u2014')}</td>
            <td class="dx-term">${UI.esc(d.title)}</td></tr>`).join('')}
          </tbody></table>
          ${sheet.diagnosis ? `<p class="dx-note">${UI.esc(sheet.diagnosis)}</p>` : ''}
        </div>` : (sheet.diagnosis ? `<div class="block"><div class="k">Diagnosis</div>
          <p class="strong">${UI.esc(sheet.diagnosis)}</p></div>` : '')}

        <div class="rx-symbol">&#x211E;</div>
        <table>
          <thead><tr><th style="width:24px"></th><th>Medicine and how to take it</th>
            <th class="num" style="width:110px">Total</th></tr></thead>
          <tbody>${sheet.items.map((it, i) => {
            const line = {
              doseMorning: it.dose_morning, doseAfternoon: it.dose_afternoon, doseNight: it.dose_night,
              unit: it.dose_unit || 'dose', foodRelation: it.food_relation, frequency: it.frequency,
            };
            return `<tr>
              <td style="color:#8B9AA2">${i + 1}.</td>
              <td>
                <div class="rx-med">${UI.esc(it.drug_name)}</div>
                <div class="rx-how">
                  ${perDayOf(line) > 0 ? `<span class="rx-pat">${UI.esc(pattern(line))}</span>` : ''}
                  ${UI.esc(plainDirection(line))}
                </div>
                <div class="rx-sig">${[
                  it.duration_days ? `For ${UI.esc(it.duration_days)} day(s)` : '',
                  it.route && it.route !== 'oral' ? UI.esc(it.route.toUpperCase()) : '',
                  it.instructions ? UI.esc(it.instructions) : '',
                ].filter(Boolean).join(' &middot; ')}</div>
              </td>
              <td class="num rx-qty">${it.quantity
                ? `${UI.esc(it.quantity)} ${UI.esc(unitLabel(it.quantity, line.unit))}` : ''}</td>
            </tr>`;
          }).join('')}</tbody>
        </table>
        <div class="rx-key">1 - 0 - 1 means morning &ndash; noon &ndash; night.</div>

        ${sheet.advice ? `<div class="block"><div class="k">Advice</div>
          <p>${UI.esc(sheet.advice)}</p></div>` : ''}
        ${sheet.follow_up_date ? `<div class="block"><div class="k">Review on</div>
          <p class="strong">${UI.esc(UI.date(sheet.follow_up_date))}</p></div>` : ''}

        <div class="stamp-row">
          <div class="stamp">
            <div class="box${sheet.signature_image ? ' signed' : ''}">
              ${sheet.signature_image
                ? `<img src="${UI.esc(sheet.signature_image)}" alt="">` : ''}
            </div>
            <div class="cap">${sheet.signature_image
              ? "Doctor's signature" : "Doctor's stamp &amp; signature"}</div>
          </div>
        </div>

        <div class="note">
          Not valid for medico-legal purposes. Take the medicines only as directed above
          and complete the full course.
        </div>
      </div>`;
    UI.printSheet(html, `Prescription ${sheet.rx_no}`, windowRef, { watermark: false, width: 900, height: 1150 });
  }

  /** Reprint an already-signed prescription. */
  async function reprint(sheetId) {
    printSheet(await API.get(`/api/prescriptions/${sheetId}`));
  }

  /**
   * Reopen a prescription to correct it. The patient comes off the sheet, so
   * the caller needs nothing but its id.
   */
  async function edit(sheetId, context = {}) {
    const sheet = await API.get(`/api/prescriptions/${sheetId}`);
    if (sheet.status === 'cancelled') return UI.err('This prescription was cancelled.');
    return open({
      id: sheet.patient_id,
      first_name: sheet.first_name, last_name: sheet.last_name,
      uhid: sheet.uhid, age_years: sheet.age_years, gender: sheet.gender,
      allergies: sheet.allergies,
    }, { ...context, sheet, visitId: sheet.visit_id });
  }

  window.Prescribe = { open, printSheet, reprint, edit };
})();
