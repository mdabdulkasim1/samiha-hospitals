/* Shared rendering helpers: escaping, formatting, modals, toasts, forms. */
(function () {
  'use strict';

  const esc = (v) => String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

  function parse(value) {
    if (!value) return null;
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    const str = String(value).trim();
    if (!str) return null;

    // Date-only: 'YYYY-MM-DD' -> parse as local calendar date
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      const [y, m, d] = str.split('-').map(Number);
      return new Date(y, m - 1, d);
    }

    // Datetime with space: 'YYYY-MM-DD HH:MM:SS' or 'YYYY-MM-DD HH:MM'
    // Stored as India Standard Time (IST, +05:30) in MariaDB/MySQL.
    if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(:\d{2})?$/.test(str)) {
      const [datePart, timePart] = str.split(/\s+/);
      const isoTime = timePart.length === 5 ? `${timePart}:00` : timePart;
      const d = new Date(`${datePart}T${isoTime}+05:30`);
      if (!isNaN(d.getTime())) return d;
      const [y, m, dNum] = datePart.split('-').map(Number);
      const [hh, mm, ss] = timePart.split(':').map(Number);
      return new Date(y, m - 1, dNum, hh, mm, ss || 0);
    }

    // Datetime with T: if it already has Z or explicit timezone offset (e.g. +05:30), parse directly
    if (str.includes('T')) {
      if (str.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(str)) {
        const d = new Date(str);
        return isNaN(d.getTime()) ? null : d;
      }
      // 'YYYY-MM-DDTHH:MM:SS' without timezone -> parse as IST (+05:30)
      const d = new Date(`${str}+05:30`);
      if (!isNaN(d.getTime())) return d;
      const [datePart, timePart] = str.split('T');
      const [y, m, dNum] = datePart.split('-').map(Number);
      const [hh, mm, ss] = timePart.split(':').map(Number);
      return new Date(y, m - 1, dNum, hh, mm, ss || 0);
    }

    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  const UI = {
    esc,
    /** Tagged template that escapes every interpolation. Use `html` for markup. */
    tpl(strings, ...values) {
      return strings.reduce((out, s, i) => out + s + (i < values.length ? esc(values[i]) : ''), '');
    },
    /** Money is rounded the same way here as it is on the server. */
    round2(v) { return Math.round((Number(v) || 0) * 100) / 100; },

    money(v) {
      const n = Number(v || 0);
      return (window.APP && APP.clinic ? APP.clinic.currencySymbol : '₹') +
        n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    },
    num(v, digits = 0) {
      return Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    },
    date(value) {
      const d = parse(value);
      if (!d) return '—';
      try {
        return new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(d);
      } catch (e) {
        return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
      }
    },
    dateShort(value) {
      const d = parse(value);
      if (!d) return '—';
      try {
        return new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          day: 'numeric',
          month: 'short',
        }).format(d);
      } catch (e) {
        return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
      }
    },
    time(value) {
      if (!value) return '—';
      if (typeof value === 'string' && /^\d{1,2}:\d{2}(:\d{2})?$/.test(value.trim())) {
        const [hStr, mStr] = value.trim().split(':');
        let h = parseInt(hStr, 10);
        const m = parseInt(mStr, 10);
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12 || 12;
        return `${h}:${String(m).padStart(2, '0')} ${ampm}`;
      }
      const d = parse(value);
      if (!d) return '—';
      try {
        return new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Kolkata',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }).format(d);
      } catch (e) {
        let h = d.getHours();
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12 || 12;
        return `${h}:${String(d.getMinutes()).padStart(2, '0')} ${ampm}`;
      }
    },
    dateTime(value) {
      const d = parse(value);
      if (!d) return '—';
      try {
        const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(d);
        const datePart = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(d);
        const timePart = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
        return `${weekday}, ${datePart} · ${timePart}`;
      } catch (e) {
        return `${DAYS[d.getDay()]}, ${UI.date(value)} · ${UI.time(value)}`;
      }
    },
    ago(value) {
      const d = parse(value);
      if (!d) return '—';
      const mins = Math.round((Date.now() - d.getTime()) / 60000);
      if (mins < 1) return 'just now';
      if (mins < 60) return `${mins} min ago`;
      const hrs = Math.round(mins / 60);
      if (hrs < 24) return `${hrs} hr ago`;
      return UI.date(value);
    },
    /** 'YYYY-MM-DD' for today, in clinic time (IST). */
    today() {
      try {
        return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      } catch (e) {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      }
    },
    /** Compact age + gender string, e.g. '44M', '32F', '44', 'M', or ''. */
    ageSex(p) {
      if (!p) return '';
      let age = p.age_years != null && p.age_years !== '' ? p.age_years : '';
      if (age === '' && p.dob) {
        const b = parse(p.dob);
        if (b) {
          const now = new Date();
          let y = now.getFullYear() - b.getFullYear();
          const m = now.getMonth() - b.getMonth();
          if (m < 0 || (m === 0 && now.getDate() < b.getDate())) y -= 1;
          if (y >= 0 && y < 150) age = y;
        }
      }
      const g = String(p.gender || '').trim();
      const sex = g ? g.charAt(0).toUpperCase() : '';
      return `${age}${sex}`;
    },
    /** '14:30' → '2:30 PM'. */
    to12h(hhmm) {
      const [h, m] = String(hhmm || '').split(':').map(Number);
      if (Number.isNaN(h)) return String(hhmm || '');
      const ampm = h >= 12 ? 'PM' : 'AM';
      return `${h % 12 === 0 ? 12 : h % 12}:${String(m || 0).padStart(2, '0')} ${ampm}`;
    },
    titleise(s) {
      return String(s || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    },

    // ------------------------------------------------------------- toasts
    toast(message, kind = '') {
      const host = document.getElementById('toasts');
      const el = document.createElement('div');
      el.className = 'toast ' + kind;
      el.textContent = message;
      host.appendChild(el);
      setTimeout(() => {
        el.style.transition = 'opacity .25s';
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 260);
      }, kind === 'err' ? 6500 : 3600);
    },
    ok: (m) => UI.toast(m, 'ok'),
    err: (m) => UI.toast(m, 'err'),
    warn: (m) => UI.toast(m, 'warn'),

    // ------------------------------------------------------------- modals
    /**
     * Open a modal. `render` returns HTML for the body; `footer` returns HTML
     * for the action row. Buttons are wired by `[data-act]`.
     */
    modal({ title, body, footer = '', size = '', onMount, onAction, onClose, beforeClose }) {
      const root = document.getElementById('modal-root');
      // Modals stack: a confirmation opened from inside a modal sits on top of
      // it, and dismissing the confirmation returns you to what you were doing.
      const holder = document.createElement('div');
      holder.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal ${size}" role="dialog" aria-modal="true">
            <header><h2>${esc(title)}</h2><button class="x" data-act="__close" aria-label="Close">×</button></header>
            <div class="body">${body}</div>
            ${footer ? `<footer>${footer}</footer>` : ''}
          </div>
        </div>`;

      // Listeners live on this modal's own backdrop, so they die with it —
      // binding them to #modal-root would leak handlers between modals.
      const backdrop = holder.firstElementChild;
      root.appendChild(backdrop);

      let closing = false;
      const onKey = (e) => { if (e.key === 'Escape' && UI._modals[UI._modals.length - 1] === close) close(); };
      const close = async (force = false) => {
        if (!force && beforeClose && !closing) {
          closing = true;
          try {
            const allow = await beforeClose();
            if (allow === false) { closing = false; return; }
          } catch (_) {
            closing = false;
            return;
          }
        }
        document.removeEventListener('keydown', onKey);
        const i = UI._modals.indexOf(close);
        if (i !== -1) UI._modals.splice(i, 1);
        if (backdrop.isConnected) backdrop.remove();
        // Callers that wait on a modal's answer need to hear about a dismissal
        // as much as about a choice.
        if (onClose) onClose();
      };
      UI._modals.push(close);
      document.addEventListener('keydown', onKey);

      backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
      backdrop.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-act]');
        if (!btn || !backdrop.contains(btn)) return;
        const act = btn.dataset.act;
        if (act === '__close') return close();
        if (!onAction) return;
        btn.disabled = true;
        try {
          const keep = await onAction(act, backdrop.querySelector('.modal'), btn);
          if (keep !== 'keep') close(true);
        } catch (err) {
          UI.err(err.message);
        } finally {
          btn.disabled = false;
        }
      });

      const modalEl = backdrop.querySelector('.modal');
      if (onMount) onMount(modalEl);
      UI.enhanceSelects(modalEl);
      const focusable = modalEl.querySelector('.body input:not([type=hidden]), .body .ss-btn, .body select:not(.ss-native), .body textarea');
      if (focusable) focusable.focus();
      return { close, el: modalEl };
    },
    _modals: [],
    /** Close the top-most modal, returning to whatever is underneath. */
    closeModal() {
      UI._closeSelectMenu();
      const top = UI._modals[UI._modals.length - 1];
      if (top) top();
    },
    /** Close every open modal — used when navigating away. */
    closeAllModals() {
      UI._closeSelectMenu();
      while (UI._modals.length) UI._modals[UI._modals.length - 1]();
      document.getElementById('modal-root').innerHTML = '';
    },

    confirm(message, { title = 'Please confirm', danger = false } = {}) {
      return new Promise((resolve) => {
        UI.modal({
          title, size: 'narrow',
          body: `<p>${esc(message)}</p>`,
          footer: `<button class="btn ghost" data-act="__close">Cancel</button>
                   <button class="btn ${danger ? '' : 'teal'}" data-act="yes">Yes, continue</button>`,
          onAction: (act) => { resolve(act === 'yes'); },
        });
      });
    },

    /**
     * Ask for one line of text.
     *
     * The small sibling of `confirm`, for the cases where the answer is a
     * name rather than yes or no — a heading somebody needs and the system
     * did not think of. Resolves to the trimmed text, or null if they
     * changed their mind.
     */
    prompt({ title = 'Enter a value', label = '', value = '', placeholder = '', hint = '',
      okLabel = 'Save' } = {}) {
      return new Promise((resolve) => {
        let answered = false;
        UI.modal({
          title,
          size: 'narrow',
          body: `<form id="ui-prompt">${UI.field({
            name: 'value', label: label || title, value, placeholder, hint, required: true,
          })}</form>`,
          footer: `<button class="btn ghost" data-act="__close">Cancel</button>
                   <button class="btn" data-act="ok">${esc(okLabel)}</button>`,
          onMount(modal) {
            const input = modal.querySelector('[name=value]');
            input.focus();
            // Enter should finish the sentence, not reload the page.
            modal.querySelector('#ui-prompt').addEventListener('submit', (e) => {
              e.preventDefault();
              const btn = modal.querySelector('[data-act=ok]');
              if (btn) btn.click();
            });
          },
          onAction(act, modal) {
            if (act !== 'ok') return undefined;
            const text = String(modal.querySelector('[name=value]').value || '').trim();
            if (!text) { UI.err('Type something first.'); return 'keep'; }
            answered = true;
            resolve(text);
            return undefined;
          },
          onClose() { if (!answered) resolve(null); },
        });
      });
    },

    // -------------------------------------------------------------- forms
    /** Collect a form's values into a plain object, by input name. */
    formValues(scope) {
      const out = {};
      scope.querySelectorAll('[name]').forEach((el) => {
        if (el.type === 'checkbox') out[el.name] = el.checked;
        else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
        else if (el.value !== '') out[el.name] = el.value;
      });
      return out;
    },
    field({ name, label, type = 'text', value = '', required = false, placeholder = '', options, rows, step, min, max, hint, disabled }) {
      const req = required ? ' <span class="req">*</span>' : '';
      let control;
      if (options) {
        control = `<select name="${esc(name)}"${required ? ' required' : ''}${disabled ? ' disabled' : ''}>` +
          options.map((o) => {
            const val = o.value !== undefined ? o.value : o;
            const lab = o.label !== undefined ? o.label : o;
            const dis = o.disabled ? ' disabled' : '';
            const sel = !o.disabled && String(val) === String(value) ? ' selected' : '';
            return `<option value="${esc(val)}"${sel}${dis}>${esc(lab)}</option>`;
          }).join('') + '</select>';
      } else if (type === 'textarea' || rows) {
        // `rows` means nothing on an <input>, so asking for rows is asking for a
        // textarea — a radiologist typing findings should not get one line.
        control = `<textarea name="${esc(name)}" rows="${rows || 3}" placeholder="${esc(placeholder)}"${required ? ' required' : ''}>${esc(value)}</textarea>`;
      } else {
        control = `<input type="${esc(type)}" name="${esc(name)}" value="${esc(value)}" placeholder="${esc(placeholder)}"` +
          `${required ? ' required' : ''}${disabled ? ' disabled' : ''}${step ? ` step="${esc(step)}"` : ''}` +
          `${min !== undefined ? ` min="${esc(min)}"` : ''}${max !== undefined ? ` max="${esc(max)}"` : ''}>`;
      }
      return `<label class="field"><span>${esc(label)}${req}</span>${control}` +
        (hint ? `<span class="muted small">${esc(hint)}</span>` : '') + '</label>';
    },
    /**
     * A password field with a show/hide eye. Mistyping a password you cannot
     * see is the most common cause of a "wrong" login, so every password input
     * in the app uses this.
     */
    password({ name, label, required = false, placeholder = '', autocomplete = 'current-password', hint, meter = false }) {
      const id = `pw-${name}-${Math.random().toString(36).slice(2, 8)}`;
      return `<label class="field" for="${id}">
        <span>${esc(label)}${required ? ' <span class="req">*</span>' : ''}</span>
        <span class="pw-wrap">
          <input type="password" id="${id}" name="${esc(name)}" placeholder="${esc(placeholder)}"
                 autocomplete="${esc(autocomplete)}"${required ? ' required' : ''}
                 ${meter ? 'data-meter="1"' : ''}>
          <button type="button" class="pw-eye" data-eye="${id}"
                  aria-label="Show password" aria-pressed="false" tabindex="0">${UI.eyeIcon(false)}</button>
        </span>
        ${meter ? '<span class="pw-meter"><i></i></span><span class="pw-hint"></span>' : ''}
        ${hint ? `<span class="muted small">${esc(hint)}</span>` : ''}
      </label>`;
    },

    eyeIcon(shown) {
      return shown
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
             <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
             <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="m1 1 22 22"/></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
             <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z"/><circle cx="12" cy="12" r="3"/></svg>`;
    },

    /** Wire every eye toggle and strength meter inside a container. */
    wirePasswords(scope) {
      scope.querySelectorAll('[data-eye]').forEach((btn) => {
        if (btn.dataset.wired) return;
        btn.dataset.wired = '1';
        btn.addEventListener('click', () => {
          const input = scope.querySelector(`#${CSS.escape(btn.dataset.eye)}`);
          if (!input) return;
          const show = input.type === 'password';
          input.type = show ? 'text' : 'password';
          btn.innerHTML = UI.eyeIcon(show);
          btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
          btn.setAttribute('aria-pressed', String(show));
          // Keep the caret where the user left it.
          const pos = input.value.length;
          input.focus();
          try { input.setSelectionRange(pos, pos); } catch { /* type change can reset it */ }
        });
      });

      scope.querySelectorAll('input[data-meter]').forEach((input) => {
        if (input.dataset.wired) return;
        input.dataset.wired = '1';
        const field = input.closest('.field');
        const bar = field && field.querySelector('.pw-meter i');
        const hint = field && field.querySelector('.pw-hint');
        input.addEventListener('input', () => {
          const s = UI.passwordStrength(input.value);
          if (bar) { bar.style.width = s.pct + '%'; bar.style.background = s.colour; }
          if (hint) { hint.textContent = s.label; hint.className = 'pw-hint ' + s.cls; }
        });
      });
    },

    /** Mirrors the rules the server enforces, so the message matches. */
    passwordStrength(value) {
      const v = String(value || '');
      if (!v) return { pct: 0, colour: 'var(--line)', label: '', cls: '' };
      const problems = [];
      if (v.length < 8) problems.push('at least 8 characters');
      if (!/[A-Za-z]/.test(v)) problems.push('a letter');
      if (!/[0-9]/.test(v)) problems.push('a number');
      if (['password', '12345678', 'samiha@123', 'qwerty123', 'admin123', 'welcome1'].includes(v.toLowerCase())) {
        return { pct: 20, colour: 'var(--danger)', label: 'Too common — pick something else', cls: 'bad' };
      }
      if (problems.length) {
        return { pct: 30, colour: 'var(--danger)', label: 'Still needs ' + problems.join(', '), cls: 'bad' };
      }
      let score = 55;
      if (v.length >= 12) score += 20;
      if (/[^A-Za-z0-9]/.test(v)) score += 15;
      if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score += 10;
      const pct = Math.min(score, 100);
      return {
        pct,
        colour: pct >= 85 ? 'var(--ok)' : pct >= 70 ? 'var(--teal)' : 'var(--warn)',
        label: pct >= 85 ? 'Strong' : pct >= 70 ? 'Good' : 'Acceptable — longer would be better',
        cls: 'ok',
      };
    },

    checkbox({ name, label, checked = false }) {
      return `<label class="inline-check"><input type="checkbox" name="${esc(name)}"${checked ? ' checked' : ''}><span>${esc(label)}</span></label>`;
    },

    // ------------------------------------------------------------- pieces
    badge(text, kind = '') { return `<span class="badge ${kind}">${esc(text)}</span>`; },
    /**
     * Render WhatsApp's own markup (*bold*, _italic_, ~strike~, `code`) so the
     * staff panel shows what the patient actually sees. Escapes first, always.
     */
    waText(body) {
      return esc(body || '')
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,!?)]|$)/g, '$1<b>$2</b>')
        .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?)]|$)/g, '$1<i>$2</i>')
        .replace(/(^|[\s(])~([^~\n]+)~(?=[\s.,!?)]|$)/g, '$1<s>$2</s>');
    },
    statusBadge(status) {
      const map = {
        waiting_room: 'warn', financial_screening: 'orange', checked_in: 'info', vitals_done: 'info',
        with_provider: 'teal', labs_pending: 'warn', pharmacy_pending: 'warn', billing_pending: 'warn',
        checked_out: 'ok', cancelled: '', booked: 'info', confirmed: 'teal', in_consult: 'teal',
        completed: 'ok', no_show: 'danger', paid: 'ok', unpaid: 'danger', partial: 'warn',
        written_off: '', draft: '', ordered: 'info', sample_collected: 'info', in_process: 'warn',
        result_entered: 'warn', verified: 'ok', reported: 'ok', admitted: 'teal', discharged: 'ok',
        new: 'info', contacted: 'warn', converted: 'ok', closed: '', lost: 'danger',
        awaiting_counselor: 'warn', with_counselor: 'info', docs_pending: 'orange', declined: 'danger',
        deferred: '', initiated: 'info', pending: 'warn', dispensed: 'ok', partially_dispensed: 'warn',
        active: 'teal', overdue: 'danger', due: 'warn', given: 'ok', missed: 'danger', held: 'warn',
        vacant: 'ok', occupied: 'danger', cleaning: 'warn', blocked: '',
      };
      return UI.badge(UI.titleise(status), map[status] || '');
    },
    empty(text, icon = '📋') {
      return `<div class="empty"><div class="big">${icon}</div><div>${esc(text)}</div></div>`;
    },
    loading() { return '<div class="loading"><span class="spinner"></span></div>'; },
    _tables: new Map(),
    _dtStates: new Map(),
    _dtSeq: 0,
    _dtBound: false,
    _dtTmp: null,
    _dtBindDoc() {
      if (UI._dtBound) return;
      UI._dtBound = true;
      const prune = () => {
        for (const [k] of UI._tables) {
          if (!document.getElementById(k)) UI._tables.delete(k);
        }
      };
      document.addEventListener('click', (e) => {
        const th = e.target.closest('.dt-wrap th.dt-sortable');
        if (th) {
          const wrap = th.closest('.dt-wrap');
          const st = UI._tables.get(wrap?.id);
          if (!st) return;
          const idx = Number(th.dataset.col);
          if (st.sortIdx === idx) st.sortDir = st.sortDir === 'asc' ? 'desc' : 'asc';
          else { st.sortIdx = idx; st.sortDir = 'asc'; }
          st.page = 1;
          UI._dtRefresh(wrap, st);
          prune();
          return;
        }
        const pg = e.target.closest('.dt-wrap .dt-page[data-page]');
        if (pg && !pg.disabled) {
          const wrap = pg.closest('.dt-wrap');
          const st = UI._tables.get(wrap?.id);
          if (!st) return;
          st.page = Number(pg.dataset.page) || 1;
          UI._dtRefresh(wrap, st);
          prune();
          return;
        }
        const exp = e.target.closest('.dt-wrap .dt-export');
        if (exp) {
          const wrap = exp.closest('.dt-wrap');
          const st = UI._tables.get(wrap?.id);
          if (st) UI._dtExportCsv(st);
          prune();
        }
      });
      document.addEventListener('input', (e) => {
        const inp = e.target.closest('.dt-wrap .dt-search');
        if (!inp) return;
        const wrap = inp.closest('.dt-wrap');
        const st = UI._tables.get(wrap?.id);
        if (!st) return;
        st.query = inp.value;
        st.page = 1;
        UI._dtRefresh(wrap, st);
        prune();
      });
      document.addEventListener('change', (e) => {
        const sel = e.target.closest('.dt-wrap .dt-size');
        if (sel) {
          const wrap = sel.closest('.dt-wrap');
          const st = UI._tables.get(wrap?.id);
          if (!st) return;
          st.pageSize = Number(sel.value) || 0;
          st.page = 1;
          UI._dtRefresh(wrap, st);
          prune();
          return;
        }
        const flt = e.target.closest('.dt-wrap .dt-filter[data-filter-key]');
        if (flt) {
          const wrap = flt.closest('.dt-wrap');
          const st = UI._tables.get(wrap?.id);
          if (!st) return;
          const key = flt.dataset.filterKey;
          if (!st.filters) st.filters = {};
          if (flt.value === '') delete st.filters[key];
          else st.filters[key] = flt.value;
          st.page = 1;
          UI._dtRefresh(wrap, st);
          prune();
        }
      });
      document.addEventListener('click', (e) => {
        const clr = e.target.closest('.dt-wrap .dt-filter-clear');
        if (!clr) return;
        const wrap = clr.closest('.dt-wrap');
        const st = UI._tables.get(wrap?.id);
        if (!st) return;
        st.filters = {};
        st.page = 1;
        wrap.querySelectorAll('.dt-filter[data-filter-key]').forEach((s) => { s.value = ''; });
        UI._dtRefresh(wrap, st);
        prune();
      });
    },
    _dtCellText(html) {
      if (html == null) return '';
      const s = String(html);
      if (!/[<&]/.test(s)) return s.replace(/\s+/g, ' ').trim();
      if (!UI._dtTmp) UI._dtTmp = document.createElement('div');
      UI._dtTmp.innerHTML = s;
      UI._dtTmp.querySelectorAll('input, select, textarea').forEach((ctrl) => {
        let v = '';
        if (ctrl.tagName === 'SELECT') v = ctrl.options[ctrl.selectedIndex]?.text || ctrl.value || '';
        else if (ctrl.type === 'checkbox') v = ctrl.checked ? 'Yes' : 'No';
        else v = ctrl.value || ctrl.getAttribute('value') || '';
        ctrl.replaceWith(document.createTextNode(v));
      });
      return (UI._dtTmp.textContent || '').replace(/\s+/g, ' ').trim();
    },
    _dtSortKey(val, isNum) {
      if (val == null || val === '') return { empty: true, num: 0, str: '' };
      if (typeof val === 'number') return { empty: false, num: val, str: String(val), isNum: true };
      const s = String(val).trim();
      if (!s || s === '—' || s === '-') return { empty: true, num: 0, str: '' };
      if (isNum || /^[₹+\-\s]*[\d,]+(?:\.\d+)?%?$/.test(s)) {
        const n = Number(s.replace(/[₹,\s%]/g, ''));
        if (Number.isFinite(n)) return { empty: false, num: n, str: s, isNum: true };
      }
      if (/^\d{4}-\d{2}-\d{2}/.test(s) || /^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}/.test(s)) {
        const t = Date.parse(s);
        if (Number.isFinite(t)) return { empty: false, num: t, str: s, isNum: true };
      }
      return { empty: false, num: 0, str: s, isNum: false };
    },
    _dtFilterAllLabel(label) {
      const lbl = String(label || '').trim();
      const low = lbl.toLowerCase();
      if (low === 'status') return 'All Statuses';
      if (low === 'diagnosis') return 'All Diagnoses';
      if (low === 'by') return 'All Staff';
      if (/\bby$/i.test(low)) return `All ${lbl}`;
      if (low === 'payment') return 'All Payments';
      if (/[/&]/.test(lbl)) return `All (${lbl})`;
      if (low.endsWith('s')) return `All ${lbl}`;
      if (/[bcdfghjklmnpqrstvwxz]y$/i.test(lbl)) return `All ${lbl.slice(0, -1)}ies`;
      return `All ${lbl}s`;
    },
    _dtRowPayState(r) {
      if (!r || typeof r !== 'object') return '';
      if (r.voided_at) return 'Voided';
      if (r.status) {
        const st = String(r.status).toLowerCase();
        if (st === 'part_paid' || st === 'partially_paid' || st === 'partial') return 'Partial';
        if (st === 'void' || st === 'voided') return 'Voided';
        if (st === 'paid' || st === 'unpaid') return UI.titleise(st);
      }
      if (r.sale_type === 'prescription' && (r.paid_amount == null || Number(r.paid_amount) === 0)) {
        return 'On visit bill';
      }
      const hasPaid = r.paid !== undefined || r.paid_amount !== undefined;
      const hasBal = r.balance !== undefined || r.outstanding !== undefined;
      const hasTot = r.net !== undefined || r.total !== undefined || r.total_amount !== undefined || r.amount !== undefined;
      if (!hasPaid && !hasBal) return '';
      const tot = Number(r.net ?? r.total ?? r.total_amount ?? r.amount ?? 0);
      const pd = Number(r.paid ?? r.paid_amount ?? 0);
      const bal = hasBal ? Number(r.balance ?? r.outstanding ?? 0) : (tot - pd);
      if (tot <= 0 && pd <= 0 && bal <= 0) return '';
      if (bal <= 0.01) return 'Paid';
      if (pd > 0.01) return 'Partial';
      return 'Unpaid';
    },
    _dtBuildFilters(st) {
      if (st.opts.filterable === false || st.opts.searchable === false || !st.rows || st.rows.length < 2) {
        return [];
      }
      const HIGH_PRIORITY = new Set([
        'doctor', 'consultant', 'doctor / staff', 'doctor / dept', 'ordered by', 'referred by',
        'status', 'stage', 'state', 'payment', 'paid', 'mode', 'department', 'dept', 'role',
        'type', 'kind', 'category', 'bill group', 'branch', 'ward', 'ward / bed', 'insurer',
        'insurer / tpa', 'supplier', 'source', 'came via', 'booked via', 'flag', 'flags',
        'active', 'signed', 'decision', 'result', 'direction', 'band', 'schedule', 'mfr', 'form',
        'movement', 'action', 'entity', 'area', 'service', 'by', 'entered by', 'collected by',
        'billed by', 'administered by', 'given by', 'counselor', 'done by', 'taken by',
        'sub-group', 'route', 'template', 'day', 'manufacturer',
      ]);
      const STRICT_ENTITY = new Set([
        'doctor', 'consultant', 'doctor / staff', 'doctor / dept', 'ordered by', 'referred by',
        'status', 'stage', 'state', 'payment', 'mode', 'department', 'dept', 'role', 'active',
        'signed', 'decision', 'result', 'direction', 'band', 'branch', 'flag', 'flags',
      ]);
      const DOCTOR_COLS = new Set([
        'doctor', 'consultant', 'doctor / staff', 'doctor / dept', 'ordered by', 'referred by',
      ]);

      for (let i = 0; i < st.rows.length; i++) UI._dtPrepareRow(st, i);

      const candidates = [];
      let hasDoctorFilter = false;
      let hasPayStatusFilter = false;

      for (let ci = 0; ci < st.columns.length; ci += 1) {
        const col = st.columns[ci];
        if (col.filterable === false || col.action === true) continue;
        const lbl = col.label != null ? String(col.label).trim() : '';
        if (!lbl) continue;
        const low = lbl.toLowerCase();
        const explicit = col.filterable === true || typeof col.filterValue === 'function';
        if (!explicit && !HIGH_PRIORITY.has(low)) continue;
        // Skip numeric/money Paid column here — handled below by semantic Paid/Unpaid filter.
        if (low === 'paid' && col.num && !explicit) continue;

        const isDocCol = DOCTOR_COLS.has(low);
        const vals = st.rows.map((r, ri) => {
          if (typeof col.filterValue === 'function') return String(col.filterValue(r, ri) ?? '').trim();
          if (isDocCol && r && (r.doctor_name || r.doctor_code)) {
            return String(r.doctor_name || r.doctor_code).trim();
          }
          const txt = st.cache[ri].texts[ci];
          return txt === '—' || txt === '-' ? '' : txt;
        });

        const counts = new Map();
        for (const v of vals) {
          if (!v) continue;
          counts.set(v, (counts.get(v) || 0) + 1);
        }
        if (counts.size < 2 || counts.size > 40) continue;
        // Skip ID/visit-number/reference code columns that aren't true categories (e.g. Source = OP261200001).
        if (!explicit) {
          let codeLike = 0;
          for (const k of counts.keys()) {
            if (/\d{5,}/.test(k)) codeLike += 1;
          }
          if (codeLike * 2 >= counts.size) continue;
        }
        // Skip 1-to-1 unique directory/summary columns (e.g. a doctor summary table with 1 row per doctor).
        if (!explicit && isDocCol && st.rows.length >= 4 && counts.size === st.rows.length) {
          continue;
        }
        if (!explicit && !STRICT_ENTITY.has(low) && st.rows.length > 5 && counts.size >= st.rows.length * 0.75) {
          continue;
        }

        if (isDocCol) hasDoctorFilter = true;
        if (low === 'status' || low === 'payment' || low === 'state') {
          const lowerOpts = [...counts.keys()].map((k) => k.toLowerCase());
          if (lowerOpts.some((x) => x === 'paid' || x === 'unpaid' || x === 'partial')) {
            hasPayStatusFilter = true;
          }
        }

        const options = [...counts.entries()]
          .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' }))
          .map(([value, count]) => ({ value, count }));

        let priority = 50;
        if (isDocCol) priority = 10;
        else if (low === 'status' || low === 'stage' || low === 'state') priority = 15;
        else if (low === 'payment' || low === 'mode' || low === 'direction') priority = 20;
        else if (low === 'department' || low === 'type' || low === 'kind' || low === 'category') priority = 30;
        if (explicit) priority = 5;

        candidates.push({
          key: `col:${ci}`,
          label: low === 'by' ? 'Staff' : lbl,
          allLabel: UI._dtFilterAllLabel(lbl),
          priority,
          options,
          getValue: (r, ri) => vals[ri],
        });
      }

      // Synthetic Doctor filter if rows carry doctor_name / doctor_code without a Doctor column.
      if (!hasDoctorFilter) {
        const vals = st.rows.map((r) => (r && (r.doctor_name || r.doctor_code)) ? String(r.doctor_name || r.doctor_code).trim() : '');
        const counts = new Map();
        for (const v of vals) if (v) counts.set(v, (counts.get(v) || 0) + 1);
        if (counts.size >= 2 && counts.size <= 35 && !(st.rows.length >= 4 && counts.size === st.rows.length)) {
          candidates.push({
            key: 'syn:doctor',
            label: 'Doctor',
            allLabel: 'All Doctors',
            priority: 12,
            options: [...counts.entries()]
              .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' }))
              .map(([value, count]) => ({ value, count })),
            getValue: (_r, ri) => vals[ri],
          });
        }
      }

      // Synthetic Paid / Unpaid filter when rows represent bills/invoices/expenses/purchases.
      const hasCustomStatus = Boolean(st.opts.prependFilters && /id="(?:i-status|ex-status)"|Filter by Status/i.test(String(st.opts.prependFilters)));
      if (!hasPayStatusFilter && !hasCustomStatus) {
        const vals = st.rows.map((r) => UI._dtRowPayState(r));
        const counts = new Map();
        for (const v of vals) if (v) counts.set(v, (counts.get(v) || 0) + 1);
        if (counts.size >= 2) {
          const order = ['Paid', 'Unpaid', 'Partial', 'On visit bill', 'Voided'];
          const options = [...counts.entries()]
            .sort((a, b) => {
              const ia = order.indexOf(a[0]);
              const ib = order.indexOf(b[0]);
              return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
            })
            .map(([value, count]) => ({ value, count }));
          candidates.push({
            key: 'syn:payment',
            label: 'Payment',
            allLabel: 'All Payments (Paid/Unpaid)',
            priority: 18,
            options,
            getValue: (_r, ri) => vals[ri],
          });
        }
      }

      candidates.sort((a, b) => a.priority - b.priority);
      return candidates.slice(0, 5);
    },
    _dtPrepareRow(st, i) {
      if (st.cache[i]) return st.cache[i];
      const r = st.rows[i];
      const htmls = [];
      const texts = [];
      for (let c = 0; c < st.columns.length; c++) {
        const col = st.columns[c];
        const h = col.render ? col.render(r, i) : esc(r[col.key]);
        htmls.push(h);
        texts.push(UI._dtCellText(h));
      }
      const entry = {
        idx: i,
        htmls,
        texts,
        search: texts.filter((_, c) => st.colMeta[c].searchable).join(' ').toLowerCase(),
      };
      st.cache[i] = entry;
      return entry;
    },
    _dtFilteredIndices(st) {
      const q = (st.query || '').trim().toLowerCase();
      const terms = q ? q.split(/\s+/).filter(Boolean) : [];
      const activeFilters = Object.entries(st.filters || {}).filter(([, val]) => val !== '' && val != null);
      const filterDefs = st.filterDefs || [];
      const out = [];
      for (let i = 0; i < st.rows.length; i++) {
        const row = UI._dtPrepareRow(st, i);
        if (terms.length && !terms.every((t) => row.search.includes(t))) continue;
        if (activeFilters.length) {
          let ok = true;
          for (const [fKey, fVal] of activeFilters) {
            const def = filterDefs.find((d) => d.key === fKey);
            if (def && def.getValue(st.rows[i], i) !== fVal) { ok = false; break; }
          }
          if (!ok) continue;
        }
        out.push(i);
      }
      if (st.sortIdx >= 0 && st.columns[st.sortIdx]) {
        const c = st.sortIdx;
        const col = st.columns[c];
        const dir = st.sortDir === 'desc' ? -1 : 1;
        out.sort((ia, ib) => {
          const ra = st.rows[ia];
          const rb = st.rows[ib];
          const va = col.sortValue ? col.sortValue(ra, ia) : st.cache[ia].texts[c];
          const vb = col.sortValue ? col.sortValue(rb, ib) : st.cache[ib].texts[c];
          const ka = UI._dtSortKey(va, col.num);
          const kb = UI._dtSortKey(vb, col.num);
          if (ka.empty && kb.empty) return ia - ib;
          if (ka.empty) return 1;
          if (kb.empty) return -1;
          let cmp = 0;
          if (ka.isNum && kb.isNum) cmp = ka.num - kb.num;
          else cmp = ka.str.localeCompare(kb.str, undefined, { numeric: true, sensitivity: 'base' });
          return cmp !== 0 ? cmp * dir : ia - ib;
        });
      }
      return out;
    },
    _dtRenderBody(st, indices) {
      const { columns, opts } = st;
      if (!indices.length) {
        if (!st.rows.length) {
          return `<tr class="dt-empty-row"><td colspan="${columns.length}">${esc(opts.emptyText || 'Nothing to show yet.')}</td></tr>`;
        }
        const hasQ = Boolean((st.query || '').trim());
        const hasF = Object.values(st.filters || {}).some((v) => v !== '' && v != null);
        const msg = hasQ
          ? `No matching rows for "${esc(st.query.trim())}".`
          : (hasF ? 'No rows match the selected filters.' : 'No matching rows.');
        return `<tr class="dt-empty-row"><td colspan="${columns.length}">${msg}</td></tr>`;
      }
      const clickable = opts.onRow || st.rowBound ? 'clickable' : '';
      return indices.map((origIdx) => {
        const rowCache = UI._dtPrepareRow(st, origIdx);
        const cells = columns.map((c, ci) => `<td${c.num ? ' class="num"' : ''}>${rowCache.htmls[ci]}</td>`).join('');
        return `<tr class="${clickable}" data-row="${origIdx}">${cells}</tr>`;
      }).join('');
    },
    _dtRenderFoot(st, totalMatched, start, end, totalPages, matchedIndices = []) {
      const summaryHtml = typeof st.opts.footerSummary === 'function'
        ? st.opts.footerSummary(matchedIndices.map((i) => st.rows[i]), st)
        : '';
      const summaryEl = summaryHtml ? `<div class="dt-summary">${summaryHtml}</div>` : '';
      if (st.opts.paginate === false) {
        return `<div class="dt-info">Showing <b>${totalMatched}</b> of <b>${st.rows.length}</b> entries</div>${summaryEl}`;
      }
      const rangeText = totalMatched
        ? `Showing <b>${start + 1}–${end}</b> of <b>${totalMatched}</b>${totalMatched < st.rows.length ? ` (filtered from ${st.rows.length})` : ''}`
        : `Showing <b>0</b> of <b>${st.rows.length}</b>`;
      if (totalPages <= 1) return `<div class="dt-info">${rangeText}</div>${summaryEl}`;
      const p = st.page;
      const nums = new Set([1, totalPages, p - 1, p, p + 1].filter((n) => n >= 1 && n <= totalPages));
      const sortedNums = [...nums].sort((a, b) => a - b);
      let btns = `<button type="button" class="dt-page" data-page="1" ${p <= 1 ? 'disabled' : ''} title="First page">«</button>`
               + `<button type="button" class="dt-page" data-page="${p - 1}" ${p <= 1 ? 'disabled' : ''} title="Previous page">‹</button>`;
      let prev = 0;
      for (const n of sortedNums) {
        if (prev && n - prev > 1) btns += '<span class="dt-ellipsis">…</span>';
        btns += `<button type="button" class="dt-page${n === p ? ' active' : ''}" data-page="${n}">${n}</button>`;
        prev = n;
      }
      btns += `<button type="button" class="dt-page" data-page="${p + 1}" ${p >= totalPages ? 'disabled' : ''} title="Next page">›</button>`
            + `<button type="button" class="dt-page" data-page="${totalPages}" ${p >= totalPages ? 'disabled' : ''} title="Last page">»</button>`;
      return `<div class="dt-info">${rangeText}</div>${summaryEl}<div class="dt-pages">${btns}</div>`;
    },
    _dtPageSlice(st) {
      const matched = UI._dtFilteredIndices(st);
      const total = matched.length;
      if (st.opts.paginate === false || !st.pageSize || st.pageSize <= 0) {
        return { matched, slice: matched, start: 0, end: total, totalPages: 1 };
      }
      const totalPages = Math.max(1, Math.ceil(total / st.pageSize));
      if (st.page > totalPages) st.page = totalPages;
      if (st.page < 1) st.page = 1;
      const start = (st.page - 1) * st.pageSize;
      const end = Math.min(start + st.pageSize, total);
      return { matched, slice: matched.slice(start, end), start, end, totalPages };
    },
    _dtRefresh(wrap, st) {
      if (st.opts.stateKey) {
        UI._dtStates.set(st.opts.stateKey, {
          sortIdx: st.sortIdx, sortDir: st.sortDir, query: st.query,
          filters: { ...(st.filters || {}) }, page: st.page, pageSize: st.pageSize,
        });
      }
      const clrBtn = wrap.querySelector('.dt-filter-clear');
      if (clrBtn) {
        const hasActive = Object.values(st.filters || {}).some((v) => v !== '' && v != null);
        clrBtn.style.display = hasActive ? '' : 'none';
      }
      const { matched, slice, start, end, totalPages } = UI._dtPageSlice(st);
      const theadTr = wrap.querySelector('thead tr');
      if (theadTr) {
        theadTr.querySelectorAll('th').forEach((th, ci) => {
          th.classList.remove('dt-asc', 'dt-desc');
          const ind = th.querySelector('.dt-sort-ind');
          if (st.sortIdx === ci) {
            th.classList.add(st.sortDir === 'desc' ? 'dt-desc' : 'dt-asc');
            if (ind) ind.textContent = st.sortDir === 'desc' ? '↓' : '↑';
          } else if (ind) ind.textContent = '↕';
        });
      }
      const tbody = wrap.querySelector('tbody');
      if (tbody) tbody.innerHTML = UI._dtRenderBody(st, slice);
      const foot = wrap.querySelector('.dt-foot');
      if (foot) foot.innerHTML = UI._dtRenderFoot(st, matched.length, start, end, totalPages, matched);
      if (typeof st.opts.onRender === 'function') st.opts.onRender(wrap, st);
    },
    _dtExportCsv(st) {
      const matched = UI._dtFilteredIndices(st);
      const exportCols = st.columns
        .map((c, ci) => ({ c, ci }))
        .filter(({ c, ci }) => st.colMeta[ci].exportable);
      if (!exportCols.length) return;
      const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [exportCols.map(({ c }) => csvCell(c.label)).join(',')];
      for (const origIdx of matched) {
        const r = st.rows[origIdx];
        UI._dtPrepareRow(st, origIdx);
        lines.push(exportCols.map(({ c, ci }) => {
          const val = c.exportValue ? c.exportValue(r, origIdx) : st.cache[origIdx].texts[ci];
          return csvCell(val);
        }).join(','));
      }
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = String(st.opts.exportName || 'table-export').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export';
      a.href = url;
      a.download = `${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    exportCsv(columns, rows, filename = 'export') {
      const fake = {
        columns,
        rows: rows || [],
        opts: { exportName: filename },
        colMeta: columns.map((c) => ({
          searchable: c.searchable !== false,
          exportable: c.exportable !== undefined ? c.exportable : Boolean(c.label && String(c.label).trim() && !c.action && !/^(action|actions)$/i.test(String(c.label).trim())),
        })),
        cache: new Array((rows || []).length),
        query: '',
        sortIdx: -1,
        sortDir: 'asc',
      };
      UI._dtExportCsv(fake);
    },
    table(columns, rows, opts = {}) {
      const { emptyText = 'Nothing to show yet.' } = opts;
      rows = rows || [];
      if (!rows.length && !opts.keepBar && !opts.prependFilters) return UI.empty(emptyText);
      UI._dtBindDoc();
      const id = opts.id || `dt_${++UI._dtSeq}`;
      const colMeta = columns.map((c) => {
        const lbl = c.label != null ? String(c.label).trim() : '';
        const isAct = !lbl || c.action === true || /^(action|actions)$/i.test(lbl);
        return {
          sortable: c.sortable !== undefined ? c.sortable : !isAct,
          searchable: c.searchable !== undefined ? c.searchable : !isAct,
          exportable: c.exportable !== undefined ? c.exportable : !isAct,
        };
      });
      if (opts.bare) {
        const head = columns.map((c) => `<th${c.num ? ' class="num"' : ''}>${esc(c.label)}</th>`).join('');
        const body = rows.map((r, i) => {
          const cells = columns.map((c) => `<td${c.num ? ' class="num"' : ''}>${c.render ? c.render(r, i) : esc(r[c.key])}</td>`).join('');
          return `<tr class="${opts.onRow ? 'clickable' : ''}" data-row="${i}">${cells}</tr>`;
        }).join('');
        UI._tables.set(id, { id, columns, rows, opts, colMeta, cache: [], query: '', sortIdx: -1, sortDir: 'asc', page: 1, pageSize: 0 });
        return `<div class="table-wrap" id="${id}" data-dt="${id}"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
      }
      const saved = opts.stateKey ? UI._dtStates.get(opts.stateKey) : null;
      const defaultSize = opts.pageSize !== undefined ? opts.pageSize : 25;
      const st = {
        id,
        columns,
        rows,
        opts,
        colMeta,
        cache: new Array(rows.length),
        query: saved?.query ?? '',
        filters: saved?.filters ? { ...saved.filters } : {},
        filterDefs: [],
        sortIdx: saved?.sortIdx ?? -1,
        sortDir: saved?.sortDir ?? 'asc',
        page: saved?.page ?? 1,
        pageSize: saved?.pageSize ?? defaultSize,
      };
      st.filterDefs = UI._dtBuildFilters(st);
      // Drop any saved filter value that no longer exists in the refreshed dataset.
      for (const k of Object.keys(st.filters)) {
        const def = st.filterDefs.find((d) => d.key === k);
        if (!def || !def.options.some((o) => o.value === st.filters[k])) {
          delete st.filters[k];
        }
      }
      UI._tables.set(id, st);
      const { matched, slice, start, end, totalPages } = UI._dtPageSlice(st);
      const head = columns.map((c, ci) => {
        const meta = colMeta[ci];
        const cls = [c.num ? 'num' : '', meta.sortable ? 'dt-sortable' : '',
          st.sortIdx === ci ? (st.sortDir === 'desc' ? 'dt-desc' : 'dt-asc') : ''].filter(Boolean).join(' ');
        const ind = meta.sortable ? `<span class="dt-sort-ind">${st.sortIdx === ci ? (st.sortDir === 'desc' ? '↓' : '↑') : '↕'}</span>` : '';
        return `<th${cls ? ` class="${cls}"` : ''} data-col="${ci}">${esc(c.label)}${ind}</th>`;
      }).join('');
      const body = UI._dtRenderBody(st, slice);
      const foot = UI._dtRenderFoot(st, matched.length, start, end, totalPages, matched);
      const sizes = [10, 25, 50, 100, 0];
      const sizeOptions = sizes.map((n) => `<option value="${n}"${st.pageSize === n ? ' selected' : ''}>${n ? `${n} / page` : 'All'}</option>`).join('');
      const showSearch = opts.searchable !== false;
      const showExport = opts.exportable !== false;
      const showPaginate = opts.paginate !== false;
      const hasFilters = st.filterDefs.length > 0 || Boolean(opts.prependFilters);
      const showBar = showSearch || showExport || showPaginate || opts.actions || hasFilters;
      const hasActiveFilters = Object.values(st.filters).some((v) => v !== '' && v != null);
      const filterBar = hasFilters
        ? `<div class="dt-filters">`
          + (opts.prependFilters || '')
          + st.filterDefs.map((f) => {
              const cur = st.filters[f.key] ?? '';
              return `<div class="dt-filter-item">`
                + `<select class="dt-filter" data-filter-key="${esc(f.key)}" title="Filter by ${esc(f.label)}" aria-label="Filter by ${esc(f.label)}">`
                + `<option value="">${esc(f.allLabel)}</option>`
                + f.options.map((o) => `<option value="${esc(o.value)}"${cur === o.value ? ' selected' : ''}>${esc(o.value)} (${o.count})</option>`).join('')
                + `</select></div>`;
            }).join('')
          + (st.filterDefs.length ? `<button type="button" class="btn ghost sm dt-filter-clear" style="${hasActiveFilters ? '' : 'display:none'}">Clear filters</button>` : '')
          + `</div>`
        : '';
      return `<div class="dt-wrap" id="${id}" data-dt="${id}">`
        + (showBar ? `<div class="dt-bar">`
          + (showSearch ? `<div class="dt-search-wrap"><input type="search" class="dt-search" placeholder="${esc(opts.searchPlaceholder || 'Search…')}" value="${esc(st.query)}" aria-label="Search table"></div>` : '<div></div>')
          + filterBar
          + `<div class="dt-controls">`
            + (opts.actions ? `<div class="dt-actions">${opts.actions}</div>` : '')
            + (showPaginate ? `<select class="dt-size" aria-label="Rows per page">${sizeOptions}</select>` : '')
            + (showExport ? `<button type="button" class="btn ghost sm dt-export" title="Export filtered rows to CSV"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> Export CSV</button>` : '')
          + `</div></div>` : '')
        + `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`
        + `<div class="dt-foot">${foot}</div>`
        + `</div>`;
    },
    /** Wire row clicks for a table rendered by UI.table (survives sort/filter/pagination). */
    bindRows(scope, rows, handler) {
      if (!scope) return;
      const dtEl = scope.classList?.contains('dt-wrap') || scope.hasAttribute?.('data-dt')
        ? scope
        : scope.querySelector('[data-dt]');
      if (dtEl && UI._tables.has(dtEl.id)) {
        const st = UI._tables.get(dtEl.id);
        st.rowBound = true;
        dtEl.querySelectorAll('tbody tr[data-row]').forEach((tr) => tr.classList.add('clickable'));
      }
      scope._dtRowHandler = { rows, handler };
      if (scope._dtRowBound) return;
      scope._dtRowBound = true;
      scope.addEventListener('click', (e) => {
        if (e.target.closest('button, a, input, select, textarea, label')) return;
        const tr = e.target.closest('tbody tr[data-row]');
        if (!tr || !scope._dtRowHandler) return;
        const wrap = tr.closest('[data-dt]');
        const st = wrap ? UI._tables.get(wrap.id) : null;
        const list = st ? st.rows : scope._dtRowHandler.rows;
        const item = list?.[Number(tr.dataset.row)];
        if (item !== undefined) scope._dtRowHandler.handler(item, e);
      });
    },
    bars(items, { colour = '' } = {}) {
      if (!items.length) return UI.empty('No data for this period.');
      const max = Math.max(...items.map((i) => Number(i.value) || 0), 1);
      return '<div class="bars">' + items.map((i) => `
        <div class="bar-row">
          <span title="${esc(i.label)}">${esc(i.label)}</span>
          <span class="bar-track"><span class="bar-fill ${colour}" style="width:${Math.round((Number(i.value) / max) * 100)}%"></span></span>
          <span class="num">${esc(i.display !== undefined ? i.display : UI.num(i.value))}</span>
        </div>`).join('') + '</div>';
    },
    sparkline(values, labels) {
      const max = Math.max(...values, 1);
      return '<div class="spark">' + values.map((v, i) =>
        `<i style="height:${Math.max(2, Math.round((v / max) * 100))}%" title="${esc((labels && labels[i]) || '')}: ${esc(v)}"></i>`
      ).join('') + '</div>';
    },
    /**
     * Open a document in its own window and print it.
     *
     * `standalone` leaves the application stylesheet out. A sheet that brings
     * its own styles wants nothing from app.css — and app.css carries an
     * `@page` rule of its own, which is exactly the sort of thing that quietly
     * turns an A5 prescription into an A4 one.
     */
    /**
     * Open a print window now, to be filled in later.
     *
     * A browser only allows window.open while it is still handling the click
     * that asked for it. Anything that has to save before it can print — a
     * prescription written and printed in one press — loses that permission
     * during the await, and the window is silently blocked. So the window is
     * claimed on the click and handed to print() when there is something to
     * put in it.
     */
    openPrintWindow({ width = 900, height = 1000 } = {}) {
      const w = window.open('', '_blank', `width=${width},height=${height}`);
      if (!w) { UI.err('Allow pop-ups to print this document.'); return null; }
      w.document.write('<!DOCTYPE html><html><head><title>Preparing…</title></head>'
        + '<body style="font:14px system-ui;padding:24px;color:#5A6B74">'
        + 'Preparing the document…</body></html>');
      w.document.close();   // finish it, so the real document can replace it
      return w;
    },

    print(html, title, { standalone = false, width = 900, height = 1000, watermark = true,
      windowRef = null } = {}) {
      const w = windowRef || window.open('', '_blank', `width=${width},height=${height}`);
      if (!w) return UI.err('Allow pop-ups to print this document.');
      // open() clears whatever is there — a holding page, or nothing at all.
      w.document.open();
      const autoCloseScript = `<script>
        (function() {
          var closed = false;
          function autoClose() {
            if (closed) return;
            closed = true;
            setTimeout(function() {
              try { window.close(); } catch (e) {}
            }, 80);
          }
          window.addEventListener('afterprint', autoClose);
          if ('onafterprint' in window) window.onafterprint = autoClose;
          if (window.matchMedia) {
            window.matchMedia('print').addEventListener('change', function(m) {
              if (!m.matches) autoClose();
            });
          }
        })();
      </script>`;
      const styleMatch = html.match(/^\s*(<style[\s\S]*?<\/style>)([\s\S]*)$/i);
      const headStyles = styleMatch ? styleMatch[1] : '';
      const bodyContent = styleMatch ? styleMatch[2] : html;

      w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>` +
        (standalone ? '' : '<link rel="stylesheet" href="/css/app.css">') +
        autoCloseScript +
        headStyles +
        `</head><body>${watermark ? UI.watermark() : ''}${bodyContent}</body></html>`);
      w.document.close();
      /*
       * Print once the document is ready. A re-opened document may finish
       * loading before this line runs, and its load event will not fire again,
       * so the state is checked rather than assumed — otherwise the window
       * sits there showing the right page and never offers to print it.
       */
      const go = () => {
        try {
          const autoClose = () => {
            setTimeout(() => {
              try { if (w && !w.closed) w.close(); } catch {}
            }, 80);
          };
          w.addEventListener('afterprint', autoClose, { once: true });
          if ('onafterprint' in w) {
            w.onafterprint = autoClose;
          }
          if (w.matchMedia) {
            w.matchMedia('print').addEventListener('change', (mql) => {
              if (!mql.matches) autoClose();
            }, { once: true });
          }
          w.focus();
          w.print();
        } catch { /* window closed */ }
      };
      if (w.document.readyState === 'complete') setTimeout(go, 60);
      else w.addEventListener('load', go, { once: true });
    },

    /**
     * The clinic's logo, ghosted behind every page we print.
     *
     * It is fixed rather than absolute so the browser repeats it on each sheet
     * of a document that runs to several pages, and it is painted over the
     * content rather than under it: the sheets draw their own white page, and
     * anything underneath that would simply be hidden. At four to five percent
     * it tints the paper without competing with a single line of text, and it
     * takes no clicks, so nothing on the page becomes harder to use.
     */
    watermark() {
      return `<style>
        .watermark {
          position: fixed; inset: 0; z-index: 9999; pointer-events: none;
          display: flex; align-items: center; justify-content: center;
        }
        .watermark img {
          width: 62%; max-width: 118mm; opacity: .055;
          -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        /* Ink is dearer than pixels, and paper shows a tint more readily. */
        @media print { .watermark img { opacity: .042; } }
      </style><div class="watermark"><img src="/assets/logo.svg" alt=""></div>`;
    },

    /** Print one of the A5 / Letterpad sheets, which carry their own house style. */
    printSheet(html, title, windowRef = null, { watermark = true, width = 620, height = 900 } = {}) {
      return UI.print(html, title, { standalone: true, width, height, windowRef, watermark });
    },
    /**
     * The house style for the A5 sheets a patient takes home — the
     * prescription, the diagnostic and imaging reports, and the investigation
     * request. One stylesheet so they read as one clinic's paperwork.
     *
     * The letterhead is set in a serif, because that is what a clinic's name
     * should look like, and the body in a sans with lining, tabular figures —
     * a serif's old-style numerals make dates and codes look hand-set and
     * amateurish at this size, and every number here is one somebody has to
     * read exactly.
     */
    sheetStyles() {
      return `<style>
        @page { size: A5 portrait; margin: 9mm; }
        .sheet {
          margin: 0 auto; color: #16232B; font-size: 10.5px; line-height: 1.45;
          font-family: "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
          font-variant-numeric: lining-nums tabular-nums;
          -webkit-font-smoothing: antialiased;
        }
        .sheet .head { text-align: center; border-bottom: 1.6px solid #9E1B34; padding-bottom: 7px; }
        .sheet .head .clinic {
          font-family: Georgia, "Times New Roman", serif; font-size: 18px; font-weight: 700;
          letter-spacing: .3px; color: #9E1B34; line-height: 1.2;
        }
        .sheet .head .tag {
          font-size: 7.5px; letter-spacing: 2.2px; text-transform: uppercase;
          color: #176B7C; margin-top: 3px; font-weight: 600;
        }
        .sheet .head .addr { font-size: 9px; color: #5A6B74; margin-top: 4px; }
        .sheet .doc-title {
          margin-top: 7px; font-size: 10px; font-weight: 700; letter-spacing: 3px;
          text-transform: uppercase; color: #176B7C;
        }

        /* The patient strip: label above value, so nothing has to be guessed at. */
        .sheet .who {
          display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px 12px;
          padding: 9px 0; border-bottom: 1px solid #E4EAED;
        }
        .sheet .who > div { min-width: 0; }
        .sheet .who .k {
          font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
          color: #8B9AA2; font-weight: 600;
        }
        .sheet .who .v { font-size: 11px; font-weight: 600; margin-top: 1px; }
        .sheet .who .v.lead { font-size: 12.5px; font-weight: 700; }

        .sheet .block { margin-top: 9px; }
        .sheet .block .k {
          font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
          color: #8B9AA2; font-weight: 600;
        }
        .sheet .block p { margin: 1px 0 0; white-space: pre-wrap; }
        .sheet .block .strong { font-weight: 700; font-size: 11.5px; }
        .sheet .warn { color: #B03A2E; font-weight: 700; margin-top: 7px; }

        .sheet table { width: 100%; border-collapse: collapse; }
        .sheet table th {
          text-align: left; font-size: 7.5px; letter-spacing: .9px; text-transform: uppercase;
          color: #8B9AA2; font-weight: 600; border-bottom: 1px solid #16232B; padding: 0 4px 3px;
        }
        .sheet table td { padding: 6px 4px; border-bottom: 1px solid #EDF1F3; vertical-align: top; }
        .sheet table tr:last-child td { border-bottom: 0; }
        .sheet .num { text-align: right; white-space: nowrap; }

        /* Left blank on purpose: the doctor stamps and signs after printing. */
        .sheet .stamp-row {
          margin-top: 16px; display: flex; justify-content: flex-end; gap: 10mm;
        }
        .sheet .stamp { text-align: center; width: 58mm; }
        .sheet .stamp .box {
          height: 21mm; border: 1px dashed #B9C6CC; border-radius: 3px;
          display: flex; align-items: center; justify-content: center; overflow: hidden;
        }
        /* Signed here: the ink replaces the dashed box, and the doctor need not
           reach for a pen. */
        .sheet .stamp .box.signed { border: 0; border-bottom: 1px solid #16232B; border-radius: 0; }
        .sheet .stamp .box img { max-height: 19mm; max-width: 100%; object-fit: contain; }
        .sheet .stamp .cap {
          margin-top: 4px; font-size: 7.5px; color: #8B9AA2;
          letter-spacing: .9px; text-transform: uppercase; font-weight: 600;
          line-height: 1.5;
        }
        /* The signer's name reads as a name: it is a person, not a caption. */
        .sheet .stamp .cap b {
          display: block; font-size: 9px; color: #16232B;
          letter-spacing: 0; text-transform: none; font-weight: 700;
        }
        /* The word after a BMI — "normal", "overweight" — reads as a note on
           the figure, not as part of it. */
        .sheet .bmi-band { color: #8B9AA2; font-weight: 500; font-size: 9px; }
        .sheet .note {
          margin-top: 12px; border-top: 1px solid #E4EAED; padding-top: 6px;
          font-size: 8px; color: #8B9AA2; text-align: center; line-height: 1.5;
        }

        /* On paper the page margin does the framing, so the sheet fills it. */
        @media print {
          html, body { margin: 0; padding: 0; background: #fff; }
          .sheet { width: auto; min-height: 0; padding: 0; box-shadow: none; }
        }
        /* On screen it is drawn as the A5 portrait page it will print as —
           148 × 210 mm — so nobody is surprised by the paper. */
        @media screen {
          html, body { margin: 0; background: #eef1f3; }
          body { padding: 14px 0; }
          .sheet {
            width: 148mm; min-height: 210mm; box-sizing: border-box; padding: 9mm;
            background: #fff; box-shadow: 0 2px 14px rgba(0,0,0,.18);
          }
        }
      </style>`;
    },

    /** The letterhead every A5 sheet opens with. */
    sheetHead(title) {
      const c = (window.APP && APP.clinic) || {};
      return `<div class="head">
        <div class="clinic">${esc(c.name || 'SAMIHA POLYCLINIC & DIAGNOSTICS')}</div>
        <div class="tag">Care • Compassion • Commitment</div>
        <div class="addr">${esc(c.address || '')}${c.phone ? ' · ' + esc(c.phone) : ''}</div>
        ${title ? `<div class="doc-title">${esc(title)}</div>` : ''}
      </div>`;
    },

    docHeader(title, meta = []) {
      const c = (window.APP && APP.clinic) || {};
      return `<div class="doc-head">
        <img class="logo" src="/assets/logo-icon.svg" alt="">
        <div class="clinic">
          <h2>${esc(c.name || 'SAMIHA POLYCLINIC & DIAGNOSTICS')}</h2>
          <div class="tag">Care • Compassion • Commitment</div>
          <div class="addr">${esc(c.address || '')}<br>${esc(c.phone || '')} · ${esc(c.email || '')}${c.gstin ? ' · GSTIN ' + esc(c.gstin) : ''}</div>
        </div>
        <div class="docmeta">${meta.map((m) => `<div>${esc(m)}</div>`).join('')}</div>
      </div><div class="doc-title">${esc(title)}</div>`;
    },

    // ------------------------------------------------- searchable dropdowns
    _activeSelectMenu: null,
    _closeSelectMenu() {
      const cur = UI._activeSelectMenu;
      if (!cur) return;
      UI._activeSelectMenu = null;
      cur.cleanup();
    },

    /**
     * Turn every single-select <select> inside `root` into a searchable dropdown
     * while keeping the native <select> in sync for form submission, reset,
     * validation, programmatic `.value = ...`, and `change` listeners.
     */
    enhanceSelects(root = document) {
      if (!root || !root.querySelectorAll) return;
      const list = root.tagName === 'SELECT' ? [root] : root.querySelectorAll('select');
      list.forEach((sel) => UI._enhanceSelect(sel));
    },

    _enhanceSelect(sel) {
      if (!sel || sel.tagName !== 'SELECT') return;
      if (sel.dataset.ssEnhanced || sel.multiple || sel.hasAttribute('data-native-select')) return;
      if (!sel.parentNode) return;
      sel.dataset.ssEnhanced = '1';

      const wrap = document.createElement('span');
      wrap.className = 'ss-wrap';
      if (sel.classList.contains('dt-size')) wrap.classList.add('ss-dt-size');
      if (sel.closest('td, .dt-controls, .rx-slot-row')) wrap.classList.add('ss-compact');

      // Mirror explicit sizing styles onto the wrapper so filter bars and inline
      // selects keep their intended width.
      if (sel.style.maxWidth) wrap.style.maxWidth = sel.style.maxWidth;
      if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;
      if (sel.style.width && sel.style.width !== '100%') wrap.style.width = sel.style.width;
      if (sel.style.flex) wrap.style.flex = sel.style.flex;

      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);

      sel.classList.add('ss-native');
      sel.tabIndex = -1;
      sel.setAttribute('aria-hidden', 'true');

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ss-btn';
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      if (sel.title) btn.title = sel.title;
      btn.innerHTML = '<span class="ss-text"></span><span class="ss-arrow" aria-hidden="true">▾</span>';
      wrap.appendChild(btn);

      const textEl = btn.querySelector('.ss-text');

      const selectedOption = () => {
        const idx = sel.selectedIndex;
        if (idx >= 0 && sel.options[idx]) return sel.options[idx];
        return sel.options[0] || null;
      };

      const syncDisplay = () => {
        const opt = selectedOption();
        const label = opt ? opt.textContent : '';
        const isEmpty = !opt || opt.value === '';
        textEl.textContent = label || 'Select…';
        textEl.classList.toggle('is-placeholder', isEmpty);
        wrap.classList.toggle('is-filtered', sel.classList.contains('dt-filter') && !isEmpty);
        btn.disabled = sel.disabled;
        wrap.classList.toggle('is-disabled', sel.disabled);
        wrap.classList.toggle('ss-compact', Boolean(sel.closest('td, .dt-controls, .rx-slot-row')));
        if (sel.style.display === 'none' || sel.hidden) {
          wrap.style.display = 'none';
        } else {
          wrap.style.display = '';
        }
      };

      // Intercept programmatic `.value = ...` and `.selectedIndex = ...` so
      // scripts that update selects directly stay visually in sync.
      const nativeValueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
      const nativeIndexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
      if (nativeValueDesc && nativeValueDesc.configurable) {
        Object.defineProperty(sel, 'value', {
          configurable: true,
          get() { return nativeValueDesc.get.call(sel); },
          set(v) {
            nativeValueDesc.set.call(sel, v);
            syncDisplay();
          },
        });
      }
      if (nativeIndexDesc && nativeIndexDesc.configurable) {
        Object.defineProperty(sel, 'selectedIndex', {
          configurable: true,
          get() { return nativeIndexDesc.get.call(sel); },
          set(v) {
            nativeIndexDesc.set.call(sel, v);
            syncDisplay();
          },
        });
      }

      let isInvalid = false;
      sel.addEventListener('invalid', () => {
        isInvalid = true;
        btn.classList.add('is-invalid');
        setTimeout(() => { isInvalid = false; }, 120);
      });
      sel.addEventListener('focus', () => {
        if (!isInvalid && !sel.disabled) btn.focus();
      });
      sel.addEventListener('change', () => {
        btn.classList.remove('is-invalid');
        syncDisplay();
      });

      const form = sel.form;
      if (form && !form.dataset.ssResetBound) {
        form.dataset.ssResetBound = '1';
        form.addEventListener('reset', () => {
          setTimeout(() => UI.enhanceSelects(form), 0);
          setTimeout(() => {
            form.querySelectorAll('select[data-ss-enhanced]').forEach((s) => {
              if (s._ssSync) s._ssSync();
            });
          }, 0);
        });
      }
      sel._ssSync = syncDisplay;

      // Keep in sync when options, optgroups, or disabled/hidden attributes change dynamically.
      const optObserver = new MutationObserver(() => {
        syncDisplay();
        if (UI._activeSelectMenu && UI._activeSelectMenu.sel === sel) {
          UI._activeSelectMenu.rebuild();
        }
      });
      optObserver.observe(sel, {
        childList: true, subtree: true,
        attributes: true, attributeFilter: ['disabled', 'hidden', 'style', 'class'],
      });

      const openMenu = (initialQuery = '') => {
        if (sel.disabled) return;
        if (UI._activeSelectMenu && UI._activeSelectMenu.sel === sel) {
          UI._closeSelectMenu();
          return;
        }
        UI._closeSelectMenu();

        const menu = document.createElement('div');
        menu.className = 'ss-menu';
        menu.innerHTML = `
          <div class="ss-search-box">
            <input type="search" class="ss-search" placeholder="Search…" autocomplete="off" spellcheck="false">
          </div>
          <div class="ss-list" role="listbox"></div>`;
        document.body.appendChild(menu);

        const searchInp = menu.querySelector('.ss-search');
        const listEl = menu.querySelector('.ss-list');
        if (initialQuery) searchInp.value = initialQuery;

        let activeIdx = -1;
        let visibleItems = [];

        const collectItems = () => {
          const items = [];
          const walk = (node, groupLabel) => {
            for (const ch of node.children) {
              if (ch.tagName === 'OPTGROUP') {
                walk(ch, ch.label || '');
              } else if (ch.tagName === 'OPTION') {
                items.push({
                  opt: ch,
                  value: ch.value,
                  label: ch.textContent,
                  group: groupLabel,
                  disabled: ch.disabled || (ch.parentElement && ch.parentElement.tagName === 'OPTGROUP' && ch.parentElement.disabled),
                  selected: ch.selected,
                });
              }
            }
          };
          walk(sel, '');
          return items;
        };

        const positionMenu = () => {
          if (!btn.isConnected) return UI._closeSelectMenu();
          const rect = btn.getBoundingClientRect();
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const width = Math.min(Math.max(rect.width, 200), vw - 16);
          let left = rect.left;
          if (left + width > vw - 8) left = Math.max(8, vw - width - 8);

          menu.style.width = `${width}px`;
          menu.style.left = `${left}px`;

          const spaceBelow = vh - rect.bottom - 8;
          const spaceAbove = rect.top - 8;
          const maxH = Math.min(280, Math.max(spaceBelow, spaceAbove));
          listEl.style.maxHeight = `${Math.max(120, maxH - 48)}px`;

          if (spaceBelow < 180 && spaceAbove > spaceBelow) {
            menu.style.top = 'auto';
            menu.style.bottom = `${vh - rect.top + 4}px`;
            menu.classList.add('is-up');
          } else {
            menu.style.bottom = 'auto';
            menu.style.top = `${rect.bottom + 4}px`;
            menu.classList.remove('is-up');
          }
        };

        const chooseOption = (item) => {
          if (!item || item.disabled) return;
          const prevVal = nativeValueDesc ? nativeValueDesc.get.call(sel) : sel.value;
          if (nativeValueDesc) nativeValueDesc.set.call(sel, item.value);
          else sel.value = item.value;
          item.opt.selected = true;
          syncDisplay();
          btn.classList.remove('is-invalid');
          UI._closeSelectMenu();
          btn.focus();
          if (prevVal !== item.value) {
            sel.dispatchEvent(new Event('input', { bubbles: true }));
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        };

        const updateActiveClass = () => {
          listEl.querySelectorAll('.ss-opt').forEach((el, idx) => {
            el.classList.toggle('is-active', idx === activeIdx);
          });
          const activeEl = listEl.querySelector('.ss-opt.is-active');
          if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
        };

        const renderList = () => {
          const q = searchInp.value.trim().toLowerCase();
          const all = collectItems();
          const filtered = q
            ? all.filter((it) =>
                it.label.toLowerCase().includes(q) ||
                (it.group && it.group.toLowerCase().includes(q)))
            : all;

          visibleItems = [];
          listEl.innerHTML = '';

          if (!filtered.length) {
            listEl.innerHTML = '<div class="ss-empty">No matches found</div>';
            activeIdx = -1;
            return;
          }

          let lastGroup = null;
          let selectedVisualIdx = -1;
          filtered.forEach((it) => {
            if (it.group && it.group !== lastGroup) {
              const gEl = document.createElement('div');
              gEl.className = 'ss-group';
              gEl.textContent = it.group;
              listEl.appendChild(gEl);
              lastGroup = it.group;
            }
            const optIdx = visibleItems.length;
            visibleItems.push(it);

            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'ss-opt' + (it.selected ? ' is-selected' : '') + (it.disabled ? ' is-disabled' : '');
            row.disabled = Boolean(it.disabled);
            row.setAttribute('role', 'option');
            row.setAttribute('aria-selected', it.selected ? 'true' : 'false');
            row.textContent = it.label;
            if (it.selected && !it.disabled) selectedVisualIdx = optIdx;
            row.addEventListener('mousedown', (e) => {
              e.preventDefault();
              e.stopPropagation();
            });
            row.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              chooseOption(it);
            });
            listEl.appendChild(row);
          });

          if (selectedVisualIdx !== -1) activeIdx = selectedVisualIdx;
          else activeIdx = visibleItems.findIndex((it) => !it.disabled);
          updateActiveClass();
          const selEl = listEl.querySelector('.ss-opt.is-selected');
          if (selEl && !q) selEl.scrollIntoView({ block: 'nearest' });
        };

        const stepActive = (dir) => {
          if (!visibleItems.length) return;
          let next = activeIdx;
          for (let i = 0; i < visibleItems.length; i += 1) {
            next = (next + dir + visibleItems.length) % visibleItems.length;
            if (!visibleItems[next].disabled) {
              activeIdx = next;
              updateActiveClass();
              break;
            }
          }
        };

        searchInp.addEventListener('input', () => {
          renderList();
          positionMenu();
        });
        searchInp.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); stepActive(1); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); stepActive(-1); }
          else if (e.key === 'Enter') {
            e.preventDefault();
            if (activeIdx >= 0 && visibleItems[activeIdx]) chooseOption(visibleItems[activeIdx]);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            UI._closeSelectMenu();
            btn.focus();
          } else if (e.key === 'Tab') {
            UI._closeSelectMenu();
          }
        });

        const onOutsideDown = (e) => {
          if (menu.contains(e.target) || wrap.contains(e.target)) return;
          UI._closeSelectMenu();
        };
        const onWindowResize = () => positionMenu();
        const onAncestorScroll = (e) => {
          if (menu.contains(e.target)) return;
          positionMenu();
        };

        document.addEventListener('mousedown', onOutsideDown, true);
        window.addEventListener('resize', onWindowResize);
        window.addEventListener('scroll', onAncestorScroll, true);

        btn.setAttribute('aria-expanded', 'true');
        wrap.classList.add('is-open');

        UI._activeSelectMenu = {
          sel,
          rebuild: () => { renderList(); positionMenu(); },
          cleanup: () => {
            document.removeEventListener('mousedown', onOutsideDown, true);
            window.removeEventListener('resize', onWindowResize);
            window.removeEventListener('scroll', onAncestorScroll, true);
            btn.setAttribute('aria-expanded', 'false');
            wrap.classList.remove('is-open');
            if (menu.isConnected) menu.remove();
          },
        };

        renderList();
        positionMenu();
        searchInp.focus();
        if (initialQuery) {
          const len = searchInp.value.length;
          try { searchInp.setSelectionRange(len, len); } catch {}
        }
      };

      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openMenu();
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          openMenu();
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          openMenu(e.key);
        }
      });

      syncDisplay();
    },

    /**
     * Reusable calendar preset + custom From/To date-range filter control.
     *
     * Renders a compact calendar trigger button that opens a 2-column preset
     * list (Today default, All dates 2nd, Yesterday, Last 2/3/7/14 days,
     * Last 1 month) plus custom From / To inputs.
     */
    dateRangeFilter({
      id = 'dt-date',
      initialFrom = '',
      initialTo = '',
      initialPreset = '',
      defaultToday = true,
      allowAll = true,
      onChange = null,
    } = {}) {
      const todayStr = UI.today();
      const hasExplicit = Boolean(initialFrom || initialTo || initialPreset === 'all');
      let fromVal = initialPreset === 'all' ? '' : (hasExplicit ? initialFrom : (defaultToday ? todayStr : ''));
      let toVal = initialPreset === 'all' ? '' : (hasExplicit ? initialTo : (defaultToday ? todayStr : ''));
      let presetVal = initialPreset || (hasExplicit ? '' : (defaultToday ? 'today' : 'all'));
      let datePop = null;
      let docCleanup = null;

      const shiftDays = (ymd, delta) => {
        const [y, m, d] = String(ymd).split('-').map(Number);
        const dt = new Date(y, m - 1, d + delta);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      };
      const shiftMonths = (ymd, delta) => {
        const [y, m, d] = String(ymd).split('-').map(Number);
        const dt = new Date(y, m - 1 + delta, d);
        return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      };
      const presets = () => {
        const t = UI.today();
        return [
          { key: 'today', label: 'Today', from: t, to: t },
          ...(allowAll ? [{ key: 'all', label: 'All dates', from: '', to: '' }] : []),
          { key: 'yesterday', label: 'Yesterday', from: shiftDays(t, -1), to: shiftDays(t, -1) },
          { key: 'last2', label: 'Last 2 days', from: shiftDays(t, -1), to: t },
          { key: 'last3', label: 'Last 3 days', from: shiftDays(t, -2), to: t },
          { key: 'last7', label: 'Last 7 days', from: shiftDays(t, -6), to: t },
          { key: 'last14', label: 'Last 14 days', from: shiftDays(t, -13), to: t },
          { key: 'last1m', label: 'Last 1 month', from: shiftMonths(t, -1), to: t },
        ];
      };
      const activePresetKey = () => {
        if (!fromVal && !toVal) return allowAll ? 'all' : '';
        if (presetVal) return presetVal;
        const match = presets().find((p) => p.key !== 'all' && p.from === fromVal && p.to === toVal);
        return match ? match.key : '';
      };
      const label = () => {
        const key = activePresetKey();
        const match = presets().find((p) => p.key === key);
        if (match) return match.label;
        if (fromVal && toVal) {
          return fromVal === toVal ? UI.date(fromVal) : `${UI.date(fromVal)} – ${UI.date(toVal)}`;
        }
        if (fromVal) return `From ${UI.date(fromVal)}`;
        if (toVal) return `Until ${UI.date(toVal)}`;
        return 'All dates';
      };

      const close = () => {
        if (datePop) { datePop.remove(); datePop = null; }
        if (docCleanup) { docCleanup(); docCleanup = null; }
        const btn = document.getElementById(`${id}-trigger`);
        if (btn) btn.setAttribute('aria-expanded', 'false');
      };

      const open = (trigger) => {
        if (!trigger) return;
        if (datePop) { close(); return; }
        document.querySelectorAll('.dt-date-pop').forEach((p) => p.remove());
        const list = presets();
        const curKey = activePresetKey();
        datePop = document.createElement('div');
        datePop.className = 'dt-date-pop';
        datePop.innerHTML = `
          <div class="dt-date-pop-row">
            <div class="dt-date-presets">
              ${list.map((p) => `
                <button type="button" class="dt-date-pill${curKey === p.key ? ' is-active' : ''}" data-preset="${p.key}">${UI.esc(p.label)}</button>
              `).join('')}
            </div>
            <div class="dt-date-custom">
              <div class="dt-date-field">
                <label for="${id}-from">From</label>
                <input type="date" id="${id}-from" value="${UI.esc(fromVal)}">
              </div>
              <div class="dt-date-field">
                <label for="${id}-to">To</label>
                <input type="date" id="${id}-to" value="${UI.esc(toVal)}">
              </div>
              <div class="dt-date-actions">
                <button type="button" class="btn teal sm" id="${id}-apply">Apply</button>
                ${(allowAll && (fromVal || toVal)) ? `<button type="button" class="btn ghost sm" id="${id}-clear">Clear</button>` : ''}
              </div>
            </div>
          </div>`;
        document.body.appendChild(datePop);
        trigger.setAttribute('aria-expanded', 'true');

        const position = () => {
          if (!datePop || !document.body.contains(trigger)) return close();
          const tr = trigger.getBoundingClientRect();
          const pr = datePop.getBoundingClientRect();
          let left = Math.min(tr.left, window.innerWidth - pr.width - 12);
          left = Math.max(12, left);
          let top = tr.bottom + 6;
          if (top + pr.height > window.innerHeight - 12 && tr.top - pr.height - 6 > 12) {
            top = tr.top - pr.height - 6;
          }
          datePop.style.left = `${Math.round(left)}px`;
          datePop.style.top = `${Math.round(top)}px`;
        };
        position();

        const apply = (nextFrom, nextTo, nextPreset = '') => {
          let f = String(nextFrom || '').trim();
          let t = String(nextTo || '').trim();
          if (f && t && f > t) { const tmp = f; f = t; t = tmp; }
          fromVal = f;
          toVal = t;
          presetVal = nextPreset;
          close();
          if (onChange) onChange(api.get());
        };

        datePop.addEventListener('click', (e) => {
          const pill = e.target.closest('[data-preset]');
          if (pill) {
            const p = list.find((x) => x.key === pill.dataset.preset);
            if (p) apply(p.from, p.to, p.key);
            return;
          }
          if (e.target.id === `${id}-apply`) {
            const f = datePop.querySelector(`#${id}-from`)?.value || '';
            const t = datePop.querySelector(`#${id}-to`)?.value || '';
            apply(f, t, (!f && !t && allowAll) ? 'all' : '');
            return;
          }
          if (e.target.id === `${id}-clear`) {
            apply('', '', 'all');
          }
        });
        datePop.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && e.target.matches('input[type="date"]')) {
            e.preventDefault();
            const f = datePop.querySelector(`#${id}-from`)?.value || '';
            const t = datePop.querySelector(`#${id}-to`)?.value || '';
            apply(f, t, (!f && !t && allowAll) ? 'all' : '');
          }
        });

        const onDocDown = (e) => {
          if (!datePop) return;
          if (datePop.contains(e.target) || trigger.contains(e.target)) return;
          close();
        };
        const onDocKey = (e) => { if (e.key === 'Escape') close(); };
        document.addEventListener('mousedown', onDocDown);
        document.addEventListener('keydown', onDocKey);
        window.addEventListener('resize', position);
        docCleanup = () => {
          document.removeEventListener('mousedown', onDocDown);
          document.removeEventListener('keydown', onDocKey);
          window.removeEventListener('resize', position);
        };
      };

      const api = {
        render(extraClass = '') {
          const filtered = Boolean(fromVal || toVal);
          return `
            <div class="dt-filter-item dt-date-wrap${filtered ? ' is-filtered' : ''}${extraClass ? ' ' + extraClass : ''}">
              <button type="button" id="${id}-trigger" class="dt-date-btn" title="Filter by Date" aria-expanded="false">
                <span class="dt-date-ico" aria-hidden="true">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
                </span>
                <span class="dt-date-label">${UI.esc(label())}</span>
                <span class="dt-date-caret" aria-hidden="true">▾</span>
              </button>
            </div>`;
        },
        bind(container) {
          if (!container || container[`_drBound_${id}`]) return;
          container[`_drBound_${id}`] = true;
          container.addEventListener('click', (e) => {
            const btn = e.target.closest(`#${id}-trigger`);
            if (!btn) return;
            e.stopPropagation();
            open(btn);
          });
        },
        get() {
          return {
            from: fromVal,
            to: toVal,
            preset: activePresetKey(),
            all: !fromVal && !toVal ? '1' : '',
            label: label(),
          };
        },
        set(from, to, preset = '') {
          fromVal = from || '';
          toVal = to || '';
          presetVal = preset;
        },
        close,
      };
      return api;
    },

    paymentFooterSummary(rows) {
      const MODES = [
        ['cash', 'Cash'],
        ['upi', 'UPI'],
        ['card', 'Card'],
        ['netbanking', 'Netbanking'],
        ['cheque', 'Cheque'],
        ['insurance', 'Insurance'],
        ['wallet', 'Wallet'],
      ];
      const seen = new Set();
      let total = 0;
      let paid = 0;
      let unpaid = 0;
      const modeSums = {};
      for (const r of (rows || [])) {
        if (!r || (r.invoice_status || r.status) === 'cancelled') continue;
        const key = r.bill_no
          ? `bill:${r.id || r.bill_no}`
          : (r.invoice_id || (r.id && r.invoice_no ? `inv:${r.id}` : (r.invoice_no ? `no:${r.invoice_no}` : null)));
        if (key) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        const net = Number(r.net || 0);
        const pd = Number(r.paid !== undefined && r.paid !== null ? r.paid : (r.paid_amount || 0));
        const bal = r.balance !== undefined && r.balance !== null ? Number(r.balance) : Math.max(0, net - pd);
        total += net;
        paid += pd;
        unpaid += Math.max(0, bal);
        const byMode = r.payments_by_mode || {};
        for (const [m, amt] of Object.entries(byMode)) {
          const k = String(m || '').toLowerCase();
          modeSums[k] = UI.round2((modeSums[k] || 0) + (Number(amt) || 0));
        }
      }
      const line1 = `<div class="dt-summary-line">`
        + `<span>Total: <b>${UI.money(UI.round2(total))}</b></span>`
        + ` · <span style="color:var(--ok)">Paid: <b>${UI.money(UI.round2(paid))}</b></span>`
        + ` · <span style="color:${unpaid > 0.009 ? 'var(--danger)' : 'var(--ink-2)'}">Unpaid: <b>${UI.money(UI.round2(unpaid))}</b></span>`
        + `</div>`;

      const modeParts = MODES.map(([key, label]) => {
        const val = UI.round2(modeSums[key] || 0);
        return `<span${val > 0 ? '' : ' class="muted"'}>${label}: <b>${UI.money(val)}</b></span>`;
      });
      for (const [key, val] of Object.entries(modeSums)) {
        if (!MODES.some(([k]) => k === key) && val > 0) {
          modeParts.push(`<span>${UI.esc(UI.titleise(key))}: <b>${UI.money(UI.round2(val))}</b></span>`);
        }
      }
      return line1 + `<div class="dt-summary-line dt-summary-modes">${modeParts.join(' · ')}</div>`;
    },

    _initSelectEnhancer() {
      if (UI._selectObserver || typeof MutationObserver === 'undefined') return;
      const run = () => {
        if (!document.body) return;
        UI.enhanceSelects(document.body);
        UI._selectObserver = new MutationObserver((mutations) => {
          for (const m of mutations) {
            for (const node of m.addedNodes) {
              if (node.nodeType === 1) UI.enhanceSelects(node);
            }
          }
        });
        UI._selectObserver.observe(document.body, { childList: true, subtree: true });
      };
      if (document.body) run();
      else document.addEventListener('DOMContentLoaded', run);
    },
  };

  UI._initSelectEnhancer();
  window.UI = UI;
  window.html = UI.tpl;
})();
