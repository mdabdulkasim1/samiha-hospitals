/* Enquiry desk — the first box of the workflow, whatever channel it came from. */
(function () {
  'use strict';

  const SOURCE_LABELS = {
    whatsapp: 'WhatsApp',
    walk_in: 'Walk-in',
    phone: 'Phone',
    web: 'Website',
    referral: 'Referral',
    camp: 'Health Camp',
  };
  const sourceLabel = (s) => SOURCE_LABELS[s] || UI.titleise(s);

  APP.register('enquiries', {
    title: 'Enquiries',
    subtitle: 'Walk-in, phone, WhatsApp and web enquiries',

    async render(el, params) {
      APP.actions([{ id: 'new', label: '+ Log enquiry', kind: '', onClick: openNew }]);

      const [stats] = await Promise.all([API.get('/api/enquiries/stats')]);
      const byStatus = Object.fromEntries(stats.byStatus.map((r) => [r.status, r.c]));
      const bySource = Object.fromEntries(stats.bySource.map((r) => [r.source, r.c]));

      el.innerHTML = `
        <div class="grid c4 mb">
          <div class="stat crimson"><div class="label">Open</div><div class="value">${UI.num(byStatus.new || 0)}</div>
            <div class="foot">${UI.num(byStatus.contacted || 0)} contacted</div></div>
          <div class="stat ok"><div class="label">Converted</div><div class="value">${UI.num(byStatus.converted || 0)}</div>
            <div class="foot">Turned into appointments</div></div>
          <div class="stat teal"><div class="label">Via WhatsApp</div><div class="value">${UI.num(bySource.whatsapp || 0)}</div>
            <div class="foot">Self-service channel</div></div>
          <div class="stat orange"><div class="label">Follow-ups due</div><div class="value">${UI.num(stats.dueFollowUps)}</div>
            <div class="foot">Call these back</div></div>
        </div>

        <div class="card"><div class="card-body tight" id="elist">${UI.loading()}</div></div>`;

      const host = el.querySelector('#elist');
      let statusVal = params.status || '';
      let sourceVal = params.source || '';
      const enqDr = UI.dateRangeFilter({
        id: 'e-date',
        initialFrom: params.from || params.date || '',
        initialTo: params.to || params.date || '',
        initialPreset: params.preset || '',
        defaultToday: true,
        onChange: () => load(),
      });

      const renderFilters = () => `
        ${enqDr.render()}
        <div class="dt-filter-item">
          <select id="f-status" class="dt-filter" title="Filter by Status" aria-label="Filter by Status">
            <option value="">All statuses</option>
            ${['new', 'contacted', 'converted', 'closed', 'lost'].map((s) =>
              `<option value="${s}"${statusVal === s ? ' selected' : ''}>${UI.titleise(s)}</option>`).join('')}
          </select>
        </div>
        <div class="dt-filter-item">
          <select id="f-source" class="dt-filter" title="Filter by Source" aria-label="Filter by Source">
            <option value="">All sources</option>
            ${['whatsapp', 'walk_in', 'phone', 'web', 'referral', 'camp'].map((s) =>
              `<option value="${s}"${sourceVal === s ? ' selected' : ''}>${UI.esc(sourceLabel(s))}</option>`).join('')}
          </select>
        </div>`;

      const load = async () => {
        host.innerHTML = UI.loading();
        const d = enqDr.get();
        const res = await API.get('/api/enquiries' + API.qs({
          from: d.from,
          to: d.to,
          status: statusVal,
          source: sourceVal,
          limit: 500,
        }));
        host.innerHTML = UI.table([
          { label: 'Ref', render: (e) => `<code>${UI.esc(e.ref_no)}</code>` },
          { label: 'Source', filterable: false, render: (e) => UI.badge(sourceLabel(e.source), e.source === 'whatsapp' ? 'wa' : 'info') },
          { label: 'Name', render: (e) => `<b>${UI.esc(e.name)}</b>` +
            (e.uhid ? `<div class="muted small">${UI.esc(e.uhid)}</div>` : '') },
          { label: 'Patient', render: (e) => e.patient_stage === 'enquiry'
            ? UI.badge('Enquiry', 'orange')
            : e.patient_stage === 'registered' ? UI.badge('Registered', 'ok') : '—' },
          { label: 'Phone', render: (e) => UI.esc(e.phone || '—') },
          { label: 'Service', render: (e) => UI.esc(e.subject || e.notes || '—') },
          { label: 'Status', filterable: false, render: (e) => UI.statusBadge(e.status) },
          { label: 'Appointment', render: (e) => e.appt_no ? UI.badge(e.appt_no, 'ok') : '—' },
          { label: 'Logged', render: (e) => UI.esc(UI.ago(e.created_at)) },
        ], res.rows, {
          emptyText: 'No enquiries match this filter.',
          prependFilters: renderFilters(),
          keepBar: true,
        });
        UI.bindRows(host, res.rows, openDetail);
      };

      enqDr.bind(host);
      host.addEventListener('change', (e) => {
        if (e.target.id === 'f-status') {
          statusVal = e.target.value;
          load();
        } else if (e.target.id === 'f-source') {
          sourceVal = e.target.value;
          load();
        }
      });

      await load();
    },
  });

  async function openNew() {
    const services = await API.get('/api/masters/services').catch(() => []);
    const showPrices = APP.seesPrices();
    const serviceOptions = [
      { value: '', label: 'Select service…' },
      ...(services || []).map((s) => ({
        value: s.name,
        label: showPrices && Number(s.price) > 0 ? `${s.name} (${UI.money(s.price)})` : s.name,
      })),
      { value: '__other__', label: 'Others' },
    ];

    UI.modal({
      title: 'Log an enquiry',
      body: `<form id="enq-form">
        <div class="grid c2">
          ${UI.field({ name: 'source', label: 'Source', required: true,
            options: [{ value: 'walk_in', label: 'Walk-in' }, { value: 'phone', label: 'Phone' },
                      { value: 'whatsapp', label: 'WhatsApp' }, { value: 'web', label: 'Website' },
                      { value: 'referral', label: 'Referral' }, { value: 'camp', label: 'Health Camp' }] })}
          ${UI.field({ name: 'name', label: 'Caller / patient name', required: true })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'phone', label: 'Phone' })}
          ${UI.field({ name: 'followUpAt', label: 'Follow up on', type: 'datetime-local' })}
        </div>
        ${UI.field({ name: 'serviceChoice', label: 'Service (from Service List)', options: serviceOptions })}
        <div id="enq-subject-other" hidden>
          ${UI.field({ name: 'subjectManual', label: 'Other service (manual)', placeholder: 'Enter service or enquiry details…', disabled: true })}
        </div>
        ${UI.field({ name: 'notes', label: 'Notes', type: 'textarea' })}
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Log enquiry</button>`,
      onMount(modal) {
        const sel = modal.querySelector('[name=serviceChoice]');
        const otherWrap = modal.querySelector('#enq-subject-other');
        const manualInput = modal.querySelector('[name=subjectManual]');
        const toggleManual = () => {
          const isOther = sel.value === '__other__';
          otherWrap.hidden = !isOther;
          manualInput.disabled = !isOther;
          manualInput.required = isOther;
          if (isOther) manualInput.focus();
          else manualInput.value = '';
        };
        sel.addEventListener('change', toggleManual);
        toggleManual();
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#enq-form');
        if (!form.reportValidity()) return 'keep';
        const raw = UI.formValues(form);
        let subject;
        if (raw.serviceChoice === '__other__') {
          subject = (raw.subjectManual || '').trim();
          if (!subject) {
            UI.err('Please enter the service.');
            modal.querySelector('[name=subjectManual]')?.focus();
            return 'keep';
          }
        } else if (raw.serviceChoice) {
          subject = raw.serviceChoice;
        }
        const values = {
          source: raw.source,
          name: raw.name,
          ...(raw.phone ? { phone: raw.phone } : {}),
          ...(raw.followUpAt ? { followUpAt: raw.followUpAt.replace('T', ' ') + ':00' } : {}),
          ...(subject ? { subject } : {}),
          ...(raw.notes ? { notes: raw.notes } : {}),
        };
        const e = await API.post('/api/enquiries', values);
        UI.ok(`Enquiry ${e.ref_no} logged.` + (e.patient
          ? ` ${e.patientStage === 'enquiry' ? 'Opened' : 'Linked to'} patient file ${e.patient.uhid}.` : ''));
        APP.reload();
      },
    });
  }

  function openDetail(e) {
    UI.modal({
      title: `${e.ref_no} — ${e.name}`,
      body: `
        <dl class="kv mb">
          <dt>Source</dt><dd>${UI.badge(sourceLabel(e.source), e.source === 'whatsapp' ? 'wa' : 'info')}</dd>
          <dt>Phone</dt><dd>${UI.esc(e.phone || '—')}</dd>
          <dt>Service</dt><dd>${UI.esc(e.subject || '—')}</dd>
          <dt>Notes</dt><dd>${UI.esc(e.notes || '—')}</dd>
          <dt>Logged</dt><dd>${UI.esc(UI.dateTime(e.created_at))}</dd>
          ${e.uhid ? `<dt>Patient file</dt><dd>${UI.esc(e.uhid)} ${e.patient_stage === 'enquiry'
            ? UI.badge('Enquiry', 'orange') : UI.badge('Registered', 'ok')}</dd>` : ''}
          ${e.appt_no ? `<dt>Appointment</dt><dd>${UI.esc(e.appt_no)}</dd>` : ''}
        </dl>
        <form id="enq-update">
          <div class="grid c2">
            ${UI.field({ name: 'status', label: 'Status', value: e.status,
              options: ['new','contacted','converted','closed','lost'].map((s) => ({ value: s, label: UI.titleise(s) })) })}
            ${UI.field({ name: 'followUpAt', label: 'Follow up on', type: 'datetime-local' })}
          </div>
          ${UI.field({ name: 'notes', label: 'Add to notes', type: 'textarea', value: e.notes || '' })}
        </form>`,
      footer: `<button class="btn ghost" data-act="__close">Close</button>
               ${e.patient_id ? '<button class="btn ghost" data-act="open">Open patient file</button>' : ''}
               ${e.patient_stage === 'enquiry' && APP.can(['reception'])
                 ? '<button class="btn" data-act="register">Register patient</button>' : ''}
               ${e.status !== 'converted' ? '<button class="btn teal" data-act="book">Book appointment</button>' : ''}
               <button class="btn" data-act="save">Save</button>`,
      async onAction(act, modal) {
        if (act === 'open') {
          UI.closeAllModals();
          return APP.navigate('patients', { id: e.patient_id });
        }
        if (act === 'register') {
          UI.closeAllModals();
          return APP.navigate('patients', { id: e.patient_id, register: '1' });
        }
        if (act === 'book') {
          UI.closeAllModals();
          return APP.navigate('appointments', { enquiryId: e.id, name: e.name, phone: e.phone || '' });
        }
        if (act !== 'save') return;
        const values = UI.formValues(modal.querySelector('#enq-update'));
        if (values.followUpAt) values.followUpAt = values.followUpAt.replace('T', ' ') + ':00';
        await API.patch(`/api/enquiries/${e.id}`, values);
        UI.ok('Enquiry updated.');
        APP.reload();
      },
    });
  }
})();
