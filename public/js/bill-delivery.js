(function () {
  'use strict';
  /**
   * How a bill leaves the counter.
   *
   * It used to leave one way: out of the printer. Most of those sheets are
   * read once on the way to the gate and never again, so the press that used
   * to print now asks first — paper, or the patient's own phone.
   *
   * The number is typed rather than assumed. The one on file is offered,
   * because it usually is the right one, but a patient at a counter very
   * often wants the bill on a son's or a daughter's phone and the number on
   * the record may be a landline the clinic rang once.
   *
   * Whatever happens is said plainly. WhatsApp refuses a free-form message to
   * anybody who has not written to the clinic in the last 24 hours, and that
   * refusal has to reach the cashier while the patient is still standing
   * there and paper is still an option — not later, and not as silence.
   */

  const ENDPOINT = {
    invoice: (id) => `/api/billing/invoices/${id}`,
    pharmacy_sale: (id) => `/api/pharmacy/sales/${id}`,
    lab_report: (id) => `/api/lab/orders/${id}`,
  };

  /*
   * Who may send one.
   *
   * The ward reads a bill before a discharge and the nurse's station can see
   * what the pharmacy billed, but neither sends it to a patient — that is the
   * counter that took the money. They still get the paper button; the server
   * enforces this either way, and being told up front beats pressing send and
   * being refused in front of the patient.
   */
  const MAY_SEND = {
    invoice: ['owner', 'admin', 'cashier', 'counselor'],
    pharmacy_sale: ['owner', 'admin', 'pharmacy', 'pharmacy_sales', 'cashier'],
    lab_report: ['owner', 'admin', 'lab', 'doctor', 'reception', 'cashier'],
  };
  const DOC_LABEL = {
    invoice: { title: 'Bill', noun: 'bill', printLabel: 'Print it' },
    pharmacy_sale: { title: 'Bill', noun: 'bill', printLabel: 'Print it' },
    lab_report: { title: 'Report', noun: 'report', printLabel: 'Print PDF' },
  };
  const maySend = (kind) => Boolean(window.APP && APP.user && (MAY_SEND[kind] || []).includes(APP.user.role));

  /** Ten digits is what a counter types; the country code is added for them. */
  function dial(value) {
    const digits = String(value || '').replace(/\D/g, '');
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
    if (digits.length >= 11 && digits.length <= 15) return digits;
    return null;
  }

  /** The number as a person reads it back: +91 98765 43210. */
  function pretty(value) {
    const d = dial(value);
    if (!d) return String(value || '');
    if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
    return `+${d}`;
  }

  /** It landed. Which way it went matters only to whoever pays Meta. */
  function sentNote(res, noun = 'bill') {
    const needsWindowHint = res.provider === 'meta' && res.via === 'document' && !res.windowOpen;
    const waText = res.isLocalUrl
      ? `Hello, your ${noun} (${res.docNo}) from SAMIHA Polyclinic & Diagnosis is ready.`
      : `Hello, here is your ${noun} (${res.docNo}) from SAMIHA Polyclinic & Diagnosis: ${res.url}`;
    const waWebUrl = `https://wa.me/${encodeURIComponent(res.to)}?text=${encodeURIComponent(waText)}`;
    return `<div class="alert ${needsWindowHint ? 'warn' : 'ok'} mt">
      <b>${needsWindowHint ? 'Submitted to WhatsApp' : 'Sent to'} ${needsWindowHint ? 'for ' : ''}${UI.esc(pretty(res.to))}.</b>
      ${UI.esc(res.filename)} — the PDF was uploaded to Meta.
      ${res.via === 'template'
    ? '<br><span class="muted">The patient had not written to the clinic recently, so it went '
        + 'under the approved template.</span>' : ''}
      ${needsWindowHint
    ? `<br><span class="muted"><b>Important:</b> Meta only delivers free-form WhatsApp PDFs if the patient has messaged the clinic number (${UI.esc(res.clinicNumber || '+91 72007 50420')}) within the last 24 hours${res.templateReady ? '' : ' — otherwise Meta drops it after queuing (no approved Utility template is configured yet)'}. Ask the patient to send <b>Hi</b> on WhatsApp first, or use WhatsApp Web below.</span>`
    : ''}
      ${res.provider === 'mock'
    ? '<br><span class="muted">WhatsApp is in demo mode on this system, so nothing left the '
        + 'building. The message is in WhatsApp → Conversations.</span>' : ''}
      <div class="mt" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <a href="${UI.esc(res.url)}" target="_blank" rel="noopener">Open the ${UI.esc(noun)}</a>
        <button class="btn ghost sm" data-act="copy" data-url="${UI.esc(res.url)}">Copy the link</button>
        <a class="btn ghost sm" href="${UI.esc(waWebUrl)}" target="_blank" rel="noopener">Open in WhatsApp Web</a>
      </div>
    </div>`;
  }

  /**
   * It did not land.
   *
   * The common refusal has one cause and one cure, so it is named rather
   * than left as Meta's sentence: the patient has not written to the clinic
   * in 24 hours, and an approved template is the only thing WhatsApp will
   * carry to them. Either way the bill exists and the link works, so what
   * the cashier can do right now comes first.
   */
  function refusedNote(res, noun = 'bill', defaultTpl = 'samiha_bill') {
    const errText = String(res.error || '');
    const missingTemplate = /132001|does not exist in the translation/i.test(errText);
    const tplName = res.templateName || defaultTpl;
    const why = missingTemplate
      ? `The template <code>${UI.esc(tplName)}</code> has not been created or approved in Meta Business Manager yet (tried <code>en</code>, <code>en_US</code>, <code>en_GB</code>, <code>en_IN</code>). Create &amp; approve it under <b>Meta WhatsApp Manager → Message templates</b> with category <b>Utility</b> and a <b>Document</b> header, or copy/open the link below.`
      : res.windowClosed
        ? (res.templateReady
          ? 'The patient has not written to the clinic in the last 24 hours, and the approved '
            + 'template was refused too — ask the administrator to check it under WhatsApp → Setup guide.'
          : 'The patient has not written to the clinic in the last 24 hours. WhatsApp allows only an '
            + 'approved template then, and none is set up yet — WhatsApp → Setup guide has the wording '
            + 'to submit to Meta.')
        : `Print the ${noun}, or read the patient the link.`;
    return `<div class="alert danger mt"><b>WhatsApp would not take it.</b>
      ${UI.esc(res.error || 'No reason given.')}
      <br>${why}
      <div class="mt"><a href="${UI.esc(res.url)}" target="_blank" rel="noopener">${UI.esc(res.url)}</a></div>
    </div>`;
  }

  function openPdf(kind, id) {
    const base = ENDPOINT[kind];
    if (!base) return UI.err('That PDF cannot be opened.');
    const w = window.open(`${base(id)}/pdf`, '_blank');
    if (!w) UI.err('Allow pop-ups to open the PDF.');
  }

  /**
   * Ask how the document should go out.
   *
   * `print` is called when the counter chooses paper. It is called straight
   * from the click so the print window is opened while the browser can still
   * see the gesture that asked for it — a window claimed after an await is
   * silently blocked.
   */
  function open({ kind, id, docNo, patientName, suggested, print }) {
    const base = ENDPOINT[kind];
    if (!base) return UI.err('That document cannot be sent.');

    const labels = DOC_LABEL[kind] || DOC_LABEL.invoice;
    const defaultTpl = kind === 'lab_report' ? 'samiha_lab_report' : 'samiha_bill';
    const number = suggested ? String(suggested).replace(/\D/g, '') : '';
    const allowed = maySend(kind);
    let sending = false;

    UI.modal({
      title: `${labels.title} ${docNo || ''}`.trim(),
      size: 'narrow',
      body: `
        <p class="muted" style="margin-top:0">
          ${patientName ? `For <b>${UI.esc(patientName)}</b>. ` : ''}${allowed
    ? (kind === 'lab_report'
      ? 'Print the PDF with clinic letterhead, or send it to a WhatsApp number — the patient keeps the report on their phone.'
      : 'Print the PDF with clinic letterhead, or send it to a WhatsApp number — the patient keeps the bill and the clinic keeps the paper.')
    : `Print it. Sending a ${labels.noun} to a patient is not enabled for this role.`}
        </p>
        <div class="mt"${allowed ? '' : ' hidden'}>
          ${UI.field({
            name: 'to', label: 'WhatsApp number', type: 'tel',
            value: number ? (number.length === 12 && number.startsWith('91') ? number.slice(2) : number) : '',
            placeholder: '98765 43210',
            hint: number
              ? `The number on the patient record. Change it to send the ${labels.noun} somewhere else.`
              : 'Ten digits, or with the country code for a number outside India.',
          })}
        </div>
        <div id="bd-result"></div>`,
      footer: `${kind === 'lab_report'
        ? '<button class="btn ghost" data-act="pdf">Print PDF</button>'
        : `${print ? `<button class="btn ghost" data-act="print">${UI.esc(labels.printLabel)}</button>` : ''}<button class="btn ghost" data-act="pdf">Print PDF</button>`}
               ${allowed ? '<button class="btn teal" data-act="send">Send on WhatsApp</button>' : ''}
               <button class="btn ghost" data-act="__close">Close</button>`,
      onAction: async (act, modal, btn) => {
        if (act === 'pdf') {
          openPdf(kind, id);
          return 'keep';
        }
        if (act === 'print') {
          // Claimed on the click, before anything is fetched.
          if (print) print(kind === 'lab_report' ? null : UI.openPrintWindow());
          return 'keep';
        }
        if (act === 'copy') {
          try {
            await navigator.clipboard.writeText(btn.dataset.url);
            UI.ok('Link copied.');
          } catch { UI.warn('Copy it from the address shown beside it.'); }
          return 'keep';
        }
        if (act !== 'send' || sending) return 'keep';

        const field = modal.querySelector('[name=to]');
        const to = dial(field && field.value);
        const result = modal.querySelector('#bd-result');
        if (!to) {
          result.innerHTML = '<div class="alert danger mt">That is not a mobile number. '
            + 'Ten digits, or with the country code.</div>';
          return 'keep';
        }

        sending = true;
        result.innerHTML = `<div class="alert info mt">Sending the ${UI.esc(labels.noun)} to ${UI.esc(pretty(to))}…</div>`;
        try {
          const res = await API.post(`${base(id)}/whatsapp`, { to });
          result.innerHTML = res.sent ? sentNote(res, labels.noun) : refusedNote(res, labels.noun, defaultTpl);
          if (res.sent) UI.ok(`${labels.title} sent to ${pretty(res.to)}.`);
        } catch (err) {
          result.innerHTML = `<div class="alert danger mt">${UI.esc(err.message)}</div>`;
        } finally {
          sending = false;
        }
        return 'keep';
      },
    });
  }

  window.BillDelivery = { open, openPdf, dial, pretty, supports: (kind) => Boolean(ENDPOINT[kind]) };
})();
