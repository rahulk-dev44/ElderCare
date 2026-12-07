// Person A: background jobs (node-cron). See API.md section 9.
//   1) 00:00 daily     create today's pending doses
//   2) every 5 minutes top-up: catches prescriptions a doctor adds during the day
//                      (and fills the day in if the server was off at midnight)
//   3) every minute    mark doses more than 30 minutes late as 'missed'
// INSERT IGNORE + the UNIQUE key (schedule_id, scheduled_at) means running
// the create jobs again can never produce duplicates.
const cron = require('node-cron');
const pool = require('../config/db');

const CREATE_DOSES = `
  INSERT IGNORE INTO dose_logs (schedule_id, scheduled_at)
  SELECT s.id, TIMESTAMP(CURDATE(), s.time_of_day)
    FROM schedules s
    JOIN prescriptions p ON p.id = s.prescription_id
    JOIN residents r     ON r.id = p.resident_id AND r.is_active = 1
   WHERE p.is_active = 1
     AND p.start_date <= CURDATE()
     AND (p.end_date IS NULL OR p.end_date >= CURDATE())`;

// onlyUpcoming = true skips times that are already more than 30 minutes past,
// otherwise a mid-day top-up would create doses that are instantly 'missed'.
async function createDailyDoses({ onlyUpcoming = false, prescriptionId = null, conn = pool } = {}) {
  const params = [];
  let sql = CREATE_DOSES;
  if (prescriptionId !== null) {
    sql += ' AND p.id = ?';
    params.push(prescriptionId);
  }
  if (onlyUpcoming) {
    sql += ' AND TIMESTAMP(CURDATE(), s.time_of_day) > DATE_SUB(NOW(), INTERVAL 30 MINUTE)';
  }
  const [result] = await conn.query(sql, params);
  return result.affectedRows;
}

async function markMissedDoses() {
  const [result] = await pool.query(
    `UPDATE dose_logs
        SET status = 'missed', note = COALESCE(note, 'Not given in time')
      WHERE status = 'pending' AND scheduled_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE)`);
  return result.affectedRows;
}

// A failing job must never crash the server
function safe(name, fn) {
  return async () => {
    try {
      const n = await fn();
      if (n) console.log(`[scheduler] ${name}: ${n} row(s)`);
    } catch (err) {
      console.error(`[scheduler] ${name} failed:`, err.message);
    }
  };
}

function start() {
  const midnight = safe('create daily doses', () => createDailyDoses());
  const topUp = safe('top-up doses', () => createDailyDoses({ onlyUpcoming: true }));
  const missed = safe('mark missed', markMissedDoses);

  topUp(); // once on startup
  cron.schedule('0 0 * * *', midnight);
  cron.schedule('*/5 * * * *', topUp);
  cron.schedule('* * * * *', missed);
  console.log('Dose scheduler started');
}

module.exports = { start, createDailyDoses, markMissedDoses };
