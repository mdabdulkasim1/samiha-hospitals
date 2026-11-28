const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const auth = require('../src/lib/auth');
const config = require('../src/config');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = path.join(__dirname, '..', '.tmp_chrome_verify_letterhead');
const artifactsDir = 'C:\\Users\\madha\\.gemini\\antigravity\\brain\\62d696ed-9da0-4fb2-89f3-652863793ac9';

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

(async () => {
  if (!fs.existsSync(userDataDir)) fs.mkdirSync(userDataDir, { recursive: true });

  const session = auth.createSession(39, 1); // Dr. Imran Sheikh (DOC01), Branch 1 (Melapalayam Main Polyclinic)
  console.log('Session token:', session.token);

  const chromeProc = spawn(chromePath, [
    '--headless=new',
    '--remote-debugging-port=9337',
    `--user-data-dir=${userDataDir}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1200,950',
    'about:blank'
  ]);

  let killed = false;
  const cleanup = () => {
    if (!killed) {
      killed = true;
      try { chromeProc.kill(); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    }
  };
  process.on('exit', cleanup);
  process.on('SIGINT', cleanup);

  try {
    let targets = null;
    for (let i = 0; i < 25; i++) {
      await sleep(300);
      try {
        const res = await fetch('http://127.0.0.1:9337/json/list');
        if (res.ok) {
          targets = await res.json();
          if (targets.length) break;
        }
      } catch {}
    }

    if (!targets || !targets.length) throw new Error('Chrome CDP failed to start on 9337');

    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);

    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    let msgId = 1;
    const callbacks = new Map();
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (callbacks.has(data.id)) {
        const cb = callbacks.get(data.id);
        callbacks.delete(data.id);
        if (data.error) cb.reject(data.error);
        else cb.resolve(data.result);
      }
    };

    function send(method, params = {}) {
      return new Promise((resolve, reject) => {
        const id = msgId++;
        callbacks.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');

    await send('Network.setCookie', {
      name: config.session.cookieName,
      value: session.token,
      domain: 'localhost',
      path: '/'
    });

    console.log('Navigating to http://localhost:3011/#/consult?visitId=147');
    await send('Page.navigate', { url: 'http://localhost:3011/#/consult?visitId=147' });
    await sleep(2000);

    // Add a medicine
    await send('Runtime.evaluate', {
      expression: `(() => {
        const addBtn = document.querySelector('#add-rx');
        if (addBtn) addBtn.click();
      })()`
    });
    await sleep(600);

    await send('Runtime.evaluate', {
      expression: `(() => {
        const inp = document.querySelector('#rx-search-input');
        if (inp) {
          inp.value = 'COMBIFLAM';
          inp.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()`
    });
    await sleep(500);

    await send('Runtime.evaluate', {
      expression: `(() => {
        const item = document.querySelector('#rx-picker-list [data-drug-id]');
        if (item) item.click();
      })()`
    });
    await sleep(500);

    await send('Runtime.evaluate', {
      expression: `(() => {
        const submit = document.querySelector('#rx-modal-submit');
        if (submit) submit.click();
      })()`
    });
    await sleep(600);

    // Also add a diagnosis
    await send('Runtime.evaluate', {
      expression: `(() => {
        const addDx = document.querySelector('#add-dx');
        if (addDx) addDx.click();
      })()`
    });
    await sleep(400);

    await send('Runtime.evaluate', {
      expression: `(() => {
        const search = document.querySelector('#dx-search-input');
        if (search) {
          search.value = 'Typhoid';
          search.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()`
    });
    await sleep(400);

    await send('Runtime.evaluate', {
      expression: `(() => {
        const firstDx = document.querySelector('#dx-picker-list [data-code]');
        if (firstDx) firstDx.click();
      })()`
    });
    await sleep(500);

    // Fill advice and follow-up
    await send('Runtime.evaluate', {
      expression: `(() => {
        const advice = document.querySelector('textarea[name="advice"]');
        if (advice) advice.value = 'Plenty of oral fluids, bed rest, review if fever persists.';
        const fup = document.querySelector('input[name="followUpDays"]');
        if (fup) fup.value = '5';
      })()`
    });
    await sleep(300);

    // Hook UI.printSheet and click print
    const evalRes = await send('Runtime.evaluate', {
      expression: `(() => {
        window._printedHtml = null;
        window._printedTitle = null;
        const origPrintSheet = UI.printSheet;
        UI.printSheet = function(html, title, winRef, opts) {
          window._printedHtml = html;
          window._printedTitle = title;
          window._printedOpts = opts;
          return origPrintSheet.call(this, html, title, winRef, opts);
        };
        const btn = document.querySelector('#print-rx');
        if (!btn) return 'NO_PRINT_BTN';
        btn.click();
        return 'CLICKED';
      })()`,
      returnByValue: true
    });
    console.log('Click print result:', evalRes.result.value);
    await sleep(600);

    const captured = await send('Runtime.evaluate', {
      expression: `({ html: window._printedHtml, title: window._printedTitle, opts: window._printedOpts })`,
      returnByValue: true
    });

    if (!captured.result || !captured.result.value || !captured.result.value.html) {
      throw new Error('Failed to capture printedHtml from UI.printSheet');
    }

    const { html, title, opts } = captured.result.value;
    console.log('Captured HTML length:', html.length, 'Title:', title, 'Opts:', opts);

    // Construct full HTML document for preview
    const fullHtmlDoc = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${title || 'Prescription Print'}</title>
</head>
<body>
  ${html}
</body>
</html>`;

    const previewHtmlPath = path.join(artifactsDir, 'prescription_letterhead_preview.html');
    fs.writeFileSync(previewHtmlPath, fullHtmlDoc);
    console.log('Saved preview HTML to:', previewHtmlPath);

    // Navigate to this HTML
    const b64 = Buffer.from(fullHtmlDoc).toString('base64');
    await send('Page.navigate', { url: `data:text/html;charset=utf-8;base64,${b64}` });
    await sleep(1000);

    // Capture screen preview screenshot (shows toolbar + 32mm guide + A5 sheet)
    const screenShot = await send('Page.captureScreenshot', { format: 'png' });
    const screenShotPath = path.join(artifactsDir, 'prescription_letterhead_screen.png');
    fs.writeFileSync(screenShotPath, Buffer.from(screenShot.data, 'base64'));
    console.log('Saved screen preview screenshot to:', screenShotPath);

    // Now switch to print media emulation to capture how it looks when sent to printer
    await send('Emulation.setEmulatedMedia', { media: 'print' });
    await sleep(500);

    const printShot = await send('Page.captureScreenshot', { format: 'png' });
    const printShotPath = path.join(artifactsDir, 'prescription_letterhead_print.png');
    fs.writeFileSync(printShotPath, Buffer.from(printShot.data, 'base64'));
    console.log('Saved print emulation screenshot to:', printShotPath);

    // Reset emulated media
    await send('Emulation.setEmulatedMedia', { media: '' });

    // Also toggle to "Plain paper" to verify switching works
    await send('Runtime.evaluate', {
      expression: `(() => {
        const plainRadio = document.querySelector('input[value="plain"]');
        if (plainRadio) {
          plainRadio.checked = true;
          plainRadio.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`
    });
    await sleep(600);

    const plainScreenShot = await send('Page.captureScreenshot', { format: 'png' });
    const plainScreenShotPath = path.join(artifactsDir, 'prescription_plain_screen.png');
    fs.writeFileSync(plainScreenShotPath, Buffer.from(plainScreenShot.data, 'base64'));
    console.log('Saved plain paper screen preview screenshot to:', plainScreenShotPath);

    ws.close();
    console.log('All verification tasks succeeded!');
  } finally {
    cleanup();
  }
})();
