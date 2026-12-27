/* Shared clinical template popover controls for Consultation and Prescription screens.
 *
 * Provides two widgets matching the section & top-bar template UX:
 *   1. TemplateUI.mountSection(host, opts)  — [Bookmark | + | Eraser] for Diagnosis / Rx cards
 *   2. TemplateUI.mountCombined(host, opts) — [Bookmark Templates v | + Save] for full visit/Rx
 */
(function () {
  'use strict';

  const ICON = {
    bookmark: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`,
    plus: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
    eraser: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L13.4 2.8c.8-.8 2-.8 2.8 0L21 7.6c.8.8.8 2 0 2.8L11.4 20"/><path d="M6.5 12.5l5 5"/></svg>`,
    trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`,
    refresh: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
    chevronRight: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`,
    chevronLeft: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`,
    chevronDown: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`,
  };

  let activeClose = null;
  let activeWrap = null;

  function closeAnyOpen() {
    if (typeof activeClose === 'function') {
      const fn = activeClose;
      activeClose = null;
      activeWrap = null;
      fn();
    }
  }

  document.addEventListener('click', (e) => {
    if (!activeWrap) return;
    if (e.composedPath && e.composedPath().includes(activeWrap)) return;
    if (e.target && e.target.isConnected && e.target.closest('.tpl-wrap') === activeWrap) return;
    closeAnyOpen();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAnyOpen();
  });

  // Simple in-memory cache per scope; refreshed on writes or explicit reload.
  const _cache = new Map();

  async function fetchTemplates(scope, force = false) {
    if (!force && _cache.has(scope)) return _cache.get(scope);
    const rows = await API.get('/api/templates' + API.qs({ scope }));
    const list = Array.isArray(rows) ? rows : [];
    _cache.set(scope, list);
    return list;
  }

  function invalidate(scope) {
    if (scope) _cache.delete(scope);
    else _cache.clear();
  }

  function createWidget(host, {
    scope,
    mode = 'section', // 'section' | 'combined'
    getPayload,
    onApply,
    onClear,
    placeholder = 'e.g. Viral Fever',
    emptyLabel = 'No saved templates yet',
    clearLabel = 'Clear all items in this section?',
  }) {
    if (!host) return null;

    host.classList.add('tpl-wrap');
    if (mode === 'combined') {
      host.innerHTML = `
        <div class="tpl-group tpl-group-combined">
          <button type="button" class="tpl-btn tpl-btn-label" data-tpl-act="load" title="Apply saved template">
            ${ICON.bookmark}
            <span>Templates</span>
            ${ICON.chevronDown}
          </button>
          <button type="button" class="tpl-btn tpl-btn-label" data-tpl-act="save" title="Save as template">
            ${ICON.plus}
            <span>Save</span>
          </button>
        </div>
        <div class="tpl-popover" style="display:none"></div>`;
    } else {
      host.innerHTML = `
        <div class="tpl-group">
          <button type="button" class="tpl-btn" data-tpl-act="load" title="Apply saved template" aria-label="Apply saved template">
            ${ICON.bookmark}
          </button>
          <button type="button" class="tpl-btn" data-tpl-act="save" title="Save as template" aria-label="Save as template">
            ${ICON.plus}
          </button>
          <button type="button" class="tpl-btn tpl-btn-clear" data-tpl-act="clear" title="Clear all items in this section" aria-label="Clear section">
            ${ICON.eraser}
          </button>
        </div>
        <div class="tpl-popover" style="display:none"></div>`;
    }

    const popover = host.querySelector('.tpl-popover');
    const btns = Array.from(host.querySelectorAll('[data-tpl-act]'));
    let openPanel = null;

    // Prevent clicks inside the popover (especially those that re-render innerHTML)
    // from bubbling to the document click-outside handler and closing it.
    popover.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    const closePopover = () => {
      openPanel = null;
      popover.style.display = 'none';
      popover.innerHTML = '';
      btns.forEach((b) => b.classList.remove('active', 'active-danger'));
      if (activeClose === closePopover) {
        activeClose = null;
        activeWrap = null;
      }
    };

    const setActiveBtn = (act) => {
      btns.forEach((b) => {
        b.classList.remove('active', 'active-danger');
        if (b.dataset.tplAct === act) {
          b.classList.add(act === 'clear' ? 'active-danger' : 'active');
        }
      });
    };

    const openMenu = (act) => {
      if (openPanel === act) {
        closePopover();
        return;
      }
      closeAnyOpen();
      openPanel = act;
      activeClose = closePopover;
      activeWrap = host;
      setActiveBtn(act);
      popover.style.display = '';
      if (act === 'load') renderLoad();
      else if (act === 'save') renderSaveMenu();
      else if (act === 'clear') renderClearConfirm();
    };

    const renderLoad = async () => {
      popover.innerHTML = `<div class="tpl-empty muted small">Loading…</div>`;
      let list = [];
      try {
        list = await fetchTemplates(scope, true);
      } catch (err) {
        popover.innerHTML = `<div class="tpl-empty muted small">Could not load templates.</div>`;
        return;
      }
      if (!openPanel || openPanel !== 'load') return;
      if (!list.length) {
        popover.innerHTML = `<div class="tpl-empty muted small">${UI.esc(emptyLabel)}</div>`;
        return;
      }
      popover.innerHTML = `
        <div class="tpl-list">
          ${list.map((t) => `
            <div class="tpl-row" data-id="${t.id}">
              <button type="button" class="tpl-row-apply" data-apply-id="${t.id}">
                <span class="tpl-row-ic">${ICON.bookmark}</span>
                <span class="tpl-row-name">${UI.esc(t.name)}</span>
              </button>
              <button type="button" class="tpl-row-del" data-del-id="${t.id}" title="Delete template" aria-label="Delete ${UI.esc(t.name)}">
                ${ICON.trash}
              </button>
            </div>`).join('')}
        </div>`;

      popover.querySelectorAll('[data-apply-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.applyId);
          const tpl = list.find((item) => item.id === id);
          if (!tpl) return;
          closePopover();
          if (typeof onApply === 'function') onApply(tpl);
        });
      });

      popover.querySelectorAll('[data-del-id]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          const id = Number(btn.dataset.delId);
          const tpl = list.find((item) => item.id === id);
          if (!tpl) return;
          const ok = await UI.confirm(`Delete template "${tpl.name}"?`);
          if (!ok) return;
          try {
            await API.del(`/api/templates/${id}`);
            invalidate(scope);
            UI.ok(`Deleted template "${tpl.name}".`);
            renderLoad();
          } catch (err) {
            UI.err(err.message || 'Could not delete template.');
          }
        });
      });
    };

    const renderSaveMenu = async () => {
      popover.innerHTML = `
        <div class="tpl-head">Save as template</div>
        <div class="tpl-empty muted small">Loading…</div>`;
      let list = [];
      try {
        list = await fetchTemplates(scope, true);
      } catch {
        list = [];
      }
      if (!openPanel || openPanel !== 'save') return;
      const hasExisting = list.length > 0;
      popover.innerHTML = `
        <div class="tpl-head">Save as template</div>
        <div class="tpl-menu">
          <button type="button" class="tpl-opt" data-save-mode="new">
            <span class="tpl-opt-ic tpl-opt-ic-new">${ICON.plus}</span>
            <span class="tpl-opt-body">
              <span class="tpl-opt-title">New template</span>
              <span class="tpl-opt-sub">Save the current items under a new name</span>
            </span>
            <span class="tpl-opt-chev">${ICON.chevronRight}</span>
          </button>
          <button type="button" class="tpl-opt${hasExisting ? '' : ' is-disabled'}" data-save-mode="update"${hasExisting ? '' : ' disabled'}>
            <span class="tpl-opt-ic tpl-opt-ic-upd">${ICON.refresh}</span>
            <span class="tpl-opt-body">
              <span class="tpl-opt-title">Update existing</span>
              <span class="tpl-opt-sub">${hasExisting ? 'Overwrite a saved template' : 'No templates to update yet'}</span>
            </span>
            <span class="tpl-opt-chev">${ICON.chevronRight}</span>
          </button>
        </div>`;

      popover.querySelector('[data-save-mode="new"]').addEventListener('click', () => renderNewForm());
      const updBtn = popover.querySelector('[data-save-mode="update"]');
      if (updBtn && hasExisting) {
        updBtn.addEventListener('click', () => renderUpdateForm(list));
      }
    };

    const renderNewForm = () => {
      popover.innerHTML = `
        <div class="tpl-subhead">
          <button type="button" class="tpl-back" data-back aria-label="Back">${ICON.chevronLeft}</button>
          <span class="tpl-subhead-title">New template</span>
        </div>
        <form class="tpl-form" id="tpl-new-form">
          <label class="tpl-label" for="tpl-name-inp">Template name</label>
          <input type="text" id="tpl-name-inp" class="tpl-input" placeholder="${UI.esc(placeholder)}" maxlength="150" autocomplete="off">
          <button type="submit" class="tpl-submit" id="tpl-new-submit" disabled>Save template</button>
        </form>`;

      popover.querySelector('[data-back]').addEventListener('click', () => renderSaveMenu());
      const inp = popover.querySelector('#tpl-name-inp');
      const submitBtn = popover.querySelector('#tpl-new-submit');
      const form = popover.querySelector('#tpl-new-form');

      const sync = () => {
        submitBtn.disabled = !inp.value.trim();
      };
      inp.addEventListener('input', sync);
      setTimeout(() => inp.focus(), 10);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = inp.value.trim();
        if (!name) return;
        const payload = typeof getPayload === 'function' ? getPayload() : {};
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving…';
        try {
          await API.post('/api/templates', { scope, name, payload });
          invalidate(scope);
          UI.ok(`Saved template "${name}".`);
          closePopover();
        } catch (err) {
          UI.err(err.message || 'Could not save template.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save template';
        }
      });
    };

    const renderUpdateForm = (list) => {
      popover.innerHTML = `
        <div class="tpl-subhead">
          <button type="button" class="tpl-back" data-back aria-label="Back">${ICON.chevronLeft}</button>
          <span class="tpl-subhead-title">Update existing</span>
        </div>
        <form class="tpl-form" id="tpl-upd-form">
          <label class="tpl-label" for="tpl-upd-sel">Choose a template to overwrite</label>
          <select id="tpl-upd-sel" class="tpl-input">
            <option value="">Select a template…</option>
            ${list.map((t) => `<option value="${t.id}">${UI.esc(t.name)}</option>`).join('')}
          </select>
          <button type="submit" class="tpl-submit" id="tpl-upd-submit" disabled>Update template</button>
        </form>`;

      popover.querySelector('[data-back]').addEventListener('click', () => renderSaveMenu());
      const sel = popover.querySelector('#tpl-upd-sel');
      const submitBtn = popover.querySelector('#tpl-upd-submit');
      const form = popover.querySelector('#tpl-upd-form');

      sel.addEventListener('change', () => {
        submitBtn.disabled = !sel.value;
      });
      setTimeout(() => sel.focus(), 10);

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = Number(sel.value);
        if (!id) return;
        const tpl = list.find((t) => t.id === id);
        const payload = typeof getPayload === 'function' ? getPayload() : {};
        submitBtn.disabled = true;
        submitBtn.textContent = 'Updating…';
        try {
          await API.put(`/api/templates/${id}`, { payload });
          invalidate(scope);
          UI.ok(`Updated template "${tpl ? tpl.name : ''}".`);
          closePopover();
        } catch (err) {
          UI.err(err.message || 'Could not update template.');
          submitBtn.disabled = false;
          submitBtn.textContent = 'Update template';
        }
      });
    };

    const renderClearConfirm = () => {
      popover.innerHTML = `
        <div class="tpl-clear-box">
          <div class="tpl-clear-msg">${UI.esc(clearLabel)}</div>
          <div class="tpl-clear-actions">
            <button type="button" class="tpl-btn-danger" data-do-clear>Clear</button>
            <button type="button" class="tpl-btn-link" data-cancel-clear>Cancel</button>
          </div>
        </div>`;

      popover.querySelector('[data-do-clear]').addEventListener('click', () => {
        closePopover();
        if (typeof onClear === 'function') onClear();
      });
      popover.querySelector('[data-cancel-clear]').addEventListener('click', () => {
        closePopover();
      });
    };

    btns.forEach((b) => {
      b.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu(b.dataset.tplAct);
      });
    });

    return { close: closePopover, invalidate: () => invalidate(scope) };
  }

  window.TemplateUI = {
    mountSection: (host, opts) => createWidget(host, { ...opts, mode: 'section' }),
    mountCombined: (host, opts) => createWidget(host, { ...opts, mode: 'combined' }),
    invalidate,
  };
})();
