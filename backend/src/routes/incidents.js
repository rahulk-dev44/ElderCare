// Clinical & Safety Tracking: resident incident, fall, symptom, and adverse-reaction logs.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, asyncHandler } = require('../utils/errors');
const { str, parseId, optionalText } = require('../utils/validate');
const { canCaregiverAccessResident, CAREGIVER_ACCESS_SQL } = require('../utils/caregiverAccess');

const router = express.Router();

const TYPES = new Set(['fall', 'symptom', 'adverse_reaction', 'hospital_visit', 'other']);
const SEVERITIES = new Set(['low', 'medium', 'high']);
const STATUSES = new Set(['open', 'resolved']);

const INCIDENT_SELECT = `
  SELECT i.id, i.resident_id, r.name AS resident_name, r.avatar_url AS resident_avatar_url,
         i.reported_by, ru.name AS reported_by_name, ru.role AS reported_by_role,
         i.incident_type, i.severity, i.title, i.description, i.action_taken,
         i.status, i.occurred_at, i.resolved_at, i.resolved_by, rsu.name AS resolved_by_name,
         i.created_at
    FROM resident_incidents i
    JOIN residents r    ON r.id = i.resident_id
    JOIN users ru       ON ru.id = i.reported_by
    LEFT JOIN users rsu ON rsu.id = i.resolved_by`;

// GET /api/incidents?resident_id=&status=open&limit=30
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const where = [];
  const params = [];

  if (req.query.resident_id !== undefined) {
    const residentId = parseId(req.query.resident_id, 'resident_id');
    const [resRows] = await pool.query('SELECT id, caregiver_id FROM residents WHERE id = ?', [residentId]);
    if (!resRows.length) throw notFound('Resident not found');
    if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, resRows[0].caregiver_id, req.user.id))) {
      throw forbidden('This resident is not assigned to you');
    }
    where.push('i.resident_id = ?');
    params.push(residentId);
  } else if (req.user.role === 'caregiver') {
    where.push(CAREGIVER_ACCESS_SQL);
    params.push(req.user.id, req.user.id);
  }

  if (req.query.status !== undefined) {
    if (!STATUSES.has(req.query.status)) throw badRequest("status must be 'open' or 'resolved'");
    where.push('i.status = ?');
    params.push(req.query.status);
  }

  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  const [rows] = await pool.query(
    `${INCIDENT_SELECT}
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY (i.status = 'open') DESC, i.occurred_at DESC, i.id DESC
      LIMIT ?`,
    [...params, limit]);
  res.json(rows);
}));

// POST /api/incidents  (caregiver, doctor, manager)
router.post('/', authenticate, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const residentId = parseId(b.resident_id, 'resident_id');
  const incidentType = b.incident_type || 'symptom';
  if (!TYPES.has(incidentType)) throw badRequest('Invalid incident_type');
  const severity = b.severity || 'medium';
  if (!SEVERITIES.has(severity)) throw badRequest('severity must be low, medium, or high');

  const title = str(b.title);
  if (!title || title.length > 150) throw badRequest('title is required (max 150 characters)');
  const description = str(b.description);
  if (!description || description.length > 3000) throw badRequest('description is required (max 3000 characters)');
  const actionTaken = optionalText(b.action_taken, 2000, 'action_taken');

  let occurredAt = null;
  if (b.occurred_at !== undefined && b.occurred_at !== null && b.occurred_at !== '') {
    const s = String(b.occurred_at).replace('T', ' ').slice(0, 19);
    if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) {
      throw badRequest('occurred_at must be YYYY-MM-DD HH:MM');
    }
    occurredAt = s.length === 16 ? `${s}:00` : s;
  }

  const [resRows] = await pool.query('SELECT id, caregiver_id, is_active FROM residents WHERE id = ?', [residentId]);
  if (!resRows.length) throw notFound('Resident not found');
  if (!resRows[0].is_active) throw badRequest('This resident is not active');
  if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, resRows[0].caregiver_id, req.user.id))) {
    throw forbidden('This resident is not assigned to you');
  }

  const [result] = await pool.query(
    `INSERT INTO resident_incidents
       (resident_id, reported_by, incident_type, severity, title, description, action_taken, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, NOW()))`,
    [residentId, req.user.id, incidentType, severity, title, description, actionTaken, occurredAt]);

  const [rows] = await pool.query(`${INCIDENT_SELECT} WHERE i.id = ?`, [result.insertId]);
  res.status(201).json(rows[0]);
}));

// PATCH /api/incidents/:id  (doctor, manager)
router.patch('/:id', authenticate, requireRole('doctor', 'manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'incident id');
  const b = req.body || {};

  const [cur] = await pool.query('SELECT id, status FROM resident_incidents WHERE id = ?', [id]);
  if (!cur.length) throw notFound('Incident not found');

  const sets = [];
  const vals = [];
  if (b.status !== undefined) {
    if (!STATUSES.has(b.status)) throw badRequest("status must be 'open' or 'resolved'");
    sets.push('status = ?');
    vals.push(b.status);
    if (b.status === 'resolved') {
      sets.push('resolved_at = NOW()', 'resolved_by = ?');
      vals.push(req.user.id);
    } else {
      sets.push('resolved_at = NULL', 'resolved_by = NULL');
    }
  }
  if (b.action_taken !== undefined) {
    sets.push('action_taken = ?');
    vals.push(optionalText(b.action_taken, 2000, 'action_taken'));
  }
  if (!sets.length) throw badRequest('Nothing to update');

  await pool.query(`UPDATE resident_incidents SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
  const [rows] = await pool.query(`${INCIDENT_SELECT} WHERE i.id = ?`, [id]);
  res.json(rows[0]);
}));

module.exports = router;
