'use strict';
const https = require('https');

https.get('https://app.samihahospitals.com/js/views/pharmacy.js?v=d59182559220', (res) => {
  console.log('Production pharmacy.js status:', res.statusCode);
  console.log('Headers:', res.headers);
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Length:', data.length);
    console.log('First 200 chars:', data.slice(0, 200));
    console.log('Last 200 chars:', data.slice(-200));
  });
}).on('error', err => console.error('Error fetching production pharmacy.js:', err.message));
