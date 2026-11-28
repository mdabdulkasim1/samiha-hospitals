'use strict';
const https = require('https');

https.get('https://app.samihahospitals.com/js/views/billing.js?v=d59182559220', (res) => {
  console.log('Production billing.js status:', res.statusCode);
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Length:', data.length);
    console.log('First 200 chars:', data.slice(0, 200));
  });
});
