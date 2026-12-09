const mysql = require('mysql2/promise');

// One shared connection pool for the whole app.
// dateStrings: true  -> DATE/DATETIME columns come back as plain strings
//                       ('2026-12-01' / '2026-12-01 08:00:00'), exactly like API.md.
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'medcare',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
  // MySQL 8+/9 uses caching_sha2_password. This is useful for local-only
  // development when TLS is not configured; keep it opt-in in production.
  ...(process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' ? { allowPublicKeyRetrieval: true } : {}),
});

// Usage in routes:
//   const [rows] = await pool.query('SELECT * FROM users WHERE id = ?', [id]);
//   (always use ? placeholders, never build SQL by joining strings)
//
// For the give-dose transaction (Person A) you will need a single connection:
//   const conn = await pool.getConnection();
//   try { await conn.beginTransaction(); ...; await conn.commit(); }
//   catch (e) { await conn.rollback(); throw e; }
//   finally { conn.release(); }

module.exports = pool;
