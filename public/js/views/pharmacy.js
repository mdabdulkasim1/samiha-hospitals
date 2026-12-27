/* Pharmacy: dispensing queue, stock, and the drug formulary. */
(function () {
  'use strict';

  /**
   * Share a discount given on the whole bill across its lines, in proportion
   * to what each costs — the same split the server does, so the total on
   * screen is the total that prints.
   *
   * It has to be split because GST is charged rate by rate: a 12% medicine and
   * a 5% one cannot have one lump taken off the bottom. The paise left over by
   * rounding go on the largest line, where they cannot make a small line
   * negative, so the parts always sum to the whole.
   */
  const ML_FORMS = new Set([
    'injection', 'syrup', 'solution', 'suspension', 'infusion', 'iv_fluid',
    'drops', 'lotion', 'wash', 'liquid', 'shampoo', 'respule',
  ]);
  const WHOLE_PACK_UNITS = new Set(['strip', 'pack', 'bottle', 'vial', 'box', 'ampoule']);
  const isWholePackUnit = (u) => WHOLE_PACK_UNITS.has(String(u || '').toLowerCase().trim());

  function ensureRxAlertStyle() {
    if (document.getElementById('rx-alert-style')) return;
    const style = document.createElement('style');
    style.id = 'rx-alert-style';
    style.textContent = `
      @keyframes rxAlertPulse {
        0%   { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0.65); transform: scale(1); }
        60%  { box-shadow: 0 0 0 7px rgba(220, 38, 38, 0); transform: scale(1.06); }
        100% { box-shadow: 0 0 0 0 rgba(220, 38, 38, 0); transform: scale(1); }
      }
      .rx-alert-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
        vertical-align: middle;
        margin-left: 6px;
      }
      .rx-alert-dot {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 19px;
        height: 19px;
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: #dc2626;
        color: #fff;
        font-size: 12px;
        font-weight: 800;
        line-height: 1;
        cursor: pointer;
        animation: rxAlertPulse 1.6s infinite ease-in-out;
      }
      .rx-alert-tip {
        position: absolute;
        left: 50%;
        bottom: calc(100% + 8px);
        transform: translateX(-50%) translateY(3px);
        background: #7f1d1d;
        color: #fff;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        padding: 6px 10px;
        border-radius: 6px;
        box-shadow: 0 6px 16px rgba(15, 23, 42, 0.25);
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition: opacity 0.15s ease, transform 0.15s ease;
        z-index: 50;
      }
      .rx-alert-tip::after {
        content: '';
        position: absolute;
        top: 100%;
        left: 50%;
        transform: translateX(-50%);
        border: 5px solid transparent;
        border-top-color: #7f1d1d;
      }
      .rx-alert-wrap:hover .rx-alert-tip,
      .rx-alert-wrap:focus-within .rx-alert-tip,
      .rx-alert-wrap.open .rx-alert-tip {
        opacity: 1;
        visibility: visible;
        transform: translateX(-50%) translateY(0);
      }
    `;
    document.head.appendChild(style);
  }

  function rxAlertBadge(msg = 'Have you checked the prescription?') {
    ensureRxAlertStyle();
    return `<span class="rx-alert-wrap">
      <span class="rx-alert-dot" data-rx-tip role="button" tabindex="0" aria-label="${UI.esc(msg)}">!</span>
      <span class="rx-alert-tip" role="tooltip">${UI.esc(msg)}</span>
    </span>`;
  }

  function fmtQty(n) {
    const v = UI.round2(n);
    return Number.isInteger(v) ? UI.num(v) : UI.num(v, 2);
  }

  function fmtTotalUnits(packs, meta) {
    const units = Number(packs || 0) * meta.upp;
    return meta.isMl ? fmtQty(units) : UI.num(Math.round(units));
  }

  function fmtStockCell(packs, meta, { color = '' } = {}) {
    if (meta.upp > 1) {
      return `<b${color ? ` style="${color}"` : ''}>${UI.esc(fmtPackBreakdown(packs, meta))}</b>` +
        `<div class="muted small">${fmtTotalUnits(packs, meta)} ${UI.esc(meta.unitShort)}</div>`;
    }
    return color ? `<b style="${color}">${fmtQty(packs)}</b>` : fmtQty(packs);
  }

  function fmtPackBreakdown(packs, meta) {
    const upp = meta.upp;
    const raw = Number(packs) || 0;
    const sign = raw < 0 ? '-' : '';
    const totalUnits = Math.round(Math.abs(raw) * upp);
    const whole = Math.floor(totalUnits / upp);
    const rem = totalUnits - (whole * upp);
    const packWord = whole === 1 ? meta.packLabel : meta.packPlural;
    const unitWord = rem === 1 ? meta.unitLabel : meta.unitPlural;
    if (whole > 0 && rem > 0) return `${sign}${UI.num(whole)} ${packWord} ${UI.num(rem)} ${unitWord}`;
    if (whole > 0) return `${sign}${UI.num(whole)} ${packWord}`;
    if (rem > 0) return `${sign}${UI.num(rem)} ${unitWord}`;
    return `0 ${meta.packPlural}`;
  }

  function parseMlVolume(form, packSize, strength) {
    const f = String(form || '').toLowerCase().trim();
    const ps = String(packSize || '').toUpperCase().trim();
    const st = String(strength || '').toUpperCase().trim();
    if (!ML_FORMS.has(f)) return 1;
    if (!/[*xX]|AMP/.test(ps)) {
      const mPack = ps.match(/\b(\d+(?:\.\d+)?)\s*M{1,2}L\b/);
      if (mPack) return Math.max(1, Math.round(parseFloat(mPack[1])));
    }
    if (!/\/|MG|MCG|GM|IU|%/.test(st)) {
      const mStr = st.match(/^(\d+(?:\.\d+)?)\s*M{1,2}L$/);
      if (mStr && parseFloat(mStr[1]) >= 1) return Math.round(parseFloat(mStr[1]));
    }
    return 1;
  }

  function unitMeta(drug) {
    const upp = Math.max(1, Number(drug && drug.units_per_pack) || 1);
    const f = String((drug && drug.form) || '').toLowerCase().trim();
    const isCap = f === 'capsule';
    const isTab = f === 'tablet' || isCap;
    const isMl = drug && drug.is_ml !== undefined
      ? Boolean(drug.is_ml)
      : (!isTab && ML_FORMS.has(f) && (
        (upp > 1 && !/AMP/i.test(drug.pack_size || '') && !/\d+\s*S$/i.test(drug.pack_size || '')) ||
        parseMlVolume(f, drug.pack_size, drug.strength) > 1
      ));
    if (isTab) {
      return {
        upp, isMl: false,
        packLabel: 'strip', packPlural: 'strips',
        unitLabel: isCap ? 'capsule' : 'tablet',
        unitShort: isCap ? 'cap' : 'tab',
        unitPlural: isCap ? 'capsules' : 'tablets',
      };
    }
    if (isMl) {
      const isVial = f === 'injection';
      return {
        upp, isMl: true,
        packLabel: (drug && drug.pack_label) || (isVial ? 'vial' : 'bottle'),
        packPlural: (drug && drug.pack_label_plural) || (isVial ? 'vials' : 'bottles'),
        unitLabel: 'ml', unitShort: 'ml', unitPlural: 'ml',
      };
    }
    return {
      upp, isMl: false,
      packLabel: 'pack', packPlural: 'packs',
      unitLabel: 'unit', unitShort: 'unit', unitPlural: 'units',
    };
  }

  function unitMrpOf(stripMrp, upp) {
    const s = Number(stripMrp) || 0;
    if (!(s > 0)) return 0;
    if (upp <= 1) return UI.round2(s);
    const u = UI.round2(s / upp);
    return u > 0 ? u : 0.01;
  }

  /**
   * What a quantity of one medicine comes to, taken out of the batches in the
   * order the counter will actually take them — earliest expiry first.
   *
   * Supports whole-pack units ('strip', 'bottle', 'vial', 'pack') and base
   * units ('tablet', 'capsule', 'ml', 'unit').
   * Example: 100 ml vial at ₹200 -> ₹2.00 / ml -> 15 ml = ₹30.00.
   */
  function priceLine(drug, qty, unit = 'tablet') {
    const meta = unitMeta(drug);
    const upp = meta.upp;
    const wholePack = upp > 1 && isWholePackUnit(unit);
    const reqQty = Number(qty) || 0;
    if (reqQty <= 0) return 0;
    const batches = (drug.batches || []).slice();
    let leftPacks = wholePack ? reqQty : (upp > 1 ? reqQty / upp : reqQty);
    let total = 0;
    for (const b of batches) {
      if (leftPacks <= 1e-6) break;
      const batchPacks = Number(b.qty) || 0;
      const takePacks = Math.min(leftPacks, batchPacks);
      const stripMrp = b.stripMrp != null
        ? Number(b.stripMrp)
        : (b.unitMrp != null ? Number(b.unitMrp) * upp : (Number(b.mrp) || Number(drug.strip_mrp || drug.mrp || 0)));
      if (wholePack) {
        total += takePacks * UI.round2(stripMrp);
      } else {
        const takeUnits = upp > 1 ? Math.round(takePacks * upp * 100) / 100 : takePacks;
        total += takeUnits * unitMrpOf(stripMrp, upp);
      }
      leftPacks -= takePacks;
    }
    if (leftPacks > 1e-6) {
      const fallbackStrip = Number(drug.strip_mrp || drug.mrp || 0);
      if (wholePack) {
        total += leftPacks * UI.round2(fallbackStrip);
      } else {
        const leftUnits = upp > 1 ? Math.round(leftPacks * upp * 100) / 100 : leftPacks;
        total += leftUnits * unitMrpOf(fallbackStrip, upp);
      }
    }
    return UI.round2(total);
  }

  function apportion(lineTotals, discount) {
    const total = UI.round2(lineTotals.reduce((a, n) => a + n, 0));
    const want = UI.round2(Math.min(Math.max(Number(discount) || 0, 0), total));
    if (!want || !total) return lineTotals.map(() => 0);
    const parts = lineTotals.map((n) => UI.round2((n / total) * want));
    const drift = UI.round2(want - parts.reduce((a, n) => a + n, 0));
    if (drift) {
      let biggest = 0;
      for (let i = 1; i < lineTotals.length; i += 1) {
        if (lineTotals[i] > lineTotals[biggest]) biggest = i;
      }
      parts[biggest] = UI.round2(parts[biggest] + drift);
    }
    return parts;
  }

  /**
   * The discount, offered both ways because a counter thinks in both — "give
   * him twenty rupees off" and "ten percent for staff" — and recorded as
   * rupees whichever way it was entered, so the bill says what was actually
   * given rather than a percentage that would drift if a line changed.
   */
  function discountFields(value = 0) {
    return `
      <div class="grid c2">
        ${UI.field({ name: 'discountMode', label: 'Discount', value: 'amount',
          options: [{ value: 'amount', label: 'Rupees off' }, { value: 'pct', label: 'A percentage' }] })}
        ${UI.field({ name: 'discountValue', label: 'How much', type: 'number',
          step: '0.01', min: '0', value })}
      </div>`;
  }

  /** What those two boxes come to in rupees, against this bill's MRP total. */
  function discountAsked(scope, mrpTotal) {
    const mode = scope.querySelector('[name=discountMode]');
    const box = scope.querySelector('[name=discountValue]');
    if (!box) return 0;
    const v = Math.max(Number(box.value) || 0, 0);
    // A percentage over a hundred is a typo, not a giveaway. It is left as
    // typed so the total says the discount is more than the bill and the
    // button refuses, rather than quietly making the medicines free.
    if (mode && mode.value === 'pct') return UI.round2(mrpTotal * (v / 100));
    return UI.round2(v);
  }

  /**
   * What the patient pays, worked out the way the bill works it out.
   *
   * MRP already contains the GST, so the tax is extracted from the price
   * rather than added to it, and the discount comes off before the extraction
   * — a discount shown on an invoice reduces the value the tax is charged on,
   * which is what section 15(3)(a) of the CGST Act requires. Only a thermal
   * cash bill settles to the rupee; a prescription bill is paid to the paisa.
   */
  function rowDiscountRs(item, lineTotal) {
    const v = Math.max(Number(item && item.discValue) || 0, 0);
    if (!v) return 0;
    if (item && item.discMode === 'pct') return UI.round2(lineTotal * (v / 100));
    return UI.round2(v);
  }

  function billTotals(lines, discount, { roundToRupee = false } = {}) {
    const totals = lines.map((l) => UI.round2(l.total));
    const mrpTotal = UI.round2(totals.reduce((a, n) => a + n, 0));
    const rowDiscounts = lines.map((l, i) => Math.min(UI.round2(Math.max(Number(l.rowDiscount) || 0, 0)), totals[i]));
    const rowTooMuch = lines.some((l, i) => UI.round2(Math.max(Number(l.rowDiscount) || 0, 0)) > totals[i]);
    const rowDiscSum = UI.round2(rowDiscounts.reduce((a, n) => a + n, 0));
    const afterRow = totals.map((tot, i) => UI.round2(Math.max(tot - rowDiscounts[i], 0)));
    const remainingTotal = UI.round2(afterRow.reduce((a, n) => a + n, 0));
    const askedBill = UI.round2(Math.max(discount, 0));
    const billOff = Math.min(askedBill, remainingTotal);
    const shares = apportion(afterRow, billOff);
    const totalAsked = UI.round2(lines.reduce((a, l) => a + Math.max(Number(l.rowDiscount) || 0, 0), 0) + askedBill);

    let taxable = 0;
    let tax = 0;
    lines.forEach((l, i) => {
      const rate = Number(l.taxPct) || 0;
      const net = Math.max(afterRow[i] - shares[i], 0);
      const t = UI.round2((net * 100) / (100 + rate));
      taxable = UI.round2(taxable + t);
      tax = UI.round2(tax + UI.round2(net - t));
    });

    const payable = UI.round2(taxable + tax);
    const net = roundToRupee ? Math.round(payable) : payable;
    return { mrpTotal, asked: totalAsked, rowDiscount: rowDiscSum, billDiscount: billOff,
      discount: UI.round2(rowDiscSum + billOff), taxable, tax, payable, net,
      roundOff: UI.round2(net - payable), tooMuch: rowTooMuch || totalAsked > mrpTotal };
  }

  /** The same total, shown the same way, wherever the pharmacy bills. */
  function totalsBlock(t) {
    return `
      <div class="row-between"><span>MRP total</span><b>${UI.money(t.mrpTotal)}</b></div>
      ${t.discount ? `<div class="row-between" style="color:var(--orange-dark)">
        <span>Discount</span><span>− ${UI.money(t.discount)}</span></div>` : ''}
      <div class="row-between muted small"><span>Taxable value</span><span>${UI.money(t.taxable)}</span></div>
      <div class="row-between muted small"><span>GST included</span><span>${UI.money(t.tax)}</span></div>
      ${t.roundOff ? `<div class="row-between muted small"><span>Round off</span>
        <span>${t.roundOff > 0 ? '+' : '−'} ${UI.money(Math.abs(t.roundOff))}</span></div>` : ''}
      <div class="row-between" style="font-size:17px;border-top:1px solid var(--line);margin-top:6px;padding-top:8px">
        <b>To pay</b><b>${UI.money(t.net)}</b></div>
      ${t.tooMuch ? `<div class="alert warn mt">A discount of ${UI.money(t.asked)} is more
        than the bill. At most ${UI.money(t.mrpTotal)} can be taken off.</div>` : ''}`;
  }

  APP.register('pharmacy', {
    title: 'Pharmacy',
    subtitle: 'Dispensing, stock and formulary',

    async render(el, params) {
      if (params.visitId) return renderDispense(el, Number(params.visitId));
      // A prescription with no visit behind it — written for somebody who was
      // never booked in, or collected long after the visit closed.
      if (params.sheetId) return renderDispense(el, null, Number(params.sheetId));

      /*
       * The register is asked for its totals only — every medicine, so the
       * value on the tile is the whole shelf and not the page of it somebody
       * happens to be looking at. It is skipped for anyone who may not see a
       * price, who would be shown an empty tile otherwise.
       */
      const [queue, alerts, shelf] = await Promise.all([
        API.get('/api/pharmacy/queue'),
        API.get('/api/pharmacy/stock/alerts'),
        APP.seesPrices()
          ? API.get('/api/stock/register').catch(() => null)
          : null,
      ]);
      const worth = shelf && shelf.totals ? shelf.totals : null;
      const isSalesRole = APP.user && APP.user.role === 'pharmacy_sales';
      const PHARMACY_TABS = [
        { id: 'queue', label: 'Dispensing queue' },
        { id: 'counter', label: 'Counter sale' },
        { id: 'prescriptions', label: 'Prescriptions' },
        { id: 'sales', label: 'Bills' },
        { id: 'stock', label: 'Stock & alerts' },
        ...(!isSalesRole ? [
          { id: 'barcodes', label: 'Barcodes' },
          { id: 'purchases', label: 'Purchases' },
          { id: 'register', label: 'Stock register' },
          { id: 'opening', label: 'Opening stock' },
          { id: 'stocktake', label: 'Stock take' },
          { id: 'reconcile', label: 'Reconciliation' },
          { id: 'formulary', label: 'Formulary' },
        ] : []),
      ];

      el.innerHTML = `
        <div class="grid ${worth ? 'c4' : 'c3'} mb">
          <div class="stat crimson"><div class="label">Waiting to be dispensed</div>
            <div class="value">${UI.num(queue.length)}</div><div class="foot">Prescriptions from today</div></div>
          <div class="stat orange"><div class="label">At or below reorder level</div>
            <div class="value">${UI.num(alerts.lowStock.length)}</div><div class="foot">Raise a purchase order</div></div>
          <div class="stat teal"><div class="label">Expiring within 90 days</div>
            <div class="value">${UI.num(alerts.expiringSoon.length)}</div><div class="foot">Batches to rotate</div></div>
          ${worth ? `<div class="stat ok"><div class="label">Stock on hand</div>
            <div class="value">${UI.money(worth.stockValue)}</div>
            <div class="foot">${UI.num(worth.onHand)} unit(s) across ${UI.num(worth.medicines)} medicine(s)${
              worth.unrated ? ` · ${UI.num(worth.unrated)} unrated` : ''}</div></div>` : ''}
        </div>

        <div class="tabs" id="ph-tabs">
          ${PHARMACY_TABS.map((t, idx) => `
            <button class="${idx === 0 ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>
          `).join('')}
        </div>
        <div id="ph-body"></div>`;

      const body = el.querySelector('#ph-body');

      const tabs = {
        /**
         * Over-the-counter sale to a walk-in who is not our patient: no visit,
         * no file, no clinic invoice — just a bill settled at the counter.
         */
        async counter() {
          let drugs = await API.get('/api/pharmacy/drugs?limit=all');
          const cart = [];
          // The discount in rupees, however it was entered — the percentage is
          // a way of typing it, not a thing the bill records.
          let cartDiscount = 0;
          let cartNet = 0;
          let holds = [];

          body.innerHTML = `
            <div class="grid sidebar-right">
              <div>
                <div class="card">
                  <div class="card-head"><h3>Counter sale</h3>
                    <span class="muted small">For anyone buying medicines — they need not be our patient</span>
                    <span id="cs-hold-badge"></span>
                    <button type="button" class="btn ghost sm" id="cs-return">Return</button></div>
                  <div class="card-body">
                    <div class="search-row">
                      <input type="search" id="cs-scan" placeholder="Scan the barcode on the pack…" autofocus>
                      <input type="search" id="cs-q" placeholder="…or search by name">
                    </div>
                    <div id="cs-scan-out"></div>
                    <div id="cs-results"></div>
                    <div id="cs-cart" class="mt"></div>
                  </div>
                </div>
                <div id="cs-holds" class="mt"></div>
                <div id="cs-returns" class="mt"></div>
              </div>

              <div>
                <div class="card"><div class="card-head"><h3>Customer</h3></div>
                  <div class="card-body">
                    <form id="cs-form">
                      ${UI.field({ name: 'customerName', label: 'Name', placeholder: 'Optional, but useful on the bill' })}
                      ${UI.field({ name: 'customerPhone', label: 'Mobile' })}
                      ${UI.field({ name: 'rxReference', label: 'Outside prescription',
                        placeholder: 'Doctor and date, e.g. Dr A. Rahman, 28.08.2026',
                        hint: 'Required for Schedule H medicines' })}
                    </form>
                  </div>
                </div>

                <div class="card"><div class="card-head"><h3>Payment</h3></div>
                  <div class="card-body">
                    <div id="cs-total" class="mb"></div>
                    <form id="cs-pay">
                      ${discountFields()}
                      ${UI.field({ name: 'paymentMode', label: 'Paid by', value: 'cash',
                        options: ['cash', 'upi', 'card', 'netbanking'].map((m) => ({ value: m, label: UI.titleise(m) })) })}
                      ${UI.field({ name: 'paidAmount', label: 'Amount received', type: 'number', step: '0.01',
                        hint: 'Leave blank to record the bill as paid in full' })}
                      ${UI.field({ name: 'paymentReference', label: 'Reference' })}
                      <div class="grid c2">
                        <button class="btn ghost block" type="button" id="cs-hold" disabled>Hold</button>
                        <button class="btn block" type="submit" id="cs-save" disabled>Complete sale</button>
                      </div>
                    </form>
                    <div id="cs-out"></div>
                  </div>
                </div>
              </div>
            </div>`;

          const drawCart = () => {
            const host = body.querySelector('#cs-cart');
            const holdBtn = body.querySelector('#cs-hold');
            if (!cart.length) {
              host.innerHTML = UI.empty('Nothing on the bill yet — search for a medicine above.', '🧾');
              body.querySelector('#cs-total').innerHTML = '';
              body.querySelector('#cs-save').disabled = true;
              if (holdBtn) holdBtn.disabled = true;
              cartDiscount = 0;
              cartNet = 0;
              return;
            }
            if (holdBtn) holdBtn.disabled = false;
            host.innerHTML = UI.table([
              { label: 'Medicine', render: (c) => {
                const meta = unitMeta(c);
                return `<b>${UI.esc(c.name)}</b>` +
                  (c.mfr ? ` <span class="badge" style="background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700">${UI.esc(c.mfr)}</span>` : '') +
                  (Number(c.rx_required) === 1 ? rxAlertBadge('Have you checked the prescription?') : '') +
                  `<div class="muted small">${UI.esc(c.strength || '')} ${UI.esc(c.form || '')}` +
                  (meta.upp > 1 ? ` · <span style="color:var(--primary, #008080);font-weight:600">${meta.upp} ${UI.esc(meta.unitShort)}/${UI.esc(meta.packLabel)}</span>` : '') +
                  `${['H', 'H1', 'X'].includes(String(c.schedule_type || '').toUpperCase())
                      ? ' · ' + UI.badge('Schedule ' + c.schedule_type + ' — prescription only', 'warn')
                      : ''}</div>`;
              } },
              { label: 'Rate', num: true, render: (c) => {
                const meta = unitMeta(c);
                const stripMrp = c.strip_mrp != null ? c.strip_mrp : (c.mrp || 0);
                const uMrp = unitMrpOf(stripMrp, meta.upp);
                return meta.upp > 1
                  ? `<b>${UI.money(uMrp)}</b> <span class="muted small">/ ${UI.esc(meta.unitShort)}</span><div class="muted small">${UI.titleise(meta.packLabel)}: ${UI.money(stripMrp)}</div>`
                  : `<b>${UI.money(stripMrp)}</b>${meta.isMl ? ' <span class="muted small">/ ml</span>' : ''}`;
              } },
              { label: 'Unit', render: (c, i) => {
                const meta = unitMeta(c);
                if (meta.upp <= 1) return `<span class="muted small">${UI.esc(meta.isMl ? 'ml' : 'unit')}</span>`;
                return `<select data-unit="${i}" style="padding:4px 6px;font-size:12px;border-radius:4px">
                  <option value="${UI.esc(meta.unitLabel)}"${!isWholePackUnit(c.unit) ? ' selected' : ''}>${UI.titleise(meta.unitLabel)} (${UI.esc(meta.unitShort)})</option>
                  <option value="${UI.esc(meta.packLabel)}"${isWholePackUnit(c.unit) ? ' selected' : ''}>${UI.titleise(meta.packLabel)} (${meta.upp} ${UI.esc(meta.unitShort)})</option>
                </select>`;
              } },
              { label: 'Qty', num: true, render: (c, i) => {
                const meta = unitMeta(c);
                const whole = isWholePackUnit(c.unit);
                const maxVal = whole ? c.on_hand : UI.round2(c.on_hand * meta.upp);
                const allowFrac = meta.isMl && !whole;
                return `<input type="number" min="${allowFrac ? '0.1' : '1'}" step="${allowFrac ? 'any' : '1'}" max="${maxVal}" value="${c.qty}" data-qty="${i}" style="width:74px;text-align:right">`;
              } },
              { label: 'Stock', num: true, render: (c) => fmtStockCell(c.on_hand, unitMeta(c)) },
              { label: 'Discount', num: true, render: (c, i) => {
                const mode = c.discMode === 'pct' ? 'pct' : 'amount';
                const val = c.discValue ? c.discValue : '';
                const onStyle = 'background:#1d4ed8;color:#fff;border-color:#1d4ed8;font-weight:700';
                const offStyle = 'background:#fff;color:#334155;border-color:#cbd5e1;font-weight:600';
                return `<div style="display:inline-flex;flex-direction:column;align-items:flex-end;gap:4px">
                  <input type="number" min="0" step="0.01" placeholder="0" value="${UI.esc(val)}" data-disc-val="${i}"
                    style="width:74px;text-align:right;border-radius:8px;padding:6px 10px">
                  <div role="group" aria-label="Discount type" style="display:inline-flex;width:74px;border-radius:6px;overflow:hidden;box-shadow:0 0 0 1px #cbd5e1">
                    <button type="button" data-disc-mode="${i}" data-mode="amount"
                      style="flex:1;border:0;padding:4px 0;font-size:12px;line-height:1;cursor:pointer;${mode === 'amount' ? onStyle : offStyle}">₹</button>
                    <button type="button" data-disc-mode="${i}" data-mode="pct"
                      style="flex:1;border:0;border-left:1px solid #cbd5e1;padding:4px 0;font-size:12px;line-height:1;cursor:pointer;${mode === 'pct' ? onStyle : offStyle}">%</button>
                  </div>
                </div>`;
              } },
              { label: 'Amount', num: true, render: (c, i) => {
                const gross = priceLine(c, c.qty, c.unit || unitMeta(c).unitLabel);
                const rDisc = rowDiscountRs(c, gross);
                const netLine = UI.round2(Math.max(gross - rDisc, 0));
                const over = rDisc > gross;
                return `<span data-line-amt="${i}">${rDisc > 0
                  ? `<b${over ? ' style="color:var(--danger)"' : ''}>${UI.money(netLine)}</b>` +
                    `<div class="muted small" style="color:${over ? 'var(--danger)' : 'var(--orange-dark)'}">− ${UI.money(rDisc)}</div>`
                  : UI.money(gross)}</span>`;
              } },
              { label: '', render: (c, i) => `<button class="btn ghost sm" data-rm="${i}">×</button>` },
            ], cart);

            const refreshTotals = () => {
              const lines = cart.map((c) => {
                const total = priceLine(c, c.qty, c.unit || unitMeta(c).unitLabel);
                return { total, rowDiscount: rowDiscountRs(c, total), taxPct: c.tax_pct };
              });
              const afterRowSum = UI.round2(lines.reduce((a, l) => a + Math.max(l.total - l.rowDiscount, 0), 0));
              const t = billTotals(lines, discountAsked(body, afterRowSum), { roundToRupee: true });
              const scheduled = cart.filter((c) => ['H', 'H1', 'X'].includes(String(c.schedule_type || '').toUpperCase()));

              body.querySelector('#cs-total').innerHTML = totalsBlock(t) + (scheduled.length
                ? `<div class="alert warn mt">
                    ${UI.esc(scheduled.map((c) => c.name).join(', '))} ${scheduled.length > 1 ? 'are' : 'is'}
                    prescription-only. Record the outside prescription before completing the sale.</div>`
                : '');
              body.querySelector('#cs-save').disabled = t.tooMuch;
              cartDiscount = t.billDiscount;
              cartNet = t.net;
            };

            const refreshLineAmt = (i) => {
              const c = cart[i];
              const el = host.querySelector(`[data-line-amt="${i}"]`);
              if (!c || !el) return;
              const gross = priceLine(c, c.qty, c.unit || unitMeta(c).unitLabel);
              const rDisc = rowDiscountRs(c, gross);
              const netLine = UI.round2(Math.max(gross - rDisc, 0));
              const over = rDisc > gross;
              el.innerHTML = rDisc > 0
                ? `<b${over ? ' style="color:var(--danger)"' : ''}>${UI.money(netLine)}</b>` +
                  `<div class="muted small" style="color:${over ? 'var(--danger)' : 'var(--orange-dark)'}">− ${UI.money(rDisc)}</div>`
                : UI.money(gross);
            };

            host.querySelectorAll('[data-unit]').forEach((sel) => sel.addEventListener('change', () => {
              const i = Number(sel.dataset.unit);
              const meta = unitMeta(cart[i]);
              const wasWhole = isWholePackUnit(cart[i].unit);
              const nowWhole = isWholePackUnit(sel.value);
              cart[i].unit = sel.value;
              if (wasWhole && !nowWhole) {
                cart[i].qty = UI.round2(cart[i].qty * meta.upp);
              } else if (!wasWhole && nowWhole) {
                cart[i].qty = Math.max(1, Math.min(Math.round(cart[i].qty / meta.upp) || 1, Math.floor(cart[i].on_hand) || 1));
              }
              drawCart();
            }));

            host.querySelectorAll('[data-qty]').forEach((inp) => inp.addEventListener('change', () => {
              const i = Number(inp.dataset.qty);
              const meta = unitMeta(cart[i]);
              const whole = isWholePackUnit(cart[i].unit);
              const maxVal = whole ? cart[i].on_hand : UI.round2(cart[i].on_hand * meta.upp);
              const minVal = (meta.isMl && !whole) ? 0.01 : 1;
              const typed = Number(inp.value);
              cart[i].qty = Math.max(minVal, Math.min(Number.isFinite(typed) && typed > 0 ? typed : minVal, maxVal));
              setTimeout(drawCart, 0);
            }));
            host.querySelectorAll('[data-disc-mode]').forEach((btn) => btn.addEventListener('click', () => {
              const i = Number(btn.dataset.discMode);
              const nextMode = btn.dataset.mode === 'pct' ? 'pct' : 'amount';
              cart[i].discMode = nextMode;
              host.querySelectorAll(`[data-disc-mode="${i}"]`).forEach((b) => {
                const active = b.dataset.mode === nextMode;
                b.style.background = active ? '#1d4ed8' : '#fff';
                b.style.color = active ? '#fff' : '#334155';
                b.style.fontWeight = active ? '700' : '600';
              });
              refreshLineAmt(i);
              refreshTotals();
            }));
            host.querySelectorAll('[data-disc-val]').forEach((inp) => inp.addEventListener('input', () => {
              const i = Number(inp.dataset.discVal);
              const v = Number(inp.value);
              cart[i].discValue = Number.isFinite(v) && v > 0 ? v : 0;
              refreshLineAmt(i);
              refreshTotals();
            }));
            host.querySelectorAll('[data-rx-tip]').forEach((btn) => btn.addEventListener('click', (e) => {
              e.stopPropagation();
              const wrap = btn.closest('.rx-alert-wrap');
              const willOpen = !wrap.classList.contains('open');
              host.querySelectorAll('.rx-alert-wrap.open').forEach((w) => w.classList.remove('open'));
              if (willOpen) wrap.classList.add('open');
            }));
            host.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
              cart.splice(Number(b.dataset.rm), 1); drawCart();
            }));

            refreshTotals();
          };

          const drawHolds = () => {
            const badge = body.querySelector('#cs-hold-badge');
            const host = body.querySelector('#cs-holds');
            if (badge) {
              badge.innerHTML = holds.length
                ? UI.badge(`${holds.length} on hold`, 'warn')
                : '';
            }
            if (!host) return;
            if (!holds.length) {
              host.innerHTML = '';
              return;
            }
            host.innerHTML = `
              <div class="card">
                <div class="card-head"><h3>Held bills</h3>
                  <span class="muted small">${UI.num(holds.length)} parked — reopen to continue billing</span></div>
                <div class="card-body tight">
                  ${UI.table([
                    { label: 'Ref', render: (h) => `<code>${UI.esc(h.hold_no)}</code>` },
                    { label: 'Reference', render: (h) => `<b>${UI.esc(h.note || '—')}</b>` },
                    { label: 'Customer', render: (h) => (h.customer_name
                      ? `<b>${UI.esc(h.customer_name)}</b>${h.customer_phone ? `<div class="muted small">${UI.esc(h.customer_phone)}</div>` : ''}`
                      : (h.customer_phone ? UI.esc(h.customer_phone) : '<span class="muted">Walk-in</span>')) },
                    { label: 'Medicines', render: (h) => `<div class="small">${UI.esc((h.items || [])
                      .map((it) => `${it.drugName || `#${it.drugId}`} × ${it.qty}${it.unit ? ` ${it.unit}` : ''}`).join(', '))}</div>` },
                    { label: 'Est.', num: true, render: (h) => UI.money(h.total_estimate) },
                    { label: 'Held', render: (h) => `${UI.esc(UI.ago(h.created_at))}` +
                      (h.held_by_name ? `<div class="muted small">${UI.esc(h.held_by_name)}</div>` : '') },
                    { label: '', action: true, render: (h) => `<div class="btn-row nowrap">
                      <button type="button" class="btn teal sm" data-reopen-hold="${h.id}">Reopen</button>
                      <button type="button" class="btn ghost sm" data-discard-hold="${h.id}">Discard</button>
                    </div>` },
                  ], holds, { paginate: false })}
                </div>
              </div>`;
          };

          const loadHolds = async () => {
            holds = await API.get('/api/pharmacy/counter-sale/holds').catch(() => []);
            drawHolds();
          };

          /** Add a medicine to the bill, respecting what is actually in stock. */
          const addToCart = async (drug) => {
            const meta = unitMeta(drug);
            const upp = meta.upp;
            const existing = cart.find((c) => c.id === drug.id);
            const maxUnits = UI.round2(drug.on_hand * upp);
            if (!existing && Number(drug.rx_required) === 1) {
              const ok = await UI.confirm('Have you checked the prescription?', {
                title: `Prescription needed — ${drug.name}`,
                okLabel: 'Yes, checked',
                cancelLabel: 'Cancel',
              });
              if (!ok) return;
            }
            if (existing) {
              const whole = isWholePackUnit(existing.unit);
              const cap = whole ? drug.on_hand : maxUnits;
              const step = whole ? 1 : (meta.isMl ? 1 : (upp > 1 ? upp : 1));
              existing.qty = Math.min(UI.round2(existing.qty + step), cap);
            } else if (meta.isMl && upp > 1) {
              const f = String(drug.form || '').toLowerCase().trim();
              const preferMl = ['injection', 'infusion', 'iv_fluid', 'solution'].includes(f) || drug.on_hand < 1;
              if (preferMl) {
                cart.push({ ...drug, qty: Math.min(1, maxUnits), unit: 'ml' });
              } else {
                cart.push({ ...drug, qty: 1, unit: meta.packLabel });
              }
            } else {
              cart.push({ ...drug, qty: upp > 1 ? Math.min(upp, maxUnits) : 1, unit: meta.unitLabel });
            }
            drawCart();
          };

          // A barcode gun types the code and presses Enter, so Enter is the
          // whole interaction: scan, and the medicine drops onto the bill.
          const scanInput = body.querySelector('#cs-scan');
          const scanOut = body.querySelector('#cs-scan-out');
          scanInput.addEventListener('keydown', async (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            const code = scanInput.value.trim();
            if (!code) return;
            try {
              const hit = await API.get('/api/stock/scan' + API.qs({ code }));
              if (hit.expired) throw new Error(`That batch expired on ${UI.date(hit.batch.expiry_date)} — pull it off the shelf.`);
              if (hit.onHand <= 0) throw new Error(`${hit.drug.name} is out of stock.`);
              const master = drugs.find((d) => d.id === hit.drug.id)
                || { ...hit.drug, on_hand: hit.onHand };
              master.on_hand = hit.onHand;
              await addToCart(master);
              scanOut.innerHTML = `<div class="muted small">Added ${UI.esc(hit.drug.name)} ` +
                `${UI.esc(hit.drug.strength || '')}${hit.match === 'batch'
                  ? ` (batch ${UI.esc(hit.batch.batch_no)})` : ''}.</div>`;
            } catch (err) {
              scanOut.innerHTML = `<div class="alert danger">${UI.esc(err.message)}</div>`;
            }
            scanInput.value = '';
            scanInput.focus();
          });

          let t;
          body.querySelector('#cs-q').addEventListener('input', (e) => {
            clearTimeout(t);
            t = setTimeout(() => {
              const q = e.target.value.trim().toLowerCase();
              const host = body.querySelector('#cs-results');
              if (q.length < 2) return void (host.innerHTML = '');
              const hits = drugs.filter((d) => `${d.name} ${d.combo || ''} ${d.generic_name || ''} ${d.mfr || ''} ${d.code}`.toLowerCase().includes(q))
                .slice(0, 8);
              host.innerHTML = hits.length ? hits.map((d) => {
                const meta = unitMeta(d);
                const rate = d.sale_mrp || d.mrp;
                const stockLabel = d.on_hand <= 0
                  ? 'out of stock'
                  : (meta.upp > 1
                      ? `${fmtPackBreakdown(d.on_hand, meta)} (${fmtTotalUnits(d.on_hand, meta)} ${meta.unitShort}) in stock`
                      : `${fmtQty(d.on_hand)} in stock`);
                return `
                <button type="button" class="btn ghost sm block mb" data-add="${d.id}"
                  style="justify-content:space-between"${d.on_hand <= 0 ? ' disabled' : ''}>
                  <span><b>${UI.esc(d.name)}</b> ${d.mfr ? `<span class="badge" style="background:#e0f2fe;color:#0369a1;padding:1px 6px;border-radius:4px;font-size:10px;font-weight:700">${UI.esc(d.mfr)}</span>` : ''}${Number(d.rx_required) === 1 ? rxAlertBadge('Prescription needed') : ''} ${UI.esc(d.strength || '')}
                    ${['H', 'H1', 'X'].includes(String(d.schedule_type || '').toUpperCase())
                      ? `<span class="badge warn">Sch ${UI.esc(d.schedule_type)}</span>` : ''}</span>
                  <span>${UI.money(rate)}${meta.upp > 1 ? `/${UI.esc(meta.unitShort)}` : ''} · ${UI.esc(stockLabel)}</span>
                </button>`;
              }).join('') : '<div class="muted small">No medicine matched.</div>';

              host.querySelectorAll('[data-add]').forEach((b) => b.addEventListener('click', async () => {
                await addToCart(drugs.find((d) => d.id === Number(b.dataset.add)));
                body.querySelector('#cs-q').value = '';
                host.innerHTML = '';
              }));
            }, 200);
          });

          body.querySelectorAll('[name=discountValue], [name=discountMode]').forEach((f) =>
            f.addEventListener('input', drawCart));

          body.querySelector('#cs-pay').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = body.querySelector('#cs-save');
            btn.disabled = true;
            const payload = {
              ...UI.formValues(body.querySelector('#cs-form')),
              ...UI.formValues(body.querySelector('#cs-pay')),
              discount: cartDiscount,
              items: cart.map((c) => {
                const unit = c.unit || unitMeta(c).unitLabel;
                const lineGross = priceLine(c, c.qty, unit);
                return { drugId: c.id, qty: c.qty, unit, discount: rowDiscountRs(c, lineGross) };
              }),
            };
            delete payload.discountMode;
            delete payload.discountValue;
            try {
              const res = await API.post('/api/pharmacy/counter-sale', payload);
              body.querySelector('#cs-out').innerHTML = `<div class="alert ok mt">
                <b>Bill ${UI.esc(res.sale.bill_no)}</b> — ${UI.money(res.sale.net)}
                ${res.balance > 0 ? `· <b style="color:var(--danger)">${UI.money(res.balance)} still due</b>` : '· paid in full'}
                <div class="mt btn-row">
                  <button class="btn ghost sm" id="cs-print">Print</button>
                  <button class="btn ghost sm" id="cs-pdf">Print PDF</button>
                  <button class="btn teal sm" id="cs-wa">Send to WhatsApp</button>
                </div></div>`;
              UI.ok('Sale completed.');
              body.querySelector('#cs-print').addEventListener('click', () => printGstBill(res.sale.id, UI.openPrintWindow()));
              body.querySelector('#cs-pdf').addEventListener('click', () => openPharmacyPdf(res.sale.id));
              body.querySelector('#cs-wa').addEventListener('click', () => deliverGstBill(res.sale.id, {
                billNo: res.sale.bill_no,
                name: payload.customerName || '',
                number: payload.customerPhone || '',
              }));
              cart.length = 0;
              drawCart();
              body.querySelector('#cs-form').reset();
              body.querySelector('#cs-pay').reset();
            } catch (err) {
              body.querySelector('#cs-out').innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
              btn.disabled = false;
            }
          });

          body.querySelector('#cs-hold').addEventListener('click', async () => {
            if (!cart.length) return;
            const cust = UI.formValues(body.querySelector('#cs-form'));
            const ref = await UI.prompt({
              title: 'Hold bill',
              label: 'Reference',
              value: cust.customerName || cust.customerPhone || '',
              placeholder: 'e.g. Customer name, token, or waiting reason',
              okLabel: 'Hold bill',
            });
            if (!ref) return;
            const holdBtn = body.querySelector('#cs-hold');
            holdBtn.disabled = true;
            try {
              const payVals = UI.formValues(body.querySelector('#cs-pay'));
              const held = await API.post('/api/pharmacy/counter-sale/holds', {
                customerName: cust.customerName,
                customerPhone: cust.customerPhone,
                rxReference: cust.rxReference,
                note: ref,
                discountMode: payVals.discountMode || 'amount',
                discountValue: Number(payVals.discountValue) || 0,
                totalEstimate: cartNet,
                items: cart.map((c) => ({
                  drugId: c.id,
                  qty: c.qty,
                  unit: c.unit || unitMeta(c).unitLabel,
                  discMode: c.discMode === 'pct' ? 'pct' : 'amount',
                  discValue: Number(c.discValue) || 0,
                })),
              });
              cart.length = 0;
              body.querySelector('#cs-form').reset();
              body.querySelector('#cs-pay').reset();
              body.querySelector('#cs-out').innerHTML = '';
              body.querySelector('#cs-scan-out').innerHTML = '';
              drawCart();
              await loadHolds();
              UI.ok(`Bill ${held.hold_no} put on hold.`);
              scanInput.focus();
            } catch (err) {
              UI.err(err.message);
              holdBtn.disabled = false;
            }
          });

          body.querySelector('#cs-holds').addEventListener('click', async (e) => {
            const reopenBtn = e.target.closest('[data-reopen-hold]');
            if (reopenBtn) {
              const holdId = Number(reopenBtn.dataset.reopenHold);
              if (cart.length) {
                const ok = await UI.confirm(
                  'Replace the current items on the counter with this held bill?',
                  { title: 'Reopen held bill' }
                );
                if (!ok) return;
              }
              reopenBtn.disabled = true;
              try {
                const [held, latestDrugs] = await Promise.all([
                  API.post(`/api/pharmacy/counter-sale/holds/${holdId}/reopen`),
                  API.get('/api/pharmacy/drugs?limit=all').catch(() => drugs),
                ]);
                drugs = latestDrugs;
                cart.length = 0;
                const skipped = [];
                for (const it of (held.items || [])) {
                  const drug = drugs.find((d) => d.id === Number(it.drugId));
                  if (!drug || drug.on_hand <= 0) {
                    skipped.push(it.drugName || `#${it.drugId}`);
                    continue;
                  }
                  const meta = unitMeta(drug);
                  const unit = it.unit || meta.unitLabel;
                  const whole = isWholePackUnit(unit);
                  const maxVal = whole ? drug.on_hand : UI.round2(drug.on_hand * meta.upp);
                  const minVal = (meta.isMl && !whole) ? 0.01 : 1;
                  const qty = Math.max(minVal, Math.min(Number(it.qty) || minVal, maxVal));
                  cart.push({
                    ...drug, qty, unit,
                    discMode: it.discMode === 'pct' ? 'pct' : 'amount',
                    discValue: Number(it.discValue) || 0,
                  });
                }
                const form = body.querySelector('#cs-form');
                form.querySelector('[name=customerName]').value = held.customer_name || '';
                form.querySelector('[name=customerPhone]').value = held.customer_phone || '';
                form.querySelector('[name=rxReference]').value = held.rx_reference || '';
                const payForm = body.querySelector('#cs-pay');
                payForm.querySelector('[name=discountMode]').value = held.discount_mode || 'amount';
                payForm.querySelector('[name=discountValue]').value = held.discount_value ? String(held.discount_value) : '0';
                body.querySelector('#cs-out').innerHTML = '';
                drawCart();
                await loadHolds();
                if (skipped.length) {
                  UI.warn(`Reopened ${held.hold_no}; skipped out-of-stock item(s): ${skipped.join(', ')}.`);
                } else {
                  UI.ok(`Held bill ${held.hold_no} reopened.`);
                }
                scanInput.focus();
              } catch (err) {
                UI.err(err.message);
                reopenBtn.disabled = false;
              }
              return;
            }
            const discardBtn = e.target.closest('[data-discard-hold]');
            if (discardBtn) {
              const holdId = Number(discardBtn.dataset.discardHold);
              const ok = await UI.confirm('Discard this held bill?', { title: 'Discard held bill', danger: true });
              if (!ok) return;
              discardBtn.disabled = true;
              try {
                await API.del(`/api/pharmacy/counter-sale/holds/${holdId}`);
                UI.ok('Held bill discarded.');
                await loadHolds();
              } catch (err) {
                UI.err(err.message);
                discardBtn.disabled = false;
              }
            }
          });

          let returnRows = [];
          const drawReturns = () => {
            const host = body.querySelector('#cs-returns');
            if (!host) return;
            if (!returnRows.length) { host.innerHTML = ''; return; }
            host.innerHTML = `
              <div class="card">
                <div class="card-head"><h3>Counter sale returns</h3>
                  <span class="muted small">${UI.num(returnRows.length)} return bill(s) — stock added back</span></div>
                <div class="card-body tight">
                  ${UI.table([
                    { label: 'Return bill', render: (r) => `<code>${UI.esc(r.return_no)}</code>` },
                    { label: 'Invoice no.', render: (r) => `<code>${UI.esc(r.bill_no)}</code>` },
                    { label: 'Customer', render: (r) => (r.customer_name
                      ? `<b>${UI.esc(r.customer_name)}</b>${r.customer_phone ? `<div class="muted small">${UI.esc(r.customer_phone)}</div>` : ''}`
                      : (r.customer_phone ? UI.esc(r.customer_phone) : '<span class="muted">Walk-in</span>')) },
                    { label: 'Returned items', render: (r) => `<div class="small">${UI.esc((r.items || [])
                      .map((it) => `${it.drug_name} × ${it.qty}${it.unit ? ` ${it.unit}` : ''}`).join(', '))}</div>` },
                    { label: 'Refund', num: true, render: (r) => `<b>${UI.money(r.refund_amount)}</b><div class="muted small">${UI.esc(UI.titleise(r.refund_mode || 'cash'))}</div>` },
                    { label: 'Date', render: (r) => `${UI.esc(UI.dateTime(r.created_at))}` +
                      (r.by_name ? `<div class="muted small">${UI.esc(r.by_name)}</div>` : '') },
                    { label: 'Reason', render: (r) => UI.esc(r.reason || '—') },
                  ], returnRows, { emptyText: 'No returns yet.', exportName: 'counter-sale-returns' })}
                </div>
              </div>`;
          };
          const loadReturns = async () => {
            returnRows = await API.get('/api/pharmacy/counter-sale/returns').catch(() => []);
            drawReturns();
          };

          const openCounterReturn = () => {
            let found = null;
            const retQty = new Map();
            UI.modal({
              title: 'Counter sale return',
              size: 'wide',
              body: `
                <form id="ret-lookup" class="search-row mb">
                  <input type="search" id="ret-bill-no" placeholder="Enter invoice / bill number (e.g. PH261200001)…" required>
                  <button type="submit" class="btn sm">Find invoice</button>
                </form>
                <div id="ret-msg"></div>
                <div id="ret-body"></div>`,
              footer: `<button class="btn ghost" data-act="__close">Close</button>
                <button class="btn" data-act="submit-return" id="ret-submit" disabled>Complete return</button>`,
              onMount(modal) {
                const lookupForm = modal.querySelector('#ret-lookup');
                const billInput = modal.querySelector('#ret-bill-no');
                const msgHost = modal.querySelector('#ret-msg');
                const bodyHost = modal.querySelector('#ret-body');
                const submitBtn = modal.querySelector('#ret-submit');

                const updateRefundSummary = () => {
                  if (!found) { if (submitBtn) submitBtn.disabled = true; return; }
                  let total = 0;
                  let count = 0;
                  for (const it of found.items) {
                    const q = Number(retQty.get(it.id) || 0);
                    if (q > 0) {
                      count += 1;
                      const lineRef = it.sold_qty > 0 ? UI.round2((Number(it.amount || 0) * q) / it.sold_qty) : 0;
                      total = UI.round2(total + lineRef);
                      const cell = bodyHost.querySelector(`[data-ret-ref="${it.id}"]`);
                      if (cell) cell.textContent = UI.money(lineRef);
                    } else {
                      const cell = bodyHost.querySelector(`[data-ret-ref="${it.id}"]`);
                      if (cell) cell.textContent = '—';
                    }
                  }
                  const totEl = bodyHost.querySelector('#ret-total');
                  if (totEl) totEl.textContent = UI.money(total);
                  if (submitBtn) submitBtn.disabled = count === 0;
                };

                const renderInvoice = () => {
                  if (!found) { bodyHost.innerHTML = ''; updateRefundSummary(); return; }
                  const s = found.sale;
                  bodyHost.innerHTML = `
                    <div class="alert info mb">
                      <b>Invoice ${UI.esc(s.bill_no)}</b> · ${UI.esc(UI.dateTime(s.created_at))}
                      · ${s.customer_name ? UI.esc(s.customer_name) : 'Walk-in'}${s.customer_phone ? ` (${UI.esc(s.customer_phone)})` : ''}
                      · Bill total: <b>${UI.money(s.net)}</b> · Status: ${UI.statusBadge(s.status)}
                    </div>
                    ${UI.table([
                      { label: 'Medicine', render: (it) => `<b>${UI.esc(it.drug_name)}</b><div class="muted small">Batch ${UI.esc(it.batch_no || '—')} · Exp ${UI.esc(it.expiry_date ? UI.date(it.expiry_date) : '—')}</div>` },
                      { label: 'Sold', num: true, render: (it) => `${fmtQty(it.sold_qty)} <span class="muted small">${UI.esc(it.unit || '')}</span>` },
                      { label: 'Sold price', num: true, render: (it) => {
                        const unitPrice = it.sold_qty > 0 ? UI.round2(Number(it.amount || 0) / it.sold_qty) : Number(it.mrp || 0);
                        const disc = Number(it.discount || 0);
                        return `<b>${UI.money(it.amount)}</b>` +
                          `<div class="muted small">${UI.money(unitPrice)}${it.unit ? ` / ${UI.esc(it.unit)}` : ''}${disc > 0 ? ` · −${UI.money(disc)}` : ''}</div>`;
                      } },
                      { label: 'Returned', num: true, render: (it) => it.returned_qty > 0 ? `<b style="color:var(--orange-dark)">${fmtQty(it.returned_qty)}</b>` : '0' },
                      { label: 'Returnable', num: true, render: (it) => `<b>${fmtQty(it.returnable_qty)}</b>` },
                      { label: 'Return qty', num: true, render: (it) => it.returnable_qty > 0
                        ? `<input type="number" min="0" max="${it.returnable_qty}" step="any" placeholder="0"
                            value="${retQty.get(it.id) || ''}" data-ret-qty="${it.id}" style="width:82px;text-align:right">`
                        : '<span class="muted small">Done</span>' },
                      { label: 'Refund', num: true, render: (it) => `<span data-ret-ref="${it.id}">—</span>` },
                    ], found.items, { paginate: false })}
                    <form id="ret-meta" class="grid c3 mt">
                      ${UI.field({ name: 'refundMode', label: 'Refund mode', value: 'cash',
                        options: ['cash', 'upi', 'card', 'netbanking'].map((m) => ({ value: m, label: UI.titleise(m) })) })}
                      ${UI.field({ name: 'reason', label: 'Reason', placeholder: 'e.g. Wrong medicine, excess qty' })}
                      <div class="field"><label>Total refund</label>
                        <div style="font-size:20px;font-weight:700;padding-top:6px" id="ret-total">${UI.money(0)}</div></div>
                    </form>
                    ${found.previousReturns && found.previousReturns.length
                      ? `<div class="muted small mt">Previous return(s): ${found.previousReturns.map((pr) =>
                          `<code>${UI.esc(pr.return_no)}</code> (${UI.money(pr.refund_amount)})`).join(', ')}</div>`
                      : ''}`;

                  bodyHost.querySelectorAll('[data-ret-qty]').forEach((inp) => inp.addEventListener('input', () => {
                    const id = Number(inp.dataset.retQty);
                    const item = found.items.find((x) => Number(x.id) === id);
                    const raw = Number(inp.value);
                    const val = (Number.isFinite(raw) && raw > 0) ? Math.min(raw, item.returnable_qty) : 0;
                    if (raw > item.returnable_qty) inp.value = String(item.returnable_qty);
                    retQty.set(id, val);
                    updateRefundSummary();
                  }));
                  updateRefundSummary();
                };

                lookupForm.addEventListener('submit', async (e) => {
                  e.preventDefault();
                  const no = billInput.value.trim();
                  if (!no) return;
                  msgHost.innerHTML = '';
                  bodyHost.innerHTML = UI.loading();
                  retQty.clear();
                  found = null;
                  if (submitBtn) submitBtn.disabled = true;
                  try {
                    found = await API.get('/api/pharmacy/counter-sale/return-lookup' + API.qs({ billNo: no }));
                    if (found.sale.status === 'cancelled') {
                      msgHost.innerHTML = '<div class="alert warn">This invoice is cancelled and cannot be returned.</div>';
                      found = null;
                      bodyHost.innerHTML = '';
                      return;
                    }
                    renderInvoice();
                  } catch (err) {
                    msgHost.innerHTML = `<div class="alert danger">${UI.esc(err.message)}</div>`;
                    bodyHost.innerHTML = '';
                  }
                });

                billInput.focus();
              },
              async onAction(act, modal) {
                if (act !== 'submit-return') return;
                if (!found) { UI.err('Find an invoice first.'); return 'keep'; }
                const items = [];
                for (const it of found.items) {
                  const qty = Number(retQty.get(it.id) || 0);
                  if (qty > 0) items.push({ saleItemId: it.id, qty });
                }
                if (!items.length) { UI.err('Enter a return quantity for at least one medicine.'); return 'keep'; }
                const meta = UI.formValues(modal.querySelector('#ret-meta'));
                const res = await API.post('/api/pharmacy/counter-sale/returns', {
                  saleId: found.sale.id,
                  billNo: found.sale.bill_no,
                  refundMode: meta.refundMode || 'cash',
                  reason: meta.reason || '',
                  items,
                });
                const rb = res.returnBill;
                UI.ok(`Return ${rb.return_no} completed — ${UI.money(rb.refund_amount)} refunded & stock added back.`);
                drugs = await API.get('/api/pharmacy/drugs?limit=all').catch(() => drugs);
                await loadReturns();
              },
            });
          };

          body.querySelector('#cs-return').addEventListener('click', openCounterReturn);

          drawCart();
          await Promise.all([loadHolds(), loadReturns()]);
        },

        /**
         * Prescriptions the doctors have saved. A prescription written against
         * a visit is already in the dispensing queue; one written without a
         * visit only exists here, and this is where the counter finds it.
         */
        async prescriptions() {
          body.innerHTML = `<div class="card">
            <div class="card-head"><h3>Prescriptions from the doctors</h3>
              <span class="muted small">Newest first — open one to dispense against it</span></div>
            <div class="card-body tight" id="rx-list"></div></div>`;
          const host = body.querySelector('#rx-list');
          const rxDr = UI.dateRangeFilter({
            id: 'rx-date',
            defaultToday: true,
            onChange: () => loadRx(),
          });
          const loadRx = async () => {
            host.innerHTML = UI.loading();
            const d = rxDr.get();
            const rows = await API.get('/api/prescriptions' + API.qs({ from: d.from, to: d.to, limit: 500 }));
            host.innerHTML = UI.table([
              { label: 'Rx', render: (r) => `<code>${UI.esc(r.rx_no)}</code>` },
              { label: 'When', render: (r) => UI.esc(UI.dateTime(r.created_at)) },
              { label: 'Patient', render: (r) => `<b>${UI.esc(r.patient_name)}</b>` +
                `<div class="muted small">${UI.esc(r.uhid)} · ${UI.esc(r.age_years || '—')}` +
                `${r.age_years ? 'y' : ''} ${UI.esc(UI.titleise(r.gender || ''))}</div>` },
              { label: 'Diagnosis', render: (r) => UI.esc(r.diagnosis || '—') },
              { label: 'Medicines', render: (r) => `<div class="small">${UI.esc(r.medicines || '')}</div>` },
              { label: 'Signed', render: (r) => r.signed_at
                ? UI.badge('Signed', 'ok') : UI.badge('Not signed', '') },
              { label: '', render: (r) => `<button class="btn ghost sm" data-rx="${r.id}">Open</button>` },
            ], rows, {
              emptyText: 'No prescription matches this date range.',
              exportName: 'prescriptions',
              prependFilters: rxDr.render(),
              keepBar: true,
            });
          };
          rxDr.bind(host);

          if (!body._phRxBound) {
            body._phRxBound = true;
            body.addEventListener('click', (e) => {
              const b = e.target.closest('[data-rx]');
              if (b) openPrescription(Number(b.dataset.rx));
            });
          }
          await loadRx();
        },

        async sales() {
          const billDr = UI.dateRangeFilter({
            id: 'ps-date',
            defaultToday: true,
            onChange: () => loadSales(),
          });
          const d0 = billDr.get();
          const data = await API.get('/api/pharmacy/sales' + API.qs({ from: d0.from, to: d0.to, limit: 500 }));
          body.innerHTML = `
            <div class="grid c3 mb">
              <div class="stat teal"><div class="label">Prescription bills today</div>
                <div class="value">${UI.num(data.today.prescription.bills)}</div>
                <div class="foot">${UI.money(data.today.prescription.total)}</div></div>
              <div class="stat orange"><div class="label">Counter sales today</div>
                <div class="value">${UI.num(data.today.counter.bills)}</div>
                <div class="foot">${UI.money(data.today.counter.total)}</div></div>
              <div class="stat ok"><div class="label">Taken today</div>
                <div class="value">${UI.money(data.today.prescription.total + data.today.counter.total)}</div></div>
            </div>
            <div class="card"><div class="card-head"><h3>Pharmacy bills</h3></div>
              <div class="card-body tight" id="ps-list"></div></div>`;

          const listHost = body.querySelector('#ps-list');
          const drawSales = (rows) => {
            listHost.innerHTML = UI.table([
              { label: 'Bill', render: (r) => `<code>${UI.esc(r.bill_no)}</code>` },
              { label: 'Type', render: (r) => r.sale_type === 'counter'
                ? UI.badge('Counter', 'orange') : UI.badge('Prescription', 'teal') },
              { label: 'For', render: (r) => r.patient_name
                ? `<b>${UI.esc(r.patient_name)}</b><div class="muted small">${UI.esc(r.uhid)}</div>`
                : `${UI.esc(r.customer_name || 'Walk-in')}<div class="muted small">${UI.esc(r.customer_phone || '')}</div>` },
              { label: 'Items', num: true, render: (r) => UI.esc(r.item_count) },
              { label: 'Net', num: true, render: (r) => UI.money(r.net) },
              { label: 'Paid', num: true, render: (r) => r.sale_type === 'counter'
                ? UI.money(r.paid_amount) : UI.badge('On the visit bill', 'teal') },
              { label: 'By', render: (r) => UI.esc(r.by_name || '') },
              { label: 'When', render: (r) => UI.esc(UI.dateTime(r.created_at)) },
              { label: '', render: (r) => `<div class="btn-row nowrap">
                  <button class="btn ghost sm" data-view-bill="${r.id}">View</button>
                  <button class="btn ghost sm" data-pdf-bill="${r.id}">Print PDF</button>
                  <button class="btn teal sm" data-bill="${r.id}">WhatsApp</button>
                </div>` },
            ], rows, {
              emptyText: 'No pharmacy bills match this date range.',
              exportName: 'pharmacy-bills',
              prependFilters: billDr.render(),
              keepBar: true,
              footerSummary: UI.paymentFooterSummary,
            });
            listHost._phBillRows = rows;
            UI.bindRows(listHost, rows, (r) => viewGstBill(r.id));
          };

          const loadSales = async () => {
            listHost.innerHTML = UI.loading();
            const d = billDr.get();
            const res = await API.get('/api/pharmacy/sales' + API.qs({ from: d.from, to: d.to, limit: 500 }));
            drawSales(res.rows || []);
          };

          billDr.bind(listHost);
          drawSales(data.rows || []);
          if (!body._phBillBound) {
            body._phBillBound = true;
            body.addEventListener('click', (e) => {
              const v = e.target.closest('[data-view-bill]');
              if (v) { e.stopPropagation(); viewGstBill(Number(v.dataset.viewBill)); return; }
              const p = e.target.closest('[data-pdf-bill]');
              if (p) { e.stopPropagation(); openPharmacyPdf(Number(p.dataset.pdfBill)); return; }
              const b = e.target.closest('[data-bill]');
              if (b) {
                e.stopPropagation();
                const id = Number(b.dataset.bill);
                const row = (listHost._phBillRows || []).find((r) => r.id === id);
                deliverGstBill(id, row ? {
                  billNo: row.bill_no,
                  name: row.patient_name || row.customer_name || '',
                  number: row.patient_whatsapp || row.patient_phone || row.customer_phone || '',
                } : {});
              }
            });
          }
        },

        /*
         * Everything this clinic has prescribed and not yet handed over —
         * today's patients at the top, then anyone who took their prescription
         * away and has not come back for it. A sheet stays here until it is
         * dispensed or the pharmacist says it is being filled somewhere else,
         * because a patient deciding to buy on Friday is not a reason for the
         * record to lose sight of it.
         */
        async queue() {
          body.innerHTML = `<div class="card">
            <div class="card-head"><h3>Prescriptions to dispense</h3>
              <span class="muted small" id="q-sub"></span></div>
            <div class="card-body tight" id="q-list"></div></div>`;
          const host = body.querySelector('#q-list');
          const subEl = body.querySelector('#q-sub');
          const qDr = UI.dateRangeFilter({
            id: 'pq-date',
            defaultToday: true,
            onChange: () => loadQueue(),
          });

          const loadQueue = async () => {
            host.innerHTML = UI.loading();
            const d = qDr.get();
            const rows = await API.get('/api/pharmacy/queue' + API.qs({ from: d.from, to: d.to }));
            const waiting = rows.filter((r) => r.days_waiting >= 1).length;
            if (subEl) {
              subEl.textContent = `${UI.num(rows.length)} open${waiting ? ` · ${UI.num(waiting)} from an earlier day` : ''}`;
            }
            host.innerHTML = UI.table([
              { label: 'Token', render: (r) => (r.token_no
                ? `<span class="badge crimson">#${UI.esc(r.token_no)}</span>`
                : '<span class="muted small">walk-in</span>') },
              { label: 'Patient', render: (r) => {
                const as = UI.ageSex(r);
                return `<b>${UI.esc(r.patient_name)}</b>` +
                  `<div class="muted small">${UI.esc(r.uhid)}${as ? ' · ' + UI.esc(as) : ''}${r.phone ? ' · ' + UI.esc(r.phone) : ''}</div>`;
              } },
              { label: 'Prescription', render: (r) => `<code>${UI.esc(r.rx_no)}</code>` +
                (r.visit_no ? `<div class="muted small">${UI.esc(r.visit_no)}</div>` : '') },
              { label: 'Doctor', render: (r) => UI.esc(r.doctor_code || r.doctor_name || '—') },
              { label: 'Items', num: true, render: (r) => UI.esc(r.pending_items) },
              { label: 'Written', render: (r) => (r.days_waiting >= 1
                ? `<b style="color:var(--orange-dark)">${UI.esc(UI.ago(r.created_at))}</b>`
                : UI.esc(UI.ago(r.created_at))) },
              { label: 'Flags', render: (r) => r.allergies ? UI.badge('⚠ Allergy', 'danger') : '' },
              { label: '', render: (r) => `<button class="btn sm" data-open="${r.sheet_id}"
                  data-visit="${r.visit_id || ''}">Dispense</button>` +
                (APP.can(['pharmacy', 'pharmacy_sales'])
                  ? ` <button class="btn ghost sm" data-skip="${r.sheet_id}"
                       title="Not being filled here">Not here</button>` : '') },
            ], rows, {
              emptyText: 'Nothing waiting at the pharmacy counter for this date range.',
              exportName: 'dispensing-queue',
              prependFilters: qDr.render(),
              keepBar: true,
            });
            host._phQueue = rows;
          };

          qDr.bind(host);
          if (!host._phQueueBound) {
            host._phQueueBound = true;
            host.addEventListener('click', (e) => {
              const openBtn = e.target.closest('[data-open]');
              if (openBtn) {
                if (openBtn.dataset.visit) APP.navigate('pharmacy', { visitId: openBtn.dataset.visit });
                else APP.navigate('pharmacy', { sheetId: openBtn.dataset.open });
                return;
              }
              const skipBtn = e.target.closest('[data-skip]');
              if (skipBtn) {
                const row = (host._phQueue || []).find((r) => String(r.sheet_id) === skipBtn.dataset.skip);
                if (row) declinePrescription(row);
              }
            });
          }
          await loadQueue();
        },

        stock() {
          body.innerHTML = `
            <div class="grid c2">
              <div class="card"><div class="card-head"><h3>Low stock</h3>
                ${APP.can(['pharmacy']) ? '<button class="btn ghost sm" id="receive">+ Quick receive</button>' +
                  '<button class="btn sm" id="grn">+ Goods received</button>' : ''}</div>
                <div class="card-body tight">${UI.table([
                  { label: 'Medicine', render: (d) => `<b>${UI.esc(d.name)}</b><div class="muted small">${d.mfr ? `<span class="badge" style="background:#e0f2fe;color:#0369a1;font-size:10px;margin-right:4px;font-weight:700">${UI.esc(d.mfr)}</span>` : ''}${UI.esc(d.strength || '')} ${UI.esc(d.form || '')}</div>` },
                  { label: 'On hand', num: true, render: (d) => fmtStockCell(d.on_hand, unitMeta(d), { color: 'color:var(--danger)' }) },
                  { label: 'Reorder at', num: true, render: (d) => UI.esc(d.reorder_level) },
                ], alerts.lowStock, { emptyText: 'All medicines are above their reorder level.' })}</div>
              </div>
              <div class="card"><div class="card-head"><h3>Expiring soon</h3></div>
                <div class="card-body tight">${UI.table([
                  { label: 'Medicine', render: (b) => `<b>${UI.esc(b.drug_name)}</b><div class="muted small">${b.mfr ? `<span class="badge" style="background:#e0f2fe;color:#0369a1;font-size:10px;margin-right:4px;font-weight:700">${UI.esc(b.mfr)}</span>` : ''}Batch ${UI.esc(b.batch_no)}</div>` },
                  { label: 'Expiry', render: (b) => UI.esc(UI.date(b.expiry_date)) },
                  { label: 'Qty', num: true, render: (b) => fmtStockCell(b.qty_available, unitMeta(b)) },
                ], alerts.expiringSoon, { emptyText: 'No batch expires within 90 days.' })}</div>
              </div>
            </div>`;
          const rec = body.querySelector('#receive');
          if (rec) rec.addEventListener('click', openReceive);
          const grn = body.querySelector('#grn');
          if (grn) grn.addEventListener('click', () => StockUI.openGrn(() => APP.reload()));
        },

        // The purchase side of the pharmacy lives in its own module — see
        // views/stock.js — but reads as four more tabs on this screen.
        barcodes()  { return isSalesRole ? tabs.queue() : StockUI.barcodes(body); },
        purchases() { return isSalesRole ? tabs.queue() : StockUI.purchases(body); },
        register()  { return isSalesRole ? tabs.queue() : StockUI.register(body); },
        opening()   { return isSalesRole ? tabs.queue() : StockUI.opening(body); },
        stocktake() { return isSalesRole ? tabs.queue() : StockUI.stocktake(body); },
        reconcile() { return isSalesRole ? tabs.queue() : StockUI.reconciliation(body); },

        async formulary() {
          if (isSalesRole) return tabs.queue();
          body.innerHTML = `<div class="card">
            <div class="card-head"><h3>Drug formulary <span id="formulary-count" class="muted small" style="font-weight:normal;font-size:13px;margin-left:6px"></span></h3>
              <input type="search" id="dq" placeholder="Search medicines…" style="max-width:260px">
              ${APP.can(['pharmacy']) ? '<button class="btn ghost sm" id="add-drug">+ Add medicine</button>' : ''}</div>
            <div class="card-body tight" id="d-list">${UI.loading()}</div></div>`;
          let _drugCache = [];
          const load = async () => {
            const q = body.querySelector('#dq').value.trim();
            const drugs = await API.get('/api/pharmacy/drugs' + API.qs({ q, limit: 'all' }));
            _drugCache = drugs;
            const countEl = body.querySelector('#formulary-count');
            if (countEl) countEl.textContent = `(${drugs.length} medicine${drugs.length === 1 ? '' : 's'})`;
            const canEdit = APP.can(['pharmacy']);
            body.querySelector('#d-list').innerHTML = UI.table([
              { label: 'Code', render: (d) => `<code>${UI.esc(d.code)}</code>` },
              { label: 'Medicine', render: (d) => `<b>${UI.esc(d.name)}</b>` +
                (Number(d.rx_required) === 1 ? rxAlertBadge('Prescription needed') : '') +
                `<div class="muted small">${UI.esc(d.combo || d.generic_name || '')}${d.manufacturer ? ` · <span style="font-weight:600;color:var(--primary, #008080)">${UI.esc(d.manufacturer)}</span>` : ''}</div>` },
              { label: 'Combo', render: (d) => (d.combo || d.generic_name) ? `<span style="font-size:12px;font-weight:600;color:#1e293b">${UI.esc(d.combo || d.generic_name)}</span>` : '<span class="muted">—</span>' },
              { label: 'MFR', render: (d) => d.mfr ? `<b><span class="badge" style="background:#e0f2fe;color:#0369a1;padding:3px 8px;border-radius:4px;font-weight:700;font-size:11px">${UI.esc(d.mfr)}</span></b>` : (d.manufacturer ? UI.esc(d.manufacturer) : '—') },
              { label: 'Form & Pack', render: (d) => {
                const meta = unitMeta(d);
                return `${UI.esc(d.strength || '')} ${UI.esc(d.form || '')}` +
                  (d.pack_size ? `<div class="muted small">Pack: ${UI.esc(d.pack_size)}${meta.upp > 1 ? ` · <b>${meta.upp} ${UI.esc(meta.unitShort)}/${UI.esc(meta.packLabel)}</b>` : ''}</div>` : (meta.upp > 1 ? `<div class="muted small"><b>${meta.upp} ${UI.esc(meta.unitShort)}/${UI.esc(meta.packLabel)}</b></div>` : ''));
              } },
              { label: 'HSN', render: (d) => d.hsn ? `<code>${UI.esc(d.hsn)}</code>` : '—' },
              { label: 'Schedule', render: (d) => d.schedule_type ? UI.badge(d.schedule_type, (d.schedule_type === 'H' || d.schedule_type === 'H1' || d.schedule_type === 'X') ? 'warn' : '') : '—' },
              { label: 'MRP / Rate', num: true, render: (d) => {
                const meta = unitMeta(d);
                const stripMrp = d.strip_mrp != null ? d.strip_mrp : d.mrp;
                const stripCost = d.strip_purchase_price != null ? d.strip_purchase_price : d.purchase_price;
                const uMrp = stripMrp != null ? unitMrpOf(stripMrp, meta.upp) : null;
                const uCost = stripCost != null ? unitMrpOf(stripCost, meta.upp) : null;
                if (meta.upp > 1) {
                  return `<b>${UI.money(uMrp)}</b> <span class="muted small">/ ${UI.esc(meta.unitShort)}</span>` +
                    `<div class="muted small">${UI.titleise(meta.packLabel)}: ${UI.money(stripMrp)}${uCost != null ? ` · Cost: ${UI.money(uCost)}/${UI.esc(meta.unitShort)} (${UI.money(stripCost)}/${UI.esc(meta.packLabel)})` : ''}</div>`;
                }
                return `<b>${UI.money(d.mrp)}</b>${d.purchase_price ? `<div class="muted small">Cost: ${UI.money(d.purchase_price)}</div>` : ''}`;
              } },
              { label: 'On hand', num: true, render: (d) => {
                const meta = unitMeta(d);
                const isLow = d.on_hand <= d.reorder_level;
                const color = isLow ? 'color:var(--danger)' : '';
                return fmtStockCell(d.on_hand, meta, { color });
              } },
              { label: 'Next expiry', render: (d) => d.next_expiry ? UI.esc(UI.date(d.next_expiry)) : '—' },
              ...(canEdit ? [{ label: '', render: (d) => `<button class="btn ghost sm edit-drug" data-id="${d.id}" title="Edit medicine">✏️</button>` }] : []),
            ], drugs, { emptyText: 'No medicine matched.', exportName: 'pharmacy-formulary' });

            if (!body._rxTipBound) {
              body._rxTipBound = true;
              body.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-rx-tip]');
                if (!btn) return;
                e.stopPropagation();
                const wrap = btn.closest('.rx-alert-wrap');
                const willOpen = !wrap.classList.contains('open');
                body.querySelectorAll('.rx-alert-wrap.open').forEach((w) => w.classList.remove('open'));
                if (willOpen) wrap.classList.add('open');
              });
            }
            if (canEdit) {
              body._phReload = load;
              if (!body._phEditBound) {
                body._phEditBound = true;
                body.addEventListener('click', (e) => {
                  const btn = e.target.closest('.edit-drug');
                  if (!btn) return;
                  e.stopPropagation();
                  const drug = _drugCache.find((d) => String(d.id) === btn.dataset.id);
                  if (drug) openEditDrug(drug, body._phReload);
                });
              }
            }
          };
          let t;
          body.querySelector('#dq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 220); });
          const add = body.querySelector('#add-drug');
          if (add) add.addEventListener('click', openAddDrug);
          await load();
        },
      };

      const initialTab = (params && params.tab && PHARMACY_TABS.some((t) => t.id === params.tab))
        ? params.tab
        : 'queue';

      el.querySelectorAll('#ph-tabs button').forEach((b) => b.addEventListener('click', () => {
        const tabId = b.dataset.tab;
        if (!PHARMACY_TABS.some((t) => t.id === tabId)) return;
        el.querySelectorAll('#ph-tabs button').forEach((x) => x.classList.toggle('active', x === b));
        if (typeof tabs[tabId] === 'function') tabs[tabId]();
      }));

      const activeBtn = el.querySelector(`#ph-tabs button[data-tab="${initialTab}"]`);
      if (activeBtn) {
        el.querySelectorAll('#ph-tabs button').forEach((x) => x.classList.toggle('active', x === activeBtn));
      }
      if (typeof tabs[initialTab] === 'function') tabs[initialTab]();
    },
  });

  // ------------------------------------------------------------- dispensing
  async function renderDispense(el, visitId, sheetId = null) {
    const data = await API.get(visitId
      ? `/api/pharmacy/prescriptions/${visitId}`
      : `/api/pharmacy/sheet/${sheetId}`);
    const visit = data.visit;
    APP.setSubtitle(`${visit.patient_name} · ${visit.uhid} · ${visit.visit_no}`);
    APP.actions([{ id: 'back', label: '← Pharmacy queue', onClick: () => APP.navigate('pharmacy') }]);

    el.innerHTML = `
      ${visit.allergies ? `<div class="alert danger">⚠ <b>Allergies:</b> ${UI.esc(visit.allergies)} — check every item before dispensing.</div>` : ''}
      <div class="card">
        <div class="card-head"><h3>Prescription</h3><span class="muted small">Tick what you are handing over</span></div>
        <div class="card-body tight">
          <div class="table-wrap"><table><thead><tr>
            <th></th><th>Medicine</th><th>Dose &amp; frequency</th><th class="num">Prescribed</th>
            <th class="num">Already given</th><th class="num">Dispense now</th><th class="num">Stock</th><th>Status</th>
          </tr></thead><tbody>
            ${data.prescriptions.map((p) => {
              const meta = unitMeta(p);
              const upp = meta.upp;
              const remaining = Math.max((Number(p.quantity) || 0) - (Number(p.dispensed_qty) || 0), 0);
              const onHandUnits = UI.round2((Number(p.on_hand) || 0) * upp);
              const canGive = p.drug_id && remaining > 0 && onHandUnits > 0;
              const rxUnit = p.dose_unit || meta.unitShort;
              const isMlDiffUnit = meta.isMl && upp > 1 && String(rxUnit).toLowerCase() !== 'ml';
              const maxQty = isMlDiffUnit ? onHandUnits : Math.min(remaining, onHandUnits);
              const defQty = canGive ? Math.min(remaining, onHandUnits) : 0;
              const allowFrac = meta.isMl;
              return `<tr>
                <td><input type="checkbox" data-rx="${p.id}" data-drug="${p.drug_id || ''}"${canGive ? ' checked' : ' disabled'}></td>
                <td><b>${UI.esc(p.drug_name)}</b><div class="muted small">${UI.esc(p.master_name ? p.strength || '' : 'not in formulary')}${upp > 1 ? ` · <b>${upp} ${UI.esc(meta.unitShort)}/${UI.esc(meta.packLabel)}</b>` : ''}</div></td>
                <td>${UI.esc(p.dose || '')} ${UI.esc(p.frequency || '')} · ${UI.esc(p.duration_days || '?')} days
                  ${p.instructions ? `<div class="muted small">${UI.esc(p.instructions)}</div>` : ''}</td>
                <td class="num">${UI.esc(p.quantity || 0)} ${UI.esc(rxUnit)}</td>
                <td class="num">${UI.esc(p.dispensed_qty || 0)} ${UI.esc(meta.unitShort)}</td>
                <td class="num"><div style="display:inline-flex;align-items:center;gap:4px">
                  <input type="number" data-qty="${p.id}" value="${defQty}"
                    min="0" step="${allowFrac ? 'any' : '1'}" max="${maxQty}" style="width:76px;text-align:right"${canGive ? '' : ' disabled'}>
                  ${upp > 1
                    ? `<select data-dunit="${p.id}" style="padding:4px 6px;font-size:12px;border-radius:4px"${canGive ? '' : ' disabled'}>
                        <option value="${UI.esc(meta.unitLabel)}" selected>${UI.esc(meta.unitShort)}</option>
                        <option value="${UI.esc(meta.packLabel)}">${UI.titleise(meta.packLabel)}</option>
                      </select>`
                    : `<span class="muted small">${UI.esc(meta.unitShort)}</span>`}
                </div></td>
                <td class="num">${onHandUnits <= 0 ? '<b style="color:var(--danger)">0</b>' : fmtStockCell(p.on_hand, meta)}</td>
                <td>${UI.statusBadge(p.status)}</td>
              </tr>`;
            }).join('') || '<tr><td colspan="8">' + UI.empty('No prescription for this visit.', '💊') + '</td></tr>'}
          </tbody></table></div>
        </div>
        <div class="card-body">
          <div class="grid sidebar-right">
            <div>
              ${discountFields()}
              <div class="grid c2">
                ${UI.field({ name: 'paymentMode', label: 'Paid by', value: 'cash',
                  options: ['cash','upi','card','netbanking','wallet'].map((m) => ({ value: m, label: UI.titleise(m) })) })}
                ${UI.field({ name: 'paymentReference', label: 'Reference', placeholder: 'UPI / card reference' })}
              </div>
              <div class="muted small">The money is taken here. The patient has already left the cash
                counter, so this bill is settled at the pharmacy and the receipt is printed with it.</div>
            </div>
            <div>
              <div id="disp-total" class="mb"></div>
              <button class="btn block" id="do-dispense">Dispense, bill &amp; collect</button>
            </div>
          </div>
          <div id="disp-out"></div>
        </div>
      </div>`;

    /*
     * What the patient will be asked for, kept in step with the boxes above.
     * The quantities are the pharmacist's to change and the discount is theirs
     * to give, so the total has to be re-read from the screen each time rather
     * than worked out once when it was drawn.
     */
    const unitOf = (rxId, rx) => {
      const sel = el.querySelector(`[data-dunit="${rxId}"]`);
      return sel ? sel.value : unitMeta(rx).unitLabel;
    };

    const chosen = () => [...el.querySelectorAll('[data-rx]:checked')].map((cb) => {
      const rx = data.prescriptions.find((p) => String(p.id) === cb.dataset.rx);
      const qty = Number(el.querySelector(`[data-qty="${cb.dataset.rx}"]`).value) || 0;
      const unit = rx ? unitOf(cb.dataset.rx, rx) : 'unit';
      return { rx, qty, unit };
    }).filter((c) => c.rx && c.qty > 0);

    const drawTotal = () => {
      const lines = chosen().map((c) => ({ total: priceLine(c.rx, c.qty, c.unit), taxPct: c.rx.tax_pct }));
      const mrpTotal = UI.round2(lines.reduce((a, l) => a + l.total, 0));
      const t = billTotals(lines, discountAsked(el, mrpTotal));
      el.querySelector('#disp-total').innerHTML = lines.length
        ? totalsBlock(t)
        : '<div class="muted small">Tick a medicine to see what the bill comes to.</div>';
      el.querySelector('#do-dispense').disabled = t.tooMuch;
      billDiscount = t.discount;
    };

    // The discount in rupees, whichever way it was typed.
    let billDiscount = 0;
    el.querySelectorAll('[data-dunit]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const id = sel.dataset.dunit;
        const rx = data.prescriptions.find((p) => String(p.id) === id);
        const inp = el.querySelector(`[data-qty="${id}"]`);
        if (rx && inp) {
          const meta = unitMeta(rx);
          const upp = meta.upp;
          const whole = isWholePackUnit(sel.value);
          if (whole) {
            inp.step = '1';
            inp.max = rx.on_hand;
            inp.value = Math.max(1, Math.min(Math.round((Number(inp.value) || 1) / upp) || 1, Math.floor(rx.on_hand) || 1));
          } else {
            inp.step = meta.isMl ? 'any' : '1';
            const onHandUnits = UI.round2((Number(rx.on_hand) || 0) * upp);
            inp.max = onHandUnits;
            inp.value = UI.round2((Number(inp.value) || 1) * upp);
          }
        }
        drawTotal();
      });
    });
    el.querySelectorAll('[data-rx], [data-qty], [name=discountValue], [name=discountMode]')
      .forEach((f) => {
        f.addEventListener('input', drawTotal);
        f.addEventListener('change', drawTotal);
      });
    drawTotal();

    el.querySelector('#do-dispense').addEventListener('click', async (e) => {
      const items = [...el.querySelectorAll('[data-rx]:checked')].map((cb) => {
        const id = cb.dataset.rx;
        const rx = data.prescriptions.find((p) => String(p.id) === id);
        return {
          prescriptionId: Number(id),
          drugId: Number(cb.dataset.drug),
          qty: Number(el.querySelector(`[data-qty="${id}"]`).value),
          unit: rx ? unitOf(id, rx) : undefined,
        };
      }).filter((i) => i.qty > 0 && i.drugId);

      if (!items.length) return UI.err('Select at least one medicine with a quantity.');

      e.target.disabled = true;
      const send = async (acknowledge) => API.post('/api/pharmacy/dispense', {
        // Without a visit the sale stands on its own; the medicines are still
        // billed and paid for at this counter either way.
        patientId: visit.patient_id, visitId: visitId || undefined,
        discount: billDiscount,
        paymentMode: el.querySelector('[name=paymentMode]').value,
        paymentReference: el.querySelector('[name=paymentReference]').value || undefined,
        items, acknowledgeWarnings: acknowledge,
      });

      try {
        let res;
        try {
          res = await send(false);
        } catch (err) {
          if (err.status === 409 && /Safety check/.test(err.message)) {
            if (!(await UI.confirm(err.message, { title: 'Safety check', danger: true }))) { e.target.disabled = false; return; }
            res = await send(true);
          } else throw err;
        }
        el.querySelector('#disp-out').innerHTML = `<div class="alert ok mt">
          <b>Dispensed.</b> Bill ${UI.esc(res.sale.bill_no)} for ${UI.money(res.sale.net)}
          ${res.receiptNo
            ? `— collected here, receipt ${UI.esc(res.receiptNo)}.`
            : `added to the hospital bill ${UI.esc(res.invoice.invoice_no)}, settled at discharge.`}
          ${res.invoice.balance > 0.009
            ? `<div class="mt"><b style="color:var(--danger)">${UI.money(res.invoice.balance)} still to collect.</b></div>` : ''}
          <div class="mt btn-row">
            <button class="btn ghost sm" id="disp-print">Print</button>
            <button class="btn ghost sm" id="disp-pdf">Print PDF</button>
            <button class="btn teal sm" id="disp-wa">Send to WhatsApp</button>
            <button class="btn ghost sm" id="disp-back">Back to the queue</button></div></div>`;
        UI.ok(res.receiptNo ? 'Medicines dispensed and paid for.' : 'Medicines dispensed and billed.');
        el.querySelector('#disp-print').addEventListener('click', () => printGstBill(res.sale.id, UI.openPrintWindow()));
        el.querySelector('#disp-pdf').addEventListener('click', () => openPharmacyPdf(res.sale.id));
        el.querySelector('#disp-wa').addEventListener('click', () => deliverGstBill(res.sale.id, {
          billNo: res.sale.bill_no,
        }));
        el.querySelector('#disp-back').addEventListener('click', () => APP.navigate('pharmacy'));
      } catch (err) {
        UI.err(err.message);
        e.target.disabled = false;
      }
    });
  }

  /**
   * The pharmacy's GST tax invoice, laid out for an 80 mm thermal roll.
   *
   * A retail chemist's bill has to satisfy two rulebooks at once: Rule 46 of the
   * CGST Rules (supplier GSTIN, serial number, HSN, taxable value, rate-wise
   * CGST/SGST, total in words, place of supply, reverse-charge status) and the
   * Drugs & Cosmetics Rules (batch, expiry, drug licence numbers, and the
   * pharmacist who handed it over). Both are printed here.
   *
   * MRP already includes GST, so the tax is shown extracted from it — the
   * patient pays the printed MRP and not a paisa more.
   */
  /**
   * How the chemist's bill leaves the counter.
   *
   * The thermal roll is still one press away. The other sends the same tax
   * invoice — batch numbers, expiry dates, the rate-wise tax split and all —
   * as a PDF to a WhatsApp number, which is a patient who still has their
   * bill when they come back in six months, and a roll of paper the clinic
   * did not spend.
   */
  async function viewGstBill(saleId) {
    let inv;
    try {
      inv = await API.get(`/api/pharmacy/sales/${saleId}/invoice`);
    } catch (err) {
      return UI.err('Could not load pharmacy bill: ' + err.message);
    }
    const { sale = {}, items = [], summary = {} } = inv;
    const isCounter = sale.sale_type === 'counter';
    const patientName = `${sale.first_name || ''} ${sale.last_name || ''}`.trim()
      || sale.patient_name || sale.customer_name || 'Walk-in / Counter Sale';
    const phone = sale.patient_phone || sale.customer_phone || '—';
    const gross = Number(sale.gross || summary.mrpTotal || items.reduce((s, x) => s + Number(x.mrp) * Number(x.qty), 0));
    const paid = Number(sale.paid_amount || 0);
    const balance = Number(sale.balance !== undefined ? sale.balance : (Number(sale.net || 0) - paid));

    UI.modal({
      title: `Pharmacy Bill ${sale.bill_no}`,
      size: 'wide',
      body: `
        <div class="grid c4 mb" style="background:var(--bg);padding:12px 14px;border-radius:var(--radius-s);border:1px solid var(--line)">
          <div>
            <div class="muted small">Patient / Customer</div>
            <b>${UI.esc(patientName)}</b>
            ${sale.uhid ? `<div class="muted small"><code>${UI.esc(sale.uhid)}</code></div>` : ''}
            <div class="muted small">${UI.esc(phone)}</div>
          </div>
          <div>
            <div class="muted small">Bill Type</div>
            <div>${isCounter ? UI.badge('Counter Sale', 'orange') : UI.badge('Prescription', 'teal')}</div>
            ${sale.visit_no ? `<div class="muted small mt">Visit: <code>${UI.esc(sale.visit_no)}</code></div>` : ''}
            ${sale.doctor_name ? `<div class="muted small">Dr. ${UI.esc(sale.doctor_name)}</div>` : ''}
          </div>
          <div>
            <div class="muted small">Date &amp; Time</div>
            <b>${UI.esc(UI.dateTime(sale.created_at))}</b>
            <div class="muted small">By ${UI.esc(sale.billed_by || '—')}</div>
          </div>
          <div>
            <div class="muted small">Payment</div>
            ${isCounter
              ? `<div><b>${UI.money(paid)}</b> ${sale.payment_mode ? UI.badge(UI.titleise(sale.payment_mode), 'ok') : ''}</div>
                 ${balance > 0.009 ? `<div class="small" style="color:var(--danger)">Due: ${UI.money(balance)}</div>` : '<div class="muted small">Paid in full</div>'}`
              : `<div>${UI.badge('On visit bill', 'teal')}</div>`}
          </div>
        </div>

        <div class="table-wrap mb">
          <table>
            <thead>
              <tr>
                <th style="width:34px">#</th>
                <th>Medicine</th>
                <th>Batch / Expiry</th>
                <th class="num">Qty</th>
                <th class="num">MRP</th>
                <th class="num">GST</th>
                <th class="num">Amount</th>
              </tr>
            </thead>
            <tbody>
              ${items.map((i, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td>
                    <b>${UI.esc(i.drug_name)}${i.strength ? ` ${UI.esc(i.strength)}` : ''}</b>
                    <div class="muted small">${[i.mfr ? `MFR: ${UI.esc(i.mfr)}` : '', i.hsn_code ? `HSN: ${UI.esc(i.hsn_code)}` : ''].filter(Boolean).join(' · ') || '—'}</div>
                  </td>
                  <td>
                    <code>${UI.esc(i.batch_no || '—')}</code>
                    <div class="muted small">${i.expiry_date ? `Exp: ${UI.esc(monthYear(i.expiry_date))}` : ''}</div>
                  </td>
                  <td class="num">${UI.esc(i.qty)}${i.unit ? ` <span class="muted small">${UI.esc(i.unit)}</span>` : ''}</td>
                  <td class="num">${UI.money(i.mrp)}</td>
                  <td class="num">${UI.esc(i.tax_pct || 0)}%</td>
                  <td class="num"><b>${UI.money(Number(i.mrp) * Number(i.qty))}</b></td>
                </tr>`).join('') || '<tr><td colspan="7" class="muted">No medicines on this bill.</td></tr>'}
            </tbody>
          </table>
        </div>

        <div class="grid c2" style="align-items:end">
          <div class="muted small">
            Taxable value: <b>${UI.money(summary.taxable || 0)}</b> ·
            CGST: <b>${UI.money(summary.cgst || 0)}</b> ·
            SGST: <b>${UI.money(summary.sgst || 0)}</b>
          </div>
          <div style="margin-left:auto;min-width:240px">
            <div class="row-between small"><span>Gross</span><span>${UI.money(gross)}</span></div>
            ${Number(sale.discount) > 0 ? `<div class="row-between small" style="color:var(--warn)"><span>Discount</span><span>− ${UI.money(sale.discount)}</span></div>` : ''}
            ${sale.round_off ? `<div class="row-between small muted"><span>Round off</span><span>${sale.round_off > 0 ? '+' : '−'}${UI.money(Math.abs(sale.round_off))}</span></div>` : ''}
            <div class="row-between" style="border-top:1px solid var(--line);margin-top:4px;padding-top:6px;font-size:15px">
              <b>Net Payable</b><b>${UI.money(sale.net)}</b>
            </div>
          </div>
        </div>`,
      footer: `
        <button class="btn ghost" data-act="__close">Close</button>
        <button class="btn ghost" data-act="thermal">80mm Thermal Slip</button>
        <button class="btn ghost" data-act="print">Print</button>
        <button class="btn ghost" data-act="print-pdf">Print PDF</button>
        <button class="btn teal" data-act="whatsapp">Send to WhatsApp</button>`,
      onAction(act) {
        if (act === 'thermal') {
          printThermalBill(saleId, UI.openPrintWindow());
          return 'keep';
        }
        if (act === 'print') {
          printGstBill(saleId, UI.openPrintWindow());
          return 'keep';
        }
        if (act === 'print-pdf') {
          openPharmacyPdf(saleId);
          return 'keep';
        }
        if (act === 'whatsapp') {
          deliverGstBill(saleId, {
            billNo: sale.bill_no,
            name: patientName,
            number: sale.patient_whatsapp || sale.patient_phone || sale.customer_phone || '',
          });
          return 'keep';
        }
        return undefined;
      },
    });
  }

  function openPharmacyPdf(saleId) {
    const w = window.open(`/api/pharmacy/sales/${saleId}/pdf`, '_blank');
    if (!w) UI.err('Allow pop-ups to open the pharmacy bill PDF.');
  }

  async function ensureBillDelivery() {
    if (window.BillDelivery && window.BillDelivery.supports && window.BillDelivery.supports('pharmacy_sale')) {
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

  async function deliverGstBill(saleId, hint = {}) {
    let info = hint;
    if (!info.billNo) {
      try {
        const sale = await API.get(`/api/pharmacy/sales/${saleId}`);
        const row = sale.sale || sale;
        info = {
          billNo: row.bill_no,
          name: `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.customer_name || '',
          number: row.whatsapp || row.phone || row.customer_phone || '',
        };
      } catch { info = {}; }
    }
    try {
      const bd = await ensureBillDelivery();
      bd.open({
        kind: 'pharmacy_sale',
        id: saleId,
        docNo: info.billNo,
        patientName: info.name,
        suggested: info.number,
        print: (win) => printGstBill(saleId, win),
      });
    } catch (err) { UI.err(err.message); }
  }

  /**
   * The pharmacy's standard A5 Tax Invoice.
   * Follows the exact hospital billing sheet layout: letterhead, patient particulars grid,
   * medicine rows with batch/exp/hsn/mfr, net payable, in words, paid in full badge / UPI,
   * payments received block, and clinic stamp box.
   */
  async function printGstBill(saleId, windowRef = null) {
    const win = windowRef || UI.openPrintWindow();
    let pay = null;
    let inv = null;
    try {
      inv = await API.get(`/api/pharmacy/sales/${saleId}/invoice`);
    } catch (err) {
      if (win) win.close();
      UI.err('Could not load pharmacy invoice: ' + err.message);
      return;
    }
    try {
      pay = await API.get(`/api/pharmacy/sales/${saleId}/upi`);
    } catch { pay = null; }

    const { supplier: sup = {}, clinic = {}, sale = {}, items = [], summary = {} } = inv;
    const isCounter = sale.sale_type === 'counter';
    const age = sale.age_years ? `${sale.age_years} yrs`
      : (sale.dob ? `${Math.floor((Date.now() - new Date(sale.dob).getTime()) / (365.25 * 24 * 3600 * 1000))} yrs` : '—');
    const patientName = `${sale.first_name || ''} ${sale.last_name || ''}`.trim()
      || sale.patient_name || sale.customer_name || 'Counter Sale / Walk-in';
    const balance = Number(sale.balance !== undefined ? sale.balance : (Number(sale.net || 0) - Number(sale.paid_amount || 0)));
    const paid = Number(sale.paid_amount !== undefined ? sale.paid_amount : (Number(sale.net || 0) - balance));

    const payments = (sale.payments && sale.payments.length) ? sale.payments
      : (paid > 0 ? [{
          paid_at: sale.created_at,
          mode: sale.payment_mode || 'cash',
          reference: sale.payment_reference || '',
          amount: paid,
          receipt_no: sale.bill_no,
        }] : []);

    const gross = Number(sale.gross || summary.mrpTotal || items.reduce((s, x) => s + (Number(x.mrp) * Number(x.qty)), 0));

    const html = `${UI.sheetStyles()}
      <style>
        .inv-tot { margin-top: 10px; margin-left: auto; width: 62mm; }
        .inv-tot .line { display: flex; justify-content: space-between; padding: 2px 0; }
        .inv-tot .line.off { color: #B06A00; }
        .inv-tot .line.grand {
          border-top: 1px solid #16232B; margin-top: 4px; padding-top: 5px;
          font-size: 13px; font-weight: 700;
        }
        .inv-tot .line.due { font-weight: 700; color: #9E1B34; }
        .inv-words { margin-top: 6px; font-size: 9px; color: #5A6B74; font-style: italic; }
        .inv-pay { display: flex; gap: 10px; align-items: center; margin-top: 12px;
                   border: 1px solid #E4EAED; border-radius: 4px; padding: 8px 10px; }
        .inv-pay .qr { width: 27mm; height: 27mm; flex: none; }
        .inv-pay .qr svg { width: 100%; height: 100%; display: block; }
        .inv-pay .k { font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
                      color: #8B9AA2; font-weight: 600; }
        .inv-pay .vpa { font-weight: 700; font-size: 11.5px; }
        .inv-pay .amt { font-size: 13px; font-weight: 700; color: #9E1B34; }
        .inv-pay .how { font-size: 8.5px; color: #5A6B74; margin-top: 3px; line-height: 1.5; }
        .inv-paid { margin-top: 12px; text-align: center; font-weight: 700; color: #1B7A4B;
                    border: 1px dashed #1B7A4B; border-radius: 4px; padding: 6px; letter-spacing: 2px; }
        .inv-sub { font-size: 8.5px; color: #5A6B74; margin-top: 2px; line-height: 1.3; }
        .screen-toolbar { text-align: right; margin: 0 auto 10px; width: 148mm; box-sizing: border-box; }
        .screen-toolbar button { background: #fff; border: 1px solid #CBD5E1; padding: 6px 12px; border-radius: 6px; font-size: 11px; cursor: pointer; }
        .screen-toolbar button:hover { background: #F1F5F9; }
        @media print { .screen-toolbar { display: none !important; } }
      </style>
      <div class="screen-toolbar">
        <button onclick="window.__printThermal && window.__printThermal(${saleId})">🖨 Switch to 80mm thermal slip</button>
      </div>
      <div class="sheet">
        ${UI.sheetHead('Tax Invoice')}

        <div class="who">
          <div style="grid-column:span 2">
            <div class="k">Patient</div>
            <div class="v lead">${UI.esc(patientName)}</div>
          </div>
          <div><div class="k">Age / Sex</div>
            <div class="v">${UI.esc(age)} · ${UI.esc(UI.titleise(sale.gender || '—'))}</div></div>
          <div><div class="k">UHID</div><div class="v">${UI.esc(sale.uhid || '—')}</div></div>
          <div><div class="k">Invoice</div><div class="v">${UI.esc(sale.bill_no)}</div></div>
          <div><div class="k">Date</div><div class="v">${UI.esc(UI.date(sale.created_at))}</div></div>
          <div><div class="k">Mobile</div><div class="v">${UI.esc(sale.patient_phone || sale.customer_phone || '—')}</div></div>
          <div><div class="k">Aadhaar</div><div class="v">${aadhaarDigits(sale.aadhaar_number)}</div></div>
          ${sale.visit_no ? `<div><div class="k">Visit</div><div class="v">${UI.esc(sale.visit_no)}</div></div>` : ''}
          ${sale.doctor_code || sale.doctor_name ? `<div><div class="k">${sale.doctor_code ? 'Doctor code' : 'Doctor'}</div><div class="v">${UI.esc(sale.doctor_code || sale.doctor_name)}</div></div>` : ''}
          <div><div class="k">Bill type</div><div class="v">${UI.esc(isCounter ? 'Pharmacy (Counter)' : 'Pharmacy')}</div></div>
        </div>

        <table class="mt"><thead><tr>
          <th style="width:16px">#</th><th>Particulars</th>
          <th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>
        </tr></thead><tbody>
          ${items.map((i, n) => {
            const details = [
              i.batch_no ? `Batch: ${UI.esc(i.batch_no)}` : '',
              i.expiry_date ? `Exp: ${monthYear(i.expiry_date)}` : '',
              i.hsn_code ? `HSN: ${UI.esc(i.hsn_code)}` : '',
              i.mfr ? `MFR: ${UI.esc(i.mfr)}` : '',
            ].filter(Boolean).join(' · ');
            return `<tr><td>${n + 1}</td>
              <td>
                <div style="font-weight:600">${UI.esc(i.drug_name)}${i.strength ? ' ' + UI.esc(i.strength) : ''}</div>
                ${details ? `<div class="inv-sub">${details}</div>` : ''}
              </td>
              <td class="num">${UI.esc(i.qty)}${i.unit ? ' ' + UI.esc(i.unit) : ''}</td>
              <td class="num">${UI.money(i.mrp)}</td>
              <td class="num">${UI.money(Number(i.mrp) * Number(i.qty))}</td></tr>`;
          }).join('') || '<tr><td colspan="5">No medicines on this bill.</td></tr>'}
        </tbody></table>

        <div class="inv-tot">
          <div class="line"><span>Gross</span><span>${UI.money(gross)}</span></div>
          ${Number(sale.discount) > 0 ? `<div class="line off"><span>Discount</span><span>− ${UI.money(sale.discount)}</span></div>` : ''}
          ${Number(sale.tax) > 0 ? `<div class="line"><span>Tax</span><span>${UI.money(sale.tax)}</span></div>` : ''}
          ${sale.round_off ? `<div class="line"><span>Round off</span><span>${sale.round_off > 0 ? '+ ' : '− '}${UI.money(Math.abs(sale.round_off))}</span></div>` : ''}
          <div class="line grand"><span>Net payable</span><span>${UI.money(sale.net)}</span></div>
          ${paid > 0 ? `<div class="line"><span>Paid</span><span>${UI.money(paid)}</span></div>` : ''}
          ${balance > 0.009 ? `<div class="line due"><span>Balance due</span><span>${UI.money(balance)}</span></div>` : ''}
        </div>
        <div class="inv-words">Rupees ${UI.esc(rupeesInWords(sale.net))} only.</div>

        ${balance > 0.009 && pay && pay.svg ? `
          <div class="inv-pay">
            <div class="qr">${pay.svg}</div>
            <div>
              <div class="k">Scan to pay by UPI</div>
              <div class="amt">${UI.money(pay.amount)}</div>
              <div class="vpa">${UI.esc(pay.upiId)}</div>
              <div class="how">Open any UPI app — GPay, PhonePe, Paytm, BHIM — scan this code and confirm.
                The amount and the invoice number ${UI.esc(sale.bill_no)} are already in it.
                <br>Payable to ${UI.esc(pay.payee || '')}.</div>
            </div>
          </div>` : ''}
        ${balance <= 0.009 && sale.net > 0 ? '<div class="inv-paid">PAID IN FULL</div>' : ''}

        ${payments && payments.length ? `
          <div class="block"><div class="k">Payments received</div>
            <table><tbody>
              ${payments.map((p) => `<tr>
                <td>${UI.esc(UI.date(p.paid_at))} · ${UI.esc(payMode(p.mode))}${
                  p.reference ? ' · ' + UI.esc(p.reference) : ''}</td>
                <td class="num">${UI.money(p.amount)}</td>
                <td class="num">${UI.esc(p.receipt_no || sale.bill_no)}</td></tr>`).join('')}
            </tbody></table></div>` : ''}

        <div class="stamp-row">
          <div class="stamp"><div class="box"></div>
            <div class="cap">For ${UI.esc((clinic && clinic.name) || (APP.clinic || {}).name || 'SAMIHA POLYCLINIC & DIAGNOSTICS')}</div></div>
        </div>

        <div class="note">Computer-generated invoice — valid without a signature.
          Please keep it for your records and for any insurance reimbursement.
          ${(clinic && clinic.gstin) || (APP.clinic || {}).gstin ? `GSTIN ${UI.esc((clinic && clinic.gstin) || APP.clinic.gstin)}.` : ''}
          ${sup.dlNumbers || (clinic && clinic.dl_no) || (APP.clinic || {}).dl_no ? `DL. No. ${UI.esc(sup.dlNumbers || clinic.dl_no || APP.clinic.dl_no)}.` : ''}</div>
      </div>`;

    if (win) {
      win.__printThermal = (id) => printThermalBill(id, win);
    }
    UI.printSheet(html, 'Tax invoice ' + sale.bill_no, win);
  }

  /**
   * The 80mm thermal slip fallback for POS thermal printers.
   */
  async function printThermalBill(saleId, windowRef = null) {
    const inv = await API.get(`/api/pharmacy/sales/${saleId}/invoice`);
    const { supplier: sup, sale, items, summary, hsnSummary } = inv;
    const rs = (n) => `${inv.currencySymbol}${Number(n || 0).toFixed(2)}`;
    const isCounter = sale.sale_type === 'counter';

    const missing = [];
    if (!sup.gstin) missing.push('GSTIN');
    if (!sup.dlNumbers) missing.push('drug licence numbers');
    if (!sup.pharmacistName) missing.push('pharmacist name');

    const html = `
      <div class="receipt">
        <div class="r-head">
          <img class="r-logo" src="/assets/logo-pharmacy.svg" alt="">
          <div class="r-name">${UI.esc(sup.name)}</div>
          <div class="r-tag">${UI.esc(sup.tagline)}</div>
          <div class="r-line">${UI.esc(sup.address)}</div>
          <div class="r-line">Ph: ${UI.esc(sup.phone)}</div>
          ${sup.gstin ? `<div class="r-line">GSTIN: <b>${UI.esc(sup.gstin)}</b></div>` : ''}
          ${sup.dlNumbers ? `<div class="r-line">D.L. No: ${UI.esc(sup.dlNumbers)}</div>` : ''}
          ${sup.fssai ? `<div class="r-line">FSSAI: ${UI.esc(sup.fssai)}</div>` : ''}
          <div class="r-title">TAX INVOICE</div>
        </div>

        <div class="r-rule"></div>
        <table class="r-meta">
          <tr><td>Invoice</td><td class="r-r"><b>${UI.esc(sale.bill_no)}</b></td></tr>
          <tr><td>Date</td><td class="r-r">${UI.esc(UI.dateTime(sale.created_at))}</td></tr>
          <tr><td>${isCounter ? 'Customer' : 'Patient'}</td>
              <td class="r-r">${UI.esc(sale.patient_name || sale.customer_name || 'Cash / Walk-in')}</td></tr>
          ${sale.uhid ? `<tr><td>UHID</td><td class="r-r">${UI.esc(sale.uhid)}</td></tr>` : ''}
          ${(sale.customer_phone || sale.patient_phone)
            ? `<tr><td>Mobile</td><td class="r-r">${UI.esc(sale.customer_phone || sale.patient_phone)}</td></tr>` : ''}
          ${sale.customer_gstin ? `<tr><td>Cust. GSTIN</td><td class="r-r">${UI.esc(sale.customer_gstin)}</td></tr>` : ''}
          ${sale.doctor_name ? `<tr><td>Prescriber</td><td class="r-r">${UI.esc(sale.doctor_name)}</td></tr>` : ''}
          ${sale.rx_reference ? `<tr><td>Rx</td><td class="r-r">${UI.esc(sale.rx_reference)}</td></tr>` : ''}
          <tr><td>Place of supply</td><td class="r-r">${UI.esc(inv.placeOfSupply)}</td></tr>
          <tr><td>Reverse charge</td><td class="r-r">${UI.esc(inv.reverseCharge)}</td></tr>
        </table>

        <div class="r-rule"></div>
        <table class="r-items">
          <thead>
            <tr><th class="r-l">Item</th><th class="r-r">Qty</th><th class="r-r">MRP</th><th class="r-r">Amount</th></tr>
          </thead>
          <tbody>
            ${items.map((i, n) => `
              <tr class="r-item">
                <td colspan="4" class="r-l"><b>${n + 1}. ${UI.esc(i.drug_name)}</b>
                  ${i.strength ? ' ' + UI.esc(i.strength) : ''}</td>
              </tr>
              <tr class="r-sub">
                <td colspan="4" class="r-l">B: ${UI.esc(i.batch_no || '—')} ·
                  Exp: ${i.expiry_date ? UI.esc(monthYear(i.expiry_date)) : '—'} ·
                  HSN: ${UI.esc(i.hsn_code || '3004')}${i.mfr ? ' · MFR: ' + UI.esc(i.mfr) : ''} · GST ${UI.esc(i.tax_pct)}%</td>
              </tr>
              <tr>
                <td class="r-l">&nbsp;</td>
                <td class="r-r">${UI.esc(i.qty)}${i.unit ? ' ' + UI.esc(i.unit) : ''}</td>
                <td class="r-r">${Number(i.mrp).toFixed(2)}</td>
                <td class="r-r"><b>${Number(i.mrp * i.qty).toFixed(2)}</b></td>
              </tr>`).join('')}
          </tbody>
        </table>

        <div class="r-rule"></div>
        <table class="r-tot">
          ${sale.discount ? `
            <tr><td>MRP total</td><td class="r-r">${rs(summary.mrpTotal)}</td></tr>
            <tr><td>Less discount</td><td class="r-r">− ${rs(sale.discount)}</td></tr>` : ''}
          <tr><td>Taxable value</td><td class="r-r">${rs(summary.taxable)}</td></tr>
          <tr><td>CGST</td><td class="r-r">${rs(summary.cgst)}</td></tr>
          <tr><td>SGST</td><td class="r-r">${rs(summary.sgst)}</td></tr>
          ${sale.round_off ? `<tr><td>Round off</td><td class="r-r">${sale.round_off > 0 ? '+ ' : '− '}${rs(Math.abs(sale.round_off))}</td></tr>` : ''}
          <tr class="r-grand"><td>TOTAL</td><td class="r-r">${rs(sale.net)}</td></tr>
          ${isCounter ? `
            <tr><td>Paid (${UI.esc(UI.titleise(sale.payment_mode || 'cash'))})</td>
                <td class="r-r">${rs(sale.paid_amount)}</td></tr>
            ${sale.net - sale.paid_amount > 0.009
              ? `<tr><td><b>Balance due</b></td><td class="r-r"><b>${rs(sale.net - sale.paid_amount)}</b></td></tr>` : ''}
          ` : `<tr><td colspan="2" class="r-note">Charged to visit bill${sale.visit_no ? ' ' + UI.esc(sale.visit_no) : ''} — settle at the cash counter.</td></tr>`}
        </table>

        <div class="r-words">${UI.esc(inv.amountInWords)}</div>

        <div class="r-rule"></div>
        <div class="r-sub2">GST summary</div>
        <table class="r-hsn">
          <thead><tr><th class="r-l">HSN</th><th class="r-r">Rate</th><th class="r-r">Taxable</th>
            <th class="r-r">CGST</th><th class="r-r">SGST</th></tr></thead>
          <tbody>${hsnSummary.map((h) => `<tr>
            <td class="r-l">${UI.esc(h.hsn)}</td>
            <td class="r-r">${UI.esc(h.rate)}%</td>
            <td class="r-r">${Number(h.taxable).toFixed(2)}</td>
            <td class="r-r">${Number(h.cgst).toFixed(2)}</td>
            <td class="r-r">${Number(h.sgst).toFixed(2)}</td></tr>`).join('')}</tbody>
        </table>

        <div class="r-rule"></div>
        <div class="r-foot">
          <div>Prices are MRP inclusive of GST.</div>
          <div>Medicines once sold are not taken back. Check the expiry before use.
            Store as directed and keep out of reach of children.</div>
          ${items.some((i) => ['H', 'H1', 'X'].includes(String(i.schedule_type || '').toUpperCase()))
            ? '<div><b>Schedule H / H1 drug — sold on the prescription of a registered medical practitioner.</b></div>' : ''}
          <div class="r-sign">
            <div>${UI.esc(sup.pharmacistName || 'Pharmacist')}${sup.pharmacistRegNo ? ' · Reg. ' + UI.esc(sup.pharmacistRegNo) : ''}</div>
            <div class="r-line">Billed by ${UI.esc(sale.billed_by || '')}</div>
            <div class="r-line">for ${UI.esc(sup.name)}</div>
          </div>
          <div class="r-thanks">Thank you — get well soon.</div>
        </div>
      </div>`;

    if (missing.length) {
      UI.warn(`Bill printed, but ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not configured — ` +
        'set them in the environment before issuing real tax invoices.');
    }
    if (windowRef) {
      windowRef.document.open();
      windowRef.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Tax invoice ${sale.bill_no}</title>${receiptStyles()}</head><body>${html}</body></html>`);
      windowRef.document.close();
      windowRef.focus();
      windowRef.print();
    } else {
      UI.print(receiptStyles() + html, `Tax invoice ${sale.bill_no}`, { watermark: false });
    }
  }

  function aadhaarDigits(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length !== 12) return '—';
    return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
  }

  function payMode(mode) {
    const m = String(mode || '').toLowerCase();
    if (m === 'upi') return 'UPI';
    if (m === 'card') return 'Card';
    if (m === 'cash') return 'Cash';
    if (m === 'cheque') return 'Cheque';
    if (m === 'bank_transfer' || m === 'neft' || m === 'rtgs') return 'Bank transfer';
    return UI.titleise(m || 'cash');
  }

  function rupeesInWords(amount) {
    const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
      'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const under100 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? '-' + ONES[n % 10] : ''}`);
    const under1000 = (n) => [
      n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred` : '',
      n % 100 ? under100(n % 100) : '',
    ].filter(Boolean).join(' ');

    const whole = Math.floor(Math.abs(Number(amount) || 0));
    const paise = Math.round((Math.abs(Number(amount) || 0) - whole) * 100);
    if (!whole && !paise) return 'zero';

    const parts = [];
    const groups = [[10000000, 'crore'], [100000, 'lakh'], [1000, 'thousand']];
    let left = whole;
    for (const [size, label] of groups) {
      if (left >= size) {
        parts.push(`${under1000(Math.floor(left / size))} ${label}`);
        left %= size;
      }
    }
    if (left) parts.push(under1000(left));
    const words = parts.join(' ').replace(/\s+/g, ' ').trim();
    const capped = words.charAt(0).toUpperCase() + words.slice(1);
    return paise ? `${capped || 'Zero'} and ${under100(paise)} paise` : capped;
  }

  /** Expiry on a medicine label is month and year, never a day. */
  function monthYear(dateStr) {
    const d = new Date(dateStr + 'T00:00:00');
    if (Number.isNaN(d.getTime())) return dateStr;
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${m[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`;
  }

  /**
   * 80 mm roll styling. Thermal heads print 72 mm of the 80 mm paper, have no
   * colour and no greyscale worth the name, so everything is pure black on
   * white with a monospace body — which also keeps the money columns aligned.
   */
  /**
   * The patient is not buying here — they took the paper elsewhere, or thought
   * better of it, or we do not stock what was written. The reason is required
   * because it is the only record of what happened to the prescription.
   */
  function declinePrescription(row) {
    if (!row) return;
    UI.modal({
      title: `Not dispensing ${row.rx_no}`, size: 'narrow',
      body: `<div class="alert info">${UI.esc(row.patient_name)} ·
          ${UI.num(row.pending_items)} item(s) still waiting.</div>
        <form id="dc-form">
          ${UI.field({ name: 'reason', label: 'Why not', rows: 2, required: true,
            placeholder: 'Buying near home, changed their mind, we do not stock it…' })}
        </form>
        <div class="muted small mt">It comes off the queue and is recorded as filled
          elsewhere. The prescription itself is untouched.</div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="save">Take it off the queue</button>`,
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#dc-form');
        if (!form.reportValidity()) return 'keep';
        await API.post(`/api/pharmacy/prescriptions/${row.sheet_id}/decline`, UI.formValues(form));
        UI.ok(`${row.rx_no} taken off the queue.`);
        APP.reload();
      },
    });
  }

  function receiptStyles() {
    return `<style>
      @page { size: 80mm auto; margin: 0; }
      body { margin: 0; background: #fff; }
      .receipt {
        width: 72mm; margin: 0 auto; padding: 3mm 2mm 6mm;
        font-family: "DejaVu Sans Mono", "Courier New", monospace;
        font-size: 10px; line-height: 1.35; color: #000; -webkit-print-color-adjust: exact;
      }
      .receipt table { width: 100%; border-collapse: collapse; }
      .receipt td, .receipt th { padding: 0; vertical-align: top; font-weight: normal; }
      .r-l { text-align: left; }
      .r-r { text-align: right; white-space: nowrap; }
      .r-head { text-align: center; }
      .r-logo { display: block; width: 22mm; height: auto; margin: 0 auto 1mm; }
      .r-name { font-size: 13px; font-weight: 700; letter-spacing: .5px; }
      .r-tag { font-size: 8.5px; letter-spacing: .8px; text-transform: uppercase; margin-bottom: 1mm; }
      .r-line { font-size: 9px; }
      .r-title {
        margin: 1.5mm 0 0; padding: 0.7mm 0; font-size: 11px; font-weight: 700; letter-spacing: 2px;
        border-top: 1px solid #000; border-bottom: 1px solid #000;
      }
      .r-rule { border-top: 1px dashed #000; margin: 1.5mm 0; }
      .r-meta td { font-size: 9px; }
      .r-items thead th { font-size: 9px; border-bottom: 1px solid #000; padding-bottom: .5mm; }
      .r-items .r-item td { padding-top: 1mm; }
      .r-items .r-sub td { font-size: 8.5px; }
      .r-tot td { font-size: 10px; padding: .2mm 0; }
      .r-grand td { font-size: 12px; font-weight: 700; border-top: 1px solid #000;
        border-bottom: 1px solid #000; padding: .8mm 0; }
      .r-note { font-size: 8.5px; padding-top: 1mm; }
      .r-words { margin-top: 1mm; font-size: 9px; font-style: italic; }
      .r-sub2 { font-size: 9px; font-weight: 700; margin-bottom: .5mm; }
      .r-hsn th, .r-hsn td { font-size: 8.5px; }
      .r-hsn thead th { border-bottom: 1px solid #000; }
      .r-foot { font-size: 8.5px; text-align: center; }
      .r-foot > div { margin-top: 1mm; }
      .r-sign { margin-top: 4mm; text-align: right; }
      .r-sign > div:first-child { border-top: 1px solid #000; display: inline-block; padding-top: .5mm; }
      .r-thanks { margin-top: 2mm; font-size: 9.5px; font-weight: 700; }
      @media screen {
        body { background: #eef1f3; padding: 12px 0; }
        .receipt { background: #fff; box-shadow: 0 2px 12px rgba(0,0,0,.18); }
      }
    </style>`;
  }

  /**
   * One prescription, as the counter reads it: what to hand over, how much of
   * it, and the directions to repeat back to the patient.
   */
  async function openPrescription(id) {
    const rx = await API.get(`/api/prescriptions/${id}`);
    const slotText = (i) => {
      const per = [i.dose_morning, i.dose_afternoon, i.dose_night];
      return per.some((n) => n > 0) ? per.map((n) => Number(n) || 0).join('-') : (i.frequency || '');
    };
    const food = {
      after_food: 'after food', before_food: 'before food', with_food: 'with food',
      empty_stomach: 'on an empty stomach', bedtime: 'at bedtime', anytime: 'any time',
    };

    UI.modal({
      title: `${rx.rx_no} — ${rx.first_name} ${rx.last_name || ''}`.trim(),
      size: 'wide',
      body: `
        <div class="row-between mb">
          <div class="muted small">${UI.esc(rx.uhid)} ·
            ${UI.esc(rx.age_years || '—')}${rx.age_years ? 'y' : ''} ·
            ${UI.esc(UI.titleise(rx.gender || '—'))} ·
            ${UI.esc(UI.dateTime(rx.created_at))}</div>
          <div class="muted small">${UI.esc(rx.doctor_code || '')}
            ${rx.signed_at ? UI.badge('Signed', 'ok') : UI.badge('Not signed', 'warn')}</div>
        </div>
        ${rx.allergies ? `<div class="alert danger">Allergic to: ${UI.esc(rx.allergies)}</div>` : ''}
        ${rx.diagnosis ? `<div class="alert info"><b>Diagnosis:</b> ${UI.esc(rx.diagnosis)}</div>` : ''}
        ${UI.table([
          { label: 'Medicine', render: (i) => `<b>${UI.esc(i.drug_name)}</b>` +
            `<div class="muted small">${UI.esc(i.form || '')}` +
            `${['H', 'H1', 'X'].includes(String(i.schedule_type || '').toUpperCase())
              ? ' · ' + UI.badge('Schedule ' + i.schedule_type, 'warn') : ''}</div>` },
          { label: 'How to take it', render: (i) => `<b>${UI.esc(slotText(i))}</b>` +
            `<div class="muted small">${UI.esc(food[i.food_relation] || '')}` +
            `${i.duration_days ? ` · ${UI.esc(i.duration_days)} day(s)` : ''}` +
            `${i.instructions ? ` · ${UI.esc(i.instructions)}` : ''}</div>` },
          { label: 'To hand over', num: true, render: (i) => `<b>${UI.esc(i.quantity)}</b> ` +
            `${UI.esc(i.dose_unit || '')}` },
          { label: 'Dispensed', num: true, render: (i) => UI.esc(i.dispensed_qty || 0) },
          { label: 'Status', render: (i) => UI.statusBadge(i.status) },
        ], rx.items)}
        ${rx.advice ? `<div class="mt"><span class="muted small">Advice</span>
          <div>${UI.esc(rx.advice)}</div></div>` : ''}`,
      footer: `<button class="btn ghost" data-act="__close">Close</button>
        ${rx.visit_id
          ? '<button class="btn" data-act="queue">Open the dispensing queue</button>'
          : '<button class="btn" data-act="counter">Dispense at the counter</button>'}`,
      onAction(act) {
        if (act === 'queue') return void APP.navigate('pharmacy', { visitId: rx.visit_id });
        if (act === 'counter') {
          // A prescription with no visit is settled at the counter, so the
          // medicines and the Rx number go across rather than being re-typed.
          UI.closeAllModals();
          APP.navigate('pharmacy');
          setTimeout(() => UI.warn(
            `Open Counter sale and quote ${rx.rx_no} as the prescription reference.`), 400);
        }
      },
    });
  }

  function openReceive() {
    API.get('/api/pharmacy/drugs?limit=all').then((drugs) => {
      UI.modal({
        title: 'Receive stock',
        body: `<form id="rc-form">
          ${UI.field({ name: 'drugId', label: 'Medicine', required: true,
            options: [{ value: '', label: '— select —' }].concat(drugs.map((d) => {
              const meta = unitMeta(d);
              const stockTxt = meta.upp > 1
                ? `${fmtPackBreakdown(d.on_hand, meta)} (${fmtTotalUnits(d.on_hand, meta)} ${meta.unitShort})`
                : `${fmtQty(d.on_hand)}`;
              return { value: d.id, label: `${d.name} ${d.strength || ''} — on hand ${stockTxt}` };
            })) })}
          <div class="grid c2">
            ${UI.field({ name: 'batchNo', label: 'Batch number', required: true })}
            ${UI.field({ name: 'expiryDate', label: 'Expiry date', type: 'date', required: true })}
          </div>
          <div class="grid c3">
            ${UI.field({ name: 'qty', label: 'Quantity (Strips / Bottles / Packs)', type: 'number', min: 1, required: true })}
            ${UI.field({ name: 'mrp', label: 'Pack / Bottle MRP (₹)', type: 'number', step: '0.01' })}
            ${UI.field({ name: 'purchasePrice', label: 'Pack / Bottle Cost (₹)', type: 'number', step: '0.01' })}
          </div>
          <div id="rc-pricing-helper" style="background:#f0fdf4;border:1px solid #bbf7d0;padding:8px 12px;border-radius:6px;margin:8px 0;color:#166534;font-size:12px;line-height:1.5">
            Select a medicine to see unit conversion and prices.
          </div>
          ${UI.field({ name: 'supplier', label: 'Supplier' })}
        </form>`,
        footer: `<button class="btn ghost" data-act="__close">Cancel</button><button class="btn" data-act="save">Receive</button>`,
        onMount(modal) {
          const updateRcHelper = () => {
            const drugId = Number(modal.querySelector('[name=drugId]').value);
            const drug = drugs.find((d) => d.id === drugId);
            const meta = unitMeta(drug || { form: 'tablet', units_per_pack: 10 });
            const upp = meta.upp;
            const qty = Number(modal.querySelector('[name=qty]').value) || 0;
            const mrp = Number(modal.querySelector('[name=mrp]').value) || (drug ? (drug.strip_mrp || drug.mrp || 0) : 0);
            const cost = Number(modal.querySelector('[name=purchasePrice]').value) || (drug ? (drug.strip_purchase_price || drug.purchase_price || 0) : 0);
            const uMrp = unitMrpOf(mrp, upp).toFixed(2);
            const uCost = unitMrpOf(cost, upp).toFixed(2);
            const helper = modal.querySelector('#rc-pricing-helper');
            if (helper) {
              helper.innerHTML = `💡 <b>Total Received:</b> ${qty} ${UI.esc(meta.packLabel)}(s) = <b>${fmtQty(qty * upp)} ${UI.esc(meta.unitShort)}</b> (${upp} ${UI.esc(meta.unitShort)}/${UI.esc(meta.packLabel)}).<br>` +
                `• Unit Sale Rate: <b>₹${uMrp} / ${UI.esc(meta.unitShort)}</b> (${UI.titleise(meta.packLabel)}: ₹${mrp.toFixed(2)})<br>` +
                `• Unit Purchase Cost: <b>₹${uCost} / ${UI.esc(meta.unitShort)}</b> (${UI.titleise(meta.packLabel)}: ₹${cost.toFixed(2)})`;
            }
          };
          modal.querySelector('[name=drugId]').addEventListener('change', (e) => {
            const drug = drugs.find((d) => d.id === Number(e.target.value));
            if (drug) {
              if (drug.strip_mrp || drug.mrp) modal.querySelector('[name=mrp]').value = drug.strip_mrp || drug.mrp;
              if (drug.strip_purchase_price || drug.purchase_price) modal.querySelector('[name=purchasePrice]').value = drug.strip_purchase_price || drug.purchase_price;
            }
            updateRcHelper();
          });
          modal.querySelectorAll('[name=qty], [name=mrp], [name=purchasePrice]').forEach((el) => {
            el.addEventListener('input', updateRcHelper);
          });
        },
        async onAction(act, modal) {
          if (act !== 'save') return;
          const form = modal.querySelector('#rc-form');
          if (!form.reportValidity()) return 'keep';
          await API.post('/api/pharmacy/stock/receive', UI.formValues(form));
          UI.ok('Stock received.');
          APP.reload();
        },
      });
    });
  }

  const DRUG_FORMS = [
    '', 'tablet', 'capsule', 'syrup', 'injection', 'infusion', 'iv_fluid', 'solution',
    'suspension', 'drops', 'respule', 'ointment', 'cream', 'gel', 'lotion', 'wash',
    'powder', 'sachet', 'inhaler', 'spray', 'patch', 'suppository', 'shampoo', 'consumable', 'other',
  ];

  function drugFormMetaLabels(form, packSize, strength) {
    const f = String(form || '').toLowerCase().trim();
    if (f === 'tablet' || f === 'capsule') {
      const u = f === 'capsule' ? 'capsule' : 'tablet';
      return {
        uppLabel: `${UI.titleise(u)}s / Units per Strip`,
        mrpLabel: 'Strip MRP (₹)',
        costLabel: 'Strip Cost (₹)',
        reorderLabel: 'Reorder (strips)',
        packWord: 'Strip / Pack',
        unitWord: u,
        isMl: false,
      };
    }
    if (ML_FORMS.has(f) || /\b\d+\s*M{1,2}L\b/i.test(packSize || '')) {
      const packWord = f === 'injection' ? 'Vial / Pack' : 'Bottle / Pack';
      return {
        uppLabel: `Volume (ml) / Units per ${f === 'injection' ? 'Vial' : 'Bottle'}`,
        mrpLabel: `${f === 'injection' ? 'Vial' : 'Bottle'} MRP (₹)`,
        costLabel: `${f === 'injection' ? 'Vial' : 'Bottle'} Cost (₹)`,
        reorderLabel: `Reorder (${f === 'injection' ? 'vials' : 'bottles'})`,
        packWord,
        unitWord: 'ml',
        isMl: true,
      };
    }
    return {
      uppLabel: 'Units per Pack',
      mrpLabel: 'Pack MRP (₹)',
      costLabel: 'Pack Cost (₹)',
      reorderLabel: 'Reorder (packs)',
      packWord: 'Pack',
      unitWord: 'unit',
      isMl: false,
    };
  }

  function syncDrugPricingModal(modal, { autoParseMl = false } = {}) {
    const formEl = modal.querySelector('[name=form]');
    const packEl = modal.querySelector('[name=packSize]');
    const strEl = modal.querySelector('[name=strength]');
    const uppEl = modal.querySelector('[name=unitsPerPack]');
    const mrpEl = modal.querySelector('[name=mrp]');
    const costEl = modal.querySelector('[name=purchasePrice]');
    const reorderEl = modal.querySelector('[name=reorderLevel]');
    const helper = modal.querySelector('#ed-pricing-helper, #ad-pricing-helper');

    const formVal = formEl ? formEl.value : '';
    const packVal = packEl ? packEl.value : '';
    const strVal = strEl ? strEl.value : '';
    if (autoParseMl && ML_FORMS.has(String(formVal).toLowerCase())) {
      const ml = parseMlVolume(formVal, packVal, strVal);
      if (ml > 1) uppEl.value = ml;
    }

    const labels = drugFormMetaLabels(formVal, packVal, strVal);
    const setLabel = (el, text) => {
      const span = el && el.closest('label') && el.closest('label').querySelector('span');
      if (span) span.textContent = text;
    };
    setLabel(uppEl, labels.uppLabel);
    setLabel(mrpEl, labels.mrpLabel);
    setLabel(costEl, labels.costLabel);
    setLabel(reorderEl, labels.reorderLabel);

    const packUnits = Math.max(1, Number(uppEl.value) || 1);
    const mrpVal = Number(mrpEl.value) || 0;
    const costVal = Number(costEl.value) || 0;
    const uMrp = unitMrpOf(mrpVal, packUnits).toFixed(2);
    const uCost = unitMrpOf(costVal, packUnits).toFixed(2);
    if (helper) {
      helper.innerHTML = `
        <b>💡 ${UI.esc(labels.packWord)} &amp; Unit Pricing Breakdown:</b><br>
        • 1 ${UI.esc(labels.packWord)} = <b>${packUnits}</b> ${UI.esc(labels.unitWord)}${labels.unitWord === 'ml' ? '' : '(s)'}
          ${labels.isMl && packUnits === 1 ? ' <span class="muted">(set Volume in ml above, e.g. 100 for 100 ml, to bill partial ml doses)</span>' : ''}<br>
        • Sale Rate: <b>₹${uMrp} per ${UI.esc(labels.unitWord)}</b> (₹${mrpVal.toFixed(2)} ÷ ${packUnits} = ₹${uMrp})<br>
        • Purchase Cost: <b>₹${uCost} per ${UI.esc(labels.unitWord)}</b> (₹${costVal.toFixed(2)} ÷ ${packUnits} = ₹${uCost})
      `;
    }
  }

  function openEditDrug(drug, reloadFn) {
    const upp = Math.max(1, Number(drug.units_per_pack) || 1);
    const labels = drugFormMetaLabels(drug.form, drug.pack_size, drug.strength);
    UI.modal({
      title: `Edit medicine — ${drug.name}`,
      body: `<form id="ed-form">
        <div class="grid c2">
          ${UI.field({ name: 'code', label: 'Code', required: true, value: drug.code || '' })}
          ${UI.field({ name: 'name', label: 'Brand name', required: true, value: drug.name || '' })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'combo', label: 'Combo / Combination', value: drug.combo || drug.generic_name || '', placeholder: 'e.g. AMOXICILLIN + CLAVULANATE' })}
          ${UI.field({ name: 'genericName', label: 'Generic name', value: drug.generic_name || drug.combo || '' })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'form', label: 'Form', value: drug.form || '', options: DRUG_FORMS })}
          ${UI.field({ name: 'strength', label: 'Strength', value: drug.strength || '' })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'mfr', label: 'MFR code', value: drug.mfr || '' })}
          ${UI.field({ name: 'manufacturer', label: 'Manufacturer', value: drug.manufacturer || '' })}
        </div>
        <div class="grid c3">
          ${UI.field({ name: 'packSize', label: 'Pack size text', value: drug.pack_size || '', placeholder: 'e.g. 10S, 100 ml' })}
          ${UI.field({ name: 'unitsPerPack', label: labels.uppLabel, type: 'number', min: 1, value: upp, required: true })}
          ${UI.field({ name: 'scheduleType', label: 'Schedule', value: drug.schedule_type || '', options: ['', 'OTC', 'H', 'H1', 'X'] })}
        </div>
        <div class="grid c4">
          ${UI.field({ name: 'mrp', label: labels.mrpLabel, type: 'number', step: '0.01', value: drug.strip_mrp != null ? drug.strip_mrp : (drug.mrp || '') })}
          ${UI.field({ name: 'purchasePrice', label: labels.costLabel, type: 'number', step: '0.01', value: drug.strip_purchase_price != null ? drug.strip_purchase_price : (drug.purchase_price || '') })}
          ${UI.field({ name: 'taxPct', label: 'GST %', type: 'number', value: drug.tax_pct != null ? drug.tax_pct : 12 })}
          ${UI.field({ name: 'reorderLevel', label: labels.reorderLabel, type: 'number', value: drug.reorder_level != null ? drug.reorder_level : 20 })}
        </div>
        <div id="ed-pricing-helper" style="background:#f0fdf4;border:1px solid #bbf7d0;padding:10px 14px;border-radius:6px;margin:10px 0;color:#166534;font-size:13px;line-height:1.6">
        </div>
        <div class="grid c3">
          ${UI.field({ name: 'hsn', label: 'HSN', value: drug.hsn || '' })}
          ${UI.field({ name: 'category', label: 'Category', value: drug.category || '' })}
          ${UI.field({ name: 'barcode', label: 'Barcode', value: drug.barcode || '' })}
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-top:8px;padding:10px 12px;border:1px solid #fecaca;background:#fef2f2;border-radius:6px;cursor:pointer">
          <input type="checkbox" name="rxRequired"${Number(drug.rx_required) === 1 ? ' checked' : ''} style="width:16px;height:16px">
          <span style="font-weight:600;color:#991b1b">Prescription needed</span>
          <span class="muted small">— show confirmation popup & red alert icon in Counter sale</span>
        </label>
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button><button class="btn" data-act="save">Save changes</button>`,
      onMount(modal) {
        modal.querySelectorAll('[name=unitsPerPack], [name=mrp], [name=purchasePrice]').forEach((el) => {
          el.addEventListener('input', () => syncDrugPricingModal(modal));
        });
        modal.querySelector('[name=form]').addEventListener('change', () => {
          const curUpp = Number(modal.querySelector('[name=unitsPerPack]').value) || 1;
          syncDrugPricingModal(modal, { autoParseMl: curUpp <= 1 });
        });
        modal.querySelector('[name=packSize]').addEventListener('input', () => {
          syncDrugPricingModal(modal, { autoParseMl: true });
        });
        syncDrugPricingModal(modal);
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#ed-form');
        if (!form.reportValidity()) return 'keep';
        const vals = UI.formValues(form);
        vals.rxRequired = Boolean(form.querySelector('[name=rxRequired]')?.checked);
        await API.put('/api/pharmacy/drugs/' + drug.id, vals);
        UI.ok('Medicine updated.');
        if (reloadFn) await reloadFn();
      },
    });
  }

  function openAddDrug() {
    UI.modal({
      title: 'Add a medicine to the formulary',
      body: `<form id="ad-form">
        <div class="grid c2">
          ${UI.field({ name: 'code', label: 'Code', required: true })}
          ${UI.field({ name: 'name', label: 'Brand name', required: true })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'combo', label: 'Combo / Combination', placeholder: 'e.g. AMOXICILLIN + CLAVULANATE' })}
          ${UI.field({ name: 'genericName', label: 'Generic name' })}
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'form', label: 'Form', options: DRUG_FORMS.filter(Boolean) })}
          ${UI.field({ name: 'strength', label: 'Strength', placeholder: 'e.g. 500 mg, 100 ml' })}
        </div>
        <div class="grid c3">
          ${UI.field({ name: 'packSize', label: 'Pack size text', placeholder: 'e.g. 10S, 100 ml' })}
          ${UI.field({ name: 'unitsPerPack', label: 'Tablets / Units per Strip', type: 'number', min: 1, value: 10, required: true })}
          ${UI.field({ name: 'scheduleType', label: 'Schedule', options: ['', 'OTC', 'H', 'H1', 'X'] })}
        </div>
        <div class="grid c4">
          ${UI.field({ name: 'mrp', label: 'Strip MRP (₹)', type: 'number', step: '0.01' })}
          ${UI.field({ name: 'purchasePrice', label: 'Strip Cost (₹)', type: 'number', step: '0.01' })}
          ${UI.field({ name: 'taxPct', label: 'GST %', type: 'number', value: 12 })}
          ${UI.field({ name: 'reorderLevel', label: 'Reorder (strips)', type: 'number', value: 20 })}
        </div>
        <div id="ad-pricing-helper" style="background:#f0fdf4;border:1px solid #bbf7d0;padding:10px 14px;border-radius:6px;margin:10px 0;color:#166534;font-size:13px;line-height:1.6">
        </div>
        <div class="grid c2">
          ${UI.field({ name: 'manufacturer', label: 'Manufacturer' })}
          ${UI.field({ name: 'hsn', label: 'HSN code', value: '3004' })}
        </div>
        <label style="display:flex;align-items:center;gap:8px;margin-top:8px;padding:10px 12px;border:1px solid #fecaca;background:#fef2f2;border-radius:6px;cursor:pointer">
          <input type="checkbox" name="rxRequired" style="width:16px;height:16px">
          <span style="font-weight:600;color:#991b1b">Prescription needed</span>
          <span class="muted small">— show confirmation popup & red alert icon in Counter sale</span>
        </label>
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button><button class="btn" data-act="save">Add</button>`,
      onMount(modal) {
        modal.querySelectorAll('[name=unitsPerPack], [name=mrp], [name=purchasePrice]').forEach((el) => {
          el.addEventListener('input', () => syncDrugPricingModal(modal));
        });
        modal.querySelector('[name=form]').addEventListener('change', (e) => {
          const f = e.target.value;
          const isTabletOrCap = f === 'tablet' || f === 'capsule';
          if (isTabletOrCap) {
            modal.querySelector('[name=unitsPerPack]').value = 10;
          } else {
            const parsed = parseMlVolume(
              f,
              modal.querySelector('[name=packSize]').value,
              modal.querySelector('[name=strength]').value
            );
            modal.querySelector('[name=unitsPerPack]').value = parsed;
          }
          syncDrugPricingModal(modal);
        });
        modal.querySelector('[name=packSize]').addEventListener('input', () => {
          syncDrugPricingModal(modal, { autoParseMl: true });
        });
        modal.querySelector('[name=strength]').addEventListener('input', () => {
          syncDrugPricingModal(modal, { autoParseMl: true });
        });
        syncDrugPricingModal(modal);
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const form = modal.querySelector('#ad-form');
        if (!form.reportValidity()) return 'keep';
        const vals = UI.formValues(form);
        vals.rxRequired = Boolean(form.querySelector('[name=rxRequired]')?.checked);
        await API.post('/api/pharmacy/drugs', vals);
        UI.ok('Medicine added to the formulary.');
        APP.reload();
      },
    });
  }

  window.__printPharmacyInvoice = printGstBill;
  window.__printThermal = printThermalBill;
})();
