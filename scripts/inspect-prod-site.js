'use strict';
const https = require('https');

https.get('https://app.samihahospitals.com/', (res) => {
  console.log('Production URL status:', res.statusCode);
  console.log('Headers:', res.headers);
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    console.log('Page length:', data.length);
    const lines = data.split('\n');
    lines.forEach(l => {
      if (l.includes('<script') || l.includes('pharmacy') || l.includes('stock')) {
        console.log('  ' + l.trim());
      }
    });
  });
}).on('error', err => console.error('Error fetching production:', err.message));
