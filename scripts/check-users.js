'use strict';
const mysql = require('mysql2/promise');
const config = require('../src/config');

async function main() {
  const conn = await mysql.createConnection({
    host: config.mysql ? config.mysql.host : 'localhost',
    user: config.mysql ? config.mysql.user : 'root',
    password: config.mysql ? config.mysql.password : '',
    database: config.mysql ? config.mysql.database : 'samiha-polyclinic',
  });
  const [users] = await conn.query('SELECT id, staff_code, name, email, role FROM users');
  console.log('All Users:');
  console.table(users);
  await conn.end();
}
main();
