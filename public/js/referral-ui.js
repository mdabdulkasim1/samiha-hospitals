/* Shared external-referral widget & A5 referral slip printer for Consultation and Prescription. */
(function () {
  'use strict';

  const MODALITIES = ['MRI', 'CT Scan', 'USG', 'X-Ray', 'Endoscopy', 'Outside Lab', 'Specialist', 'Other'];
  let _facilitiesCache = null;

  async function loadFacilities(force = false) {
    if (_facilitiesCache && !force) return _facilitiesCache;
    try {
      _facilitiesCache = await API.get('/api/prescriptions/referrals/facilities');
    } catch {
      _facilitiesCache = [];
    }
    return _facilitiesCache;
  }

  function clearFacilitiesCache() {
    _facilitiesCache = null;
  }

  function fromRows(rows) {
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      modality: r.modality || 'MRI',
      testName: r.testName || r.test_name || '',
      facilityName: r.facilityName || r.facility_name || '',
      priority: String(r.priority || 'routine').toLowerCase() === 'urgent' ? 'urgent' : 'routine',
      clinicalNotes: r.clinicalNotes || r.clinical_notes || '',
      facilityContact: r.facilityContact || r.facility_contact || '',
      referredOn: r.referredOn || r.referred_on || new Date().toISOString().slice(0, 10),
    })).filter((r) => r.testName || r.facilityName);
  }

  function mount(host, initialRows = [], { onChange, onPrint } = {}) {
    const items = fromRows(initialRows);
    const dlId = `ref-fac-dl-${Math.random().toString(36).slice(2, 8)}`;

    host.innerHTML = `
      <div class="grid c3" style="gap:10px">
        <label class="field">
          <span>Type / Modality</span>
          <select id="ref-mod">
            ${MODALITIES.map((m) => `<option value="${UI.esc(m)}">${UI.esc(m)}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>Test / Scan / Procedure Name <span class="req">*</span></span>
          <input type="text" id="ref-test" placeholder="e.g. MRI Brain Plain, HRCT Chest">
        </label>
        <label class="field">
          <span>Clinic / Lab / Scan Centre Name <span class="req">*</span></span>
          <input type="text" id="ref-fac" list="${dlId}" placeholder="e.g. Kauvery Scans, SRL Diagnostics">
          <datalist id="${dlId}"></datalist>
        </label>
      </div>
      <div class="grid c3" style="gap:10px">
        <label class="field">
          <span>Priority</span>
          <select id="ref-prio">
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
        <label class="field">
          <span>Clinical Indication / Prep Note</span>
          <input type="text" id="ref-note" placeholder="e.g. Rule out disc prolapse · With contrast · Fasting 6h">
        </label>
        <label class="field">
          <span>Centre / Doctor Contact</span>
          <input type="text" id="ref-contact" placeholder="Phone or specialist name (optional)">
        </label>
      </div>
      <div class="btn-row mb" style="align-items:center">
        <button type="button" class="btn sm teal" id="ref-add">+ Add referral</button>
        <button type="button" class="btn ghost sm" id="ref-print" disabled>Print referral slip</button>
      </div>
      <div id="ref-list"></div>`;

    const modEl = host.querySelector('#ref-mod');
    const testEl = host.querySelector('#ref-test');
    const facEl = host.querySelector('#ref-fac');
    const prioEl = host.querySelector('#ref-prio');
    const noteEl = host.querySelector('#ref-note');
    const contactEl = host.querySelector('#ref-contact');
    const listHost = host.querySelector('#ref-list');
    const printBtn = host.querySelector('#ref-print');
    const dlEl = host.querySelector(`#${dlId}`);

    let facRows = [];
    loadFacilities().then((rows) => {
      facRows = rows || [];
      dlEl.innerHTML = facRows.map((f) => `<option value="${UI.esc(f.facility_name)}">`).join('');
    });

    facEl.addEventListener('change', () => {
      const hit = facRows.find((f) => f.facility_name.toLowerCase() === facEl.value.trim().toLowerCase());
      if (hit && hit.facility_contact && !contactEl.value.trim()) {
        contactEl.value = hit.facility_contact;
      }
    });

    const readDraft = () => ({
      modality: modEl.value || 'MRI',
      testName: testEl.value.trim(),
      facilityName: facEl.value.trim(),
      priority: prioEl.value === 'urgent' ? 'urgent' : 'routine',
      clinicalNotes: noteEl.value.trim(),
      facilityContact: contactEl.value.trim(),
      referredOn: new Date().toISOString().slice(0, 10),
    });

    const hasDraftText = () => Boolean(testEl.value.trim() || facEl.value.trim());

    const syncPrintBtn = () => {
      const draft = readDraft();
      const ready = items.length > 0 || Boolean(draft.testName && draft.facilityName);
      printBtn.disabled = !ready;
      if (typeof onChange === 'function') onChange(items, ready);
    };

    const drawList = () => {
      if (!items.length) {
        listHost.innerHTML = '<div class="muted small">No external referral added yet. Enter Test / Scan and Clinic / Lab above.</div>';
      } else {
        listHost.innerHTML = items.map((r, idx) => `
          <div class="row-between mb" style="padding:8px 10px;border:1px solid var(--line);border-radius:var(--radius-s);background:var(--bg);gap:10px">
            <div style="min-width:0">
              <div>
                ${UI.badge(r.modality, 'teal')}
                ${r.priority === 'urgent' ? UI.badge('Urgent', 'danger') : ''}
                <b>${UI.esc(r.testName)}</b>
                <span class="muted">→</span>
                <b>${UI.esc(r.facilityName)}</b>
                ${r.facilityContact ? `<span class="muted small">(${UI.esc(r.facilityContact)})</span>` : ''}
              </div>
              ${r.clinicalNotes ? `<div class="muted small" style="margin-top:2px">Note: ${UI.esc(r.clinicalNotes)}</div>` : ''}
            </div>
            <button type="button" class="btn ghost sm" data-ref-rm="${idx}" title="Remove referral">×</button>
          </div>`).join('');
      }
      syncPrintBtn();
      if (typeof onChange === 'function') onChange(items);
    };

    const commitDraft = ({ silent = false } = {}) => {
      const draft = readDraft();
      if (!draft.testName && !draft.facilityName) return true;
      if (!draft.testName || !draft.facilityName) {
        if (!silent) UI.err('Enter both the Test / Scan name and Clinic / Lab name.');
        return false;
      }
      items.push(draft);
      testEl.value = '';
      facEl.value = '';
      prioEl.value = 'routine';
      noteEl.value = '';
      contactEl.value = '';
      drawList();
      return true;
    };

    host.querySelector('#ref-add').addEventListener('click', () => {
      if (commitDraft()) testEl.focus();
    });

    [testEl, facEl].forEach((inp) => inp.addEventListener('input', syncPrintBtn));

    listHost.addEventListener('click', (e) => {
      const rm = e.target.closest('[data-ref-rm]');
      if (!rm) return;
      items.splice(Number(rm.dataset.refRm), 1);
      drawList();
    });

    printBtn.addEventListener('click', () => {
      if (!commitDraft()) return;
      if (typeof onPrint === 'function') onPrint([...items]);
    });

    drawList();

    return {
      getItems() {
        return [...items];
      },
      hasAny() {
        const draft = readDraft();
        return items.length > 0 || Boolean(draft.testName && draft.facilityName);
      },
      collect({ strictDraft = true } = {}) {
        const draft = readDraft();
        if (hasDraftText()) {
          if (draft.testName && draft.facilityName) {
            commitDraft({ silent: true });
          } else if (strictDraft) {
            UI.err('Complete or clear the partial referral entry (both Test Name and Clinic / Lab Name are required).');
            return null;
          }
        }
        return [...items];
      },
      setItems(nextRows) {
        items.length = 0;
        items.push(...fromRows(nextRows));
        drawList();
      },
    };
  }

  function renderPrintBlock(rows) {
    const refs = fromRows(rows);
    if (!refs.length) return '';
    return `
      <div class="block" style="margin-top:9px;padding-top:6px;border-top:1px dashed #CBD5E1">
        <div class="k">External Referrals / Investigations</div>
        <table>
          <thead>
            <tr>
              <th style="width:62px">Type</th>
              <th>Test / Scan</th>
              <th>Clinic / Lab Centre</th>
              <th style="width:52px">Priority</th>
            </tr>
          </thead>
          <tbody>
            ${refs.map((r) => `
              <tr>
                <td><b>${UI.esc(r.modality)}</b></td>
                <td>
                  <div><b>${UI.esc(r.testName)}</b></div>
                  ${r.clinicalNotes ? `<div style="font-size:8.5px;color:#5A6B74">${UI.esc(r.clinicalNotes)}</div>` : ''}
                </td>
                <td>
                  <div>${UI.esc(r.facilityName)}</div>
                  ${r.facilityContact ? `<div style="font-size:8.5px;color:#5A6B74">${UI.esc(r.facilityContact)}</div>` : ''}
                </td>
                <td>${r.priority === 'urgent' ? '<b style="color:#9E1B34">URGENT</b>' : 'Routine'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function printReferralSlip({ patient = {}, doctorName = '', doctorCode = '', vitals = null, diagnoses = [],
    referrals = [], chiefComplaint = '', date = new Date(), docNo = '', signatureImage = '', windowRef = null } = {}) {
    const refs = fromRows(referrals);
    if (!refs.length) {
      UI.err('Add at least one external referral before printing.');
      return;
    }
    const win = windowRef || UI.openPrintWindow({ width: 620, height: 900 });
    if (!win) return;

    const patientName = `${patient.first_name || ''} ${patient.last_name || ''}`.trim()
      || patient.patient_name || 'Patient';
    const age = patient.age_years ? `${patient.age_years} yrs` : '—';
    const vt = vitals || {};

    const html = `
      <style id="page-style">
        @page { size: A5 portrait; margin: 34mm 8mm 8mm 8mm; }
        html, body {
          margin: 0; padding: 0; background: transparent;
          font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
          font-size: 10px; line-height: 1.4; color: #16232B;
        }
        @media print {
          html, body { margin: 0 !important; padding: 0 !important; background: transparent !important; }
          .sheet { width: 100% !important; padding: 0 !important; margin: 0 !important; box-shadow: none !important; }
          .letterhead-guide, .no-print { display: none !important; }
          .plain-header { display: none !important; }
        }
        @media screen {
          html, body { margin: 0; background: #eef1f3; }
          body { padding: 14px 0 30px; }
          .sheet {
            width: 148mm; min-height: 210mm; box-sizing: border-box;
            padding: 34mm 8mm 8mm 8mm; background: #fff;
            box-shadow: 0 2px 14px rgba(0,0,0,0.18); margin: 0 auto; position: relative;
          }
          .sheet.plain-mode { padding: 9mm 8mm 8mm 8mm; }
          .sheet.plain-mode .plain-header { display: block !important; }
          .sheet.plain-mode .letterhead-guide { display: none !important; }
          .letterhead-guide {
            position: absolute; top: 0; left: 0; right: 0; height: 32mm;
            border-bottom: 2px dashed #9E1B34; background: rgba(158, 27, 52, 0.04);
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            color: #9E1B34; font-size: 9.5px; font-weight: 700; letter-spacing: 0.8px; text-align: center;
            pointer-events: none;
          }
          .letterhead-guide .sub { font-size: 8px; font-weight: normal; opacity: 0.8; }
          .no-print-bar {
            width: 148mm; margin: 0 auto 10px; display: flex; align-items: center;
            justify-content: space-between; background: #fff; padding: 8px 14px;
            border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,0.1); font-size: 11.5px; box-sizing: border-box;
          }
        }
        .plain-header .head { text-align: center; border-bottom: 1.6px solid #9E1B34; padding-bottom: 7px; margin-bottom: 8px; }
        .plain-header .clinic { font-family: Georgia, "Times New Roman", serif; font-size: 18px; font-weight: 700; color: #9E1B34; }
        .plain-header .tag { font-size: 7.5px; letter-spacing: 2.2px; text-transform: uppercase; color: #176B7C; margin-top: 3px; font-weight: 600; }
        .plain-header .addr { font-size: 9px; color: #5A6B74; margin-top: 4px; }
        .plain-header .doc-title { margin-top: 7px; font-size: 10px; font-weight: 700; letter-spacing: 3px; text-transform: uppercase; color: #176B7C; }
        .title-strip {
          text-align: center; font-size: 11px; font-weight: 700; letter-spacing: 2px;
          text-transform: uppercase; color: #176B7C; border-bottom: 1px solid #E4EAED; padding-bottom: 5px; margin-bottom: 6px;
        }
        .who { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px 10px; padding: 4px 0 8px; border-bottom: 1px solid #E4EAED; }
        .k { font-size: 7px; letter-spacing: .8px; text-transform: uppercase; color: #8B9AA2; font-weight: 700; }
        .v { font-size: 10.5px; font-weight: 600; margin-top: 1px; }
        .v.lead { font-size: 12px; font-weight: 700; }
        .block { margin-top: 8px; }
        .warn { color: #B03A2E; font-weight: 700; margin-top: 6px; font-size: 10px; }
        table { width: 100%; border-collapse: collapse; margin-top: 6px; }
        th { text-align: left; font-size: 7.5px; letter-spacing: .7px; text-transform: uppercase; color: #8B9AA2; border-bottom: 1px solid #16232B; padding: 4px; }
        td { padding: 6px 4px; border-bottom: 1px solid #EDF1F3; vertical-align: top; font-size: 10px; }
        .stamp-row { margin-top: 18px; display: flex; justify-content: flex-end; }
        .stamp { text-align: center; width: 56mm; }
        .stamp .box { height: 18mm; border: 1px dashed #B9C6CC; border-radius: 3px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
        .stamp .box.signed { border: 0; border-bottom: 1px solid #16232B; border-radius: 0; }
        .stamp .box img { max-height: 16mm; max-width: 100%; object-fit: contain; }
        .stamp .cap { margin-top: 3px; font-size: 7.5px; color: #8B9AA2; letter-spacing: .8px; text-transform: uppercase; font-weight: 600; }
        .note { margin-top: 12px; border-top: 1px solid #E4EAED; padding-top: 5px; font-size: 8px; color: #8B9AA2; text-align: center; }
      </style>
      <script>
        function setPrintMode(mode) {
          var sheet = document.querySelector('.sheet');
          var pageStyle = document.querySelector('#page-style');
          if (mode === 'plain') {
            sheet.classList.add('plain-mode');
            pageStyle.innerHTML = pageStyle.innerHTML.replace(/margin:\\s*34mm 8mm 8mm 8mm/, 'margin: 9mm 8mm 8mm 8mm');
            var p = document.getElementById('print-plain-override');
            if (!p) { p = document.createElement('style'); p.id = 'print-plain-override'; p.innerHTML = '@media print { .plain-header { display: block !important; } }'; document.head.appendChild(p); }
          } else {
            sheet.classList.remove('plain-mode');
            pageStyle.innerHTML = pageStyle.innerHTML.replace(/margin:\\s*9mm 8mm 8mm 8mm/, 'margin: 34mm 8mm 8mm 8mm');
            var p = document.getElementById('print-plain-override');
            if (p) p.remove();
          }
        }
      </script>
      <div class="no-print no-print-bar">
        <div style="display:flex;align-items:center;gap:12px">
          <span style="font-weight:700">Stationery:</span>
          <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
            <input type="radio" name="ref_stationery" value="letterhead" checked onchange="setPrintMode(this.value)">
            <b>Pre-printed Letterhead (A5)</b>
          </label>
          <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
            <input type="radio" name="ref_stationery" value="plain" onchange="setPrintMode(this.value)">
            <span>Plain Paper</span>
          </label>
        </div>
        <button type="button" onclick="window.print()" style="background:#9E1B34;color:#fff;border:0;padding:5px 14px;border-radius:4px;font-weight:700;cursor:pointer;font-size:11px">Print</button>
      </div>
      <div class="sheet">
        <div class="letterhead-guide">
          <span>32mm PRE-PRINTED LETTERHEAD ZONE</span>
          <span class="sub">Header &amp; logo already printed on physical stationery</span>
        </div>
        <div class="plain-header" style="display:none">${UI.sheetHead('Investigation / Referral Form')}</div>
        <div class="title-strip">External Investigation &amp; Referral Form</div>
        <div class="who">
          <div style="grid-column:span 2"><div class="k">Patient</div><div class="v lead">${UI.esc(patientName)}</div></div>
          <div><div class="k">Age / Sex</div><div class="v">${UI.esc(age)} · ${UI.esc(UI.titleise(patient.gender || '—'))}</div></div>
          <div><div class="k">UHID</div><div class="v">${UI.esc(patient.uhid || '—')}</div></div>
          <div><div class="k">Date</div><div class="v">${UI.esc(UI.date(date))}</div></div>
          <div><div class="k">Mobile</div><div class="v">${UI.esc(patient.phone || '—')}</div></div>
          ${docNo ? `<div><div class="k">Ref / Visit</div><div class="v">${UI.esc(docNo)}</div></div>` : ''}
          <div><div class="k">Referred by</div><div class="v">${UI.esc(doctorCode || doctorName || 'Consulting doctor')}</div></div>
          ${vt.weight_kg ? `<div><div class="k">Weight / BP</div><div class="v">${UI.esc(vt.weight_kg)} kg${vt.bp_systolic ? ` · ${vt.bp_systolic}/${vt.bp_diastolic}` : ''}</div></div>` : ''}
        </div>
        ${patient.allergies ? `<div class="warn">Allergies: ${UI.esc(patient.allergies)}</div>` : ''}
        ${chiefComplaint ? `<div class="block"><div class="k">Clinical Summary / Complaints</div><p style="margin:2px 0">${UI.esc(chiefComplaint)}</p></div>` : ''}
        ${diagnoses && diagnoses.length ? `<div class="block"><div class="k">Provisional / Coded Diagnosis</div>
          <p style="margin:2px 0">${diagnoses.map((d) => `${d.code || d.icdCode ? `[${UI.esc(d.code || d.icdCode)}] ` : ''}${UI.esc(d.title)}`).join(' · ')}</p></div>` : ''}
        <div class="block">
          <div class="k">Kindly perform the following investigation(s) / consultation &amp; favour us with a report:</div>
          <table>
            <thead>
              <tr><th style="width:22px">#</th><th style="width:68px">Type</th><th>Test / Scan / Procedure</th><th>Clinic / Lab Centre</th><th style="width:54px">Priority</th></tr>
            </thead>
            <tbody>
              ${refs.map((r, i) => `
                <tr>
                  <td>${i + 1}.</td>
                  <td><b>${UI.esc(r.modality)}</b></td>
                  <td>
                    <b>${UI.esc(r.testName)}</b>
                    ${r.clinicalNotes ? `<div style="font-size:9px;color:#5A6B74;margin-top:2px">Indication / Prep: ${UI.esc(r.clinicalNotes)}</div>` : ''}
                  </td>
                  <td>
                    <b>${UI.esc(r.facilityName)}</b>
                    ${r.facilityContact ? `<div style="font-size:9px;color:#5A6B74;margin-top:2px">${UI.esc(r.facilityContact)}</div>` : ''}
                  </td>
                  <td>${r.priority === 'urgent' ? '<b style="color:#9E1B34">URGENT</b>' : 'Routine'}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <div class="stamp-row">
          <div class="stamp">
            <div class="box${signatureImage ? ' signed' : ''}">${signatureImage ? `<img src="${UI.esc(signatureImage)}" alt="">` : ''}</div>
            <div class="cap">${signatureImage ? "Doctor's signature" : "Doctor's stamp &amp; signature"}</div>
          </div>
        </div>
        <div class="note">Please bring this referral slip along with previous scan/test reports to the referred centre.</div>
      </div>`;
    UI.printSheet(html, `Referral ${patientName}`, win, { watermark: false });
  }

  window.ReferralUI = {
    MODALITIES,
    fromRows,
    mount,
    renderPrintBlock,
    printReferralSlip,
    clearFacilitiesCache,
  };
})();
