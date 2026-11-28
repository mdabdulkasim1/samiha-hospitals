'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(process.env.TEMP, 'chrome_cdp_profile_purchases_tab_' + Date.now());
const PORT = 9339;
const ARTIFACT_DIR = 'C:\\Users\\madha\\.gemini\\antigravity\\brain\\62d696ed-9da0-4fb2-89f3-652863793ac9';

async function main() {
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

  try {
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

    async function captureScreenshot(filepath) {
      const res = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(filepath, Buffer.from(res.data, 'base64'));
      console.log('Saved screenshot:', filepath);
    }

    await send('Page.enable');
    await send('Runtime.enable');

    // Sign in as owner
    await send('Page.navigate', { url: 'http://localhost:3011/#/login' });
    await new Promise((r) => setTimeout(r, 1200));

    await evaluate(`
      (async () => {
        const u = document.querySelector('input[type="text"], input[type="email"], #login-user, input[name="username"]');
        if (u) { u.value = 'owner@samiha.local'; u.dispatchEvent(new Event('input', { bubbles: true })); }
        const p = document.querySelector('input[type="password"]');
        if (p) { p.value = 'samiha@123'; p.dispatchEvent(new Event('input', { bubbles: true })); }
        const btn = document.querySelector('button[type="submit"], .btn-primary, button.btn');
        if (btn) btn.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    // Choose branch (Melapalayam)
    await evaluate(`
      (() => {
        const opt = document.querySelector('.branch-opt, [data-branch]');
        if (opt) opt.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 2000));

    // Navigate to stock/purchases
    await send('Page.navigate', { url: 'http://localhost:3011/#/stock?tab=purchases' });
    await new Promise((r) => setTimeout(r, 2000));

    // Click tab if needed
    await evaluate(`
      (() => {
        const tabs = Array.from(document.querySelectorAll('.tab, nav a, .tabs button, .tabs a, [data-tab]'));
        const pu = tabs.find(t => t.textContent.trim().toLowerCase().includes('purchases') || t.dataset.tab === 'purchases');
        if (pu) pu.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 2000));

    const shotPurchasesList = path.join(ARTIFACT_DIR, 'purchases_list_view.png');
    await captureScreenshot(shotPurchasesList);

    // Click the first "Open" button (PRIME LIFE SCIENCE)
    await evaluate(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Open');
        if (btns.length > 0) btns[0].click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    const shotModal = path.join(ARTIFACT_DIR, 'purchase_prime_life_grn_modal.png');
    await captureScreenshot(shotModal);

    // Close and open Dr Jas (3rd row)
    await evaluate(`
      (() => {
        const closeBtn = document.querySelector('[data-act="__close"]');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 800));

    await evaluate(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button')).filter(b => b.textContent.trim() === 'Open');
        if (btns.length >= 3) btns[2].click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    const shotJasModal = path.join(ARTIFACT_DIR, 'purchase_dr_jas_grn_modal.png');
    await captureScreenshot(shotJasModal);

    ws.close();
  } finally {
    try { proc.kill(); } catch (e) {}
  }
}

main().catch(console.error);
