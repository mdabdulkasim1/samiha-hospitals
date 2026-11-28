'use strict';
const https = require('https');

const views = [
  'dashboard', 'queue', 'display', 'patients', 'track', 'enquiries',
  'appointments', 'upcoming-appointments', 'myclinic', 'prescribe',
  'financial', 'clinical', 'lab', 'pharmacy', 'stock', 'consumables',
  'billing', 'rates', 'expenses', 'accounts', 'owner', 'owner-commercial',
  'owner-registers', 'owner-reports', 'assets', 'branches', 'access',
  'ipd', 'insurance', 'whatsapp', 'reports', 'workflow', 'staff',
  'schedule', 'account'
];

async function checkAll() {
  for (const v of views) {
    await new Promise((resolve) => {
      https.get(`https://app.samihahospitals.com/js/views/${v}.js?v=d59182559220`, (res) => {
        let data = '';
        res.on('data', chunk => data += chunk);
        res.on('end', () => {
          const firstLine = data.slice(0, 80).replace(/\r?\n/g, ' ');
          const registered = (data.match(/APP\.register\(['"]([^'"]+)['"]/g) || []).join(', ');
          console.log(`${v.padEnd(22)}: ${res.statusCode} | len: ${data.length.toString().padEnd(6)} | reg: ${registered || 'NONE'} | ${firstLine}`);
          resolve();
        });
      }).on('error', err => {
        console.error(`${v}: ERROR ${err.message}`);
        resolve();
      });
    });
  }
}

checkAll();
