/* The clinic's tariff: what every billable item costs. */
(function () {
  'use strict';

  APP.register('rates', {
    title: 'Services & Rates',
    subtitle: 'What the clinic charges, group by group',

    async render(el) {
      // The whole catalogue, panel analytes included: this is the one screen
      // where a clinic decides which of them it also offers on its own, and it
      // decides that by giving one a rate.
      const groups = await API.get('/api/masters/catalogue?all=1');
      // Only management sets a rate. Everyone else at the counter needs to be
      // able to look one up, which is a different thing from changing it.
      const mayEdit = APP.can(['admin']);
      const mayEditRanges = APP.can(['admin', 'lab']);
      const showPrices = APP.seesPrices();
      if (!showPrices) APP.setSubtitle('Diagnostic tests, units and reference ranges');

      const allItems = groups.flatMap((g) => g.items);
      const count = allItems.length;
      const unpriced = allItems.filter((i) => i.active && !i.priced).length;
      const offered = allItems.filter((i) => i.active).length;
      const diagTests = allItems.filter((i) => i.kind === 'test');
      const numericTests = diagTests.filter((i) => !i.result_kind || i.result_kind === 'numeric');
      const withRange = numericTests.filter((i) => i.ref_low != null || i.ref_high != null || (i.ref_text && i.ref_text.trim())).length;

      el.innerHTML = `
        <div class="grid c4 mb">
          <div class="stat teal"><div class="label">Offered</div>
            <div class="value">${UI.num(offered)}</div>
            <div class="foot">of ${UI.num(count)} in the catalogue,
              across ${UI.num(groups.length)} groups</div></div>
          ${showPrices ? `
            <div class="stat orange"><div class="label">No rate set</div>
              <div class="value">${UI.num(unpriced)}</div>
              <div class="foot">${unpriced ? 'The counter refuses these until you price them' : 'Everything is priced'}</div></div>
            <div class="stat ok"><div class="label">Consultation — new</div>
              <div class="value">${UI.money(rateOf(groups, 'CONS-NEW'))}</div></div>
            <div class="stat crimson"><div class="label">Consultation — follow-up</div>
              <div class="value">${UI.money(rateOf(groups, 'CONS-FU'))}</div></div>
          ` : `
            <div class="stat ok"><div class="label">Diagnostic tests</div>
              <div class="value">${UI.num(diagTests.length)}</div>
              <div class="foot">${UI.num(numericTests.length)} numeric · panels &amp; analytes</div></div>
            <div class="stat teal"><div class="label">With reference range</div>
              <div class="value">${UI.num(withRange)}</div>
              <div class="foot">Have intervals or reference text</div></div>
            <div class="stat orange"><div class="label">Range not set</div>
              <div class="value">${UI.num(numericTests.length - withRange)}</div>
              <div class="foot">${numericTests.length - withRange ? 'Click "not set" below to configure' : 'All numeric tests configured'}</div></div>
          `}
        </div>

        ${mayEdit ? '<div id="rt-reprice" class="mb"></div>' : ''}

        ${mayEdit ? `<div class="alert info mb">
          A rate takes effect on the next bill. Bills already raised keep the rate they were
          charged at, and the panel above brings the unpaid ones onto this card when you want it. ${unpriced ? `<b>${UI.num(unpriced)} item(s) have no rate</b> and will add
          nothing to a bill until you give them one.` : ''}
          <div class="small mt">An item marked <b>Reported</b> is one analyte inside a panel —
            it prints on the report but is not sold on its own. Give it a rate and it becomes a
            test the clinic offers, on the order form and on the charge board.</div></div>`
          : (mayEditRanges
            ? '<div class="alert info mb">Rates are managed by administration. You can review and update the <b>Reference range</b> and units for diagnostic tests and panel analytes below.</div>'
            : '<div class="alert info mb">Rates are set by management. This is the current tariff.</div>')}

        <div class="tabs" id="rt-tabs">
          <button data-tab="groups" class="active">By bill group</button>
          <button data-tab="diagnostics">Diagnostics</button>
          <button data-tab="packages">Health packages</button>
          <button data-tab="directory">The clinic's directory</button>
        </div>

        <div class="search-row" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <input type="search" id="rt-q" placeholder="Search by name, code, sub-group, method or sample…" style="flex:1;min-width:220px">
          <select id="rt-bill-filter" style="min-width:190px">
            <option value="">All groups</option>
          </select>
          <select id="rt-sub-filter" style="min-width:190px">
            <option value="">All medical sub-groups</option>
          </select>
          ${mayEditRanges ? '<button type="button" class="btn sm" id="rt-add-test" hidden>+ Add lab test</button>' : ''}
          ${mayEdit ? '<button type="button" class="btn sm" id="rt-add-pkg-top" hidden>+ Create health package</button>' : ''}
          <button type="button" class="btn ghost sm" id="rt-export-all">⤓ Export full catalogue</button>
        </div>
        <div id="rt-groups"></div>
        <div id="rt-packages" hidden></div>
        <div id="rt-directory" hidden></div>`;

      const host = el.querySelector('#rt-groups');
      const pkgHost = el.querySelector('#rt-packages');
      const billSelect = el.querySelector('#rt-bill-filter');
      const subSelect = el.querySelector('#rt-sub-filter');
      const addTestBtn = el.querySelector('#rt-add-test');
      const addPkgTopBtn = el.querySelector('#rt-add-pkg-top');
      let activeTab = 'groups';

      const tabGroups = () => groups
        .map((g) => ({
          ...g,
          items: g.items.filter((i) => (activeTab === 'diagnostics' ? i.kind === 'test' : i.kind !== 'test')),
        }))
        .filter((g) => g.items.length);

      const populateBillFilter = () => {
        const list = tabGroups();
        const prev = billSelect.value;
        billSelect.innerHTML = `<option value="">All groups (${UI.num(list.length)})</option>`
          + list.map((g) => `<option value="${UI.esc(g.group)}">${UI.esc(g.group)} (${UI.num(g.items.length)})</option>`).join('');
        billSelect.value = list.some((g) => g.group === prev) ? prev : '';
      };

      const populateSubFilter = () => {
        const bg = billSelect.value;
        const prevSub = subSelect.value;
        const list = tabGroups();
        const pool = bg ? list.filter((g) => g.group === bg).flatMap((g) => g.items) : list.flatMap((g) => g.items);
        const subs = [...new Set(pool.map((i) => i.sub_group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
        subSelect.innerHTML = `<option value="">All sub-groups (${subs.length})</option>`
          + subs.map((s) => `<option value="${UI.esc(s)}">${UI.esc(s)}</option>`).join('');
        subSelect.value = subs.includes(prevSub) ? prevSub : '';
      };

      const renderGroupBody = (g) => {
        const cols = [
          { label: 'Code', render: (i) => `<code>${UI.esc(i.code)}</code>` },
          {
            label: 'Item', render: (i) => `<b>${UI.esc(i.name)}</b>` +
              (i.component_of || i.sample_type || i.method
                ? `<div class="muted small">${[
                  i.component_of ? `part of ${panelName(groups, i.component_of)}` : '',
                  i.sample_type || '',
                  i.method ? `Method: ${i.method}` : '',
                ].filter(Boolean).map(UI.esc).join(' · ')}</div>`
                : '')
          },
          {
            label: 'Kind', render: (i) => (i.component_of && !i.price
              ? UI.badge('Reported', 'warn')
              : UI.badge(i.kind === 'test' ? 'Diagnostic' : 'Service',
                i.kind === 'test' ? 'teal' : 'info'))
          },
          ...(showPrices ? [{
            label: 'Rate', num: true, render: (i) => (mayEdit
              ? `<input class="rate-input" type="number" min="0" step="1"
                 value="${i.price != null ? i.price : ''}" placeholder="not set"
                 data-kind="${i.kind}" data-id="${i.id}" data-was="${i.price}">`
              : (i.price ? UI.money(i.price) : '<span class="muted">not set</span>'))
          }] : []),
          {
            label: 'Offered', render: (i) => (mayEdit
              ? `<input type="checkbox" class="offer-input" title="Does the clinic do this?"
                 data-kind="${i.kind}" data-id="${i.id}"${i.active ? ' checked' : ''}>`
              : (i.active ? UI.badge('Yes', 'ok') : UI.badge('No', 'warn')))
          },
          {
            label: 'Reference range', render: (i) => (i.kind !== 'test' ? '' : (mayEditRanges
              ? `<button class="btn ghost sm" data-range="${i.id}" title="${UI.esc(i.ref_text || '')}">${UI.esc(rangeLabel(i))}</button>`
              : UI.esc(rangeLabel(i))))
          },
          ...(mayEditRanges ? [{
            label: '', render: (i) => (i.kind === 'test'
              ? `<button class="btn ghost sm" data-edit-test="${i.id}">Edit</button>`
              : '')
          }] : []),
        ];

        const hasTests = g.items.some((i) => i.kind === 'test');
        if (!hasTests) return `<div class="card-body tight">${UI.table(cols, g.items)}</div>`;

        // Group component parameters directly under their parent panel (e.g. CBC -> 4 sub-groups)
        const panelKids = new Map();
        for (const it of g.items) {
          if (!it.component_of) continue;
          if (!panelKids.has(it.component_of)) panelKids.set(it.component_of, []);
          panelKids.get(it.component_of).push(it);
        }
        const panels = g.items.filter((i) => !i.component_of && panelKids.has(i.code));
        const panelCodes = new Set(panels.map((p) => p.code));
        const standalone = g.items.filter((i) => !panelCodes.has(i.code) && (!i.component_of || !panelCodes.has(i.component_of)));

        const renderPanelBlock = (p) => {
          const kids = (panelKids.get(p.code) || []).slice().sort((a, b) =>
            ((a.sort_order || 0) - (b.sort_order || 0)) || a.name.localeCompare(b.name));
          const kidSubMap = new Map();
          for (const k of kids) {
            const sg = k.sub_group || p.sub_group || 'Parameters';
            if (!kidSubMap.has(sg)) kidSubMap.set(sg, []);
            kidSubMap.get(sg).push(k);
          }
          const subBlocks = [...kidSubMap.entries()].map(([sg, subItems]) => `
            <div style="padding:5px 14px 5px 26px;background:#F8FAFB;border-top:1px solid #E2ECEF;border-bottom:1px solid #E2ECEF;font-size:11.5px;font-weight:700;color:#176B7C;display:flex;justify-content:space-between;align-items:center">
              <span>${UI.esc(sg)}</span>
              <span class="muted small" style="font-weight:500">${UI.num(subItems.length)} parameter(s)</span>
            </div>
            <div class="card-body tight" style="padding-left:12px">${UI.table(cols, subItems)}</div>
          `).join('');
          return `
            <div style="border-top:2px solid #D5E2E6">
              <div class="card-body tight" style="background:#F1F6F8">${UI.table(cols, [p])}</div>
              <details open style="margin:0">
                <summary style="cursor:pointer;padding:5px 14px;font-size:11.5px;font-weight:600;color:#546E7A;background:#FAFDFE;border-bottom:1px solid #E2ECEF">
                  ${UI.num(kids.length)} individual parameter(s) under ${UI.esc(p.name)} (${UI.num(kidSubMap.size)} sub-group${kidSubMap.size === 1 ? '' : 's'})
                </summary>
                ${subBlocks}
              </details>
            </div>`;
        };

        let html = panels.map(renderPanelBlock).join('');
        if (standalone.length) {
          const subMap = new Map();
          for (const it of standalone) {
            const sg = it.sub_group || g.group;
            if (!subMap.has(sg)) subMap.set(sg, []);
            subMap.get(sg).push(it);
          }
          const entries = [...subMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
          if (entries.length === 1 && entries[0][0] === g.group && !panels.length) {
            html += `<div class="card-body tight">${UI.table(cols, standalone)}</div>`;
          } else {
            html += entries.map(([sg, subItems]) => `
              <details open style="border-top:1px solid #DCE6EA">
                <summary style="cursor:pointer;padding:7px 14px;background:#F3F8FA;border-bottom:1px solid #DCE6EA;font-size:12px;font-weight:700;color:#176B7C;letter-spacing:0.3px;display:flex;justify-content:space-between;align-items:center">
                  <span>${UI.esc(sg)}</span>
                  <span class="muted small" style="font-weight:500">${UI.num(subItems.length)} test(s)</span>
                </summary>
                <div class="card-body tight">${UI.table(cols, subItems)}</div>
              </details>
            `).join('');
          }
        }
        return html;
      };

      const draw = (needle) => {
        const q = String(needle || '').trim().toLowerCase();
        const bg = billSelect.value;
        const sg = subSelect.value;
        const shown = tabGroups()
          .filter((g) => !bg || g.group === bg)
          .map((g) => ({
            ...g,
            items: g.items.filter((i) => {
              if (sg && (i.sub_group || '') !== sg) return false;
              if (!q) return true;
              return `${i.name || ''} ${i.code || ''} ${i.sub_group || ''} ${i.method || ''} ${i.sample_type || ''} ${i.bill_group || ''}`
                .toLowerCase().includes(q);
            }),
          }))
          .filter((g) => g.items.length);

        host.innerHTML = shown.length ? shown.map((g) => `
          <div class="card">
            <div class="card-head"><h3>${UI.esc(g.group)}</h3>
              <span class="muted small">${UI.num(g.items.length)} item(s)</span>
              ${mayEdit && g.group === 'Health packages'
            ? '<button class="btn sm" id="rt-add-pkg" style="margin-left:auto">+ Build a package</button>'
            : (mayEditRanges && g.items.some((i) => i.kind === 'test')
              ? `<button class="btn ghost sm" data-add-in="${UI.esc(g.group)}" style="margin-left:auto">+ Add test</button>`
              : '')}</div>
            ${renderGroupBody(g)}
          </div>`).join('')
          : UI.empty('Nothing matches that.', '🔍');

        if (mayEdit) { wireRates(host, groups); wireOffered(host, groups); }
        if (mayEditRanges) {
          wireRanges(host, groups);
          wireEditTests(host, groups, allItems, mayEdit, () => {
            populateSubFilter();
            draw(el.querySelector('#rt-q').value);
          });
        }
        const addPkg = host.querySelector('#rt-add-pkg');
        if (addPkg) addPkg.addEventListener('click', () => openPackage(null, () => APP.reload()));
        host.querySelectorAll('[data-add-in]').forEach((b) => b.addEventListener('click', () => {
          openLabTestModal(null, b.dataset.addIn, groups, allItems, mayEdit, () => APP.reload());
        }));
      };

      populateBillFilter();
      populateSubFilter();
      const refreshActiveTab = () => {
        const needle = el.querySelector('#rt-q').value;
        if (activeTab === 'packages') drawPackages(pkgHost, mayEdit, showPrices, () => el.querySelector('#rt-q').value);
        else draw(needle);
      };
      el.querySelector('#rt-q').addEventListener('input', refreshActiveTab);
      billSelect.addEventListener('change', () => { populateSubFilter(); draw(el.querySelector('#rt-q').value); });
      subSelect.addEventListener('change', () => draw(el.querySelector('#rt-q').value));
      if (addTestBtn) {
        addTestBtn.addEventListener('click', () => {
          openLabTestModal(null, billSelect.value || 'Clinical Biochemistry', groups, allItems, mayEdit, () => APP.reload());
        });
      }
      if (addPkgTopBtn) {
        addPkgTopBtn.addEventListener('click', () => openPackage(null, async () => {
          const latest = await API.get('/api/masters/catalogue?all=1');
          groups.splice(0, groups.length, ...latest);
          await drawPackages(pkgHost, mayEdit, showPrices, () => el.querySelector('#rt-q').value, true, groups);
        }));
      }
      el.querySelector('#rt-export-all').addEventListener('click', () => {
        const allRows = groups.flatMap((g) => g.items.map((i) => ({ ...i, _group: g.group })));
        UI.exportCsv([
          { label: 'Bill group', key: '_group' },
          { label: 'Sub-group', render: (i) => i.sub_group || '' },
          { label: 'Code', key: 'code' },
          { label: 'Name', key: 'name' },
          { label: 'Sample type', render: (i) => i.sample_type || '' },
          { label: 'Method', render: (i) => i.method || '' },
          { label: 'Kind', render: (i) => i.kind === 'test' ? 'Test' : 'Service' },
          ...(showPrices ? [{ label: 'Rate', num: true, render: (i) => i.priced ? String(i.price) : '' }] : []),
          { label: 'Offered', render: (i) => i.active ? 'Yes' : 'No' },
          { label: 'Reference range', render: (i) => i.kind === 'test' ? (i.ref_text || rangeLabel(i)) : '' },
        ], allRows, 'services-and-rates');
      });
      draw('');
      if (mayEdit) drawReprice(el.querySelector('#rt-reprice'));

      const dirHost = el.querySelector('#rt-directory');
      const groupHost = el.querySelector('#rt-groups');
      let dirLoaded = false;
      let pkgLoaded = false;
      el.querySelectorAll('#rt-tabs button').forEach((b) => b.addEventListener('click', async () => {
        el.querySelectorAll('#rt-tabs button').forEach((x) => x.classList.toggle('active', x === b));
        const tab = b.dataset.tab;
        const dir = tab === 'directory';
        const isPkg = tab === 'packages';
        activeTab = tab;
        groupHost.hidden = dir || isPkg;
        pkgHost.hidden = !isPkg;
        dirHost.hidden = !dir;
        el.querySelector('.search-row').hidden = dir;
        billSelect.hidden = isPkg || dir;
        subSelect.hidden = isPkg || dir;
        const reprice = el.querySelector('#rt-reprice');
        if (reprice) reprice.hidden = dir;
        if (addTestBtn) addTestBtn.hidden = tab !== 'diagnostics';
        if (addPkgTopBtn) addPkgTopBtn.hidden = !isPkg;
        if (dir) {
          if (!dirLoaded) { dirLoaded = true; await drawDirectory(dirHost, mayEdit, showPrices); }
        } else if (isPkg) {
          await drawPackages(pkgHost, mayEdit, showPrices, () => el.querySelector('#rt-q').value, !pkgLoaded, groups);
          pkgLoaded = true;
        } else {
          billSelect.value = '';
          subSelect.value = '';
          populateBillFilter();
          populateSubFilter();
          draw(el.querySelector('#rt-q').value);
        }
      }));
    },
  });

  function extractStrapline(refText) {
    const s = String(refText || '');
    const idx = s.indexOf('. Covers:');
    return idx !== -1 ? s.slice(0, idx).trim() : '';
  }

  let cachedPackages = null;
  async function drawPackages(host, mayEdit, showPrices, getNeedle, reload = false, groups = null) {
    if (reload || !cachedPackages) {
      host.innerHTML = UI.loading();
      cachedPackages = await API.get('/api/masters/packages');
    }
    const q = String((getNeedle && getNeedle()) || '').trim().toLowerCase();
    const all = cachedPackages || [];
    const shown = q
      ? all.filter((p) => {
        const memText = (p.members || []).map((m) => `${m.name || ''} ${m.code || ''}`).join(' ');
        return `${p.name || ''} ${p.code || ''} ${p.ref_text || ''} ${memText}`.toLowerCase().includes(q);
      })
      : all;

    const offeredCount = all.filter((p) => p.active).length;
    const customCount = all.filter((p) => !p.seeded).length;
    const reloadPkgs = async () => {
      if (groups) {
        const latest = await API.get('/api/masters/catalogue?all=1');
        groups.splice(0, groups.length, ...latest);
      }
      await drawPackages(host, mayEdit, showPrices, getNeedle, true, groups);
    };

    host.innerHTML = `
      <div class="grid c3 mb">
        <div class="stat teal"><div class="label">Health packages</div>
          <div class="value">${UI.num(all.length)}</div>
          <div class="foot">${UI.num(offeredCount)} active on the charge board</div></div>
        <div class="stat ok"><div class="label">Shipped packages</div>
          <div class="value">${UI.num(all.length - customCount)}</div>
          <div class="foot">Standard clinic catalogue</div></div>
        <div class="stat info"><div class="label">Custom packages</div>
          <div class="value">${UI.num(customCount)}</div>
          <div class="foot">Built &amp; editable by management</div></div>
      </div>

      <div class="alert info mb">
        A health package bills as a single item at its package price and automatically expands into its
        included tests on the lab bench. ${mayEdit
          ? 'Use <b>+ Create health package</b> to build a new package, <b>Edit</b> to update a custom package, or <b>Duplicate</b> to create a new offer from an existing one.'
          : 'Management configures packages and prices.'}
      </div>

      <div class="card">
        <div class="card-head">
          <h3>Health Check-Up Packages</h3>
          <span class="muted small">${UI.num(shown.length)} of ${UI.num(all.length)} package(s)</span>
          ${mayEdit ? '<button class="btn sm" id="rt-pkg-create" style="margin-left:auto">+ Create health package</button>' : ''}
        </div>
        <div class="card-body tight">
          ${UI.table([
            {
              label: 'Code', render: (p) => `<code>${UI.esc(p.code)}</code>`
                + `<div class="mt">${p.seeded ? UI.badge('Shipped', 'info') : UI.badge('Custom', 'teal')}`
                + `${p.active ? '' : ' ' + UI.badge('Retired', 'warn')}</div>`,
            },
            {
              label: 'Package', render: (p) => {
                const strap = extractStrapline(p.ref_text);
                return `<b>${UI.esc(p.name)}</b>`
                  + (strap ? `<div class="muted small">${UI.esc(strap)}</div>` : '');
              },
            },
            {
              label: 'Included tests', render: (p) => `<div class="small">
                <b>${UI.num((p.members || []).length)} test(s):</b>
                ${(p.members || []).map((m) => `${UI.esc(m.name || m.code)}${showPrices && m.price ? ` <span class="muted">(${UI.money(m.price)})</span>` : ''}`).join(' · ')}
              </div>`,
            },
            ...(showPrices ? [
              { label: 'Tests total', num: true, render: (p) => UI.money(p.apart) },
              {
                label: 'Package price', num: true, render: (p) => (mayEdit
                  ? `<input class="rate-input" type="number" min="1" step="1"
                       value="${p.price != null ? p.price : ''}"
                       data-kind="test" data-id="${p.id}" data-was="${p.price}">`
                  : UI.money(p.price)),
              },
              {
                label: 'Saving', render: (p) => {
                  const pct = p.apart ? Math.round((p.saving / p.apart) * 100) : 0;
                  return p.saving >= 0
                    ? UI.badge(`Save ${UI.money(p.saving)} (${pct}% off)`, 'ok')
                    : UI.badge(`+${UI.money(-p.saving)} above parts`, 'danger');
                },
              },
            ] : []),
            {
              label: 'Offered', render: (p) => (mayEdit
                ? `<input type="checkbox" class="offer-input" data-kind="test" data-id="${p.id}"${p.active ? ' checked' : ''}>`
                : (p.active ? UI.badge('Yes', 'ok') : UI.badge('No', 'warn'))),
            },
            ...(mayEdit ? [{
              label: '', render: (p) => `<div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">
                ${!p.seeded ? `<button type="button" class="btn ghost sm" data-pkg-edit="${UI.esc(p.code)}">Edit</button>` : ''}
                <button type="button" class="btn ghost sm" data-pkg-dup="${UI.esc(p.code)}">Duplicate</button>
                ${!p.seeded ? (p.active
                  ? `<button type="button" class="btn ghost sm" data-pkg-retire="${UI.esc(p.code)}">Retire</button>`
                  : `<button type="button" class="btn ghost sm" data-pkg-restore="${p.id}">Restore</button>`) : ''}
              </div>`,
            }] : []),
          ], shown, { emptyText: 'No health packages match your search.' })}
        </div>
      </div>`;

    const createBtn = host.querySelector('#rt-pkg-create');
    if (createBtn) createBtn.addEventListener('click', () => openPackage(null, reloadPkgs));

    if (mayEdit) {
      host.querySelectorAll('.rate-input').forEach((inp) => inp.addEventListener('change', async () => {
        const was = inp.dataset.was === '' ? null : Number(inp.dataset.was);
        const now = Number(inp.value);
        if (inp.value === '' || Number.isNaN(now) || now <= 0) { inp.value = was != null ? was : ''; return; }
        if (now === was) return;
        try {
          const saved = await API.patch(`/api/masters/lab-tests/${inp.dataset.id}`, { price: now });
          UI.ok(`${saved.name} — ${UI.money(saved.price)}.`);
          await reloadPkgs();
        } catch (err) {
          UI.err(err.message);
          inp.value = was != null ? was : '';
        }
      }));
      host.querySelectorAll('.offer-input').forEach((box) => box.addEventListener('change', async () => {
        try {
          const saved = await API.patch(`/api/masters/lab-tests/${box.dataset.id}`, { active: box.checked });
          UI.ok(`${saved.name} — ${saved.active ? 'offered' : 'no longer offered'}.`);
          await reloadPkgs();
        } catch (err) {
          UI.err(err.message);
          box.checked = !box.checked;
        }
      }));
      host.querySelectorAll('[data-pkg-edit]').forEach((b) => b.addEventListener('click', () => {
        const pkg = all.find((p) => p.code === b.dataset.pkgEdit);
        if (pkg) openPackage(pkg, reloadPkgs);
      }));
      host.querySelectorAll('[data-pkg-dup]').forEach((b) => b.addEventListener('click', () => {
        const pkg = all.find((p) => p.code === b.dataset.pkgDup);
        if (pkg) openPackage(null, reloadPkgs, pkg);
      }));
      host.querySelectorAll('[data-pkg-retire]').forEach((b) => b.addEventListener('click', async () => {
        const pkg = all.find((p) => p.code === b.dataset.pkgRetire);
        if (!pkg) return;
        const ok = await UI.confirm(`Retire "${pkg.name}"? It will be hidden from the charge board without deleting past bills.`, {
          title: 'Retire health package', danger: true,
        });
        if (!ok) return;
        await API.del(`/api/masters/packages/${pkg.code}`);
        UI.ok(`${pkg.name} retired.`);
        await reloadPkgs();
      }));
      host.querySelectorAll('[data-pkg-restore]').forEach((b) => b.addEventListener('click', async () => {
        const saved = await API.patch(`/api/masters/lab-tests/${b.dataset.pkgRestore}`, { active: true });
        UI.ok(`${saved.name} restored.`);
        await reloadPkgs();
      }));
    }
  }

  /**
   * Building a health package.
   *
   * A package is two things and the form writes both: one line the counter
   * presses, and the list of tests the bench is then asked to run. Getting
   * only the first is how a package gets sold that nobody runs.
   *
   * The price is the clinic's decision, but it is not made in the dark: the
   * form adds up what the chosen tests cost one at a time and offers three
   * quarters of that, because a package nobody saves on is a package nobody
   * buys. The figure is a suggestion sitting in an editable box, and the
   * form says plainly when the price is above what the tests come to — a
   * package a patient can beat by asking for the tests separately is worth
   * knowing about before it goes on a poster.
   */
  async function openPackage(existing, onDone, template = null) {
    const choices = await API.get('/api/masters/packages/choices');
    const byGroup = {};
    for (const c of choices) (byGroup[c.bill_group] = byGroup[c.bill_group] || []).push(c);
    const seed = existing || template;
    const chosen = new Set((seed && seed.members ? seed.members : []).map((m) => m.code));
    const initialStrapline = seed ? extractStrapline(seed.ref_text) : '';
    const initialName = existing ? existing.name : (template ? `${template.name} (Copy)` : '');

    UI.modal({
      title: existing ? `Edit package — ${existing.name}` : (template ? `Duplicate package — ${template.name}` : 'Create health package'),
      size: 'wide',
      body: `<form id="pk-form">
        <div class="grid c2">
          ${UI.field({
        name: 'name', label: 'Package name', required: true,
        value: initialName,
        placeholder: 'e.g. Basic Health Check-Up Package — Opening Offer'
      })}
          ${UI.field({
        name: 'strapline', label: 'Offer / poster details', value: initialStrapline,
        placeholder: 'e.g. Opening Offer (29 Nov – 10 Dec 2026) · For Men & Women · Home collection available'
      })}
        </div>
        <fieldset><legend>Included tests</legend>
          <input type="search" id="pk-q" placeholder="Search by test name, code (e.g. FBS, CBC, RFT, LFT, THYP) or group…" class="mb">
          <div id="pk-list" class="pk-list">
            ${Object.keys(byGroup).sort().map((grp) => `
              <div class="pk-group" data-group="${UI.esc(grp)}">
                <h5>${UI.esc(grp)}</h5>
                ${byGroup[grp].map((c) => `
                  <label class="pk-item" data-name="${UI.esc(`${c.name} ${c.code} ${c.bill_group}`.toLowerCase())}">
                    <input type="checkbox" value="${UI.esc(c.code)}" data-price="${c.price}" data-label="${UI.esc(c.name)}"
                      ${chosen.has(c.code) ? 'checked' : ''}>
                    <span>${UI.esc(c.name)} <code class="muted small">${UI.esc(c.code)}</code></span>
                    <b>${UI.money(c.price)}</b>
                  </label>`).join('')}
              </div>`).join('')}
          </div>
          <div id="pk-picked" class="mt"></div>
        </fieldset>
        <div class="pk-sum" id="pk-sum"></div>
        ${UI.field({
        name: 'price', label: 'Package price (₹)', type: 'number', min: 1,
        step: '1', required: true, value: seed ? seed.price : ''
      })}
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn ghost" data-act="suggest">Use three quarters</button>
               <button class="btn" data-act="save">${existing ? 'Save package' : 'Create package'}</button>`,
      onMount: (modal) => {
        const priceBox = modal.querySelector('[name="price"]');
        const sum = modal.querySelector('#pk-sum');
        const picked = modal.querySelector('#pk-picked');
        const boxes = () => [...modal.querySelectorAll('#pk-list input:checked')];
        const total = () => boxes().reduce((t, b) => t + Number(b.dataset.price || 0), 0);

        const refresh = () => {
          const selected = boxes();
          const apart = total();
          const n = selected.length;
          const price = Number(priceBox.value) || 0;
          const suggested = Math.round(apart * 0.75);
          const over = price > 0 && price > apart;
          picked.innerHTML = n
            ? selected.map((b) => `<span class="pill">${UI.esc(b.dataset.label || b.value)}
                <button type="button" class="link-btn" data-pk-drop="${UI.esc(b.value)}">×</button></span>`).join(' ')
            : '<span class="muted small">Select the tests included in this package above.</span>';
          picked.querySelectorAll('[data-pk-drop]').forEach((btn) => btn.addEventListener('click', () => {
            const box = modal.querySelector(`#pk-list input[value="${CSS.escape(btn.dataset.pkDrop)}"]`);
            if (box) { box.checked = false; refresh(); }
          }));
          sum.innerHTML = !n
            ? '<span class="muted">Nothing chosen yet.</span>'
            : `<b>${UI.num(n)} test(s)</b> — ${UI.money(apart)} bought one at a time.
               Three quarters of that is <b>${UI.money(suggested)}</b>.
               ${price ? `At ${UI.money(price)} the patient
                 ${over ? `<span style="color:var(--danger)">pays ${UI.money(price - apart)}
                   <b>more</b> than buying them separately</span>`
                : `saves ${UI.money(apart - price)} (${apart ? Math.round((1 - price / apart) * 100) : 0}% off)`}.` : ''}`;
        };
        modal.querySelector('#pk-list').addEventListener('change', refresh);
        priceBox.addEventListener('input', refresh);
        modal.querySelector('#pk-q').addEventListener('input', (e) => {
          const q = e.target.value.trim().toLowerCase();
          modal.querySelectorAll('.pk-item').forEach((it) => {
            it.hidden = Boolean(q) && !it.dataset.name.includes(q);
          });
          modal.querySelectorAll('.pk-group').forEach((grp) => {
            grp.hidden = ![...grp.querySelectorAll('.pk-item')].some((i) => !i.hidden);
          });
        });
        refresh();
      },
      onAction: async (act, modal) => {
        const members = [...modal.querySelectorAll('#pk-list input:checked')].map((b) => b.value);
        if (act === 'suggest') {
          const apart = [...modal.querySelectorAll('#pk-list input:checked')]
            .reduce((t, b) => t + Number(b.dataset.price || 0), 0);
          if (!apart) { UI.err('Choose the tests first.'); return 'keep'; }
          const box = modal.querySelector('[name="price"]');
          box.value = Math.round(apart * 0.75);
          box.dispatchEvent(new Event('input'));
          return 'keep';
        }
        if (act !== 'save') return;
        const v = UI.formValues(modal.querySelector('#pk-form'));
        if (!String(v.name || '').trim()) { UI.err('Enter a package name.'); return 'keep'; }
        if (!members.length) { UI.err('Choose at least one test for the package.'); return 'keep'; }
        if (!(Number(v.price) > 0)) { UI.err('Enter a package price above ₹0.'); return 'keep'; }
        const body = { name: v.name, strapline: v.strapline, price: v.price, members };
        try {
          if (existing) await API.patch(`/api/masters/packages/${existing.code}`, body);
          else await API.post('/api/masters/packages', body);
          UI.ok(existing ? 'Package saved.' : 'Package created.');
          if (onDone) await onDone();
        } catch (err) {
          UI.err(err.message);
          return 'keep';
        }
      },
    });
  }

  /**
   * Bringing bills that are still owing onto this card.
   *
   * Shown in full before it is done, and never done on its own — a rate card
   * changing under a deploy is one thing, a hundred patients' bills changing
   * with it is quite another, and the second should be somebody pressing a
   * button having read what it will do.
   *
   * Settled bills are not offered at all. The money is collected and the
   * receipt is in the patient's hand; a rewrite would leave the invoice, the
   * receipt and the day book disagreeing.
   */
  async function drawReprice(host) {
    if (!host) return;
    let plan;
    try { plan = await API.get('/api/billing/tariff/repricing'); }
    catch { return; }
    if (!plan.totals.invoices && !plan.skipped.length) return;

    const t = plan.totals;
    host.innerHTML = `<div class="card">
      <div class="card-head"><h3>Bills still owing, at the old rates</h3>
        <span class="muted small">Settled bills are never touched</span></div>
      <div class="card-body">
        ${t.invoices ? `<div class="alert warn">
          <b>${UI.num(t.invoices)} unpaid bill(s)</b> carry ${UI.num(t.lines)} line(s) priced before
          this card. Repricing them takes ${UI.money(t.was)} down to ${UI.money(t.becomes)} —
          <b>${UI.money(Math.abs(t.delta))} ${t.delta < 0 ? 'less' : 'more'}</b> to collect.
        </div>` : '<div class="alert ok">Every unpaid bill is already on this card.</div>'}

        ${t.invoices ? `<div class="table-wrap" style="max-height:260px;overflow-y:auto">${UI.table([
      { label: 'Bill', render: (r) => `<code>${UI.esc(r.invoiceNo)}</code>` },
      {
        label: 'Patient', render: (r) => `<b>${UI.esc(r.patient)}</b>` +
          `<div class="muted small">${UI.esc(r.uhid)}</div>`
      },
      {
        label: 'Lines', render: (r) => `<div class="small">${r.lines.map((l) =>
          `${UI.esc(l.description)} ${UI.money(l.was)} → <b>${UI.money(l.now)}</b>`).join('<br>')}</div>`
      },
      { label: 'Now', num: true, render: (r) => UI.money(r.net) },
      { label: 'Becomes', num: true, render: (r) => `<b>${UI.money(r.newNet)}</b>` },
    ], plan.invoices)}</div>` : ''}

        ${plan.skipped.length ? `<div class="alert info mt">
          <b>${UI.num(plan.skipped.length)} bill(s) are left for a person to look at.</b>
          ${plan.skipped.map((sk) => `<div class="small mt"><code>${UI.esc(sk.invoiceNo)}</code>
            ${UI.esc(sk.patient)} — ${UI.esc(sk.reason)}</div>`).join('')}
        </div>` : ''}

        ${t.invoices ? '<button class="btn mt" id="rt-do">Reprice these bills</button>' : ''}
        <div id="rt-out"></div>
      </div></div>`;

    const go = host.querySelector('#rt-do');
    if (!go) return;
    go.addEventListener('click', async () => {
      if (!await UI.confirm(
        `Reprice ${t.invoices} unpaid bill(s) to this card? `
        + `What the clinic is owed changes by ${UI.money(Math.abs(t.delta))}. Settled bills are not touched.`,
        { title: 'Reprice unpaid bills' })) return;
      go.disabled = true;
      try {
        const done = await API.post('/api/billing/tariff/reprice', {});
        UI.ok(`${done.totals.invoices} bill(s) repriced.`);
        drawReprice(host);
      } catch (err) {
        host.querySelector('#rt-out').innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
        go.disabled = false;
      }
    });
  }

  /** The range as it reads on a report, or an invitation to set one. */
  function rangeLabel(i) {
    if (i.ref_text) return i.ref_text.length > 38 ? `${i.ref_text.slice(0, 36)}…` : i.ref_text;
    if (i.ref_low != null && i.ref_high != null) return `${i.ref_low} – ${i.ref_high} ${i.unit || ''}`.trim();
    if (i.ref_low != null) return `> ${i.ref_low} ${i.unit || ''}`.trim();
    if (i.ref_high != null) return `< ${i.ref_high} ${i.unit || ''}`.trim();
    if (i.result_kind === 'descriptive') return 'reported in words';
    if (i.result_kind === 'qualitative') return 'reported as an answer';
    return 'not set';
  }

  /**
   * Setting a test's reference range.
   *
   * Two things go in, and they do different jobs. The printed range is what
   * appears on the patient's report and may be a sentence, because that is how
   * some guidelines state it. The low and high are what a result is flagged
   * against, and they have to be numbers. A test can have both — a lipid
   * profile prints its bands and is flagged on the first of them.
   */
  function wireRanges(host, groups) {
    host._rtRangeGroups = groups;
    if (host._rtRangeBound) return;
    host._rtRangeBound = true;
    host.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-range]');
      if (!btn) return;
      const id = btn.dataset.range;
      let item = null;
      for (const g of (host._rtRangeGroups || [])) {
        const hit = g.items.find((i) => i.kind === 'test' && String(i.id) === id);
        if (hit) { item = hit; break; }
      }
      if (!item) return;

      UI.modal({
        title: item.name,
        size: 'narrow',
        body: `
          <div class="alert info">The figures shipped with this system are the ordinary adult
            intervals. Your laboratory verifies them against its own analysers and methods, and
            the pathologist in charge authorises them — a range you set here is never overwritten
            by an update.</div>
          ${item.result_kind && item.result_kind !== 'numeric' ? `<div class="alert warn">
            <b>This test is reported ${item.result_kind === 'descriptive'
    ? 'in words' : 'as an answer, not a number'}.</b>
            ${item.result_kind === 'descriptive'
    ? 'Findings, a description or an opinion — a scan, a culture, a biopsy, a smear. '
      + 'There is no lower and upper limit to set, and nothing is flagged against one.'
    : 'Negative or positive, reactive or non-reactive. Put the expected answer in '
      + '"Printed on the report"; leave the two boxes above empty.'}</div>` : ''}
          ${UI.field({
          name: 'unit', label: 'Unit', value: item.unit || '',
          placeholder: 'g/dL, mg/dL, %…'
        })}
          <div class="grid c2">
            ${UI.field({
          name: 'refLow', label: 'Low', type: 'number', step: 'any',
          value: item.ref_low != null ? item.ref_low : '', placeholder: 'no lower limit'
        })}
            ${UI.field({
          name: 'refHigh', label: 'High', type: 'number', step: 'any',
          value: item.ref_high != null ? item.ref_high : '', placeholder: 'no upper limit'
        })}
          </div>
          <div class="muted small mb">A result is flagged low or high against these. Leave a box
            empty where the test has no limit that side.</div>
          ${UI.field({
          name: 'refText', label: 'Printed on the report', rows: 2,
          value: item.ref_text || '',
          placeholder: 'e.g. < 150 normal · 150–199 borderline high'
        })}
          <div class="muted small">Left empty, the report prints the low and high above.</div>`,
        footer: `<button class="btn ghost" data-act="__close">Cancel</button>
          <button class="btn" data-act="save">Save the range</button>`,
        async onAction(act, modal) {
          if (act !== 'save') return;
          const v = UI.formValues(modal);
          const low = v.refLow === '' ? null : Number(v.refLow);
          const high = v.refHigh === '' ? null : Number(v.refHigh);
          if (low !== null && high !== null && low > high) {
            UI.err('The low end cannot be above the high end.');
            return 'keep';
          }
          try {
            const saved = await API.patch(`/api/masters/lab-tests/${id}`, {
              unit: v.unit, refLow: low, refHigh: high, refText: v.refText,
            });
            Object.assign(item, saved);
            btn.textContent = rangeLabel(item);
            UI.ok(`${saved.name} — range saved.`);
          } catch (err) { UI.err(err.message); return 'keep'; }
        },
      });
    });
  }

  /** Add a new diagnostic test/parameter, or edit an existing one with medical grouping. */
  function wireEditTests(host, groups, allItems, mayEdit, onRedraw) {
    host._rtEditState = { groups, allItems, mayEdit, onRedraw };
    if (host._rtEditBound) return;
    host._rtEditBound = true;
    host.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-test]');
      if (!btn) return;
      const st = host._rtEditState;
      const id = btn.dataset.editTest;
      let item = null;
      for (const g of (st.groups || [])) {
        const hit = g.items.find((i) => i.kind === 'test' && String(i.id) === id);
        if (hit) { item = hit; break; }
      }
      if (!item) return;
      openLabTestModal(item, item.bill_group, st.groups, st.allItems, st.mayEdit, st.onRedraw);
    });
  }

  function openLabTestModal(existing, defaultBillGroup, groups, allItems, mayEdit, onDone) {
    const isEdit = Boolean(existing);
    const BILL_GROUPS = [
      'Haematology', 'Clinical Biochemistry', 'Serology & Immunology',
      'Microbiology & Cultures', 'Molecular Biology', 'Clinical Pathology',
      'Urine & stool', 'Histopathology & cytology', 'X-ray', 'Ultrasound & Doppler', 'ECG & heart',
    ];
    const DISCIPLINES = [
      'Haematology', 'Clinical Biochemistry', 'Serology & Immunology',
      'Microbiology', 'Molecular Biology', 'Clinical Pathology',
      'Histopathology & Cytology', 'Radiology', 'Cardiology',
    ];
    const billGroup = (existing && existing.bill_group) || defaultBillGroup || 'Clinical Biochemistry';
    const allSubs = [...new Set(allItems.map((i) => i.sub_group).filter(Boolean))].sort();
    const panels = allItems
      .filter((i) => i.kind === 'test' && !i.component_of && (!existing || i.code !== existing.code))
      .sort((a, b) => a.name.localeCompare(b.name));
    const samples = [
      'Serum', 'EDTA Blood', 'Fluoride Plasma', 'Citrate Plasma', 'EDTA Plasma (Chilled)',
      'Capillary Blood', 'Heparinized Whole Blood', 'Urine', 'Stool', 'Sputum',
      'Body Fluid (CSF / Ascitic / Pleural)', 'Pus / Wound Swab', 'Tissue', 'Cervical Smear',
      'Aspirate Smear', 'Semen', 'Imaging', 'Cardiology / Tracing',
    ];
    const methods = [
      'Photometry', 'Impedance', 'Calculated', 'Flowcytometry', 'Flowcytometry / Calculated',
      'DC Detection', 'Hexokinase', 'HPLC', 'CHOD-PAP', 'GPO-PAP', 'Direct Enzymatic',
      'Diazo / DPD', 'IFCC without P5P', 'Kinetic (PNPP)', 'Enzymatic (GCPA)', 'Biuret', 'BCG',
      'Urease', "Jaffe's Kinetic", 'Uricase', 'CKD-EPI Calculated', 'ISE', 'Arsenazo III',
      'CLIA', 'CMIA / CLIA', 'ELISA', 'Immunoturbidimetry', 'Coagulometry',
      'Column Agglutination / Slide', 'Rapid Immunochromatography', 'Slide / Tube Agglutination',
      'Visual', 'Refractometry / Dipstick', 'Dipstick / Colorimetric', 'Microscopy',
      'Culture & Sensitivity', 'Ziehl-Neelsen Stain', 'Real-time PCR', 'Paraffin section, H&E',
    ];

    UI.modal({
      title: isEdit ? `Edit test — ${existing.name}` : 'Add lab / diagnostic test',
      size: 'wide',
      body: `<form id="lt-edit-form">
        <div class="grid c2">
          <div class="field">
            <label>Test code <span class="muted small">(uppercase, unique)</span></label>
            <input name="code" required value="${UI.esc(existing ? existing.code : '')}"
              placeholder="e.g. FERRITIN or CBC-NRBC" ${isEdit ? 'disabled' : ''}>
          </div>
          <div class="field">
            <label>Test / parameter name</label>
            <input name="name" required value="${UI.esc(existing ? existing.name : '')}"
              placeholder="e.g. Ferritin, serum" ${isEdit && !mayEdit ? 'disabled' : ''}>
          </div>
        </div>

        <div class="grid c3">
          <div class="field">
            <label>Bill group / category</label>
            <select name="billGroup" ${isEdit && !mayEdit ? 'disabled' : ''}>
              ${BILL_GROUPS.concat(BILL_GROUPS.includes(billGroup) ? [] : [billGroup]).map((bg) =>
                `<option value="${UI.esc(bg)}"${bg === billGroup ? ' selected' : ''}>${UI.esc(bg)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Medical sub-group</label>
            <input name="subGroup" list="rt-datalist-sub" value="${UI.esc((existing && existing.sub_group) || '')}"
              placeholder="e.g. Tumour Markers, Haemoglobin and RBC Indices">
            <datalist id="rt-datalist-sub">
              ${allSubs.map((s) => `<option value="${UI.esc(s)}">`).join('')}
            </datalist>
          </div>
          <div class="field">
            <label>Report discipline</label>
            <select name="discipline">
              ${DISCIPLINES.map((d) => `<option value="${UI.esc(d)}"${
                (existing && existing.discipline) === d ? ' selected' : ''}>${UI.esc(d)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="grid c3">
          <div class="field">
            <label>Part of panel <span class="muted small">(optional)</span></label>
            <select name="componentOf">
              <option value="">Standalone test or panel</option>
              ${panels.map((p) => `<option value="${UI.esc(p.code)}"${
                existing && existing.component_of === p.code ? ' selected' : ''}>${UI.esc(p.name)} (${UI.esc(p.code)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Sample type</label>
            <input name="sampleType" list="rt-datalist-sample"
              value="${UI.esc((existing && existing.sample_type) || '')}" placeholder="e.g. Serum, EDTA Blood">
            <datalist id="rt-datalist-sample">
              ${samples.map((s) => `<option value="${UI.esc(s)}">`).join('')}
            </datalist>
          </div>
          <div class="field">
            <label>Test method</label>
            <input name="method" list="rt-datalist-method"
              value="${UI.esc((existing && existing.method) || '')}" placeholder="e.g. Photometry, CLIA">
            <datalist id="rt-datalist-method">
              ${methods.map((m) => `<option value="${UI.esc(m)}">`).join('')}
            </datalist>
          </div>
        </div>

        <div class="grid c4">
          <div class="field">
            <label>Result type</label>
            <select name="resultKind">
              ${[
                ['numeric', 'Numeric (low/high flagged)'],
                ['qualitative', 'Qualitative (Neg / Pos)'],
                ['descriptive', 'Descriptive (words)'],
              ].map(([v, lbl]) => `<option value="${v}"${
                ((existing && existing.result_kind) || 'numeric') === v ? ' selected' : ''}>${lbl}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Unit</label>
            <input name="unit" value="${UI.esc((existing && existing.unit) || '')}" placeholder="mg/dL, g/dL, U/L…">
          </div>
          <div class="field">
            <label>Ref low <span class="muted small">(numeric flag)</span></label>
            <input name="refLow" type="number" step="any"
              value="${existing && existing.ref_low != null ? existing.ref_low : ''}" placeholder="optional">
          </div>
          <div class="field">
            <label>Ref high <span class="muted small">(numeric flag)</span></label>
            <input name="refHigh" type="number" step="any"
              value="${existing && existing.ref_high != null ? existing.ref_high : ''}" placeholder="optional">
          </div>
        </div>

        <div class="grid c2">
          <div class="field">
            <label>Biological reference interval <span class="muted small">(printed on report, multi-line supported)</span></label>
            <textarea name="refText" rows="3" placeholder="e.g.&#10;Normal: 70 – 100 mg/dL&#10;Pre-diabetes: 100 – 125 mg/dL">${UI.esc((existing && existing.ref_text) || '')}</textarea>
          </div>
          <div class="field">
            <label>Clinical interpretation <span class="muted small">(optional note printed below report)</span></label>
            <textarea name="interpretation" rows="3" placeholder="Clinical guidance printed on the lab report">${UI.esc((existing && existing.interpretation) || '')}</textarea>
          </div>
        </div>

        <div class="grid c3">
          <div class="field">
            <label>Sort order inside panel</label>
            <input name="sortOrder" type="number" step="1" value="${existing ? (existing.sort_order || 0) : 0}">
          </div>
          <div class="field">
            <label>Turnaround time (hours)</label>
            <input name="tatHours" type="number" min="1" step="1" value="${existing ? (existing.tat_hours || 24) : 24}">
          </div>
          ${mayEdit ? `<div class="field">
            <label>Rate (₹)</label>
            <input name="price" type="number" min="0" step="1"
              value="${existing && existing.price != null ? existing.price : ''}" placeholder="leave blank if unpriced / component">
          </div>` : '<div></div>'}
        </div>
      </form>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
        <button class="btn" data-act="save">${isEdit ? 'Update test' : 'Add test'}</button>`,
      onMount(modal) {
        if (!isEdit) {
          const bgEl = modal.querySelector('[name="billGroup"]');
          const discEl = modal.querySelector('[name="discipline"]');
          const syncDisc = () => {
            const bg = bgEl.value;
            if (DISCIPLINES.includes(bg)) discEl.value = bg;
            else if (bg === 'Microbiology & Cultures') discEl.value = 'Microbiology';
            else if (bg === 'Histopathology & cytology') discEl.value = 'Histopathology & Cytology';
            else if (bg === 'Urine & stool') discEl.value = 'Clinical Pathology';
            else if (/x-ray|ultrasound/i.test(bg)) discEl.value = 'Radiology';
            else if (/ecg/i.test(bg)) discEl.value = 'Cardiology';
          };
          syncDisc();
          bgEl.addEventListener('change', syncDisc);
        }
      },
      async onAction(act, modal) {
        if (act !== 'save') return;
        const v = UI.formValues(modal);
        if (!v.name || !String(v.name).trim()) { UI.err('Test name is required.'); return 'keep'; }
        if (!isEdit && (!v.code || !String(v.code).trim())) { UI.err('Test code is required.'); return 'keep'; }
        const refLow = v.refLow === '' ? null : Number(v.refLow);
        const refHigh = v.refHigh === '' ? null : Number(v.refHigh);
        if (refLow !== null && refHigh !== null && refLow > refHigh) {
          UI.err('The low end cannot be above the high end.');
          return 'keep';
        }
        try {
          if (!isEdit) {
            const payload = {
              code: String(v.code).trim().toUpperCase(),
              name: String(v.name).trim(),
              billGroup: v.billGroup,
              subGroup: v.subGroup,
              discipline: v.discipline,
              componentOf: v.componentOf || null,
              sampleType: v.sampleType,
              method: v.method,
              resultKind: v.resultKind,
              unit: v.unit,
              refLow,
              refHigh,
              refText: v.refText,
              interpretation: v.interpretation,
              sortOrder: Number(v.sortOrder || 0),
              tatHours: Number(v.tatHours || 24),
              ...(mayEdit && v.price !== '' ? { price: Number(v.price) } : {}),
            };
            const created = await API.post('/api/masters/lab-tests', payload);
            UI.ok(`${created.name} added to ${created.bill_group}.`);
            onDone(created);
          } else {
            const groupMoved = mayEdit && v.billGroup && v.billGroup !== existing.bill_group;
            const payload = {
              subGroup: v.subGroup,
              discipline: v.discipline,
              componentOf: v.componentOf || null,
              sampleType: v.sampleType,
              method: v.method,
              resultKind: v.resultKind,
              unit: v.unit,
              refLow,
              refHigh,
              refText: v.refText,
              interpretation: v.interpretation,
              sortOrder: Number(v.sortOrder || 0),
              tatHours: Number(v.tatHours || 24),
              ...(mayEdit ? {
                name: String(v.name).trim(),
                billGroup: v.billGroup,
                ...(v.price !== '' ? { price: Number(v.price) } : {}),
              } : {}),
            };
            const saved = await API.patch(`/api/masters/lab-tests/${existing.id}`, payload);
            UI.ok(`${saved.name} updated.`);
            if (groupMoved) { APP.reload(); return; }
            Object.assign(existing, saved);
            if (mayEdit && v.price !== '') existing.priced = 1;
            onDone(saved);
          }
        } catch (err) {
          UI.err(err.message);
          return 'keep';
        }
      },
    });
  }

  /** The panel an analyte belongs to, by name rather than by code. */
  function panelName(groups, code) {
    for (const g of groups) {
      const hit = g.items.find((i) => i.kind === 'test' && i.code === code);
      if (hit) return hit.name;
    }
    return code;
  }

  function rateOf(groups, code) {
    for (const g of groups) {
      const hit = g.items.find((i) => i.code === code);
      if (hit) return hit.price || 0;
    }
    return 0;
  }

  /** Switching an item off takes it out of use without erasing what it was. */
  function wireOffered(host, groups) {
    host._rtOfferGroups = groups;
    if (host._rtOfferBound) return;
    host._rtOfferBound = true;
    host.addEventListener('change', async (e) => {
      const box = e.target.closest('.offer-input');
      if (!box) return;
      const path = box.dataset.kind === 'test'
        ? `/api/masters/lab-tests/${box.dataset.id}`
        : `/api/masters/services/${box.dataset.id}`;
      try {
        const saved = await API.patch(path, { active: box.checked });
        for (const g of (host._rtOfferGroups || [])) {
          const hit = g.items.find((i) => i.kind === box.dataset.kind
            && String(i.id) === box.dataset.id);
          if (hit) hit.active = saved.active;
        }
        UI.ok(`${saved.name} — ${saved.active ? 'offered' : 'no longer offered'}.`);
      } catch (err) {
        UI.err(err.message);
        box.checked = !box.checked;
      }
    });
  }

  /**
   * The clinic's own directory board, department by department.
   */
  async function drawDirectory(host, mayEdit, showPrices) {
    host.innerHTML = UI.loading();
    let d;
    try { d = await API.get('/api/masters/directory'); }
    catch (err) { host.innerHTML = `<div class="alert danger">${UI.esc(err.message)}</div>`; return; }

    const left = d.totals.lines - d.totals.priced;
    const dept = (x) => `
      <details class="card mb" ${x.items.some((i) => !i.priced) ? 'open' : ''}>
        <summary class="card-head" style="cursor:pointer">
          <h3 style="display:inline">${UI.esc(x.name)}</h3>
          <span class="muted small">${UI.esc(x.name_ta || '')}</span>
          <span class="muted small" style="margin-left:auto">
            ${UI.num(x.items.filter((i) => i.priced).length)} of ${UI.num(x.items.length)} priced
          </span>
        </summary>
        <div class="card-body tight">${UI.table([
    { label: 'Code', render: (i) => `<code>${UI.esc(i.directory_code)}</code>` },
    { label: 'Service', render: (i) => `<b>${UI.esc(i.name)}</b>`
      + (i.directory_note ? `<div class="muted small">${UI.esc(i.directory_note)}</div>` : '') },
    { label: 'Sub-group', render: (i) => UI.esc(i.sub_group || '—') },
    { label: 'Charged by', render: (i) => UI.esc(i.uom || '—') },
    { label: 'Done by', render: (i) => UI.esc(i.performed_by || '—') },
    ...(showPrices ? [{ label: 'Rate', num: true, render: (i) => (mayEdit
      ? `<input class="rate-input" type="number" min="0" step="1"
           value="${i.price != null && i.priced ? i.price : ''}" placeholder="not set"
           data-kind="${i.kind}" data-id="${i.id}" data-was="${i.priced ? i.price : ''}">`
      : (i.priced ? UI.money(i.price) : '<span class="muted">not set</span>')) }] : []),
    { label: '', render: (i) => (i.priced ? '' : UI.badge('No rate', 'warn')) },
  ], x.items, { emptyText: 'Nothing on the board for this department.' })}</div>
      </details>`;

    host.innerHTML = `
      <div class="grid c3 mb">
        <div class="stat teal"><div class="label">On the board</div>
          <div class="value">${UI.num(d.totals.lines)}</div>
          <div class="foot">across ${UI.num(d.departments.filter((x) => x.items.length).length)} departments</div></div>
        <div class="stat ${left ? 'orange' : 'ok'}"><div class="label">Still to price</div>
          <div class="value">${UI.num(left)}</div>
          <div class="foot">${left ? 'the counter will not bill these yet' : 'the whole board is priced'}</div></div>
        <div class="stat ${d.unmatched.length || d.duplicates.length ? 'crimson' : 'ok'}">
          <div class="label">To check</div>
          <div class="value">${UI.num(d.unmatched.length + d.duplicates.length)}</div>
          <div class="foot">${UI.num(d.unmatched.length)} to match${
  d.duplicates.length ? `, ${UI.num(d.duplicates.length)} on the board twice` : ''}</div></div>
      </div>

      ${mayEdit ? `<div class="alert info mb">
        Type a rate against a line and it saves itself. Until a line has one the counter
        refuses to bill it — which is deliberate: a rate of zero would put the service on
        the bill and charge nothing for it, and nobody would notice until the month end.
        A line that really is free gets a rate of <b>0</b>, typed in, and that counts as priced.
      </div>` : ''}

      ${d.unmatched.length ? `<details class="card mb">
        <summary class="card-head" style="cursor:pointer">
          <h3 style="display:inline">${UI.num(d.unmatched.length)} line(s) to check against the
            diagnostics catalogue</h3></summary>
        <div class="card-body">
          <p class="muted" style="margin-top:0">These are laboratory, X-ray, ultrasound and
            cardiac lines from your board whose wording does not match anything already on the
            catalogue. Most of them are almost certainly there under a different name —
            "HbA1c" is on the catalogue as "Glycated Haemoglobin (HbA1c)" — so nothing has been
            added for them. Adding a second CBC at a second price is how a counter ends up
            charging two different patients two different amounts for the same blood. Search
            the catalogue on the other tab; where a line genuinely is missing, add it from
            Diagnostics.</p>
          <div class="card-body tight">${UI.table([
    { label: 'Code', render: (i) => `<code>${UI.esc(i.code)}</code>` },
    { label: 'On your board', render: (i) => UI.esc(i.name) },
    { label: 'Department', render: (i) => UI.esc(i.department) },
    { label: 'Sub-group', render: (i) => UI.esc(i.subGroup || '—') },
  ], d.unmatched)}</div>
        </div></details>` : ''}

      ${d.duplicates.length ? `<details class="card mb">
        <summary class="card-head" style="cursor:pointer">
          <h3 style="display:inline">${UI.num(d.duplicates.length)} item(s) the counter can
            charge for twice</h3></summary>
        <div class="card-body">
          <p class="muted" style="margin-top:0">These are on the charge board under the same
            name more than once, at different rates — so which one a patient pays depends on
            which line the cashier happens to click. Decide which is right and switch the
            other off on the <b>By bill group</b> tab. Nothing is deleted: a bill already
            raised still names what it charged for.</p>
          <div class="card-body tight">${UI.table([
    { label: 'Item', render: (x) => `<b>${UI.esc(x.rows[0].name)}</b>` },
    { label: 'On the board as', render: (x) => x.rows.map((r) =>
      `<code>${UI.esc(r.code)}</code> ${r.price != null ? UI.money(r.price) : ''}`).join('<br>') },
  ], d.duplicates)}</div>
        </div></details>` : ''}

      ${d.departments.filter((x) => x.items.length).map(dept).join('')}`;

    if (mayEdit) wireRates(host, []);
  }

  /**
   * A rate saves when the cashier leaves the box, not on every keystroke — a
   * rate typed as 1200 would otherwise be saved as 1, then 12, then 120 on the
   * way. Nothing is sent if the number has not actually changed.
   */
  function wireRates(host, groups) {
    host._rtRateGroups = groups;
    if (host._rtRateBound) return;
    host._rtRateBound = true;
    host.addEventListener('change', async (e) => {
      const input = e.target.closest('.rate-input');
      if (!input) return;
      const was = input.dataset.was === '' ? null : Number(input.dataset.was);
      const now = Number(input.value);
      if (input.value === '' || Number.isNaN(now)) { input.value = was != null ? was : ''; return; }
      if (now === was) return;
      if (now < 0) { UI.err('A rate cannot be negative.'); input.value = was != null ? was : ''; return; }

      const path = input.dataset.kind === 'test'
        ? `/api/masters/lab-tests/${input.dataset.id}`
        : `/api/masters/services/${input.dataset.id}`;
      try {
        const saved = await API.patch(path, { price: now });
        input.dataset.was = saved.price;
        input.value = saved.price;
        input.classList.add('saved');
        setTimeout(() => input.classList.remove('saved'), 1200);
        // Keep the copy we are holding in step, so a search redraw does not
        // put the old rate back on screen.
        for (const g of (host._rtRateGroups || [])) {
          const hit = g.items.find((i) => i.kind === input.dataset.kind
            && String(i.id) === input.dataset.id);
          if (hit) { hit.price = saved.price; hit.priced = 1; }
        }
        UI.ok(`${saved.name} — ${UI.money(saved.price)}.`);
      } catch (err) {
        UI.err(err.message);
        input.value = was != null ? was : '';
      }
    });
  }
})();
