'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(process.env.TEMP, 'chrome_cdp_profile_pharmacy_test_' + Date.now());
const PORT = 9335;

async function test() {
  const proc = spawn(CHROME, [
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + USER_DATA,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank'
  ], { detached: true });

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 400));
    try {
      const res = await fetch('http://127.0.0.1:' + PORT + '/json');
      const targets = await res.json();
      const page = targets.find(t => t.type === 'page');
      if (page && page.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch (e) {}
  }
  if (!wsUrl) throw new Error('Could not get CDP WS');

  const ws = new WebSocket(wsUrl);
  await new Promise(r => ws.onopen = r);

  let msgId = 1;
  const callbacks = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.consoleAPICalled') {
      console.log('BROWSER CONSOLE:', msg.params.type, msg.params.args.map(a => a.value || a.description).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      console.log('BROWSER EXCEPTION:', JSON.stringify(msg.params.exceptionDetails));
    }
    if (msg.id && callbacks.has(msg.id)) {
      callbacks.get(msg.id)(msg);
      callbacks.delete(msg.id);
    }
  };

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      callbacks.set(id, (res) => res.error ? reject(new Error(res.error.message)) : resolve(res.result));
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalJs(expr) {
    const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return res.result ? res.result.value : null;
  }

  await send('Page.enable');
  await send('Runtime.enable');

  await send('Page.navigate', { url: 'http://localhost:3011/#/login' });
  await new Promise(r => setTimeout(r, 1500));

  await evalJs(`
    (async () => {
      const u = document.querySelector('input[type="text"], input[type="email"], #login-user, input[name="username"]');
      if (u) { u.value = 'owner@samiha.local'; u.dispatchEvent(new Event('input', { bubbles: true })); }
      const p = document.querySelector('input[type="password"]');
      if (p) { p.value = 'samiha@123'; p.dispatchEvent(new Event('input', { bubbles: true })); }
      const btn = document.querySelector('button[type="submit"], .btn-primary, button.btn');
      if (btn) btn.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 1500));

  await evalJs(`
    (() => {
      const opt = document.querySelector('.branch-opt, [data-branch]');
      if (opt) opt.click();
    })()
  `);
  await new Promise(r => setTimeout(r, 2000));

  console.log('After login and branch picker:');
  const info1 = await evalJs(`
    ({
      currentHash: window.location.hash,
      registeredViews: Object.keys(window.APP ? window.APP.views : {}),
      userRole: window.APP && window.APP.user ? window.APP.user.role : null,
      hiddenScreens: window.APP ? window.APP.hiddenScreens : null,
      canOpenPharmacy: window.APP ? window.APP.canOpen('pharmacy') : null
    })
  `);
  console.log('Initial app state:', JSON.stringify(info1, null, 2));

  // Now click Pharmacy
  console.log('Clicking [data-nav="pharmacy"]...');
  const clickRes = await evalJs(`
    (() => {
      const el = document.querySelector('[data-nav="pharmacy"]');
      if (!el) return 'Element [data-nav="pharmacy"] not found';
      el.click();
      return 'Clicked ' + el.getAttribute('href');
    })()
  `);
  console.log('Click result:', clickRes);

  await new Promise(r => setTimeout(r, 3000));

  const info2 = await evalJs(`
    ({
      currentHash: window.location.hash,
      pageTitle: document.getElementById('page-title') ? document.getElementById('page-title').textContent : null,
      viewHtmlSnippet: document.getElementById('view') ? document.getElementById('view').innerHTML.substring(0, 300) : null
    })
  `);
  console.log('State after clicking Pharmacy:', JSON.stringify(info2, null, 2));

  // Also let's test directly calling APP.navigate('pharmacy')
  console.log('Now directly evaluating APP.navigate("pharmacy")...');
  await evalJs(`window.APP.navigate('pharmacy');`);
  await new Promise(r => setTimeout(r, 3000));

  const info3 = await evalJs(`
    ({
      currentHash: window.location.hash,
      pageTitle: document.getElementById('page-title') ? document.getElementById('page-title').textContent : null,
      viewHtmlSnippet: document.getElementById('view') ? document.getElementById('view').innerHTML.substring(0, 300) : null
    })
  `);
  console.log('State after APP.navigate("pharmacy"):', JSON.stringify(info3, null, 2));

  ws.close();
  try { proc.kill(); } catch (e) {}
  process.exit(0);
}

test().catch(e => { console.error('Test error:', e); process.exit(1); });
