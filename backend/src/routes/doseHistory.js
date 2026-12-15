// GET /api/doses/history?resident_id=3&from=2026-11-01&to=2026-12-06&status=given
// Every dose of ONE resident (given, missed and pending), newest first.
// manager, doctor: any resident.  caregiver: only their own residents.
const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { badRequest, forbidden, notFound, asyncHandler } = require('../utils/errors');
const { isValidDate, parseId } = require('../utils/validate');
const { canCaregiverAccessResident } = require('../utils/caregiverAccess');

const router = express.Router();
const DEFAULT_DAYS = 7;   // when from / to are not given: the last 7 days
const MAX_DAYS = 92;      // longest range in one request (keeps answers small and fast)
const STATUSES = ['pending', 'given', 'missed', 'held'];

// '2026-12-06' + (-6) -> '2026-11-30'
function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

router.get('/history', authenticate, asyncHandler(async (req, res) => {
  if (req.query.resident_id === undefined) throw badRequest('resident_id is required');
  const residentId = parseId(req.query.resident_id, 'resident_id');

  const status = req.query.status === undefined ? null : req.query.status;
  if (status !== null && !STATUSES.includes(status)) throw badRequest("status must be 'pending', 'given', 'missed' or 'held'");

  for (const key of ['from', 'to']) {
    if (req.query[key] !== undefined && !isValidDate(req.query[key])) {
      throw badRequest(`${key} must be a real date (YYYY-MM-DD)`);
    }
  }

  const [residents] = await pool.query('SELECT id, caregiver_id FROM residents WHERE id = ?', [residentId]);
  if (!residents.length) throw notFound('Resident not found');
  if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, residents[0].caregiver_id, req.user.id))) {
    throw forbidden('This resident is not assigned to you');
  }

  // Missing dates are filled in using the database's idea of "today"
  const [[{ today }]] = await pool.query('SELECT CURDATE() AS today');
  const to = req.query.to ?? today;
  const from = req.query.from ?? addDays(to, -(DEFAULT_DAYS - 1));
  if (from > to) throw badRequest('from must not be after to');
  if (daysBetween(from, to) + 1 > MAX_DAYS) throw badRequest(`The date range can be at most ${MAX_DAYS} days`);

  const [rows] = await pool.query(
    `SELECT d.id, d.scheduled_at, d.status, d.given_at, d.given_by, gu.name AS given_by_name, d.note,
            d.verified_method, d.witness_name, d.pre_dose_vital_id,
            r.id AS resident_id, r.name AS resident_name, r.allergies, r.avatar_url AS resident_avatar_url,
            m.name AS medicine_name, p.dosage, p.quantity_per_dose, p.instructions, p.is_prn,
            p.is_high_alert, p.hold_rule
       FROM dose_logs d
       LEFT JOIN schedules s ON s.id = d.schedule_id
       JOIN prescriptions p  ON p.id = COALESCE(s.prescription_id, d.prescription_id)
       JOIN residents r      ON r.id = p.resident_id
       JOIN medicines m      ON m.id = p.medicine_id
       LEFT JOIN users gu    ON gu.id = d.given_by
      WHERE r.id = ?
        AND d.scheduled_at >= ?
        AND d.scheduled_at <  DATE_ADD(?, INTERVAL 1 DAY)
        AND (? IS NULL OR d.status = ?)
      ORDER BY d.scheduled_at DESC, m.name`,
    [residentId, from, to, status, status]);
  res.json(rows);
}));

module.exports = router;
