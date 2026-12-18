'use strict';
/**
 * Tests for the updated WhatsApp main menu (My Appointments moved to option 6,
 * Book for Camp added in button slot 3) and the end-to-end Book for Camp flow.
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
const app = require('../src/server');
const bot = require('../src/services/whatsappBot');

let server;
let base;
let receptionToken;

async function api(method, p, body) {
  const res = await fetch(`${base}${p}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(receptionToken ? { Authorization: `Bearer ${receptionToken}` } : {}),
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
  const login = await api('POST', '/api/auth/login', {
    username: 'reception@samiha.local',
    password: 'samiha@123',
  });
  assert.strictEqual(login.status, 200);
  receptionToken = login.body.token;
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('Main menu places 6 · My Appointments above 7 · Timings & Info and replaces button 3 with Book for Camp', async () => {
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

test('Book for Camp works in Tamil mode too', async () => {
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
});
