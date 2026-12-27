'use strict';
const path = require('path');
const express = require('express');
const config = require('./config');
const assets = require('./lib/assets');
const { db } = require('./db');
const auth = require('./lib/auth');
const { ApiError } = require('./lib/http');
const whatsapp = require('./services/whatsapp');
const backup = require('./services/backup');
const whatsappBot = require('./services/whatsappBot');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: false, limit: '15mb' }));

// Minimal cookie helpers (avoids pulling in cookie-parser for two functions).
app.use((req, res, next) => {
  res.cookie = (name, value, opts = {}) => {
    const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/'];
    if (opts.httpOnly) parts.push('HttpOnly');
    if (opts.secure) parts.push('Secure');
    if (opts.sameSite) parts.push(`SameSite=${opts.sameSite === true ? 'Strict' : opts.sameSite}`);
    if (opts.maxAge) parts.push(`Max-Age=${Math.floor(opts.maxAge / 1000)}`);
    res.append('Set-Cookie', parts.join('; '));
    return res;
  };
  res.clearCookie = (name) => res.append('Set-Cookie', `${name}=; Path=/; Max-Age=0`);
  next();
});

app.use(auth.attachUser);

// ------------------------------------------------------------------- routing
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: config.clinic.name,
    time: new Date().toISOString(),
    dbEngine: config.dbEngine,
    whatsappProvider: config.whatsapp.provider,
    patients: db.prepare('SELECT COUNT(*) AS c FROM patients').get().c,
  });
});

// The WhatsApp webhook is called by Meta and must stay unauthenticated.
app.use('/api/whatsapp', require('./routes/whatsapp'));

/*
 * A bill sent to a patient's phone. Unauthenticated on purpose: the people
 * opening it are patients, and WhatsApp's own servers fetch the link to
 * attach the document. The token is what guards it.
 */
app.use('/d', require('./routes/share'));
app.use('/api/auth', require('./routes/auth'));
// Public TV Kiosk endpoint: allows waiting room TVs to fetch token queues without expiring session tokens.
app.use('/api/kiosk', require('./routes/kiosk'));

app.use('/api', auth.requireAuth);

/*
 * Nothing is recorded until the person has said where they are.
 *
 * Somebody who may work in more than one branch has to choose one at
 * sign-in, and the browser asks before it shows them anything. This is the
 * same rule kept on the server, because an unstamped row is the one failure
 * nobody notices: it simply never appears in the branch figures the owner
 * reads, and no screen anywhere is wrong enough to show it.
 *
 * Reading is left alone — a stray GET from an old tab should say "choose a
 * branch", not fail — and the branch endpoint itself obviously has to work.
 */
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.branchId) return next();
  const allowed = require('./services/branches').forUser(req.user);
  if (allowed.length < 2) return next();
  return res.status(409).json({
    error: 'Choose which branch you are working in before recording anything.',
    needsBranch: true,
    branches: allowed,
  });
});
app.use('/api/me', require('./routes/me'));
app.use('/api/masters', require('./routes/masters'));
app.use('/api/patients', require('./routes/patients'));
app.use('/api/enquiries', require('./routes/enquiries'));
app.use('/api/appointments', require('./routes/appointments'));
app.use('/api/visits', require('./routes/visits'));
app.use('/api/branches', require('./routes/branches'));
app.use('/api/queue', require('./routes/queue'));
app.use('/api/schedule', require('./routes/schedule'));
app.use('/api/financial', require('./routes/financial'));
app.use('/api/lab', require('./routes/lab'));
app.use('/api/prescriptions', require('./routes/prescriptions'));
app.use('/api/templates', require('./routes/templates'));
app.use('/api/pharmacy', require('./routes/pharmacy'));
app.use('/api/stock', require('./routes/stock'));
app.use('/api/consumables', require('./routes/consumables'));
app.use('/api/billing', require('./routes/billing'));
app.use('/api/accounts', require('./routes/accounts'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/assets', require('./routes/assets'));
app.use('/api/access', require('./routes/access'));
app.use('/api/owner', require('./routes/owner'));
/*
 * The six registers the owner's reports read from. Not under /api/owner,
 * because the owner reads them and the clinic writes them — the nurse who
 * saw the near miss, the housekeeper who did the round. A safety register
 * only a director can write to is a safety register with nothing in it.
 */
app.use('/api/registers', require('./routes/registers'));
app.use('/api/ipd', require('./routes/ipd'));
app.use('/api/homecare', require('./routes/homecare'));
app.use('/api/insurance', require('./routes/insurance'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/exports', require('./routes/exports'));
app.use('/api/admin', require('./routes/admin'));

// --------------------------------------------------------------- static + SPA
/*
 * Assets are addressed with a stamp taken from their own contents (see
 * lib/assets.js), so a given URL's body never changes and a browser may keep
 * it as long as it likes. A release changes the stamp, which changes every
 * URL, and the whole set is fetched together rather than in pieces.
 */
app.use(express.static(path.join(config.root, 'public'), {
  index: false,
  maxAge: config.isProd ? '365d' : 0,
  setHeaders(res, filePath) {
    // index.html is the one thing that must never be held: it is what
    // carries the new stamps to a browser still running the old build.
    if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-store');
  },
}));

// Friendly routes for TV / Kiosk displays
app.get(['/kiosk', '/tv'], (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(config.root, 'public', 'kiosk.html'));
});

app.get(/^\/(?!api\/).*/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').send(assets.page());
});

// --------------------------------------------------------------- error handler
app.use((req, res) => res.status(404).json({ error: `No route for ${req.method} ${req.path}` }));

app.use((err, req, res, _next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
    return res.status(409).json({ error: 'That record already exists (unique constraint).', details: err.message });
  }
  if (err && String(err.code || '').startsWith('SQLITE_CONSTRAINT')) {
    return res.status(400).json({ error: 'The data does not satisfy a database constraint.', details: err.message });
  }
  console.error('[error]', err);
  res.status(500).json({ error: config.isProd ? 'Internal server error' : err.message });
});

// -------------------------------------------------------------- housekeeping
function startBackgroundJobs() {
  // Drain the WhatsApp outbox (reminders, queued receipts) every minute.
  setInterval(() => {
    whatsapp.dispatchPending(50).catch((err) => console.error('[outbox]', err.message));
  }, 60_000).unref();

  // Sign off from conversations nobody replied to, rather than leaving them open.
  setInterval(() => {
    whatsappBot.closeIdleConversations(config.whatsapp.sessionTtlMinutes)
      .catch((err) => console.error('[whatsapp] idle close:', err.message));
  }, 10 * 60_000).unref();

  // Expire stale sessions and overdue payment-plan instalments hourly.
  setInterval(() => {
    try {
      auth.purgeExpiredSessions();
      auth.purgeExpiredResets();
      db.prepare(
        "UPDATE payment_plan_installments SET status = 'overdue' WHERE status = 'due' AND date(due_date) < date('now')"
      ).run();
      db.prepare(
        `UPDATE appointments SET status = 'no_show'
          WHERE status IN ('booked','confirmed') AND datetime(scheduled_at) < datetime('now', '-2 hours')`
      ).run();
    } catch (err) {
      console.error('[housekeeping]', err.message);
    }
  }, 3_600_000).unref();

  // Nightly database snapshot, with a notice to the recovery mailbox.
  backup.startSchedule();
}

/**
 * A fresh deployment starts with an empty database and nobody can sign in.
 * Seeding once, only when there are no users at all, turns that into a working
 * install without ever touching an existing one.
 */
function seedIfEmpty() {
  const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;

  /*
   * The catalogue is synced on every boot, seeded or not, and before the check
   * below returns. A clinic that has been running for months is exactly the
   * one that needs it: seeding never runs again once there are accounts, so
   * without this, a test or a tariff added to the app would never reach the
   * install that has been using it the longest. Every write is an upsert, so
   * nothing the clinic has set is touched.
   */
  if (users > 0) {
    try { require('./db/catalogue').sync(); }
    catch (err) { console.error('[catalogue] sync failed:', err.message); }

    /*
     * Everything that happened before the clinic had branches happened at
     * the clinic. Run once: the alternative is a pile of unattributed
     * history that makes every branch total wrong by exactly the amount
     * earned before the second place opened.
     */
    try {
      const out = require('./services/branches').attributeExisting();
      if (out.attributed) {
        console.log(`[branches] ${out.attributed} existing record(s) attributed to ${out.branch}.`);
      }
    } catch (err) { console.error('[branches] attribution failed:', err.message); }
  }

  if (!config.autoSeed) return;
  if (users > 0) return;
  console.log('[setup] No accounts found — creating the starter data.');
  try {
    require('./db/seed');
    console.log('[setup] Done. Sign in as admin@samiha.local with the seeded password.');
    console.warn('[setup] ⚠ Change every seeded password before using this with real patient data.');
  } catch (err) {
    console.error('[setup] Seeding failed:', err.message);
  }
}

if (require.main === module) {
  seedIfEmpty();
  const server = app.listen(config.port, () => {
    console.log(`\n  ${config.clinic.name} — ERP`);
    console.log(`  ▸ http://localhost:${config.port}`);
    console.log(`  ▸ environment: ${config.nodeEnv}`);
    const dbInfo = config.dbEngine === 'mysql'
      ? `MySQL (${config.mysql.host}:${config.mysql.port}/${config.mysql.database})`
      : config.dbFile;
    console.log(`  ▸ database:    ${dbInfo}`);
    console.log(`  ▸ WhatsApp:    ${config.whatsapp.provider}` +
      (config.whatsapp.provider === 'mock' ? ' (simulator — no messages leave this machine)' : ''));
    console.log(`  ▸ Email:       ${config.mail.provider} → all recovery mail to ${config.mail.recoveryEmail}` +
      (config.mail.provider === 'mock' ? ' (offline — reset links appear in the outbox)' : ''));
    console.log(`  ▸ Backups:     ${config.backup.dir}` +
      (config.backup.hour !== null ? ` (daily at ${String(config.backup.hour).padStart(2, '0')}:00)` : ' (automatic backup off)') + '\n');
  });
  startBackgroundJobs();

  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
      console.log(`\n${signal} received — shutting down.`);
      server.close(() => { db.close(); process.exit(0); });
    });
  }
}

module.exports = app;
