const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(process.env.TEMP, 'chrome_cdp_profile_appt_' + Date.now());
const PORT = 9335;
const ARTIFACT_DIR = 'C:\\Users\\madha\\.gemini\\antigravity\\brain\\62d696ed-9da0-4fb2-89f3-652863793ac9';

async function main() {
  console.log('Spawning Chrome for CDP...');
  const proc = spawn(
    CHROME,
    [
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${USER_DATA}`,
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1280,1000',
      'about:blank',
    ],
    { detached: true }
  );

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 400));
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch (e) {}
  }
  if (!wsUrl) throw new Error('Could not get CDP WebSocket URL');

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });

  let msgId = 1;
  const callbacks = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data.toString());
    if (msg.id && callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg);
      callbacks.delete(msg.id);
    }
  };

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      callbacks.set(id, (res) => {
        if (res.error) reject(new Error(res.error.message));
        else resolve(res.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    return res.result ? res.result.value : null;
  }

  await send('Page.enable');
  await send('Runtime.enable');

  console.log('1. Navigating to login...');
  await send('Page.navigate', { url: 'http://localhost:3011/#/login' });
  await new Promise((r) => setTimeout(r, 1500));

  // Sign in as owner
  await evaluate(`
    (async () => {
      const u = document.querySelector('input[type="text"], input[type="email"], #login-user, input[name="username"]');
      if (u) {
        u.value = 'owner@samiha.local';
        u.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const p = document.querySelector('input[type="password"]');
      if (p) {
        p.value = 'samiha@123';
        p.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const btn = document.querySelector('button[type="submit"], .btn-primary, button.btn');
      if (btn) btn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 2000));

  console.log('2. Navigating to appointments...');
  await send('Page.navigate', { url: 'http://localhost:3011/#/appointments' });
  await new Promise((r) => setTimeout(r, 2000));

  console.log('3. Opening booking modal...');
  await evaluate(`
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Book appointment'));
      if (btn) btn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 1500));

  console.log('4. Selecting doctor and date/time...');
  const result = await evaluate(`
    (async () => {
      // Pick first doctor
      const docBtn = document.querySelector('#bk-doclist [data-doc]');
      if (docBtn) docBtn.click();
      await new Promise(r => setTimeout(r, 800));

      // Pick first date
      const dateBtn = document.querySelector('#bk-dates [data-date]');
      if (dateBtn) dateBtn.click();
      await new Promise(r => setTimeout(r, 800));

      // Pick 2:00 PM slot (or first slot with 14:00 or 2:00 PM, or first slot)
      const slots = Array.from(document.querySelectorAll('#bk-slots [data-time]'));
      const slot2pm = slots.find(s => s.dataset.time === '14:00' || s.textContent.includes('2:00 PM')) || slots[0];
      if (slot2pm) slot2pm.click();
      await new Promise(r => setTimeout(r, 500));

      const summaryText = document.querySelector('#bk-summary') ? document.querySelector('#bk-summary').innerText : '';
      return {
        slotClicked: slot2pm ? slot2pm.textContent : null,
        slotTime: slot2pm ? slot2pm.dataset.time : null,
        summaryText
      };
    })()
  `);
  console.log('Result:', result);

  const screenshotPath = path.join(ARTIFACT_DIR, 'appointment_slot_fixed.png');
  const res = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(screenshotPath, Buffer.from(res.data, 'base64'));
  console.log('Saved screenshot:', screenshotPath);

  ws.close();
  try { proc.kill(); } catch (e) {}
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
