/* Appointment scheduling with live slot availability. */
(function () {
  'use strict';

  APP.register('appointments', {
    title: 'Appointments',
    subtitle: 'Schedule and day list',

    async render(el, params) {
      APP.actions([
        { id: 'new', label: '+ Book appointment', kind: '', onClick: () => openBooking(params) },
        { id: 'lab', label: '+ Lab / health package', onClick: () => openLabVisit() },
        { id: 'upcoming', label: '◷ Upcoming Appointment List', kind: 'teal', onClick: () => APP.navigate('upcoming-appointments') },
      ]);

      const date = params.date || UI.today();
      if (params.enquiryId || params.name) setTimeout(() => openBooking(params), 60);

      el.innerHTML = `
        <div class="tabs mb">
          <button type="button" class="active" id="tab-dayview">📅 Day Schedule</button>
          <button type="button" id="tab-upcoming">◷ Upcoming Appointment List</button>
        </div>
        <div class="card"><div class="card-body tight" id="alist">${UI.loading()}</div></div>
        <div id="lab-bookings"></div>`;

      el.querySelector('#tab-upcoming').addEventListener('click', () => APP.navigate('upcoming-appointments'));

      const host = el.querySelector('#alist');
      const labHost = el.querySelector('#lab-bookings');
      let statusVal = '';
      const apptDr = UI.dateRangeFilter({
        id: 'a-date',
        initialFrom: params.from || params.date || '',
        initialTo: params.to || params.date || '',
        initialPreset: params.preset || '',
        defaultToday: true,
        onChange: () => load(),
      });
      const labDr = UI.dateRangeFilter({
        id: 'lab-book-date',
        defaultToday: true,
        onChange: () => drawLabBookings(labHost, labDr),
      });
      labDr.bind(labHost);

      const renderFilters = () => `
        ${apptDr.render()}
        <div class="dt-filter-item">
          <select id="a-status" class="dt-filter" title="Filter by Status" aria-label="Filter by Status">
            <option value="">All statuses</option>
            ${['booked', 'confirmed', 'checked_in', 'completed', 'cancelled', 'no_show'].map((s) =>
              `<option value="${s}"${statusVal === s ? ' selected' : ''}>${UI.titleise(s)}</option>`).join('')}
          </select>
        </div>`;

      const load = async () => {
        host.innerHTML = UI.loading();
        const d = apptDr.get();
        const res = await API.get('/api/appointments' + API.qs({
          from: d.from,
          to: d.to,
          status: statusVal,
        }));
        host.innerHTML = UI.table([
          { label: 'Time', render: (a) => a.has_time === 0 ? '<span class="muted">Anytime</span>' : `<b>${UI.esc(UI.time(a.scheduled_at))}</b>` },
          { label: 'Token', render: (a) => `<span class="badge crimson">#${UI.esc(a.token_no || '—')}</span>` },
          { label: 'Ref', render: (a) => `<code>${UI.esc(a.appt_no)}</code>` },
          { label: 'Patient', render: (a) => {
            const as = UI.ageSex(a);
            return `<b>${UI.esc(a.display_name)}</b>` +
              `<div class="muted small">${UI.esc(a.uhid || 'Not registered')}${as ? ' · ' + UI.esc(as) : ''}${(a.patient_phone || a.guest_phone) ? ' · ' + UI.esc(a.patient_phone || a.guest_phone) : ''}</div>`;
          } },
          { label: 'Doctor', render: (a) => `${UI.esc(a.doctor_name || '—')}<div class="muted small">${UI.esc(a.department_name || '')}</div>` },
          { label: 'Source', render: (a) => UI.badge(UI.titleise(a.source), a.source === 'whatsapp' ? 'wa' : 'info') },
          { label: 'Status', filterable: false, render: (a) => UI.statusBadge(a.status) },
          { label: 'Reason', render: (a) => UI.esc(a.reason || '—') },
        ], res.rows, {
          emptyText: 'No appointments for this date range.',
          prependFilters: renderFilters(),
          keepBar: true,
        });
        UI.bindRows(host, res.rows, openAppointment);
        APP.setSubtitle(`${res.rows.length} appointment(s) · ${d.label}`);
      };

      apptDr.bind(host);
      host.addEventListener('change', (e) => {
        if (e.target.id === 'a-status') {
          statusVal = e.target.value;
          load();
        }
      });
      await Promise.all([load(), drawLabBookings(labHost, labDr)]);
    },
  });

  // ------------------------------------------------------------- booking flow
  /**
   * Today's lab visits, under the day's appointments.
   *
   * They are not appointments — nobody is waiting for a doctor — but the
   * desk that booked them has to be able to see where they have got to
   * without opening the laboratory's own screen. One line each: who, what
   * they came for, and whether the counter has let them through.
   */
  async function drawLabBookings(host, labDr) {
    if (!host) return;
    const d = labDr.get();
    let rows;
    try { rows = (await API.get('/api/lab/orders' + API.qs({ from: d.from, to: d.to, limit: 500 }))).rows || []; }
    catch { host.innerHTML = ''; return; }

    const mine = rows.filter((o) => !o.visit_id && o.referred_by);

    host.innerHTML = `
      <div class="card mt"><div class="card-head"><h3>Lab visits${d.preset === 'today' ? ' today' : ''}</h3>
        <span class="muted small">Came for a test, not for a doctor</span></div>
        <div class="card-body tight">${UI.table([
    { label: 'Order', render: (o) => `<code>${UI.esc(o.order_no)}</code>` },
    { label: 'Patient', render: (o) => {
      const as = UI.ageSex(o);
      return `<b>${UI.esc(o.patient_name)}</b>`
        + `<div class="muted small">${UI.esc(o.uhid)}${as ? ' · ' + UI.esc(as) : ''}</div>`;
    } },
    { label: 'Referred by', render: (o) => UI.esc(o.referral || '—') },
    { label: 'Asked for', render: (o) => (o.tests
      ? `<div class="small">${UI.esc(o.tests)}</div>`
      : '<span class="muted small">chosen at the counter</span>') },
    { label: 'Where it is', render: (o) => (o.released
      ? UI.badge('With the lab', 'ok')
      : UI.badge('At the cash counter', 'warn')) },
    { label: 'Booked', render: (o) => UI.esc(UI.ago(o.ordered_at)) },
  ], mine, {
    emptyText: 'No walk-in lab visits for this date range.',
    prependFilters: labDr.render(),
    keepBar: true,
  })}</div></div>`;
  }

  /**
   * A patient who has come for a test, not for a doctor.
   *
   * The whole of reception's part: who they are, who sent them, and what
   * they have asked for if they have said. Then it goes to the counter,
   * because the clinic does not put a needle in anybody before the money
   * is settled — and the counter is also where the package is chosen,
   * since a patient picking between health packages is choosing by price.
   */
  async function openLabVisit() {
    const [doctors, catalogue] = await Promise.all([
      API.get('/api/masters/staff?role=doctor').catch(() => []),
      API.get('/api/masters/lab-tests').catch(() => []),
    ]);
    const ours = (doctors || []).filter((d) => d.active !== 0);
    const packages = (catalogue || []).filter((t) => t.bill_group === 'Health packages');
    const state = { patient: null, tests: [] };

    UI.modal({
      title: 'Lab visit — no doctor',
      size: 'wide',
      body: `
        <div class="grid c2">
          <div>
            <fieldset><legend>Patient</legend>
              <input type="search" id="lv-q" placeholder="Search name, UHID or phone…">
              <div id="lv-results" class="mt"></div>
              <div id="lv-chosen"></div>
              <div class="muted small mt">Not registered yet? Register them under Patients
                first — a sample needs a file to report into.</div>
            </fieldset>

            <fieldset><legend>Who sent them</legend>
              ${UI.field({ name: 'referredBy', label: 'Referred by', value: 'self',
    options: [{ value: 'self', label: 'Self — came on their own' },
      { value: 'internal', label: 'A doctor of this clinic' },
      { value: 'external', label: 'An outside doctor or hospital' }] })}
              <div id="lv-internal" hidden>
                ${UI.field({ name: 'doctorId', label: 'Our doctor', value: '',
    options: [{ value: '', label: 'Choose…' },
      ...ours.map((d) => ({ value: String(d.id), label: `${d.name}${
        d.department_name ? ` · ${d.department_name}` : ''}` }))] })}
              </div>
              <div id="lv-external" hidden>
                ${UI.field({ name: 'referrerName', label: 'Doctor or hospital',
    placeholder: 'e.g. Dr R. Kumar, Palayamkottai' })}
                <div class="muted small">Kept so the report can go back to them, and so the
                  clinic knows who refers to it.</div>
              </div>
            </fieldset>
          </div>

          <div>
            <fieldset><legend>What they asked for <span class="muted small">— optional</span></legend>
              <div class="muted small mb">Leave this empty if they are choosing at the counter.
                Anything put here is what the cashier will be asked to bill.</div>
              <input type="search" id="lv-testq" placeholder="A package, or a test by name…">
              <div class="picker-list" id="lv-testlist" style="max-height:220px"></div>
              <div id="lv-picked" class="mt"></div>
            </fieldset>
            ${UI.field({ name: 'notes', label: 'Anything the bench should know',
    placeholder: 'e.g. fasting since 9pm' })}
          </div>
        </div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
        <button class="btn primary" data-act="save" disabled>Send to the cash counter</button>`,
      onMount(modal) { wireLabVisit(modal, state, packages, catalogue || []); },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const v = UI.formValues(modal);
        if (!state.patient) { UI.err('Choose the patient first.'); return 'keep'; }
        try {
          const out = await API.post('/api/lab/walk-in', {
            patientId: state.patient.id,
            referredBy: v.referredBy,
            doctorId: v.referredBy === 'internal' ? Number(v.doctorId) || null : null,
            referrerName: v.referredBy === 'external' ? v.referrerName : null,
            tests: state.tests.map((t) => t.id),
            notes: v.notes,
          });
          UI.ok(`${out.order.order_no} raised${out.token ? ` — token ${out.token.label}` : ''}. ${out.note}`);
          APP.reload();
        } catch (err) { UI.err(err.message); return 'keep'; }
        return undefined;
      },
    });
  }

  function wireLabVisit(modal, state, packages, catalogue) {
    const saveBtn = (modal.closest('.modal') || document).querySelector('[data-act=save]');
    const refresh = () => { if (saveBtn) saveBtn.disabled = !state.patient; };

    const ref = modal.querySelector('[name=referredBy]');
    const onRef = () => {
      modal.querySelector('#lv-internal').hidden = ref.value !== 'internal';
      modal.querySelector('#lv-external').hidden = ref.value !== 'external';
    };
    ref.addEventListener('change', onRef);
    onRef();

    let t;
    modal.querySelector('#lv-q').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const q = e.target.value.trim();
        const host = modal.querySelector('#lv-results');
        if (q.length < 2) return void (host.innerHTML = '');
        const res = await API.get('/api/patients' + API.qs({ q, limit: 6, stage: 'registered' }));
        host.innerHTML = res.rows.map((p) =>
          `<button type="button" class="btn ghost sm block mb" data-pid="${p.id}"
             style="justify-content:flex-start">${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}
             · ${UI.esc(p.uhid)} · ${UI.esc(p.phone || '')}</button>`).join('')
          || '<div class="muted small">No match. Register them under Patients first.</div>';
        host.querySelectorAll('[data-pid]').forEach((b) => b.addEventListener('click', () => {
          state.patient = res.rows.find((p) => p.id === Number(b.dataset.pid));
          host.innerHTML = '';
          modal.querySelector('#lv-q').value = '';
          modal.querySelector('#lv-chosen').innerHTML = `<div class="alert ok">
            <b>${UI.esc(state.patient.first_name)} ${UI.esc(state.patient.last_name || '')}</b>
            · ${UI.esc(state.patient.uhid)}
            <button type="button" class="btn ghost sm" id="lv-clear">Change</button></div>`;
          modal.querySelector('#lv-clear').addEventListener('click', () => {
            state.patient = null;
            modal.querySelector('#lv-chosen').innerHTML = '';
            refresh();
          });
          refresh();
        }));
      }, 220);
    });

    const list = modal.querySelector('#lv-testlist');
    const drawPicked = () => {
      modal.querySelector('#lv-picked').innerHTML = state.tests.length
        ? state.tests.map((x) => `<span class="pill">${UI.esc(x.name)}
            <button type="button" class="link-btn" data-drop="${x.id}">×</button></span>`).join(' ')
        : '<span class="muted small">Nothing named — the counter will choose.</span>';
      modal.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', () => {
        state.tests = state.tests.filter((x) => x.id !== Number(b.dataset.drop));
        drawPicked();
      }));
    };
    const drawList = (rows) => {
      list.innerHTML = rows.length ? rows.map((r) => `
        <button type="button" class="picker-item" data-test="${r.id}" data-name="${UI.esc(r.name)}">
          <span class="picker-text"><b>${UI.esc(r.name)}</b>
            <span class="muted small">${UI.esc(r.bill_group || '')}</span></span>
          <span class="muted small">${r.price ? UI.money(r.price) : 'rate at the counter'}</span>
        </button>`).join('') : '<div class="muted small" style="padding:8px">No match.</div>';
      list.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => {
        const id = Number(b.dataset.test);
        if (!state.tests.some((x) => x.id === id)) state.tests.push({ id, name: b.dataset.name });
        drawPicked();
      }));
    };
    drawList(packages);
    drawPicked();

    let tt;
    modal.querySelector('#lv-testq').addEventListener('input', (e) => {
      clearTimeout(tt);
      tt = setTimeout(async () => {
        const q = e.target.value.trim().toLowerCase();
        if (!q) return drawList(packages);
        return drawList(catalogue
          .filter((t) => t.name.toLowerCase().includes(q) || String(t.code).toLowerCase().includes(q))
          .slice(0, 25));
      }, 220);
    });
  }
  async function openBooking(params = {}) {
    const [doctors, departments, services] = await Promise.all([
      API.get('/api/masters/staff?role=doctor'),
      API.get('/api/masters/departments?kind=specialist'),
      API.get('/api/masters/services').catch(() => []),
    ]);
    // The front desk picks the doctor the patient asked for, so the list is a
    // scrollable panel grouped by speciality rather than a cramped dropdown.
    const groups = departments
      .map((dept) => ({ dept, doctors: doctors.filter((d) => d.department_id === dept.id && d.active !== 0) }))
      .filter((g) => g.doctors.length);
    const ungrouped = doctors.filter((d) => d.active !== 0 && !departments.some((x) => x.id === d.department_id));
    if (ungrouped.length) groups.push({ dept: { name: 'Other doctors' }, doctors: ungrouped });

    UI.modal({
      title: 'Book an appointment',
      size: 'wide',
      body: `
        <div class="grid c2">
          <div>
            <fieldset><legend>Patient</legend>
              <div class="tabs" id="pmode">
                <button class="active" data-mode="existing">Registered patient</button>
                <button data-mode="guest">New / unregistered</button>
              </div>
              <div id="pm-existing">
                <input type="search" id="bk-q" placeholder="Search name, UHID or phone…">
                <div id="bk-results" class="mt"></div>
                <div id="bk-chosen"></div>
              </div>
              <div id="pm-guest" hidden>
                ${UI.field({ name: 'guestName', label: 'Patient name', value: params.name || '', required: true })}
                ${UI.field({ name: 'guestPhone', label: 'Mobile number', value: params.phone || '', required: true })}
                <div class="grid c2">
                  ${UI.field({ name: 'guestAge', label: 'Age', type: 'number', min: '0', max: '130', placeholder: 'Years', value: params.age || '' })}
                  ${UI.field({ name: 'guestGender', label: 'Gender', value: params.gender || 'male',
                    options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }] })}
                </div>
                <div class="muted small">A patient record and UHID will be created automatically upon booking.</div>
              </div>
            </fieldset>

            <fieldset><legend>Appointment</legend>
              <label class="field"><span>Doctor <span class="req">*</span></span></label>
              <input type="hidden" name="doctorId" value="">
              <div class="picker">
                <input type="search" id="bk-docq" placeholder="Search a doctor or speciality…" autocomplete="off">
                <div class="picker-list" id="bk-doclist"></div>
              </div>
              <div id="bk-doc-chosen"></div>
              ${UI.field({
                name: 'serviceId',
                label: 'Service (from Service List)',
                value: params.serviceId || '',
                options: [
                  { value: '', label: 'Auto (Consultation default)' },
                  ...(services || []).map((s) => ({ value: s.id, label: `${s.name} (${UI.money(s.price)})` })),
                ],
              })}
              <div class="grid c2">
                ${UI.field({ name: 'visitKind', label: 'Type', value: 'new',
                  options: [{ value: 'new', label: 'New consultation' }, { value: 'follow_up', label: 'Follow-up' },
                            { value: 'screening', label: 'Yearly screening' }, { value: 'procedure', label: 'Procedure' },
                            { value: 'teleconsult', label: 'Teleconsult' }] })}
                ${UI.field({ name: 'source', label: 'Booked via', value: 'reception',
                  options: [{ value: 'reception', label: 'Front desk' }, { value: 'phone', label: 'Phone' },
                            { value: 'whatsapp', label: 'WhatsApp' }, { value: 'web', label: 'Website' },
                            { value: 'walk_in', label: 'Walk-in' }] })}
              </div>
              ${UI.field({ name: 'reason', label: 'Reason for visit', placeholder: 'e.g. review with blood reports' })}
            </fieldset>
          </div>

          <div>
            <fieldset><legend>Pick date &amp; time</legend>
              <label class="field">
                <span>Appointment date <span class="req">*</span></span>
                <input type="date" id="bk-date-input" min="${UI.esc(UI.today())}" value="${UI.esc(params.date || '')}">
              </label>
              <div id="bk-dates" class="muted mt">Select a doctor to see suggested open days.</div>
              <div id="bk-slots" class="mt"></div>
            </fieldset>
            <div id="bk-summary"></div>
          </div>
        </div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save" disabled>Confirm booking</button>`,
      onMount(modal) { modal.__docGroups = groups; wireBooking(modal, params); },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const state = modal.__booking;
        if (!state.date) { UI.err('Choose an appointment date.'); return 'keep'; }
        const values = UI.formValues(modal);
        const payload = {
          doctorId: values.doctorId,
          scheduledDate: state.date,
          scheduledAt: state.time ? `${state.date} ${state.time}:00` : `${state.date} 00:00:00`,
          hasTime: Boolean(state.time),
          visitKind: values.visitKind,
          source: values.source,
          reason: values.reason,
        };
        if (state.time) payload.scheduledTime = state.time;
        if (values.serviceId) payload.serviceId = Number(values.serviceId);
        if (state.patient) payload.patientId = state.patient.id;
        else {
          payload.guestName = values.guestName;
          payload.guestPhone = values.guestPhone;
          payload.guestAge = values.guestAge;
          payload.guestGender = values.guestGender;
        }

        if (!payload.patientId && !payload.guestName) { UI.err('Choose a patient or enter a name.'); return 'keep'; }

        const appt = await API.post('/api/appointments', payload);
        if (params.enquiryId) {
          await API.patch(`/api/enquiries/${params.enquiryId}`, { status: 'converted' });
        }
        if (appt.uhid) {
          UI.ok(`Booked — ${appt.appt_no} (UHID: ${appt.uhid}), token #${appt.token_no}. Patient registered & confirmation sent.`);
        } else {
          UI.ok(`Booked — ${appt.appt_no}, token #${appt.token_no}. Confirmation sent on WhatsApp.`);
        }
        APP.reload();
      },
    });
  }

  function wireBooking(modal, params) {
    const state = { patient: null, date: params.date || null, time: null, mode: 'existing' };
    modal.__booking = state;
    const saveBtn = document.querySelector('[data-act=save]');

    const refresh = () => {
      const doctorChosen = modal.querySelector('[name=doctorId]').value;
      const patientChosen = state.mode === 'guest'
        ? !!modal.querySelector('[name=guestName]').value.trim()
        : !!state.patient;
      saveBtn.disabled = !(doctorChosen && patientChosen && state.date);

      modal.querySelector('#bk-summary').innerHTML = state.date
        ? (state.time
          ? `<div class="alert ok"><b>Selected:</b> ${UI.esc(UI.date(state.date))} at ${UI.esc(UI.time(state.time))}</div>`
          : `<div class="alert ok"><b>Selected:</b> ${UI.esc(UI.date(state.date))} · <span class="muted">Time optional (not fixed)</span></div>`)
        : '';
    };

    // Patient mode tabs
    modal.querySelectorAll('#pmode button').forEach((b) => b.addEventListener('click', () => {
      state.mode = b.dataset.mode;
      modal.querySelectorAll('#pmode button').forEach((x) => x.classList.toggle('active', x === b));
      modal.querySelector('#pm-existing').hidden = state.mode !== 'existing';
      modal.querySelector('#pm-guest').hidden = state.mode !== 'guest';
      refresh();
    }));
    if (params.name) modal.querySelector('[data-mode=guest]').click();
    modal.querySelector('[name=guestName]').addEventListener('input', refresh);

    // Patient search
    let t;
    modal.querySelector('#bk-q').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const q = e.target.value.trim();
        const host = modal.querySelector('#bk-results');
        if (q.length < 2) return void (host.innerHTML = '');
        const res = await API.get('/api/patients' + API.qs({ q, limit: 6 }));
        host.innerHTML = res.rows.map((p) =>
          `<button type="button" class="btn ghost sm block mb" data-pid="${p.id}" style="justify-content:flex-start">
            ${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')} · ${UI.esc(p.uhid)} · ${UI.esc(p.phone || '')}</button>`).join('')
          || '<div class="muted small">No match — use the “New / unregistered” tab.</div>';
        host.querySelectorAll('[data-pid]').forEach((b) => b.addEventListener('click', () => {
          state.patient = res.rows.find((p) => p.id === Number(b.dataset.pid));
          host.innerHTML = '';
          modal.querySelector('#bk-q').value = '';
          modal.querySelector('#bk-chosen').innerHTML =
            `<div class="alert ok"><b>${UI.esc(state.patient.first_name)} ${UI.esc(state.patient.last_name || '')}</b>
             · ${UI.esc(state.patient.uhid)} <button type="button" class="btn ghost sm" id="bk-clear">Change</button></div>`;
          modal.querySelector('#bk-clear').addEventListener('click', () => {
            state.patient = null;
            modal.querySelector('#bk-chosen').innerHTML = '';
            refresh();
          });
          refresh();
        }));
      }, 220);
    });

    // Doctor picker: scroll or search, then click. Setting the hidden input and
    // firing `change` keeps the availability lookup below unchanged.
    const docField = modal.querySelector('[name=doctorId]');
    const docList = modal.querySelector('#bk-doclist');
    const docQuery = modal.querySelector('#bk-docq');

    const drawDoctors = () => {
      const q = docQuery.value.trim().toLowerCase();
      const matches = (d, dept) => !q ||
        `${d.name} ${d.specialization || ''} ${d.qualification || ''} ${dept.name || ''}`.toLowerCase().includes(q);
      const html = modal.__docGroups.map(({ dept, doctors: list }) => {
        const hits = list.filter((d) => matches(d, dept));
        if (!hits.length) return '';
        return `<div class="picker-group">${UI.esc(dept.name)}</div>` + hits.map((d) => `
          <button type="button" class="picker-item${String(docField.value) === String(d.id) ? ' on' : ''}"
                  data-doc="${d.id}">
            <span class="avatar">${UI.esc((d.name || '?').replace(/^Dr\.?\s*/i, '').charAt(0).toUpperCase())}</span>
            <span class="picker-text">
              <b>${UI.esc(d.name)}</b>
              <span class="muted small">${UI.esc(d.specialization || dept.name || '')}${
                d.qualification ? ' · ' + UI.esc(d.qualification) : ''}</span>
            </span>
            <span class="muted small">${d.consult_fee && APP.seesPrices() ? UI.money(d.consult_fee) : ''}${
              d.room_no ? '<br>Room ' + UI.esc(d.room_no) : ''}</span>
          </button>`).join('');
      }).join('');
      docList.innerHTML = html || '<div class="muted small" style="padding:10px">No doctor matched.</div>';
      docList.querySelectorAll('[data-doc]').forEach((b) => b.addEventListener('click', () => {
        docField.value = b.dataset.doc;
        const chosen = modal.__docGroups.flatMap((g) => g.doctors).find((d) => String(d.id) === b.dataset.doc);
        modal.querySelector('#bk-doc-chosen').innerHTML = `<div class="alert ok">
          Booking with <b>${UI.esc(chosen.name)}</b>${chosen.specialization
            ? ' — ' + UI.esc(chosen.specialization) : ''}</div>`;
        drawDoctors();
        docField.dispatchEvent(new Event('change'));
      }));
    };

    docQuery.addEventListener('input', drawDoctors);
    drawDoctors();

    // Doctor → available days → optional time slots
    const dateInput = modal.querySelector('#bk-date-input');
    const selectDate = async (dStr) => {
      state.date = dStr || null;
      state.time = null;
      if (dateInput && dateInput.value !== (state.date || '')) dateInput.value = state.date || '';
      modal.querySelectorAll('#bk-dates [data-date]').forEach((x) => x.classList.toggle('teal', x.dataset.date === state.date));
      const slotHost = modal.querySelector('#bk-slots');
      if (!state.date || !docField.value) {
        slotHost.innerHTML = '';
        refresh();
        return;
      }
      slotHost.innerHTML = UI.loading();
      const s = await API.get('/api/appointments/availability' +
        API.qs({ doctorId: docField.value, date: state.date }));
      slotHost.innerHTML = s.slots.length
        ? '<div class="muted small mb">Time slot (optional — click to select or click again to clear)</div>'
          + '<div class="btn-row">' + s.slots.map((x) =>
            `<button type="button" class="btn ghost sm" data-time="${UI.esc(x.time)}">${UI.esc(x.label)}</button>`).join('') + '</div>'
        : '<div class="muted small">No scheduled time slots for this day — you can still confirm with date only.</div>';
      slotHost.querySelectorAll('[data-time]').forEach((tb) => tb.addEventListener('click', () => {
        const picked = tb.dataset.time;
        state.time = state.time === picked ? null : picked;
        slotHost.querySelectorAll('[data-time]').forEach((x) => x.classList.toggle('teal', x.dataset.time === state.time));
        refresh();
      }));
      refresh();
    };

    if (dateInput) {
      dateInput.addEventListener('change', () => selectDate(dateInput.value));
    }

    docField.addEventListener('change', async (e) => {
      state.time = null;
      modal.querySelector('#bk-slots').innerHTML = '';
      refresh();
      if (!e.target.value) return;
      const host = modal.querySelector('#bk-dates');
      host.innerHTML = UI.loading();
      const res = await API.get('/api/appointments/availability' + API.qs({ doctorId: e.target.value, count: 8 }));
      host.innerHTML = res.dates.length
        ? '<div class="muted small mb">Suggested open days</div><div class="btn-row">' + res.dates.map((d) =>
          `<button type="button" class="btn ghost sm${state.date === d.date ? ' teal' : ''}" data-date="${UI.esc(d.date)}">${UI.esc(d.label)}<br><span class="muted small">${d.slots} free</span></button>`).join('') + '</div>'
        : '<div class="muted small">No scheduled days in the next 30 days — pick any date above.</div>';
      host.querySelectorAll('[data-date]').forEach((b) => b.addEventListener('click', () => selectDate(b.dataset.date)));
      if (state.date) await selectDate(state.date);
    });
  }

  // ------------------------------------------------------------ appointment
  function openAppointment(a) {
    UI.modal({
      title: `${a.appt_no} — ${a.display_name}`,
      body: `<dl class="kv mb">
          <dt>When</dt><dd>${a.has_time === 0 ? `${UI.esc(UI.date(a.scheduled_at))} <span class="muted small">(Time optional)</span>` : UI.esc(UI.dateTime(a.scheduled_at))}</dd>
          <dt>Token</dt><dd>#${UI.esc(a.token_no || '—')}</dd>
          <dt>Doctor</dt><dd>${UI.esc(a.doctor_name || '—')}</dd>
          <dt>Department</dt><dd>${UI.esc(a.department_name || '—')}</dd>
          <dt>Source</dt><dd>${UI.badge(UI.titleise(a.source), a.source === 'whatsapp' ? 'wa' : 'info')}</dd>
          <dt>Status</dt><dd>${UI.statusBadge(a.status)}</dd>
          <dt>Reason</dt><dd>${UI.esc(a.reason || '—')}</dd>
          <dt>Contact</dt><dd>${UI.esc(a.patient_phone || a.guest_phone || '—')}</dd>
        </dl>
        ${!a.uhid ? '<div class="alert warn">This booking is for an <b>unregistered</b> patient — register them at arrival.</div>' : ''}
        ${a.visit_id ? '<div class="alert ok">The patient has already been checked in for this appointment.</div>' : ''}`,
      footer: `<button class="btn ghost" data-act="__close">Close</button>
        ${['booked','confirmed'].includes(a.status) ? `
          <button class="btn ghost" data-act="cancel">Cancel appointment</button>
          <button class="btn ghost" data-act="noshow">Mark no-show</button>
          ${a.status === 'booked' ? '<button class="btn ghost" data-act="confirm">Confirm</button>' : ''}
          ${!a.visit_id ? '<button class="btn teal" data-act="checkin">Check in</button>' : ''}` : ''}`,
      async onAction(act) {
        if (act === 'cancel') {
          const reason = prompt('Reason for cancellation?') || 'Cancelled by clinic';
          await API.patch(`/api/appointments/${a.id}`, { status: 'cancelled', cancelReason: reason });
          UI.ok('Appointment cancelled — the patient has been notified.');
        } else if (act === 'noshow') {
          await API.patch(`/api/appointments/${a.id}`, { status: 'no_show' });
          UI.ok('Marked as no-show.');
        } else if (act === 'confirm') {
          await API.patch(`/api/appointments/${a.id}`, { status: 'confirmed' });
          UI.ok('Appointment confirmed.');
        } else if (act === 'checkin') {
          if (!a.patient_id) {
            UI.err('Unregistered patient — please register them first from Patients.');
            UI.closeModal();
            APP.navigate('patients', { name: a.guest_name, phone: a.guest_phone });
            return;
          }
          try {
            const arriveRes = await API.post('/api/visits/arrive', {
              patientId: a.patient_id,
              doctorId: a.doctor_id,
              departmentId: a.department_id,
              appointmentId: a.id,
              reasonForVisit: a.reason || '',
            });
            if (arriveRes && arriveRes.queueToken) {
              UI.ok(`${a.display_name || 'Patient'} checked in — token #${arriveRes.queueToken.label}.`);
              try { if (window.TokenSlip) await TokenSlip.printToken(arriveRes.queueToken.id); } catch (e) {}
            } else {
              UI.ok(`${a.display_name || 'Patient'} checked in and added to waiting room.`);
            }
          } catch (err) {
            UI.err(err.message || 'Could not check in patient');
            return;
          }
        } else return;
        APP.reload();
      },
    });
  }

  window.Appointments = { openBooking, openAppointment };
})();
