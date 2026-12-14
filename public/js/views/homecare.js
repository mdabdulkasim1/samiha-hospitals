/* Homecare visits: doctor/nurse home visits, home sample collection & WhatsApp bookings. */
(function () {
  'use strict';

  const STATUS_TONE = {
    requested: 'orange',
    scheduled: 'info',
    dispatched: 'teal',
    in_progress: 'crimson',
    completed: 'ok',
    cancelled: '',
  };

  const DAYS = [
    { d: 0, short: 'Sun' },
    { d: 1, short: 'Mon' },
    { d: 2, short: 'Tue' },
    { d: 3, short: 'Wed' },
    { d: 4, short: 'Thu' },
    { d: 5, short: 'Fri' },
    { d: 6, short: 'Sat' },
  ];

  function scheduleRowsHtml(doc) {
    const weekly = doc.weekly || [[], [], [], [], [], [], []];
    return `<div style="display:flex;gap:4px;flex-wrap:wrap">${DAYS.map((x) => {
      const wins = weekly[x.d] || [];
      const txt = wins.length ? wins.map((w) => w.shortLabel).join(', ') : 'Off';
      return `<span class="badge ${wins.length ? 'ok' : ''}" style="font-size:11px;${wins.length ? '' : 'opacity:0.5'}"><b>${x.short}:</b> ${UI.esc(txt)}</span>`;
    }).join('')}</div>`;
  }

  let metaCache = null;

  APP.register('homecare', {
    title: 'Homecare',
    subtitle: 'Home visits, field nursing, sample collection & WhatsApp bookings',

    async render(el, params) {
      metaCache = await API.get('/api/homecare/meta');
      const isAdmin = APP.can(['admin']);
      const canEdit = APP.can(['doctor', 'nurse', 'reception', 'lab', 'cashier']);
      const canClinical = APP.can(['doctor', 'nurse']);
      const canBill = APP.can(['cashier', 'nurse']);

      const actions = [];
      if (canEdit) actions.push({ id: 'new-hc', label: '+ Book Homecare', kind: '', onClick: () => openBookingModal(null, reloadAll) });
      if (isAdmin) actions.push({ id: 'cfg-hc-doc', label: 'Assign Homecare doctor', kind: 'ghost', onClick: () => openDoctorScheduleModal(null, reloadAll) });
      APP.actions(actions);

      const initDate = params.date !== undefined ? params.date : '';

      el.innerHTML = `
        <div class="grid c4 mb" id="hc-tiles"></div>
        <div class="card mb" id="hc-docs-card">
          <div class="card-head">
            <h3>Homecare doctors &amp; timings</h3>
            <span class="muted small">WhatsApp &amp; Desk bookings follow these days and hours</span>
            ${isAdmin ? '<button type="button" class="btn ghost sm" id="hc-assign-doc" style="margin-left:auto">+ Assign doctor &amp; timing</button>' : ''}
          </div>
          <div class="card-body tight" id="hc-docs-list"></div>
        </div>
        <div class="card">
          <div class="card-head">
            <h3>Homecare schedule &amp; requests</h3>
            ${canEdit ? '<button type="button" class="btn sm" id="hc-add" style="margin-left:auto">+ Book Homecare</button>' : ''}
          </div>
          <div class="card-body tight" id="hc-list">${UI.loading()}</div>
        </div>`;

      let dateVal = initDate;
      let statusVal = '';

      const renderFilters = () => `
        <div class="dt-filter-item dt-filter-date">
          <input type="date" id="hc-date" class="dt-filter-input" value="${UI.esc(dateVal)}" title="Filter by scheduled date (clear for all dates)" aria-label="Scheduled date">
        </div>
        <div class="dt-filter-item">
          <select id="hc-status" class="dt-filter" title="Filter by Status" aria-label="Filter by Status">
            <option value="">All statuses</option>
            ${metaCache.statuses.map((s) => `<option value="${UI.esc(s)}"${statusVal === s ? ' selected' : ''}>${UI.esc(UI.titleise(s))}</option>`).join('')}
          </select>
        </div>
        ${dateVal ? '<button type="button" class="btn ghost sm dt-filter-clear" id="hc-clear">All dates</button>' : ''}`;

      const typeLabel = (val) => {
        const found = metaCache.serviceTypes.find((t) => t.value === val);
        return found ? found.label : UI.titleise(val);
      };

      const renderDoctors = () => {
        const docs = metaCache.homecareDoctors || [];
        const host = el.querySelector('#hc-docs-list');
        if (!docs.length) {
          host.innerHTML = `<div class="muted small" style="padding:14px">No Homecare doctor assigned yet.${isAdmin ? ' Click <b>+ Assign doctor &amp; timing</b> to configure.' : ''}</div>`;
          return;
        }
        host.innerHTML = UI.table([
          { label: 'Doctor', render: (d) => `<b>${UI.esc(d.name)}</b>`
            + `<div class="muted small">${UI.esc([d.qualification, d.specialization ? `(${d.specialization})` : ''].filter(Boolean).join(' ') || d.dept_name || '')}</div>` },
          { label: 'Clinic OPD (preserved)', render: (d) => `<span class="muted small">${UI.esc(d.opd_summary || 'See Duty Chart')}</span>` },
          { label: 'Homecare Timings (By Day)', render: (d) => scheduleRowsHtml(d) },
          ...(isAdmin ? [{
            label: '',
            render: (d) => `<div class="btn-row nowrap">
              <button type="button" class="btn ghost sm" data-edit-doc="${d.id}">Edit</button>
              <button type="button" class="btn ghost sm" data-off-doc="${d.id}">Disable</button>
            </div>`,
          }] : []),
        ], docs, { emptyText: 'No Homecare doctor assigned.' });

        if (isAdmin && !host._hcDocBound) {
          host._hcDocBound = true;
          host.addEventListener('click', async (e) => {
            const ed = e.target.closest('[data-edit-doc]');
            if (ed) {
              openDoctorScheduleModal(Number(ed.dataset.editDoc), reloadAll);
              return;
            }
            const off = e.target.closest('[data-off-doc]');
            if (off) {
              const id = Number(off.dataset.offDoc);
              const d = (metaCache.homecareDoctors || []).find((x) => x.id === id);
              if (!window.confirm(`Remove ${d ? d.name : 'this doctor'} from Homecare visits? Clinic OPD hours are not changed.`)) return;
              const existingWins = (d && d.weekly)
                ? d.weekly.flatMap((list, wd) => list.map((w) => ({ weekday: wd, start_time: w.start_time, end_time: w.end_time })))
                : [];
              await API.put(`/api/homecare/doctors/${id}/schedule`, {
                homecareEnabled: false,
                windows: existingWins,
              });
              UI.ok('Homecare assignment disabled.');
              await reloadAll();
            }
          });
        }
      };

      const load = async () => {
        const data = await API.get('/api/homecare' + API.qs({
          date: dateVal,
          status: statusVal,
        }));

        const s = data.summary || {};
        el.querySelector('#hc-tiles').innerHTML = `
          <div class="stat orange"><div class="label">New requests</div><div class="value">${UI.num(s.requested || 0)}</div>
            <div class="foot">Awaiting staff assignment</div></div>
          <div class="stat teal"><div class="label">Scheduled / active</div><div class="value">${UI.num(s.active || 0)}</div>
            <div class="foot">Assigned, dispatched or on site</div></div>
          <div class="stat ok"><div class="label">Completed</div><div class="value">${UI.num(s.completed || 0)}</div>
            <div class="foot">${UI.num(s.total || 0)} total shown</div></div>
          <div class="stat crimson"><div class="label">Unbilled</div><div class="value">${UI.num(s.unbilled || 0)}</div>
            <div class="foot">Not yet invoiced</div></div>`;

        const host = el.querySelector('#hc-list');
        host.innerHTML = UI.table([
          { label: 'Ref', render: (r) => `<code>${UI.esc(r.hc_no)}</code>`
            + (r.source === 'whatsapp' ? ` <span class="badge wa">WhatsApp</span>` : '') },
          { label: 'Date / Time', render: (r) => `<b>${UI.esc(UI.date(r.scheduled_date))}</b>`
            + (r.time_slot ? `<div class="muted small">${UI.esc(r.time_slot)}</div>` : '') },
          { label: 'Patient', render: (r) => `<b>${UI.esc(r.patient_name)}</b>`
            + `<div class="muted small">${UI.esc(r.uhid || 'Guest')} · ${UI.esc(r.contact_phone)}</div>` },
          { label: 'Service & Staff', render: (r) => `<b>${UI.esc(typeLabel(r.service_type))}</b>`
            + `<div class="muted small">${r.assigned_staff_name
              ? `${UI.esc(r.assigned_staff_name)} (${UI.esc(UI.titleise(r.assigned_staff_role || ''))})`
              : '<span style="color:var(--warn)">Unassigned</span>'}</div>` },
          { label: 'Address', render: (r) => `<div style="max-width:220px;white-space:normal">${UI.esc(r.address)}`
            + (r.landmark ? `<div class="muted small">${UI.esc(r.landmark)}</div>` : '') + '</div>' },
          { label: 'Status', filterable: false, render: (r) => UI.badge(UI.titleise(r.status), STATUS_TONE[r.status] || '') },
          ...(APP.seesPrices() ? [{
            label: 'Bill',
            render: (r) => r.invoice_id
              ? `<code>${UI.esc(r.invoice_no)}</code><div class="muted small">${UI.esc(UI.titleise(r.invoice_status || ''))}</div>`
              : (r.status === 'cancelled' ? '<span class="muted">—</span>' : '<span class="muted small">Not billed</span>'),
          }] : []),
          {
            label: '',
            render: (r) => `<div class="btn-row nowrap">
              <button type="button" class="btn ghost sm" data-manage="${r.id}">Manage</button>
              ${r.status === 'requested' && canEdit ? `<button type="button" class="btn sm" data-quick-dispatch="${r.id}">Assign</button>` : ''}
              ${r.status === 'scheduled' && canEdit ? `<button type="button" class="btn teal sm" data-quick-status="${r.id}" data-next="dispatched">Dispatch</button>` : ''}
            </div>`,
          },
        ], data.rows, {
          emptyText: 'No homecare requests match this filter.',
          exportName: 'homecare-visits',
          searchPlaceholder: 'Ref, patient, phone, address…',
          prependFilters: renderFilters(),
          keepBar: true,
        });

        host._hcRows = data.rows;
        if (!host._hcBound) {
          host._hcBound = true;
          host.addEventListener('click', async (e) => {
            const m = e.target.closest('[data-manage]');
            if (m) {
              const row = (host._hcRows || []).find((x) => String(x.id) === m.dataset.manage);
              if (row) openManageModal(row, load, { canEdit, canClinical, canBill });
              return;
            }
            const a = e.target.closest('[data-quick-dispatch]');
            if (a) {
              const row = (host._hcRows || []).find((x) => String(x.id) === a.dataset.quickDispatch);
              if (row) openBookingModal(row, load);
              return;
            }
            const qs = e.target.closest('[data-quick-status]');
            if (qs) {
              await API.patch(`/api/homecare/${qs.dataset.quickStatus}`, {
                status: qs.dataset.next,
                notifyWhatsapp: true,
              });
              UI.ok('Status updated.');
              load();
            }
          });
        }
      };

      const reloadAll = async () => {
        metaCache = await API.get('/api/homecare/meta');
        renderDoctors();
        await load();
      };

      const listHost = el.querySelector('#hc-list');
      listHost.addEventListener('change', (e) => {
        if (e.target.id === 'hc-date') { dateVal = e.target.value; load(); }
        else if (e.target.id === 'hc-status') { statusVal = e.target.value; load(); }
      });
      listHost.addEventListener('click', (e) => {
        if (e.target.id === 'hc-clear') {
          dateVal = '';
          statusVal = '';
          load();
        }
      });
      if (el.querySelector('#hc-add')) {
        el.querySelector('#hc-add').addEventListener('click', () => openBookingModal(null, reloadAll));
      }
      if (el.querySelector('#hc-assign-doc')) {
        el.querySelector('#hc-assign-doc').addEventListener('click', () => openDoctorScheduleModal(null, reloadAll));
      }

      renderDoctors();
      await load();
    },
  });

  function format12h(hhmm) {
    const [h, m] = String(hhmm || '').split(':').map(Number);
    if (!Number.isFinite(h)) return hhmm;
    const ap = h >= 12 ? 'PM' : 'AM';
    const hh = h % 12 === 0 ? 12 : h % 12;
    return `${hh}:${String(m || 0).padStart(2, '0')} ${ap}`;
  }

  function openBookingModal(existing, onDone) {
    const editing = Boolean(existing && existing.id);
    const today = UI.today();
    const hcDoctors = metaCache.homecareDoctors || [];
    const defaultDocId = (!editing && hcDoctors.length === 1) ? String(hcDoctors[0].id) : '';
    const staffOptions = [{ value: '', label: '— assign later —' }].concat(
      (metaCache.staff || []).map((s) => ({
        value: String(s.id),
        label: `${s.name} · ${UI.titleise(s.role)}${s.dept_name ? ' (' + s.dept_name + ')' : ''}${s.homecare_enabled ? ' ★ Homecare' : ''}`,
      }))
    );
    const serviceOptions = [{ value: '', label: '— default for visit type —' }].concat(
      (metaCache.services || []).map((s) => ({
        value: String(s.id),
        label: s.price == null ? s.name : `${s.name} (${UI.money(s.price)})`,
      }))
    );

    UI.modal({
      title: editing ? `Edit Homecare — ${existing.hc_no}` : 'Book Homecare visit',
      body: `${editing ? '' : `
          <div class="search-row"><input type="search" id="hc-p-search" placeholder="Search existing patient by name, UHID or phone…"></div>
          <div id="hc-p-res" class="mb"></div>`}
        <form id="hc-form">
          <input type="hidden" name="patientId" value="${editing && existing.patient_id ? existing.patient_id : ''}">
          <div class="grid c2">
            ${UI.field({ name: 'patientName', label: 'Patient name', required: true,
              value: editing ? existing.patient_name : '', disabled: editing && Boolean(existing.patient_id) })}
            ${UI.field({ name: 'contactPhone', label: 'Contact phone / WhatsApp', required: true,
              value: editing ? existing.contact_phone : '', disabled: editing && Boolean(existing.patient_id) })}
          </div>
          <div class="grid c2">
            ${UI.field({ name: 'serviceType', label: 'Homecare type', required: true,
              value: editing ? existing.service_type : 'doctor_visit',
              options: metaCache.serviceTypes })}
            ${UI.field({ name: 'serviceId', label: 'Billable service',
              value: editing && existing.service_id ? String(existing.service_id) : '',
              options: serviceOptions })}
          </div>
          <div class="grid c3">
            ${UI.field({ name: 'scheduledDate', label: 'Visit date', type: 'date', required: true,
              value: editing ? String(existing.scheduled_date).slice(0, 10) : today })}
            ${UI.field({ name: 'timeSlot', label: 'Preferred time / window',
              value: editing ? (existing.time_slot || '') : '',
              placeholder: 'e.g. 4:00 PM' })}
            ${UI.field({ name: 'assignedStaffId', label: 'Assign doctor / nurse / lab',
              value: editing && existing.assigned_staff_id ? String(existing.assigned_staff_id) : defaultDocId,
              options: staffOptions })}
          </div>
          <div id="hc-slot-hint" class="mb"></div>
          ${UI.field({ name: 'address', label: 'Home address', type: 'textarea', rows: 2, required: true,
            value: editing ? existing.address : '', placeholder: 'Door no, street, area…' })}
          <div class="grid c2">
            ${UI.field({ name: 'landmark', label: 'Landmark', value: editing ? (existing.landmark || '') : '' })}
            ${UI.field({ name: 'notes', label: 'Instructions / clinical notes', value: editing ? (existing.notes || '') : '' })}
          </div>
        </form>`,
      footer: `<button type="button" class="btn ghost" data-act="__close">Cancel</button>
               <button type="button" class="btn" data-act="save">${editing ? 'Save changes' : 'Create Homecare booking'}</button>`,
      onMount(modal) {
        const search = modal.querySelector('#hc-p-search');
        if (search) {
          let t;
          search.addEventListener('input', (e) => {
            clearTimeout(t);
            t = setTimeout(async () => {
              const q = e.target.value.trim();
              const host = modal.querySelector('#hc-p-res');
              if (q.length < 2) { host.innerHTML = ''; return; }
              const res = await API.get('/api/patients' + API.qs({ q, limit: 6 }));
              host.innerHTML = (res.rows || []).map((p) => `
                <button type="button" class="btn ghost sm block mb" data-pick="${p.id}" style="justify-content:flex-start">
                  <b>${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}</b>
                  <span class="muted">${UI.esc(p.uhid)} · ${UI.esc(p.phone || '')}</span>
                </button>`).join('');
              host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
                const p = res.rows.find((x) => String(x.id) === b.dataset.pick);
                if (!p) return;
                modal.querySelector('[name=patientId]').value = p.id;
                modal.querySelector('[name=patientName]').value = `${p.first_name} ${p.last_name || ''}`.trim();
                modal.querySelector('[name=contactPhone]').value = p.phone || p.whatsapp || '';
                if (p.address && !modal.querySelector('[name=address]').value) {
                  modal.querySelector('[name=address]').value = p.address;
                }
                host.innerHTML = `<div class="alert ok">Linked patient: <b>${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}</b> (${UI.esc(p.uhid)})</div>`;
              }));
            }, 220);
          });
        }

        const dateEl = modal.querySelector('[name=scheduledDate]');
        const staffEl = modal.querySelector('[name=assignedStaffId]');
        const svcTypeEl = modal.querySelector('[name=serviceType]');
        const timeEl = modal.querySelector('[name=timeSlot]');
        const hintEl = modal.querySelector('#hc-slot-hint');

        const refreshSlots = async () => {
          const docId = staffEl.value;
          const date = dateEl.value;
          if (!docId || !date || svcTypeEl.value !== 'doctor_visit') {
            hintEl.innerHTML = '';
            return;
          }
          const isHcDoc = hcDoctors.some((d) => String(d.id) === String(docId));
          if (!isHcDoc) {
            hintEl.innerHTML = '';
            return;
          }
          try {
            const qs = API.qs({ doctorId: docId, date, desk: '1', ...(editing ? { excludeId: existing.id } : {}) });
            const res = await API.get('/api/homecare/slots' + qs);
            if (!res.doctor) { hintEl.innerHTML = ''; return; }
            if (res.reason === 'saturday_off' || res.reason === 'day_off') {
              hintEl.innerHTML = `<div class="alert danger small"><b>${UI.esc(res.doctor.name)}</b> is off on this day (${UI.esc(res.doctor.schedule_label)}). Please choose another date.</div>`;
              return;
            }
            if (res.reason === 'on_leave') {
              hintEl.innerHTML = `<div class="alert danger small"><b>${UI.esc(res.doctor.name)}</b> is on leave on ${UI.esc(UI.date(date))}.</div>`;
              return;
            }
            const wins = (res.windows && res.windows.length)
              ? res.windows.map((w) => w.label)
              : (res.slots || []).map(format12h);
            if (!wins.length) {
              hintEl.innerHTML = `<div class="alert warn small">All Homecare timings for ${UI.esc(UI.date(date))} have ended.</div>`;
              return;
            }
            if (!timeEl.value && !editing) timeEl.value = wins[0];
            hintEl.innerHTML = `
              <div class="muted small mb-xs">${UI.esc(res.doctor.name)} · ${UI.esc(res.doctor.schedule_label)}</div>
              <div class="btn-row" style="flex-wrap:wrap">${wins.map((lbl) =>
                `<button type="button" class="btn ghost sm" data-pick-slot="${UI.esc(lbl)}">${UI.esc(lbl)}</button>`
              ).join('')}</div>`;
            hintEl.querySelectorAll('[data-pick-slot]').forEach((b) => b.addEventListener('click', () => {
              timeEl.value = b.dataset.pickSlot;
            }));
          } catch (_) {
            hintEl.innerHTML = '';
          }
        };

        dateEl.addEventListener('change', refreshSlots);
        staffEl.addEventListener('change', refreshSlots);
        svcTypeEl.addEventListener('change', refreshSlots);
        refreshSlots();
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#hc-form');
        if (!form.reportValidity()) return 'keep';
        const v = UI.formValues(form);
        if (editing) {
          await API.patch(`/api/homecare/${existing.id}`, {
            serviceType: v.serviceType,
            serviceId: v.serviceId ? Number(v.serviceId) : null,
            assignedStaffId: v.assignedStaffId ? Number(v.assignedStaffId) : null,
            scheduledDate: v.scheduledDate,
            timeSlot: v.timeSlot || '',
            address: v.address,
            landmark: v.landmark || '',
            notes: v.notes || '',
          });
          UI.ok('Homecare booking updated.');
        } else {
          await API.post('/api/homecare', {
            patientId: v.patientId ? Number(v.patientId) : null,
            patientName: v.patientName,
            contactPhone: v.contactPhone,
            serviceType: v.serviceType,
            serviceId: v.serviceId ? Number(v.serviceId) : null,
            assignedStaffId: v.assignedStaffId ? Number(v.assignedStaffId) : null,
            scheduledDate: v.scheduledDate,
            timeSlot: v.timeSlot || '',
            address: v.address,
            landmark: v.landmark || '',
            notes: v.notes || '',
          });
          UI.ok('Homecare booking created.');
        }
        if (onDone) onDone();
      },
    });
  }

  function openManageModal(row, onDone, { canEdit, canClinical, canBill }) {
    const typeLabel = (metaCache.serviceTypes.find((t) => t.value === row.service_type) || {}).label || row.service_type;
    const isDoctor = APP.user && ['doctor', 'admin', 'owner'].includes(APP.user.role);

    UI.modal({
      title: `Homecare — ${row.hc_no}`,
      size: 'wide',
      body: `
        <div class="grid c2 mb">
          <div>
            <div class="muted small">Patient</div>
            <div><b>${UI.esc(row.patient_name)}</b> ${row.uhid ? `<code>${UI.esc(row.uhid)}</code>` : ''}</div>
            <div class="muted small">${UI.esc(row.contact_phone)}${row.allergies ? ` · <span style="color:var(--danger)">⚠ ${UI.esc(row.allergies)}</span>` : ''}</div>
          </div>
          <div>
            <div class="muted small">Schedule &amp; Assignment</div>
            <div><b>${UI.esc(typeLabel)}</b> · ${UI.badge(UI.titleise(row.status), STATUS_TONE[row.status] || '')}</div>
            <div class="muted small">${UI.esc(UI.date(row.scheduled_date))}${row.time_slot ? ` · ${UI.esc(row.time_slot)}` : ''}
              · ${row.assigned_staff_name ? UI.esc(row.assigned_staff_name) : 'Unassigned'}</div>
          </div>
        </div>
        <div class="mb">
          <div class="muted small">Home address</div>
          <div><b>${UI.esc(row.address)}</b>${row.landmark ? ` <span class="muted">(${UI.esc(row.landmark)})</span>` : ''}</div>
          ${row.notes ? `<div class="muted small mt">Notes: ${UI.esc(row.notes)}</div>` : ''}
          ${row.visit_summary ? `<div class="alert ok mt">Visit summary: ${UI.esc(row.visit_summary)}</div>` : ''}
        </div>
        ${canEdit && row.status !== 'cancelled' ? `
          <div class="card mb"><div class="card-body">
            <div class="row-between" style="flex-wrap:wrap;gap:8px">
              <div class="btn-row">
                <button type="button" class="btn ghost sm" id="hc-m-edit">Edit / Assign</button>
                ${row.status === 'requested' || row.status === 'scheduled'
                  ? '<button type="button" class="btn teal sm" data-st="dispatched">Mark Dispatched</button>' : ''}
                ${row.status === 'dispatched'
                  ? '<button type="button" class="btn sm" data-st="in_progress">Start Visit</button>' : ''}
                ${['scheduled', 'dispatched', 'in_progress'].includes(row.status)
                  ? '<button type="button" class="btn ok sm" data-st="completed">Mark Completed</button>' : ''}
                ${row.status !== 'completed'
                  ? '<button type="button" class="btn ghost sm" id="hc-m-cancel">Cancel Visit</button>' : ''}
              </div>
              <label class="inline-check" style="margin:0">
                <input type="checkbox" id="hc-wa-notify" checked>
                <span class="small">Notify patient on WhatsApp</span>
              </label>
            </div>
          </div></div>` : ''}
        <div class="btn-row">
          ${canClinical && row.patient_id ? '<button type="button" class="btn ghost sm" id="hc-m-vitals">Record Vitals &amp; Summary</button>' : ''}
          ${isDoctor && row.patient_id && window.Prescribe ? '<button type="button" class="btn ghost sm" id="hc-m-rx">℞ Write Prescription</button>' : ''}
          ${canBill && row.status !== 'cancelled' && !row.invoice_id ? '<button type="button" class="btn sm" id="hc-m-bill">Create Bill</button>' : ''}
          ${row.invoice_id ? `<button type="button" class="btn ghost sm" id="hc-m-open-bill">Open Invoice (${UI.esc(row.invoice_no)})</button>` : ''}
        </div>`,
      footer: '<button type="button" class="btn ghost" data-act="__close">Close</button>',
      onMount(modal) {
        const editBtn = modal.querySelector('#hc-m-edit');
        if (editBtn) editBtn.addEventListener('click', () => {
          UI.closeModal();
          openBookingModal(row, onDone);
        });

        modal.querySelectorAll('[data-st]').forEach((btn) => btn.addEventListener('click', async () => {
          const notifyWhatsapp = Boolean(modal.querySelector('#hc-wa-notify')?.checked);
          await API.patch(`/api/homecare/${row.id}`, { status: btn.dataset.st, notifyWhatsapp });
          UI.ok(`Homecare visit marked ${UI.titleise(btn.dataset.st)}.`);
          UI.closeModal();
          if (onDone) onDone();
        }));

        const cancelBtn = modal.querySelector('#hc-m-cancel');
        if (cancelBtn) cancelBtn.addEventListener('click', async () => {
          const reason = await UI.prompt({ title: 'Cancel Homecare visit', label: 'Reason for cancellation', okLabel: 'Cancel visit' });
          if (!reason) return;
          await API.patch(`/api/homecare/${row.id}`, { status: 'cancelled', cancelReason: reason });
          UI.ok('Homecare visit cancelled.');
          UI.closeModal();
          if (onDone) onDone();
        });

        const vitalsBtn = modal.querySelector('#hc-m-vitals');
        if (vitalsBtn) vitalsBtn.addEventListener('click', () => {
          UI.closeModal();
          openVitalsModal(row, onDone);
        });

        const rxBtn = modal.querySelector('#hc-m-rx');
        if (rxBtn) rxBtn.addEventListener('click', () => {
          UI.closeModal();
          const parts = String(row.patient_name || '').split(/\s+/);
          Prescribe.open({
            id: row.patient_id,
            uhid: row.uhid,
            first_name: parts[0] || row.patient_name,
            last_name: parts.slice(1).join(' '),
            age_years: row.age_years,
            gender: row.gender,
            allergies: row.allergies,
          }, { onDone });
        });

        const billBtn = modal.querySelector('#hc-m-bill');
        if (billBtn) billBtn.addEventListener('click', () => {
          UI.closeModal();
          openBillModal(row, onDone);
        });

        const openBillBtn = modal.querySelector('#hc-m-open-bill');
        if (openBillBtn) openBillBtn.addEventListener('click', () => {
          UI.closeModal();
          APP.navigate('billing', { invoiceId: row.invoice_id });
        });
      },
    });
  }

  function openVitalsModal(row, onDone) {
    UI.modal({
      title: `Homecare vitals & visit notes — ${row.hc_no}`,
      body: `<form id="hc-v-form">
        <div class="grid c3">
          ${UI.field({ name: 'bpSystolic', label: 'BP Systolic', type: 'number' })}
          ${UI.field({ name: 'bpDiastolic', label: 'BP Diastolic', type: 'number' })}
          ${UI.field({ name: 'pulse', label: 'Pulse (bpm)', type: 'number' })}
          ${UI.field({ name: 'tempC', label: 'Temp (°C)', type: 'number', step: '0.1' })}
          ${UI.field({ name: 'spo2', label: 'SpO₂ (%)', type: 'number' })}
          ${UI.field({ name: 'bloodSugar', label: 'Blood sugar (mg/dL)', type: 'number', step: '0.1' })}
          ${UI.field({ name: 'weightKg', label: 'Weight (kg)', type: 'number', step: '0.1' })}
          ${UI.field({ name: 'heightCm', label: 'Height (cm)', type: 'number', step: '0.1' })}
          ${UI.field({ name: 'respRate', label: 'Resp rate', type: 'number' })}
        </div>
        ${UI.field({ name: 'visitSummary', label: 'Home visit summary / procedure done', type: 'textarea', rows: 3,
          value: row.visit_summary || '' })}
      </form>`,
      footer: '<button type="button" class="btn ghost" data-act="__close">Cancel</button><button type="button" class="btn" data-act="save">Save</button>',
      async onAction(act, modal) {
        if (act !== 'save') return;
        await API.post(`/api/homecare/${row.id}/vitals`, UI.formValues(modal.querySelector('#hc-v-form')));
        UI.ok('Vitals & visit summary saved.');
        if (onDone) onDone();
      },
    });
  }

  function openBillModal(row, onDone) {
    const services = metaCache.services || [];
    const defaultId = row.service_id || (services[0] ? services[0].id : '');
    UI.modal({
      title: `Bill Homecare — ${row.hc_no}`,
      size: 'narrow',
      body: `<form id="hc-b-form">
        ${UI.field({ name: 'serviceId', label: 'Homecare service', required: true,
          value: defaultId ? String(defaultId) : '',
          options: services.map((s) => ({
            value: String(s.id),
            label: s.price == null ? s.name : `${s.name} — ${UI.money(s.price)}`,
          })) })}
        ${UI.field({ name: 'extraDescription', label: 'Optional travel / extra charge description',
          placeholder: 'e.g. Distance fee / dressing kit' })}
        ${UI.field({ name: 'extraAmount', label: 'Extra charge amount (₹)', type: 'number', min: 0, step: '0.01', value: '0' })}
      </form>`,
      footer: '<button type="button" class="btn ghost" data-act="__close">Cancel</button><button type="button" class="btn" data-act="save">Create Bill</button>',
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#hc-b-form');
        if (!form.reportValidity()) return 'keep';
        const v = UI.formValues(form);
        const out = await API.post(`/api/homecare/${row.id}/bill`, {
          serviceId: Number(v.serviceId),
          extraDescription: v.extraDescription || '',
          extraAmount: Number(v.extraAmount) || 0,
        });
        UI.ok(`Invoice ${out.invoice.invoice_no} created.`);
        if (onDone) onDone();
      },
    });
  }

  function openDoctorScheduleModal(presetDoctorId, onDone) {
    const doctors = (metaCache.staff || []).filter((s) => s.role === 'doctor');
    if (!doctors.length) {
      UI.warn('No active doctors found in Staff & Doctors.');
      return;
    }
    const chosenId = presetDoctorId || (metaCache.homecareDoctors && metaCache.homecareDoctors[0] ? metaCache.homecareDoctors[0].id : doctors[0].id);
    const initial = doctors.find((d) => d.id === chosenId) || doctors[0];

    const winRowHtml = (start = '16:00', end = '18:00') => `
      <div class="hc-win-row" style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
        <input type="time" data-win-start value="${UI.esc(start)}" required style="width:125px">
        <span class="muted">to</span>
        <input type="time" data-win-end value="${UI.esc(end)}" required style="width:125px">
        <button type="button" class="btn ghost sm" data-rm-win title="Remove timing">&times;</button>
      </div>`;

    const weeklyFromDoctor = (doc) => {
      if (doc && Array.isArray(doc.weekly) && doc.weekly.some((arr) => arr.length)) {
        return doc.weekly.map((arr) => arr.map((w) => ({ start: w.start_time, end: w.end_time })));
      }
      const days = Array.isArray(doc && doc.hc_days) && doc.hc_days.length
        ? doc.hc_days
        : [0, 1, 2, 3, 4, 5];
      const st = (doc && (doc.hc_start || doc.homecare_start)) || '16:00';
      const en = (doc && (doc.hc_end || doc.homecare_end)) || '18:00';
      return DAYS.map((x) => (days.includes(x.d) ? [{ start: st, end: en }] : []));
    };

    UI.modal({
      title: 'Assign Homecare Doctor & Per-Day Timings',
      body: `<form id="hc-doc-sched-form">
        ${UI.field({
          name: 'doctorId',
          label: 'Doctor',
          required: true,
          value: String(initial.id),
          options: doctors.map((d) => ({
            value: String(d.id),
            label: `${d.name}${d.qualification ? ' · ' + d.qualification : ''}${d.specialization ? ' (' + d.specialization + ')' : ''}${d.homecare_enabled ? ' ★' : ''}`,
          })),
        })}
        <div id="hc-doc-opd-note" class="alert ok small mb"></div>
        <div class="mb">
          ${UI.checkbox({
            name: 'homecareEnabled',
            label: 'Available for Homecare doctor visits',
            checked: initial.homecare_enabled !== undefined ? Boolean(initial.homecare_enabled) : true,
          })}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:6px">
          <label style="font-weight:600">Weekly timings (add multiple ranges per day, leave empty for weekly off)</label>
          <div class="btn-row">
            <button type="button" class="btn ghost sm" id="hc-preset-sat-off">All except Sat (4–6 PM)</button>
            <button type="button" class="btn ghost sm" id="hc-preset-mon-copy">Copy Monday to Sun–Fri</button>
          </div>
        </div>
        <div id="hc-weekly-grid" style="border:1px solid var(--border);border-radius:8px;overflow:hidden">
          ${DAYS.map((x) => `
            <div data-day-row="${x.d}" style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding:8px 12px;border-bottom:1px solid var(--border)">
              <div style="min-width:56px;font-weight:600;padding-top:6px">${x.short}</div>
              <div data-win-list="${x.d}" style="flex:1"></div>
              <div>
                <button type="button" class="btn ghost sm" data-add-win="${x.d}">+ Add timing</button>
              </div>
            </div>`).join('')}
        </div>
        <div class="mt">
          ${UI.checkbox({
            name: 'capOpdBeforeHomecare',
            label: 'Also cap future clinic OPD availability before earliest Homecare start time',
            checked: false,
          })}
        </div>
        <div id="hc-sched-err" class="mt"></div>
      </form>`,
      footer: `<button type="button" class="btn ghost" data-act="__close">Cancel</button>
               <button type="button" class="btn" data-act="save">Save Homecare schedule</button>`,
      onMount(modal) {
        const docSel = modal.querySelector('[name=doctorId]');
        const enabledEl = modal.querySelector('[name=homecareEnabled]');
        const opdNote = modal.querySelector('#hc-doc-opd-note');
        const grid = modal.querySelector('#hc-weekly-grid');

        const renderDay = (wd, list) => {
          const host = grid.querySelector(`[data-win-list="${wd}"]`);
          if (!list || !list.length) {
            host.innerHTML = `<span class="muted small" style="display:inline-block;padding-top:6px">Off (no Homecare visits)</span>`;
          } else {
            host.innerHTML = list.map((w) => winRowHtml(w.start, w.end)).join('');
          }
        };

        const readDay = (wd) => [...grid.querySelectorAll(`[data-win-list="${wd}"] .hc-win-row`)].map((r) => ({
          start: r.querySelector('[data-win-start]').value,
          end: r.querySelector('[data-win-end]').value,
        }));

        const syncFromDoctor = (doc) => {
          if (!doc) return;
          enabledEl.checked = doc.homecare_enabled ? true : (presetDoctorId === null && doc.id === initial.id ? true : Boolean(doc.homecare_enabled));
          const wk = weeklyFromDoctor(doc);
          DAYS.forEach((x) => renderDay(x.d, wk[x.d]));
          opdNote.innerHTML = `<b>Clinic OPD (preserved):</b> ${UI.esc(doc.opd_summary || 'No fixed OPD set')} · Dept: <b>${UI.esc(doc.dept_name || '—')}</b>`;
        };

        grid.addEventListener('click', (e) => {
          const addBtn = e.target.closest('[data-add-win]');
          if (addBtn) {
            const wd = Number(addBtn.dataset.addWin);
            const cur = readDay(wd);
            cur.push(cur.length === 0 ? { start: '16:00', end: '18:00' } : { start: '10:00', end: '12:00' });
            renderDay(wd, cur);
            return;
          }
          const rmBtn = e.target.closest('[data-rm-win]');
          if (rmBtn) {
            const host = rmBtn.closest('[data-win-list]');
            const wd = Number(host.dataset.winList);
            rmBtn.closest('.hc-win-row').remove();
            renderDay(wd, readDay(wd));
          }
        });

        modal.querySelector('#hc-preset-sat-off').addEventListener('click', () => {
          DAYS.forEach((x) => renderDay(x.d, x.d === 6 ? [] : [{ start: '16:00', end: '18:00' }]));
        });

        modal.querySelector('#hc-preset-mon-copy').addEventListener('click', () => {
          const mon = readDay(1);
          [0, 2, 3, 4, 5].forEach((wd) => renderDay(wd, mon.map((w) => ({ ...w }))));
        });

        docSel.addEventListener('change', () => {
          const d = doctors.find((x) => String(x.id) === docSel.value);
          syncFromDoctor(d);
        });

        syncFromDoctor(initial);
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const errHost = modal.querySelector('#hc-sched-err');
        errHost.innerHTML = '';
        const form = modal.querySelector('#hc-doc-sched-form');
        if (!form.reportValidity()) return 'keep';
        const docId = Number(modal.querySelector('[name=doctorId]').value);
        const windows = [];
        for (let wd = 0; wd <= 6; wd += 1) {
          modal.querySelectorAll(`[data-win-list="${wd}"] .hc-win-row`).forEach((r) => {
            windows.push({
              weekday: wd,
              start_time: r.querySelector('[data-win-start]').value,
              end_time: r.querySelector('[data-win-end]').value,
            });
          });
        }
        try {
          await API.put(`/api/homecare/doctors/${docId}/schedule`, {
            homecareEnabled: modal.querySelector('[name=homecareEnabled]').checked,
            windows,
            capOpdBeforeHomecare: modal.querySelector('[name=capOpdBeforeHomecare]').checked,
          });
        } catch (err) {
          errHost.innerHTML = `<div class="alert danger small">${UI.esc(err.message)}</div>`;
          return 'keep';
        }
        UI.ok('Homecare doctor & per-day timings saved.');
        if (onDone) await onDone();
      },
    });
  }
})();
