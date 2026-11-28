'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA = path.join(process.env.TEMP, 'chrome_cdp_profile_purchase_' + Date.now());
const PORT = 9333;
const ARTIFACT_DIR = 'C:\\Users\\madha\\.gemini\\antigravity\\brain\\62d696ed-9da0-4fb2-89f3-652863793ac9';

async function main() {
  console.log('Spawning Chrome for CDP screenshot automation...');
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
    await new Promise((resolve) => {
      ws.onopen = resolve;
    });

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

    console.log('--- 1. Owner flow ---');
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
    await new Promise((r) => setTimeout(r, 1500));

    // Check for branch prompt if any
    await evaluate(`
      (() => {
        const branchBtn = document.querySelector('.branch-card, [data-branch], button.branch-btn');
        if (branchBtn) branchBtn.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    // Navigate to pharmacy/stock
    await send('Page.navigate', { url: 'http://localhost:3011/#/pharmacy' });
    await new Promise((r) => setTimeout(r, 2000));

    // Ensure we are on the Goods received tab / purchases view
    await evaluate(`
      (() => {
        const tabs = Array.from(document.querySelectorAll('.tab, [data-tab], .tabs a, nav a'));
        const grnTab = tabs.find(t => t.textContent.includes('Goods') || t.textContent.includes('Purchases'));
        if (grnTab) grnTab.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    // Open first purchase
    const opened = await evaluate(`
      (() => {
        const btn = document.querySelector('[data-grn]');
        if (btn) {
          btn.click();
          return true;
        }
        return false;
      })()
    `);
    console.log('Clicked open on purchase:', opened);
    await new Promise((r) => setTimeout(r, 1500));

    const shot1 = path.join(ARTIFACT_DIR, 'owner-purchase-modal-with-edit-btn.png');
    await captureScreenshot(shot1);

    // Click "✏ Edit & Update" button
    const clickedEdit = await evaluate(`
      (() => {
        const editBtn = document.querySelector('[data-act="edit"]');
        if (editBtn) {
          editBtn.click();
          return true;
        }
        return false;
      })()
    `);
    console.log('Clicked edit button:', clickedEdit);
    await new Promise((r) => setTimeout(r, 1500));

    const shot2 = path.join(ARTIFACT_DIR, 'owner-purchase-edit-modal.png');
    await captureScreenshot(shot2);

    // Close modal
    await evaluate(`
      (() => {
        const closeBtn = document.querySelector('[data-act="__close"]');
        if (closeBtn) closeBtn.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 800));

    // Now test Pharmacist perspective
    console.log('--- 2. Pharmacist flow ---');
    await evaluate(`
      (() => {
        if (window.APP && window.APP.logout) window.APP.logout();
        else localStorage.clear();
      })()
    `);
    await send('Page.navigate', { url: 'http://localhost:3011/#/login' });
    await new Promise((r) => setTimeout(r, 1200));

    // Sign in as pharmacist
    await evaluate(`
      (async () => {
        const u = document.querySelector('input[type="text"], input[type="email"], #login-user, input[name="username"]');
        if (u) {
          u.value = 'pharmacy@samiha.local';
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
    await new Promise((r) => setTimeout(r, 1500));

    await send('Page.navigate', { url: 'http://localhost:3011/#/pharmacy' });
    await new Promise((r) => setTimeout(r, 2000));

    // Switch to Purchases tab
    await evaluate(`
      (() => {
        const tabs = Array.from(document.querySelectorAll('.tab, [data-tab], .tabs a, nav a, button'));
        const puTab = tabs.find(t => t.textContent.trim() === 'Purchases' || t.textContent.includes('Goods'));
        if (puTab) puTab.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    await evaluate(`
      (() => {
        const btn = document.querySelector('[data-grn]');
        if (btn) btn.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));

    const shot3 = path.join(ARTIFACT_DIR, 'pharmacist-purchase-modal-no-edit-btn.png');
    await captureScreenshot(shot3);

    ws.close();
    console.log('Verification completed successfully!');
  } finally {
    try {
      proc.kill();
    } catch (e) {}
    try {
      fs.rmSync(USER_DATA, { recursive: true, force: true });
    } catch (e) {}
  }
}

main().catch((err) => {
  console.error('Fatal CDP error:', err);
  process.exit(1);
});
