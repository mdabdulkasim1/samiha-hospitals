'use strict';
const express = require('express');
const { db } = require('../db');
const config = require('../config');
const { wrap, badRequest } = require('../lib/http');
const { requireAuth, requireRole } = require('../lib/auth');
const { required, str, phone, int } = require('../lib/validate');
const bot = require('../services/whatsappBot');
const whatsapp = require('../services/whatsapp');
const audit = require('../lib/audit');

const router = express.Router();

// ------------------------------------------------------------------- webhook
/**
 * Meta Cloud API webhook verification handshake.
 * Configure the callback URL as  https://<host>/api/whatsapp/webhook
 */
router.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === config.whatsapp.verifyToken) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
});

/**
 * Inbound messages. Meta retries on any non-2xx, so this always answers 200
 * and swallows per-message failures into the log rather than the response.
 */
router.post('/webhook', (req, res) => {
  res.sendStatus(200);
  try {
    const entries = req.body?.entry || [];
    for (const entry of entries) {
      for (const change of entry.changes || []) {
        const value = change.value || {};
        for (const message of value.messages || []) {
          const from = message.from;
          const interactive = message.interactive;
          const interactiveReply = interactive?.list_reply || interactive?.button_reply;
          const interactiveId = interactiveReply?.id || null;
          const interactiveTitle = interactiveReply?.title || null;

          let nfmPayload = null;
          if (interactive?.type === 'nfm_reply' && interactive.nfm_reply?.response_json) {
            try {
              nfmPayload = JSON.parse(interactive.nfm_reply.response_json);
            } catch {}
          }

          const text = message.text?.body
            || interactiveTitle
            || message.button?.text
            || '';

          if (!from) continue;
          try {
            bot.handleIncoming(from, text, {
              interactiveId,
              interactiveTitle,
              interactiveType: interactive?.type || null,
              nfmPayload,
              rawMessage: message,
            });
          } catch (err) {
            console.error('[whatsapp] bot error for', from, err.message);
            whatsapp.send(from, 'Sorry — something went wrong on our side. Please reply *MENU* to start again, ' +
              `or call us on ${config.clinic.phone}.`).catch(() => {});
          }
        }
        // Delivery receipts
        for (const status of value.statuses || []) {
          const err = status.errors && status.errors[0];
          const errMsg = err ? `[${err.code}] ${err.title || err.message || 'delivery failed'}` : null;
          if (errMsg) {
            db.prepare('UPDATE whatsapp_messages SET status = ?, error = ? WHERE provider_message_id = ?')
              .run(str(status.status) || 'failed', errMsg, status.id);
          } else {
            db.prepare('UPDATE whatsapp_messages SET status = ? WHERE provider_message_id = ?')
              .run(str(status.status) || 'sent', status.id);
          }
        }
      }
    }
  } catch (err) {
    console.error('[whatsapp] webhook parse error:', err.message);
  }
});

// ----------------------------------------------------------------- simulator
/**
 * Built-in simulator. Lets staff (and this app's demo mode) drive the exact
 * same bot the real webhook drives, without a Meta business account.
 */
router.post('/simulate', requireAuth, wrap((req, res) => {
  required(req.body, ['from', 'text']);
  const from = phone(req.body.from);
  if (!from) throw badRequest('A valid phone number is required.');
  const interactiveId = req.body.interactiveId || null;
  const interactiveTitle = req.body.interactiveTitle || null;
  const reply = bot.handleIncoming(from, str(req.body.text), { interactiveId, interactiveTitle });
  audit.log(req, 'whatsapp_simulate', 'whatsapp', null, { from });
  res.json({
    reply: typeof reply === 'object' && reply !== null ? reply.reply : reply,
    // null means a person has taken the chat over and the bot stayed quiet.
    handledByAgent: reply === null,
    session: bot.getSession(from),
    conversation: whatsapp.conversation(from, 60),
  });
}));

router.get('/conversations', requireAuth, wrap((_req, res) => {
  res.json(whatsapp.recentNumbers(40));
}));

router.get('/conversations/:number', requireAuth, wrap((req, res) => {
  const number = phone(req.params.number);
  res.json({
    number,
    patient: bot.findPatient(number),
    session: db.prepare('SELECT * FROM whatsapp_sessions WHERE wa_number = ?').get(number) || null,
    messages: whatsapp.conversation(number, 100),
  });
}));

/** Staff-initiated outbound message on an existing conversation. */
router.post('/send', requireRole('reception', 'counselor', 'cashier', 'nurse', 'pharmacy', 'pharmacy_sales', 'lab', 'ward'),
  wrap(async (req, res) => {
    required(req.body, ['to', 'body']);
    const to = phone(req.body.to);
    const message = await whatsapp.send(to, str(req.body.body));
    audit.log(req, 'whatsapp_send', 'whatsapp', message ? message.id : null, { to });
    res.status(201).json(message);
  }));

/** Reset a stuck conversation back to the main menu. */
router.post('/conversations/:number/reset', requireAuth, wrap((req, res) => {
  const number = phone(req.params.number);
  bot.setState(number, 'idle', {});
  res.json({ ok: true });
}));

/**
 * Take a conversation over. The bot stops answering on this number so a person
 * can reply without the two talking over each other.
 */
router.post('/conversations/:number/takeover', requireAuth, wrap((req, res) => {
  const number = phone(req.params.number);
  bot.setState(number, 'agent', {});
  audit.log(req, 'whatsapp_takeover', 'whatsapp', null, { number });
  res.json({ ok: true, state: 'agent' });
}));

/** Hand the conversation back to the bot. */
router.post('/conversations/:number/release', requireAuth, wrap((req, res) => {
  const number = phone(req.params.number);
  bot.releaseToBot(number);
  audit.log(req, 'whatsapp_release', 'whatsapp', null, { number });
  res.json({ ok: true, state: 'idle' });
}));

// ------------------------------------------------------------------- outbox
router.get('/outbox', requireAuth, wrap((req, res) => {
  const status = str(req.query.status);
  res.json(db.prepare(
    `SELECT * FROM notifications WHERE (? IS NULL OR status = ?) ORDER BY id DESC LIMIT 200`
  ).all(status, status));
}));

router.post('/outbox/dispatch', requireAuth, wrap(async (req, res) => {
  res.json(await whatsapp.dispatchPending(int(req.body?.limit, 50) || 50));
}));

router.post('/outbox/:id/retry', requireAuth, wrap(async (req, res) => {
  db.prepare("UPDATE notifications SET status = 'queued', error = NULL WHERE id = ?").run(int(req.params.id));
  res.json(await whatsapp.dispatchPending(5));
}));

/** Sessions currently mid-booking — useful when a patient calls in confused. */
router.get('/sessions', requireAuth, wrap((_req, res) => {
  res.json(db.prepare(
    `SELECT s.*, (p.first_name || ' ' || COALESCE(p.last_name,'')) AS patient_name, p.uhid,
            CAST((julianday('now') - julianday(s.last_message_at)) * 1440 AS INTEGER) AS idle_minutes
       FROM whatsapp_sessions s LEFT JOIN patients p ON p.id = s.patient_id
      WHERE s.state != 'idle' ORDER BY s.last_message_at DESC LIMIT 50`
  ).all());
}));

/**
 * ------------------------------------------------------- message templates
 *
 * A template is written and approved in Meta Business Manager, outside this
 * system, and is the only thing WhatsApp will deliver to a patient who has
 * not messaged the clinic in the last 24 hours. So the one question the ERP
 * cannot answer from its own records is whether the template named in its
 * settings exists yet and has been approved.
 *
 * This asks Meta, and says plainly whether the clinic's bill template is
 * ready to use — including the two ways it can be present and still not
 * work: not approved, or approved without a document header to put the
 * bill in.
 */
router.get('/templates', requireRole('admin'), wrap(async (_req, res) => {
  const configured = config.whatsapp.billTemplate;
  const named = String(configured.name || '').trim();
  const out = await whatsapp.listTemplates();

  const match = out.templates.find((t) => t.name === named
    && (!configured.language || t.language === configured.language))
    || out.templates.find((t) => t.name === named)
    || null;

  const wanted = String(configured.body || '').split('|').map((p) => p.trim()).filter(Boolean).length;
  let verdict = null;
  if (!named) verdict = 'No bill template is set. Bills can only be sent inside the 24-hour window.';
  else if (!out.configured) verdict = out.reason;
  else if (!match) verdict = `Meta has no template called "${named}"${
    configured.language ? ` in ${configured.language}` : ''}.`;
  else if (match.status !== 'APPROVED') verdict = `"${named}" is ${String(match.status).toLowerCase()}, not approved yet.`;
  else if (!match.hasDocumentHeader) verdict = `"${named}" has no document header, so a bill cannot be attached to it.`;
  else if (match.variables !== wanted) {
    verdict = `"${named}" expects ${match.variables} variable(s) and WHATSAPP_BILL_TEMPLATE_BODY supplies ${wanted}.`;
  }

  res.json({
    provider: config.whatsapp.provider,
    configured: { ...configured, name: named, variables: wanted },
    ready: Boolean(named && match && match.status === 'APPROVED'
      && match.hasDocumentHeader && match.variables === wanted),
    verdict,
    reason: out.reason,
    templates: out.templates,
  });
}));

// ------------------------------------------------------------------ settings
router.get('/settings', requireAuth, wrap((_req, res) => {
  res.json({
    campBookingEnabled: bot.isCampBookingEnabled(),
  });
}));

router.patch('/settings', requireRole('admin'), wrap((req, res) => {
  const raw = req.body?.campBookingEnabled;
  if (typeof raw !== 'boolean') {
    throw badRequest('campBookingEnabled must be a boolean (true or false).');
  }
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    .run('whatsapp.campBookingEnabled', raw ? 'true' : 'false');
  audit.log(req, 'update', 'settings', null, {
    keys: ['whatsapp.campBookingEnabled'],
    campBookingEnabled: raw,
  });
  res.json({
    campBookingEnabled: bot.isCampBookingEnabled(),
  });
}));

module.exports = router;
