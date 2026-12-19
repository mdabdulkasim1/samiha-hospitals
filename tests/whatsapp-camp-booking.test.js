'use strict';
/**
 * Tests for the WhatsApp Camp Booking feature flag (`whatsapp.campBookingEnabled`
 * / `WHATSAPP_CAMP_BOOKING_ENABLED`):
 * - When disabled (default): existing main menu & flow (`cmd_my_appts` button,
 *   option 2 = My appointments, option 6 = Feedback/complaint).
 * - When enabled: `6 · My Appointments` moves above `7 · Timings & Info`,
 *   button 3 becomes `Book for Camp`, and the Book for Camp flow captures
 *   name, mobile, service (General Medicine / Gynecology), optional notes,
 *   saves into `enquiries` with `source = 'camp'`, and sends confirmation.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'samiha-camp-'));
process.env.DB_FILE = path.join(tmp, 'test.db');
process.env.BACKUP_HOUR = '';
process.env.SESSION_SECRET = 'test-secret';
process.env.WHATSAPP_PROVIDER = 'mock';

require('../src/db/seed');
const { db } = require('../src/db');
const config = require('../src/config');
const app = require('../src/server');
const bot = require('../src/services/whatsappBot');

let server;
let base;
let adminToken;
let receptionToken;

async function api(method, p, body, token = receptionToken) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, body: json };
}

test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
  const adminLogin = await api('POST', '/api/auth/login', {
    username: 'admin@samiha.local',
    password: 'samiha@123',
  }, null);
  assert.strictEqual(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  const recLogin = await api('POST', '/api/auth/login', {
    username: 'reception@samiha.local',
    password: 'samiha@123',
  }, null);
  assert.strictEqual(recLogin.status, 200);
  receptionToken = recLogin.body.token;
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('When camp booking setting is disabled (default), existing flow is preserved', async () => {
  assert.strictEqual(bot.isCampBookingEnabled(), false);

  const getSet = await api('GET', '/api/whatsapp/settings');
  assert.strictEqual(getSet.status, 200);
  assert.strictEqual(getSet.body.campBookingEnabled, false);

  // Reception cannot toggle the setting; only admin can
  const denied = await api('PATCH', '/api/whatsapp/settings', { campBookingEnabled: true }, receptionToken);
  assert.strictEqual(denied.status, 403);

  const waNumber = '919800112200';
  bot.handleIncoming(waNumber, 'HI');
  bot.handleIncoming(waNumber, 'English', { interactiveId: 'lang_en', interactiveTitle: 'English' });

  await new Promise((r) => setTimeout(r, 80));
  const out = db.prepare(
    "SELECT * FROM whatsapp_messages WHERE wa_number = ? AND direction = 'out' ORDER BY id DESC LIMIT 1"
  ).get(waNumber);
  const payload = JSON.parse(out.payload);

  assert.ok(!payload.body.text.includes('*6* · My Appointments'), '6 · My Appointments must not appear when disabled');
  assert.ok(payload.body.text.includes('*7* · Timings & Info'));
  assert.deepStrictEqual(
    payload.action.buttons.map((b) => b.reply.id),
    ['cmd_book', 'cmd_homecare', 'cmd_my_appts']
  );

  // Option 2 opens My Appointments, Option 6 opens Feedback
  const opt2 = bot.handleIncoming(waNumber, '2');
  assert.match(opt2, /upcoming appointments/i);

  const opt6 = bot.handleIncoming(waNumber, '6');
  assert.match(opt6, /Feedback or complaint/i);

  // Reset idle and verify cmd_camp does not enter camp flow when disabled
  bot.setState(waNumber, 'idle', {});
  const oldCampBtn = bot.handleIncoming(waNumber, 'Book for Camp', { interactiveId: 'cmd_camp' });
  assert.match(oldCampBtn, /not active/i);
  assert.strictEqual(bot.getSession(waNumber).state, 'idle');
});

test('Admin can enable camp booking via settings API, switching main menu to Book for Camp flow', async () => {
  const enableRes = await api('PATCH', '/api/whatsapp/settings', { campBookingEnabled: true }, adminToken);
  assert.strictEqual(enableRes.status, 200);
  assert.strictEqual(enableRes.body.campBookingEnabled, true);
  assert.strictEqual(bot.isCampBookingEnabled(), true);

  const waNumber = '919800112201';
  bot.handleIncoming(waNumber, 'HI');
  const menuReply = bot.handleIncoming(waNumber, 'English', { interactiveId: 'lang_en', interactiveTitle: 'English' });
  assert.match(menuReply, /SAMIHA POLYCLINIC/i);

  await new Promise((r) => setTimeout(r, 80));
  const out = db.prepare(
    "SELECT * FROM whatsapp_messages WHERE wa_number = ? AND direction = 'out' ORDER BY id DESC LIMIT 1"
  ).get(waNumber);
  assert.strictEqual(out.message_type, 'interactive');
  const payload = JSON.parse(out.payload);

  // Body text has *6* · My Appointments above *7* · Timings & Info
  const body = payload.body.text;
  const idx6 = body.indexOf('*6* · My Appointments');
  const idx7 = body.indexOf('*7* · Timings & Info');
  assert.ok(idx6 !== -1, 'greeting should list *6* · My Appointments');
  assert.ok(idx7 !== -1, 'greeting should list *7* · Timings & Info');
  assert.ok(idx6 < idx7, '*6* · My Appointments must appear above *7* · Timings & Info');

  // Buttons: Book Appointment, Book Homecare, Book for Camp
  const btnIds = payload.action.buttons.map((b) => b.reply.id);
  const btnTitles = payload.action.buttons.map((b) => b.reply.title);
  assert.deepStrictEqual(btnIds, ['cmd_book', 'cmd_homecare', 'cmd_camp']);
  assert.ok(btnTitles[2].includes('Book for Camp'));

  // Replying '6' opens My Appointments
  const myApptsReply = bot.handleIncoming(waNumber, '6');
  assert.match(myApptsReply, /upcoming appointments/i);
});

test('Book for Camp end-to-end with General Medicine and notes stores Health Camp enquiry and confirms', async () => {
  const waNumber = '919800112202';
  bot.handleIncoming(waNumber, 'HI');
  bot.handleIncoming(waNumber, 'English', { interactiveId: 'lang_en' });

  // Tap Book for Camp button
  const askName = bot.handleIncoming(waNumber, 'Book for Camp', {
    interactiveId: 'cmd_camp',
    interactiveTitle: '⛺ Book for Camp',
  });
  assert.match(askName, /full name/i);
  assert.strictEqual(bot.getSession(waNumber).state, 'camp_name');

  // Invalid short name is rejected
  const badName = bot.handleIncoming(waNumber, 'A');
  assert.match(badName, /full name/i);
  assert.strictEqual(bot.getSession(waNumber).state, 'camp_name');

  // Enter valid name -> asks for mobile number
  const askMobile = bot.handleIncoming(waNumber, 'Ameer Khan');
  assert.match(askMobile, /mobile number/i);
  assert.strictEqual(bot.getSession(waNumber).state, 'camp_mobile');

  // Invalid mobile is rejected
  const badMobile = bot.handleIncoming(waNumber, '12345');
  assert.match(badMobile, /10-digit mobile number/i);
  assert.strictEqual(bot.getSession(waNumber).state, 'camp_mobile');

  // Valid mobile -> asks to select service (General Medicine / Gynecology)
  const askService = bot.handleIncoming(waNumber, '9876501234');
  assert.match(askService, /General Medicine/);
  assert.match(askService, /Gynecology/);
  assert.strictEqual(bot.getSession(waNumber).state, 'camp_service');

  await new Promise((r) => setTimeout(r, 80));
  const svcMsg = db.prepare(
    "SELECT * FROM whatsapp_messages WHERE wa_number = ? AND direction = 'out' ORDER BY id DESC LIMIT 1"
  ).get(waNumber);
  const svcPayload = JSON.parse(svcMsg.payload);
  assert.strictEqual(svcPayload.type, 'list');
  const svcTitles = svcPayload.action.sections[0].rows.map((r) => r.title);
  assert.deepStrictEqual(svcTitles, ['General Medicine', 'Gynecology']);

  // Select General Medicine via list row -> asks for optional notes
  const askNotes = bot.handleIncoming(waNumber, 'General Medicine', {
    interactiveId: 'camp_svc_general_medicine',
    interactiveTitle: 'General Medicine',
  });
  assert.match(askNotes, /notes/i);
  assert.match(askNotes, /optional/i);
  assert.strictEqual(bot.getSession(waNumber).state, 'camp_notes');

  // Enter notes -> saves enquiry with source = 'camp' and confirms
  const confirm = bot.handleIncoming(waNumber, 'Blood sugar and BP checkup');
  assert.match(confirm, /Health Camp Registration Confirmed/i);
  assert.match(confirm, /Reference.*ENQ/);
  assert.match(confirm, /Source.*Health Camp/i);
  assert.match(confirm, /Ameer Khan/);
  assert.match(confirm, /919876501234/);
  assert.match(confirm, /General Medicine/);
  assert.match(confirm, /Blood sugar and BP checkup/);
  assert.strictEqual(bot.getSession(waNumber).state, 'idle');

  const refNo = confirm.match(/ENQ\d+/)[0];
  const enqRes = await api('GET', '/api/enquiries?source=camp');
  assert.strictEqual(enqRes.status, 200);
  const saved = enqRes.body.rows.find((r) => r.ref_no === refNo);
  assert.ok(saved, 'enquiry must be stored and queryable via /api/enquiries?source=camp');
  assert.strictEqual(saved.source, 'camp');
  assert.strictEqual(saved.name, 'Ameer Khan');
  assert.strictEqual(saved.phone, '919876501234');
  assert.strictEqual(saved.subject, 'General Medicine');
  assert.strictEqual(saved.notes, 'Blood sugar and BP checkup');
  assert.strictEqual(saved.status, 'new');
  assert.strictEqual(saved.department_name, 'Internal Medicine');
});

test('Book for Camp supports Gynecology and skipping optional notes, plus Use This Number button', async () => {
  const waNumber = '919800112203';
  bot.handleIncoming(waNumber, 'HI');
  bot.handleIncoming(waNumber, 'English', { interactiveId: 'lang_en' });

  // Reply '2' from idle
  const askName = bot.handleIncoming(waNumber, '2');
  assert.match(askName, /full name/i);

  bot.handleIncoming(waNumber, 'Farhana Begum');

  // Tap 'Use This Number' button
  const askService = bot.handleIncoming(waNumber, 'Use This Number', {
    interactiveId: 'camp_use_wa',
    interactiveTitle: '📱 Use This Number',
  });
  assert.match(askService, /Gynecology/);

  // Reply '2' for Gynecology
  const askNotes = bot.handleIncoming(waNumber, '2');
  assert.match(askNotes, /Gynecology/);
  assert.match(askNotes, /notes/i);

  // Skip notes via button
  const confirm = bot.handleIncoming(waNumber, 'Skip Notes', {
    interactiveId: 'camp_skip_notes',
    interactiveTitle: '⏭️ Skip Notes',
  });
  assert.match(confirm, /Health Camp Registration Confirmed/i);
  assert.match(confirm, /Farhana Begum/);
  assert.match(confirm, /919800112203/);
  assert.match(confirm, /Gynecology/);

  const refNo = confirm.match(/ENQ\d+/)[0];
  const saved = db.prepare('SELECT * FROM enquiries WHERE ref_no = ?').get(refNo);
  assert.ok(saved);
  assert.strictEqual(saved.source, 'camp');
  assert.strictEqual(saved.name, 'Farhana Begum');
  assert.strictEqual(saved.phone, '919800112203');
  assert.strictEqual(saved.subject, 'Gynecology');
  assert.strictEqual(saved.notes, null);
  assert.strictEqual(saved.status, 'new');
});

test('Book for Camp works in Tamil mode and reverts immediately when disabled', async () => {
  const waNumber = '919800112204';
  bot.handleIncoming(waNumber, 'HI');
  const taMenu = bot.handleIncoming(waNumber, 'Tamil', { interactiveId: 'lang_ta', interactiveTitle: 'தமிழ்' });
  assert.match(taMenu, /முகாம் முன்பதிவு/);

  await new Promise((r) => setTimeout(r, 80));
  const out = db.prepare(
    "SELECT * FROM whatsapp_messages WHERE wa_number = ? AND direction = 'out' ORDER BY id DESC LIMIT 1"
  ).get(waNumber);
  const payload = JSON.parse(out.payload);
  assert.ok(payload.body.text.includes('*6* · என் பதிவுகள்'));
  assert.ok(payload.body.text.includes('*7* · நேரம் & விவரம்'));
  assert.strictEqual(payload.action.buttons[2].reply.id, 'cmd_camp');

  bot.handleIncoming(waNumber, 'Book for Camp', { interactiveId: 'cmd_camp' });
  bot.handleIncoming(waNumber, 'Lakshmi Narayanan');
  bot.handleIncoming(waNumber, '9876511111');
  bot.handleIncoming(waNumber, '1');
  const confirm = bot.handleIncoming(waNumber, 'SKIP');
  assert.match(confirm, /மருத்துவ முகாம் பதிவு உறுதிசெய்யப்பட்டது/);
  const refNo = confirm.match(/ENQ\d+/)[0];
  const saved = db.prepare('SELECT * FROM enquiries WHERE ref_no = ?').get(refNo);
  assert.strictEqual(saved.source, 'camp');
  assert.strictEqual(saved.subject, 'General Medicine');

  // Toggle back off via admin API and verify fallback to config.whatsapp.campBookingEnabled
  const disableRes = await api('PATCH', '/api/whatsapp/settings', { campBookingEnabled: false }, adminToken);
  assert.strictEqual(disableRes.status, 200);
  assert.strictEqual(disableRes.body.campBookingEnabled, false);
  assert.strictEqual(bot.isCampBookingEnabled(), false);

  // Also test env/config fallback when DB setting is removed
  db.prepare("DELETE FROM settings WHERE key = 'whatsapp.campBookingEnabled'").run();
  config.whatsapp.campBookingEnabled = true;
  assert.strictEqual(bot.isCampBookingEnabled(), true);
  config.whatsapp.campBookingEnabled = false;
  assert.strictEqual(bot.isCampBookingEnabled(), false);
});
