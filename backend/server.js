require('dotenv').config({ quiet: true });

// Fail fast with a clear message if the .env file is missing or incomplete
if (!process.env.JWT_SECRET) {
  console.error('Missing JWT_SECRET. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = require('./src/app');
const pool = require('./src/config/db');

const PORT = process.env.PORT || 5000;

async function start() {
  try {
    await pool.query('SELECT 1'); // is MySQL reachable and is the password right?
    console.log('Database connected');
  } catch (err) {
    console.error('Cannot connect to MySQL:', err.message);
    console.error('Check DB_* values in .env and that you ran schema.sql');
    process.exit(1);
  }

  // Person A: start the cron jobs here later, e.g.
  require('./src/jobs/doseScheduler').start();

  app.listen(PORT, () => console.log(`API running at http://localhost:${PORT}/api`));
}

start();
