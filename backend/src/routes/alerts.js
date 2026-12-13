const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, asyncHandler } = require('../utils/errors');

const router = express.Router();

router.get('/', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const [rows] = await pool.query(
    `SELECT a.id, a.dose_id, a.caregiver_id, u.name AS caregiver_name,
            a.recipient_number, a.status, a.provider_message_id, a.attempts,
            a.last_error, a.sent_at, a.delivered_at, a.created_at,
            d.scheduled_at, r.name AS resident_name, r.avatar_url AS resident_avatar_url, m.name AS medicine_name
       FROM alert_logs a
       JOIN users u ON u.id = a.caregiver_id
       JOIN dose_logs d ON d.id = a.dose_id
       JOIN schedules s ON s.id = d.schedule_id
       JOIN prescriptions p ON p.id = s.prescription_id
       JOIN residents r ON r.id = p.resident_id
       JOIN medicines m ON m.id = p.medicine_id
      ORDER BY a.created_at DESC
      LIMIT ?`, [limit]);
  res.json(rows);
}));

module.exports = router;
