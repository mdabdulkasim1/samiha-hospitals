'use strict';
const http = require('http');

async function test() {
  const loginData = JSON.stringify({ username: 'PHR01', password: 'samiha@123' });
  const loginReq = http.request({
    hostname: 'localhost',
    port: 3011,
    path: '/api/auth/login',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(loginData),
    },
  }, (res) => {
    let raw = '';
    res.on('data', c => raw += c);
    res.on('end', () => {
      console.log('Login status:', res.statusCode, raw);
      const cookie = res.headers['set-cookie'];
      if (!cookie) {
        console.error('No cookie returned!');
        return;
      }
      http.request({
        hostname: 'localhost',
        port: 3011,
        path: '/api/pharmacy/drugs?limit=all',
        method: 'GET',
        headers: { 'Cookie': cookie },
      }, (res2) => {
        let data = '';
        res2.on('data', c => data += c);
        res2.on('end', () => {
          const drugs = JSON.parse(data);
          console.log('Total drugs returned:', drugs.length);
          const withCombo = drugs.filter(d => d.combo);
          console.log('Drugs with combo:', withCombo.length);
          const abmox = drugs.find(d => d.name.includes('ABMOX'));
          console.log('ABMOX sample:', {
            id: abmox.id,
            name: abmox.name,
            combo: abmox.combo,
            generic_name: abmox.generic_name,
            mfr: abmox.mfr
          });
          const aceday = drugs.find(d => d.name.includes('ACEDAY'));
          console.log('ACEDAY sample:', {
            id: aceday.id,
            name: aceday.name,
            combo: aceday.combo,
            generic_name: aceday.generic_name
          });

          // Test search by combo text
          http.request({
            hostname: 'localhost',
            port: 3011,
            path: '/api/pharmacy/drugs?q=CLAVULANATE',
            method: 'GET',
            headers: { 'Cookie': cookie },
          }, (res3) => {
            let data3 = '';
            res3.on('data', c => data3 += c);
            res3.on('end', () => {
              const searchResults = JSON.parse(data3);
              console.log('Search "CLAVULANATE" returned:', searchResults.map(r => ({ id: r.id, name: r.name, combo: r.combo })));
            });
          }).end();
        });
      }).end();
    });
  });
  loginReq.write(loginData);
  loginReq.end();
}

test().catch(console.error);
