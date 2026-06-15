const mysql = require('mysql2/promise');
require('dotenv').config();

const isRemote = process.env.DB_HOST && process.env.DB_HOST !== 'localhost';

const pool = mysql.createPool({
  host:     process.env.DB_HOST || 'localhost',
  port:     process.env.DB_PORT || 3306,
  user:     process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'swahilipot_attendance',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
  ssl: isRemote ? { rejectUnauthorized: false } : false
});

// Quick health check on startup (optional — logs a warning if DB is unreachable)
pool.getConnection()
  .then(conn => {
    console.log('✓ MySQL connected — database is live.');
    conn.release();
  })
  .catch(err => {
    console.warn('⚠ MySQL connection failed — check your .env credentials:', err.message);
  });

module.exports = pool;
