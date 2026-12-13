// Clinical & Health Tracking: resident daily vitals (BP, sugar, temp, pulse, SpO2).
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, asyncHandler } = require('../utils/errors');
const { parseId, optionalText } = require('../utils/validate');
const { canCaregiverAccessResident } = require('../utils/caregiverAccess');

const router = express.Router();

function parseOptionalMetric(val, { label, min, max, decimals = 0 }) {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val === 'boolean' || Array.isArray(val)) throw badRequest(`${label} must be a number`);
  const n = Number(val);
  if (Number.isNaN(n) || n < min || n > max) {
    throw badRequest(`${label} must be between ${min} and ${max}`);
  }
  if (decimals === 0 && !Number.isInteger(n)) {
    throw badRequest(`${label} must be a whole number`);
  }
  return decimals > 0 ? Math.round(n * 10 ** decimals) / 10 ** decimals : n;
}

const VITALS_SELECT = `
  SELECT v.id, v.resident_id, v.recorded_by, u.name AS recorded_by_name, u.role AS recorded_by_role,
         v.recorded_at, v.systolic_bp, v.diastolic_bp, v.blood_sugar,
         v.temperature_c, v.pulse_bpm, v.spo2_pct, v.notes
    FROM resident_vitals v
    JOIN users u ON u.id = v.recorded_by`;

// GET /api/vitals?resident_id=1&limit=20  (manager, doctor, or assigned caregiver)
router.get('/', authenticate, asyncHandler(async (req, res) => {
  if (req.query.resident_id === undefined) throw badRequest('resident_id is required');
  const residentId = parseId(req.query.resident_id, 'resident_id');
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

  const [residents] = await pool.query('SELECT id, caregiver_id FROM residents WHERE id = ?', [residentId]);
  if (!residents.length) throw notFound('Resident not found');
  if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, residents[0].caregiver_id, req.user.id))) {
    throw forbidden('This resident is not assigned to you');
  }

  const [rows] = await pool.query(
    `${VITALS_SELECT} WHERE v.resident_id = ? ORDER BY v.recorded_at DESC, v.id DESC LIMIT ?`,
    [residentId, limit]);
  res.json(rows.map((r) => ({
    ...r,
    temperature_c: r.temperature_c !== null ? Number(r.temperature_c) : null,
  })));
}));

// POST /api/vitals  (doctor or assigned caregiver)
router.post('/', authenticate, requireRole('doctor', 'caregiver'), asyncHandler(async (req, res) => {
  const b = req.body || {};
  const residentId = parseId(b.resident_id, 'resident_id');

  const systolic = parseOptionalMetric(b.systolic_bp, { label: 'systolic_bp', min: 50, max: 260 });
  const diastolic = parseOptionalMetric(b.diastolic_bp, { label: 'diastolic_bp', min: 30, max: 160 });
  if ((systolic === null) !== (diastolic === null)) {
    throw badRequest('Both systolic_bp and diastolic_bp are required together');
  }
  if (systolic !== null && systolic <= diastolic) {
    throw badRequest('systolic_bp must be greater than diastolic_bp');
  }

  const sugar = parseOptionalMetric(b.blood_sugar, { label: 'blood_sugar', min: 20, max: 800 });
  const temp = parseOptionalMetric(b.temperature_c, { label: 'temperature_c', min: 30, max: 45, decimals: 1 });
  const pulse = parseOptionalMetric(b.pulse_bpm, { label: 'pulse_bpm', min: 25, max: 240 });
  const spo2 = parseOptionalMetric(b.spo2_pct, { label: 'spo2_pct', min: 50, max: 100 });
  const notes = optionalText(b.notes, 500, 'notes');

  if (systolic === null && sugar === null && temp === null && pulse === null && spo2 === null) {
    throw badRequest('Enter at least one vital measurement');
  }

  const [residents] = await pool.query('SELECT id, caregiver_id, is_active FROM residents WHERE id = ?', [residentId]);
  if (!residents.length) throw notFound('Resident not found');
  if (!residents[0].is_active) throw badRequest('This resident is not active');
  if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, residents[0].caregiver_id, req.user.id))) {
    throw forbidden('This resident is not assigned to you');
  }

  const [result] = await pool.query(
    `INSERT INTO resident_vitals
       (resident_id, recorded_by, systolic_bp, diastolic_bp, blood_sugar, temperature_c, pulse_bpm, spo2_pct, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [residentId, req.user.id, systolic, diastolic, sugar, temp, pulse, spo2, notes]);

  const [rows] = await pool.query(`${VITALS_SELECT} WHERE v.id = ?`, [result.insertId]);
  const r = rows[0];
  res.status(201).json({
    ...r,
    temperature_c: r.temperature_c !== null ? Number(r.temperature_c) : null,
  });
}));

module.exports = router;
