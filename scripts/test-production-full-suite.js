'use strict';
/**
 * Executes the comprehensive 18-module automated test suite directly against
 * the REMOTE PRODUCTION DATABASE (samihahospitals_app_db @ 76.13.243.217).
 *
 * Workflow:
 * 1. Boots an application instance bound to .env.production on ephemeral port 3020.
 * 2. Runs all 59 end-to-end test cases across all 18 hospital modules.
 * 3. Records every request/response transaction in JSON, HTML, and Markdown reports.
 * 4. Ensures all test fixtures and transactions are automatically cleaned up.
 * 5. Verifies database cleanliness and integrity post-test.
 */
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

process.env.ENV_FILE = '.env.production';
process.env.NODE_ENV = 'production';
process.env.PORT = '3020';

const config = require('../src/config');
const app = require('../src/server');

console.log('='.repeat(70));
console.log('  STARTING PRODUCTION TEST RUNNER');
console.log(`  Target DB Host: ${config.mysql.host}:${config.mysql.port} / ${config.mysql.database}`);
console.log(`  Target DB User: ${config.mysql.user}`);
console.log('='.repeat(70));

const server = app.listen(3020, async () => {
  console.log('  [✓] Test server listening on http://localhost:3020');

  const env = {
    ...process.env,
    ENV_FILE: '.env.production',
    NODE_ENV: 'production',
    TEST_BASE_URL: 'http://localhost:3020',
  };

  const suitePath = path.resolve(__dirname, '..', 'tests', 'automation-suite.js');
  console.log(`  [i] Spawning automation suite: ${suitePath}\n`);

  const child = spawn(process.execPath, [suitePath], {
    env,
    stdio: 'inherit',
  });

  child.on('close', (code) => {
    console.log(`\n  [i] Automation suite finished with exit code ${code}`);
    server.close(() => {
      console.log('  [✓] Test server stopped.');
      process.exit(code);
    });
  });

  child.on('error', (err) => {
    console.error('  [✗] Failed to spawn test suite:', err);
    server.close(() => process.exit(1));
  });
});
