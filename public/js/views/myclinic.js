/*
 * My Clinic — what a doctor opens on their phone.
 *
 * One question answered first and large: how many patients am I seeing, and
 * when. Everything else — the patient list, the days ahead, blocking a day —
 * sits under it. Built narrow-first because it is read on a mobile far more
 * often than at a desk.
 */
(function () {
  'use strict';

  APP.register('myclinic', {
    title: 'My Clinic',
    subtitle: 'Your patients, day by day',

    async render(el, params) {
      const date = params.date || UI.today();
      el.innerHTML = UI.loading();

      const data = await API.get('/api/appointments/my-day' + API.qs({
        date, doctorId: params.doctorId || undefined,
      }));

      APP.setSubtitle(`${data.doctor.name}${data.doctor.specialization ? ' · ' + data.doctor.specialization : ''}`);
      APP.actions([
        { id: 'rx', label: '℞ Write a prescription', onClick: () => openPrescriptionPicker() },
        { id: 'rxlist', label: 'My prescriptions', onClick: openMyPrescriptions },
        { id: 'settings', label: 'Alert settings', onClick: openAlertSettings },
        { id: 'leave', label: 'Block a day', onClick: () => openBlockDay(date) },
      ]);

      const s = data.summary;
      const today = UI.today();
      const isToday = date === today;
      el.innerHTML = `
        <div class="card mb"><div class="card-body">
          <div class="row-between" style="flex-wrap:wrap;gap:12px">
            <div>
              <div class="muted small">Clinic day</div>
              <div style="font-size:20px;font-weight:700">${UI.esc(data.label)}</div>
              <div class="muted small">${data.onLeave
                ? '<b style="color:var(--danger)">You have blocked this day</b>'
                : (data.hours ? 'Visiting hours ' + UI.esc(data.hours) : 'No visiting hours fixed for this day')}
                ${data.doctor.room_no ? ' · Room ' + UI.esc(data.doctor.room_no) : ''}</div>
            </div>
            <div class="clinic-day-controls">
              ${data.doctors && data.doctors.length > 0 ? `
                <label class="muted small" for="d-doctor">Doctor:</label>
                <select id="d-doctor" class="clinic-day-doctor">
                  ${data.doctors.map(d => `<option value="${d.id}" ${d.id === data.doctor.id ? 'selected' : ''}>${UI.esc(d.name)}${d.specialization ? ' · ' + UI.esc(d.specialization) : ''}</option>`).join('')}
                </select>
              ` : ''}
              <div class="date-nav" role="group" aria-label="Clinic date navigation">
                <button type="button" class="date-nav-btn prev" id="d-prev" title="Previous day" aria-label="Previous day">
                  <span class="date-nav-chev" aria-hidden="true">‹</span><span>Prev</span>
                </button>
                <input type="date" id="d-date" class="date-nav-input" value="${UI.esc(date)}" aria-label="Select clinic date">
                <button type="button" class="date-nav-btn next" id="d-next" title="Next day" aria-label="Next day">
                  <span>Next</span><span class="date-nav-chev" aria-hidden="true">›</span>
                </button>
              </div>
              <button type="button" class="btn ghost sm date-today-btn${isToday ? ' is-today' : ''}" id="d-today"${isToday ? ' disabled aria-current="date"' : ''}>Today</button>
            </div>
          </div>
        </div></div>

        <div class="grid c4 mb">
          <div class="stat crimson"><div class="label">Patients booked</div>
            <div class="value">${UI.num(s.booked)}</div>
            <div class="foot">${UI.num(s.newPatients)} new · ${UI.num(s.booked - s.newPatients)} follow-up</div></div>
          <div class="stat teal"><div class="label">Arrived</div>
            <div class="value">${UI.num(s.arrived)}</div><div class="foot">Checked in at the desk</div></div>
          <div class="stat ok"><div class="label">Seen</div>
            <div class="value">${UI.num(s.completed)}</div><div class="foot">Consultation closed</div></div>
          <div class="stat orange"><div class="label">Cancelled / no-show</div>
            <div class="value">${UI.num(s.cancelled + s.noShow)}</div>
            <div class="foot">${UI.num(s.cancelled)} cancelled · ${UI.num(s.noShow)} did not come</div></div>
        </div>

        <div class="grid sidebar-right">
          <div class="card"><div class="card-head"><h3>Patients on ${UI.esc(data.label)}</h3></div>
            <div class="card-body tight" id="d-list"></div></div>

          <div>
            <div class="card"><div class="card-head"><h3>Your next clinic days</h3></div>
              <div class="card-body tight" id="d-upcoming"></div></div>
          </div>
        </div>`;

      el.querySelector('#d-list').innerHTML = UI.table([
        { label: 'Token', render: (r) => `<span class="badge crimson">#${UI.esc(r.token_no || '—')}</span>` },
        { label: 'Time', render: (r) => `<b>${UI.esc(r.time)}</b>` },
        { label: 'Patient', render: (r) => `<b>${UI.esc(r.display_name)}</b>` +
          `<div class="muted small">${UI.esc(r.uhid || 'not registered yet')}` +
          `${r.age_years ? ' · ' + UI.esc(r.age_years) + 'y' : ''}` +
          `${r.gender ? ' · ' + UI.esc(UI.titleise(r.gender)) : ''}</div>` },
        { label: 'Contact', render: (r) => UI.esc(r.patient_phone || r.guest_phone || '—') },
        { label: 'Reason', render: (r) => UI.esc(r.reason || '—') },
        { label: 'Kind', render: (r) => UI.badge(UI.titleise(r.visit_kind || 'new'),
          r.visit_kind === 'new' ? 'teal' : '') },
        { label: 'Flags', render: (r) => r.allergies ? UI.badge('⚠ Allergy', 'danger') : '' },
        { label: 'Status', render: (r) => UI.statusBadge(r.visit_status || r.status) },
        { label: '', render: (r) => `${r.patient_id
          ? `<button class="btn sm" data-rx="${r.patient_id}"
               data-visit-id="${r.visit_id || ''}" data-appt="${r.id}">℞ Prescribe</button> ` : ''}` +
          (r.visit_id ? `<button class="btn ghost sm" data-visit="${r.visit_id}">Open</button>` : '') },
      ], data.rows, { emptyText: 'No patient is booked with you on this day.' });

      const dList = el.querySelector('#d-list');
      dList.addEventListener('click', (e) => {
        const v = e.target.closest('[data-visit]');
        if (v) { APP.navigate('consult', { visitId: v.dataset.visit }); return; }
        const b = e.target.closest('[data-rx]');
        if (!b) return;
        const row = data.rows.find((r) => String(r.patient_id) === b.dataset.rx);
        Prescribe.open({
          id: Number(b.dataset.rx), uhid: row.uhid,
          first_name: (row.patient_name || row.display_name || '').split(' ')[0],
          last_name: (row.patient_name || '').split(' ').slice(1).join(' '),
          age_years: row.age_years, gender: row.gender, allergies: row.allergies,
        }, {
          visitId: b.dataset.visitId ? Number(b.dataset.visitId) : null,
          appointmentId: Number(b.dataset.appt),
          onDone: () => APP.reload(),
        });
      });

      el.querySelector('#d-upcoming').innerHTML = UI.table([
        { label: 'Day', render: (u) => `<b>${UI.esc(u.label)}</b>` +
          `<div class="muted small">${UI.esc(u.hours)}</div>` },
        { label: 'Booked', num: true, render: (u) => UI.num(u.booked) },
        { label: 'Free', num: true, render: (u) => u.free
          ? UI.num(u.free) : UI.badge('Full', 'warn') },
      ], data.upcoming, { emptyText: 'No visiting hours are fixed ahead. Ask admin to set your days.' });

      el.querySelector('#d-upcoming').querySelectorAll('tbody tr').forEach((tr, i) => {
        tr.style.cursor = 'pointer';
        tr.addEventListener('click', () => APP.navigate('myclinic', {
          date: data.upcoming[i].date,
          doctorId: data.doctor ? data.doctor.id : undefined,
        }));
      });

      const go = (d) => APP.navigate('myclinic', {
        date: d,
        doctorId: data.doctor ? data.doctor.id : undefined,
      });
      if (el.querySelector('#d-doctor')) {
        el.querySelector('#d-doctor').addEventListener('change', (e) => {
          APP.navigate('myclinic', { date, doctorId: e.target.value });
        });
      }
      el.querySelector('#d-date').addEventListener('change', (e) => { if (e.target.value) go(e.target.value); });
      el.querySelector('#d-prev').addEventListener('click', () => go(shift(date, -1)));
      el.querySelector('#d-next').addEventListener('click', () => go(shift(date, 1)));
      el.querySelector('#d-today').addEventListener('click', () => go(today));
    },
  });

  /** Choosing whom to prescribe for when they are not on today's list. */
  async function openPrescriptionPicker() {
    UI.modal({
      title: 'Write a prescription',
      size: 'narrow',
      body: `<p class="muted">Your own patients — anyone booked with you, seen by you, or
        prescribed for by you before.</p>
        <div class="search-row"><input type="search" id="pp-q" placeholder="Search name, UHID or mobile…" autofocus></div>
        <div id="pp-list" class="mt">${UI.loading()}</div>`,
      footer: '<button class="btn ghost" data-act="__close">Close</button>',
      onMount(modal) {
        const host = modal.querySelector('#pp-list');
        const load = async () => {
          const rows = await API.get('/api/prescriptions/patients/search' +
            API.qs({ q: modal.querySelector('#pp-q').value.trim() }));
          host.innerHTML = rows.length ? rows.map((p) => `
            <button type="button" class="btn ghost sm block mb" data-pick="${p.id}"
                    style="justify-content:space-between">
              <span><b>${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}</b>
                <span class="muted">${UI.esc(p.uhid)}</span></span>
              <span class="muted small">${UI.esc(p.age_years || '—')} ${p.age_years ? 'y' : ''} ·
                ${UI.esc(UI.titleise(p.gender || ''))}${p.allergies ? ' · ⚠' : ''}</span>
            </button>`).join('')
            : UI.empty('No patient of yours matched.', '🔍');
          host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
            const patient = rows.find((p) => p.id === Number(b.dataset.pick));
            UI.closeAllModals();
            Prescribe.open(patient, { onDone: () => APP.reload() });
          }));
        };
        let t;
        modal.querySelector('#pp-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 220); });
        load();
      },
    });
  }

  /** Everything this doctor has signed, reprintable. */
  async function openMyPrescriptions() {
    const rows = await API.get('/api/prescriptions?limit=50');
    UI.modal({
      title: 'Prescriptions you have written',
      size: 'wide',
      body: UI.table([
        { label: 'Rx', render: (r) => `<code>${UI.esc(r.rx_no)}</code>` },
        { label: 'Date', render: (r) => UI.esc(UI.dateTime(r.created_at)) },
        { label: 'Patient', render: (r) => `<b>${UI.esc(r.patient_name)}</b>` +
          `<div class="muted small">${UI.esc(r.uhid)} · ${UI.esc(r.age_years || '—')}` +
          `${r.age_years ? 'y' : ''} ${UI.esc(UI.titleise(r.gender || ''))}</div>` },
        { label: 'Diagnosis', render: (r) => UI.esc(r.diagnosis || '—') },
        { label: 'Medicines', render: (r) => `<div class="small">${UI.esc(r.medicines || '')}</div>` },
        { label: 'Status', render: (r) => UI.statusBadge(r.status) },
        { label: '', render: (r) => (r.status === 'cancelled' ? '' :
          `<button class="btn ghost sm" data-edit="${r.id}">Correct</button> `) +
          `<button class="btn ghost sm" data-print="${r.id}">Print</button>` },
      ], rows, { emptyText: 'You have not written a prescription yet.' }),
      footer: '<button class="btn ghost" data-act="__close">Close</button>',
      onMount(modal) {
        modal.addEventListener('click', (e) => {
          const p = e.target.closest('[data-print]');
          if (p) { Prescribe.reprint(Number(p.dataset.print)); return; }
          const ed = e.target.closest('[data-edit]');
          if (ed) {
            Prescribe.edit(Number(ed.dataset.edit), {
              onDone: () => { UI.closeAllModals(); openMyPrescriptions(); },
            });
          }
        });
      },
    });
  }

  function shift(dateStr, days) {
    const d = new Date(dateStr + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  }

  /** Where a booking alert should reach this doctor. */
  async function openAlertSettings() {
    const s = await API.get('/api/me/alert-settings');
    UI.modal({
      title: 'How you hear about a booking',
      size: 'narrow',
      body: `<p class="muted">When the front desk books a patient with you, the ERP tells you
        straight away. The bell in the header always fires; these are the copies that reach
        your phone when you are not at the clinic.</p>
        <form id="al-form">
          ${UI.field({ name: 'whatsapp', label: 'WhatsApp number', value: s.whatsapp || s.phone || '',
            hint: 'Leave blank to use the mobile on your staff record' })}
          ${s.isDoctor ? `
            ${UI.checkbox({ name: 'notifyWhatsapp', label: 'Send me a WhatsApp for every booking',
              checked: !!s.notify_whatsapp })}
            ${UI.checkbox({ name: 'notifyEmail', label: `Email me as well${s.email ? ' (' + s.email + ')' : ''}`,
              checked: !!s.notify_email })}` : ''}
        </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Save</button>`,
      async onAction(act, modal) {
        if (act !== 'save') return;
        await API.patch('/api/me/alert-settings', UI.formValues(modal.querySelector('#al-form')));
        UI.ok('Saved.');
      },
    });
  }

  function openBlockDay(defaultDate) {
    UI.modal({
      title: 'Block a clinic day',
      size: 'narrow',
      body: `<p class="muted">Nobody can be booked with you on a blocked day. Patients already
        booked stay booked — ask the front desk to move them.</p>
        <form id="bl-form">
          ${UI.field({ name: 'date', label: 'Date', type: 'date', value: defaultDate, required: true })}
          ${UI.field({ name: 'reason', label: 'Reason', placeholder: 'Conference, personal leave…' })}
        </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Block the day</button>`,
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#bl-form');
        if (!form.reportValidity()) return 'keep';
        const res = await API.post('/api/me/leave', UI.formValues(form));
        UI.ok('Day blocked.');
        if (res.warning) UI.warn(res.warning);
        APP.reload();
      },
    });
  }
})();
