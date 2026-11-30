'use strict';
const mysql = require('mysql2/promise');
const config = require('../src/config');
(async () => {
  const conn = await mysql.createConnection(config.mysql);
  const [rows] = await conn.query('SELECT id, staff_code, name, email, role FROM users');
  console.log(rows);
  await conn.end();
})();
