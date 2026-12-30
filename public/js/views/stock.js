/*
 * Pharmacy stock register — barcodes, goods received, the register itself and
 * the physical stock take. Mounted as tabs inside the Pharmacy screen, but kept
 * in its own module because the purchase side of the pharmacy is a book of its
 * own: it answers to the supplier and the auditor, not to the patient queue.
 */
(function () {
  'use strict';

  const money = (v) => UI.money(v);
  const fmtQty = (n) => {
    const v = UI.round2(n);
    return Number.isInteger(v) ? UI.num(v) : UI.num(v, 2);
  };
  const ML_FORMS = new Set([
    'injection', 'syrup', 'solution', 'suspension', 'infusion', 'iv_fluid',
    'drops', 'lotion', 'wash', 'liquid', 'shampoo', 'respule',
  ]);
  const drugMeta = (d) => {
    const upp = Math.max(1, Number(d && d.units_per_pack) || 1);
    const f = String((d && d.form) || '').toLowerCase().trim();
    const ps = String((d && d.pack_size) || '').toUpperCase().trim();
    const st = String((d && d.strength) || '').toUpperCase().trim();
    const isTab = f === 'tablet' || f === 'capsule';
    if (isTab) {
      return {
        upp, isMl: false, pack: 'strip', packs: 'strips',
        unit: f === 'capsule' ? 'capsule' : 'tablet',
        unitPlural: f === 'capsule' ? 'capsules' : 'tablets',
        short: f === 'capsule' ? 'cap' : 'tab',
      };
    }
    const isMl = d && d.is_ml !== undefined
      ? Boolean(d.is_ml)
      : (ML_FORMS.has(f) && (
        (upp > 1 && !/AMP/i.test(ps) && !/\d+\s*S$/i.test(ps)) ||
        (!/[*xX]|AMP/.test(ps) && /\b\d+(?:\.\d+)?\s*M{1,2}L\b/.test(ps)) ||
        (!/\/|MG|MCG|GM|IU|%/.test(st) && /^\d+(?:\.\d+)?\s*M{1,2}L$/.test(st))
      ));
    if (isMl) {
      const pack = f === 'injection' ? 'vial' : 'bottle';
      return { upp, isMl: true, pack, packs: pack + 's', unit: 'ml', unitPlural: 'ml', short: 'ml' };
    }
    return { upp, isMl: false, pack: 'pack', packs: 'packs', unit: 'unit', unitPlural: 'units', short: 'unit' };
  };
  const fmtPackBreakdown = (packs, m) => {
    const upp = m.upp;
    const raw = Number(packs) || 0;
    const sign = raw < 0 ? '-' : '';
    const totalUnits = Math.round(Math.abs(raw) * upp);
    const whole = Math.floor(totalUnits / upp);
    const rem = totalUnits - (whole * upp);
    const packWord = whole === 1 ? m.pack : m.packs;
    const unitWord = rem === 1 ? m.unit : m.unitPlural;
    if (whole > 0 && rem > 0) return `${sign}${UI.num(whole)} ${packWord} ${UI.num(rem)} ${unitWord}`;
    if (whole > 0) return `${sign}${UI.num(whole)} ${packWord}`;
    if (rem > 0) return `${sign}${UI.num(rem)} ${unitWord}`;
    return `0 ${m.packs}`;
  };
  const fmtTotalUnits = (packs, m) => {
    const units = Number(packs || 0) * m.upp;
    return m.isMl ? fmtQty(units) : UI.num(Math.round(units));
  };
  const fmtStockCell = (packs, m, { color = '', prefix = '' } = {}) => {
    if (m.upp > 1) {
      const raw = Number(packs) || 0;
      const body = raw < 0 ? fmtPackBreakdown(raw, m) : `${prefix}${fmtPackBreakdown(raw, m)}`;
      const sub = `${raw < 0 ? '' : prefix}${fmtTotalUnits(raw, m)} ${m.short}`;
      return `<b${color ? ` style="${color}"` : ''}>${UI.esc(body)}</b>` +
        `<div class="muted small">${UI.esc(sub)}</div>`;
    }
    const val = Number(packs) || 0;
    const txt = `${val < 0 ? '' : prefix}${fmtQty(val)}`;
    return color ? `<b style="${color}">${txt}</b>` : txt;
  };
  const isPharmacist = () => APP.can(['pharmacy']);
  const isOwner = () => APP.user && APP.user.role === 'owner';
  const canPrint = () => APP.can(['pharmacy', 'nurse', 'reception', 'cashier']);

  // ------------------------------------------------------------------ scan
  /** Renders the shared scan box. `onHit` receives the /scan payload. */
  function scanBox(host, { placeholder = 'Scan or type a barcode…', onHit }) {
    host.innerHTML = `
      <div class="search-row">
        <input type="search" id="sc-code" placeholder="${UI.esc(placeholder)}" autocomplete="off" autofocus>
        <button class="btn sm" id="sc-go">Look up</button>
      </div>
      <div id="sc-out" class="mt"></div>`;
    const input = host.querySelector('#sc-code');
    const out = host.querySelector('#sc-out');

    const lookup = async () => {
      const code = input.value.trim();
      if (!code) return;
      try {
        const hit = await API.get('/api/stock/scan' + API.qs({ code }));
        out.innerHTML = '';
        input.select();
        if (onHit) onHit(hit, out);
      } catch (err) {
        out.innerHTML = `<div class="alert danger">${UI.esc(err.message)}</div>`;
        input.select();
      }
    };

    // Barcode guns type the code and press Enter, so Enter is the whole UX.
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); lookup(); }
    });
    host.querySelector('#sc-go').addEventListener('click', lookup);
    return { lookup, input };
  }

  /**
   * Draw one sticker. A medicine label carries the code we identify the drug
   * by; a batch label additionally carries the batch and expiry, which is what
   * the counter needs to sell the right box.
   */
  function labelCell(r, kind) {
    const code = r.barcode;
    const name = r.drug_name || r.name;
    return `
      <div class="label">
        <div class="label-head">${UI.esc(APP.clinic.name)}</div>
        <div class="label-name">${UI.esc(name)} ${UI.esc(r.strength || '')}</div>
        ${kind === 'batch'
          ? `<div class="label-meta">Batch ${UI.esc(r.batch_no)} · Exp ${UI.esc(UI.date(r.expiry_date))}</div>`
          : `<div class="label-meta">${UI.esc(r.form || '')} ${UI.esc(r.manufacturer || '')}</div>`}
        <div class="label-meta">MRP ${UI.esc(UI.money(r.mrp))}</div>
        ${code ? Barcode.svg(code, { module: 1.5, height: 40, fontSize: 9 })
               : '<div class="label-meta">No barcode — generate one first</div>'}
      </div>`;
  }

  /**
   * A printer-ready sheet. Works on a plain A4 sheet of sticker paper and on a
   * roll label printer alike — the columns setting is what changes between them.
   */
  function printLabels(rows, { kind = 'batch', copies = 1, columns = 1, title = 'Barcode labels' } = {}) {
    if (!rows || !rows.length) return UI.err('Nothing to print.');
    const cols = Number(columns) || 1;
    let cells = '';
    for (const r of rows) {
      for (let i = 0; i < Math.max(1, Number(copies) || 1); i += 1) {
        cells += window.Stickers
          ? Stickers.medicineSticker(r, { batch: kind === 'batch' ? r : null })
          : labelCell(r, kind);
      }
    }
    if (window.Stickers) {
      UI.print(
        Stickers.sheetStyles(50, 25, cols) + Stickers.medicineStyles + `<div class="sheet">${cells}</div>`,
        title,
        { standalone: true, watermark: false, width: 760, height: 620 }
      );
    } else {
      UI.print(`
        <style>
          .labels { display:grid; grid-template-columns:repeat(${cols}, 1fr); gap:4mm; }
          .label { border:1px dashed #999; padding:3mm; text-align:center; page-break-inside:avoid; }
          .label-head { font-size:8px; letter-spacing:1px; text-transform:uppercase; color:#9E1B34; }
          .label-name { font-weight:700; font-size:11px; margin:2px 0; line-height:1.2; }
          .label-meta { font-size:9px; color:#333; }
          .label svg { margin-top:2px; }
        </style>
        <div class="labels">${cells}</div>`, title, { watermark: false });
    }
  }

  /** Ask how many stickers and how they sit on the sheet, then print. */
  function openLabelDialog(rows, kind, title) {
    if (!rows || !rows.length) return UI.err('Nothing to print.');
    if (rows.length === 1 && window.Stickers) {
      return Stickers.open('medicine', rows[0]);
    }
    UI.modal({
      title: title || 'Print barcode labels',
      size: 'narrow',
      body: `<p class="muted">${UI.num(rows.length)} label design(s) ready. Load your sticker sheet or roll,
        then print — the browser's print dialog is where you pick the label printer.</p>
        <form id="lb-form">
          <div class="grid c2">
            ${UI.field({ name: 'copies', label: 'Copies of each', type: 'number', min: 1, value: 1 })}
            ${UI.field({ name: 'columns', label: 'Labels across the page', type: 'number', min: 1, max: 6, value: 1,
              hint: '1 for TSC / thermal roll printer, 3 for A4 sheet' })}
          </div>
        </form>
        <div class="mt" style="max-width:180px">${labelCell(rows[0], kind)}</div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
        <button class="btn" data-act="print">Print</button>`,
      onAction(act, modal) {
        if (act !== 'print') return;
        const v = UI.formValues(modal.querySelector('#lb-form'));
        printLabels(rows, { kind, copies: v.copies, columns: v.columns, title: title || 'Barcode labels' });
      },
    });
  }

  // -------------------------------------------------------------- barcodes
  /**
   * The barcode desk: which medicines can be scanned, which still need a
   * sticker, and the button that prints them.
   */
  async function barcodes(body) {
    body.innerHTML = `
      <div class="card mb"><div class="card-head"><h3>Test a scan</h3>
        <span class="muted small">Point the scanner at a strip — this is what the counter will see</span></div>
        <div class="card-body" id="bc-scan"></div></div>

      <div class="card"><div class="card-head"><h3>Medicine barcodes</h3>
        <input type="search" id="bc-q" placeholder="Search medicines…" style="max-width:220px">
        ${canPrint() ? `
          <button class="btn ghost sm" id="bc-fill">Generate for every medicine missing one</button>
          <button class="btn sm" id="bc-print">Print label sheet</button>` : ''}</div>
        <div id="bc-stats"></div>
        <div class="card-body tight" id="bc-list">${UI.loading()}</div></div>`;

    scanBox(body.querySelector('#bc-scan'), {
      placeholder: 'Scan a medicine or batch label to check it…',
      onHit: (hit, out) => {
        out.innerHTML = `<div class="alert ok">
          Reads as <b>${UI.esc(hit.drug.name)} ${UI.esc(hit.drug.strength || '')}</b>
          — ${UI.esc(hit.onHand)} in stock${hit.match === 'batch'
            ? `, batch ${UI.esc(hit.batch.batch_no)} expiring ${UI.esc(UI.date(hit.batch.expiry_date))}` : ''}.
          ${hit.expired ? '<b> This batch has expired — do not sell it.</b>' : ''}</div>`;
      },
    });

    const selected = new Set();

    const load = async () => {
      try {
        const data = await API.get('/api/stock/barcodes' + API.qs({ q: body.querySelector('#bc-q').value.trim() }));
        body.querySelector('#bc-stats').innerHTML = `
          <div class="grid c3" style="padding:12px 16px 0">
            <div class="stat teal"><div class="label">Medicines</div><div class="value">${UI.num(data.total)}</div></div>
            <div class="stat ok"><div class="label">Scannable</div>
              <div class="value">${UI.num(data.total - data.missing)}</div><div class="foot">Barcode linked or printed</div></div>
            <div class="stat ${data.missing ? 'crimson' : ''}"><div class="label">Still without a code</div>
              <div class="value">${UI.num(data.missing)}</div><div class="foot">Generate and paste a label</div></div>
          </div>`;

        body.querySelector('#bc-list').innerHTML = UI.table([
          { label: '', render: (d) => d.barcode
            ? `<input type="checkbox" data-pick="${d.id}"${selected.has(d.id) ? ' checked' : ''}>` : '' },
          { label: 'Medicine', render: (d) => `<b>${UI.esc(d.name)}</b>` +
            `<div class="muted small"><code>${UI.esc(d.code)}</code> ${UI.esc(d.strength || '')} ${UI.esc(d.form || '')}${d.manufacturer ? ` · <span style="font-weight:600;color:var(--primary,#008080)">${UI.esc(d.manufacturer)}</span>` : ''}</div>` },
          { label: 'MFR', render: (d) => d.mfr ? `<b><span class="badge" style="background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:4px;font-weight:700;font-size:11px">${UI.esc(d.mfr)}</span></b>` : (d.manufacturer ? UI.esc(d.manufacturer) : '—') },
          { label: 'Barcode', render: (d) => d.barcode
            ? `<div style="max-width:160px">${Barcode.svg(d.barcode, { module: 1.2, height: 30, fontSize: 9 })}</div>`
            : UI.badge('No code yet', 'danger') },
          { label: 'On hand', num: true, render: (d) => fmtStockCell(d.on_hand, drugMeta(d)) },
          { label: 'Batch labels', num: true, render: (d) => UI.num(d.labelled_batches) },
          { label: '', render: (d) => !canPrint() ? '' : (d.barcode
            ? `<button class="btn ghost sm" data-one="${d.id}">Print</button>`
            : `<button class="btn sm" data-gen="${d.id}">Generate</button>
               <button class="btn ghost sm" data-link="${d.id}">Scan pack</button>`) },
        ], data.rows, { emptyText: 'No medicine matched.', exportName: 'medicine-barcodes' });

        body._bcLoad = load;
        if (!body._bcBound) {
          body._bcBound = true;
          body.addEventListener('change', (e) => {
            const cb = e.target.closest('[data-pick]');
            if (!cb) return;
            const id = Number(cb.dataset.pick);
            if (cb.checked) selected.add(id); else selected.delete(id);
          });
          body.addEventListener('click', async (e) => {
            const gen = e.target.closest('[data-gen]');
            if (gen) {
              const drug = await API.post(`/api/stock/barcodes/drug/${gen.dataset.gen}/generate`, {});
              UI.ok(`${drug.name} is now ${drug.barcode}.`);
              await body._bcLoad();
              if (window.Stickers) Stickers.open('medicine', drug);
              else openLabelDialog([drug], 'drug', `Labels for ${drug.name}`);
              return;
            }
            const link = e.target.closest('[data-link]');
            if (link) {
              const code = prompt('Scan the barcode printed on the pack:');
              if (!code || !code.trim()) return;
              await API.post(`/api/stock/barcodes/drug/${link.dataset.link}`, { barcode: code.trim() });
              UI.ok('Pack barcode linked.');
              body._bcLoad();
              return;
            }
            const one = e.target.closest('[data-one]');
            if (one) {
              const rows = await API.get('/api/stock/labels/drugs' + API.qs({ drugIds: one.dataset.one }));
              if (!rows || !rows.length) return UI.err('Medicine not found.');
              if (window.Stickers) Stickers.open('medicine', rows[0]);
              else openLabelDialog(rows, 'drug', `Labels for ${rows[0].name}`);
            }
          });
        }
      } catch (err) {
        body.querySelector('#bc-list').innerHTML = `<div class="alert danger" style="margin:16px">${UI.esc(err.message)}</div>`;
      }
    };

    let t;
    body.querySelector('#bc-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 220); });

    const fill = body.querySelector('#bc-fill');
    if (fill) fill.addEventListener('click', async () => {
      if (!await UI.confirm('Generate a barcode for every medicine that has none? ' +
        'You can then print the sheet and paste one on each pack.', { title: 'Generate barcodes' })) return;
      const res = await API.post('/api/stock/barcodes/generate-missing', {});
      UI.ok(res.generated ? `${res.generated} barcode(s) generated.` : 'Every medicine already has a barcode.');
      await load();
      if (res.generated) {
        const rows = await API.get('/api/stock/labels/drugs' + API.qs({ drugIds: res.drugs.map((d) => d.id).join(',') }));
        openLabelDialog(rows, 'drug', 'Labels for the new barcodes');
      }
    });

    const printAll = body.querySelector('#bc-print');
    if (printAll) printAll.addEventListener('click', async () => {
      const rows = await API.get('/api/stock/labels/drugs' +
        (selected.size ? API.qs({ drugIds: [...selected].join(',') }) : ''));
      openLabelDialog(rows, 'drug', selected.size ? 'Labels for the selected medicines' : 'Labels for every medicine');
    });

    await load();
  }

  // ------------------------------------------------------------- purchases
  async function purchases(body) {
    body.innerHTML = UI.loading();
    const puDr = UI.dateRangeFilter({
      id: 'pu-date',
      defaultToday: true,
      onChange: () => loadPurchases(),
    });
    const d0 = puDr.get();
    const [data, holds] = await Promise.all([
      API.get('/api/stock/purchases' + API.qs({ from: d0.from, to: d0.to, limit: 500 })),
      API.get('/api/stock/purchases/holds').catch(() => []),
    ]);
    let heldRows = holds || [];
    body.innerHTML = `
      <div class="grid c3 mb">
        <div class="stat teal"><div class="label">Goods-received notes</div>
          <div class="value" id="pu-count">${UI.num(data.rows.length)}</div><div class="foot">Most recent first</div></div>
        <div class="stat crimson"><div class="label">Purchases booked</div>
          <div class="value">${money(data.totals.net)}</div><div class="foot">All suppliers</div></div>
        <div class="stat orange"><div class="label">Owed to suppliers</div>
          <div class="value">${money(data.totals.outstanding)}</div><div class="foot">Unpaid invoices</div></div>
      </div>
      <div id="pu-holds" class="mb"></div>
      <div class="card"><div class="card-head"><h3>Goods received</h3>
        <button class="btn ghost sm" id="pu-suppliers">Suppliers</button>
        ${isPharmacist() ? '<button class="btn sm" id="pu-new">+ Record goods received</button>' : ''}</div>
        <div class="card-body tight" id="pu-list"></div></div>`;

    const holdsHost = body.querySelector('#pu-holds');
    const drawHolds = () => {
      if (!holdsHost) return;
      if (!heldRows.length) { holdsHost.innerHTML = ''; return; }
      holdsHost.innerHTML = `
        <div class="card">
          <div class="card-head"><h3>Held deliveries</h3>
            <span class="muted small">${UI.num(heldRows.length)} parked — reopen to continue booking</span></div>
          <div class="card-body tight">
            ${UI.table([
              { label: 'Ref', render: (h) => `<code>${UI.esc(h.hold_no)}</code>` },
              { label: 'Reference', render: (h) => `<b>${UI.esc(h.note || '—')}</b>` },
              { label: 'Supplier', render: (h) => (h.supplier_name
                ? `<b>${UI.esc(h.supplier_name)}</b>${h.invoice_no ? `<div class="muted small">${UI.esc(h.invoice_no)}</div>` : ''}`
                : (h.invoice_no ? UI.esc(h.invoice_no) : '<span class="muted">—</span>')) },
              { label: 'Medicines', render: (h) => `<div class="small">${UI.esc((h.items || [])
                .map((it) => `${it.drugName || `#${it.drugId}`} × ${it.qty}`).join(', '))}</div>` },
              { label: 'Est.', num: true, render: (h) => money(h.total_estimate) },
              { label: 'Held', render: (h) => `${UI.esc(UI.ago(h.created_at))}` +
                (h.held_by_name ? `<div class="muted small">${UI.esc(h.held_by_name)}</div>` : '') },
              { label: '', action: true, render: (h) => isPharmacist()
                ? `<div class="btn-row nowrap">
                    <button type="button" class="btn teal sm" data-reopen-pu-hold="${h.id}">Reopen</button>
                    <button type="button" class="btn ghost sm" data-discard-pu-hold="${h.id}">Discard</button>
                  </div>`
                : '' },
            ], heldRows, { paginate: false })}
          </div>
        </div>`;
    };
    const loadHolds = async () => {
      heldRows = await API.get('/api/stock/purchases/holds').catch(() => []);
      drawHolds();
    };
    drawHolds();

    holdsHost.addEventListener('click', async (e) => {
      const reopenBtn = e.target.closest('[data-reopen-pu-hold]');
      if (reopenBtn) {
        const holdId = Number(reopenBtn.dataset.reopenPuHold);
        reopenBtn.disabled = true;
        try {
          const held = await API.post(`/api/stock/purchases/holds/${holdId}/reopen`);
          openGrn(() => purchases(body), held);
        } catch (err) {
          UI.err(err.message);
        } finally {
          reopenBtn.disabled = false;
        }
        return;
      }
      const discardBtn = e.target.closest('[data-discard-pu-hold]');
      if (discardBtn) {
        const holdId = Number(discardBtn.dataset.discardPuHold);
        const ok = await UI.confirm('Discard this held delivery draft?', { title: 'Discard held delivery' });
        if (!ok) return;
        discardBtn.disabled = true;
        try {
          await API.del(`/api/stock/purchases/holds/${holdId}`);
          UI.ok('Held delivery discarded.');
          await loadHolds();
        } catch (err) {
          UI.err(err.message);
          discardBtn.disabled = false;
        }
      }
    });

    const listHost = body.querySelector('#pu-list');
    const drawPurchases = (rows) => {
      const cntEl = body.querySelector('#pu-count');
      if (cntEl) cntEl.textContent = UI.num(rows.length);
      listHost.innerHTML = UI.table([
        { label: 'GRN', render: (r) => `<code>${UI.esc(r.grn_no)}</code>` },
        { label: 'Supplier', render: (r) => `<b>${UI.esc(r.supplier_name)}</b>` +
          `<div class="muted small">${UI.esc(r.invoice_no || 'no invoice number')}</div>` },
        { label: 'Received', render: (r) => UI.esc(UI.dateTime(r.received_at)) },
        { label: 'Lines', num: true, render: (r) => UI.esc(r.lines) },
        { label: 'Net', num: true, render: (r) => money(r.net) },
        { label: 'Paid', num: true, render: (r) => money(r.paid) },
        { label: 'Status', render: (r) => UI.statusBadge(r.status) },
        { label: '', render: (r) => `<button class="btn ghost sm" data-grn="${r.id}">Open</button>` },
      ], rows, {
        emptyText: 'No goods-received note recorded for this date range.',
        exportName: 'stock-purchases',
        prependFilters: puDr.render(),
        keepBar: true,
      });
    };
    const loadPurchases = async () => {
      listHost.innerHTML = UI.loading();
      const d = puDr.get();
      const res = await API.get('/api/stock/purchases' + API.qs({ from: d.from, to: d.to, limit: 500 }));
      drawPurchases(res.rows || []);
    };
    puDr.bind(listHost);
    drawPurchases(data.rows || []);

    if (!body._puGrnBound) {
      body._puGrnBound = true;
      body.addEventListener('click', (e) => {
        const b = e.target.closest('[data-grn]');
        if (b) openPurchase(Number(b.dataset.grn), () => purchases(body));
      });
    }
    body.querySelector('#pu-suppliers').addEventListener('click', openSuppliers);
    const add = body.querySelector('#pu-new');
    if (add) add.addEventListener('click', () => openGrn(() => purchases(body)));
  }

  async function openPurchase(id, onRefresh) {
    const p = await API.get(`/api/stock/purchases/${id}`);
    UI.modal({
      title: `Goods received ${p.grn_no}`,
      size: 'wide',
      body: `
        <div class="grid c3 mb">
          <div><div class="muted small">Supplier</div><b>${UI.esc(p.supplier_name)}</b>
            <div class="muted small">${UI.esc(p.gstin || '')}</div></div>
          <div><div class="muted small">Supplier invoice</div><b>${UI.esc(p.invoice_no || '—')}</b>
            <div class="muted small">${UI.esc(p.invoice_date ? UI.date(p.invoice_date) : '')}</div></div>
          <div><div class="muted small">Received by</div><b>${UI.esc(p.received_by || '—')}</b>
            <div class="muted small">${UI.esc(UI.dateTime(p.received_at))}</div></div>
        </div>
        ${UI.table([
          { label: 'Medicine', render: (i) => `<b>${UI.esc(i.drug_name)}</b>` +
            `<div class="muted small">${UI.esc(i.strength || '')} ${UI.esc(i.form || '')}${i.manufacturer ? ` · <span style="font-weight:600;color:var(--primary,#008080)">${UI.esc(i.manufacturer)}</span>` : ''}</div>` },
          { label: 'MFR', render: (i) => i.mfr ? `<b><span class="badge" style="background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:4px;font-weight:700;font-size:11px">${UI.esc(i.mfr)}</span></b>` : (i.manufacturer ? UI.esc(i.manufacturer) : '—') },
          { label: 'HSN', render: (i) => i.hsn ? `<code>${UI.esc(i.hsn)}</code>` : '—' },
          { label: 'Batch', render: (i) => `${UI.esc(i.batch_no)}<div class="muted small">Exp ${UI.esc(UI.date(i.expiry_date))}</div>` },
          { label: 'Barcode', render: (i) => i.barcode ? `<code>${UI.esc(i.barcode)}</code>` : '—' },
          { label: 'Qty', num: true, render: (i) => `${UI.esc(i.qty)}${i.free_qty ? ` + ${UI.esc(i.free_qty)} free` : ''}${i.pack_size ? `<div class="muted small">Pack: ${UI.esc(i.pack_size)}</div>` : ''}` },
          { label: 'Rate (Cost)', num: true, render: (i) => money(i.purchase_price) },
          { label: 'MRP', num: true, render: (i) => money(i.mrp) },
          { label: 'Amount', num: true, render: (i) => money(i.amount) },
        ], p.items)}
        <div class="totals mt">
          <div class="line"><span>Gross</span><span>${money(p.gross)}</span></div>
          <div class="line"><span>Discount</span><span>− ${money(p.discount)}</span></div>
          <div class="line"><span>Tax</span><span>${money(p.tax)}</span></div>
          <div class="line grand"><span>Net</span><span>${money(p.net)}</span></div>
          <div class="line"><span>Paid</span><span>${money(p.paid)}</span></div>
          <div class="line"><span>Outstanding</span><span>${money(p.net - p.paid)}</span></div>
        </div>`,
      footer: `<button class="btn ghost" data-act="labels">Print batch labels</button>
        ${(isOwner() || isPharmacist()) ? '<button class="btn" style="background:#0284c7;color:#fff;border-color:#0284c7" data-act="edit">✏ Edit & Update</button>' : ''}
        ${isPharmacist() && p.net - p.paid > 0.009 ? '<button class="btn" data-act="pay">Record a payment</button>' : ''}
        <button class="btn ghost" data-act="__close">Close</button>`,
      async onAction(act) {
        if (act === 'edit') {
          UI.closeAllModals();
          editPurchase(p, () => {
            openPurchase(p.id, onRefresh);
            if (onRefresh) onRefresh();
          });
          return 'close';
        }
        if (act === 'labels') {
          const ids = p.items.map((i) => i.batch_id).filter(Boolean).join(',');
          if (!ids) return 'keep';
          openLabelDialog(await API.get('/api/stock/labels' + API.qs({ batchIds: ids })), 'batch', 'Batch labels');
          return 'keep';
        }
        if (act === 'pay') {
          const amount = prompt(`Amount paid to ${p.supplier_name} (outstanding ${p.net - p.paid}):`);
          if (amount === null) return 'keep';
          await API.post(`/api/stock/purchases/${p.id}/pay`, { amount });
          UI.ok('Payment recorded.');
          APP.reload();
        }
      },
    });
  }

  /**
   * Edit purchase modal — permitted for owner, admin, and pharmacy roles.
   * Allows correcting supplier invoice details, medicine name, MFR, HSN, batch numbers,
   * expiry dates, quantities, rates, MRPs, discounts, and GST taxes.
   */
  function editPurchase(p, onDone) {
    if (!isOwner() && !isPharmacist()) {
      UI.err('Only the owner, admin, or pharmacy role is permitted to edit and update purchases.');
      return;
    }

    const items = p.items || [];
    const rowsHtml = items.map((it, idx) => `
      <tr data-row="${idx}">
        <td style="min-width:180px">
          <input type="hidden" name="id" value="${it.id || ''}">
          <input type="hidden" name="drug_id" value="${it.drug_id}">
          <input type="text" name="drug_name" class="input sm" value="${UI.esc(it.drug_name || '')}" style="width:100%;font-weight:600;font-size:12px;padding:4px 6px;height:28px" title="Medicine Name" placeholder="Medicine Name">
          <div class="muted small">${UI.esc(it.strength || '')} ${UI.esc(it.form || '')}</div>
        </td>
        <td><input type="text" name="mfr" class="input sm" value="${UI.esc(it.mfr || '')}" style="width:75px;text-transform:uppercase;font-size:11px;font-weight:700;padding:4px 6px;height:28px" placeholder="MFR"></td>
        <td><input type="text" name="hsn" class="input sm" value="${UI.esc(it.hsn || '')}" style="width:85px;font-size:11px;padding:4px 6px;height:28px" placeholder="HSN"></td>
        <td><input type="text" name="batch_no" class="input sm" value="${UI.esc(it.batch_no || '')}" required style="width:110px;font-size:11px;font-weight:700;padding:4px 6px;height:28px" placeholder="Batch No"></td>
        <td><input type="date" name="expiry_date" class="input sm" value="${(it.expiry_date || '').slice(0, 10)}" required style="width:125px;font-size:11px;padding:4px 6px;height:28px"></td>
        <td><input type="number" name="qty" class="input sm" value="${it.qty != null ? it.qty : 0}" min="0" step="1" required style="width:65px;font-size:11px;text-align:right;padding:4px 6px;height:28px"></td>
        <td><input type="number" name="free_qty" class="input sm" value="${it.free_qty != null ? it.free_qty : 0}" min="0" step="1" style="width:60px;font-size:11px;text-align:right;padding:4px 6px;height:28px"></td>
        <td><input type="number" name="purchase_price" class="input sm" value="${it.purchase_price != null ? it.purchase_price : 0}" min="0" step="0.01" required style="width:80px;font-size:11px;text-align:right;padding:4px 6px;height:28px"></td>
        <td><input type="number" name="mrp" class="input sm" value="${it.mrp != null ? it.mrp : 0}" min="0" step="0.01" required style="width:80px;font-size:11px;text-align:right;padding:4px 6px;height:28px"></td>
        <td><input type="number" name="discount_pct" class="input sm" value="${it.discount_pct != null ? it.discount_pct : 0}" min="0" max="100" step="0.01" style="width:60px;font-size:11px;text-align:right;padding:4px 6px;height:28px"></td>
        <td><input type="number" name="tax_pct" class="input sm" value="${it.tax_pct != null ? it.tax_pct : 0}" min="0" max="100" step="0.01" style="width:60px;font-size:11px;text-align:right;padding:4px 6px;height:28px"></td>
        <td style="text-align:right;font-weight:700;font-size:12px;padding-right:6px" class="row-amt">${money(it.amount)}</td>
      </tr>
    `).join('');

    const existingLineDisc = items.reduce((sum, it) => {
      const lg = (Number(it.qty) || 0) * (Number(it.purchase_price) || 0);
      return sum + Math.round(lg * ((Number(it.discount_pct) || 0) / 100) * 100) / 100;
    }, 0);
    const initialHeadDisc = Math.max(0, Math.round((Number(p.discount || 0) - existingLineDisc) * 100) / 100);

    UI.modal({
      title: `Edit Goods Received ${p.grn_no} (Owner correction)`,
      size: 'wide',
      body: `
        <div class="mb">
          <div class="alert info" style="margin-bottom:12px;padding:8px 12px;font-size:12px;">
            <b>Owner correction:</b> Modify supplier invoice details, medicine name, MFR, HSN, batch numbers, expiry dates, quantities, rates, MRPs, or taxes. Batches and stock records will automatically adjust.
          </div>
          <form id="ep-head" class="grid c3" style="gap:10px;margin-bottom:12px">
            <div>
              <label class="small muted">Supplier</label>
              <input type="text" class="input sm" value="${UI.esc(p.supplier_name)}" disabled style="background:var(--bg-subtle,#f1f5f9)">
            </div>
            <div>
              <label class="small muted">Supplier Invoice No.</label>
              <input type="text" name="invoice_no" class="input sm" value="${UI.esc(p.invoice_no || '')}" required>
            </div>
            <div>
              <label class="small muted">Invoice Date</label>
              <input type="date" name="invoice_date" class="input sm" value="${UI.esc((p.invoice_date || '').slice(0, 10))}">
            </div>
          </form>
        </div>

        <div style="overflow-x:auto;max-height:380px;border:1px solid var(--border,#e2e8f0);border-radius:6px;padding:2px">
          <table class="table tight" id="ep-table" style="width:100%;font-size:12px;white-space:nowrap;margin-bottom:0">
            <thead>
              <tr style="background:var(--bg-subtle,#f8fafc)">
                <th style="min-width:180px">Medicine</th>
                <th style="width:75px">MFR</th>
                <th style="width:85px">HSN</th>
                <th style="width:110px">Batch *</th>
                <th style="width:125px">Expiry *</th>
                <th style="width:65px;text-align:right">Qty</th>
                <th style="width:60px;text-align:right">Free</th>
                <th style="width:80px;text-align:right">Rate (₹)</th>
                <th style="width:80px;text-align:right">MRP (₹)</th>
                <th style="width:60px;text-align:right">Disc %</th>
                <th style="width:60px;text-align:right">GST %</th>
                <th style="width:85px;text-align:right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>

        <form id="ep-foot" class="grid c2 mt" style="gap:12px;align-items:start">
          <div>
            <div style="margin-bottom:8px">
              <label class="small muted">Invoice-level discount</label>
              <div style="display:flex;align-items:center;gap:6px;margin-top:2px">
                <input type="hidden" name="discountMode" value="amount">
                <input type="number" name="discount" class="input sm" step="0.01" min="0" value="${initialHeadDisc}" placeholder="0"
                  style="flex:1;min-width:0;text-align:right;font-size:12px;padding:4px 8px;height:30px">
                <div role="group" aria-label="Invoice-level discount type" style="display:inline-flex;flex-shrink:0;border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px #cbd5e1">
                  <button type="button" data-ep-head-disc-mode="amount"
                    style="border:0;padding:7px 10px;font-size:12px;line-height:1;cursor:pointer;background:#1d4ed8;color:#fff;font-weight:700">₹</button>
                  <button type="button" data-ep-head-disc-mode="pct"
                    style="border:0;border-left:1px solid #cbd5e1;padding:7px 10px;font-size:12px;line-height:1;cursor:pointer;background:#fff;color:#334155;font-weight:600">%</button>
                </div>
              </div>
              <div id="ep-head-disc-hint" class="muted small" style="margin-top:2px"></div>
            </div>
            <label class="small muted">Notes</label>
            <textarea name="notes" class="input sm" rows="2" style="font-size:12px">${UI.esc(p.notes || '')}</textarea>
          </div>
          <div class="totals" id="ep-totals" style="margin-top:0">
            <div class="line"><span>Gross</span><span id="ep-gross">${money(p.gross)}</span></div>
            <div class="line"><span>Discount</span><span id="ep-disc">− ${money(p.discount)}</span></div>
            <div class="line"><span>Tax</span><span id="ep-tax">${money(p.tax)}</span></div>
            <div class="line grand"><span>Net</span><span id="ep-net">${money(p.net)}</span></div>
            <div class="line"><span>Paid</span><span>${money(p.paid)}</span></div>
            <div class="line"><span>Outstanding</span><span id="ep-out">${money(p.net - p.paid)}</span></div>
          </div>
        </form>
      `,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
        <button class="btn" style="background:#0284c7;color:#fff;border-color:#0284c7" data-act="save">Save & Update purchase</button>`,
      onMount(modal) {
        const table = modal.querySelector('#ep-table');
        const foot = modal.querySelector('#ep-foot');
        const headDiscHint = modal.querySelector('#ep-head-disc-hint');

        const recalculate = () => {
          let gross = 0;
          let lineDisc = 0;
          let tax = 0;

          const rows = table.querySelectorAll('tbody tr');
          rows.forEach((tr) => {
            const qty = parseFloat(tr.querySelector('[name=qty]').value) || 0;
            const rate = parseFloat(tr.querySelector('[name=purchase_price]').value) || 0;
            const dPct = parseFloat(tr.querySelector('[name=discount_pct]').value) || 0;
            const tPct = parseFloat(tr.querySelector('[name=tax_pct]').value) || 0;

            const lineGross = qty * rate;
            const ld = Math.round(lineGross * (dPct / 100) * 100) / 100;
            const lineTax = Math.round((lineGross - ld) * (tPct / 100) * 100) / 100;
            const lineAmt = Math.round((lineGross - ld + lineTax) * 100) / 100;

            const amtCell = tr.querySelector('.row-amt');
            if (amtCell) amtCell.textContent = money(lineAmt);

            gross += lineGross;
            lineDisc += ld;
            tax += lineTax;
          });

          const preHeadNet = Math.max(0, gross - lineDisc + tax);
          const headDiscMode = foot.querySelector('[name=discountMode]').value === 'pct' ? 'pct' : 'amount';
          const rawHeadDisc = Math.max(parseFloat(foot.querySelector('[name=discount]').value) || 0, 0);
          const headDisc = headDiscMode === 'pct'
            ? Math.min(preHeadNet, Math.round(preHeadNet * (rawHeadDisc / 100) * 100) / 100)
            : Math.min(preHeadNet, Math.round(rawHeadDisc * 100) / 100);

          if (headDiscHint) {
            headDiscHint.textContent = headDiscMode === 'pct' && rawHeadDisc > 0
              ? `= ${UI.money(headDisc)} off ${UI.money(preHeadNet)}`
              : '';
          }

          const totalDisc = Math.round((lineDisc + headDisc) * 100) / 100;
          const net = Math.round((gross - totalDisc + tax) * 100) / 100;
          const paid = Number(p.paid || 0);

          modal.querySelector('#ep-gross').textContent = money(gross);
          modal.querySelector('#ep-disc').textContent = '− ' + money(totalDisc);
          modal.querySelector('#ep-tax').textContent = money(tax);
          modal.querySelector('#ep-net').textContent = money(net);
          modal.querySelector('#ep-out').textContent = money(net - paid);
        };

        const setEpHeadDiscMode = (nextMode) => {
          const mode = nextMode === 'pct' ? 'pct' : 'amount';
          foot.querySelector('[name=discountMode]').value = mode;
          foot.querySelectorAll('[data-ep-head-disc-mode]').forEach((b) => {
            const active = b.dataset.epHeadDiscMode === mode;
            b.style.background = active ? '#1d4ed8' : '#fff';
            b.style.color = active ? '#fff' : '#334155';
            b.style.fontWeight = active ? '700' : '600';
          });
          recalculate();
        };
        foot.querySelectorAll('[data-ep-head-disc-mode]').forEach((b) => {
          b.addEventListener('click', () => setEpHeadDiscMode(b.dataset.epHeadDiscMode));
        });
        foot.querySelector('[name=discount]').addEventListener('input', recalculate);

        table.addEventListener('input', (e) => {
          if (['qty', 'purchase_price', 'discount_pct', 'tax_pct'].includes(e.target.name)) {
            recalculate();
          }
        });
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const head = modal.querySelector('#ep-head');
        if (!head.reportValidity()) return 'keep';

        const rows = Array.from(modal.querySelectorAll('#ep-table tbody tr'));
        const items = [];
        for (const tr of rows) {
          const batchNo = tr.querySelector('[name=batch_no]').value.trim();
          const expDate = tr.querySelector('[name=expiry_date]').value;
          if (!batchNo) {
            UI.err('Batch number is required for all lines.');
            tr.querySelector('[name=batch_no]').focus();
            return 'keep';
          }
          if (!expDate) {
            UI.err(`Expiry date is required for batch ${batchNo}.`);
            tr.querySelector('[name=expiry_date]').focus();
            return 'keep';
          }
          items.push({
            id: tr.querySelector('[name=id]').value || undefined,
            drug_id: tr.querySelector('[name=drug_id]').value,
            drug_name: tr.querySelector('[name=drug_name]').value.trim(),
            mfr: tr.querySelector('[name=mfr]').value.trim().toUpperCase(),
            hsn: tr.querySelector('[name=hsn]').value.trim(),
            batch_no: batchNo,
            expiry_date: expDate,
            qty: parseFloat(tr.querySelector('[name=qty]').value) || 0,
            free_qty: parseFloat(tr.querySelector('[name=free_qty]').value) || 0,
            purchase_price: parseFloat(tr.querySelector('[name=purchase_price]').value) || 0,
            mrp: parseFloat(tr.querySelector('[name=mrp]').value) || 0,
            discount_pct: parseFloat(tr.querySelector('[name=discount_pct]').value) || 0,
            tax_pct: parseFloat(tr.querySelector('[name=tax_pct]').value) || 0,
          });
        }

        const foot = modal.querySelector('#ep-foot');
        const payload = {
          invoice_no: head.querySelector('[name=invoice_no]').value.trim(),
          invoice_date: head.querySelector('[name=invoice_date]').value,
          discount: Math.max(parseFloat(foot.querySelector('[name=discount]').value) || 0, 0),
          discountMode: foot.querySelector('[name=discountMode]').value === 'pct' ? 'pct' : 'amount',
          notes: foot.querySelector('[name=notes]').value.trim(),
          items,
        };

        try {
          await API.put(`/api/stock/purchases/${p.id}`, payload);
          UI.ok('Goods received note updated successfully.');
          UI.closeAllModals();
          if (onDone) onDone();
        } catch (err) {
          UI.err(err.message || 'Failed to update purchase');
          return 'keep';
        }
      },
    });
  }

  /** The goods-received note: one supplier invoice, many batches. */
  async function openGrn(onDone, initialHold = null) {
    const [suppliers, drugs] = await Promise.all([
      API.get('/api/stock/suppliers'),
      API.get('/api/pharmacy/drugs?limit=all'),
    ]);
    if (!suppliers.filter((s) => s.active).length) {
      UI.warn('Add a supplier first — every delivery is booked against one.');
      return openSuppliers();
    }
    const lines = initialHold && Array.isArray(initialHold.items)
      ? initialHold.items.map((it) => ({ ...it }))
      : [];

    UI.modal({
      title: 'Record goods received',
      size: 'wide',
      body: `
        <form id="gr-head">
          <div class="grid c4">
            ${UI.field({ name: 'supplierId', label: 'Supplier', required: true,
              options: [{ value: '', label: '— select —' }].concat(
                suppliers.filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))) })}
            ${UI.field({ name: 'invoiceNo', label: 'Supplier invoice no.' })}
            ${UI.field({ name: 'invoiceDate', label: 'Invoice date', type: 'date' })}
            ${UI.field({ name: 'dueDate', label: 'Payment due', type: 'date' })}
          </div>
        </form>
        <div class="card"><div class="card-head"><h3>Medicines delivered</h3></div>
          <div class="card-body">
            <form id="gr-line">
              <div class="grid c4">
                ${UI.field({ name: 'drugId', label: 'Medicine', required: true,
                  options: [{ value: '', label: '— select —' }].concat(
                    drugs.map((d) => {
                      const m = drugMeta(d);
                      return { value: d.id, label: `${d.name} ${d.strength || ''}${m.upp > 1 ? ` (${m.upp} ${m.short}/${m.pack})` : ''}`.trim() };
                    })) })}
                ${UI.field({ name: 'batchNo', label: 'Batch number', required: true })}
                ${UI.field({ name: 'expiryDate', label: 'Expiry', type: 'date', required: true })}
                ${UI.field({ name: 'qty', label: 'Quantity (Strips / Bottles)', type: 'number', min: 1, required: true })}
              </div>
              <div class="grid c4">
                ${UI.field({ name: 'freeQty', label: 'Free quantity (Packs)', type: 'number', min: 0, value: 0 })}
                ${UI.field({ name: 'purchasePrice', label: 'Cost per pack (₹)', type: 'number', step: '0.01' })}
                ${UI.field({ name: 'mrp', label: 'MRP per pack (₹)', type: 'number', step: '0.01' })}
                <div class="field">
                  <label>Discount</label>
                  <div style="display:flex;align-items:center;gap:6px">
                    <input type="hidden" name="discountMode" value="pct">
                    <input type="number" name="discountValue" step="0.01" min="0" value="0" placeholder="0"
                      style="flex:1;min-width:0;text-align:right;border-radius:8px;padding:8px 10px">
                    <div role="group" aria-label="Discount type" style="display:inline-flex;flex-shrink:0;border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px #cbd5e1">
                      <button type="button" data-gr-disc-mode="amount"
                        style="border:0;padding:8px 11px;font-size:12px;line-height:1;cursor:pointer;background:#fff;color:#334155;font-weight:600">₹</button>
                      <button type="button" data-gr-disc-mode="pct"
                        style="border:0;border-left:1px solid #cbd5e1;padding:8px 11px;font-size:12px;line-height:1;cursor:pointer;background:#1d4ed8;color:#fff;font-weight:700">%</button>
                    </div>
                  </div>
                </div>
              </div>
              <div id="gr-pricing-helper" style="background:#f0fdf4;border:1px solid #bbf7d0;padding:6px 12px;border-radius:6px;margin:8px 0;color:#166534;font-size:12px">
                Select a medicine to view unit breakdown.
              </div>
              <div class="grid c3">
                ${UI.field({ name: 'taxPct', label: 'GST %', type: 'number', step: '0.01', value: 12 })}
                ${UI.field({ name: 'packBarcode', label: 'Pack barcode',
                  hint: 'Scan the EAN on the strip — links it to this medicine for good' })}
                ${UI.field({ name: 'barcode', label: 'Batch barcode',
                  hint: 'Leave blank and we print our own label' })}
              </div>
              <button class="btn ghost sm" type="submit">+ Add this line</button>
            </form>
            <div id="gr-lines" class="mt"></div>
          </div>
        </div>
        <form id="gr-foot">
          <div class="grid c2">
            <div class="field">
              <label>Invoice-level discount</label>
              <div style="display:flex;align-items:center;gap:6px">
                <input type="hidden" name="discountMode" value="amount">
                <input type="number" name="discount" step="0.01" min="0" value="0" placeholder="0"
                  style="flex:1;min-width:0;text-align:right;border-radius:8px;padding:8px 10px">
                <div role="group" aria-label="Invoice-level discount type" style="display:inline-flex;flex-shrink:0;border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px #cbd5e1">
                  <button type="button" data-gr-head-disc-mode="amount"
                    style="border:0;padding:8px 11px;font-size:12px;line-height:1;cursor:pointer;background:#1d4ed8;color:#fff;font-weight:700">₹</button>
                  <button type="button" data-gr-head-disc-mode="pct"
                    style="border:0;border-left:1px solid #cbd5e1;padding:8px 11px;font-size:12px;line-height:1;cursor:pointer;background:#fff;color:#334155;font-weight:600">%</button>
                </div>
              </div>
              <div id="gr-head-disc-hint" class="muted small" style="margin-top:3px"></div>
            </div>
            ${UI.field({ name: 'paid', label: 'Paid now', type: 'number', step: '0.01', value: 0 })}
          </div>
          ${UI.field({ name: 'notes', label: 'Notes', rows: 2 })}
        </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
        <button class="btn ghost" data-act="hold">Hold delivery</button>
        <button class="btn" data-act="save">Book the delivery</button>`,
      async beforeClose() {
        if (!lines.length) return true;
        return UI.confirm(
          'You have not held or booked this delivery. Closing now will clear the entered medicines.',
          { title: 'Unsaved delivery', okLabel: 'Close & clear', cancelLabel: 'Keep editing', danger: true }
        );
      },
      onMount(modal) {
        const footForm = modal.querySelector('#gr-foot');
        const headDiscHint = modal.querySelector('#gr-head-disc-hint');
        const updateHeadDiscHint = () => {
          if (!headDiscHint) return;
          const mode = footForm.querySelector('[name=discountMode]').value === 'pct' ? 'pct' : 'amount';
          const raw = Math.max(Number(footForm.querySelector('[name=discount]').value) || 0, 0);
          if (mode === 'pct' && raw > 0) {
            const preHeadNet = Math.max(0, lines.reduce((sum, l) => sum + lineAmount(l), 0));
            const amt = Math.min(preHeadNet, Math.round(preHeadNet * (raw / 100) * 100) / 100);
            headDiscHint.textContent = `= ${UI.money(amt)} off ${UI.money(preHeadNet)}`;
          } else {
            headDiscHint.textContent = '';
          }
        };
        const setGrHeadDiscMode = (nextMode) => {
          const mode = nextMode === 'pct' ? 'pct' : 'amount';
          footForm.querySelector('[name=discountMode]').value = mode;
          footForm.querySelectorAll('[data-gr-head-disc-mode]').forEach((b) => {
            const active = b.dataset.grHeadDiscMode === mode;
            b.style.background = active ? '#1d4ed8' : '#fff';
            b.style.color = active ? '#fff' : '#334155';
            b.style.fontWeight = active ? '700' : '600';
          });
          updateHeadDiscHint();
        };
        footForm.querySelectorAll('[data-gr-head-disc-mode]').forEach((b) => {
          b.addEventListener('click', () => setGrHeadDiscMode(b.dataset.grHeadDiscMode));
        });
        footForm.querySelector('[name=discount]').addEventListener('input', updateHeadDiscHint);

        if (initialHold) {
          const headForm = modal.querySelector('#gr-head');
          if (initialHold.supplier_id) headForm.querySelector('[name=supplierId]').value = String(initialHold.supplier_id);
          if (initialHold.invoice_no) headForm.querySelector('[name=invoiceNo]').value = initialHold.invoice_no;
          if (initialHold.invoice_date) headForm.querySelector('[name=invoiceDate]').value = String(initialHold.invoice_date).slice(0, 10);
          if (initialHold.due_date) headForm.querySelector('[name=dueDate]').value = String(initialHold.due_date).slice(0, 10);
          if (initialHold.discount) footForm.querySelector('[name=discount]').value = String(initialHold.discount);
          if (initialHold.discountMode) setGrHeadDiscMode(initialHold.discountMode);
          if (initialHold.paid) footForm.querySelector('[name=paid]').value = String(initialHold.paid);
          if (initialHold.notes) footForm.querySelector('[name=notes]').value = initialHold.notes;
        }
        const host = modal.querySelector('#gr-lines');
        const lineForm = modal.querySelector('#gr-line');

        const draw = () => {
          host.innerHTML = lines.length ? UI.table([
            { label: 'Medicine', render: (l) => UI.esc(l.drugName) },
            { label: 'Batch', render: (l) => `${UI.esc(l.batchNo)}<div class="muted small">Exp ${UI.esc(UI.date(l.expiryDate))}</div>` },
            { label: 'Qty', num: true, render: (l) => `${UI.esc(l.qty)}${Number(l.freeQty) ? ` + ${UI.esc(l.freeQty)}` : ''}` },
            { label: 'Cost', num: true, render: (l) => money(l.purchasePrice) },
            { label: 'MRP', num: true, render: (l) => money(l.mrp) },
            { label: 'Amount', num: true, render: (l) => {
              const disc = lineDiscount(l);
              return disc > 0
                ? `<b>${money(lineAmount(l))}</b><div class="muted small" style="color:var(--orange-dark)">− ${money(disc)} (${l.discountMode === 'amount' ? '₹' : `${UI.esc(l.discountValue)}%`})</div>`
                : money(lineAmount(l));
            } },
            { label: '', render: (l, i) => `<button class="btn ghost sm" type="button" data-rm="${i}">×</button>` },
          ], lines) : UI.empty('Add each batch as it comes out of the carton.', '📦');
          host.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
            lines.splice(Number(b.dataset.rm), 1); draw();
          }));
          updateHeadDiscHint();
        };

        const updateGrHelper = () => {
          const drugId = Number(lineForm.querySelector('[name=drugId]').value);
          const drug = drugs.find((d) => d.id === drugId);
          const m = drugMeta(drug || { form: 'tablet', units_per_pack: 10 });
          const upp = m.upp;
          const qty = Number(lineForm.querySelector('[name=qty]').value) || 0;
          const free = Number(lineForm.querySelector('[name=freeQty]').value) || 0;
          const totalPacks = qty + free;
          const mrp = Number(lineForm.querySelector('[name=mrp]').value) || (drug ? (drug.strip_mrp || drug.mrp || 0) : 0);
          const cost = Number(lineForm.querySelector('[name=purchasePrice]').value) || (drug ? (drug.strip_purchase_price || drug.purchase_price || 0) : 0);
          const uMrp = upp > 0 ? (mrp / upp).toFixed(2) : '0.00';
          const uCost = upp > 0 ? (cost / upp).toFixed(2) : '0.00';
          const helper = modal.querySelector('#gr-pricing-helper');
          if (helper) {
            helper.innerHTML = `💡 <b>Total Received:</b> ${totalPacks} ${UI.esc(m.packs)} = <b>${fmtQty(totalPacks * upp)} ${UI.esc(m.unit)}${m.unit === 'ml' ? '' : 's'}</b> (${upp} ${UI.esc(m.short)}/${UI.esc(m.pack)}).<br>` +
              `• ${UI.titleise(m.pack)} Cost: <b>₹${cost.toFixed(2)}</b> (₹${uCost} / ${UI.esc(m.short)}) · ${UI.titleise(m.pack)} MRP: <b>₹${mrp.toFixed(2)}</b> (₹${uMrp} / ${UI.esc(m.short)})`;
          }
        };

        lineForm.querySelector('[name=drugId]').addEventListener('change', (e) => {
          const drug = drugs.find((d) => d.id === Number(e.target.value));
          if (drug) {
            if (drug.strip_mrp || drug.mrp) lineForm.querySelector('[name=mrp]').value = drug.strip_mrp || drug.mrp;
            if (drug.strip_purchase_price || drug.purchase_price) lineForm.querySelector('[name=purchasePrice]').value = drug.strip_purchase_price || drug.purchase_price;
          }
          updateGrHelper();
        });
        lineForm.querySelectorAll('[name=qty], [name=freeQty], [name=mrp], [name=purchasePrice]').forEach((el) => {
          el.addEventListener('input', updateGrHelper);
        });

        const setGrDiscMode = (nextMode) => {
          const mode = nextMode === 'amount' ? 'amount' : 'pct';
          lineForm.querySelector('[name=discountMode]').value = mode;
          lineForm.querySelectorAll('[data-gr-disc-mode]').forEach((b) => {
            const active = b.dataset.grDiscMode === mode;
            b.style.background = active ? '#1d4ed8' : '#fff';
            b.style.color = active ? '#fff' : '#334155';
            b.style.fontWeight = active ? '700' : '600';
          });
        };
        lineForm.querySelectorAll('[data-gr-disc-mode]').forEach((b) => {
          b.addEventListener('click', () => setGrDiscMode(b.dataset.grDiscMode));
        });

        lineForm.addEventListener('submit', (e) => {
          e.preventDefault();
          if (!lineForm.reportValidity()) return;
          const v = UI.formValues(lineForm);
          const drug = drugs.find((d) => d.id === Number(v.drugId));
          const discMode = v.discountMode === 'amount' ? 'amount' : 'pct';
          const discVal = Math.max(Number(v.discountValue) || 0, 0);
          const lineGross = (Number(v.purchasePrice) || 0) * (Number(v.qty) || 0);
          const discountAmount = discMode === 'amount' ? Math.min(discVal, lineGross) : 0;
          const discountPct = discMode === 'pct'
            ? discVal
            : (lineGross > 0 ? Math.round((discountAmount / lineGross) * 10000) / 100 : 0);
          lines.push({
            ...v,
            discountMode: discMode,
            discountValue: discVal,
            discountAmount,
            discountPct,
            drugName: `${drug.name} ${drug.strength || ''}`.trim(),
          });
          lineForm.reset();
          lineForm.querySelector('[name=taxPct]').value = 12;
          lineForm.querySelector('[name=freeQty]').value = 0;
          lineForm.querySelector('[name=discountValue]').value = 0;
          setGrDiscMode('pct');
          draw();
        });
        draw();
      },
      async onAction(act, modal) {
        if (act === 'hold') {
          if (!lines.length) { UI.err('Add at least one medicine before holding the delivery.'); return 'keep'; }
          const headVals = UI.formValues(modal.querySelector('#gr-head'));
          const footVals = UI.formValues(modal.querySelector('#gr-foot'));
          const sup = suppliers.find((s) => String(s.id) === String(headVals.supplierId));
          const defaultRef = (initialHold && initialHold.note) || headVals.invoiceNo || (sup ? sup.name : '');
          const ref = await UI.prompt({
            title: 'Hold delivery',
            label: 'Reference',
            value: defaultRef,
            placeholder: 'e.g. Supplier name, invoice no., or reason',
            okLabel: 'Hold delivery',
          });
          if (!ref) return 'keep';
          const preHeadNet = Math.max(0, lines.reduce((sum, l) => sum + lineAmount(l), 0));
          const rawHeadDisc = Math.max(Number(footVals.discount) || 0, 0);
          const headDiscAmt = footVals.discountMode === 'pct'
            ? Math.min(preHeadNet, preHeadNet * (rawHeadDisc / 100))
            : Math.min(preHeadNet, rawHeadDisc);
          const est = Math.max(0, preHeadNet - headDiscAmt);
          const held = await API.post('/api/stock/purchases/holds', {
            ...headVals,
            ...footVals,
            discount: Math.round(headDiscAmt * 100) / 100,
            note: ref,
            totalEstimate: Math.round(est * 100) / 100,
            items: lines,
          });
          if (initialHold && initialHold.id) {
            await API.del(`/api/stock/purchases/holds/${initialHold.id}`).catch(() => {});
          }
          UI.ok(`Delivery ${held.hold_no} put on hold.`);
          if (onDone) onDone();
          return;
        }
        if (act !== 'save') return;
        const head = modal.querySelector('#gr-head');
        if (!head.reportValidity()) return 'keep';
        if (!lines.length) { UI.err('Add at least one medicine.'); return 'keep'; }
        const payload = {
          ...UI.formValues(head),
          ...UI.formValues(modal.querySelector('#gr-foot')),
          items: lines,
        };
        const res = await API.post('/api/stock/purchases', payload);
        if (initialHold && initialHold.id) {
          await API.del(`/api/stock/purchases/holds/${initialHold.id}`).catch(() => {});
        }
        UI.ok(`Booked ${res.purchase.grn_no} — ${UI.money(res.purchase.net)}.`);
        openLabelDialog(res.batches.map((b) => {
          const line = lines.find((l) => Number(l.drugId) === b.drug_id) || {};
          return { ...b, drug_name: line.drugName || '', strength: '' };
        }), 'batch', `Batch labels for ${res.purchase.grn_no}`);
        if (onDone) onDone();
      },
    });
  }

  function lineDiscount(l) {
    const gross = Number(l.purchasePrice || 0) * Number(l.qty || 0);
    if (l.discountMode === 'amount') {
      return Math.min(Math.max(Number(l.discountAmount ?? l.discountValue ?? 0), 0), gross);
    }
    return gross * (Number(l.discountPct || 0) / 100);
  }

  function lineAmount(l) {
    const gross = Number(l.purchasePrice || 0) * Number(l.qty || 0);
    const disc = lineDiscount(l);
    return gross - disc + (gross - disc) * (Number(l.taxPct || 0) / 100);
  }

  async function openSuppliers() {
    const rows = await API.get('/api/stock/suppliers');
    UI.modal({
      title: 'Suppliers',
      size: 'wide',
      body: `<div id="sp-list">${UI.table([
        { label: 'Code', render: (s) => `<code>${UI.esc(s.code)}</code>` },
        { label: 'Supplier', render: (s) => `<b>${UI.esc(s.name)}</b>` +
          `<div class="muted small">${UI.esc(s.contact_person || '')} ${UI.esc(s.phone || '')}</div>` },
        { label: 'GSTIN', render: (s) => UI.esc(s.gstin || '—') },
        { label: 'Credit', num: true, render: (s) => `${UI.esc(s.credit_days)} d` },
        { label: 'Deliveries', num: true, render: (s) => UI.esc(s.purchases) },
        { label: 'Outstanding', num: true, render: (s) => money(s.outstanding) },
        { label: '', render: (s) => s.active ? UI.badge('Active', 'ok') : UI.badge('Inactive', '') },
      ], rows, { emptyText: 'No supplier on file yet.' })}</div>`,
      footer: `${isPharmacist() ? '<button class="btn" data-act="add">+ Add a supplier</button>' : ''}
        <button class="btn ghost" data-act="__close">Close</button>`,
      onAction(act) {
        if (act !== 'add') return;
        UI.closeAllModals();
        openAddSupplier();
      },
    });
  }

  function openAddSupplier() {
    UI.modal({
      title: 'Add a supplier',
      body: `<form id="sp-form">
        <div class="grid c2">
          ${UI.field({ name: 'name', label: 'Supplier name', required: true })}
          ${UI.field({ name: 'code', label: 'Code', hint: 'Left blank, we generate one' })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'contactPerson', label: 'Contact person' })}
          ${UI.field({ name: 'phone', label: 'Phone' })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'email', label: 'Email', type: 'email' })}
          ${UI.field({ name: 'creditDays', label: 'Credit days', type: 'number', value: 30 })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'gstin', label: 'GSTIN' })}
          ${UI.field({ name: 'dlNumber', label: 'Drug licence no.' })}
        </div>
        ${UI.field({ name: 'address', label: 'Address', rows: 2 })}
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
        <button class="btn" data-act="save">Add supplier</button>`,
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#sp-form');
        if (!form.reportValidity()) return 'keep';
        await API.post('/api/stock/suppliers', UI.formValues(form));
        UI.ok('Supplier added.');
        UI.closeAllModals();
        openSuppliers();
      },
    });
  }

  // -------------------------------------------------------- stock register
  async function register(body) {
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);

    body.innerHTML = `
      <div class="card mb"><div class="card-head"><h3>Scan a medicine</h3>
        <span class="muted small">Pack barcode or one of our batch labels</span></div>
        <div class="card-body" id="sr-scan"></div></div>

      <div class="card"><div class="card-head"><h3>Stock register</h3>
        <input type="date" id="sr-from" value="${from}" style="max-width:165px">
        <input type="date" id="sr-to" value="${to}" style="max-width:165px">
        <input type="search" id="sr-q" placeholder="Filter medicines…" style="max-width:200px">
        ${/*
            The register, as a spreadsheet, for the pharmacist and the
            administrator. It carries whatever period and filter are set here,
            so the file is what the screen is showing rather than a different
            answer to the same question.
          */''}
        ${isPharmacist() ? '<button class="btn sm" id="sr-xl">⤓ Excel</button>' : ''}
        ${/*
            The same register on paper, with a column left blank to write the
            real count in. The spreadsheet is for the office; this is for
            standing in front of the shelf, which is where stock is actually
            checked.
          */''}
        <button class="btn ghost sm" id="sr-print">Print the list</button>
        ${isPharmacist() ? '<button class="btn ghost sm" id="sr-expiry">Write off expired</button>' : ''}
      </div>
        <div id="sr-totals"></div>
        <div class="card-body tight" id="sr-list">${UI.loading()}</div></div>`;

    scanBox(body.querySelector('#sr-scan'), {
      onHit: (hit, out) => {
        const d = hit.drug;
        out.innerHTML = `<div class="alert ${hit.expired ? 'danger' : 'ok'}">
          <b>${UI.esc(d.name)} ${UI.esc(d.strength || '')}</b> — ${UI.esc(hit.onHand)} in stock
          ${hit.match === 'batch'
            ? ` · batch ${UI.esc(hit.batch.batch_no)}, expiry ${UI.esc(UI.date(hit.batch.expiry_date))}` +
              (hit.expired ? ' <b>— EXPIRED, do not sell</b>' : '')
            : ''}
          <div class="mt"><button class="btn sm" id="sr-open">Open the register for this medicine</button></div>
        </div>`;
        out.querySelector('#sr-open').addEventListener('click', () => openMovements(d.id));
      },
    });

    const filters = () => ({
      from: body.querySelector('#sr-from').value,
      to: body.querySelector('#sr-to').value,
      q: body.querySelector('#sr-q').value.trim(),
    });

    const download = body.querySelector('#sr-xl');
    if (download) download.addEventListener('click', () => {
      const a = document.createElement('a');
      a.href = '/api/stock/register.xlsx' + API.qs(filters());
      a.download = '';
      document.body.appendChild(a);
      a.click();
      a.remove();
      UI.ok('Downloading the stock register…');
    });

    const load = async () => {
      const params = filters();
      const data = await API.get('/api/stock/register' + API.qs(params));

      /*
       * Prints what the screen is showing, under the same period and
       * filter, and says so at the top. The rate and the value go on the
       * paper only if they are on the screen — the server leaves them out
       * for anybody who may not see prices, and the sheet follows.
       */
      const printBtn = body.querySelector('#sr-print');
      printBtn.disabled = !data.rows.length;
      printBtn.textContent = `Print the list (${data.rows.length})`;
      printBtn.onclick = () => CountSheet.medicines(data.rows, {
        withValue: data.totals.stockValue !== null && data.totals.stockValue !== undefined,
        totals: data.totals,
        filters: {
          Period: `${UI.dateShort(data.from)} – ${UI.dateShort(data.to)}`,
          Filter: params.q,
        },
      });
      body.querySelector('#sr-totals').innerHTML = `
        <div class="grid c5" style="padding:12px 16px 0">
          <div class="stat teal"><div class="label">Medicines</div><div class="value">${UI.num(data.totals.medicines)}</div></div>
          <div class="stat ok"><div class="label">Received</div><div class="value">${UI.num(data.totals.inward)}</div></div>
          <div class="stat orange"><div class="label">Issued</div><div class="value">${UI.num(data.totals.outward)}</div></div>
          <div class="stat crimson"><div class="label">Stock value</div>
            <div class="value">${money(data.totals.stockValue)}</div>
            ${data.totals.unrated
              ? `<div class="foot">${UI.num(data.totals.unrated)} medicine(s) have no unit rate${
                  data.mayEditRate ? ' — set one to count them' : ''}</div>`
              : ''}</div>
          <div class="stat"><div class="label">Expired on shelf</div><div class="value">${UI.num(data.totals.expiredQty)}</div></div>
        </div>`;
      body.querySelector('#sr-list').innerHTML = UI.table([
        { label: 'Medicine', render: (r) => `<b>${UI.esc(r.name)}</b>` +
          `<div class="muted small"><code>${UI.esc(r.code)}</code> ${UI.esc(r.strength || '')} ${UI.esc(r.form || '')}` +
          `${r.barcode ? ` · ${UI.esc(r.barcode)}` : ''}</div>` },
        { label: 'MFR', render: (r) => r.mfr ? `<b><span class="badge" style="background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:4px;font-weight:700;font-size:11px">${UI.esc(r.mfr)}</span></b>` : (r.manufacturer ? UI.esc(r.manufacturer) : '—') },
        { label: 'Opening', num: true, render: (r) => fmtStockCell(r.opening, drugMeta(r)) },
        { label: 'Received', num: true, render: (r) => fmtStockCell(r.inward, drugMeta(r)) },
        { label: 'Issued', num: true, render: (r) => fmtStockCell(r.outward, drugMeta(r)) },
        { label: 'Closing', num: true, render: (r) => {
          const m = drugMeta(r);
          return m.upp > 1 ? fmtStockCell(r.closing, m) : `<b>${fmtQty(r.closing)}</b>`;
        } },
        { label: 'On hand', num: true, render: (r) => {
          const m = drugMeta(r);
          const isLow = r.on_hand <= r.reorder_level;
          const color = isLow ? 'color:var(--danger)' : '';
          const inner = fmtStockCell(r.on_hand, m, { color });
          return APP.can(['pharmacy'])
            ? `<button type="button" class="linknum" data-set="${r.drug_id}"
                 title="Correct the count on the shelf" style="text-align:right${isLow ? ';color:var(--danger);font-weight:700' : ''}">${inner}</button>`
            : inner;
        } },
        { label: 'Expired', num: true, render: (r) => r.expired_qty
          ? fmtStockCell(r.expired_qty, drugMeta(r), { color: 'color:var(--danger)' }) : '—' },
        /*
         * The unit rate — what one strip, bottle or pack is worth — and the
         * value it gives when multiplied by what is on the shelf.
         *
         * Only an administrator may set it, so only an administrator gets a
         * box to type in; everybody else reads the figure. A rate nobody has
         * set shows as a dash, and the row falls back to what the batches
         * cost, which the column heading says out loud.
         */
        { label: 'Unit rate', num: true, render: (r) => (data.mayEditRate
          ? `<input type="number" min="0" step="0.01" class="rate-box${r.unit_rate > 0 ? '' : ' needs-rate'}"
                 data-rate="${r.drug_id}" value="${r.unit_rate > 0 ? r.unit_rate : ''}"
                 placeholder="—" title="What one ${UI.esc(r.form || 'unit')} is worth">`
          : (r.unit_rate > 0 ? money(r.unit_rate) : '<span class="muted">—</span>')) },
        { label: 'Value', num: true, render: (r) =>
          `<span data-value="${r.drug_id}">${r.value === null ? '' : money(r.value)}</span>` },
        { label: '', render: (r) => `${APP.can(['pharmacy'])
          ? `<button class="btn ghost sm" data-set="${r.drug_id}">Set stock</button> ` : ''}` +
          `<button class="btn ghost sm" data-mv="${r.drug_id}">Movements</button>` },
      ], data.rows, { emptyText: 'No medicine matched.', exportName: 'stock-register', stateKey: 'stock-register' });
      body._srRows = data.rows;
      body._srLoad = load;
      if (!body._srBound) {
        body._srBound = true;
        body.addEventListener('click', (e) => {
          const mv = e.target.closest('[data-mv]');
          if (mv) { openMovements(Number(mv.dataset.mv), params); return; }
          const set = e.target.closest('[data-set]');
          if (set) {
            const row = (body._srRows || []).find((r) => r.drug_id === Number(set.dataset.set));
            if (row) openSetStock(row, body._srLoad);
          }
        });
        /*
         * Saving a rate on blur (focusout) rather than behind a button,
         * delegated so it survives pagination and column sorting.
         */
        body.addEventListener('focusout', async (e) => {
          const inp = e.target.closest('[data-rate]');
          if (!inp) return;
          const drugId = Number(inp.dataset.rate);
          const row = (body._srRows || []).find((r) => r.drug_id === drugId);
          if (!row) return;
          const was = row.unit_rate > 0 ? String(row.unit_rate) : '';
          const typed = inp.value.trim();
          if (typed === was) return;
          try {
            const saved = await API.patch(`/api/stock/drugs/${drugId}/rate`,
              { unitRate: typed === '' ? 0 : Number(typed) });
            row.unit_rate = saved.unit_rate;
            row.value = saved.unit_rate > 0 ? saved.value : null;
            const cell = body.querySelector(`[data-value="${drugId}"]`);
            if (cell) cell.textContent = row.value === null ? '' : money(row.value);
            inp.classList.toggle('needs-rate', !(saved.unit_rate > 0));
            UI.ok(`${saved.name} — ${saved.unit_rate > 0
              ? UI.money(saved.unit_rate) + ' each, ' + UI.money(saved.value) + ' on the shelf'
              : 'rate cleared'}.`);
          } catch (err) {
            UI.err(err.message);
            inp.value = was;
          }
        });
        body.addEventListener('keydown', (e) => {
          const inp = e.target.closest('[data-rate]');
          if (inp && e.key === 'Enter') inp.blur();
        });
      }
    };

    let t;
    body.querySelector('#sr-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 220); });
    body.querySelector('#sr-from').addEventListener('change', load);
    body.querySelector('#sr-to').addEventListener('change', load);
    const wipe = body.querySelector('#sr-expiry');
    if (wipe) wipe.addEventListener('click', async () => {
      if (!await UI.confirm('Write every expired batch off the shelf? The quantities stay in the ledger as an expiry loss.',
        { title: 'Write off expired stock', danger: true })) return;
      const res = await API.post('/api/stock/write-off-expired', {});
      UI.ok(res.written ? `${res.written} batch(es) written off — ${UI.money(res.value)}.` : 'No expired batch on the shelf.');
      load();
    });
    await load();
  }

  async function openMovements(drugId, range = {}) {
    const data = await API.get(`/api/stock/register/${drugId}/movements` + API.qs(range));
    const kinds = {
      purchase: 'Received', sale: 'Sold', return: 'Returned', adjustment: 'Adjusted',
      expiry: 'Expired', ip_issue: 'Issued to ward',
    };
    UI.modal({
      title: `${data.drug.name} ${data.drug.strength || ''} — stock register`,
      size: 'wide',
      body: `
        <div class="grid c2 mb">
          <div><div class="muted small">Pack barcode</div>
            ${data.drug.barcode ? Barcode.svg(data.drug.barcode, { module: 1.6, height: 40, fontSize: 10 })
              : `<div class="muted small">Not linked yet.
                 ${isPharmacist() ? '<button class="btn ghost sm" data-act="link">Link a barcode</button>' : ''}</div>`}</div>
          <div><div class="muted small">On hand</div>
            ${(() => {
              const m = drugMeta(data.drug);
              const total = data.batches.reduce((s, b) => s + b.qty_available, 0);
              return m.upp > 1
                ? `<div style="font-size:22px;font-weight:700">${UI.esc(fmtPackBreakdown(total, m))}</div><div class="muted small">${fmtTotalUnits(total, m)} ${UI.esc(m.short)}</div>`
                : `<div style="font-size:26px;font-weight:700">${fmtQty(total)}</div>`;
            })()}
            <div class="muted small">Reorder at ${UI.esc(data.drug.reorder_level)}</div></div>
        </div>

        <h4>Batches</h4>
        ${UI.table([
          { label: 'Batch', key: 'batch_no' },
          { label: 'Expiry', render: (b) => b.expiry_date < new Date().toISOString().slice(0, 10)
            ? `<b style="color:var(--danger)">${UI.esc(UI.date(b.expiry_date))}</b>` : UI.esc(UI.date(b.expiry_date)) },
          { label: 'Available', num: true, render: (b) => fmtStockCell(b.qty_available, drugMeta(data.drug)) },
          { label: 'MRP', num: true, render: (b) => money(b.mrp) },
          { label: 'Cost', num: true, render: (b) => money(b.purchase_price) },
          { label: 'Barcode', render: (b) => b.barcode ? `<code>${UI.esc(b.barcode)}</code>`
            : `<button class="btn ghost sm" data-label="${b.id}">Print a label</button>` },
        ], data.batches, { emptyText: 'No batch on file.' })}

        <h4 class="mt">Movements</h4>
        ${UI.table([
          { label: 'When', render: (m) => UI.esc(UI.dateTime(m.created_at)) },
          { label: 'Movement', render: (m) => UI.badge(kinds[m.txn_type] || m.txn_type,
            m.qty_delta > 0 ? 'ok' : 'orange') },
          { label: 'Batch', render: (m) => UI.esc(m.batch_no || '—') },
          { label: 'Qty', num: true, render: (m) => fmtStockCell(m.qty_delta, drugMeta(data.drug), {
            color: `color:${m.qty_delta > 0 ? 'var(--ok)' : 'var(--danger)'}`,
            prefix: m.qty_delta > 0 ? '+' : '',
          }) },
          { label: 'Balance', num: true, render: (m) => fmtStockCell(m.balance_after, drugMeta(data.drug)) },
          { label: 'Note', render: (m) => UI.esc(m.notes || '') },
          { label: 'By', render: (m) => UI.esc(m.by_name || 'system') },
        ], data.movements, { emptyText: 'No movement in this period.' })}`,
      footer: `<button class="btn ghost" data-act="print">Print all labels</button>
        <button class="btn ghost" data-act="__close">Close</button>`,
      onMount(modal) {
        modal.querySelectorAll('[data-label]').forEach((b) => b.addEventListener('click', async () => {
          const batch = await API.post(`/api/stock/barcodes/batch/${b.dataset.label}`, {});
          openLabelDialog([batch], 'batch', 'Batch label');
          UI.closeAllModals();
          openMovements(drugId, range);
        }));
      },
      async onAction(act) {
        if (act === 'link') {
          const code = prompt('Scan or type the barcode printed on the pack:');
          if (!code) return 'keep';
          await API.post(`/api/stock/barcodes/drug/${drugId}`, { barcode: code.trim() });
          UI.ok('Barcode linked.');
          UI.closeAllModals();
          openMovements(drugId, range);
          return;
        }
        if (act === 'print') {
          const ids = data.batches.map((b) => b.id).join(',');
          if (!ids) return 'keep';
          openLabelDialog(await API.get('/api/stock/labels' + API.qs({ batchIds: ids })), 'batch', 'Batch labels');
          return 'keep';
        }
      },
    });
  }

  // ------------------------------------------------------------ stock take
  async function stocktake(body) {
    body.innerHTML = `
      <div class="grid sidebar-right">
        <div class="card"><div class="card-head"><h3>Physical count</h3>
          <input type="search" id="st-q" placeholder="Filter the sheet…" style="max-width:220px"></div>
          <div class="card-body">
            <div id="st-scan" class="mb"></div>
            <div id="st-sheet">${UI.loading()}</div>
          </div>
        </div>
        <div>
          <div class="card"><div class="card-head"><h3>Post the count</h3></div>
            <div class="card-body">
              <div id="st-summary" class="mb"></div>
              <form id="st-form">${UI.field({ name: 'notes', label: 'Notes', rows: 3,
                placeholder: 'Monthly count, shelf A–D' })}</form>
              <button class="btn block" id="st-save" ${isPharmacist() ? '' : 'disabled'}>Post the stock take</button>
            </div>
          </div>
          <div class="card"><div class="card-head"><h3>Past counts</h3></div>
            <div class="card-body tight" id="st-past">${UI.loading()}</div></div>
        </div>
      </div>`;

    let sheet = [];
    const counts = {};   // batchId -> counted quantity
    const reasons = {};  // batchId -> reason for a difference

    const summarise = () => {
      const counted = Object.keys(counts).length;
      const variances = Object.entries(counts).filter(([id, v]) => {
        const row = sheet.find((r) => String(r.batch_id) === String(id));
        return row && Number(v) !== row.book_qty;
      });
      body.querySelector('#st-summary').innerHTML = `
        <div class="row-between"><span>Batches counted</span><b>${UI.num(counted)}</b></div>
        <div class="row-between"><span>Differences</span>
          <b style="color:${variances.length ? 'var(--danger)' : 'var(--ok)'}">${UI.num(variances.length)}</b></div>
        ${variances.length ? '<div class="alert warn mt">Give a reason for each difference — it is written to the ledger.</div>' : ''}`;
    };

    const drawSheet = () => {
      body.querySelector('#st-sheet').innerHTML = UI.table([
        { label: 'Medicine', render: (r) => `<b>${UI.esc(r.drug_name)}</b>` +
          `<div class="muted small">${UI.esc(r.strength || '')} ${UI.esc(r.form || '')}` +
          `${r.barcode ? ` · ${UI.esc(r.barcode)}` : ''}</div>` },
        { label: 'Batch', render: (r) => `${UI.esc(r.batch_no)}<div class="muted small">Exp ${UI.esc(UI.date(r.expiry_date))}</div>` },
        { label: 'Book', num: true, render: (r) => fmtStockCell(r.book_qty, drugMeta(r)) },
        { label: 'Counted', num: true, render: (r) =>
          `<input type="number" min="0" step="any" style="width:88px;text-align:right"
            data-count="${r.batch_id}" value="${counts[r.batch_id] === undefined ? '' : counts[r.batch_id]}">` },
        { label: 'Difference', num: true, render: (r) => {
          if (counts[r.batch_id] === undefined) return '—';
          const diff = Number(counts[r.batch_id]) - r.book_qty;
          if (!diff) return UI.badge('Matches', 'ok');
          return fmtStockCell(diff, drugMeta(r), { color: 'color:var(--danger)', prefix: diff > 0 ? '+' : '' });
        } },
        { label: 'Reason', render: (r) => (counts[r.batch_id] !== undefined
            && Number(counts[r.batch_id]) !== r.book_qty)
          ? `<input type="text" data-reason="${r.batch_id}" placeholder="damaged / miscount / theft"
              value="${UI.esc(reasons[r.batch_id] || '')}" style="width:150px">`
          : '' },
      ], sheet, { emptyText: 'Nothing on the shelf to count.', exportName: 'stock-take-sheet', stateKey: 'st-sheet' });

      if (!body._stSheetBound) {
        body._stSheetBound = true;
        body.addEventListener('change', (e) => {
          const inp = e.target.closest('[data-count]');
          if (!inp) return;
          const id = inp.dataset.count;
          if (inp.value === '') delete counts[id];
          else counts[id] = Number(inp.value);
          setTimeout(() => { drawSheet(); summarise(); }, 0);
        });
        body.addEventListener('input', (e) => {
          const inp = e.target.closest('[data-reason]');
          if (inp) reasons[inp.dataset.reason] = inp.value;
        });
      }
    };

    const loadSheet = async () => {
      sheet = await API.get('/api/stock/takes/new/sheet' + API.qs({ q: body.querySelector('#st-q').value.trim() }));
      drawSheet();
      summarise();
    };

    // Scanning a batch label jumps straight to its count box.
    scanBox(body.querySelector('#st-scan'), {
      placeholder: 'Scan a batch label to count it…',
      onHit: (hit, out) => {
        if (hit.match !== 'batch') {
          out.innerHTML = `<div class="alert warn">${UI.esc(hit.drug.name)} has no batch label on that code —
            scan the label printed for the batch you are counting.</div>`;
          return;
        }
        const input = body.querySelector(`[data-count="${hit.batch.id}"]`);
        if (!input) {
          out.innerHTML = '<div class="alert warn">That batch is not on the current sheet — clear the filter.</div>';
          return;
        }
        input.focus();
        input.select();
        input.scrollIntoView({ block: 'center', behavior: 'smooth' });
      },
    });

    let t;
    body.querySelector('#st-q').addEventListener('input', () => { clearTimeout(t); t = setTimeout(loadSheet, 220); });

    body.querySelector('#st-save').addEventListener('click', async () => {
      const items = Object.entries(counts).map(([batchId, countedQty]) =>
        ({ batchId: Number(batchId), countedQty, reason: reasons[batchId] || null }));
      if (!items.length) return UI.err('Count at least one batch first.');
      const missing = items.filter((i) => {
        const row = sheet.find((r) => r.batch_id === i.batchId);
        return row && Number(i.countedQty) !== row.book_qty && !i.reason;
      });
      if (missing.length) return UI.err('Give a reason for every difference.');
      if (!await UI.confirm(`Post ${items.length} counted batch(es)? Differences are adjusted on the shelf immediately.`,
        { title: 'Post the stock take' })) return;
      const take = await API.post('/api/stock/takes', { items, ...UI.formValues(body.querySelector('#st-form')) });
      UI.ok(`Stock take ${take.reference} posted — ${take.variances} difference(s).`);
      Object.keys(counts).forEach((k) => delete counts[k]);
      Object.keys(reasons).forEach((k) => delete reasons[k]);
      await loadSheet();
      await loadPast();
    });

    const loadPast = async () => {
      const rows = await API.get('/api/stock/takes?limit=200');
      body.querySelector('#st-past').innerHTML = UI.table([
        { label: 'Reference', render: (r) => `<code>${UI.esc(r.reference)}</code>` },
        { label: 'When', render: (r) => UI.esc(UI.dateTime(r.counted_at)) },
        { label: 'Lines', num: true, render: (r) => UI.num(r.lines) },
        { label: 'Diffs', num: true, render: (r) => r.variances
          ? `<b style="color:var(--danger)">${UI.num(r.variances)}</b>` : UI.badge('Clean', 'ok') },
      ], rows, { emptyText: 'No stock take posted yet.' });
    };

    await Promise.all([loadSheet(), loadPast()]);
  }

  /**
   * Say how many of a medicine are actually on the shelf.
   *
   * This is the honest version of "edit the opening figure". Opening is worked
   * out from the ledger and cannot be written over without the register
   * ceasing to reconcile — so instead the pharmacist states the count, and the
   * difference is posted as an adjustment with a reason on it, exactly as a
   * stock take does. The register still adds up afterwards and the change has
   * a name against it.
   *
   * A medicine with nothing on the shelf yet needs the batch and expiry off
   * the pack, because stock without an expiry is stock nobody can safely sell.
   */
  async function openSetStock(row, refresh) {
    if (!row) return;
    let batches = [];
    try {
      const detail = await API.get(`/api/stock/register${API.qs({ drugId: row.drug_id })}`);
      batches = (detail.rows && detail.rows[0] && detail.rows[0].batches) || [];
    } catch { batches = []; }
    // The register does not carry batches, so ask the counter list instead.
    if (!batches.length) {
      try {
        const sheet = await API.get('/api/stock/takes/new/sheet' + API.qs({ q: row.code }));
        batches = sheet.filter((b) => b.drug_id === row.drug_id);
      } catch { batches = []; }
    }
    const known = batches[0] || null;

    const m = drugMeta(row);
    const hasSubUnit = m.upp > 1;
    const rawOnHand = Number(row.on_hand) || 0;
    const totalCurrentUnits = m.isMl ? UI.round2(rawOnHand * m.upp) : Math.round(rawOnHand * m.upp);
    const initPacks = hasSubUnit ? Math.floor(Math.max(0, totalCurrentUnits) / m.upp) : rawOnHand;
    const initLoose = hasSubUnit
      ? (m.isMl
        ? UI.round2(Math.max(0, totalCurrentUnits) - (initPacks * m.upp))
        : Math.max(0, totalCurrentUnits) - (initPacks * m.upp))
      : 0;
    const packLabel = m.packs.charAt(0).toUpperCase() + m.packs.slice(1);
    const unitLabel = m.unitPlural.charAt(0).toUpperCase() + m.unitPlural.slice(1);
    const bookText = hasSubUnit
      ? `<b>${UI.esc(fmtPackBreakdown(rawOnHand, m))}</b> (${UI.esc(fmtTotalUnits(rawOnHand, m))} ${UI.esc(m.short)})`
      : `<b>${UI.num(rawOnHand)}</b> ${row.strength ? UI.esc(row.strength) + ' ' : ''}${UI.esc(row.form || 'unit')}(s)`;

    UI.modal({
      title: `Stock on hand — ${row.name}`,
      size: 'narrow',
      body: `
        <div class="alert info">The book says ${bookText} on the shelf.
          Enter what is really there; the difference is posted as an adjustment against your name.</div>
        <form id="ss-form">
          ${hasSubUnit
            ? `<div class="grid c2">
                 ${UI.field({ name: 'packs', label: `Counted (${packLabel})`, type: 'number',
                   min: '0', step: '1', value: initPacks, required: true })}
                 ${UI.field({ name: 'looseUnits', label: `Loose (${unitLabel})`, type: 'number',
                   min: '0', step: m.isMl ? '0.01' : '1', value: initLoose, required: true })}
               </div>
               <div class="muted small mb" id="ss-total">
                 Total on shelf: <b>${UI.esc(fmtPackBreakdown(rawOnHand, m))}</b> =
                 <b>${UI.esc(fmtTotalUnits(rawOnHand, m))} ${UI.esc(m.short)}</b>
                 <span style="margin-left:6px">(${UI.num(m.upp)} ${UI.esc(m.short)} per ${UI.esc(m.pack)})</span>
               </div>`
            : UI.field({ name: 'qty', label: 'Counted on the shelf', type: 'number',
                min: '0', step: '1', value: row.on_hand, required: true })}
          ${known
            ? `<div class="muted small mb">Against batch <b>${UI.esc(known.batch_no)}</b>,
                 expiring ${UI.esc(UI.date(known.expiry_date))}.</div>
               <input type="hidden" name="batchNo" value="${UI.esc(known.batch_no)}">`
            : `<div class="muted small mb">Nothing is on the shelf yet, so this is the first
                 batch — take the details off the pack. The MRP can wait, but nothing sells
                 until it is entered.</div>
               <div class="grid c2">
                 ${UI.field({ name: 'batchNo', label: 'Batch number', required: true })}
                 ${UI.field({ name: 'expiryDate', label: 'Expiry', type: 'date', required: true })}
               </div>
               <div class="grid c2">
                 ${UI.field({ name: 'mrp', label: 'MRP on the pack', type: 'number', step: '0.01',
                   min: '0', value: row.mrp || '' })}
                 ${UI.field({ name: 'purchasePrice', label: 'Cost price', type: 'number',
                   step: '0.01', min: '0', value: row.purchase_price || '' })}
               </div>`}
          ${UI.field({ name: 'reason', label: 'Reason', rows: 2,
            placeholder: 'Opening stock, recount, damage, sample — whatever it was' })}
        </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Save the count</button>`,
      onMount(modal) {
        if (!hasSubUnit) return;
        const packsInp = modal.querySelector('[name="packs"]');
        const looseInp = modal.querySelector('[name="looseUnits"]');
        const totalEl = modal.querySelector('#ss-total');
        const sync = () => {
          const p = Math.max(0, Number(packsInp.value) || 0);
          const l = Math.max(0, Number(looseInp.value) || 0);
          const units = m.isMl ? UI.round2(p * m.upp + l) : Math.round(p * m.upp + l);
          const qtyPacks = units / m.upp;
          totalEl.innerHTML =
            `Total on shelf: <b>${UI.esc(fmtPackBreakdown(qtyPacks, m))}</b> = ` +
            `<b>${UI.esc(fmtTotalUnits(qtyPacks, m))} ${UI.esc(m.short)}</b> ` +
            `<span style="margin-left:6px">(${UI.num(m.upp)} ${UI.esc(m.short)} per ${UI.esc(m.pack)})</span>`;
        };
        packsInp.addEventListener('input', sync);
        looseInp.addEventListener('input', sync);
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#ss-form');
        if (!form.reportValidity()) return 'keep';
        const vals = UI.formValues(form);
        if (hasSubUnit) {
          const p = Math.max(0, Number(vals.packs) || 0);
          const l = Math.max(0, Number(vals.looseUnits) || 0);
          const units = m.isMl ? UI.round2(p * m.upp + l) : Math.round(p * m.upp + l);
          vals.qty = Math.round((units / m.upp) * 10000) / 10000;
          delete vals.packs;
          delete vals.looseUnits;
        }
        const res = await API.post('/api/stock/opening',
          { drugId: row.drug_id, ...vals });
        const msg = hasSubUnit
          ? (res.delta
            ? `${row.name}: ${res.delta > 0 ? '+' : ''}${fmtPackBreakdown(res.delta, m)} — now ${fmtPackBreakdown(res.onHand, m)} (${fmtTotalUnits(res.onHand, m)} ${m.short}) on hand.`
            : `${row.name} was already right at ${fmtPackBreakdown(res.onHand, m)} (${fmtTotalUnits(res.onHand, m)} ${m.short}).`)
          : (res.delta
            ? `${row.name}: ${res.delta > 0 ? '+' : ''}${UI.num(res.delta)} — now ${UI.num(res.onHand)} on hand.`
            : `${row.name} was already right at ${UI.num(res.onHand)}.`);
        UI.ok(msg);
        if (refresh) refresh();
      },
    });
  }

  // ---------------------------------------------------------- opening stock
  /**
   * Filling the shelf, the whole formulary at once.
   *
   * A pharmacy is stocked in one sitting. Counting a hundred medicines in
   * through a dialog that opens once per medicine is an afternoon's typing, so
   * this is the same first count laid out as a sheet: every medicine on one
   * page, the quantity already filled in from the clinic's own starter list,
   * and one press to take the lot in.
   *
   * The suggested quantity is a proposal, not a fact. What the pharmacist types
   * over it is the count, and that is what the register records.
   */
  async function opening(body) {
    const entered = new Map();   // drugId -> { qty, mrp }, kept across filters
    let data = null;
    let filter = null;
    let q = '';

    const load = async () => {
      data = await API.get('/api/stock/opening/sheet');
      // Open on the work there is to do: the uncounted shelf while one exists,
      // then the unpriced medicines, and the whole list once neither is left.
      // A screen that opens on an empty filter reads as a screen that is broken.
      if (filter === null || (filter === 'need' && !data.totals.needCount)) {
        filter = data.totals.needCount ? 'need' : (data.totals.needRate ? 'rate' : 'all');
      }
      for (const r of data.rows) {
        if (!entered.has(r.id)) {
          entered.set(r.id, {
            // Only propose a count for a medicine that has none. A shelf that
            // already holds something has been counted by somebody.
            qty: r.needsCount && r.suggested ? String(r.suggested) : '',
            mrp: r.mrp > 0 ? String(r.mrp) : '',
          });
        }
      }
      paint();
    };

    const shown = () => {
      const needle = q.toLowerCase();
      return data.rows.filter((r) => {
        if (filter === 'need' && !r.needsCount) return false;
        if (filter === 'rate' && !r.needsRate) return false;
        if (needle && !(`${r.name} ${r.code} ${r.generic_name || ''} ${r.category || ''}`)
          .toLowerCase().includes(needle)) return false;
        return true;
      });
    };

    /*
     * What one press will send. A quantity is a count of the shelf. A price
     * typed against a medicine already on the shelf is a rate being set, and
     * sending its own count back unchanged is how the sheet says "price this,
     * leave the count alone" — the pharmacist filling in the rates column
     * should not have to retype a number they already counted.
     */
    const toSend = () => data.rows.map((r) => {
      const e = entered.get(r.id);
      const qty = Number(e.qty);
      const mrp = e.mrp === '' ? undefined : Number(e.mrp);
      if (qty > 0) return { drugId: r.id, qty, mrp };
      if (mrp > 0 && mrp !== r.mrp && r.on_hand > 0) return { drugId: r.id, qty: r.on_hand, mrp };
      return null;
    }).filter(Boolean);

    const paint = () => {
      const t = data.totals;
      const rows = shown();
      const chosen = toSend().length;

      body.innerHTML = `
        <div class="grid c4 mb">
          <div class="stat teal"><div class="label">Medicines</div><div class="value">${UI.num(t.medicines)}</div></div>
          <div class="stat ok"><div class="label">On the shelf</div><div class="value">${UI.num(t.onShelf)}</div>
            <div class="foot">counted in already</div></div>
          <div class="stat orange"><div class="label">Nothing counted</div><div class="value">${UI.num(t.needCount)}</div>
            <div class="foot">on the list, not on the shelf</div></div>
          <div class="stat crimson"><div class="label">No rate set</div><div class="value">${UI.num(t.needRate)}</div>
            <div class="foot">cannot be sold until priced</div></div>
        </div>

        <div class="card">
          <div class="card-head"><h3>Take the shelf into stock</h3>
            <span class="muted small">Quantities are the starter list's — type over them with what you counted</span>
          </div>
          <div class="card-body">
            <div class="grid c3">
              ${UI.field({ name: 'batchNo', label: 'Batch number for this take-in',
                value: 'OPEN-' + new Date().toISOString().slice(0, 7).replace('-', ''),
                hint: 'Used where a medicine has no batch of its own yet' })}
              ${UI.field({ name: 'expiryDate', label: 'Expiry to record', type: 'date',
                value: new Date(Date.now() + 730 * 86400000).toISOString().slice(0, 10) })}
              ${UI.field({ name: 'reason', label: 'Note for the register', value: 'Opening stock' })}
            </div>
            <div class="chip-row mb">
              <button type="button" class="chip${filter === 'need' ? ' on' : ''}" data-f="need">
                Nothing counted <span class="chip-n">${UI.num(t.needCount)}</span></button>
              <button type="button" class="chip${filter === 'rate' ? ' on' : ''}" data-f="rate">
                No rate set <span class="chip-n">${UI.num(t.needRate)}</span></button>
              <button type="button" class="chip${filter === 'all' ? ' on' : ''}" data-f="all">
                Everything <span class="chip-n">${UI.num(t.medicines)}</span></button>
              <input type="search" id="op-q" placeholder="Find a medicine…" value="${UI.esc(q)}"
                style="max-width:220px;margin-left:auto">
            </div>
          </div>
          <div class="card-body tight" id="op-list"></div>
          <div class="card-body">
            <div class="row-between">
              <span class="muted small"><b id="op-count">${UI.num(chosen)}</b> medicine(s) will be
                counted in or repriced. A medicine left blank is not touched.</span>
              <span>
                <button class="btn ghost" id="op-fill">Fill every count from the starter list</button>
                <button class="btn" id="op-save">${filter === 'rate'
                  ? 'Save these rates' : 'Take these into stock'}</button>
              </span>
            </div>
            <div id="op-out"></div>
          </div>
        </div>`;

      body.querySelector('#op-list').innerHTML = UI.table([
        { label: 'Medicine', render: (r) => `<b>${UI.esc(r.name)}</b>` +
          `<div class="muted small"><code>${UI.esc(r.code)}</code> ${UI.esc(r.form || '')}` +
          `${r.schedule && r.schedule !== 'OTC' ? ` · Schedule ${UI.esc(r.schedule)}` : ''}</div>` },
        { label: 'Category', render: (r) => `<span class="muted small">${UI.esc(r.category || '—')}</span>` },
        { label: 'Pack', render: (r) => `<span class="muted small">${UI.esc(r.pack || '—')}</span>` },
        { label: 'Suggested', num: true, render: (r) => (r.suggested
          ? UI.num(r.suggested) : '<span class="muted">—</span>') },
        { label: 'On hand', num: true, render: (r) => (r.on_hand > 0
          ? fmtStockCell(r.on_hand, drugMeta(r)) : '<span class="muted">0</span>') },
        { label: 'Count in', num: true, render: (r) => `<input type="number" min="0" step="1"
            data-qty="${r.id}" value="${UI.esc(entered.get(r.id).qty)}"
            style="width:90px;text-align:right">` },
        { label: 'MRP each', num: true, render: (r) => `<input type="number" min="0" step="0.01"
            data-mrp="${r.id}" value="${UI.esc(entered.get(r.id).mrp)}"
            placeholder="${r.needsRate ? 'no rate' : ''}"
            style="width:90px;text-align:right${r.needsRate ? ';border-color:var(--danger)' : ''}">` },
      ], rows, { emptyText: 'Nothing matches that filter.', exportName: 'opening-stock', stateKey: 'opening-stock' });

      const recount = () => { body.querySelector('#op-count').textContent = UI.num(toSend().length); };
      if (!body._opBound) {
        body._opBound = true;
        body.addEventListener('input', (e) => {
          const qty = e.target.closest('[data-qty]');
          if (qty) { entered.get(Number(qty.dataset.qty)).qty = qty.value; recount(); return; }
          const mrp = e.target.closest('[data-mrp]');
          if (mrp) { entered.get(Number(mrp.dataset.mrp)).mrp = mrp.value; recount(); }
        });
      }

      body.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
        filter = b.dataset.f;
        paint();
      }));
      let timer;
      body.querySelector('#op-q').addEventListener('input', (e) => {
        clearTimeout(timer);
        q = e.target.value.trim();
        timer = setTimeout(() => { paint(); body.querySelector('#op-q').focus(); }, 250);
      });

      body.querySelector('#op-fill').addEventListener('click', () => {
        let filled = 0;
        for (const r of data.rows) {
          if (r.needsCount && r.suggested && !Number(entered.get(r.id).qty)) {
            entered.get(r.id).qty = String(r.suggested);
            filled += 1;
          }
        }
        UI.ok(filled ? `${filled} count(s) filled from the starter list.` : 'Every count is already filled.');
        paint();
      });

      body.querySelector('#op-save').addEventListener('click', async (e) => {
        const send = toSend();
        if (!send.length) return UI.err('Put a quantity or a rate against at least one medicine.');
        if (!await UI.confirm(
          `Save ${send.length} medicine(s)? A count replaces what the register holds for that `
          + 'medicine, and the difference is posted against your name.', { title: 'Opening stock' })) return;

        e.target.disabled = true;
        try {
          const res = await API.post('/api/stock/opening/bulk', {
            rows: send,
            batchNo: body.querySelector('[name=batchNo]').value,
            expiryDate: body.querySelector('[name=expiryDate]').value,
            reason: body.querySelector('[name=reason]').value,
          });
          UI.ok(`${res.taken} medicine(s) saved — ${UI.num(res.units)} unit(s) on the shelf.`);
          entered.clear();
          await load();
          body.querySelector('#op-out').innerHTML = `
            <div class="alert ok mt"><b>${UI.num(res.taken)} medicine(s)</b> taken in on batch
              <code>${UI.esc(res.batchNo)}</code>, expiring ${UI.esc(UI.date(res.expiryDate))}.
              ${res.unpriced.length
                ? `<div class="mt"><b>${UI.num(res.unpriced.length)} of them have no rate</b> and cannot be
                     sold until one is set: ${UI.esc(res.unpriced.slice(0, 8).join(', '))}${
                       res.unpriced.length > 8 ? ` and ${UI.num(res.unpriced.length - 8)} more` : ''}.
                   <div class="small">Use the “No rate set” filter above to fill them in.</div></div>` : ''}
              ${res.skipped.length
                ? `<div class="mt muted small">${UI.num(res.skipped.length)} skipped:
                     ${UI.esc(res.skipped.slice(0, 5).map((x) => `${x.name || x.drugId} (${x.why})`).join('; '))}</div>` : ''}
            </div>`;
        } catch (err) { UI.err(err.message); e.target.disabled = false; }
      });
    };

    body.innerHTML = UI.loading();
    await load();
  }


  /**
   * The stock reconciliation statement.
   *
   * Opening, plus what came in, less what went out, equals closing — and
   * beside the computed figure, what the shelf actually holds. The two are
   * built from the same ledger, so a difference means stock moved without
   * a movement being written, which is a fault rather than a rounding.
   *
   * At cost throughout. This answers what the clinic's money on the shelf
   * is, and the margin is a different question asked elsewhere.
   */
  async function reconciliation(body) {
    const to = new Date().toISOString().slice(0, 10);
    const from = `${to.slice(0, 7)}-01`;

    body.innerHTML = `
      <div class="card"><div class="card-head"><h3>Stock reconciliation</h3>
        <input type="date" id="rc-from" value="${from}" style="max-width:165px">
        <input type="date" id="rc-to" value="${to}" style="max-width:165px">
        ${APP.can(['pharmacy']) ? '<button class="btn sm" id="rc-close">Close a period</button>' : ''}
        <button class="btn ghost sm" id="rc-print">Print</button>
      </div><div class="card-body" id="rc-body">${UI.loading()}</div></div>`;

    const draw = async () => {
      const r = await API.get('/api/stock/reconciliation' + API.qs({
        from: body.querySelector('#rc-from').value,
        to: body.querySelector('#rc-to').value,
      }));
      body.querySelector('#rc-body').innerHTML = statementHtml(r);
    };
    body.querySelectorAll('#rc-from, #rc-to').forEach((f) => f.addEventListener('change', draw));
    const closeBtn = body.querySelector('#rc-close');
    if (closeBtn) closeBtn.addEventListener('click', () => closePeriod(draw));
    body.querySelector('#rc-print').addEventListener('click', () => UI.print(
      `${UI.sheetStyles()}<div class="sheet" style="width:auto">
        ${UI.sheetHead('Stock reconciliation')}
        ${body.querySelector('#rc-body').innerHTML}</div>`,
      'Stock reconciliation', { standalone: true, width: 1000 }));
    await draw();
  }

  /**
   * Writing the shelf down, which is what makes the statement a check.
   *
   * Offered as "close a period" rather than "take a snapshot" because that
   * is what it is: after this, the next statement starts from a counted
   * figure instead of from arithmetic, and can therefore come out wrong.
   */
  function closePeriod(onDone) {
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    UI.modal({
      title: 'Close a period',
      size: 'narrow',
      body: `<p class="muted" style="margin-top:0">This writes down what is on the shelf, batch by
          batch, as the close of the day you choose. The next reconciliation starts from that
          figure rather than working it back from today — which is the only way it can tell you
          that something has gone missing.</p>
        ${UI.field({ name: 'asOn', label: 'As at the close of', type: 'date', value: yesterday,
    required: true, hint: 'Usually the last day of the month just finished.' })}
        ${UI.field({ name: 'notes', label: 'Note', placeholder: 'Counted by whom, anything unusual' })}
        <div class="muted small">Do it after the physical count, not before.</div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="close">Write it down</button>`,
      async onAction(act, modal) {
        if (act !== 'close') return undefined;
        const values = UI.formValues(modal);
        try {
          const out = await API.post('/api/stock/snapshots', values);
          UI.ok(`Closed ${out.as_on} — ${UI.num(out.units)} units, ${UI.money(out.value)}.`);
          if (onDone) await onDone();
        } catch (err) {
          UI.err(err.message);
          return 'keep';
        }
        return undefined;
      },
    });
  }

  const rcLine = (l, sign) => `<tr>
    <td>${sign} ${UI.esc(l.label)}${l.note ? `<div class="muted small">${UI.esc(l.note)}</div>` : ''}</td>
    <td class="num">${l.units ? UI.num(l.units) : '<span class="muted">—</span>'}</td>
    <td class="num">${l.value ? UI.money(l.value) : '<span class="muted">—</span>'}</td></tr>`;

  function statementHtml(r) {
    return `
      <div class="grid c4 mb">
        <div class="stat"><div class="label">Opening stock</div>
          <div class="value">${UI.money(r.opening.value)}</div>
          <div class="foot">${UI.num(r.opening.units)} units on ${UI.esc(UI.date(r.openingDate))}</div></div>
        <div class="stat teal"><div class="label">Came in</div>
          <div class="value">${UI.money(r.inward)}</div><div class="foot">at cost</div></div>
        <div class="stat orange"><div class="label">Went out</div>
          <div class="value">${UI.money(r.outward)}</div><div class="foot">sold, issued, written off</div></div>
        <div class="stat"><div class="label">Closing stock</div>
          <div class="value">${UI.money(r.closing.value)}</div>
          <div class="foot">${UI.num(r.closing.units)} units on ${UI.esc(UI.date(r.to))}</div></div>
      </div>

      ${r.proof.kind === 'derived'
    ? `<div class="alert info"><b>This is a statement, not yet a check.</b>
         ${UI.esc(r.proof.note)}</div>`
    : `<div class="alert ${r.reconciles ? 'ok' : 'danger'}">
        ${r.reconciles
    ? '<b>It reconciles.</b> Against the stock written down on '
          + `${UI.esc(UI.date(r.openingDate))}, every unit that has left the shelf is accounted `
          + 'for by a movement.'
    : `<b>It does not reconcile — ${UI.money(Math.abs(r.difference))} ${r.difference > 0
      ? 'more on the shelf than the movements explain' : 'missing against the movements'}.</b>
       Stock changed without a movement being recorded. Check the stock take and the write-offs
       for the window before anybody signs this off.`}
      </div>`}

      <table class="plain small mt"><thead><tr><th>Movement</th>
        <th class="num">Units</th><th class="num">At cost</th></tr></thead><tbody>
        <tr class="strong"><td><b>Opening stock</b>
          <div class="muted small">${r.opening.source === 'snapshot'
    ? `counted and written down on ${UI.esc(UI.date(r.openingDate))}`
    : `worked back from today's shelf — no count was written down on ${UI.esc(UI.date(r.openingDate))}`}</div></td>
          <td class="num">${UI.num(r.opening.units)}</td>
          <td class="num">${UI.money(r.opening.value)}</td></tr>
        ${r.inwardLines.map((l) => rcLine(l, '+')).join('')}
        ${r.outwardLines.map((l) => rcLine(l, '−')).join('')}
        <tr class="strong"><td><b>Closing stock, as the movements compute it</b></td><td></td>
          <td class="num">${UI.money(r.computed)}</td></tr>
        <tr class="strong"><td><b>Closing stock, as the shelf holds it</b></td>
          <td class="num">${UI.num(r.closing.units)}</td>
          <td class="num">${UI.money(r.closing.value)}</td></tr>
        <tr class="strong"><td><b>Difference</b></td><td></td>
          <td class="num"${r.reconciles ? '' : ' style="color:var(--danger)"'}>
            ${UI.money(r.difference)}</td></tr>
      </tbody></table>

      <div class="grid c3 mt">
        <div class="card"><div class="card-body tight">
          <div class="k">Wastage</div>
          <div class="h3">${UI.money(r.wastage.value)}</div>
          <div class="muted small">${r.wastage.value > 0 && r.wastage.ofPurchases < 0.1
    ? 'under 0.1%' : `${UI.num(r.wastage.ofPurchases)}%`} of what was bought in the window.
            ${UI.esc(r.wastage.note)}</div></div></div>
        <div class="card"><div class="card-body tight">
          <div class="k">Returned to suppliers</div>
          <div class="h3">${UI.money(r.returns.value)}</div>
          <div class="muted small">${UI.money(r.returns.credited)} credited${
  r.returns.uncredited > 0.009
    ? ` · <b style="color:var(--danger)">${UI.money(r.returns.uncredited)} not credited yet</b>` : ''}</div></div></div>
        <div class="card"><div class="card-body tight">
          <div class="k">On the shelf and short-dated</div>
          <div class="h3">${UI.money(r.atRisk.value)}</div>
          <div class="muted small">${UI.num(r.atRisk.batches)} batch(es) out of date within ninety days.</div></div></div>
      </div>

      ${r.unpriced.batches ? `<div class="alert warn mt">
        <b>${UI.num(r.unpriced.batches)} batches on the shelf have no cost price</b>
        — ${UI.num(r.unpriced.units)} units. ${UI.esc(r.unpriced.note)}</div>` : ''}

      <h4 class="mt">Where the value is sitting</h4>
      ${UI.table([
    { label: 'Medicine', render: (b) => UI.esc(b.drug) },
    { label: 'Batch', render: (b) => `<code>${UI.esc(b.batch)}</code>` },
    { label: 'Expiry', render: (b) => UI.esc(b.expiry) },
    { label: 'On hand', num: true, render: (b) => fmtStockCell(b.qty, drugMeta(b)) },
    { label: 'Cost each', num: true, render: (b) => UI.money(b.cost) },
    { label: 'Value', num: true, render: (b) => UI.money(b.value) },
  ], r.largest, { emptyText: 'Nothing on the shelf.' })}
      <p class="muted small">${UI.esc(r.note)}</p>`;
  }

  window.StockUI = { barcodes, purchases, register, stocktake, opening, reconciliation, scanBox, printLabels, openLabelDialog, openMovements, openGrn, openSetStock };
})();
