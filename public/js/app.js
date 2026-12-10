/* Application shell: authentication, navigation, hash routing. */
(function () {
  'use strict';

  const NAV = [
    /*
     * The owner's own board, and it sits first because it is the only screen
     * the owner opens before anything else. Like Screen access it carries
     * ownerOnly rather than a role list: APP.can waves an administrator
     * through every role gate, and an administrator must not see this one.
     * The whole group disappears for everybody else, so nobody is shown a
     * door they cannot open.
     */
    { group: 'Owner', items: [
      { id: 'owner',       label: "Owner's board",    icon: '◈', roles: [], ownerOnly: true },
    ]},
    { group: 'Front office', items: [
      { id: 'dashboard',   label: 'Dashboard',        icon: '▦', roles: '*', alsoStore: true },
      { id: 'queue',       label: 'Patient Queue',    icon: '⛭', roles: '*' },
      /*
       * The screen for the televisions in the two waiting rooms. It is in
       * the menu because somebody has to open it on the television once a
       * day; it shows numbers and rooms and no names, so any account may.
       */
      { id: 'display',     label: 'Waiting-room TV',  icon: '▣', roles: '*' },
      { id: 'enquiries',   label: 'Enquiries',        icon: '☏', roles: ['admin','reception','counselor','cashier'] },
      { id: 'appointments',label: 'Appointments',     icon: '▤', roles: ['admin','reception','nurse','doctor','counselor','cashier'] },
      { id: 'upcoming-appointments', label: 'Upcoming Appointment List', icon: '◷', roles: ['admin','reception','nurse','doctor','counselor','cashier'] },
      { id: 'patients',    label: 'Patients',         icon: '☺', roles: '*' },
      /*
       * Everybody in the clinic gets asked "who is this and what have we done
       * for them before", so everybody gets the box that answers it. What it
       * then shows differs by role: the clinical history travels to all of
       * them, the billing only to the desks that handle money.
       */
      { id: 'track',       label: 'Patient Track',    icon: '⌖', roles: '*' },
    ]},
    { group: 'Clinical', items: [
      { id: 'vitals',      label: 'Nurse Station',   icon: '♥', roles: ['admin','nurse','doctor'] },
      { id: 'myclinic',    label: 'My Clinic',        icon: '⌚', roles: ['admin','doctor'] },
      { id: 'consult',     label: 'Consultation',     icon: '✚', roles: ['admin','doctor'] },
      { id: 'homecare',    label: 'Homecare',         icon: '⌂', roles: ['admin','doctor','nurse','reception','lab','cashier','counselor'] },
      { id: 'lab',         label: 'Diagnostics',      icon: '⚗', roles: ['admin','lab','doctor','nurse','reception','cashier'] },
      // Not a doctor's screen. What is on the shelf they can see while
      // prescribing; the counter, its bills and its till are the pharmacist's.
      { id: 'pharmacy',    label: 'Pharmacy',         icon: '⚕', roles: ['admin','pharmacy','pharmacy_sales','nurse','reception','cashier'] },
    ]},
    { group: 'In-patient', items: [
      { id: 'ipd',         label: 'Wards & Beds',     icon: '⌸', roles: ['admin','ward','nurse','doctor','reception','cashier'] },
      /*
       * What the clinic owns and when each machine is next due. Readable by
       * everybody, because the technician at the bench has as much business
       * knowing the analyser is out of calibration as the owner does;
       * entering and editing belongs to the departments that run the kit.
       */
      /*
       * The consumables store: gloves, dressings, reagents, bin liners.
       * The nurses are on this list because they are the people who open
       * the last box, and a store only a manager can update is one that is
       * updated once a month from memory.
       */
      { id: 'consumables', label: 'Consumables Store', icon: '⧉', roles: ['store','admin','nurse'] },
      // Open to everybody to read — the technician at the bench has as much
      // business knowing an analyser is overdue as the owner does — and to
      // the store keeper, whose register it is.
      { id: 'assets',      label: 'Assets & Calibration', icon: '⚙', roles: '*', alsoStore: true },
    ]},
    { group: 'Money', items: [
      { id: 'billing',     label: 'Billing & Payments', icon: '₹', roles: ['admin','cashier','counselor'] },
      // Insurance is its own desk: plenty of patients pay for themselves, and
      // chasing a TPA is not a doctor's or a nurse's job.
      { id: 'insurance',   label: 'Insurance & TPA',    icon: '⛨', roles: ['admin','cashier','reception','counselor'] },
      // What the clinic charges for what. Management sets rates; billing desks read
      // them; laboratory staff review and update test reference ranges.
      { id: 'rates',       label: 'Services & Rates',   icon: '₨', roles: ['admin','cashier','reception','lab'] },
      /*
       * Means-testing is not a lane a patient is walked down any more. It is
       * a conversation the clinic decides to have — about a bill it is
       * looking at, or a family it knows — so it sits with the rest of what
       * management decides rather than between the front desk and the nurse.
       */
      { id: 'financial',   label: 'Financial Assistance', icon: '⚖', roles: ['admin','counselor'] },
      /*
       * The clinic's own money, as against the patients'. Entering what was
       * spent is the counter's work too; reading the whole picture is not —
       * the Overview tab is the administrator's and the counsellor's, and the
       * server refuses it to anybody else rather than merely hiding it.
       */
      { id: 'accounts',    label: 'Accounts & Expenses', icon: '∑', roles: ['admin','counselor','cashier'] },
    ]},
    { group: 'Channels & insight', items: [
      { id: 'whatsapp',    label: 'WhatsApp',         icon: '✆', roles: '*' },
      { id: 'reports',     label: 'Reports',          icon: '◔', roles: '*' },
      { id: 'workflow',    label: 'Workflow Map',     icon: '⇄', roles: '*' },
      { id: 'staff',       label: 'Staff & Doctors',  icon: '⚕', roles: ['admin'] },
      /*
       * The duty chart. Admin and the owner edit it; everybody else who has
       * to answer "when is the dentist in" can read it, which is why it
       * sits here rather than behind the staff records.
       */
      { id: 'schedule',    label: "Doctors' Timing",  icon: '⏱', roles: '*' },
      /*
       * The owner's own, and this one really is theirs alone — so it carries
       * ownerOnly rather than a role list. APP.can waves an administrator
       * through every role gate, which would have put this in their menu and
       * then refused them at the door, because the endpoint behind it is the
       * one place admin does not bypass (src/lib/auth.js, requireOwner).
       */
      /*
       * The clinic's own places. Admin and the owner only: opening a branch
       * decides how every figure in the system is attributed from that day
       * on, and posting staff decides who may sign in where.
       */
      { id: 'branches',    label: 'Branches',         icon: '⌂', roles: ['admin'] },
      { id: 'access',      label: 'Screen access',    icon: '◪', roles: [], ownerOnly: true },
      { id: 'account',     label: 'Account & System', icon: '⚙', roles: '*', alsoStore: true },
    ]},
  ];

  const APP = {
    user: null,
    clinic: {},
    route: 'dashboard',
    params: {},
    badges: {},
    views: {},

    can(roles) {
      if (!APP.user) return roles === '*';
      // Owner and admin pass every gate; see FULL_ACCESS in src/lib/auth.js,
      // which is where it is actually enforced.
      if (['owner', 'admin'].includes(APP.user.role)) return true;
      /*
       * The store keeper is the one role that is not clinical at all, so
       * "everybody" does not include them. A screen open to all staff — the
       * patient list, the queue, the reports — is a screen the server
       * refuses them anyway, and a menu full of doors that open onto an
       * error is worse than a short menu.
       */
      if (APP.user.role === 'store') return roles !== '*' && roles.includes('store');
      if (roles === '*') return true;
      return roles.includes(APP.user.role);
    },

    /** A menu item, with the two screens every account keeps. */
    canOpenItem(item) {
      if (!item) return false;
      if (item.alsoStore && APP.user && APP.user.role === 'store') return true;
      return APP.can(item.roles);
    },

    /*
     * Money is not everybody's business. These mirror the same two lists on
     * the server (src/lib/auth.js), which is where they are enforced — the
     * server sends null instead of a figure, so hiding here is only so the
     * screen does not show an empty column where a rupee sign used to be.
     *
     * seesMoney  — what was collected: takings, balances, ledgers.
     * seesPrices — what a thing costs: a rate card, a bed tariff, an MRP.
     */
    /**
     * Whether this user's nav carries a given screen at all.
     *
     * Two separate questions, and both have to say yes: does the role qualify
     * for the screen, and has the owner left it on this role's menu. The
     * first is the real gate and is enforced again on the server; the second
     * only decides what is put in front of somebody.
     */
    canOpen(route) {
      if ((APP.hiddenScreens || []).includes(route)) return false;
      const item = NAV.flatMap((g) => g.items).find((i) => i.id === route);
      if (!item) return true;
      if (item.ownerOnly) return APP.user && APP.user.role === 'owner';
      return APP.canOpenItem(item);
    },

    seesMoney() { return APP.can(['cashier', 'counselor']); },
    seesPrices() { return APP.can(['cashier', 'counselor', 'pharmacy', 'pharmacy_sales', 'ward', 'nurse', 'reception']); },

    navigate(route, params) {
      const qs = params && Object.keys(params).length
        ? '?' + new URLSearchParams(params).toString() : '';
      window.location.hash = '#/' + route + qs;
    },

    /** Register a view: { render(container, params), title, subtitle }. */
    register(id, view) { APP.views[id] = view; },

    async boot() {
      // A reset link must work whether or not anyone is signed in.
      const reset = parseHash();
      if (reset.route === 'reset' && reset.params.token) {
        return renderReset(reset.params.token);
      }
      try {
        const me = await API.get('/api/auth/me');
        APP.user = me.user;
        APP.clinic = me.clinic;
        APP.whatsappProvider = me.whatsappProvider;
        // Screens the owner has taken off this role's menu. Visibility only:
        // see src/routes/access.js for why that is not the same as access.
        APP.hiddenScreens = me.hiddenScreens || [];
        APP.branch = me.branch || null;
        APP.branches = me.branches || [];
        /*
         * The store keeper opens onto the register rather than the clinical
         * dashboard. Their day's work is the equipment and the cupboard,
         * and a dashboard of consultations and takings is a screen they
         * would have to click past every morning.
         */
        const curRoute = window.location.hash.replace(/^#\/?/, '').split('?')[0];
        if (APP.user.role === 'store' && (!curRoute || curRoute === 'login' || curRoute === 'dashboard')) {
          window.location.hash = '#/assets';
        } else if (!curRoute || curRoute === 'login') {
          window.location.hash = '#/dashboard';
        }
        renderShell();
        /*
         * Nobody works "somewhere". If this account may stand in more than
         * one branch and has not said which, it is asked before anything is
         * shown: every figure on every screen means something different
         * depending on the answer, and so does everything they are about to
         * record.
         */
        if (!APP.branch && APP.branches.length) {
          openBranchPicker({ mustChoose: true });
          return;
        }
        await router();
        refreshBadges();
        setInterval(refreshBadges, 45000);
      } catch {
        const cur = parseHash();
        if (cur.route === 'display') {
          return renderPublicDisplay(cur.params);
        }
        if (cur.route === 'reset' && cur.params.token) {
          return renderReset(cur.params.token);
        }
        if (window.location.hash !== '#/login') {
          window.location.hash = '#/login';
        }
        renderLogin();
      }
    },

    async logout() {
      try { await API.post('/api/auth/logout'); } catch { /* already gone */ }
      API.setToken(null);
      APP.user = null;
      if (window.location.hash !== '#/login') {
        window.location.hash = '#/login';
      }
      renderLogin();
    },
  };
  window.APP = APP;

  // ------------------------------------------------------------------ login
  function renderLogin() {
    if (window.UI && UI.closeAllModals) UI.closeAllModals();
    if (window.location.hash !== '#/login' && parseHash().route !== 'display' && parseHash().route !== 'reset') {
      window.location.hash = '#/login';
    }
    if (document.getElementById('login-form')) return;
    document.getElementById('root').innerHTML = `
      <div class="login-shell">
        <div class="login-hero">
          <img class="logo-full" src="/assets/logo.svg" alt="Samiha Healthcare">
          <h1>Polyclinic &amp; Diagnostics ERP</h1>
          <p>One system from the first enquiry to the patient walking out — appointments, registration,
             vitals, consultation, diagnostics, pharmacy, billing and in-patient care.</p>
          <ul>
            <li>✆ <span><b>WhatsApp booking</b> — patients book, confirm and cancel appointments in chat.</span></li>
            <li>⚖ <span><b>Financial assistance</b> — sliding-scale bands and assistance programmes built in.</span></li>
            <li>⌸ <span><b>In-patient records</b> — beds, rounds, medication charts and discharge summaries.</span></li>
          </ul>
        </div>
        <div class="login-panel">
          <div class="login-card">
            <h2>Staff sign in</h2>
            <div class="muted">Use your staff email or employee code.</div>
            <form id="login-form">
              ${UI.field({ name: 'username', label: 'Email or staff code', required: true, placeholder: 'reception@samiha.local' })}
              ${UI.password({ name: 'password', label: 'Password', required: true })}
              <div class="row-between mb" style="margin-top:-6px">
                <span></span>
                <button type="button" class="link-btn" id="forgot-link">Forgotten your password?</button>
              </div>
              <button class="btn block" type="submit">Sign in</button>
            </form>
            <div id="login-error"></div>
            ${/*
                No list of accounts here, and no password.
                A sign-in screen is the one page anybody on the internet can
                reach, and printing the staff's addresses on it hands over half
                of every account before anyone has typed anything — the half
                that cannot be changed afterwards. Who works here is for the
                administrator to see under Staff & Doctors.
              */''}
          </div>
        </div>
      </div>`;

    const form = document.getElementById('login-form');
    UI.wirePasswords(document.getElementById('root'));
    document.getElementById('forgot-link').addEventListener('click', () =>
      openForgotPassword(form.querySelector('[name=username]').value.trim()));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      btn.textContent = 'Signing in…';
      try {
        const values = UI.formValues(form);
        const res = await API.post('/api/auth/login', values);
        API.setToken(res.token);
        await APP.boot();
      } catch (err) {
        // "Invalid credentials" most often means a mistyped password, so point
        // at the eye and the reset link rather than just restating the error.
        document.getElementById('login-error').innerHTML =
          `<div class="alert danger mt"><b>${UI.esc(err.message)}</b>
             <div class="small mt">Check the spelling, and use the eye icon to see what you typed.
             Caps Lock is a common culprit.
             <button type="button" class="link-btn" id="err-forgot">Reset your password</button>.</div>
           </div>`;
        const link = document.getElementById('err-forgot');
        if (link) link.addEventListener('click', () =>
          openForgotPassword(form.querySelector('[name=username]').value.trim()));
        btn.disabled = false;
        btn.textContent = 'Sign in';
      }
    });

  }

  // ------------------------------------------------------- password recovery
  function openForgotPassword(prefill) {
    UI.modal({
      title: 'Reset your password',
      size: 'narrow',
      body: `<p class="muted">Enter your staff email or employee code. The reset link is emailed to
          the clinic's mailbox, not to you — ask the administrator for it, or have them set you a
          new password from Staff &amp; Doctors.</p>
        <form id="fp-form">
          ${UI.field({ name: 'username', label: 'Email or staff code', required: true, value: prefill || '' })}
        </form>
        <div id="fp-out"></div>`,
      footer: `<button class="btn ghost" data-act="__close">Cancel</button>
               <button class="btn" data-act="send">Send reset link</button>`,
      onMount(modal) {
        const input = modal.querySelector('[name=username]');
        if (input && !prefill) input.focus();
      },
      async onAction(act, modal) {
        if (act !== 'send') return;
        const form = modal.querySelector('#fp-form');
        if (!form.reportValidity()) return 'keep';
        const out = modal.querySelector('#fp-out');
        out.innerHTML = '<div class="loading"><span class="spinner"></span></div>';
        try {
          const res = await API.post('/api/auth/forgot-password', UI.formValues(form));
          out.innerHTML = `<div class="alert ok mt">${UI.esc(res.message)}</div>` +
            (res.devLink
              ? `<div class="alert warn"><b>Offline mode.</b> ${UI.esc(res.devNote || '')}
                   <div class="mt"><a href="${UI.esc(res.devLink)}" class="btn sm block">Open the reset link</a></div>
                 </div>`
              : '');
        } catch (err) {
          out.innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
        }
        return 'keep';
      },
    });
  }

  /**
   * The screen a reset link opens. Reachable signed out, so it lives outside
   * the normal router.
   */
  async function renderReset(token) {
    if (window.UI && UI.closeAllModals) UI.closeAllModals();
    const root = document.getElementById('root');
    root.innerHTML = `
      <div class="login-shell">
        <div class="login-hero">
          <img class="logo-full" src="/assets/logo.svg" alt="Samiha Healthcare">
          <h1>Choose a new password</h1>
          <p>Pick something you have not used elsewhere. Everyone signed in with the old
             password will be signed out.</p>
        </div>
        <div class="login-panel">
          <div class="login-card" id="reset-card"><div class="loading"><span class="spinner"></span></div></div>
        </div>
      </div>`;

    const card = document.getElementById('reset-card');
    let info;
    try {
      info = await API.get(`/api/auth/reset-password/${encodeURIComponent(token)}`);
    } catch (err) {
      card.innerHTML = `<h2>Link no longer valid</h2>
        <div class="alert danger mt">${UI.esc(err.message)}</div>
        <button class="btn block mt" id="back-login">Back to sign in</button>`;
      document.getElementById('back-login').addEventListener('click', () => {
        window.location.hash = '#/login';
        renderLogin();
      });
      return;
    }

    card.innerHTML = `
      <h2>New password</h2>
      <div class="muted mb">for <b>${UI.esc(info.name)}</b> · ${UI.esc(info.email || info.staffCode)}</div>
      <form id="reset-form">
        ${UI.password({ name: 'newPassword', label: 'New password', required: true,
          autocomplete: 'new-password', meter: true,
          hint: 'At least 8 characters, with a letter and a number.' })}
        ${UI.password({ name: 'confirm', label: 'Type it again', required: true, autocomplete: 'new-password' })}
        <button class="btn block" type="submit">Set the new password</button>
      </form>
      <div id="reset-out"></div>`;

    UI.wirePasswords(card);
    document.getElementById('reset-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = UI.formValues(e.target);
      const out = document.getElementById('reset-out');
      if (v.newPassword !== v.confirm) {
        out.innerHTML = '<div class="alert danger mt">The two passwords do not match. Use the eye icon to compare them.</div>';
        return;
      }
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const res = await API.post('/api/auth/reset-password', { token, newPassword: v.newPassword });
        out.innerHTML = `<div class="alert ok mt">${UI.esc(res.message)}</div>`;
        setTimeout(() => { window.location.hash = '#/login'; renderLogin(); }, 1600);
      } catch (err) {
        out.innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
        btn.disabled = false;
      }
    });
  }

  // ------------------------------------------------------------------ shell
  function paintBranch() {
    const chip = document.getElementById('branch-chip');
    if (!chip) return;
    const name = document.getElementById('branch-name');
    /*
     * The branch's own part of its name. A clinic names its places after
     * itself — "Samiha Healthcare, Cheranmahadevi" — and the half that
     * tells you which one you are in is the half after the comma.
     */
    const short = (b) => (b.name.includes(',') ? b.name.split(',').pop().trim() : b.name);
    name.textContent = APP.branch ? short(APP.branch) : 'Choose a branch';
    chip.title = APP.branch ? `${APP.branch.name} (${APP.branch.code}) — click to change` : 'Choose a branch';
    chip.classList.toggle('one', (APP.branches || []).length < 2);
    chip.classList.toggle('unset', !APP.branch);
  }

  /**
   * Which branch this person is standing in.
   *
   * Shown as a choice rather than a setting: the answer decides what the
   * screens show and what today's work is stamped with, and somebody who
   * has not answered it should not be looking at a dashboard yet.
   */
  function openBranchPicker({ mustChoose = false } = {}) {
    const mine = APP.branches || [];
    if (!mine.length) return;
    if (mine.length === 1 && !mustChoose && APP.branch) {
      return UI.toast(`You are at ${APP.branch.name}.`);
    }

    let answered = false;
    UI.modal({
      title: mustChoose ? 'Which branch are you working in?' : 'Branch',
      size: 'narrow',
      /*
       * There is no way past this one. Dismissing it would leave somebody
       * looking at an empty screen with no obvious way back, and the
       * question has to be answered before anything they do means anything.
       */
      onClose() {
        if (mustChoose && !answered) setTimeout(() => openBranchPicker({ mustChoose: true }), 0);
      },
      body: `${mustChoose ? `<div class="alert info">Everything you see and everything you
          record belongs to the branch you choose here. Change it any time from the top of
          the screen.</div>` : ''}
        <div class="branch-list">${mine.map((b) => `
          <button class="branch-opt ${APP.branch && APP.branch.id === b.id ? 'on' : ''}"
                  data-branch="${b.id}">
            <b>${UI.esc(b.name)}</b>
            <span class="muted small">${UI.esc(b.code)}${b.address ? ` · ${UI.esc(b.address)}` : ''}</span>
          </button>`).join('')}</div>`,
      footer: mustChoose ? '' : '<button class="btn ghost" data-act="__close">Close</button>',
      onMount(modal) {
        modal.querySelectorAll('[data-branch]').forEach((b) => b.addEventListener('click', async () => {
          try {
            const out = await API.post('/api/auth/branch', { branchId: Number(b.dataset.branch) });
            answered = true;
            APP.branch = out.branch;
            UI.closeAllModals();
            paintBranch();
            UI.ok(`You are at ${out.branch.name}.`);
            /*
             * Everything on screen was read for the other branch, so the
             * page is read again rather than left showing yesterday's
             * building.
             */
            if (mustChoose) await APP.boot();
            else await APP.reload();
          } catch (err) { UI.err(err.message); }
        }));
      },
    });
  }

  APP.openBranchPicker = openBranchPicker;

  function renderShell() {
    if (window.UI && UI.closeAllModals) UI.closeAllModals();
    document.getElementById('root').innerHTML = `
      <div class="app">
        <aside class="sidebar">
          <div class="brand">
            <div class="mark"><img src="/assets/logo-icon.svg" alt=""></div>
            <div class="brand-text"><strong>SAMIHA</strong><span>Healthcare</span></div>
          </div>
          <nav class="nav" id="nav"></nav>
          <div class="sidebar-foot">
            <div class="who">${UI.esc(APP.user.name)}</div>
            <div class="role">${UI.esc(APP.user.role)}${APP.user.departmentName ? ' · ' + UI.esc(APP.user.departmentName) : ''}</div>
            <div class="btn-row" style="margin-top:9px">
              <button id="my-account" style="flex:1">My account</button>
              <button id="logout" style="flex:1">Sign out</button>
            </div>
          </div>
        </aside>
        <div class="main">
          <header class="topbar">
            <button class="nav-toggle" id="nav-toggle" aria-label="Menu" aria-expanded="false">☰</button>
            <div class="titles">
              <h1 id="page-title">Dashboard</h1>
              <div class="sub" id="page-sub"></div>
            </div>
            <div class="spacer"></div>
            <!-- Which branch this screen is showing, and the way to change it.
                 Kept beside the page title rather than buried in a settings
                 screen: it decides what every figure on the page means. -->
            <button class="branch-chip" id="branch-chip" title="Branch">
              <span class="ico">⌂</span><span id="branch-name">—</span>
            </button>
            <div id="page-actions" class="btn-row"></div>
            <button class="bell" id="downloads" title="Download this department's data"
                    aria-label="Download data" hidden><span class="ico">⤓</span></button>
            <button class="bell" id="bell" title="Alerts" aria-label="Alerts">
              <span class="ico">🔔</span><span class="dot" id="bell-count" hidden></span>
            </button>
          </header>
          <div class="content" id="view"><div class="loading"><span class="spinner"></span></div></div>
        </div>
      </div>
      <div class="nav-backdrop" id="nav-backdrop"></div>`;

    renderNav();
    paintBranch();
    document.getElementById('branch-chip').addEventListener('click', openBranchPicker);
    document.getElementById('logout').addEventListener('click', APP.logout);
    document.getElementById('my-account').addEventListener('click', () => APP.navigate('account'));
    document.getElementById('bell').addEventListener('click', openAlerts);
    wireDownloads();
    startAlertPolling();

    // On a phone the navigation is a drawer; on a desktop the button is hidden
    // and this never fires.
    const toggle = document.getElementById('nav-toggle');
    const setDrawer = (open) => {
      document.body.classList.toggle('nav-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };
    toggle.addEventListener('click', () => setDrawer(!document.body.classList.contains('nav-open')));
    document.getElementById('nav-backdrop').addEventListener('click', () => setDrawer(false));
    // Choosing a destination is the end of navigating, so the drawer closes.
    document.getElementById('nav').addEventListener('click', (e) => {
      if (e.target.closest('a')) setDrawer(false);
    });
    window.addEventListener('hashchange', () => setDrawer(false));
  }

  // ----------------------------------------------------------------- alerts
  /**
   * The bell. A doctor who is not at the clinic still needs to know that the
   * front desk has just booked someone into their list, so the badge polls
   * quietly and the panel is one tap from anywhere in the ERP.
   */
  let alertTimer = null;

  function startAlertPolling() {
    clearInterval(alertTimer);
    refreshAlertCount();
    alertTimer = setInterval(refreshAlertCount, 60000);
    // Coming back to the tab is the moment people look, so refresh then too.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshAlertCount();
    });
  }

  async function refreshAlertCount() {
    if (!APP.user) return;
    try {
      const { unread } = await API.get('/api/me/notifications/count');
      const dot = document.getElementById('bell-count');
      if (!dot) return;
      dot.textContent = unread > 99 ? '99+' : String(unread);
      dot.hidden = !unread;
      document.getElementById('bell').classList.toggle('has-unread', !!unread);
    } catch { /* a failed poll is not worth a toast */ }
  }
  APP.refreshAlerts = refreshAlertCount;

  async function openAlerts() {
    const data = await API.get('/api/me/notifications?limit=30');
    const body = data.rows.length ? data.rows.map((n) => `
      <button type="button" class="alert-row${n.read_at ? '' : ' unread'}" data-alert="${n.id}"
              data-route="${UI.esc(n.route || '')}">
        <span class="alert-text">
          <b>${UI.esc(n.title)}</b>
          <span class="muted small">${UI.esc(n.body || '')}</span>
          <span class="muted small">${UI.esc(UI.dateTime(n.created_at))}</span>
        </span>
        ${n.read_at ? '' : '<span class="unread-dot" aria-label="unread"></span>'}
      </button>`).join('')
      : UI.empty('Nothing has come in yet. Bookings made for you will appear here.', '🔔');

    UI.modal({
      title: 'Alerts',
      size: 'narrow',
      body: `<div class="alert-list">${body}</div>`,
      footer: `${data.unread ? '<button class="btn ghost" data-act="all">Mark all read</button>' : ''}
               <button class="btn" data-act="__close">Close</button>`,
      onMount(modal) {
        modal.querySelectorAll('[data-alert]').forEach((b) => b.addEventListener('click', async () => {
          await API.post(`/api/me/notifications/${b.dataset.alert}/read`, {});
          refreshAlertCount();
          const route = b.dataset.route;
          UI.closeAllModals();
          if (route) window.location.hash = route.replace(/^#/, '#');
        }));
      },
      async onAction(act) {
        if (act !== 'all') return;
        await API.post('/api/me/notifications/read-all', {});
        refreshAlertCount();
        UI.ok('All alerts marked read.');
      },
    });
  }

  function renderNav() {
    document.getElementById('nav').innerHTML = NAV.map((g) => {
      // canOpen, not can: the menu also drops whatever the owner has hidden.
      const items = g.items.filter((i) => APP.canOpen(i.id));
      if (!items.length) return '';
      return `<div class="nav-group"><h5>${UI.esc(g.group)}</h5>` + items.map((i) =>
        `<a href="#/${i.id}" data-nav="${i.id}"><span class="ico">${i.icon}</span>${UI.esc(i.label)}` +
        `<span class="pill" data-badge="${i.id}" hidden></span></a>`).join('') + '</div>';
    }).join('');
    highlightNav();
  }

  function highlightNav() {
    document.querySelectorAll('[data-nav]').forEach((a) => {
      a.classList.toggle('active', a.dataset.nav === APP.route);
    });
  }

  /** Live counters shown on the sidebar so staff see work arriving. */
  async function refreshBadges() {
    if (!APP.user) return;
    try {
      const d = await API.get('/api/reports/dashboard');
      const set = (id, n) => {
        const el = document.querySelector(`[data-badge="${id}"]`);
        if (!el) return;
        el.hidden = !n;
        el.textContent = n > 99 ? '99+' : n;
      };
      set('queue', d.opd.in_progress || 0);
      set('enquiries', d.enquiries.open || 0);
      set('lab', d.lab.pending || 0);
      set('financial', (d.financialScreening.waiting || 0) + (d.financialScreening.docs_pending || 0));
      set('pharmacy', d.pharmacy.lowStockCount || 0);
      set('insurance', d.insurance ? (d.insurance.actionable || 0) : 0);
      APP.badges = d;
    } catch { /* the dashboard is best-effort */ }
  }
  APP.refreshBadges = refreshBadges;

  // ----------------------------------------------------------------- router
  function parseHash() {
    const raw = window.location.hash.replace(/^#\/?/, '') || 'dashboard';
    const [path, query] = raw.split('?');
    const params = {};
    new URLSearchParams(query || '').forEach((v, k) => { params[k] = v; });
    return { route: path || 'dashboard', params };
  }

  async function renderPublicDisplay(params) {
    if (window.UI && UI.closeAllModals) UI.closeAllModals();
    APP.route = 'display';
    APP.params = params || {};
    const root = document.getElementById('root');
    root.innerHTML = `
      <div class="tv-public-shell" style="min-height:100vh;background:#061b24;padding:12px;box-sizing:border-box;">
        <div style="display:flex;justify-content:flex-end;margin-bottom:8px;" class="no-print">
          <div id="page-actions" class="btn-row"></div>
        </div>
        <div id="view"></div>
      </div>`;
    const view = APP.views['display'];
    if (view && view.render) {
      const container = document.getElementById('view');
      container.innerHTML = UI.loading();
      await view.render(container, params || {});
    }
  }

  async function router() {
    const { route, params } = parseHash();
    if (!APP.user) {
      if (route === 'display') return renderPublicDisplay(params);
      if (route === 'reset' && params.token) return renderReset(params.token);
      if (window.location.hash !== '#/login') {
        window.location.hash = '#/login';
      }
      renderLogin();
      return;
    }
    // Any dialog belongs to the page it was opened from — including when the
    // hash changes through the browser's back button rather than APP.navigate.
    if (window.UI && UI.closeAllModals) UI.closeAllModals();
    const view = APP.views[route];

    if (!view) {
      APP.route = 'dashboard';
      window.location.hash = '#/dashboard';
      return;
    }

    const navItem = NAV.flatMap((g) => g.items).find((i) => i.id === route);
    if (navItem && navItem.ownerOnly && (!APP.user || APP.user.role !== 'owner')) {
      document.getElementById('view').innerHTML =
        `<div class="alert danger">${UI.esc(navItem.label)} is the owner's alone.
           The server refuses it to every other role, including an
           administrator, so there is nothing to be let into here.</div>`;
      return;
    }
    if (navItem && !navItem.ownerOnly && !APP.canOpenItem(navItem)) {
      document.getElementById('view').innerHTML =
        `<div class="alert danger">Your role (<b>${UI.esc(APP.user.role)}</b>) does not have access to ${UI.esc(navItem.label)}.</div>`;
      return;
    }
    // A screen the owner has taken off this role's menu is not reachable by
    // typing its address either. The role still qualifies for it — this is a
    // decision about the menu, so it says so rather than crying forbidden.
    if (navItem && (APP.hiddenScreens || []).includes(route)) {
      document.getElementById('view').innerHTML =
        `<div class="alert info">${UI.esc(navItem.label)} has been taken off the menu for
          <b>${UI.esc(APP.user.role)}</b>. Ask the owner if you need it back.</div>`;
      return;
    }

    APP.route = route;
    APP.params = params;
    highlightNav();

    document.getElementById('page-title').textContent = view.title || UI.titleise(route);
    document.getElementById('page-sub').textContent = view.subtitle || '';
    document.getElementById('page-actions').innerHTML = '';

    const container = document.getElementById('view');
    container.innerHTML = UI.loading();
    try {
      await view.render(container, params);
    } catch (err) {
      container.innerHTML = `<div class="alert danger"><b>Could not load this page.</b><br>${UI.esc(err.message)}</div>`;
    }
  }
  APP.reload = router;

  /**
   * Downloading the department's own data.
   *
   * In the top bar rather than on one screen, because it belongs to the person
   * rather than to the page they happen to be on — and the pharmacist wanting
   * their stock in a spreadsheet should not have to work out which of eleven
   * tabs hides the button. Hidden entirely for anyone with nothing to
   * download, which is nobody at present but will be the day a role is added.
   */
  async function wireDownloads() {
    const btn = document.getElementById('downloads');
    if (!btn) return;
    let menu;
    try { menu = await API.get('/api/exports'); } catch { return; }
    if (!menu.departments.length && !menu.full) return;
    btn.hidden = false;

    btn.addEventListener('click', () => {
      const book = (href, label, note) => `<a class="btn ghost block mb" href="${href}"
          style="justify-content:space-between" download>
          <span><b>${UI.esc(label)}</b><div class="muted small">${UI.esc(note)}</div></span>
          <span>⤓ Excel</span></a>`;

      UI.modal({
        title: 'Download data',
        size: 'narrow',
        body: `<div class="alert info">A workbook of what this department holds, as it stands now.
            It opens in Excel; it is not the backup the clinic is restored from.</div>
          ${menu.departments.map((d) => book(
            `/api/exports/${d.key}.xlsx`, d.label, `${d.sheets} sheet(s)`)).join('')}
          ${menu.full ? `<h4 class="mt">Administrator</h4>
            ${book('/api/exports/full/backup.xlsx', 'The whole clinic',
              'Every department, plus staff and the audit log')}
            <div class="muted small">A copy of this is written automatically once a week and kept
              with the backups under Account &amp; System.</div>` : ''}`,
        footer: '<button class="btn ghost" data-act="__close">Close</button>',
      });
    });
  }

  /** Set the buttons in the top bar for the current view. */
  APP.actions = function (buttons) {
    const host = document.getElementById('page-actions');
    if (!host) return;
    host.innerHTML = buttons.map((b) =>
      `<button class="btn ${b.kind || 'ghost'} ${b.size || ''}" data-action="${UI.esc(b.id)}">${UI.esc(b.label)}</button>`).join('');
    host.querySelectorAll('[data-action]').forEach((btn) => {
      const def = buttons.find((b) => b.id === btn.dataset.action);
      btn.addEventListener('click', () => def.onClick(btn));
    });
  };

  APP.setSubtitle = function (text) {
    const el = document.getElementById('page-sub');
    if (el) el.textContent = text;
  };

  window.addEventListener('hashchange', () => {
    const { route, params } = parseHash();
    if (route === 'reset' && params.token) return renderReset(params.token);
    router();
  });
  window.addEventListener('samiha:unauthorised', () => {
    const cur = parseHash();
    if (cur.route === 'display') return renderPublicDisplay(cur.params);
    if (cur.route === 'reset' && cur.params.token) return renderReset(cur.params.token);
    API.setToken(null);
    APP.user = null;
    if (window.location.hash !== '#/login') {
      window.location.hash = '#/login';
    }
    renderLogin();
  });
  document.addEventListener('DOMContentLoaded', APP.boot);
  if (document.readyState !== 'loading') APP.boot();
})();
