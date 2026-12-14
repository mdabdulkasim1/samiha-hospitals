/* The consumables store: what the clinic holds, what came in, what went out. */
(function () {
  'use strict';
  /**
   * Three tabs, in the order somebody standing in the store needs them.
   *
   * The shelf is the list, filtered the way the question is usually asked —
   * what is low, what is finished, what in this cupboard. Receiving is a
   * whole delivery at once, because that is the shape of the piece of paper
   * in the storekeeper's hand. Usage is what went where, which is the only
   * way anybody ever finds out that one room is getting through four times
   * the gloves of the other two.
   *
   * Nothing on this screen lets anybody type what is on the shelf. Stock is
   * received, issued, wasted or counted, and the figure follows — so every
   * number on it has a name and a date behind it.
   */

  const money = (n) => UI.money(Number(n) || 0);
  const num = (n) => UI.num(Math.round((Number(n) || 0) * 100) / 100);
  const today = () => new Date().toISOString().slice(0, 10);
  const plusYears = (dateStr, yrs) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    return `${y + yrs}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  let meta = { areas: [], kinds: [] };
  let _pharmacyDrugs = null;
  async function loadPharmacyDrugs() {
    if (_pharmacyDrugs) return _pharmacyDrugs;
    _pharmacyDrugs = await API.get('/api/consumables/pharmacy-drugs');
    return _pharmacyDrugs;
  }
  function normMatchTokens(str) {
    return String(str || '').toLowerCase()
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/[^a-z0-9.]+/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }
  function bestDrugMatch(itemName, drugs) {
    const stop = new Set(['of', 'with', 'and', 'the', 'size', 'for', 'box', 'pkt', 'roll', 'pcs', 'st', 'ml', 'mg', 'gm', 'bottle', 'iv']);
    const tokens = normMatchTokens(itemName).filter((w) => !stop.has(w) && (/\d/.test(w) || w.length >= 2));
    const itemNums = tokens.filter((w) => /\d/.test(w));
    const numSet = new Set(itemNums);
    let best = null;
    let bestScore = 0;
    for (const d of drugs) {
      const hayTokens = normMatchTokens(`${d.name} ${d.pack_size || ''}`);
      const haySet = new Set(hayTokens);
      const drugNums = hayTokens.filter((w) => /\d/.test(w));
      // Reject conflicting spec numbers on the candidate (e.g. "18" when looking for "20", or "7.5" vs "7.0").
      if (itemNums.length && drugNums.length) {
        if (!itemNums.some((n) => haySet.has(n))) continue;
        if (drugNums.some((dn) => !numSet.has(dn))) continue;
      }
      let score = 0;
      let wordHits = 0;
      for (const t of tokens) {
        if (haySet.has(t)) {
          if (/\d/.test(t)) score += 5;
          else {
            score += t.length >= 4 ? 3 : 1;
            if (t.length >= 4) wordHits += 1;
          }
        } else if (t.length >= 5 && hayTokens.some((ht) => ht.startsWith(t) || t.startsWith(ht))) {
          score += 2;
          wordHits += 1;
        }
      }
      if (wordHits > 0 && score > bestScore) { bestScore = score; best = d; }
    }
    return bestScore >= 4 ? best : null;
  }
  function parsePackCount(unitStr) {
    const m = String(unitStr || '').match(/\bof\s+(\d+)\b/i);
    return m ? Number(m[1]) : 0;
  }
  /** The owner and the administrator; a nurse records movements, not balances. */
  const isManagement = () => Boolean(APP.user && ['owner', 'admin'].includes(APP.user.role));

  APP.register('consumables', {
    title: 'Consumables Store',
    subtitle: 'Gloves, dressings, lab and housekeeping supplies — what is held and what moves',

    async render(el, params) {
      const tabs = { shelf: shelfTab, receive: receiveTab, usage: usageTab };
      const open = tabs[params.tab] ? params.tab : 'shelf';

      el.innerHTML = `
        <div class="tabs" id="cs-tabs">
          <button data-tab="shelf" class="${open === 'shelf' ? 'active' : ''}">The shelf</button>
          <button data-tab="receive" class="${open === 'receive' ? 'active' : ''}">Receive a delivery</button>
          <button data-tab="usage" class="${open === 'usage' ? 'active' : ''}">What went where</button>
        </div>
        <div id="cs-body">${UI.loading()}</div>`;

      const body = el.querySelector('#cs-body');
      el.querySelectorAll('#cs-tabs button').forEach((b) => b.addEventListener('click', () => {
        el.querySelectorAll('#cs-tabs button').forEach((x) => x.classList.toggle('active', x === b));
        body.innerHTML = UI.loading();
        tabs[b.dataset.tab](body);
      }));
      await tabs[open](body);
    },
  });

  // ------------------------------------------------------------- the shelf
  async function shelfTab(body) {
    const state = { area: '', q: '', filter: '' };

    const draw = async () => {
      const data = await API.get('/api/consumables' + API.qs({
        area: state.area, q: state.q,
        low: state.filter === 'low' ? 1 : '',
        out: state.filter === 'out' ? 1 : '',
      }));
      meta = { areas: data.areas, kinds: data.kinds };

      body.innerHTML = `
        <div class="grid c4 mb">
          <div class="stat"><div class="label">Items on the list</div>
            <div class="value">${num(data.totals.items)}</div>
            <div class="foot">${data.shown === data.totals.items
    ? `across ${data.areas.length} areas` : `showing ${num(data.shown)} of them`}</div></div>
          <div class="stat ${data.totals.out ? 'crimson' : 'ok'}"><div class="label">Nothing left</div>
            <div class="value">${num(data.totals.out)}</div>
            <div class="foot">the shelf is empty</div></div>
          <div class="stat ${data.totals.low ? 'orange' : ''}"><div class="label">Running low</div>
            <div class="value">${num(data.totals.low)}</div>
            <div class="foot">below the re-order level</div></div>
          <div class="stat"><div class="label">Never counted</div>
            <div class="value">${num(data.totals.unknown)}</div>
            <div class="foot">on the list, not yet on the book</div></div>
        </div>

        ${data.totals.unknown ? `<div class="alert info">
          <b>${num(data.totals.unknown)} items have never been counted.</b> The list came off the
          purchase order, so it says what the clinic buys — not what is on the shelf today. Walk
          round with it and press <b>Count</b> on each one; from then on the figures are real.
          ${isManagement() ? `<div class="mt">
            <button class="btn ghost sm" id="cs-adopt">Start them at the ordered quantities</button>
            <span class="muted small">Writes the purchase order's quantity as an opening balance
              against each one, marked as coming from the order rather than from a count.</span>
          </div>` : ''}</div>` : ''}

        <div class="card"><div class="card-head"><h3>The store</h3>
          <input type="search" id="cs-q" placeholder="Gauze, cannula, bin liner…"
            value="${UI.esc(state.q)}" style="max-width:220px">
          <button class="btn sm" id="cs-add">+ Add an item</button>
          <!-- The shelf on paper, to walk the store with and write on. -->
          <button class="btn ghost sm" id="cs-print">Print the list</button>
        </div>
        <div class="card-body tight" id="cs-list"></div></div>`;

      const prependFilters = `
        <div class="dt-filter-item">
          <select id="cs-area" class="dt-filter" title="Filter by Area" aria-label="Filter by Area">
            <option value="">Everywhere</option>
            ${meta.areas.map((a) => `<option value="${UI.esc(a.code)}"${
  state.area === a.code ? ' selected' : ''}>${UI.esc(a.label)} (${a.items})</option>`).join('')}
          </select>
        </div>
        <div class="dt-filter-item">
          <select id="cs-filter" class="dt-filter" title="Filter by Stock status" aria-label="Filter by Stock status">
            <option value="">Everything</option>
            <option value="low"${state.filter === 'low' ? ' selected' : ''}>Running low</option>
            <option value="out"${state.filter === 'out' ? ' selected' : ''}>Nothing left</option>
          </select>
        </div>`;

      const host = body.querySelector('#cs-list');
      /*
       * The row reads as a statement, left to right: what came in, what has
       * been used out of it, what is left. A single "stock" number tells a
       * storekeeper nothing about whether a shelf is emptying fast or has
       * simply never been filled.
       */
      host.innerHTML = UI.table([
        { label: 'Item', render: (r) => `<b>${UI.esc(r.name)}</b>
          ${r.description ? `<div class="muted small">${UI.esc(r.description)}</div>` : ''}` },
        { label: 'Where', render: (r) => UI.esc(r.area_label || r.area) },
        { label: 'Unit', render: (r) => UI.esc(r.unit) },
        { label: 'Taken in', num: true, render: (r) => (r.taken_in
          ? num(r.taken_in) : '<span class="muted">—</span>') },
        { label: 'Used', num: true, render: (r) => (r.used
          ? `${num(r.used)}${r.wasted ? `<div class="muted small">${num(r.wasted)} wasted</div>` : ''}`
          : '<span class="muted">—</span>') },
        { label: 'Available', num: true, render: (r) => (r.movements
          ? `<b${r.on_hand <= 0 ? ' style="color:var(--danger)"' : ''}>${num(r.on_hand)}</b>`
            + (r.counted_adjust
              ? `<div class="muted small">${r.counted_adjust > 0 ? '+' : ''}${
                num(r.counted_adjust)} counted</div>` : '')
          : '<span class="muted">not counted</span>') },
        { label: 'Should hold', num: true, render: (r) => num(r.indent_qty) },
        { label: '', render: (r) => (!r.movements
          ? UI.badge('Not counted', '')
          : (r.on_hand <= 0
            ? UI.badge('Finished', 'danger')
            : (r.on_hand <= r.reorder_level ? UI.badge('Low', 'warn') : ''))) },
        { label: 'Last moved', render: (r) => (r.last_moved
          ? UI.esc(UI.dateShort(r.last_moved)) : '<span class="muted">—</span>') },
      ], data.rows, {
        emptyText: 'Nothing matches that.',
        prependFilters,
        keepBar: true,
      });
      UI.bindRows(host, data.rows, (r) => openItem(r.id, draw));

      body.querySelector('#cs-area').addEventListener('change', (e) => {
        state.area = e.target.value; draw();
      });
      body.querySelector('#cs-filter').addEventListener('change', (e) => {
        state.filter = e.target.value; draw();
      });
      let typing;
      const search = body.querySelector('#cs-q');
      search.addEventListener('input', () => {
        clearTimeout(typing);
        typing = setTimeout(() => { state.q = search.value.trim(); draw(); }, 300);
      });
      body.querySelector('#cs-add').addEventListener('click', () => openNewItem(draw));

      /*
       * Exactly what is on the screen, under exactly the filters in force,
       * and the sheet says which at the top. A print that quietly covered
       * the whole store while the screen showed one cupboard would be
       * checked against the wrong shelf.
       */
      const printBtn = body.querySelector('#cs-print');
      printBtn.disabled = !data.rows.length;
      printBtn.textContent = `Print the list (${data.rows.length})`;
      printBtn.addEventListener('click', () => CountSheet.consumables(data.rows, {
        filters: {
          Area: state.area
            ? (meta.areas.find((a) => a.code === state.area) || {}).label || state.area : '',
          Showing: state.filter === 'low' ? 'Running low'
            : state.filter === 'out' ? 'Nothing left' : '',
          Search: state.q,
        },
      }));

      const adopt = body.querySelector('#cs-adopt');
      if (adopt) {
        adopt.addEventListener('click', async () => {
          const ok = await UI.confirm('This writes the purchase order\'s quantity as the opening '
            + 'balance of every item that has never been counted. It is the best figure anybody '
            + 'has until the store is walked, and each one can be corrected by counting it.',
          { title: 'Start the store at the ordered quantities?' });
          if (!ok) return;
          try {
            const out = await API.post('/api/consumables/adopt-indent', {});
            UI.ok(`${out.opened} item(s) opened at the ordered quantity.`);
            await draw();
          } catch (err) { UI.err(err.message); }
        });
      }
    };

    await draw();
  }

  /** One item: what is on the shelf, and everything that has moved it. */
  async function openItem(id, onChanged) {
    const item = await API.get(`/api/consumables/${id}`);

    UI.modal({
      title: item.name,
      size: 'wide',
      body: `
        <p class="muted" style="margin-top:0">
          <code>${UI.esc(item.code)}</code> · ${UI.esc(item.area_label || item.area)}
          ${item.description ? ` · ${UI.esc(item.description)}` : ''}</p>

        <div class="grid c4 mb">
          <div class="stat"><div class="label">Taken in</div>
            <div class="value">${num(item.taken_in)}</div>
            <div class="foot">opening and deliveries</div></div>
          <div class="stat orange"><div class="label">Used</div>
            <div class="value">${num(item.used)}</div>
            <div class="foot">${num(item.issued)} issued${
  item.wasted ? ` · ${num(item.wasted)} wasted` : ''}</div></div>
          <div class="stat ${item.movements && item.on_hand <= 0 ? 'crimson' : 'teal'}">
            <div class="label">Available</div>
            <div class="value">${item.movements ? num(item.on_hand) : '—'}</div>
            <div class="foot">${UI.esc(item.unit)}${item.movements ? '' : ' · never counted'}${
  item.counted_adjust ? ` · ${item.counted_adjust > 0 ? '+' : ''}${num(item.counted_adjust)} from counts` : ''}</div></div>
          <div class="stat"><div class="label">Should hold</div>
            <div class="value">${num(item.indent_qty)}</div>
            <div class="foot">re-order at ${num(item.reorder_level)}</div></div>
        </div>

        <div class="btn-row mb">
          <button class="btn sm" data-act="receipt">Received</button>
          <button class="btn sm teal" data-act="issue">Issued</button>
          <button class="btn sm ok" data-act="pharmacy">Transfer to Pharmacy</button>
          <button class="btn ghost sm" data-act="count">Count</button>
          <button class="btn ghost sm" data-act="wastage">Damaged</button>
          <button class="btn ghost sm" data-act="edit">Edit the item</button>
        </div>
        <div id="cs-move"></div>

        <h4>What has moved it</h4>
        ${item.history.length ? UI.table([
    { label: 'Date', render: (m) => UI.esc(UI.dateShort(m.moved_on)) },
    { label: 'What', render: (m) => UI.esc((meta.kinds.find((k) => k.key === m.kind) || {}).label || m.kind) },
    { label: 'Qty', num: true, render: (m) => `${m.qty > 0 ? '+' : ''}${num(m.qty)}` },
    { label: 'Detail', render: (m) => UI.esc([m.supplier, m.invoice_no, m.issued_to, m.reason, m.notes]
      .filter(Boolean).join(' · ') || '—') },
    { label: 'By', render: (m) => UI.esc(m.by_name || '—') },
  ], item.history) : '<p class="muted">Nothing has moved yet.</p>'}`,
      footer: '<button class="btn ghost" data-act="__close">Close</button>',
      async onAction(act, modal) {
        if (act === '__close') return undefined;
        if (act === 'edit') {
          UI.closeModal();
          openEditItem(item, onChanged);
          return undefined;
        }
        const host = modal.querySelector('#cs-move');
        const openTransfer = async () => {
          host.innerHTML = UI.loading();
          try {
            const drugs = await loadPharmacyDrugs();
            host.innerHTML = transferForm(item, drugs);
            wireTransferForm(host, item, drugs, id, onChanged);
          } catch (err) {
            host.innerHTML = `<div class="alert danger">${UI.esc(err.message)}</div>`;
          }
        };

        if (act === 'pharmacy') {
          await openTransfer();
          return 'keep';
        }
        if (!['receipt', 'issue', 'count', 'wastage'].includes(act)) return 'keep';

        host.innerHTML = moveForm(act, item);
        host.querySelectorAll('[data-dest]').forEach((chip) => chip.addEventListener('click', () => {
          if (chip.dataset.dest === '__pharmacy__') {
            openTransfer();
            return;
          }
          const inp = host.querySelector('[name=issuedTo]');
          if (inp) inp.value = chip.dataset.dest;
        }));
        host.querySelector('[data-save]').addEventListener('click', async () => {
          const values = UI.formValues(host);
          if (act === 'issue' && /^pharmacy$/i.test(String(values.issuedTo || '').trim())) {
            const goSync = await UI.confirm(
              'You typed "Pharmacy". Use Transfer to Pharmacy so stock is automatically added to Pharmacy too?',
              { title: 'Sync stock to Pharmacy?' }
            );
            if (goSync) {
              await openTransfer();
              return;
            }
          }
          try {
            const out = await API.post(`/api/consumables/${id}/movements`, { kind: act, ...values });
            UI.ok(out.unchanged ? out.message
              : `${UI.titleise(act)} — ${num(out.on_hand)} ${item.unit} on the shelf now.`);
            UI.closeModal();
            if (onChanged) await onChanged();
            openItem(id, onChanged);
          } catch (err) {
            host.querySelector('#cs-move-err').innerHTML =
              `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
          }
        });
        return 'keep';
      },
    });
  }

  /** Transfer from Consumables Store into Pharmacy form + wiring. */
  function transferForm(item, drugs) {
    const matched = bestDrugMatch(item.name, drugs);
    const selectedVal = matched ? String(matched.id) : '__new__';
    const dfltBatch = `TRF-${today().replace(/-/g, '')}`;
    const dfltExpiry = plusYears(today(), 2);
    const packCount = parsePackCount(item.unit);
    const canAdopt = !item.movements && Number(item.indent_qty) > 0;

    return `<div class="card mb" style="border-color:var(--ok)"><div class="card-body">
      <div class="row-between mb" style="gap:8px;flex-wrap:wrap">
        <h4 style="margin:0;color:var(--ok)">Transfer to Pharmacy</h4>
        <span class="muted small">${item.movements
          ? `Available in store: <b>${num(item.on_hand)}</b> ${UI.esc(item.unit)}`
          : (canAdopt
            ? `Ordered qty (uncounted): <b>${num(item.indent_qty)}</b> ${UI.esc(item.unit)}`
            : `Available in store: <b>0</b> ${UI.esc(item.unit)}`)}</span>
      </div>
      ${canAdopt ? `<label class="inline-check mb" style="background:var(--info-soft);padding:8px 10px;border-radius:var(--radius-s)">
        <input type="checkbox" name="adoptOrderedQty" value="1" checked style="width:auto">
        <span>Not counted yet — start shelf balance at ordered qty (<b>${num(item.indent_qty)} ${UI.esc(item.unit)}</b>) before transferring</span>
      </label>` : ''}
      <div class="grid c2">
        <label class="field">
          <span>Quantity from store *</span>
          <input name="qty" type="number" min="0.01" step="any" required placeholder="e.g. 1">
          <span class="hint">Reduces from Consumables Store (${UI.esc(item.unit)})</span>
        </label>
        <label class="field">
          <span>Quantity to add in Pharmacy *</span>
          <div style="display:flex;gap:6px;align-items:center">
            <input name="pharmacyQty" type="number" min="0.01" step="any" required placeholder="e.g. 1">
            ${packCount > 1 ? `<button type="button" class="btn ghost sm" id="tr-mult" data-mult="${packCount}" title="Convert ${UI.esc(item.unit)} to individual units">×${packCount}</button>` : ''}
          </div>
          <span class="hint" id="tr-ph-unit-hint">Adds to Pharmacy batch stock</span>
        </label>
      </div>
      <div class="grid c2">
        <label class="field">
          <span>Find Pharmacy medicine</span>
          <input type="search" id="tr-drug-q" placeholder="Filter by medicine name or code…">
        </label>
        <label class="field">
          <span>Target item in Pharmacy *</span>
          <select name="drugId" id="tr-drug-sel">
            <option value="__new__"${selectedVal === '__new__' ? ' selected' : ''}>+ Create new item in Pharmacy (${UI.esc(item.name)})</option>
            ${drugs.map((d) => `<option value="${d.id}"${String(d.id) === selectedVal ? ' selected' : ''}>${UI.esc(d.name)}${d.pack_size ? ` (${UI.esc(d.pack_size)})` : ''}</option>`).join('')}
          </select>
        </label>
      </div>
      <div id="tr-new-box" class="grid c3 mb" ${selectedVal === '__new__' ? '' : 'hidden'}>
        ${UI.field({ name: 'newName', label: 'New Pharmacy name *', value: item.name })}
        ${UI.field({ name: 'packSize', label: 'Pack / unit', value: item.unit })}
        ${UI.field({ name: 'form', label: 'Form', value: 'consumable',
    options: ['consumable', 'iv_fluid', 'injection', 'drops', 'ointment', 'syrup', 'tablet', 'capsule', 'powder']
      .map((f) => ({ value: f, label: UI.titleise(f.replace('_', ' ')) })) })}
      </div>
      <div class="grid c3">
        ${UI.field({ name: 'batchNo', label: 'Batch No', value: dfltBatch, required: true })}
        ${UI.field({ name: 'expiryDate', label: 'Expiry date', type: 'date', value: dfltExpiry, required: true })}
        ${UI.field({ name: 'movedOn', label: 'Transfer date', type: 'date', value: today(), required: true })}
      </div>
      <div class="grid c2">
        ${UI.field({ name: 'mrp', label: 'Pharmacy MRP (₹)', type: 'number', step: '0.01',
    value: matched && matched.mrp ? matched.mrp : '' })}
        ${UI.field({ name: 'purchasePrice', label: 'Cost / purchase price (₹)', type: 'number', step: '0.01',
    value: matched && matched.purchase_price ? matched.purchase_price : '' })}
      </div>
      ${UI.field({ name: 'notes', label: 'Note', placeholder: 'Optional handover note' })}
      <div id="tr-err"></div>
      <button type="button" class="btn ok mt" data-transfer-save="1">Transfer to Pharmacy</button>
    </div></div>`;
  }

  function wireTransferForm(host, item, drugs, itemId, onChanged) {
    const qtyIn = host.querySelector('[name=qty]');
    const phQtyIn = host.querySelector('[name=pharmacyQty]');
    const sel = host.querySelector('#tr-drug-sel');
    const filter = host.querySelector('#tr-drug-q');
    const newBox = host.querySelector('#tr-new-box');
    const mrpIn = host.querySelector('[name=mrp]');
    const costIn = host.querySelector('[name=purchasePrice]');
    const hint = host.querySelector('#tr-ph-unit-hint');
    let phQtyEdited = false;

    const syncUnitHint = () => {
      const val = sel.value;
      newBox.hidden = val !== '__new__';
      const d = drugs.find((x) => String(x.id) === val);
      if (d) {
        hint.innerHTML = `Adds to <b>${UI.esc(d.name)}</b> (${UI.esc(d.pack_size || d.form || 'unit')}, UPP: ${d.units_per_pack || 1}) · <button type="button" class="link-btn" id="tr-use-new">Create "${UI.esc(item.name)}" instead</button>`;
        const sw = hint.querySelector('#tr-use-new');
        if (sw) sw.addEventListener('click', () => { sel.value = '__new__'; mrpIn.value = ''; costIn.value = ''; syncUnitHint(); });
        if (!mrpIn.value && d.mrp) mrpIn.value = d.mrp;
        if (!costIn.value && d.purchase_price) costIn.value = d.purchase_price;
      } else {
        hint.textContent = `Will create "${item.name}" in Pharmacy formulary and add batch stock`;
      }
    };
    syncUnitHint();

    qtyIn.addEventListener('input', () => {
      if (!phQtyEdited) phQtyIn.value = qtyIn.value;
    });
    phQtyIn.addEventListener('input', () => { phQtyEdited = true; });
    const mult = host.querySelector('#tr-mult');
    if (mult) {
      mult.addEventListener('click', () => {
        const q = Number(qtyIn.value) || 0;
        if (q > 0) {
          phQtyIn.value = Math.round(q * Number(mult.dataset.mult) * 100) / 100;
          phQtyEdited = true;
        }
      });
    }

    sel.addEventListener('change', () => {
      const d = drugs.find((x) => String(x.id) === sel.value);
      mrpIn.value = d && d.mrp ? d.mrp : '';
      costIn.value = d && d.purchase_price ? d.purchase_price : '';
      syncUnitHint();
    });

    filter.addEventListener('input', () => {
      const q = normMatchTokens(filter.value).join(' ');
      const rawQ = filter.value.trim().toLowerCase();
      const prev = sel.value;
      const list = rawQ ? drugs.filter((d) => {
        const hay = `${d.name} ${d.code}`.toLowerCase();
        return hay.includes(rawQ) || normMatchTokens(`${d.name} ${d.code}`).join(' ').includes(q);
      }) : drugs;
      sel.innerHTML = `<option value="__new__">+ Create new item in Pharmacy (${UI.esc(item.name)})</option>`
        + list.map((d) => `<option value="${d.id}">${UI.esc(d.name)}${d.pack_size ? ` (${UI.esc(d.pack_size)})` : ''}</option>`).join('');
      if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
      else if (q && list.length) sel.value = String(list[0].id);
      syncUnitHint();
    });

    host.querySelector('[data-transfer-save]').addEventListener('click', async () => {
      const btn = host.querySelector('[data-transfer-save]');
      const errBox = host.querySelector('#tr-err');
      errBox.innerHTML = '';
      const createNew = sel.value === '__new__';
      const adoptBox = host.querySelector('[name=adoptOrderedQty]');
      const payload = {
        qty: qtyIn.value,
        pharmacyQty: phQtyIn.value,
        adoptOrderedQty: adoptBox ? adoptBox.checked : false,
        createNew,
        drugId: createNew ? undefined : Number(sel.value),
        newName: createNew ? host.querySelector('[name=newName]').value : undefined,
        packSize: createNew ? host.querySelector('[name=packSize]').value : undefined,
        form: createNew ? host.querySelector('[name=form]').value : undefined,
        batchNo: host.querySelector('[name=batchNo]').value,
        expiryDate: host.querySelector('[name=expiryDate]').value,
        movedOn: host.querySelector('[name=movedOn]').value,
        mrp: mrpIn.value,
        purchasePrice: costIn.value,
        notes: host.querySelector('[name=notes]').value,
      };
      btn.disabled = true;
      try {
        const out = await API.post(`/api/consumables/${itemId}/transfer-to-pharmacy`, payload);
        if (createNew) _pharmacyDrugs = null;
        UI.ok(`Transferred ${num(out.transferredQty)} ${item.unit} → +${num(out.pharmacyQty)} added to Pharmacy (${out.drug.name}). Store balance: ${num(out.on_hand)}.`);
        UI.closeModal();
        if (onChanged) await onChanged();
        openItem(itemId, onChanged);
      } catch (err) {
        errBox.innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
        btn.disabled = false;
      }
    });
  }

  /**
   * The form for one movement.
   *
   * A count asks what is on the shelf, not what changed: the difference is
   * worked out and written as a correction, which is both easier to do
   * standing in a cupboard and honest about what happened.
   */
  function moveForm(kind, item) {
    const canAdopt = !item.movements && Number(item.indent_qty) > 0;
    const fields = {
      receipt: `${UI.field({ name: 'qty', label: 'Quantity', type: 'number', required: true,
    hint: `Counted in: ${item.unit}` })}
        ${UI.field({ name: 'supplier', label: 'From' })}
        ${UI.field({ name: 'invoiceNo', label: 'Invoice or DC number' })}
        ${UI.field({ name: 'unitCost', label: `Cost per ${item.unit}`, type: 'number',
    hint: 'Leave empty if the bill is not to hand — it is better empty than guessed.' })}`,
      issue: `${UI.field({ name: 'qty', label: 'Quantity', type: 'number', required: true,
    hint: `Counted in: ${item.unit}` })}
        <div>
          ${UI.field({ name: 'issuedTo', label: 'Where it went', required: true,
    placeholder: 'OP room 2, ward, injection room, laboratory…' })}
          <div class="btn-row" style="margin-top:-6px;margin-bottom:10px;gap:5px">
            <button type="button" class="btn ghost sm" data-dest="OP room">OP room</button>
            <button type="button" class="btn ghost sm" data-dest="Injection room">Injection room</button>
            <button type="button" class="btn ghost sm" data-dest="Ward">Ward</button>
            <button type="button" class="btn ghost sm" data-dest="Laboratory">Laboratory</button>
            <button type="button" class="btn ok sm" data-dest="__pharmacy__">Transfer to Pharmacy →</button>
          </div>
          ${canAdopt ? `<label class="inline-check" style="background:var(--info-soft);padding:7px 10px;border-radius:var(--radius-s);margin-bottom:8px">
            <input type="checkbox" name="adoptOrderedQty" value="1" checked style="width:auto">
            <span>Start shelf at ordered qty (<b>${num(item.indent_qty)} ${UI.esc(item.unit)}</b>)</span>
          </label>` : ''}
        </div>`,
      count: `${UI.field({ name: 'counted', label: 'How many are actually there',
    type: 'number', required: true,
    hint: `Counted in: ${item.unit}. What you can see on the shelf — the book is corrected to match it.` })}`,
      wastage: `${UI.field({ name: 'qty', label: 'Quantity', type: 'number', required: true,
    hint: `Counted in: ${item.unit}` })}
        ${UI.field({ name: 'reason', label: 'What happened to it', required: true,
    placeholder: 'Carton crushed, packet torn, past its date' })}`,
    };
    return `<div class="card mb"><div class="card-body">
      <h4 style="margin-top:0">${UI.esc((meta.kinds.find((k) => k.key === kind) || {}).label || kind)}</h4>
      <div class="grid c2">
        ${fields[kind]}
        ${UI.field({ name: 'movedOn', label: 'On', type: 'date', value: today(), required: true })}
      </div>
      ${UI.field({ name: 'notes', label: 'Note' })}
      <div id="cs-move-err"></div>
      <button class="btn mt" data-save="1">Save it</button>
    </div></div>`;
  }

  function openNewItem(onSaved) {
    UI.modal({
      title: 'Add an item to the store',
      body: `<form id="cs-new" class="grid c2">
        ${UI.field({ name: 'name', label: 'Item', required: true })}
        ${UI.field({ name: 'area', label: 'Where it is kept', required: true,
    options: meta.areas.map((a) => ({ value: a.code, label: a.label })) })}
        ${UI.field({ name: 'description', label: 'What it is',
    placeholder: 'Size, make, anything that tells one from another' })}
        ${UI.field({ name: 'unit', label: 'Counted in', value: 'Pcs',
    hint: 'Pcs, Box of 100, Roll, Pkt of 50 — whatever a count of it means.' })}
        ${UI.field({ name: 'indentQty', label: 'Should hold', type: 'number' })}
        ${UI.field({ name: 'openingQty', label: 'On the shelf now', type: 'number',
    hint: 'Leave empty if you have not counted it.' })}
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Add it</button>`,
      async onAction(act, modal) {
        if (act !== 'save') return undefined;
        const form = modal.querySelector('#cs-new');
        if (!form.reportValidity()) return 'keep';
        try {
          const made = await API.post('/api/consumables', UI.formValues(form));
          UI.ok(`${made.name} added as ${made.code}.`);
          if (onSaved) await onSaved();
        } catch (err) {
          UI.err(err.message);
          return 'keep';
        }
        return undefined;
      },
    });
  }

  function openEditItem(item, onSaved) {
    UI.modal({
      title: `Edit ${item.name}`,
      body: `<form id="cs-edit" class="grid c2">
        ${UI.field({ name: 'name', label: 'Item', value: item.name, required: true })}
        ${UI.field({ name: 'area', label: 'Where it is kept',
    options: meta.areas.map((a) => ({ value: a.code, label: a.label })) })}
        ${UI.field({ name: 'description', label: 'What it is', value: item.description || '' })}
        ${UI.field({ name: 'unit', label: 'Counted in', value: item.unit })}
        ${UI.field({ name: 'indentQty', label: 'Should hold', type: 'number', value: item.indent_qty })}
        ${UI.field({ name: 'reorderAt', label: 'Re-order at', type: 'number',
    value: item.reorder_at === null ? '' : item.reorder_at,
    hint: 'Left empty, a quarter of what it should hold.' })}
      </form>
      <p class="muted small">The quantity on the shelf is not edited here. Record what was
        received, issued or counted and the figure follows from it — that is what keeps a name
        and a date behind every number on this screen.</p>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Save</button>`,
      onMount(modal) { modal.querySelector('[name=area]').value = item.area; },
      async onAction(act, modal) {
        if (act !== 'save') return undefined;
        try {
          await API.patch(`/api/consumables/${item.id}`, UI.formValues(modal.querySelector('#cs-edit')));
          UI.ok('Saved.');
          if (onSaved) await onSaved();
        } catch (err) {
          UI.err(err.message);
          return 'keep';
        }
        return undefined;
      },
    });
  }

  // -------------------------------------------------------- a whole delivery
  /**
   * Receiving, as the delivery arrives: one supplier, one invoice, one date,
   * many lines. Typed line by line it is a delivery half typed.
   */
  async function receiveTab(body) {
    const data = await API.get('/api/consumables');
    meta = { areas: data.areas, kinds: data.kinds };
    const all = data.rows;
    const lines = [];

    body.innerHTML = `
      <div class="grid sidebar-right">
        <div class="card"><div class="card-head"><h3>What arrived</h3>
          <input type="search" id="rc-find" placeholder="Find an item…" style="max-width:260px">
        </div>
          <div class="card-body">
            <div id="rc-results" class="mb"></div>
            <div id="rc-lines"></div>
          </div></div>
        <div><div class="card"><div class="card-head"><h3>The delivery</h3></div>
          <div class="card-body">
            <form id="rc-head">
              ${UI.field({ name: 'supplier', label: 'From', placeholder: 'Royal International' })}
              ${UI.field({ name: 'invoiceNo', label: 'Invoice or DC number' })}
              ${UI.field({ name: 'movedOn', label: 'Received on', type: 'date', value: today(), required: true })}
              ${UI.field({ name: 'notes', label: 'Note' })}
            </form>
            <button class="btn block mt" id="rc-save" disabled>Take it in</button>
            <div id="rc-out"></div>
            <p class="muted small mt">Everything taken in here lands on the shelf straight away,
              with your name and the date against it.</p>
          </div></div></div>
      </div>`;

    const drawLines = () => {
      const host = body.querySelector('#rc-lines');
      host.innerHTML = lines.length ? UI.table([
        { label: 'Item', render: (l) => UI.esc(l.name) },
        { label: 'Unit', render: (l) => UI.esc(l.unit) },
        { label: 'Qty', render: (l) => `<input type="number" min="0.01" step="any" value="${l.qty}"
            data-qty="${l.id}" style="max-width:90px">` },
        { label: 'Cost each', render: (l) => `<input type="number" min="0" step="0.01"
            value="${l.unitCost === '' ? '' : l.unitCost}" data-cost="${l.id}"
            placeholder="—" style="max-width:100px">` },
        { label: '', render: (l) => `<button class="btn ghost sm" data-drop="${l.id}">Remove</button>` },
      ], lines, { bare: true }) : '<p class="muted">Find the items above and add them.</p>';

      if (!host._csLinesBound) {
        host._csLinesBound = true;
        host.addEventListener('input', (e) => {
          const qty = e.target.closest('[data-qty]');
          if (qty) {
            const line = lines.find((l) => String(l.id) === qty.dataset.qty);
            if (line) line.qty = qty.value;
            return;
          }
          const cost = e.target.closest('[data-cost]');
          if (cost) {
            const line = lines.find((l) => String(l.id) === cost.dataset.cost);
            if (line) line.unitCost = cost.value;
          }
        });
        host.addEventListener('click', (e) => {
          const b = e.target.closest('[data-drop]');
          if (!b) return;
          const at = lines.findIndex((l) => String(l.id) === b.dataset.drop);
          if (at !== -1) lines.splice(at, 1);
          drawLines();
        });
      }
      body.querySelector('#rc-save').disabled = lines.length === 0;
    };

    const find = body.querySelector('#rc-find');
    find.addEventListener('input', () => {
      const q = find.value.trim().toLowerCase();
      const host = body.querySelector('#rc-results');
      if (q.length < 2) return void (host.innerHTML = '');
      const hits = all.filter((r) => `${r.name} ${r.description || ''} ${r.code}`.toLowerCase()
        .includes(q)).slice(0, 12);
      host.innerHTML = hits.length
        ? hits.map((r) => `<button class="btn ghost sm" data-pick="${r.id}" style="margin:2px">
            ${UI.esc(r.name)} <span class="muted">${UI.esc(r.unit)}</span></button>`).join('')
        : '<span class="muted small">Nothing matches. Add it on the shelf tab first.</span>';
      host.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
        const item = all.find((r) => String(r.id) === b.dataset.pick);
        if (!item || lines.some((l) => l.id === item.id)) return;
        lines.push({ id: item.id, name: item.name, unit: item.unit, qty: 1, unitCost: '' });
        find.value = '';
        host.innerHTML = '';
        drawLines();
      }));
    });

    body.querySelector('#rc-save').addEventListener('click', async () => {
      const head = UI.formValues(body.querySelector('#rc-head'));
      try {
        const out = await API.post('/api/consumables/deliveries', {
          ...head,
          lines: lines.map((l) => ({ itemId: l.id, qty: l.qty, unitCost: l.unitCost })),
        });
        body.querySelector('#rc-out').innerHTML = `<div class="alert ok mt">
          <b>${out.received} item(s) taken in.</b>
          ${out.items.map((i) => `${UI.esc(i.name)} — ${num(i.onHand)}`).join('<br>')}</div>`;
        UI.ok('On the shelf.');
        lines.length = 0;
        drawLines();
      } catch (err) {
        body.querySelector('#rc-out').innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
      }
    });

    drawLines();
  }

  // ----------------------------------------------------------- what went where
  async function usageTab(body) {
    const to = today();
    const from = `${to.slice(0, 7)}-01`;

    body.innerHTML = `
      <div class="card"><div class="card-head"><h3>What went where</h3>
        <input type="date" id="us-from" value="${from}" style="max-width:165px">
        <input type="date" id="us-to" value="${to}" style="max-width:165px">
      </div><div class="card-body" id="us-body">${UI.loading()}</div></div>`;

    const draw = async () => {
      const r = await API.get('/api/consumables/usage' + API.qs({
        from: body.querySelector('#us-from').value,
        to: body.querySelector('#us-to').value,
      }));
      body.querySelector('#us-body').innerHTML = `
        <div class="grid c3 mb">
          <div class="stat"><div class="label">Movements recorded</div>
            <div class="value">${num(r.lines.reduce((t, l) => t + l.entries, 0))}</div>
            <div class="foot">in this window</div></div>
          <div class="stat teal"><div class="label">Spent on supplies</div>
            <div class="value">${money(r.spend)}</div>
            <div class="foot">where a cost was recorded</div></div>
          <div class="stat orange"><div class="label">Issued to the clinic</div>
            <div class="value">${num(Math.abs((r.lines.find((l) => l.kind === 'issue') || {}).qty || 0))}</div>
            <div class="foot">units, across all items</div></div>
        </div>

        <table class="plain small"><thead><tr><th>Movement</th>
          <th class="num">Entries</th><th class="num">Units</th><th class="num">Value</th></tr></thead><tbody>
          ${r.lines.filter((l) => l.entries).map((l) => `<tr>
            <td>${UI.esc(l.label)}</td><td class="num">${num(l.entries)}</td>
            <td class="num">${num(l.qty)}</td>
            <td class="num">${l.value ? money(l.value) : '<span class="muted">—</span>'}</td></tr>`).join('')
  || '<tr><td colspan="4" class="muted">Nothing moved in this window.</td></tr>'}
        </tbody></table>
        <p class="muted small">${UI.esc(r.note)}</p>

        <h4 class="mt">Where it went</h4>
        ${UI.table([
    { label: 'Place', render: (x) => UI.esc(x.place) },
    { label: 'Times', num: true, render: (x) => num(x.lines) },
    { label: 'Units', num: true, render: (x) => num(x.qty) },
  ], r.issuedTo, { emptyText: 'Nothing issued in this window.' })}

        <h4 class="mt">Going fastest</h4>
        ${UI.table([
    { label: 'Item', render: (x) => UI.esc(x.name) },
    { label: 'Unit', render: (x) => UI.esc(x.unit) },
    { label: 'Used', num: true, render: (x) => num(x.qty) },
  ], r.busiest, { emptyText: 'Nothing used in this window.' })}`;
    };

    body.querySelectorAll('#us-from, #us-to').forEach((f) => f.addEventListener('change', draw));
    await draw();
  }
})();
