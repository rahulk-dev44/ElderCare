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

  res.json({
    residents: Number(residents.n),
    caregivers: Number(caregivers.n),
    doses_today: doses,
    low_stock_count: Number(low.n),
    expiring_soon_count: Number(expiring.n),
  });
}));

module.exports = router;
