/* Diagnostics desk: order → sample → process → result → verify → report. */
(function () {
  'use strict';

  APP.register('lab', {
    title: 'Diagnostics',
    subtitle: 'Laboratory and radiology workflow',

    async render(el, params) {
      const todayStr = UI.today();
      const res = await API.get('/api/lab/orders' + API.qs({
        status: params.status,
        visitId: params.visitId,
        from: params.from || params.date || todayStr,
        to: params.to || params.date || todayStr,
      }));
      const c = res.counts;

      el.innerHTML = `
        <div class="grid c4 mb">
          <div class="stat ${c.awaiting_payment ? 'orange' : 'crimson'}">
            <div class="label">${c.awaiting_payment ? 'Waiting at the counter' : 'Awaiting sample'}</div>
            <div class="value">${UI.num(c.awaiting_payment ? c.awaiting_payment : (c.ordered || 0))}</div>
            <div class="foot">${c.awaiting_payment
          ? 'Ordered, not yet paid for'
          : 'Collect and label'}</div></div>
          <div class="stat orange"><div class="label">In process</div>
            <div class="value">${UI.num((c.sample_collected || 0) + (c.in_process || 0))}</div><div class="foot">On the analyser</div></div>
          <div class="stat teal"><div class="label">Awaiting verification</div><div class="value">${UI.num(c.result_entered || 0)}</div>
            <div class="foot">Results entered, not released</div></div>
          <div class="stat ok"><div class="label">Reported</div><div class="value">${UI.num(c.reported || 0)}</div>
            <div class="foot">Released to the patient</div></div>
        </div>

        <div class="tabs" id="l-tabs">
          <button class="active" data-tab="orders">Orders</button>
          ${APP.can(['lab', 'nurse', 'doctor'])
          ? '<button data-tab="record">Record tests done</button>' : ''}
          ${APP.can(['lab']) ? '<button data-tab="reports">Reports</button>' : ''}
        </div>
        <div id="l-body">
          <div class="card"><div class="card-body tight" id="lo-list"></div></div>
          <div id="lo-held"></div>
        </div>`;

      const body = el.querySelector('#l-body');
      const ordersHtml = body.innerHTML;
      let statusVal = params.status || '';
      let ordersRes = res;
      const orderDr = UI.dateRangeFilter({
        id: 'lo-date',
        initialFrom: params.from || params.date || '',
        initialTo: params.to || params.date || '',
        initialPreset: params.preset || '',
        defaultToday: true,
        onChange: () => reloadOrders(),
      });

      const reloadOrders = async () => {
        const listHost = body.querySelector('#lo-list');
        if (!listHost) return;
        const d = orderDr.get();
        listHost.innerHTML = UI.loading();
        ordersRes = await API.get('/api/lab/orders' + API.qs({
          status: statusVal,
          visitId: params.visitId,
          from: d.from,
          to: d.to,
        }));
        drawOrders(listHost);
      };

      /*
       * The bench's list is what has been paid for. What has not appears
       * below it as a count and a set of names, greyed and unopenable: the
       * technician should know work is coming — a STAT sample may need a tube
       * ready — without being able to start it before the counter has been
       * paid. Clicking one says where it is, rather than doing nothing.
       */
      const renderOrdersFilters = () => `
        ${orderDr.render()}
        <div class="dt-filter-item">
          <select id="l-status" class="dt-filter" title="Filter by Status" aria-label="Filter by Status">
            <option value="">All statuses</option>
            ${['ordered', 'sample_collected', 'in_process', 'result_entered', 'reported', 'cancelled'].map((s) =>
              `<option value="${s}"${statusVal === s ? ' selected' : ''}>${UI.titleise(s)}</option>`).join('')}
          </select>
        </div>`;

      const drawOrders = (into) => {
        const waiting = ordersRes.rows.filter((o) => !o.released);
        const work = ordersRes.rows.filter((o) => o.released);
        into.innerHTML = UI.table([
          {
            label: 'Order', render: (o) => `<code>${UI.esc(o.order_no)}</code>` +
              (o.priority && o.priority !== 'routine' ? ' ' + UI.badge(o.priority.toUpperCase(), o.priority === 'stat' ? 'danger' : 'warn') : '')
          },
          { label: 'Patient', render: (o) => `<b>${UI.esc(o.patient_name)}</b><div class="muted small">${UI.esc(o.uhid)} · ${UI.esc(o.age_years || '—')}${UI.esc((o.gender || '').charAt(0).toUpperCase())}</div>` },
          { label: 'Source', render: (o) => UI.esc(o.ip_no || o.visit_no || '—') },
          { label: 'Tests', render: (o) => `<div class="small">${UI.esc(o.tests || '')}</div>` },
          {
            label: 'Ordered by', render: (o) => o.doctor_code
              ? `<code>${UI.esc(o.doctor_code)}</code><div class="muted small">${UI.esc(o.doctor_name || '')}</div>`
              : (o.doctor_name ? UI.esc(o.doctor_name)
                : `<span class="muted">${UI.esc(o.referral || '—')}</span>`)
          },
          { label: 'Status', filterable: false, render: (o) => UI.statusBadge(o.status || 'ordered') },
          { label: 'Ordered', render: (o) => UI.esc(UI.ago(o.ordered_at)) },
          ...(APP.seesPrices() ? [{ label: 'Amount', num: true, render: (o) => UI.money(o.total_price) }] : []),
        ], work, {
          emptyText: 'Nothing paid for is waiting to be run.',
          prependFilters: renderOrdersFilters(),
          keepBar: true,
        });
        UI.bindRows(into, work, (o) => openOrder(o.id));

        const heldHost = body.querySelector('#lo-held');
        if (!heldHost) return;
        if (!waiting.length) { heldHost.innerHTML = ''; return; }
        heldHost.innerHTML = `
          <div class="card">
          <div class="card-head"><h3>At the cash counter</h3>
            <span class="muted small">${UI.num(waiting.length)} order(s) ordered and not yet paid —
              sample collection &amp; processing allowed; report printing locked until paid</span></div>
          <div class="card-body tight">${UI.table([
          {
            label: 'Order', render: (o) => `<code>${UI.esc(o.order_no)}</code>` +
              (o.priority && o.priority !== 'routine'
                ? ' ' + UI.badge(o.priority.toUpperCase(), o.priority === 'stat' ? 'danger' : 'warn') : '')
          },
          {
            label: 'Patient', render: (o) => `<b>${UI.esc(o.patient_name)}</b>` +
              `<div class="muted small">${UI.esc(o.uhid)}</div>`
          },
          { label: 'Tests', render: (o) => `<div class="small">${UI.esc(o.tests || '')}</div>` },
          { label: 'Ordered by', render: (o) => UI.esc(o.doctor_code || o.doctor_name || o.referral || '—') },
          { label: 'Status', render: (o) => UI.statusBadge(o.status || 'ordered') },
          { label: 'Ordered', render: (o) => UI.esc(UI.ago(o.ordered_at)) },
          { label: 'Payment', render: () => UI.badge('Awaiting payment', 'warn') },
        ], waiting, {})}</div></div>`;
        UI.bindRows(heldHost, waiting, (o) => openOrder(o.id));
      };

      const showOrders = () => {
        body.innerHTML = ordersHtml;
        const listHost = body.querySelector('#lo-list');
        orderDr.bind(listHost);
        listHost.addEventListener('change', async (e) => {
          if (e.target.id !== 'l-status') return;
          statusVal = e.target.value;
          reloadOrders();
        });
        drawOrders(listHost);
      };

      el.querySelectorAll('#l-tabs button').forEach((b) => b.addEventListener('click', () => {
        el.querySelectorAll('#l-tabs button').forEach((x) => x.classList.toggle('active', x === b));
        if (b.dataset.tab === 'record') return renderRecord(body);
        if (b.dataset.tab === 'reports') return renderReports(body);
        return showOrders();
      }));

      showOrders();
    },
  });

  // ---------------------------------------------------------- every report
  /**
   * Every report the laboratory has issued, in one place, with the print
   * button beside it.
   *
   * Until now a report could only be printed from inside the order that
   * produced it, which is fine on the day and useless a week later — a patient
   * comes back to the counter for a copy and the technician has to remember
   * which order it was. So: the whole run of them, newest first, found by the
   * patient's name, their register number or the order number.
   *
   * The bench's, and the administrator's through it. Not the front desk's:
   * handing a result over is a clinical act, and the person doing it should be
   * the one who can read it.
   */
  async function renderReports(host) {
    const reportDr = UI.dateRangeFilter({
      id: 'rp-date',
      defaultToday: true,
      onChange: () => {
        const slot = host.querySelector('#rp-date-slot');
        if (slot) slot.innerHTML = reportDr.render();
        load();
      },
    });
    host.innerHTML = `
      <div class="search-row">
        <input type="search" id="rp-q" autocomplete="off"
               placeholder="Patient, register number or order number">
        <div id="rp-date-slot">${reportDr.render()}</div>
      </div>
      <div class="alert info">Reports already verified and released. Printing one issues the
        patient's copy — it carries every parameter with its reference range, the result as it
        was entered, and the space for the laboratory's stamp.</div>
      <div class="card"><div class="card-body tight" id="rp-list">${UI.loading()}</div></div>`;

    const listHost = host.querySelector('#rp-list');
    const input = host.querySelector('#rp-q');
    reportDr.bind(host);

    const load = async () => {
      listHost.innerHTML = UI.loading();
      const d = reportDr.get();
      // Searched in the query, not here: a copy of a report from last year has
      // to be findable, and it is long out of any recent window.
      const res = await API.get('/api/lab/orders'
        + API.qs({ status: 'reported', q: input.value.trim(), from: d.from, to: d.to }));
      const rows = res.rows || [];
      const term = input.value.trim();

      listHost.innerHTML = UI.table([
        { label: 'Order', render: (o) => `<code>${UI.esc(o.order_no)}</code>` },
        {
          label: 'Patient', render: (o) => `<b>${UI.esc(o.patient_name)}</b>` +
            `<div class="muted small">${UI.esc(o.uhid)} · ${UI.esc(o.age_years || '—')}${UI.esc((o.gender || '').charAt(0).toUpperCase())}</div>`
        },
        { label: 'Tests', render: (o) => `<div class="small">${UI.esc(o.tests || '')}</div>` },
        { label: 'Referred by', render: (o) => UI.esc(o.doctor_name || o.referral || '—') },
        { label: 'Reported', render: (o) => UI.esc(UI.dateTime(o.reported_at || o.ordered_at)) },
        {
          label: '', render: (o) => (o.paid
            ? `<div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn ghost sm" data-print="${o.id}">Print report</button>
            <button class="btn ghost sm" data-pdf="${o.id}">Print PDF</button>
            <button class="btn teal sm" data-wa="${o.id}">WhatsApp</button>
          </div>`
            : UI.badge('Awaiting payment', 'warn'))
        },
      ], rows, {
        emptyText: term
          ? 'No released report matches that.'
          : 'No reports have been released yet.'
      });

      /*
       * The click has to open the window itself. A browser only allows a print
       * window from a real click, and an await in between loses that
       * permission — so the window is claimed here and handed over.
       */
      if (!listHost._labPrintBound) {
        listHost._labPrintBound = true;
        listHost._labRows = rows;
        listHost.addEventListener('click', (e) => {
          const b = e.target.closest('[data-print]');
          if (b) {
            e.stopPropagation();
            const row = (listHost._labRows || []).find((r) => r.id === Number(b.dataset.print));
            if (!row || !row.paid) return UI.warn('Payment is required at the cash counter before printing the report.');
            APP.printLabReport(Number(b.dataset.print), UI.openPrintWindow());
            return;
          }
          const pdfBtn = e.target.closest('[data-pdf]');
          if (pdfBtn) {
            e.stopPropagation();
            const row = (listHost._labRows || []).find((r) => r.id === Number(pdfBtn.dataset.pdf));
            if (!row || !row.paid) return UI.warn('Payment is required at the cash counter before printing the report PDF.');
            openReportPdf(Number(pdfBtn.dataset.pdf));
            return;
          }
          const waBtn = e.target.closest('[data-wa]');
          if (waBtn) {
            e.stopPropagation();
            const row = (listHost._labRows || []).find((r) => r.id === Number(waBtn.dataset.wa));
            if (!row || !row.paid) return UI.warn('Payment is required at the cash counter before sending the report on WhatsApp.');
            deliverReport(row).catch((err) => UI.err(err.message));
          }
        });
      } else {
        listHost._labRows = rows;
      }
      // The row itself still opens the order, for anyone wanting the detail.
      UI.bindRows(listHost, rows, (o) => openOrder(o.id));
    };

    let t;
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 220); });
    await load();
  }

  // ------------------------------------------------------ recording the work
  /**
   * The technician's own board: every test the department does, as a button.
   *
   * A lab records what it ran, and the way to record it is to press it. What
   * is deliberately not on these buttons is the rate — the technician is not
   * pricing anything and the patient may be standing at the bench, so the
   * money belongs on the cashier's screen and nowhere near this one.
   *
   * A test the clinic has not priced yet still appears: the work happened and
   * the record should say so. It simply will not reach the bill until somebody
   * gives it a rate, which the screen says out loud rather than leaving the
   * counter to discover.
   */
  async function renderRecord(body) {
    body.innerHTML = UI.loading();

    let tests;
    try { tests = await API.get('/api/masters/lab-tests'); }
    catch (err) { body.innerHTML = `<div class="alert warn">${UI.esc(err.message)}</div>`; return; }

    // Grouped the way the department works rather than alphabetically: the
    // bench first, then the couch, then the scanner.
    const ORDER = ['Health packages', 'Haematology', 'Clinical Biochemistry', 'Serology & Immunology',
      'Microbiology & Cultures', 'Molecular Biology', 'Clinical Pathology', 'Blood tests',
      'Urine & stool', 'Histopathology & cytology', 'X-ray', 'Ultrasound & Doppler', 'ECG & heart'];
    const groups = [];
    for (const t of tests) {
      const label = t.bill_group || 'Other';
      let g = groups.find((x) => x.group === label);
      if (!g) groups.push((g = { group: label, items: [] }));
      g.items.push(t);
    }
    const rank = (name) => { const i = ORDER.indexOf(name); return i === -1 ? ORDER.length : i; };
    groups.sort((a, b) => rank(a.group) - rank(b.group) || a.group.localeCompare(b.group));

    const picked = [];
    let patient = null;
    let open = groups.length ? groups[0].group : null;
    let query = '';
    let holds = [];

    body.innerHTML = `
      <div class="grid" style="grid-template-columns:minmax(0,3fr) minmax(0,2fr);align-items:start">
        <div>
          <div class="card">
            <div class="card-head"><h3>What did you run?</h3>
              <span class="muted small">Press a test to add it — press again for another</span>
              <span id="lr-hold-badge"></span></div>
            <div class="card-body">
              ${groups.length ? `<div class="search-row mb">
                <input type="search" id="lr-test-q" placeholder="Search test by name, code, sample or category…" autocomplete="off">
              </div>` : ''}
              <div id="lr-board"></div>
            </div>
          </div>
          <div id="lr-holds" class="mt"></div>
        </div>
        <div>
          <div class="card"><div class="card-head"><h3>This order</h3>
              <button class="btn ghost sm" id="lr-clear">Clear</button></div>
            <div class="card-body tight" id="lr-picked"></div>
            <div class="card-body">
              <div id="lr-who"></div>
              ${UI.field({
      name: 'priority', label: 'Priority', value: 'routine',
      options: [{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent' },
      { value: 'stat', label: 'STAT' }]
    })}
              ${UI.field({
      name: 'clinicalNotes', label: 'Note', rows: 2,
      placeholder: 'Fasting sample, repeat, sample haemolysed…'
    })}
              <div class="grid c2 mt">
                <button class="btn ghost block" type="button" id="lr-hold" disabled>Hold</button>
                <button class="btn block" type="button" id="lr-save" disabled>Record these tests</button>
              </div>
              <div id="lr-out"></div>
            </div>
          </div>
        </div>
      </div>`;

    // ---- the board
    const paintBoard = () => {
      const q = query.trim().toLowerCase();
      const g = groups.find((x) => x.group === open) || groups[0];
      const list = q
        ? tests.filter((t) =>
          `${t.name || ''} ${t.code || ''} ${t.sample_type || ''} ${t.bill_group || ''} ${t.sub_group || ''}`
            .toLowerCase().includes(q))
        : (g ? g.items : []);

      const renderItemGrid = (items) => `<div class="item-grid">
        ${items.map((t) => {
          const priceTxt = APP.seesPrices()
            ? (Number(t.price) > 0 ? `<b>${UI.money(t.price)}</b>` : 'no rate set')
            : '';
          return `<button type="button" class="item-btn" data-test="${t.id}">
            <span class="item-name">${UI.esc(t.name)}</span>
            <span class="item-rate">${q && t.sub_group ? `${UI.esc(t.sub_group)} · ` : ''}${UI.esc(t.sample_type || UI.titleise(t.category))}${priceTxt ? ` · ${priceTxt}` : ''}</span>
          </button>`;
        }).join('')}
      </div>`;

      const renderList = (items) => {
        if (!items.length) return UI.empty(`No tests match "${query.trim()}".`, '🔍');
        const subMap = new Map();
        for (const t of items) {
          const key = q ? (t.bill_group || 'Other') : (t.sub_group || t.bill_group || 'Other');
          if (!subMap.has(key)) subMap.set(key, []);
          subMap.get(key).push(t);
        }
        const entries = [...subMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        if (entries.length === 1 && !q) return renderItemGrid(items);
        return entries.map(([label, subItems]) => `
          <div style="margin-bottom:0.9rem">
            <div style="font-size:0.8rem;font-weight:700;color:#176B7C;letter-spacing:0.3px;text-transform:uppercase;margin:0.35rem 0 0.4rem;border-bottom:1px solid #E2ECEF;padding-bottom:0.2rem">
              ${UI.esc(label)} <span class="muted" style="font-weight:500">(${subItems.length})</span>
            </div>
            ${renderItemGrid(subItems)}
          </div>`).join('');
      };

      body.querySelector('#lr-board').innerHTML = groups.length ? `
        <div class="chip-row mb">
          ${groups.map((x) => `<button type="button" class="chip${!q && x.group === open ? ' on' : ''}"
            data-group="${UI.esc(x.group)}">${UI.esc(x.group)}
            <span class="chip-n">${UI.num(x.items.length)}</span></button>`).join('')}
        </div>
        ${q ? `<div class="muted small mb">${UI.num(list.length)} matching test(s) across all categories</div>` : ''}
        ${renderList(list)}`
        : UI.empty('No diagnostics are set up yet.', '🧪');

      body.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => {
        open = b.dataset.group;
        query = '';
        const qInput = body.querySelector('#lr-test-q');
        if (qInput) qInput.value = '';
        paintBoard();
      }));
      body.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => {
        const t = tests.find((x) => x.id === Number(b.dataset.test));
        if (t && !picked.some((p) => p.id === t.id)) picked.push(t);
        paintPicked();
      }));
    };

    const testSearch = body.querySelector('#lr-test-q');
    if (testSearch) {
      testSearch.addEventListener('input', () => {
        query = testSearch.value;
        paintBoard();
      });
    }

    // ---- what has been picked
    const paintPicked = () => {
      const showPrice = APP.seesPrices();
      const total = UI.round2(picked.reduce((sum, t) => sum + (Number(t.price) || 0), 0));
      const host = body.querySelector('#lr-picked');
      if (!picked.length) {
        host.innerHTML = UI.empty('Nothing picked yet.');
      } else {
        host.innerHTML = `
          <table style="width:100%;table-layout:fixed;border-collapse:collapse">
            <thead>
              <tr style="border-bottom:1px solid var(--line);background:#f8fafc">
                <th style="text-align:left;padding:8px 12px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.4px">Test</th>
                <th style="width:${showPrice ? '132px' : '46px'};text-align:right;padding:8px 12px;font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.4px">${showPrice ? 'Price' : ''}</th>
              </tr>
            </thead>
            <tbody>
              ${picked.map((t, i) => `
                <tr style="border-bottom:1px solid var(--line)">
                  <td style="padding:10px 12px;white-space:normal;word-break:break-word;vertical-align:middle">
                    <b>${UI.esc(t.name)}</b>
                    ${showPrice && !t.price ? '<div class="muted small">no rate set — will not reach the bill</div>' : ''}
                  </td>
                  <td style="width:${showPrice ? '132px' : '46px'};padding:10px 12px;text-align:right;white-space:nowrap;vertical-align:middle">
                    ${showPrice ? `<b style="margin-right:8px">${Number(t.price) > 0 ? UI.money(t.price) : '<span class="muted">—</span>'}</b>` : ''}
                    <button type="button" class="btn ghost sm" data-rm="${i}" title="Remove" style="padding:2px 8px">×</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
          ${showPrice ? `
            <div class="row-between" style="padding:10px 12px;background:#f8fafc;font-size:15px">
              <span><b>Total</b> <span class="muted small">(${UI.num(picked.length)} test${picked.length === 1 ? '' : 's'})</span></span>
              <b>${UI.money(total)}</b>
            </div>` : ''}`;
      }

      body.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
        picked.splice(Number(b.dataset.rm), 1);
        paintPicked();
      }));
      body.querySelector('#lr-save').disabled = !(picked.length && patient);
      const holdBtn = body.querySelector('#lr-hold');
      if (holdBtn) holdBtn.disabled = !picked.length;
    };

    const drawHolds = () => {
      const badge = body.querySelector('#lr-hold-badge');
      const host = body.querySelector('#lr-holds');
      if (badge) badge.innerHTML = holds.length ? UI.badge(`${holds.length} on hold`, 'warn') : '';
      if (!host) return;
      if (!holds.length) { host.innerHTML = ''; return; }
      host.innerHTML = `
        <div class="card">
          <div class="card-head"><h3>Held orders</h3>
            <span class="muted small">${UI.num(holds.length)} parked — reopen to continue</span></div>
          <div class="card-body tight">
            ${UI.table([
              { label: 'Ref', render: (h) => `<code>${UI.esc(h.hold_no)}</code>` },
              { label: 'Reference', render: (h) => `<b>${UI.esc(h.reference || '—')}</b>` },
              { label: 'Patient', render: (h) => (h.patient_name
                ? `<b>${UI.esc(h.patient_name)}</b>${h.uhid ? `<div class="muted small">${UI.esc(h.uhid)}</div>` : ''}`
                : '<span class="muted">Not selected</span>') },
              { label: 'Tests', render: (h) => `<div class="small">${UI.esc(((h.payload && h.payload.tests) || [])
                .map((t) => t.name || `#${t.testId}`).join(', '))}</div>` },
              { label: 'Held', render: (h) => `${UI.esc(UI.ago(h.created_at))}` +
                (h.held_by_name ? `<div class="muted small">${UI.esc(h.held_by_name)}</div>` : '') },
              { label: '', action: true, render: (h) => `<div class="btn-row nowrap">
                <button type="button" class="btn teal sm" data-reopen-lr="${h.id}">Reopen</button>
                <button type="button" class="btn ghost sm" data-discard-lr="${h.id}">Discard</button>
              </div>` },
            ], holds, { paginate: false })}
          </div>
        </div>`;
    };

    const loadHolds = async () => {
      holds = await API.get('/api/lab/record-holds').catch(() => []);
      drawHolds();
    };

    // ---- whose tests they are
    const paintWho = () => {
      const who = body.querySelector('#lr-who');
      who.innerHTML = patient
        ? `<div class="alert ok"><b>${UI.esc(patient.first_name)} ${UI.esc(patient.last_name || '')}</b>
             · ${UI.esc(patient.uhid)}
             <button class="btn ghost sm" id="lr-unpick" style="float:right">Change</button></div>`
        : `<div class="search-row">
             <input type="search" id="lr-q" placeholder="Whose sample? Name, UHID or mobile…"
               autocomplete="off"></div>
           <div id="lr-hits"></div>`;

      const un = who.querySelector('#lr-unpick');
      if (un) un.addEventListener('click', () => { patient = null; paintWho(); paintPicked(); });

      const input = who.querySelector('#lr-q');
      if (!input) return;
      let timer;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const q = input.value.trim();
          const hits = who.querySelector('#lr-hits');
          if (q.length < 2) return void (hits.innerHTML = '');
          let rows = [];
          try { rows = (await API.get('/api/patients' + API.qs({ q, limit: 6 }))).rows; }
          catch (err) { return void (hits.innerHTML = `<div class="alert warn">${UI.esc(err.message)}</div>`); }
          hits.innerHTML = rows.length ? rows.map((p) => `
            <button type="button" class="btn ghost sm block mb" data-pt="${p.id}"
              style="justify-content:space-between">
              <span><b>${UI.esc(p.first_name)} ${UI.esc(p.last_name || '')}</b>
                <span class="muted small"> ${UI.esc(p.uhid)}</span></span>
              <span class="muted small">${UI.esc(p.phone || '')}</span></button>`).join('')
            : '<div class="muted small">Nobody matched. The front desk registers a new patient.</div>';
          hits.querySelectorAll('[data-pt]').forEach((b) => b.addEventListener('click', () => {
            patient = rows.find((r) => r.id === Number(b.dataset.pt));
            paintWho();
            paintPicked();
          }));
        }, 220);
      });
    };

    body.querySelector('#lr-clear').addEventListener('click', () => {
      picked.length = 0;
      paintPicked();
    });

    body.querySelector('#lr-save').addEventListener('click', async (e) => {
      e.target.disabled = true;
      try {
        const order = await API.post('/api/lab/orders', {
          patientId: patient.id,
          tests: picked.map((t) => ({ testId: t.id })),
          priority: body.querySelector('[name=priority]').value,
          clinicalNotes: body.querySelector('[name=clinicalNotes]').value || undefined,
        });
        const unpriced = APP.seesPrices() ? picked.filter((t) => !t.price) : [];
        UI.ok(`${order.order_no} recorded — ${picked.length} test(s).`);
        body.querySelector('#lr-out').innerHTML = `
          <div class="alert ok mt"><b>${UI.esc(order.order_no)}</b> raised for
            ${UI.esc(patient.first_name)} ${UI.esc(patient.last_name || '')}.
            ${unpriced.length ? `<div class="mt"><b>${UI.num(unpriced.length)} of them have no rate</b>
              and will not appear on the bill until one is set under Services &amp; Rates.</div>` : ''}
            <div class="mt"><button class="btn sm" id="lr-open">Enter the results</button>
              <button class="btn ghost sm" id="lr-next">Next patient</button></div></div>`;
        body.querySelector('#lr-open').addEventListener('click', () => openOrder(order.id));
        body.querySelector('#lr-next').addEventListener('click', () => {
          picked.length = 0;
          patient = null;
          body.querySelector('#lr-out').innerHTML = '';
          paintWho();
          paintPicked();
        });
        picked.length = 0;
        paintPicked();
      } catch (err) {
        UI.err(err.message);
        e.target.disabled = false;
      }
    });

    body.querySelector('#lr-hold').addEventListener('click', async () => {
      if (!picked.length) return;
      const defaultRef = patient
        ? `${patient.first_name} ${patient.last_name || ''}`.trim() || patient.uhid
        : '';
      const ref = await UI.prompt({
        title: 'Hold test order',
        label: 'Reference',
        value: defaultRef,
        placeholder: 'e.g. Patient name, token, or waiting reason',
        okLabel: 'Hold order',
      });
      if (!ref) return;
      const holdBtn = body.querySelector('#lr-hold');
      holdBtn.disabled = true;
      try {
        const held = await API.post('/api/lab/record-holds', {
          reference: ref,
          patientId: patient ? patient.id : null,
          patient: patient ? {
            id: patient.id,
            first_name: patient.first_name,
            last_name: patient.last_name,
            uhid: patient.uhid,
            phone: patient.phone,
          } : null,
          priority: body.querySelector('[name=priority]').value,
          clinicalNotes: body.querySelector('[name=clinicalNotes]').value || '',
          tests: picked.map((t) => ({ testId: t.id })),
        });
        picked.length = 0;
        patient = null;
        body.querySelector('[name=priority]').value = 'routine';
        body.querySelector('[name=clinicalNotes]').value = '';
        body.querySelector('#lr-out').innerHTML = '';
        paintWho();
        paintPicked();
        await loadHolds();
        UI.ok(`Order ${held.hold_no} put on hold.`);
      } catch (err) {
        UI.err(err.message);
        holdBtn.disabled = false;
      }
    });

    body.querySelector('#lr-holds').addEventListener('click', async (e) => {
      const reopenBtn = e.target.closest('[data-reopen-lr]');
      if (reopenBtn) {
        const holdId = Number(reopenBtn.dataset.reopenLr);
        if (picked.length) {
          const ok = await UI.confirm(
            'Replace the current picked tests with this held order?',
            { title: 'Reopen held order' }
          );
          if (!ok) return;
        }
        reopenBtn.disabled = true;
        try {
          const held = await API.post(`/api/lab/record-holds/${holdId}/reopen`);
          const p = held.payload || {};
          picked.length = 0;
          const missing = [];
          for (const it of (p.tests || [])) {
            const t = tests.find((x) => x.id === Number(it.testId));
            if (t && !picked.some((x) => x.id === t.id)) picked.push(t);
            else if (!t) missing.push(it.name || `#${it.testId}`);
          }
          if (p.patient && p.patient.id) {
            patient = p.patient;
          } else if (held.patient_id) {
            const nameParts = String(held.patient_name || '').trim().split(/\s+/);
            patient = {
              id: held.patient_id,
              first_name: nameParts[0] || '',
              last_name: nameParts.slice(1).join(' '),
              uhid: held.uhid || '',
              phone: held.phone || '',
            };
          } else {
            patient = null;
          }
          body.querySelector('[name=priority]').value = p.priority || 'routine';
          body.querySelector('[name=clinicalNotes]').value = p.clinicalNotes || '';
          body.querySelector('#lr-out').innerHTML = '';
          paintWho();
          paintPicked();
          await loadHolds();
          if (missing.length) UI.warn(`Reopened ${held.hold_no}; skipped unavailable test(s): ${missing.join(', ')}.`);
          else UI.ok(`Held order ${held.hold_no} reopened.`);
        } catch (err) {
          UI.err(err.message);
          reopenBtn.disabled = false;
        }
        return;
      }
      const discardBtn = e.target.closest('[data-discard-lr]');
      if (discardBtn) {
        const holdId = Number(discardBtn.dataset.discardLr);
        const ok = await UI.confirm('Discard this held order?', { title: 'Discard held order', danger: true });
        if (!ok) return;
        discardBtn.disabled = true;
        try {
          await API.del(`/api/lab/record-holds/${holdId}`);
          UI.ok('Held order discarded.');
          await loadHolds();
        } catch (err) {
          UI.err(err.message);
          discardBtn.disabled = false;
        }
      }
    });

    paintBoard();
    paintWho();
    paintPicked();
    await loadHolds();
  }

  /** X-ray, ultrasound, ECG — reported in words rather than in numbers. */
  /**
   * Aadhaar in the 4-4-4 grouping it is written in, so it can be checked at a
   * glance against the card.
   */
  function formatAadhaar(value) {
    const raw = String(value || '').replace(/[\s-]/g, '');
    if (!/^\d{12}$/.test(raw)) return '';
    return `${raw.slice(0, 4)} ${raw.slice(4, 8)} ${raw.slice(8)}`;
  }

  /**
   * Weight and height on a lab sheet, and the BMI they come to.
   *
   * Not decoration: creatinine clearance is read against weight, a paediatric
   * dose is weight-based, and a radiographer sets an exposure by build. The
   * BMI band follows the Indian cut-offs — overweight at 23, obesity at 25 —
   * because those are the thresholds this population is screened against.
   */
  function bmiBand(bmi) {
    const n = Number(bmi) || 0;
    if (!n) return '';
    if (n < 18.5) return 'underweight';
    if (n < 23) return 'normal';
    if (n < 25) return 'overweight';
    return 'obese';
  }

  function measurements(v) {
    const vt = v || {};
    return `
      <div><div class="k">Weight</div><div class="v">${vt.weight_kg
        ? `${UI.esc(UI.num(vt.weight_kg, 1))} kg` : '—'}</div></div>
      <div><div class="k">Height</div><div class="v">${vt.height_cm
        ? `${UI.esc(UI.num(vt.height_cm, 0))} cm` : '—'}</div></div>
      <div><div class="k">BMI</div><div class="v">${vt.bmi
        ? `${UI.esc(UI.num(vt.bmi, 1))}<span class="bmi-band"> ${UI.esc(bmiBand(vt.bmi))}</span>`
        : '—'}</div></div>`;
  }

  const isImaging = (item) => ['radiology', 'cardiology'].includes(String(item.category || '').toLowerCase());

  const escLines = (s) => UI.esc(s || '').replace(/\r?\n/g, '<br>');
  const byTestOrder = (a, b) =>
    ((a.test_sort_order ?? a.sort_order ?? 0) - (b.test_sort_order ?? b.sort_order ?? 0))
    || (a.id - b.id);
  const distinctSubGroup = (child, parent) => {
    const sg = String((child && child.sub_group) || '').trim();
    if (!sg) return '';
    if (parent && (sg === parent.sub_group || sg === parent.name || sg === parent.discipline)) return '';
    return sg;
  };

  /*
   * The measured tests, printed the way a laboratory prints them: a panel as an
   * underlined heading with category sub-groups and parameters indented below
   * it, so a Complete Blood Count reads as one investigation organised by
   * Haematology sub-groups (Haemoglobin & RBC Indices, WBC & Differential,
   * Absolute Count, Platelets) rather than twenty-three flat lines.
   */
  function printRows(items, kidsMap) {
    const line = (i, indent) => {
      const flag = String(i.abnormal_flag || '').toLowerCase();
      const cls = flag === 'high' || flag === 'critical' ? 'lr-high' : (flag === 'low' ? 'lr-low' : '');
      const hasVal = i.result_value !== null && i.result_value !== undefined && String(i.result_value).trim() !== '';
      return `<tr>
        <td class="lr-test"${indent ? ' style="padding-left:16px;font-weight:500"' : ''}>
          ${UI.esc(i.test_name)}
          ${i.method ? `<div class="lr-method">Method: ${UI.esc(i.method)}</div>` : ''}
        </td>
        <td class="num lr-val ${cls}">${hasVal ? UI.esc(i.result_value) : '—'}</td>
        <td>${UI.esc(i.unit || '')}</td>
        <td>${escLines(i.ref_range || '')}</td>
        <td class="num ${cls}" style="font-weight:800;font-size:11.5px">${flag && flag !== 'normal' ? UI.esc(flag.toUpperCase()) : ''}</td>
      </tr>`;
    };

    const renderGroup = (panel, under) => {
      let lastGrp = '';
      let out = '';
      for (const k of under) {
        const subKids = kidsMap.get(k.id) || [];
        if (subKids.length) {
          out += renderNode(k);
          continue;
        }
        const grp = distinctSubGroup(k, panel);
        if (grp && grp !== lastGrp) {
          out += `<tr class="lr-subgrp-row"><td class="lr-subgrp" colspan="5">${UI.esc(grp)}</td></tr>`;
          lastGrp = grp;
        }
        out += line(k, true);
      }
      return out;
    };

    const renderNode = (i) => {
      const under = (kidsMap.get(i.id) || []).slice().sort(byTestOrder);
      if (!under.length) return line(i, false);
      const isPkg = under.some((k) => (kidsMap.get(k.id) || []).length > 0)
        || i.bill_group === 'Health packages';
      if (isPkg) {
        return `<tr class="lr-panel-row"><td class="lr-panel" colspan="5">${UI.esc(i.test_name)}</td></tr>`
          + under.map(renderNode).join('');
      }
      const head = i.result_value
        ? line(i, false)
        : `<tr class="lr-panel-row"><td class="lr-panel" colspan="5">${UI.esc(i.test_name)}</td></tr>`;
      const sampleFooter = i.sample_type
        ? `<tr class="lr-sample-row"><td class="lr-sample-cell" colspan="5"><b>Sample Type:</b> ${UI.esc(i.sample_type)}</td></tr>`
        : '';
      return head + renderGroup(i, under) + sampleFooter;
    };

    return items.map(renderNode).join('');
  }

  /**
   * The report, discipline by discipline.
   */
  const DISCIPLINE_ORDER = ['Haematology', 'Clinical Biochemistry', 'Serology & Immunology',
    'Clinical Pathology', 'Microbiology', 'Molecular Biology', 'Histopathology & Cytology',
    'Cardiology', 'Radiology'];

  function printSections(measured) {
    const byId = new Map(measured.map((i) => [i.id, i]));
    const kidsMap = new Map();
    for (const i of measured) {
      if (!i.parent_item_id) continue;
      if (!kidsMap.has(i.parent_item_id)) kidsMap.set(i.parent_item_id, []);
      kidsMap.get(i.parent_item_id).push(i);
    }
    for (const arr of kidsMap.values()) arr.sort(byTestOrder);

    // Top-level blocks per section: unwrap health-check packages into their member
    // tests so CBC goes under Haematology and LFT/Lipid go under Clinical Biochemistry.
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

    return order.map((name) => {
      const blocks = groups.get(name);
      const standaloneSamples = [...new Set(
        blocks.filter((b) => !(kidsMap.get(b.id) || []).length && b.sample_type).map((b) => b.sample_type)
      )];
      return `
        <div class="lr-sec">
          <h3>${UI.esc(name)}</h3>
          <table class="lr-tbl">
            <colgroup><col class="c-test"><col class="c-val"><col class="c-unit">
              <col class="c-ref"><col class="c-flag"></colgroup>
            <thead><tr><th>Test description</th><th class="num">Observed value(s)</th>
              <th>Unit(s)</th><th>Biological reference interval</th><th class="num">Flag</th></tr></thead>
            <tbody>${printRows(blocks, kidsMap)}</tbody>
          </table>
          ${standaloneSamples.length ? `<div class="lr-sample"><b>Sample type:</b> ${UI.esc(standaloneSamples.join(', '))}</div>` : ''}
        </div>`;
    }).join('');
  }

  /**
   * What the result means, for the tests (and panels) that carry it.
   */
  function printNotes(measured) {
    const kidsMap = new Map();
    for (const i of measured) {
      if (!i.parent_item_id) continue;
      if (!kidsMap.has(i.parent_item_id)) kidsMap.set(i.parent_item_id, []);
      kidsMap.get(i.parent_item_id).push(i);
    }
    const hasEnteredData = (item) => {
      if (item.result_value !== null && item.result_value !== undefined && String(item.result_value).trim() !== '') return true;
      return (kidsMap.get(item.id) || []).some(hasEnteredData);
    };
    const seen = new Set();
    const blocks = [];
    for (const i of measured) {
      if (!hasEnteredData(i) || seen.has(i.test_id)) continue;
      if (!i.interpretation && !i.low_note && !i.high_note) continue;
      seen.add(i.test_id);
      const flag = String(i.abnormal_flag || '').toLowerCase();
      blocks.push(`
        <div class="lr-note">
          <div class="lr-note-h">${UI.esc(i.test_name)} — Clinical Interpretation</div>
          ${i.interpretation ? `<p>${escLines(i.interpretation)}</p>` : ''}
          ${i.low_note ? `<p${flag === 'low' ? ' class="strong"' : ''}><b>Low values:</b> ${UI.esc(i.low_note)}</p>` : ''}
          ${i.high_note ? `<p${flag === 'high' || flag === 'critical' ? ' class="strong"' : ''}><b>High values:</b> ${UI.esc(i.high_note)}</p>` : ''}
        </div>`);
    }
    return blocks.join('');
  }

  /*
   * What to write about this study.
   *
   * A study reported as a paragraph is only as good as the paragraph, and a
   * technician at the end of a long list writes what they are prompted for.
   * So the prompt is the study's own: an echocardiogram is not reported in the
   * language of an ECG, and prompting for "rate, rhythm, axis" in the echo box
   * — which is what this screen used to do, because the hint was chosen by
   * department rather than by test — invites the wrong report in the right
   * field. Matched on the catalogue code first, since the clinic may rename a
   * test but will not renumber it.
   */
  const REPORT_PROMPTS = [
    [/^ECG|^EKG|HOLTER|^TMT|STRESS/i,
      'Rate · rhythm · axis · PR, QRS, QTc intervals · ST-segment and T-wave changes · ' +
      'chamber enlargement · comparison with any previous tracing'],
    [/^ECHO|ECHOCARDIO/i,
      'Chambers and their dimensions · LV systolic function and LVEF % · regional wall motion · ' +
      'each valve in turn · diastolic function · pericardium and any effusion · IVC · aorta'],
    [/^USG|ULTRASOUND|^DOPPLER/i,
      'Organ by organ — size, echotexture, any focal lesion · free fluid · ' +
      'and for obstetric studies: fetal number, presentation, cardiac activity, biometry, liquor, placenta'],
    [/^XR|X-?RAY/i,
      'Technique and projection · lung fields · cardiac silhouette and mediastinum · ' +
      'domes of diaphragm and costophrenic angles · bony cage and soft tissues'],
  ];

  function reportPrompt(item) {
    const against = `${item.code || ''} ${item.test_name || ''}`;
    for (const [pattern, hint] of REPORT_PROMPTS) if (pattern.test(against)) return hint;
    return 'What the study shows, in the order a reader expects it.';
  }

  async function openOrder(id) {
    const o = await API.get(`/api/lab/orders/${id}`);
    const canEdit = APP.can(['lab']);
    const isPaid = o.paid === true;
    const isVerified = ['verified', 'reported'].includes(o.status);

    const open = (i) => canEdit && ['in_process', 'sample_collected', 'result_entered'].includes(i.status);

    /*
     * A blood test has a value; an X-ray or a scan has findings and an
     * impression. The same screen has to take both.
     *
     * And a panel has neither: it has parameters. A Complete Blood Count is
     * twenty-three of them, each with its own unit and its own range, so the
     * bench gets a row per parameter under the panel's heading and works down
     * the list. The panel's own row carries no box — there is nothing to type
     * into "Complete Blood Count" itself.
     */
    const measured = o.items.filter((i) => !isImaging(i));
    const childrenOf = new Map();
    for (const i of measured) {
      if (!i.parent_item_id) continue;
      if (!childrenOf.has(i.parent_item_id)) childrenOf.set(i.parent_item_id, []);
      childrenOf.get(i.parent_item_id).push(i);
    }
    for (const arr of childrenOf.values()) arr.sort(byTestOrder);

    const flagCell = (i) => i.abnormal_flag
      ? UI.badge(UI.titleise(i.abnormal_flag),
        i.abnormal_flag === 'critical' ? 'danger' : i.abnormal_flag === 'normal' ? 'ok' : 'warn')
      : '—';

    // One parameter: the box, and beside it the unit and the range it is read
    // against, so nothing has to be remembered or looked up mid-list.
    const indent = (depth) => (depth ? ` style="padding-left:${depth * 1.6}rem"` : '');

    const valueRow = (i, depth) => `<tr>
      <td${indent(depth)}>
        <b>${UI.esc(i.test_name)}</b>
        ${i.method ? `<div class="muted small">Method: ${UI.esc(i.method)}</div>` : ''}
        ${!depth && !i.method ? `<div class="muted small">${UI.esc(i.ref_range || '')} ${UI.esc(i.unit || '')}</div>` : ''}
      </td>
      <td>${open(i)
        ? `<input type="text" data-item="${i.id}" data-code="${UI.esc(i.code || '')}" data-parent-id="${i.parent_item_id || ''}"
             value="${UI.esc(i.result_value || '')}"
             placeholder="${UI.esc(i.unit || 'value')}" autocomplete="off">`
        : `<b>${UI.esc(i.result_value || '—')}</b>`}</td>
      <td>${UI.esc(i.unit || '')}</td>
      <td class="muted small" style="white-space:pre-line">${escLines(i.ref_range || '—')}</td>
      <td>${flagCell(i)}</td>
      <td>${UI.statusBadge(i.status)}</td>
    </tr>`;

    const subGrpRow = (title, depth) => `<tr class="subgrp-head" style="background:#F1F6F8">
      <td colspan="6" style="padding:0.45rem ${0.8 + depth * 1.1}rem;font-weight:700;font-size:0.82rem;color:#176B7C;letter-spacing:0.3px;border-top:1px solid #D5E0E5;border-bottom:1px solid #D5E0E5">
        ${UI.esc(title)}
      </td>
    </tr>`;

    /*
     * A heading: what was ordered, and how much of it is done. Counted over
     * everything underneath rather than the row below, so a package reports
     * its whole morning's progress and not how many tests it contains.
     */
    const leavesUnder = (item) => {
      const kids = childrenOf.get(item.id) || [];
      if (!kids.length) return [item];
      return kids.flatMap(leavesUnder);
    };

    const panelRow = (i, kids, depth) => {
      const leaves = leavesUnder(i);
      const done = leaves.filter((k) => k.result_value !== null && k.result_value !== '').length;
      const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
      const what = depth === 0 && kids.some((k) => (childrenOf.get(k.id) || []).length)
        ? `${plural(kids.length, 'test')} · ${plural(leaves.length, 'parameter')}`
        : plural(leaves.length, 'parameter');
      return `<tr class="panel-head${depth ? ' panel-sub' : ''}">
        <td colspan="4"${indent(depth)}><b>${UI.esc(i.test_name)}</b>
          <span class="muted small"> · ${what}${i.sample_type ? ` · ${UI.esc(i.sample_type)}` : ''}</span></td>
        <td colspan="2" class="num muted small">${done} of ${leaves.length} entered</td>
      </tr>`;
    };

    /*
     * Three levels, because three things nest: a health-check package holds
     * tests, a panel holds parameters, and a single test holds itself. Within
     * each panel, parameters are grouped under their category sub-heading.
     */
    const render = (item, depth) => {
      const kids = childrenOf.get(item.id) || [];
      if (!kids.length) return valueRow(item, depth);
      const hasNestedPanels = kids.some((k) => (childrenOf.get(k.id) || []).length > 0);
      if (hasNestedPanels) {
        return panelRow(item, kids, depth) + kids.map((k) => render(k, depth + 1)).join('');
      }
      const headHtml = (item.code === 'HBA1C' || (item.result_value != null && item.result_value !== ''))
        ? valueRow(item, depth)
        : panelRow(item, kids, depth);
      let lastGrp = '';
      const childHtml = kids.map((k) => {
        const grp = distinctSubGroup(k, item);
        let h = '';
        if (grp && grp !== lastGrp) {
          h += subGrpRow(grp, depth + 1);
          lastGrp = grp;
        }
        h += render(k, depth + 1);
        return h;
      }).join('');
      return headHtml + childHtml;
    };
    const rows = measured.filter((i) => !i.parent_item_id)
      .map((i) => render(i, 0)).join('');

    const imaging = o.items.filter(isImaging).map((i) => `
      <fieldset><legend>${UI.esc(i.test_name)} ${UI.statusBadge(i.status)}</legend>
        ${open(i) ? `
          ${UI.field({
      name: `find-${i.id}`, label: 'Findings', rows: 8, value: i.result_value || '',
      placeholder: reportPrompt(i)
    })}
          <div class="muted small" style="margin:-.35rem 0 .6rem">${UI.esc(reportPrompt(i))}</div>
          ${UI.field({
      name: `imp-${i.id}`, label: 'Impression', value: i.result_notes || '',
      placeholder: 'The one line the referring doctor reads first'
    })}`
        : `<div class="muted small">Findings</div>
             <p style="white-space:pre-wrap">${UI.esc(i.result_value || '—')}</p>
             <div class="muted small">Impression</div>
             <p><b>${UI.esc(i.result_notes || '—')}</b></p>`}
      </fieldset>`).join('');

    UI.modal({
      title: `${o.order_no} — ${o.patient_name}`,
      size: 'wide',
      body: `
        <div class="row-between mb">
          <div>${UI.statusBadge(o.status || 'ordered')}
            ${o.priority && o.priority !== 'routine' ? UI.badge(o.priority.toUpperCase(), o.priority === 'stat' ? 'danger' : 'warn') : ''}
            ${UI.badge(o.uhid, 'teal')}</div>
          <span class="muted small">Ordered ${UI.dateTime(o.ordered_at)} by
            ${o.doctor_code ? `<code>${UI.esc(o.doctor_code)}</code> ` : ''}${UI.esc(o.doctor_name || '—')}</span>
        </div>
        ${!isPaid ? `<div class="alert warn"><b>Awaiting payment at the cash counter</b> —
          sample collection and result entry are allowed, but the report cannot be verified, printed, or given to the patient until paid.</div>` : ''}
        ${o.clinical_notes ? `<div class="alert info"><b>Clinical notes:</b> ${UI.esc(o.clinical_notes)}</div>` : ''}
        ${o.samples.length ? `<div class="alert ok"><b>Sample:</b> <code>${UI.esc(o.samples[0].barcode)}</code>
          collected ${UI.esc(UI.dateTime(o.samples[0].collected_at))}</div>` : ''}

        ${rows ? `<div class="table-wrap"><table><thead><tr>
          <th>Test / Parameter</th><th>Result</th><th>Unit</th><th>Biological Reference</th><th>Flag</th><th>Status</th>
        </tr></thead><tbody>${rows}</tbody></table></div>` : ''}
        ${imaging}`,
      onMount(modal) {
        const autoInputs = [...modal.querySelectorAll('input[data-code]')];
        const byCode = (code, parentId) => autoInputs.find((el) =>
          el.dataset.code === code && (!parentId || el.dataset.parentId === String(parentId)));
        const numVal = (el) => {
          if (!el) return NaN;
          const n = Number(el.value);
          return el.value.trim() !== '' && Number.isFinite(n) ? n : NaN;
        };
        const setAuto = (el, val) => {
          if (!el || el.dataset.manual === '1') return;
          if (!el.value.trim() || el.dataset.auto === '1') {
            el.value = val;
            el.dataset.auto = '1';
          }
        };
        const DERIVED_CODES = new Set([
          'HBA1C-EAG', 'BIL-I', 'GLOB', 'AGRATIO',
          'LIP-VLDL', 'LIP-NONHDL', 'LIP-LDL', 'LIP-CHDL', 'LIP-HLDL', 'LIP-LHDL', 'LIP-THDL',
          'BUN', 'BUNCR', 'EGFR',
          'TIBC', 'TRFSAT',
          'CBC-MCV', 'CBC-MCH', 'CBC-MCHC',
          'CBC-ANEUT', 'CBC-ALYMP', 'CBC-AEOS', 'CBC-AMONO', 'CBC-ABASO',
        ]);
        modal.addEventListener('input', (ev) => {
          const t = ev.target;
          if (!t || !t.matches('input[data-code]')) return;
          if (DERIVED_CODES.has(t.dataset.code)) {
            t.dataset.auto = '';
            t.dataset.manual = t.value.trim() ? '1' : '';
          }
          const pid = t.dataset.parentId;
          // 1. HbA1c -> eAG
          if (t.dataset.code === 'HBA1C') {
            const a1c = numVal(t);
            const eag = modal.querySelector(`input[data-code="HBA1C-EAG"][data-parent-id="${t.dataset.item}"]`);
            if (eag && !Number.isNaN(a1c) && a1c > 0) setAuto(eag, (28.7 * a1c - 46.7).toFixed(1));
          }
          // 2. LFT Bilirubin Indirect & Globulin / A:G
          const bilT = numVal(byCode('BIL-T', pid));
          const bilD = numVal(byCode('BIL-D', pid));
          if (!Number.isNaN(bilT) && !Number.isNaN(bilD) && bilT >= bilD) {
            setAuto(byCode('BIL-I', pid), (bilT - bilD).toFixed(2));
          }
          const protT = numVal(byCode('PROT-T', pid));
          const alb = numVal(byCode('ALB', pid));
          if (!Number.isNaN(protT) && !Number.isNaN(alb) && protT >= alb) {
            const globVal = protT - alb;
            setAuto(byCode('GLOB', pid), globVal.toFixed(2));
            if (globVal > 0) setAuto(byCode('AGRATIO', pid), (alb / globVal).toFixed(2));
          }
          // 3. Lipid calculated values & ratios (from Total Cholesterol, Triglycerides, HDL)
          const fmtNum = (n) => Number(n.toFixed(1)).toString();
          const chol = numVal(byCode('LIP-CHOL', pid));
          const tg = numVal(byCode('LIP-TG', pid));
          const hdl = numVal(byCode('LIP-HDL', pid));
          if (!Number.isNaN(tg) && tg > 0 && tg < 400) {
            setAuto(byCode('LIP-VLDL', pid), fmtNum(tg / 5));
          }
          if (!Number.isNaN(tg) && !Number.isNaN(hdl) && hdl > 0) {
            setAuto(byCode('LIP-THDL', pid), (tg / hdl).toFixed(2));
          }
          if (!Number.isNaN(chol) && !Number.isNaN(hdl)) {
            setAuto(byCode('LIP-NONHDL', pid), fmtNum(chol - hdl));
            if (hdl > 0) setAuto(byCode('LIP-CHDL', pid), (chol / hdl).toFixed(2));
            if (!Number.isNaN(tg) && tg > 0 && tg < 400) {
              setAuto(byCode('LIP-LDL', pid), fmtNum(Math.max(0, chol - hdl - tg / 5)));
            }
          }
          const ldl = numVal(byCode('LIP-LDL', pid));
          if (!Number.isNaN(ldl) && !Number.isNaN(hdl) && hdl > 0) {
            setAuto(byCode('LIP-LHDL', pid), (ldl / hdl).toFixed(2));
            if (ldl > 0) setAuto(byCode('LIP-HLDL', pid), (hdl / ldl).toFixed(2));
          }
          // 4. RFT BUN, BUN/Creatinine ratio & CKD-EPI eGFR
          const urea = numVal(byCode('RFT-UREA', pid));
          const creat = numVal(byCode('RFT-CREAT', pid));
          if (!Number.isNaN(urea) && urea >= 0) {
            const bunVal = urea / 2.1428;
            setAuto(byCode('BUN', pid), bunVal.toFixed(1));
            if (!Number.isNaN(creat) && creat > 0) {
              setAuto(byCode('BUNCR', pid), (bunVal / creat).toFixed(1));
            }
          }
          if (!Number.isNaN(creat) && creat > 0 && o.age_years > 0) {
            const isF = /^f/i.test(String(o.gender || '').trim());
            const k = isF ? 0.7 : 0.9;
            const alpha = isF ? -0.241 : -0.302;
            const egfr = 142
              * Math.pow(Math.min(creat / k, 1), alpha)
              * Math.pow(Math.max(creat / k, 1), -1.200)
              * Math.pow(0.9938, Number(o.age_years))
              * (isF ? 1.012 : 1);
            setAuto(byCode('EGFR', pid), Math.round(egfr).toString());
          }
          // 5. Iron Deficiency Profile (TIBC = Iron + UIBC, Transferrin Sat = Iron / TIBC * 100)
          const iron = numVal(byCode('IRON', pid));
          const uibc = numVal(byCode('UIBC', pid));
          if (!Number.isNaN(iron) && !Number.isNaN(uibc)) {
            setAuto(byCode('TIBC', pid), fmtNum(iron + uibc));
          }
          const tibc = numVal(byCode('TIBC', pid));
          if (!Number.isNaN(iron) && !Number.isNaN(tibc) && tibc > 0) {
            setAuto(byCode('TRFSAT', pid), ((iron / tibc) * 100).toFixed(1));
          }
          // 6. CBC RBC Indices (MCV, MCH, MCHC) & Absolute WBC Counts
          const hb = numVal(byCode('CBC-HB', pid));
          const rbc = numVal(byCode('CBC-RBC', pid));
          const hct = numVal(byCode('CBC-HCT', pid));
          if (!Number.isNaN(hct) && !Number.isNaN(rbc) && rbc > 0) {
            setAuto(byCode('CBC-MCV', pid), ((hct * 10) / rbc).toFixed(1));
          }
          if (!Number.isNaN(hb) && !Number.isNaN(rbc) && rbc > 0) {
            setAuto(byCode('CBC-MCH', pid), ((hb * 10) / rbc).toFixed(1));
          }
          if (!Number.isNaN(hb) && !Number.isNaN(hct) && hct > 0) {
            setAuto(byCode('CBC-MCHC', pid), ((hb * 100) / hct).toFixed(1));
          }
          const tlc = numVal(byCode('CBC-TLC', pid));
          if (!Number.isNaN(tlc) && tlc >= 0) {
            for (const [pctCode, absCode] of [
              ['CBC-NEUTP', 'CBC-ANEUT'],
              ['CBC-LYMPP', 'CBC-ALYMP'],
              ['CBC-EOSP', 'CBC-AEOS'],
              ['CBC-MONOP', 'CBC-AMONO'],
              ['CBC-BASOP', 'CBC-ABASO'],
            ]) {
              const pct = numVal(byCode(pctCode, pid));
              if (!Number.isNaN(pct) && pct >= 0) {
                setAuto(byCode(absCode, pid), ((tlc * pct) / 100).toFixed(2));
              }
            }
          }
        });
      },
      footer: `<button class="btn ghost" data-act="__close">Close</button>
        <button class="btn ghost" data-act="requisition">Print the order</button>
        ${isPaid && isVerified
          ? `<button class="btn ghost" data-act="print">Print report</button>
             <button class="btn teal" data-act="print-pdf">Print PDF</button>
             <button class="btn teal" data-act="whatsapp">Send to WhatsApp</button>`
          : ''}
        ${canEdit && (!o.status || o.status === 'ordered') ? '<button class="btn teal" data-act="collect">Collect sample</button>' : ''}
        ${canEdit && o.status === 'sample_collected' ? '<button class="btn teal" data-act="start">Start processing</button>' : ''}
        ${canEdit && ['in_process', 'sample_collected', 'result_entered'].includes(o.status) ? '<button class="btn" data-act="save">Save results</button>' : ''}
        ${isPaid && APP.can(['lab', 'doctor']) && o.status === 'result_entered'
          ? '<button class="btn ok" data-act="verify">Verify &amp; release</button>'
          : ''}`,

      async onAction(act, modal) {
        if (act === 'print') {
          if (!isPaid) {
            UI.warn('Payment is required at the cash counter before printing or giving the report to the patient.');
            return 'keep';
          }
          if (!isVerified) {
            UI.warn('Verify & release the report first before printing.');
            return 'keep';
          }
          return printReport(o);
        }
        if (act === 'print-pdf') {
          if (!isPaid) {
            UI.warn('Payment is required at the cash counter before printing the report PDF.');
            return 'keep';
          }
          if (!isVerified) {
            UI.warn('Verify & release the report first before printing the PDF.');
            return 'keep';
          }
          openReportPdf(o.id);
          return 'keep';
        }
        if (act === 'whatsapp') {
          if (!isPaid) {
            UI.warn('Payment is required at the cash counter before sending the report on WhatsApp.');
            return 'keep';
          }
          if (!isVerified) {
            UI.warn('Verify & release the report first before sending on WhatsApp.');
            return 'keep';
          }
          await deliverReport(o);
          return 'keep';
        }
        if (act === 'requisition') { printRequisition(o); return 'keep'; }
        if (act === 'collect') {
          const r = await API.post(`/api/lab/orders/${id}/collect`, { sampleType: 'blood' });
          UI.ok(`Sample collected — barcode ${r.barcode}.`);
        } else if (act === 'start') {
          await API.post(`/api/lab/orders/${id}/start`);
          UI.ok('Order moved to processing.');
        } else if (act === 'save') {
          const results = [...modal.querySelectorAll('[data-item]')]
            .filter((i) => i.value.trim())
            .map((i) => ({ itemId: Number(i.dataset.item), value: i.value.trim() }));
          // Imaging carries its findings in the value and its impression in the
          // notes, which is how the report prints them.
          for (const item of o.items.filter(isImaging)) {
            const findings = modal.querySelector(`[name="find-${item.id}"]`);
            if (!findings || !findings.value.trim()) continue;
            const impression = modal.querySelector(`[name="imp-${item.id}"]`);
            results.push({
              itemId: item.id, value: findings.value.trim(),
              notes: impression ? impression.value.trim() : null,
              abnormalFlag: 'normal',
            });
          }
          if (!results.length) { UI.err('Enter at least one result.'); return 'keep'; }
          await API.post(`/api/lab/orders/${id}/results`, { results });
          UI.ok(`${results.length} result(s) saved.`);
        } else if (act === 'verify') {
          if (!isPaid) {
            UI.warn('Payment is required at the cash counter before verifying and releasing the report.');
            return 'keep';
          }
          const r = await API.post(`/api/lab/orders/${id}/verify`);
          UI.ok('Report verified and released — the patient has been notified on WhatsApp.');
          if (r.criticalResults.length) {
            UI.err(`⚠ Critical: ${r.criticalResults.map((c) => `${c.test_name} ${c.result_value}`).join(', ')} — inform the doctor.`);
          }
        } else return;
        APP.reload();
      },
    });
  }

  /**
   * The test order itself — the requisition the patient carries to the sample
   * counter, and the slip that goes with a sample sent out to a reference lab.
   *
   * Same form as the report and the prescription: the polyclinic's name and
   * address at the top, the tests in the middle, the ordering doctor as their
   * code and never by name, and a blank box for whoever collects the sample to
   * sign. Nothing about money is on it — the patient settles at the counter.
   */
  function printRequisition(o) {
    const c = APP.clinic || {};
    const age = o.age_years ? `${o.age_years} yrs` : '—';
    const sample = o.samples && o.samples[0];

    UI.printSheet(`${UI.sheetStyles()}
      <style>
        .rq-test { font-weight: 700; }
        .rq-barcode { margin-top: 12px; text-align: center; }
        .rq-barcode svg { max-width: 62mm; }
      </style>
      <div class="sheet">
        ${UI.sheetHead('Investigation Request')}

        <div class="who">
          <div style="grid-column:span 2">
            <div class="k">Patient</div>
            <div class="v lead">${UI.esc(o.patient_name)}</div>
          </div>
          <div><div class="k">Age / Sex</div>
            <div class="v">${UI.esc(age)} · ${UI.esc(UI.titleise(o.gender || '—'))}</div></div>
          ${measurements(o.vitals)}
          <div><div class="k">UHID</div><div class="v">${UI.esc(o.uhid)}</div></div>
          <div><div class="k">Aadhaar</div><div class="v">${formatAadhaar(o.aadhaar_number) || '—'}</div></div>
          <div><div class="k">Ordered</div><div class="v">${UI.esc(UI.dateTime(o.ordered_at))}</div></div>
          <div><div class="k">Order</div><div class="v">${UI.esc(o.order_no)}</div></div>
          <div><div class="k">Ordered by</div><div class="v">${UI.esc(o.doctor_code || '—')}</div></div>
          ${o.visit_no || o.ip_no
        ? `<div><div class="k">Episode</div><div class="v">${UI.esc(o.visit_no || o.ip_no)}</div></div>` : ''}
        </div>

        ${o.priority && o.priority !== 'routine'
        ? `<div class="warn">${UI.esc(o.priority.toUpperCase())} — process ahead of the routine queue</div>` : ''}
        ${o.allergies ? `<div class="warn">Allergic to: ${UI.esc(o.allergies)}</div>` : ''}

        <table>
          <thead><tr><th style="width:16px"></th><th>Investigation requested</th><th>Sample</th></tr></thead>
          <tbody>${o.items.map((i, n) => `<tr>
            <td style="color:#8B9AA2">${n + 1}.</td>
            <td class="rq-test">${UI.esc(i.test_name)}</td>
            <td>${UI.esc(i.sample_type || '')}</td>
          </tr>`).join('')}</tbody>
        </table>

        ${o.clinical_notes ? `<div class="block"><div class="k">Clinical notes</div>
          <p>${UI.esc(o.clinical_notes)}</p></div>` : ''}

        ${sample ? `<div class="rq-barcode">
          ${window.Barcode ? Barcode.svg(sample.barcode, { module: 1.4, height: 32, fontSize: 8 })
          : UI.esc(sample.barcode)}
          <div class="block" style="margin-top:2px"><div class="k">Sample collected</div>
            <p>${UI.esc(UI.dateTime(sample.collected_at))}</p></div>
        </div>` : `<div class="block"><div class="k">Sample</div>
          <p>Not yet collected — hand this slip in at the collection counter.</p></div>`}

        <div class="stamp-row">
          <div class="stamp"><div class="box"></div>
            <div class="cap">Collected by · stamp &amp; signature</div></div>
        </div>

        <div class="note">
          Fasting samples must be taken before any food or drink other than water.
          Bring this slip when you come to collect the report.
        </div>
      </div>`, `Order ${o.order_no}`);
  }

  /**
   * The diagnostic report: the polyclinic's name and address at the top, the
   * results in the middle, and a blank box at the bottom to be stamped and
   * signed by hand.
   *
   * The signature is the laboratory's, not a doctor's. Whoever ran the sample
   * and released the result is the one answering for what the report says, and
   * on a report a patient carries to another hospital the question asked of
   * that box is "which lab issued this" — so it names the lab in charge.
   *
   * The referring doctor is named in full at the top. A report travels: to a
   * specialist, to another hospital, back to the doctor who asked for it —
   * and every one of those readers needs to know who ordered it and why. A
   * code alone means nothing outside this building. (The prescription is the
   * opposite case and still carries the code: it goes home with the patient
   * and on to a pharmacist.)
   */
  async function printReport(order, windowRef = null) {
    if (order && (order.paid === false || order.released === false)) {
      UI.err(`${order.order_no || 'This order'} has not been paid for yet — settle at the cash counter before printing the report.`);
      if (windowRef) windowRef.close();
      return;
    }
    /*
     * The window is claimed before the report is fetched — a browser only
     * allows a popup while it can still see the click that asked for it, and
     * an await in between loses that permission. A caller that already opened
     * one on its own click hands it over.
     */
    const win = windowRef || UI.openPrintWindow();
    let o;
    try { o = await API.get(`/api/lab/orders/${order.id}/report`); }
    catch (err) { UI.err(err.message); if (win) win.close(); return; }
    const c = APP.clinic || {};
    const age = o.age_years ? `${o.age_years} yrs` : '—';
    const abnormal = o.items.filter((i) => i.abnormal_flag && i.abnormal_flag !== 'normal');
    // X-ray, ultrasound and ECG are reported in words. A mixed order prints the
    // measured tests as a table and the imaging as narrative sections below it.
    const measured = o.items.filter((i) => !isImaging(i));
    const scans = o.items.filter(isImaging);
    // An ECG is a tracing, not a picture, so it is not headed or footed as
    // imaging even though it is reported in words like one.
    const allCardiac = scans.length && scans.every((i) =>
      String(i.category || '').toLowerCase() === 'cardiology');
    const title = scans.length && !measured.length
      ? (allCardiac ? 'Cardiology Report'
        : scans.every((i) => /ultrasound|usg|doppler/i.test(i.test_name)) ? 'Ultrasound Report'
          : scans.every((i) => /x-ray|xray|iopa/i.test(i.test_name)) ? 'Radiology Report'
            : 'Imaging Report')
      : 'Diagnostic Report';

    const reportLeadTitle = title.toUpperCase();

    const html = `
      <style id="page-style">
        @page {
          size: A4 portrait;
          margin: 66mm 14mm 46mm 14mm;
        }
        html, body {
          margin: 0; padding: 0; background: transparent;
          font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
          font-size: 13px; line-height: 1.45;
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
          .sheet.plain-mode .doc-title-lead { display: none !important; }
          tr { page-break-inside: avoid; }
          .sheet .block, .lr-scan, .stamp-row { page-break-inside: avoid; }
        }
        @media screen {
          html, body { margin: 0; background: #eef1f3; }
          body { padding: 14px 0 30px; }
          .sheet {
            width: 210mm; min-height: 297mm; box-sizing: border-box;
            padding: 66mm 14mm 46mm 14mm; background: #fff;
            box-shadow: 0 4px 18px rgba(0,0,0,0.18); margin: 0 auto;
            position: relative;
          }
          .sheet.plain-mode {
            padding: 12mm 14mm 14mm 14mm;
          }
          .sheet.plain-mode .plain-header {
            display: block !important;
          }
          .sheet.plain-mode .letterhead-guide,
          .sheet.plain-mode .letterfoot-guide,
          .sheet.plain-mode .doc-title-lead {
            display: none !important;
          }
          .letterhead-guide {
            position: absolute; top: 0; left: 0; right: 0; height: 60mm;
            border-bottom: 2px dashed #9E1B34; background: rgba(158, 27, 52, 0.04);
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            color: #9E1B34; font-size: 11px; font-weight: 700; letter-spacing: 0.8px;
            box-sizing: border-box; text-align: center; line-height: 1.4;
            pointer-events: none;
          }
          .letterhead-guide .sub { font-size: 8.5px; font-weight: normal; opacity: 0.8; }

          .letterfoot-guide {
            position: absolute; bottom: 0; left: 0; right: 0; height: 45mm;
            border-top: 2px dashed #176B7C; background: rgba(23, 107, 124, 0.04);
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            color: #176B7C; font-size: 11px; font-weight: 700; letter-spacing: 0.8px;
            box-sizing: border-box; text-align: center; line-height: 1.4;
            pointer-events: none;
          }
          .letterfoot-guide .sub { font-size: 8.5px; font-weight: normal; opacity: 0.8; }

          .no-print-bar {
            width: 210mm; margin: 0 auto 10px; display: flex; align-items: center;
            justify-content: space-between; background: #fff; padding: 10px 16px;
            border-radius: 6px; box-shadow: 0 1px 4px rgba(0,0,0,0.1); font-size: 12px;
            box-sizing: border-box;
          }
        }

        .doc-title-lead {
          font-family: Georgia, "Times New Roman", serif;
          font-size: 16.5px; font-weight: 800; letter-spacing: 2px;
          text-transform: uppercase; color: #176B7C; text-align: center;
          border-bottom: 2px solid #176B7C; padding-bottom: 4px; margin-bottom: 8px;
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

        /* The patient strip: clear viewable 4-column grid */
        .sheet .who {
          display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px 14px;
          padding: 6px 0 8px; border-bottom: 1.6px solid #D5DEE2;
        }
        .sheet .who > div { min-width: 0; }
        .sheet .who .k {
          font-size: 10px; letter-spacing: .9px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700; line-height: 1.2;
        }
        .sheet .who .v { font-size: 13.5px; font-weight: 600; margin-top: 1px; line-height: 1.35; color: #16232B; }
        .sheet .who .v.lead { font-size: 17px; font-weight: 800; }
        .bmi-band {
          font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 3px;
          background: #E8F4F8; color: #176B7C; margin-left: 4px;
        }

        /* Table styling across full A4 width with high readability */
        .lr-tbl { width: 100%; border-collapse: collapse; margin-top: 8px; }
        .lr-tbl col.c-test { width: 36%; }
        .lr-tbl col.c-val  { width: 15%; }
        .lr-tbl col.c-unit { width: 13%; }
        .lr-tbl col.c-ref  { width: 25%; }
        .lr-tbl col.c-flag { width: 11%; }
        .lr-tbl th {
          text-align: left; font-size: 11px; letter-spacing: 1px; text-transform: uppercase;
          color: #37474F; font-weight: 800; border-bottom: 2px solid #16232B; padding: 5px 8px;
        }
        .lr-tbl td { padding: 4.5px 8px; border-bottom: 1px solid #E0E7EA; vertical-align: middle; font-size: 13px; line-height: 1.4; }
        .lr-tbl td:nth-child(4) { font-size: 11.5px; line-height: 1.35; color: #455A64; }
        .lr-test { font-weight: 600; color: #16232B; }
        .lr-val { font-weight: 700; font-size: 14px; }
        .lr-high { color: #B03A2E; font-weight: 800; }
        .lr-low { color: #B26A00; font-weight: 800; }

        .lr-scan { margin-top: 10px; page-break-inside: avoid; }
        .lr-scan h3 {
          margin: 0 0 4px; font-size: 13.5px; letter-spacing: 1.2px; text-transform: uppercase;
          color: #176B7C; border-bottom: 1.5px solid #E4EAED; padding-bottom: 3px; font-weight: 700;
        }

        .sheet .block { margin-top: 8px; page-break-inside: avoid; }
        .sheet .block .k {
          font-size: 10px; letter-spacing: .9px; text-transform: uppercase;
          color: #6C7D86; font-weight: 700;
        }
        .sheet .block p { margin: 2px 0 0; white-space: pre-wrap; font-size: 12px; line-height: 1.4; }
        .sheet .block .strong { font-weight: 700; font-size: 13px; }

        .abnormal-summary {
          margin-top: 12px;
          padding: 8px 12px;
          border-left: 3.5px solid #9E1B34;
          background: #FAF3F4;
          border-radius: 0 4px 4px 0;
          page-break-inside: avoid;
        }
        @media print {
          .abnormal-summary { background: transparent !important; }
        }
        .abnormal-summary .k {
          font-size: 11px;
          letter-spacing: 1.2px;
          text-transform: uppercase;
          color: #9E1B34;
          font-weight: 800;
          margin-bottom: 6px;
        }
        .abnormal-list {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .abnormal-item {
          font-size: 13.5px;
          line-height: 1.4;
          color: #16232B;
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .abnormal-item b {
          font-weight: 800;
        }
        .abnormal-badge {
          font-size: 10.5px;
          font-weight: 800;
          letter-spacing: 0.6px;
          padding: 1px 6px;
          border-radius: 3px;
          text-transform: uppercase;
        }
        .abnormal-badge.lr-high {
          background: #FCE8E6;
          color: #B03A2E;
          border: 1px solid #F5C6CB;
        }
        .abnormal-badge.lr-low {
          background: #FFF3CD;
          color: #B26A00;
          border: 1px solid #FFEEBA;
        }

        .sheet .stamp-row {
          margin-top: 12px; display: flex; justify-content: flex-end; gap: 12mm; page-break-inside: avoid;
        }
        .sheet .stamp { text-align: center; width: 58mm; }
        .sheet .stamp .box {
          height: 14mm; border: 1.4px dashed #9EACB4; border-radius: 3px;
          display: flex; align-items: center; justify-content: center;
        }
        .sheet .stamp .cap {
          margin-top: 3px; font-size: 10px; color: #546E7A;
          letter-spacing: .7px; text-transform: uppercase; font-weight: 700; line-height: 1.3;
        }
        .sheet .note {
          margin-top: 8px; border-top: 1px solid #E4EAED; padding-top: 4px;
          font-size: 9.5px; color: #78909C; text-align: center; line-height: 1.35;
        }
        .lr-sec { margin-top: 12px; }
        .lr-sec h3 {
          margin: 0 0 4px; font-size: 13px; letter-spacing: 1.2px; text-transform: uppercase;
          color: #9E1B34; font-weight: 800; text-align: center;
          border-bottom: 1.5px solid #C9D4D9; padding-bottom: 3px;
          page-break-after: avoid;
        }
        .lr-tbl thead { display: table-header-group; }
        .lr-panel-row, .lr-subgrp-row { page-break-after: avoid; }
        .lr-panel {
          padding-top: 9px; padding-bottom: 4px; font-weight: 800; font-size: 13.5px;
          color: #176B7C; text-decoration: underline;
          border-bottom: 1.5px solid #B0BEC5; letter-spacing: 0.4px;
        }
        .lr-subgrp {
          padding: 6px 8px 3px 10px; font-weight: 700; font-size: 12px;
          color: #16232B; text-decoration: underline; background: #F8FAFB;
          border-bottom: 1px solid #D5DEE2; letter-spacing: 0.2px;
        }
        .lr-sample-cell {
          padding: 4px 8px 8px; font-size: 11px; color: #4A5A62;
          border-bottom: 1.5px solid #D5DEE2; background: transparent;
        }
        .lr-method { font-size: 10px; color: #64748B; font-weight: 400; letter-spacing: .15px; margin-top: 1px; }
        .lr-sample { font-size: 11px; color: #4A5A62; margin-top: 4px; }
        .lr-note { margin-top: 10px; page-break-inside: avoid; }
        .lr-note-h {
          font-size: 11.5px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase;
          color: #176B7C; margin-bottom: 3px;
        }
        .lr-note p { margin: 0 0 3px; font-size: 11.5px; line-height: 1.45; color: #3A4A52; }
        .lr-note p.strong { color: #111; font-weight: 600; }
        .lr-end {
          text-align: center; font-size: 11px; letter-spacing: 1.2px; color: #64748B;
          margin: 14px 0 4px;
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
            <input type="radio" name="report_stationery" value="letterpad" checked onchange="setPrintMode(this.value)">
            <b>Pre-printed Letterhead (A4 · 60mm header / 45mm footer)</b>
          </label>
          <label style="display:flex;align-items:center;gap:5px;cursor:pointer">
            <input type="radio" name="report_stationery" value="plain" onchange="setPrintMode(this.value)">
            <span>Plain Paper (A4 · with clinic header)</span>
          </label>
        </div>
        <button type="button" onclick="window.print()" style="background:#9E1B34;color:#fff;border:0;padding:6px 16px;border-radius:4px;font-weight:700;cursor:pointer;font-size:12px">🖨️ Print</button>
      </div>

      <div class="sheet">
        <div class="letterhead-guide">
          <span>✂ 60mm PRE-PRINTED LETTERHEAD ZONE</span>
          <span class="sub">Hospital name &amp; logo already printed on physical stationery</span>
        </div>

        <div class="letterfoot-guide">
          <span>✂ 45mm PRE-PRINTED FOOTER ZONE</span>
          <span class="sub">Hospital services &amp; contact info already printed on physical stationery</span>
        </div>

        <div class="plain-header" style="display:none">
          ${UI.sheetHead(title)}
        </div>

        <div class="doc-title-lead">${reportLeadTitle}</div>

        <div class="who">
          <div style="grid-column:span 2">
            <div class="k">Patient</div>
            <div class="v lead">${UI.esc(o.first_name)} ${UI.esc(o.last_name || '')}</div>
          </div>
          <div><div class="k">Age / Sex</div>
            <div class="v">${UI.esc(age)} · ${UI.esc(UI.titleise(o.gender || '—'))}</div></div>
          ${measurements(o.vitals)}
          <div><div class="k">UHID</div><div class="v">${UI.esc(o.uhid)}</div></div>
          <div><div class="k">Aadhaar</div><div class="v">${formatAadhaar(o.aadhaar_number) || '—'}</div></div>
          <div><div class="k">Reported</div>
            <div class="v">${UI.esc(UI.dateTime(o.reported_at || o.ordered_at))}</div></div>
          <div><div class="k">Order</div><div class="v">${UI.esc(o.order_no)}</div></div>
          <div><div class="k">Referred by</div><div class="v">${UI.esc(o.doctor_name || o.doctor_code || (o.referred_by === 'external' ? o.referrer_name || 'Outside referral' : o.referred_by === 'self' ? 'Self' : '—'))}</div></div>
        </div>

        ${measured.length ? printSections(measured) : ''}

        ${scans.map((i) => `<div class="lr-scan">
          <h3>${UI.esc(i.test_name)}</h3>
          <div class="block" style="margin-top:4px"><div class="k">Findings</div>
            <p>${UI.esc(i.result_value || 'Not reported.')}</p></div>
          ${i.result_notes ? `<div class="block"><div class="k">Impression</div>
            <p class="strong">${UI.esc(i.result_notes)}</p></div>` : ''}
        </div>`).join('')}

        ${abnormal.some((i) => !isImaging(i)) ? `<div class="block abnormal-summary">
          <div class="k">Outside the reference range</div>
          <div class="abnormal-list">
            ${abnormal.filter((i) => !isImaging(i)).map((i) => {
              const flag = String(i.abnormal_flag || '').toLowerCase();
              const isHigh = flag === 'high' || flag === 'critical';
              const isLow = flag === 'low';
              const cls = isHigh ? 'lr-high' : (isLow ? 'lr-low' : '');
              const flagBadge = flag && flag !== 'normal'
                ? `<span class="abnormal-badge ${cls}">${UI.esc(flag.toUpperCase())}</span>`
                : '';
              return `<div class="abnormal-item">
                <span style="color:#9E1B34;font-size:15px;line-height:1">•</span>
                <span><b>${UI.esc(i.test_name)} — ${UI.esc(i.result_value)} ${UI.esc(i.unit || '')}</b></span>
                ${flagBadge}
              </div>`;
            }).join('')}
          </div>
        </div>` : ''}
        ${o.clinical_notes ? `<div class="block"><div class="k">Clinical notes</div>
          <p>${UI.esc(o.clinical_notes)}</p></div>` : ''}

        ${printNotes(measured)}

        <div class="lr-end">— End of report —</div>

        <div class="stamp-row">
          <div class="stamp"><div class="box"></div>
            <div class="cap">
              ${o.performed_by ? `<b>${UI.esc(o.performed_by.name)}</b><br>Performed by` : 'Performed by'}
            </div></div>
          <div class="stamp"><div class="box"></div>
            <div class="cap">
              ${o.verified_by
        ? `<b>${UI.esc(o.verified_by.name)}</b><br>Verified &amp; released${o.reported_at ? ` · ${UI.esc(UI.dateTime(o.reported_at))}` : ''}`
        : 'Lab in-charge · stamp &amp; signature'}
            </div></div>
        </div>

        <div class="note">
          ${scans.length && !measured.length
        ? (allCardiac
          ? 'This report is an interpretation of the tracing recorded at the time and is not a diagnosis on its own. Please correlate clinically.'
          : 'This report is an opinion on the images acquired and is not a diagnosis on its own. Please correlate clinically.')
        : 'Results relate only to the sample received. Please correlate clinically.'}
        </div>
      </div>
    `;

    UI.printSheet(html, `Report ${o.order_no}`, win, { watermark: false, width: 900, height: 1150 });
  }

  function openReportPdf(orderId) {
    const w = window.open(`/api/lab/orders/${orderId}/pdf`, '_blank');
    if (!w) UI.err('Allow pop-ups to open the PDF report.');
  }

  async function ensureBillDelivery() {
    if (window.BillDelivery && window.BillDelivery.supports && window.BillDelivery.supports('lab_report')) {
      return window.BillDelivery;
    }
    await new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = `/js/bill-delivery.js?v=${Date.now()}`;
      sc.onload = resolve;
      sc.onerror = () => reject(new Error('Could not load WhatsApp delivery module.'));
      document.head.appendChild(sc);
    });
    if (!window.BillDelivery) throw new Error('WhatsApp delivery module failed to initialise.');
    return window.BillDelivery;
  }

  async function deliverReport(o) {
    const bd = await ensureBillDelivery();
    bd.open({
      kind: 'lab_report',
      id: o.id,
      docNo: o.order_no,
      patientName: o.patient_name || `${o.first_name || ''} ${o.last_name || ''}`.trim(),
      suggested: o.whatsapp || o.phone,
      print: () => openReportPdf(o.id),
    });
  }

  /*
   * Printing a report from elsewhere in the app — a report list, a dashboard
   * drill-down — where only the order's id is known. The caller claims the
   * print window on its own click and passes it in.
   */
  APP.printLabReport = (orderId, windowRef = null) => printReport({ id: orderId }, windowRef);

  // Exposed so the browser checks can print a report without hunting for a button.
  window.__printReport = printReport;
  window.__openOrder = openOrder;
  window.__printRequisition = printRequisition;
})();
