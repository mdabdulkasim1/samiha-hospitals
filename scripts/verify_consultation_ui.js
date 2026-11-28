const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const auth = require('../src/lib/auth');
const config = require('../src/config');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userDataDir = path.join(__dirname, '..', '.tmp_chrome_user_data');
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
    '--remote-debugging-port=9333',
    `--user-data-dir=${userDataDir}`,
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,900',
    'about:blank'
  ]);

  let killed = false;
  const cleanup = () => {
    if (!killed) {
      killed = true;
      try { chromeProc.kill(); } catch {}
    }
  };
  process.on('exit', cleanup);

  try {
    // Wait for CDP to be ready
    let targets = null;
    for (let i = 0; i < 20; i++) {
      await sleep(400);
      try {
        const res = await fetch('http://127.0.0.1:9333/json/list');
        if (res.ok) {
          targets = await res.json();
          if (targets.length) break;
        }
      } catch {}
    }

    if (!targets || !targets.length) throw new Error('Chrome CDP failed to start on 9333');

    const pageTarget = targets.find(t => t.type === 'page') || targets[0];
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

    // Set cookie
    await send('Network.setCookie', {
      name: config.session.cookieName,
      value: session.token,
      domain: 'localhost',
      path: '/'
    });

    // Navigate to consultation for visit 147 (Arsh)
    console.log('Navigating to http://localhost:3011/#/consult?visitId=147');
    await send('Page.navigate', { url: 'http://localhost:3011/#/consult?visitId=147' });
    await sleep(2500);

    // Capture screenshot of consultation page showing the vitals card
    const consultShot = await send('Page.captureScreenshot', { format: 'png' });
    const consultShotPath = path.join(artifactsDir, 'consultation_vitals_displayed.png');
    fs.writeFileSync(consultShotPath, Buffer.from(consultShot.data, 'base64'));
    console.log('Saved consultation vitals screenshot to:', consultShotPath);

    ws.close();
    console.log('Verification completed successfully!');
    return;

    // Scroll down to the prescription table
    await send('Runtime.evaluate', {
      expression: `document.querySelector('#rx-list').scrollIntoView({ behavior: 'instant', block: 'center' });`
    });
    await sleep(400);

    // Capture screenshot of consultation page showing the prescription table
    const tableShot = await send('Page.captureScreenshot', { format: 'png' });
    const tableShotPath = path.join(artifactsDir, 'consultation_prescription_table.png');
    fs.writeFileSync(tableShotPath, Buffer.from(tableShot.data, 'base64'));
    console.log('Saved prescription table screenshot to:', tableShotPath);

    // Click "+ Add medicine"
    await send('Runtime.evaluate', {
      expression: `document.querySelector('#add-rx').click();`
    });
    await sleep(800);

    // Search and select drug
    await send('Runtime.evaluate', {
      expression: `
        const searchInput = document.querySelector('#rx-search-input');
        searchInput.value = 'COMBIFLAM';
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      `
    });
    await sleep(500);

    await send('Runtime.evaluate', {
      expression: `
        const first = document.querySelector('#rx-picker-list [data-drug-id]');
        if (first) first.click();
      `
    });
    await sleep(600);

    // Capture screenshot of the modal with 1-0-1 dosage builder
    const modalShot = await send('Page.captureScreenshot', { format: 'png' });
    const modalShotPath = path.join(artifactsDir, 'add_medicine_modal_dosage_builder.png');
    fs.writeFileSync(modalShotPath, Buffer.from(modalShot.data, 'base64'));
    console.log('Saved modal dosage builder screenshot to:', modalShotPath);

    // Close modal
    await send('Runtime.evaluate', { expression: `UI.closeModal();` });
    await sleep(400);

    // Scroll to Actions to see and click print
    await send('Runtime.evaluate', {
      expression: `
        // Intercept UI.printSheet or UI.print to grab the rendered HTML
        window._lastPrintedHtml = null;
        const origPrintSheet = UI.printSheet;
        UI.printSheet = function(html, title) {
          window._lastPrintedHtml = html;
          return origPrintSheet.call(this, html, title);
        };
        document.querySelector('#print-rx').click();
      `
    });
    await sleep(600);

    const printHtmlResult = await send('Runtime.evaluate', {
      expression: `window._lastPrintedHtml`,
      returnByValue: true
    });
    if (printHtmlResult.result && printHtmlResult.result.value) {
      const printHtmlPath = path.join(artifactsDir, 'consultation_prescription_print_preview.html');
      fs.writeFileSync(printHtmlPath, printHtmlResult.result.value);
      console.log('Saved print HTML to:', printHtmlPath);

      // Navigate page to this HTML data URL to take a screenshot of the print sheet
      const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>${printHtmlResult.result.value}</body></html>`;
      const b64 = Buffer.from(fullHtml).toString('base64');
      await send('Page.navigate', { url: `data:text/html;charset=utf-8;base64,${b64}` });
      await sleep(1000);
      const printShot = await send('Page.captureScreenshot', { format: 'png' });
      const printShotPath = path.join(artifactsDir, 'consultation_prescription_print_sheet.png');
      fs.writeFileSync(printShotPath, Buffer.from(printShot.data, 'base64'));
      console.log('Saved print sheet screenshot to:', printShotPath);
    }

    ws.close();
    console.log('Verification completed successfully!');
  } finally {
    cleanup();
  }
})();
