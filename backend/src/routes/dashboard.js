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
  const doses = { total: 0, given: 0, pending: 0, missed: 0, held: 0 };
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

// GET /api/dashboard/analytics  (manager, doctor)
// 7-day adherence by caregiver & resident, missed-time breakdown, abnormal latest vitals, and open incidents.
router.get('/analytics', authenticate, requireRole('manager', 'doctor'), asyncHandler(async (req, res) => {
  const [[cgRows], [resRows], [winRows], [vitalRows], [incRows]] = await Promise.all([
    pool.query(
      `SELECT u.id, u.name,
              SUM(d.status = 'given') AS given_count,
              SUM(d.status = 'missed') AS missed_count
         FROM users u
         LEFT JOIN residents r     ON r.caregiver_id = u.id AND r.is_active = 1
         LEFT JOIN prescriptions p ON p.resident_id = r.id
         LEFT JOIN schedules s     ON s.prescription_id = p.id
         LEFT JOIN dose_logs d     ON d.schedule_id = s.id
                                  AND d.status IN ('given', 'missed')
                                  AND d.scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
                                  AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        WHERE u.role = 'caregiver' AND u.is_active = 1
        GROUP BY u.id, u.name
        ORDER BY u.name`
    ),
    pool.query(
      `SELECT r.id, r.name,
              SUM(d.status = 'given') AS given_count,
              SUM(d.status = 'missed') AS missed_count
         FROM residents r
         LEFT JOIN prescriptions p ON p.resident_id = r.id
         LEFT JOIN schedules s     ON s.prescription_id = p.id
         LEFT JOIN dose_logs d     ON d.schedule_id = s.id
                                  AND d.status IN ('given', 'missed')
                                  AND d.scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
                                  AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        WHERE r.is_active = 1
        GROUP BY r.id, r.name
        ORDER BY r.name`
    ),
    pool.query(
      `SELECT CASE
                WHEN HOUR(d.scheduled_at) BETWEEN 5 AND 11 THEN 'morning'
                WHEN HOUR(d.scheduled_at) BETWEEN 12 AND 16 THEN 'afternoon'
                WHEN HOUR(d.scheduled_at) BETWEEN 17 AND 20 THEN 'evening'
                ELSE 'night'
              END AS time_window,
              COUNT(*) AS n
         FROM dose_logs d
        WHERE d.status = 'missed'
          AND d.scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
          AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        GROUP BY time_window`
    ),
    pool.query(
      `SELECT v.resident_id, r.name AS resident_name, v.recorded_at,
              v.systolic_bp, v.diastolic_bp, v.blood_sugar, v.temperature_c, v.pulse_bpm, v.spo2_pct
         FROM resident_vitals v
         JOIN (
           SELECT resident_id, MAX(id) AS max_id FROM resident_vitals GROUP BY resident_id
         ) latest ON latest.max_id = v.id
         JOIN residents r ON r.id = v.resident_id AND r.is_active = 1
        WHERE v.systolic_bp >= 140 OR v.diastolic_bp >= 90 OR v.systolic_bp < 95
           OR v.spo2_pct < 94 OR v.temperature_c >= 38.0
           OR v.blood_sugar >= 200 OR v.blood_sugar < 70
        ORDER BY v.recorded_at DESC`
    ),
    pool.query(
      `SELECT i.id, i.resident_id, r.name AS resident_name, i.incident_type, i.severity, i.title, i.occurred_at
         FROM resident_incidents i
         JOIN residents r ON r.id = i.resident_id AND r.is_active = 1
        WHERE i.status = 'open'
        ORDER BY FIELD(i.severity, 'high', 'medium', 'low'), i.occurred_at DESC
        LIMIT 10`
    ),
  ]);

  const toAdh = (row) => {
    const given = Number(row.given_count || 0);
    const missed = Number(row.missed_count || 0);
    const total = given + missed;
    return {
      id: row.id,
      name: row.name,
      given,
      missed,
      pct: total > 0 ? Math.round((given * 100) / total) : null,
    };
  };

  const missedWindows = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  for (const w of winRows) missedWindows[w.time_window] = Number(w.n);

  res.json({
    by_caregiver: cgRows.map(toAdh),
    by_resident: resRows.map(toAdh).sort((a, b) => (a.pct ?? 101) - (b.pct ?? 101)),
    missed_by_window: missedWindows,
    abnormal_vitals: vitalRows.map((v) => ({
      ...v,
      temperature_c: v.temperature_c !== null ? Number(v.temperature_c) : null,
    })),
    open_incidents: incRows,
  });
}));

module.exports = router;
