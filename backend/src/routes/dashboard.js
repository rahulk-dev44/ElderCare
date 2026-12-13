// GET /api/dashboard/summary  (manager)  see API.md section 10
// Person A wrote the dose counts; the stock counts are plain SQL here too.
// Person C: if you want to change how low stock / expiring are counted, edit below.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../utils/errors');

const router = express.Router();

router.get('/summary', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const [[residents]] = await pool.query('SELECT COUNT(*) AS n FROM residents WHERE is_active = 1');
  const [[caregivers]] = await pool.query(
    "SELECT COUNT(*) AS n FROM users WHERE role = 'caregiver' AND is_active = 1");

  const [doseRows] = await pool.query(
    `SELECT status, COUNT(*) AS n FROM dose_logs
      WHERE scheduled_at >= CURDATE() AND scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
      GROUP BY status`);
  const doses = { total: 0, given: 0, pending: 0, missed: 0 };
  for (const row of doseRows) {
    doses[row.status] = Number(row.n);
    doses.total += Number(row.n);
  }

  const [[low]] = await pool.query(
    'SELECT COUNT(*) AS n FROM medicines WHERE is_active = 1 AND stock <= low_stock_limit');
  const [[expiring]] = await pool.query(
    `SELECT COUNT(*) AS n FROM medicines
      WHERE is_active = 1 AND expiry_date IS NOT NULL
        AND expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)`);

  const [[runningOut]] = await pool.query(
    `SELECT COUNT(*) AS n
       FROM (
         SELECT m.id, m.stock,
                COALESCE(SUM(p.quantity_per_dose), 0) AS daily_usage
           FROM medicines m
           JOIN prescriptions p ON p.medicine_id = m.id AND p.is_active = 1 AND p.is_prn = 0
                               AND p.start_date <= CURDATE()
                               AND (p.end_date IS NULL OR p.end_date >= CURDATE())
           JOIN residents r ON r.id = p.resident_id AND r.is_active = 1
           JOIN schedules s ON s.prescription_id = p.id AND s.is_active = 1
          WHERE m.is_active = 1
          GROUP BY m.id, m.stock
         HAVING daily_usage > 0 AND FLOOR(m.stock / daily_usage) <= 7
       ) sub`);

  const [[adh]] = await pool.query(
    `SELECT SUM(status = 'given') AS given_count,
            SUM(status = 'missed') AS missed_count
       FROM dose_logs
      WHERE status IN ('given', 'missed')
        AND scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
        AND scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)`);
  const adhGiven = Number(adh.given_count || 0);
  const adhMissed = Number(adh.missed_count || 0);
  const adhTotal = adhGiven + adhMissed;

  res.json({
    residents: Number(residents.n),
    caregivers: Number(caregivers.n),
    doses_today: doses,
    low_stock_count: Number(low.n),
    expiring_soon_count: Number(expiring.n),
    running_out_soon_count: Number(runningOut.n),
    adherence_7d: {
      given: adhGiven,
      missed: adhMissed,
      pct: adhTotal > 0 ? Math.round((adhGiven * 100) / adhTotal) : null,
    },
  });
}));

module.exports = router;
