/* WhatsApp desk: live conversations, the booking simulator, and the outbox. */
(function () {
  'use strict';

  const QUICK = ['Hi', 'MENU', '1', '2', '3', '4', '5', '6', '7', 'YES', 'NO', 'BOOK'];

  APP.register('whatsapp', {
    title: 'WhatsApp',
    subtitle: 'Patient conversations, appointment bot and outbox',

    async render(el) {
      const provider = APP.whatsappProvider;
      const isAdmin = APP.can(['admin']);
      const waSettings = await API.get('/api/whatsapp/settings').catch(() => ({ campBookingEnabled: false }));
      let campEnabled = Boolean(waSettings && waSettings.campBookingEnabled);

      el.innerHTML = `
        ${provider === 'mock' ? `<div class="alert info">
          <b>Simulator mode.</b> No messages leave this machine — the bot below is exactly the one the
          Meta Cloud API webhook drives. Set <code>WHATSAPP_PROVIDER=meta</code> with your token and
          phone-number ID in <code>.env</code> to go live.</div>`
          : '<div class="alert ok"><b>Live.</b> Connected to the Meta WhatsApp Cloud API.</div>'}

        <div class="card mb" style="padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <div>
            <b>Health Camp Booking (WhatsApp)</b>
            <span class="muted small" style="margin-left:8px" id="wa-camp-desc">
              ${campEnabled
                ? 'Enabled — main menu shows <b>Book for Camp</b> button and moves <b>My Appointments</b> to option <b>6</b>.'
                : 'Disabled — using the standard main menu with <b>My Appointments</b> button.'}
            </span>
          </div>
          ${isAdmin
            ? `<label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-weight:600">
                 <input type="checkbox" id="wa-camp-toggle"${campEnabled ? ' checked' : ''}>
                 <span id="wa-camp-state">${campEnabled ? 'Enabled' : 'Disabled'}</span>
               </label>`
            : UI.badge(campEnabled ? 'Enabled' : 'Disabled', campEnabled ? 'ok' : '')}
        </div>

        <div class="tabs" id="wa-tabs">
          <button class="active" data-tab="chat">Conversations</button>
          <button data-tab="sessions">Live bookings in progress</button>
          <button data-tab="outbox">Outbox</button>
          <button data-tab="guide">Setup guide</button>
        </div>
        <div id="wa-body"></div>`;

      const toggle = el.querySelector('#wa-camp-toggle');
      if (toggle) {
        toggle.addEventListener('change', async () => {
          toggle.disabled = true;
          try {
            const res = await API.patch('/api/whatsapp/settings', { campBookingEnabled: toggle.checked });
            campEnabled = Boolean(res.campBookingEnabled);
            toggle.checked = campEnabled;
            el.querySelector('#wa-camp-state').textContent = campEnabled ? 'Enabled' : 'Disabled';
            el.querySelector('#wa-camp-desc').innerHTML = campEnabled
              ? 'Enabled — main menu shows <b>Book for Camp</b> button and moves <b>My Appointments</b> to option <b>6</b>.'
              : 'Disabled — using the standard main menu with <b>My Appointments</b> button.';
            UI.ok(`WhatsApp Health Camp booking ${campEnabled ? 'enabled' : 'disabled'}.`);
          } catch (err) {
            toggle.checked = campEnabled;
            UI.err(err.message);
          } finally {
            toggle.disabled = false;
          }
        });
      }

      const body = el.querySelector('#wa-body');
      const tabs = { chat: chatTab, sessions: sessionsTab, outbox: outboxTab, guide: guideTab };

      el.querySelectorAll('#wa-tabs button').forEach((b) => b.addEventListener('click', () => {
        el.querySelectorAll('#wa-tabs button').forEach((x) => x.classList.toggle('active', x === b));
        tabs[b.dataset.tab](body);
      }));
      await chatTab(body);
    },
  });

  // ------------------------------------------------------------ conversations
  async function chatTab(body) {
    body.innerHTML = `<div class="card"><div class="card-body tight">
      <div class="wa-shell">
        <div class="wa-list" id="wa-list">${UI.loading()}</div>
        <div class="wa-thread">
          <div class="wa-msgs" id="wa-msgs">
            ${UI.empty('Pick a conversation, or start a new one below.', '💬')}
          </div>
          <div id="wa-owner"></div>
          <div class="wa-quick" id="wa-quick"></div>
          <form class="wa-compose" id="wa-form">
            <input type="tel" id="wa-num" placeholder="Patient number, e.g. 919876500001" style="max-width:210px">
            <input type="text" id="wa-text" placeholder="Type as the patient…" autocomplete="off">
            <button class="btn" type="submit">Send</button>
          </form>
        </div>
      </div></div></div>
      <div class="muted small mt">This panel plays the <b>patient's</b> side of the chat so you can walk the whole
        booking flow. Type <code>Hi</code> to see the menu.</div>`;

    const numInput = body.querySelector('#wa-num');
    const textInput = body.querySelector('#wa-text');

    body.querySelector('#wa-quick').innerHTML = QUICK.map((q) =>
      `<button type="button" data-q="${UI.esc(q)}">${UI.esc(q)}</button>`).join('');
    body.querySelectorAll('#wa-quick button').forEach((b) => b.addEventListener('click', () => {
      textInput.value = b.dataset.q;
      body.querySelector('#wa-form').requestSubmit();
    }));

    /**
     * Who is answering this chat. Taking it over silences the bot so the two
     * do not talk over each other.
     */
    const drawOwner = (number, session) => {
      const host = body.querySelector('#wa-owner');
      if (!number) return void (host.innerHTML = '');
      const onAgent = session && session.state === 'agent';
      host.innerHTML = `<div class="row-between small" style="padding:8px 12px;border-top:1px solid var(--line)">
        <span>${onAgent
          ? '🙋 <b>Our team is answering</b> — the bot is quiet on this number.'
          : '🤖 The bot is answering this chat.'}</span>
        <button class="btn ghost sm" id="wa-own">${onAgent ? 'Hand back to the bot' : 'Take over'}</button>
      </div>`;
      host.querySelector('#wa-own').addEventListener('click', async () => {
        await API.post(`/api/whatsapp/conversations/${number}/${onAgent ? 'release' : 'takeover'}`, {});
        UI.ok(onAgent ? 'Handed back to the bot.' : 'You are answering this chat now.');
        const conv = await API.get(`/api/whatsapp/conversations/${number}`);
        drawOwner(number, conv.session);
        loadList(number);
      });
    };

    const renderInteractive = (msg) => {
      if (msg.direction !== 'out' || !msg.payload) return '';
      let p = null;
      try { p = typeof msg.payload === 'string' ? JSON.parse(msg.payload) : msg.payload; } catch {}
      if (!p) return '';

      if (p.type === 'button' && Array.isArray(p.action?.buttons)) {
        return `<div class="wa-interactive-btns">` +
          p.action.buttons.map((b) =>
            `<button type="button" class="wa-btn-reply" data-btn-id="${UI.esc(b.reply.id)}" data-btn-title="${UI.esc(b.reply.title)}">${UI.esc(b.reply.title)}</button>`
          ).join('') + `</div>`;
      }

      if (p.type === 'list' && Array.isArray(p.action?.sections)) {
        const rows = p.action.sections.flatMap((s) => s.rows || []);
        return `<div class="wa-interactive-list-box">` +
          `<div class="wa-list-cta">📋 ${UI.esc(p.action.button || 'Select Option')}</div>` +
          rows.map((r) =>
            `<button type="button" class="wa-list-item-btn" data-btn-id="${UI.esc(r.id)}" data-btn-title="${UI.esc(r.title)}">
              <div class="row-title"><b>${UI.esc(r.title)}</b></div>
              ${r.description ? `<div class="row-desc">${UI.esc(r.description)}</div>` : ''}
            </button>`
          ).join('') + `</div>`;
      }
      return '';
    };

    const drawThread = (messages) => {
      const host = body.querySelector('#wa-msgs');
      host.innerHTML = messages.length ? messages.map((m) =>
        `<div class="wa-msg ${m.direction === 'in' ? 'in' : 'out'}">
          ${UI.waText(m.body)}
          ${renderInteractive(m)}
          <span class="t">${UI.esc(UI.time(m.created_at))}${m.direction === 'out' ? ' ✓' : ''}</span>
        </div>`).join('')
        : UI.empty('No messages yet — say hello.', '💬');

      host.querySelectorAll('.wa-btn-reply, .wa-list-item-btn').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.preventDefault();
          const from = numInput.value.trim();
          if (!from) return UI.err('Select or enter the patient number first.');
          const btnId = btn.dataset.btnId;
          const btnTitle = btn.dataset.btnTitle;
          try {
            await API.post('/api/whatsapp/simulate', {
              from,
              text: btnTitle || btnId,
              interactiveId: btnId,
              interactiveTitle: btnTitle,
            });
            const fresh = await API.get(`/api/whatsapp/conversations/${from}`);
            drawThread(fresh.messages);
            drawOwner(from, fresh.session);
            loadList(from);
            APP.refreshBadges();
          } catch (err) {
            UI.err(err.message);
          }
        });
      });

      host.scrollTop = host.scrollHeight;
    };

    const loadList = async (active) => {
      const [list, sessions] = await Promise.all([
        API.get('/api/whatsapp/conversations'),
        API.get('/api/whatsapp/sessions').catch(() => []),
      ]);
      const stateOf = (num) => (sessions.find((s) => s.wa_number === num) || {}).state;
      body.querySelector('#wa-list').innerHTML = list.length ? list.map((c) => {
        const st = stateOf(c.wa_number);
        return `<div class="item ${c.wa_number === active ? 'active' : ''}" data-num="${UI.esc(c.wa_number)}">
          <b>${UI.esc(c.patient_name || c.wa_number)}</b>
          <span>${UI.esc(c.wa_number)} · ${UI.esc(c.messages)} msg · ${UI.esc(UI.ago(c.last_at))}</span>
          ${st === 'agent' ? '<span>' + UI.badge('With our team', 'orange') + '</span>'
            : st ? '<span>' + UI.badge(UI.titleise(st), 'teal') + '</span>' : ''}
        </div>`;
      }).join('') : '<div class="empty small">No conversations yet.</div>';
      body.querySelectorAll('#wa-list .item').forEach((i) => i.addEventListener('click', async () => {
        numInput.value = i.dataset.num;
        const conv = await API.get(`/api/whatsapp/conversations/${i.dataset.num}`);
        drawThread(conv.messages);
        drawOwner(i.dataset.num, conv.session);
        loadList(i.dataset.num);
      }));
    };

    body.querySelector('#wa-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const from = numInput.value.trim();
      const text = textInput.value.trim();
      if (!from) return UI.err('Enter the patient number first.');
      if (!text) return;
      textInput.value = '';
      try {
        const conv = await API.get(`/api/whatsapp/conversations/${from}`).catch(() => ({}));
        if (conv.session && conv.session.state === 'agent') {
          // A person owns this chat, so type as the clinic rather than the patient.
          await API.post('/api/whatsapp/send', { to: from, body: text });
        } else {
          await API.post('/api/whatsapp/simulate', { from, text });
        }
        const fresh = await API.get(`/api/whatsapp/conversations/${from}`);
        drawThread(fresh.messages);
        drawOwner(from, fresh.session);
        loadList(from);
        APP.refreshBadges();
      } catch (err) { UI.err(err.message); }
    });

    drawOwner(null);
    await loadList();
  }

  // ------------------------------------------------------------- live sessions
  async function sessionsTab(body) {
    const rows = await API.get('/api/whatsapp/sessions');
    body.innerHTML = `<div class="card">
      <div class="card-head"><h3>Bookings in progress</h3>
        <span class="muted small">Patients part-way through the bot conversation</span></div>
      <div class="card-body tight" id="s-list"></div></div>`;
    const host = body.querySelector('#s-list');
    host.innerHTML = UI.table([
      { label: 'Number', render: (s) => `<code>${UI.esc(s.wa_number)}</code>` },
      { label: 'Patient', render: (s) => UI.esc(s.patient_name || 'Not registered') },
      { label: 'Step', render: (s) => s.state === 'agent'
        ? UI.badge('With our team', 'orange') : UI.badge(UI.titleise(s.state), 'teal') },
      { label: 'Last message', render: (s) => UI.esc(UI.ago(s.last_message_at)) },
      { label: 'Idle', render: (s) => s.idle_minutes > 25
        ? `<b style="color:var(--danger)">${UI.esc(s.idle_minutes)} min</b>` : `${UI.esc(s.idle_minutes)} min` },
      { label: '', render: (s) => `<button class="btn ghost sm" data-reset="${UI.esc(s.wa_number)}">Reset to menu</button>` },
    ], rows, { emptyText: 'No conversation is mid-booking right now.', exportName: 'whatsapp-sessions' });
    if (!host._waResetBound) {
      host._waResetBound = true;
      host.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-reset]');
        if (!b) return;
        await API.post(`/api/whatsapp/conversations/${b.dataset.reset}/reset`);
        UI.ok('Conversation reset to the main menu.');
        sessionsTab(body);
      });
    }
  }

  // -------------------------------------------------------------------- outbox
  async function outboxTab(body) {
    const rows = await API.get('/api/whatsapp/outbox');
    const counts = rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {});
    body.innerHTML = `
      <div class="grid c3 mb">
        <div class="stat ok"><div class="label">Sent</div><div class="value">${UI.num(counts.sent || 0)}</div></div>
        <div class="stat orange"><div class="label">Queued</div><div class="value">${UI.num(counts.queued || 0)}</div>
          <div class="foot">Includes scheduled reminders</div></div>
        <div class="stat crimson"><div class="label">Failed</div><div class="value">${UI.num(counts.failed || 0)}</div></div>
      </div>
      <div class="card"><div class="card-head"><h3>Outbound messages</h3>
        <button class="btn ghost sm" id="dispatch">Send queued now</button></div>
        <div class="card-body tight" id="o-list"></div></div>`;

    body.querySelector('#dispatch').addEventListener('click', async () => {
      const r = await API.post('/api/whatsapp/outbox/dispatch');
      UI.ok(`${r.sent} sent, ${r.failed} failed.`);
      outboxTab(body);
    });

    const host = body.querySelector('#o-list');
    host.innerHTML = UI.table([
      { label: 'To', render: (r) => `<code>${UI.esc(r.to_addr)}</code>` },
      { label: 'Template', render: (r) => UI.badge(UI.titleise(r.template || 'custom'), 'teal') },
      { label: 'Message', render: (r) => `<div class="small">${UI.esc((r.body || '').slice(0, 90))}…</div>` },
      { label: 'Scheduled', render: (r) => UI.esc(UI.dateTime(r.scheduled_at)) },
      { label: 'Status', render: (r) => UI.statusBadge(r.status) +
        (r.error ? `<div class="muted small">${UI.esc(r.error)}</div>` : '') },
      { label: '', render: (r) => r.status === 'failed'
        ? `<button class="btn ghost sm" data-retry="${r.id}">Retry</button>` : '' },
    ], rows, { emptyText: 'Nothing in the outbox.', exportName: 'whatsapp-outbox' });
    if (!host._waRetryBound) {
      host._waRetryBound = true;
      host.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-retry]');
        if (!b) return;
        await API.post(`/api/whatsapp/outbox/${b.dataset.retry}/retry`);
        UI.ok('Retried.');
        outboxTab(body);
      });
    }
  }

  // --------------------------------------------------------------- setup guide
  function guideTab(body) {
    body.innerHTML = `<div class="card"><div class="card-body">
      <h3 class="mb">Connecting a real WhatsApp number</h3>
      <p>The ERP speaks the <b>Meta WhatsApp Cloud API</b>. Everything below is free to set up; you pay Meta
         per conversation once you are live.</p>

      <fieldset><legend>1 · Create the app</legend>
        <ol>
          <li>Create a Meta Business account and a <b>Business</b> app at <code>developers.facebook.com</code>.</li>
          <li>Add the <b>WhatsApp</b> product and register the clinic's phone number.</li>
          <li>Copy the <b>Phone number ID</b> and generate a permanent <b>System user access token</b>.</li>
        </ol>
      </fieldset>

      <fieldset><legend>2 · Point the webhook here</legend>
        <p>Callback URL: <code>https://your-domain/api/whatsapp/webhook</code></p>
        <p>Verify token: whatever you set as <code>WHATSAPP_VERIFY_TOKEN</code>.</p>
        <p>Subscribe to the <code>messages</code> field. Meta calls the URL with a challenge — the ERP answers it
           automatically.</p>
      </fieldset>

      <fieldset><legend>3 · Set the environment</legend>
        <pre class="mono small" style="background:var(--line-2);padding:12px;border-radius:8px;overflow-x:auto">WHATSAPP_PROVIDER=meta
WHATSAPP_TOKEN=EAAG...your-permanent-token
WHATSAPP_PHONE_NUMBER_ID=123456789012345
WHATSAPP_VERIFY_TOKEN=samiha-verify-token</pre>
        <p class="muted small">Restart the server. The banner at the top of this page will turn green.</p>
      </fieldset>

      <fieldset><legend>4 · The bill template, for sending a bill after the day it was raised</legend>
        <p>WhatsApp lets a business write freely to a patient only for <b>24 hours after that
           patient's own last message</b>. Somebody paying at the counter has usually never messaged
           the clinic, so a bill sent to them is refused — unless it goes under a
           <b>template Meta has approved</b>. The ERP tries the ordinary way first, because inside
           the window it is free and reads better, and falls back to the template only when it has to.</p>

        <p>Create it in <b>Meta Business Manager → WhatsApp Manager → Message templates</b>:</p>
        <table class="plain small"><tbody>
          <tr><td><b>Name</b></td><td><code>samiha_bill</code> — lower case and underscores only</td></tr>
          <tr><td><b>Category</b></td><td><b>Utility</b>. A bill is a transaction, not marketing;
            submitted as marketing it will be rejected, and it costs more.</td></tr>
          <tr><td><b>Language</b></td><td>English — note whether Meta files it as <code>en</code>
            or <code>en_US</code>, and set <code>WHATSAPP_TEMPLATE_LANG</code> to match</td></tr>
          <tr><td><b>Header</b></td><td><b>Document</b>. This is the part that carries the PDF;
            a template without it cannot send a bill at all.</td></tr>
          <tr><td><b>Body</b></td><td class="mono">Hello {{1}}, here is your bill {{2}} from
            SAMIHA Polyclinic &amp; Diagnostics. Total {{3}}. {{4}}. Thank you for visiting us.</td></tr>
          <tr><td><b>Footer</b></td><td>Optional — e.g. <i>Please keep this bill for your records.</i></td></tr>
        </tbody></table>

        <p class="muted small">Meta asks for a sample when you submit: give it
          <i>Ayesha Begum</i>, <i>INV261100001</i>, <i>₹500.00</i>, <i>Balance to pay: ₹500.00</i>.
          Approval usually takes a few minutes and sometimes a day.</p>

        <p>Then set, and restart:</p>
        <pre class="mono small" style="background:var(--line-2);padding:12px;border-radius:8px;overflow-x:auto">WHATSAPP_BILL_TEMPLATE=samiha_bill
WHATSAPP_TEMPLATE_LANG=en
WHATSAPP_WABA_ID=123456789012345</pre>
        <p class="muted small">The four values the ERP fills in are set by
          <code>WHATSAPP_BILL_TEMPLATE_BODY</code>, which defaults to
          <code>{patient}|{billNo}|{total}|{balance}</code>. If your approved wording has three
          variables rather than four, drop one from that list — <code>{clinic}</code> and
          <code>{date}</code> are available too. Nothing needs changing in the code.</p>

        <div class="mt"><button class="btn ghost sm" id="wa-tpl-check">Check the template with Meta</button></div>
        <div id="wa-tpl-out" class="mt"></div>
      </fieldset>

      <fieldset><legend>What the patient can do in chat</legend>
        <div class="grid c2">
          <div>
            <p><b>Book an appointment</b> — department → doctor → day → time → reason → confirm.
               A confirmed appointment, a token number and an enquiry record are all created.</p>
            <p><b>Book for Camp</b> — collects name, mobile number, service (General Medicine / Gynecology) and optional notes, then saves a Health Camp enquiry.</p>
            <p><b>My appointments</b> — lists upcoming bookings with reference numbers (option 6).</p>
            <p><b>Cancel</b> — <code>CANCEL APT2509001</code> from any point in the conversation.</p>
            <p><b>Confirm</b> — <code>CONFIRM APT2509001</code>, usually in reply to the reminder.</p>
          </div>
          <div>
            <p><b>Report status</b> — where their diagnostics have reached.</p>
            <p><b>Refill request</b> — logs an enquiry for the pharmacist.</p>
            <p><b>Clinic timings</b> — OPD, diagnostics and pharmacy hours.</p>
            <p><b>Talk to our team</b> — hands the chat to a person; the bot then stays quiet
               until it is handed back.</p>
            <p><b>Feedback or complaint</b> — captured as an enquiry, complaints flagged for follow-up.</p>
          </div>
        </div>
      </fieldset>

      <fieldset><legend>What the clinic sends automatically</legend>
        <p>Appointment confirmation · reminder the evening before · cancellation · check-in with token ·
           diagnostic report ready · pharmacy ready · payment receipt · payment-plan schedule · visit summary ·
           admission confirmation · discharge summary · financial-assistance outcome.</p>
        <p class="muted small">All of them are queued in the outbox and retried if a send fails.</p>
      </fieldset>
    </div></div>`;

    /*
     * Whether the template is actually usable can only be answered by Meta:
     * it is written and approved over there. Rather than leave the clinic
     * guessing — and finding out at a counter with a patient waiting — the
     * guide asks.
     */
    const out = body.querySelector('#wa-tpl-out');
    body.querySelector('#wa-tpl-check').addEventListener('click', async (e) => {
      e.target.disabled = true;
      out.innerHTML = UI.loading();
      try {
        const r = await API.get('/api/whatsapp/templates');
        const rows = r.templates.length
          ? `<table class="plain small mt"><thead><tr><th>Template</th><th>Status</th>
               <th>Language</th><th>Document header</th><th>Variables</th></tr></thead><tbody>
               ${r.templates.map((t) => `<tr>
                 <td class="mono">${UI.esc(t.name)}</td>
                 <td>${UI.badge(UI.titleise(t.status), t.status === 'APPROVED' ? 'ok' : 'warn')}</td>
                 <td>${UI.esc(t.language)}</td>
                 <td>${t.hasDocumentHeader ? 'yes' : '—'}</td>
                 <td>${t.variables}</td></tr>`).join('')}
             </tbody></table>`
          : '';
        out.innerHTML = (r.ready
          ? `<div class="alert ok"><b>Ready.</b> Bills can be sent to a patient who has not
               written to the clinic, under <code>${UI.esc(r.configured.name)}</code>.</div>`
          : `<div class="alert ${r.provider === 'mock' ? 'info' : 'warn'}"><b>Not ready yet.</b>
               ${UI.esc(r.verdict || r.reason || 'Meta did not say why.')}</div>`) + rows;
      } catch (err) {
        out.innerHTML = `<div class="alert danger">${UI.esc(err.message)}</div>`;
      } finally {
        e.target.disabled = false;
      }
    });
  }
})();
