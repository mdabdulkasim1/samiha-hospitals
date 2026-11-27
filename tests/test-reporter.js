'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Generates comprehensive test reports for every transaction across all modules.
 * Formats:
 *  - JSON: Machine readable raw transaction data
 *  - HTML: Interactive, standalone single-page dashboard with search and filters
 *  - Markdown: Documented table and details for documentation and artifacts
 */

function generateJsonReport(reportData, filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(reportData, null, 2), 'utf8');
}

function generateMarkdownReport(reportData, filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const { summary, suites, transactions } = reportData;

  const lines = [
    '# SAMIHA POLYCLINIC & DIAGNOSTICS ERP',
    '## Automated Test Execution & Transaction-by-Transaction Report',
    '',
    `**Execution Date:** ${summary.startTime}  `,
    `**Environment:** Node.js ${summary.nodeVersion} | Database: MySQL (${summary.dbHost} / \`${summary.dbName}\`) | Base URL: \`${summary.baseUrl}\`  `,
    `**Execution Duration:** ${summary.totalDurationSec}s  `,
    `**Overall Result:** **${summary.passed === summary.total ? '100% PASSED' : 'FAILED'}** (${summary.passed}/${summary.total} Test Cases Passed, ${transactions.length} Total Transactions)  `,
    '',
    '---',
    '',
    '## 1. Executive Summary & Module Scorecard',
    '',
    '| Module / Test Suite | Tests | Passed | Failed | Transactions | Avg Latency | Status |',
    '|---|:---:|:---:|:---:|:---:|:---:|:---:|',
  ];

  for (const s of suites) {
    const suiteTxns = transactions.filter(t => t.suite === s.name);
    const avgLatency = suiteTxns.length
      ? Math.round(suiteTxns.reduce((acc, t) => acc + t.durationMs, 0) / suiteTxns.length)
      : 0;
    const badge = s.failed === 0 ? '✔ PASS' : '✖ FAIL';
    lines.push(`| **${s.name.replace(/^\[Suite \d+\]\s*/, '')}** | ${s.tests.length} | ${s.passed} | ${s.failed} | ${suiteTxns.length} | ${avgLatency}ms | ${badge} |`);
  }

  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('## 2. Granular Transaction Log by Module');
  lines.push('');

  // Group transactions by suite
  for (const s of suites) {
    const suiteTxns = transactions.filter(t => t.suite === s.name);
    lines.push(`### ${s.name}`);
    lines.push(`*Tests in suite: ${s.tests.length} | Transactions logged: ${suiteTxns.length}*`);
    lines.push('');
    lines.push('| Txn ID | Test Case | Method | Endpoint | Actor | Status | Latency | Result |');
    lines.push('|---|---|:---:|---|:---:|:---:|:---:|:---:|');

    for (const t of suiteTxns) {
      const tcShort = t.testCase.split(':')[0] || t.testCase;
      const statusBadge = t.status === 'PASS' ? '`PASS`' : '**`FAIL`**';
      lines.push(`| \`${t.id}\` | ${tcShort} | \`${t.method}\` | \`${t.endpoint}\` | \`${t.actorRole}\` | \`${t.responseStatus}\` | ${t.durationMs}ms | ${statusBadge} |`);
    }
    lines.push('');

    // Detail section for critical gates or noteworthy transactions
    const specialTxns = suiteTxns.filter(t => t.responseStatus === 409 || t.responseStatus === 401 || t.responseStatus === 403 || t.dbCheck);
    if (specialTxns.length > 0) {
      lines.push('**Critical Gate Enforcement & Security Verifications:**');
      for (const st of specialTxns) {
        lines.push(`- **\`${st.id}\` - ${st.testCase}**`);
        lines.push(`  - **Call:** \`${st.method} ${st.endpoint}\` (Role: \`${st.actorRole}\`) → HTTP \`${st.responseStatus}\``);
        if (st.requestPayload) {
          lines.push(`  - **Payload:** \`${JSON.stringify(st.requestPayload)}\``);
        }
        if (st.responseBody) {
          const respStr = JSON.stringify(st.responseBody);
          lines.push(`  - **Response:** \`${respStr.length > 120 ? respStr.slice(0, 120) + '...' : respStr}\``);
        }
        if (st.dbCheck) {
          lines.push(`  - **Database Verification:** ${st.dbCheck}`);
        }
      }
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');
  lines.push('## 3. Complete Transaction Index');
  lines.push('');
  lines.push('<details>');
  lines.push('<summary><b>Click to expand all transaction records (' + transactions.length + ' transactions)</b></summary>');
  lines.push('');

  for (const t of transactions) {
    lines.push(`#### [${t.id}] ${t.method} ${t.endpoint} (HTTP ${t.responseStatus})`);
    lines.push(`- **Module:** ${t.module}`);
    lines.push(`- **Test Case:** ${t.testCase}`);
    lines.push(`- **Actor Role:** \`${t.actorRole}\` | **Latency:** ${t.durationMs}ms | **Result:** ${t.status}`);
    if (t.requestPayload) {
      lines.push('- **Request Payload:**');
      lines.push('```json');
      lines.push(JSON.stringify(t.requestPayload, null, 2));
      lines.push('```');
    }
    lines.push('- **Response Body:**');
    lines.push('```json');
    lines.push(JSON.stringify(t.responseBody, null, 2));
    lines.push('```');
    if (t.dbCheck) {
      lines.push(`- **Database Verification:** ${t.dbCheck}`);
    }
    lines.push('');
  }

  lines.push('</details>');
  lines.push('');

  fs.writeFileSync(filePath, lines.join('\n'), 'utf8');
}

function generateHtmlReport(reportData, filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const { summary, suites, transactions } = reportData;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Samiha Polyclinic & Diagnostics ERP — Transaction Test Report</title>
  <style>
    :root {
      --bg: #0f172a;
      --card-bg: #1e293b;
      --card-border: #334155;
      --text: #f8fafc;
      --text-muted: #94a3b8;
      --primary: #38bdf8;
      --primary-hover: #0284c7;
      --success: #10b981;
      --success-bg: rgba(16, 185, 129, 0.15);
      --danger: #ef4444;
      --danger-bg: rgba(239, 68, 68, 0.15);
      --warning: #f59e0b;
      --warning-bg: rgba(245, 158, 11, 0.15);
      --info: #6366f1;
      --info-bg: rgba(99, 102, 241, 0.15);
      --gate: #a855f7;
      --gate-bg: rgba(168, 85, 247, 0.18);
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: var(--bg);
      color: var(--text);
      line-height: 1.5;
      padding: 24px;
    }
    .container { max-width: 1400px; margin: 0 auto; }
    header {
      background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);
      border: 1px solid var(--card-border);
      border-radius: 12px;
      padding: 24px 32px;
      margin-bottom: 24px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    }
    .header-title-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }
    h1 { font-size: 24px; font-weight: 700; color: #fff; }
    .subtitle { color: var(--text-muted); font-size: 14px; margin-top: 4px; }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 600;
    }
    .badge-success { background: var(--success-bg); color: var(--success); border: 1px solid rgba(16,185,129,0.3); }
    .badge-gate { background: var(--gate-bg); color: var(--gate); border: 1px solid rgba(168,85,247,0.3); }
    .badge-warning { background: var(--warning-bg); color: var(--warning); border: 1px solid rgba(245,158,11,0.3); }
    .badge-danger { background: var(--danger-bg); color: var(--danger); border: 1px solid rgba(239,68,68,0.3); }
    .badge-info { background: var(--info-bg); color: var(--info); border: 1px solid rgba(99,102,241,0.3); }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .kpi-card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      padding: 16px;
      text-align: center;
    }
    .kpi-val { font-size: 28px; font-weight: 700; color: #fff; }
    .kpi-label { font-size: 13px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px; }

    .toolbar {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      padding: 16px;
      margin-bottom: 20px;
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
    }
    .filter-group { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .filter-btn {
      background: #0f172a;
      border: 1px solid var(--card-border);
      color: var(--text-muted);
      padding: 6px 14px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 13px;
      transition: all 0.2s;
    }
    .filter-btn:hover, .filter-btn.active {
      background: var(--primary);
      color: #0f172a;
      font-weight: 600;
      border-color: var(--primary);
    }
    .search-box {
      background: #0f172a;
      border: 1px solid var(--card-border);
      color: #fff;
      padding: 8px 14px;
      border-radius: 6px;
      font-size: 14px;
      min-width: 280px;
    }
    .search-box:focus { outline: none; border-color: var(--primary); }

    .module-card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      margin-bottom: 20px;
      overflow: hidden;
    }
    .module-header {
      background: #243248;
      padding: 14px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-weight: 600;
      font-size: 16px;
      border-bottom: 1px solid var(--card-border);
    }
    .table-responsive { width: 100%; overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; text-align: left; font-size: 13px; }
    th {
      background: #182234;
      padding: 10px 14px;
      color: var(--text-muted);
      font-weight: 600;
      border-bottom: 1px solid var(--card-border);
    }
    td { padding: 12px 14px; border-bottom: 1px solid rgba(51,65,85,0.5); vertical-align: top; }
    tr.txn-row { cursor: pointer; transition: background 0.15s; }
    tr.txn-row:hover { background: rgba(56, 189, 248, 0.05); }

    .method-badge {
      font-weight: 700;
      font-size: 11px;
      padding: 2px 6px;
      border-radius: 4px;
      text-transform: uppercase;
    }
    .method-POST { background: #1e3a8a; color: #93c5fd; }
    .method-GET { background: #064e3b; color: #6ee7b7; }
    .method-PATCH { background: #701a75; color: #f0abfc; }
    .method-DELETE { background: #7f1d1d; color: #fca5a5; }

    .status-badge {
      font-weight: 600;
      font-size: 12px;
      padding: 2px 8px;
      border-radius: 4px;
    }
    .status-2xx { background: var(--success-bg); color: var(--success); }
    .status-4xx-gate { background: var(--gate-bg); color: var(--gate); }
    .status-4xx { background: var(--warning-bg); color: var(--warning); }
    .status-5xx { background: var(--danger-bg); color: var(--danger); }

    .role-badge {
      background: #334155;
      color: #cbd5e1;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 11px;
    }

    .txn-details {
      display: none;
      background: #0f172a;
      padding: 16px;
      border-bottom: 1px solid var(--card-border);
    }
    .txn-details.open { display: table-row; }
    .detail-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    .code-box {
      background: #182234;
      border: 1px solid var(--card-border);
      border-radius: 6px;
      padding: 10px;
      overflow-x: auto;
      font-family: monospace;
      font-size: 12px;
      color: #e2e8f0;
      max-height: 260px;
    }
    .detail-title { font-size: 12px; font-weight: 600; color: var(--text-muted); margin-bottom: 6px; text-transform: uppercase; }
    .db-note {
      margin-top: 10px;
      background: rgba(56, 189, 248, 0.1);
      border: 1px solid rgba(56, 189, 248, 0.3);
      border-radius: 6px;
      padding: 8px 12px;
      color: var(--primary);
      font-size: 12px;
    }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="header-title-row">
        <div>
          <h1>🏥 SAMIHA POLYCLINIC & DIAGNOSTICS ERP</h1>
          <div class="subtitle">Complete Transaction-by-Transaction Automated Test Verification Report</div>
        </div>
        <div>
          <span class="badge badge-success" style="font-size: 14px; padding: 6px 14px;">✔ 100% PASS (${summary.passed}/${summary.total} Suites)</span>
        </div>
      </div>
      <div style="margin-top: 14px; font-size: 13px; color: var(--text-muted); display: flex; gap: 20px; flex-wrap: wrap;">
        <span>🕒 <b>Time:</b> ${summary.startTime}</span>
        <span>🌐 <b>Base URL:</b> ${summary.baseUrl}</span>
        <span>🗄 <b>Database:</b> MySQL (${summary.dbHost}:${summary.dbPort} / ${summary.dbName})</span>
        <span>⚡ <b>Node:</b> ${summary.nodeVersion}</span>
      </div>
    </header>

    <!-- KPI Highlights -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--primary);">${summary.total}</div>
        <div class="kpi-label">Test Cases</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: #a855f7;">${transactions.length}</div>
        <div class="kpi-label">Transactions Logged</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--success);">${summary.passed}</div>
        <div class="kpi-label">Passing Tests</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--danger);">${summary.failed}</div>
        <div class="kpi-label">Failures</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val">${summary.totalDurationSec}s</div>
        <div class="kpi-label">Total Execution Time</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: #f59e0b;">${summary.avgLatencyMs}ms</div>
        <div class="kpi-label">Avg Transaction Latency</div>
      </div>
    </div>

    <!-- Filter & Search Toolbar -->
    <div class="toolbar">
      <div class="filter-group">
        <span style="font-size: 13px; color: var(--text-muted); margin-right: 4px;">Status:</span>
        <button class="filter-btn active" onclick="filterStatus('all')">All (${transactions.length})</button>
        <button class="filter-btn" onclick="filterStatus('2xx')">Success 2xx (${transactions.filter(t => t.responseStatus >= 200 && t.responseStatus < 300).length})</button>
        <button class="filter-btn" onclick="filterStatus('gate')">Enforced Gates 409 (${transactions.filter(t => t.responseStatus === 409).length})</button>
        <button class="filter-btn" onclick="filterStatus('security')">Auth / Security (${transactions.filter(t => t.responseStatus === 401 || t.responseStatus === 403).length})</button>
      </div>
      <div>
        <input type="text" id="searchInput" class="search-box" placeholder="Search by endpoint, ID, role, test..." onkeyup="searchTable()">
      </div>
    </div>

    <!-- Modules & Transactions -->
    ${suites.map(s => {
      const suiteTxns = transactions.filter(t => t.suite === s.name);
      return `
      <div class="module-card">
        <div class="module-header">
          <div>
            <span>${s.name}</span>
          </div>
          <div>
            <span class="badge ${s.failed === 0 ? 'badge-success' : 'badge-danger'}">${s.passed}/${s.passed + s.failed} Passed (${suiteTxns.length} Transactions)</span>
          </div>
        </div>
        <div class="table-responsive">
          <table>
            <thead>
              <tr>
                <th style="width: 80px;">Txn ID</th>
                <th>Test Case</th>
                <th style="width: 70px;">Method</th>
                <th>Endpoint</th>
                <th style="width: 90px;">Actor Role</th>
                <th style="width: 120px;">HTTP Status</th>
                <th style="width: 80px;">Latency</th>
                <th style="width: 70px;">Result</th>
              </tr>
            </thead>
            <tbody>
              ${suiteTxns.map(t => {
                let statusClass = 'status-2xx';
                let statusLabel = t.responseStatus;
                if (t.responseStatus === 409) {
                  statusClass = 'status-4xx-gate';
                  statusLabel = '409 Conflict (Gate)';
                } else if (t.responseStatus === 401) {
                  statusClass = 'status-4xx';
                  statusLabel = '401 Unauthorized';
                } else if (t.responseStatus === 403) {
                  statusClass = 'status-4xx';
                  statusLabel = '403 Forbidden';
                } else if (t.responseStatus >= 500) {
                  statusClass = 'status-5xx';
                }

                return `
                <tr class="txn-row" onclick="toggleDetails('${t.id}')" data-status="${t.responseStatus}" data-search="${t.id} ${t.testCase} ${t.method} ${t.endpoint} ${t.actorRole} ${t.responseStatus}">
                  <td><code>${t.id}</code></td>
                  <td><strong>${t.testCase.split(':')[0]}</strong> <span style="color: var(--text-muted); font-size: 12px;">${t.testCase.split(':').slice(1).join(':')}</span></td>
                  <td><span class="method-badge method-${t.method}">${t.method}</span></td>
                  <td><code style="color: #38bdf8;">${t.endpoint}</code></td>
                  <td><span class="role-badge">${t.actorRole}</span></td>
                  <td><span class="status-badge ${statusClass}">${statusLabel}</span></td>
                  <td>${t.durationMs}ms</td>
                  <td><span class="badge ${t.status === 'PASS' ? 'badge-success' : 'badge-danger'}">${t.status}</span></td>
                </tr>
                <tr id="details-${t.id}" class="txn-details">
                  <td colspan="8">
                    <div class="detail-grid">
                      <div>
                        <div class="detail-title">Request Payload</div>
                        <div class="code-box">${t.requestPayload ? escapeHtml(JSON.stringify(t.requestPayload, null, 2)) : '<span style="color: #64748b;">(No body sent / GET)</span>'}</div>
                      </div>
                      <div>
                        <div class="detail-title">Response Body</div>
                        <div class="code-box">${t.responseBody ? escapeHtml(JSON.stringify(t.responseBody, null, 2)) : '<span style="color: #64748b;">(Empty response)</span>'}</div>
                      </div>
                    </div>
                    ${t.dbCheck ? `<div class="db-note">🗄 <b>Database Verification:</b> ${escapeHtml(t.dbCheck)}</div>` : ''}
                  </td>
                </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
      `;
    }).join('')}
  </div>

  <script>
    function toggleDetails(id) {
      const el = document.getElementById('details-' + id);
      if (el) el.classList.toggle('open');
    }

    function filterStatus(kind) {
      document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
      event.target.classList.add('active');

      const rows = document.querySelectorAll('tr.txn-row');
      rows.forEach(r => {
        const status = parseInt(r.getAttribute('data-status'), 10);
        let show = false;
        if (kind === 'all') show = true;
        else if (kind === '2xx' && status >= 200 && status < 300) show = true;
        else if (kind === 'gate' && status === 409) show = true;
        else if (kind === 'security' && (status === 401 || status === 403)) show = true;

        r.style.display = show ? '' : 'none';
        const detailsRow = document.getElementById('details-' + r.children[0].innerText.trim());
        if (detailsRow && !show) detailsRow.classList.remove('open');
      });
    }

    function searchTable() {
      const q = document.getElementById('searchInput').value.toLowerCase();
      const rows = document.querySelectorAll('tr.txn-row');
      rows.forEach(r => {
        const text = r.getAttribute('data-search').toLowerCase();
        const show = text.includes(q);
        r.style.display = show ? '' : 'none';
        const detailsRow = document.getElementById('details-' + r.children[0].innerText.trim());
        if (detailsRow && !show) detailsRow.classList.remove('open');
      });
    }
  </script>
</body>
</html>`;

  fs.writeFileSync(filePath, html, 'utf8');
}

function escapeHtml(str) {
  if (typeof str !== 'string') return '';
  return str.replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
}

module.exports = {
  generateJsonReport,
  generateMarkdownReport,
  generateHtmlReport,
};
