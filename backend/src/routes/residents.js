// Person B: residents, caregiver assignment, and a resident's health reports.
// Follows API.md sections 5 and 8.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { str, parseId, optionalText, validAvatarUrl } = require('../utils/validate');
const { buildHealthReportPdf } = require('../services/healthReportPdf');

const router = express.Router();
const MAX_RESIDENTS_PER_CAREGIVER = 5;

const RESIDENT_SELECT = `
  SELECT r.id, r.name, r.age, r.details, r.allergies, r.avatar_url, r.caregiver_id,
         u.name AS caregiver_name, r.is_active
    FROM residents r
    LEFT JOIN users u ON u.id = r.caregiver_id`;

const toResident = (row) => ({ ...row, avatar_url: row.avatar_url || null, is_active: !!row.is_active });

// Run fn(conn) inside a transaction: commit if it works, roll back if it throws
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

// Inside a transaction: the caregiver must exist, be active, and have room.
// The caregiver's row is locked (FOR UPDATE), so two managers assigning at the
// same moment cannot both squeeze in a 6th resident.
async function assertCaregiverHasRoom(conn, caregiverId, residentId, notAvailableMsg) {
  const [u] = await conn.query('SELECT id, name, role, is_active FROM users WHERE id = ? FOR UPDATE', [caregiverId]);
  if (!u.length || u[0].role !== 'caregiver' || !u[0].is_active) {
    throw badRequest(notAvailableMsg || 'caregiver_id must be an active caregiver');
  }
  const [[c]] = await conn.query(
    'SELECT COUNT(*) AS n FROM residents WHERE caregiver_id = ? AND is_active = 1 AND id <> ?',
    [caregiverId, residentId || 0]);
  if (Number(c.n) >= MAX_RESIDENTS_PER_CAREGIVER) {
    throw conflict('CAREGIVER_FULL', `${u[0].name} already has ${MAX_RESIDENTS_PER_CAREGIVER} residents`);
  }
}

function validAge(value) {
  const n = Number(value);
  if (value === null || value === '' || typeof value === 'boolean' || !Number.isInteger(n) || n < 18 || n > 120) {
    throw badRequest('age must be a whole number from 18 to 120');
  }
  return n;
}

function validName(value) {
  const name = str(value);
  if (!name || name.length > 100) throw badRequest('name is required (max 100 characters)');
  return name;
}

async function loadResident(conn, id) {
  const [rows] = await conn.query(`${RESIDENT_SELECT} WHERE r.id = ?`, [id]);
  return rows.length ? toResident(rows[0]) : null;
}

// GET /api/residents?search=sav
// manager, doctor: all active residents.  caregiver: ONLY their own residents.
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const where = ['r.is_active = 1'];
  const params = [];
  if (req.user.role === 'caregiver') {
    where.push('r.caregiver_id = ?');
    params.push(req.user.id);
  }
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search) {
    where.push('r.name LIKE ?');
    params.push(`%${search}%`);
  }
  const [rows] = await pool.query(`${RESIDENT_SELECT} WHERE ${where.join(' AND ')} ORDER BY r.name`, params);
  res.json(rows.map(toResident));
}));

// GET /api/residents/:id  -> resident + current prescriptions
router.get('/:id', authenticate, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const resident = await loadResident(pool, id);
  if (!resident) throw notFound('Resident not found');
  if (req.user.role === 'caregiver' && resident.caregiver_id !== req.user.id) {
    throw forbidden('This resident is not assigned to you');
  }

  const [prescriptions] = await pool.query(
    `SELECT p.id, p.medicine_id, m.name AS medicine_name, p.dosage, p.quantity_per_dose,
            p.instructions, p.start_date, p.end_date
       FROM prescriptions p
       JOIN medicines m ON m.id = p.medicine_id
      WHERE p.resident_id = ? AND p.is_active = 1
      ORDER BY m.name`, [id]);

  const timesByPrescription = {};
  if (prescriptions.length) {
    const [schedules] = await pool.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) ORDER BY time_of_day',
      [prescriptions.map((p) => p.id)]);
    for (const s of schedules) {
      (timesByPrescription[s.prescription_id] ||= []).push(String(s.time_of_day).slice(0, 5)); // 'HH:MM'
    }
  }

  res.json({
    ...resident,
    prescriptions: prescriptions.map((p) => ({ ...p, times: timesByPrescription[p.id] || [] })),
  });
}));

// POST /api/residents  (manager)
router.post('/', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const name = validName(req.body.name);
  const age = validAge(req.body.age);
  const details = optionalText(req.body.details, 2000, 'details');
  const allergies = optionalText(req.body.allergies, 255, 'allergies');
  const avatarUrl = req.body.avatar_url !== undefined ? validAvatarUrl(req.body.avatar_url) : null;
  const caregiverId = req.body.caregiver_id === undefined || req.body.caregiver_id === null
    ? null : parseId(req.body.caregiver_id, 'caregiver_id');

  const resident = await withTransaction(async (conn) => {
    if (caregiverId) await assertCaregiverHasRoom(conn, caregiverId, null);
    const [result] = await conn.query(
      'INSERT INTO residents (name, age, details, allergies, avatar_url, caregiver_id) VALUES (?, ?, ?, ?, ?, ?)',
      [name, age, details, allergies, avatarUrl, caregiverId]);
    return loadResident(conn, result.insertId);
  });
  res.status(201).json(resident);
}));

// PATCH /api/residents/:id  (manager)  any of: name, age, details, allergies, is_active
router.patch('/:id', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const sets = [];
  const vals = [];

  if (req.body.name !== undefined) { sets.push('name = ?'); vals.push(validName(req.body.name)); }
  if (req.body.age !== undefined) { sets.push('age = ?'); vals.push(validAge(req.body.age)); }
  if (req.body.details !== undefined) { sets.push('details = ?'); vals.push(optionalText(req.body.details, 2000, 'details')); }
  if (req.body.allergies !== undefined) { sets.push('allergies = ?'); vals.push(optionalText(req.body.allergies, 255, 'allergies')); }
  if (req.body.avatar_url !== undefined) { sets.push('avatar_url = ?'); vals.push(validAvatarUrl(req.body.avatar_url)); }
  if (req.body.is_active !== undefined) {
    if (typeof req.body.is_active !== 'boolean') throw badRequest('is_active must be true or false');
    sets.push('is_active = ?'); vals.push(req.body.is_active ? 1 : 0);
  }
  if (!sets.length) throw badRequest('Nothing to update');

  const resident = await withTransaction(async (conn) => {
    const [cur] = await conn.query('SELECT id, caregiver_id, is_active FROM residents WHERE id = ? FOR UPDATE', [id]);
    if (!cur.length) throw notFound('Resident not found');

    // Bringing a resident back must not push their caregiver over the limit
    if (req.body.is_active === true && !cur[0].is_active && cur[0].caregiver_id) {
      await assertCaregiverHasRoom(conn, cur[0].caregiver_id, id,
        "This resident's caregiver is no longer available. Assign another caregiver first.");
    }
    await conn.query(`UPDATE residents SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
    return loadResident(conn, id);
  });
  res.json(resident);
}));

// PUT /api/residents/:id/caregiver  (manager)  body: { caregiver_id }
router.put('/:id/caregiver', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const caregiverId = parseId(req.body.caregiver_id, 'caregiver_id');

  const resident = await withTransaction(async (conn) => {
    const [cur] = await conn.query('SELECT id FROM residents WHERE id = ? FOR UPDATE', [id]);
    if (!cur.length) throw notFound('Resident not found');
    await assertCaregiverHasRoom(conn, caregiverId, id);
    await conn.query('UPDATE residents SET caregiver_id = ? WHERE id = ?', [caregiverId, id]);
    return loadResident(conn, id);
  });
  res.json(resident);
}));

// GET /api/residents/:id/health-reports  (manager, doctor)  newest first
router.get('/:id/health-reports', authenticate, requireRole('manager', 'doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const [exists] = await pool.query('SELECT id FROM residents WHERE id = ?', [id]);
  if (!exists.length) throw notFound('Resident not found');

  const [rows] = await pool.query(
    `SELECT h.id, h.resident_id, h.doctor_id, u.name AS doctor_name, h.notes, h.report_date
       FROM health_reports h
       JOIN users u ON u.id = h.doctor_id
      WHERE h.resident_id = ?
      ORDER BY h.report_date DESC, h.id DESC`, [id]);
  res.json(rows);
}));

// GET /api/residents/:id/health-report/pdf  (doctor)
// Returns a downloadable PDF containing resident info, previously taken medications,
// prescription history, and doctor notes.
router.get('/:id/health-report/pdf', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const resident = await loadResident(pool, id);
  if (!resident) throw notFound('Resident not found');

  const [[takenDoses], [prescriptions], [reports]] = await Promise.all([
    pool.query(
      `SELECT d.id, d.scheduled_at, d.given_at, d.note,
              m.name AS medicine_name, p.dosage, p.quantity_per_dose,
              gu.name AS given_by_name
         FROM dose_logs d
         JOIN schedules s     ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
         JOIN medicines m     ON m.id = p.medicine_id
         LEFT JOIN users gu   ON gu.id = d.given_by
        WHERE p.resident_id = ? AND d.status = 'given'
        ORDER BY COALESCE(d.given_at, d.scheduled_at) DESC, m.name ASC`,
      [id]
    ),
    pool.query(
      `SELECT p.id, m.name AS medicine_name, u.name AS doctor_name,
              p.dosage, p.quantity_per_dose, p.instructions,
              p.start_date, p.end_date, p.is_active
         FROM prescriptions p
         JOIN medicines m ON m.id = p.medicine_id
         JOIN users u     ON u.id = p.doctor_id
        WHERE p.resident_id = ?
        ORDER BY p.is_active DESC, p.start_date DESC, m.name ASC`,
      [id]
    ),
    pool.query(
      `SELECT h.id, h.resident_id, h.doctor_id, u.name AS doctor_name, h.notes, h.report_date
         FROM health_reports h
         JOIN users u ON u.id = h.doctor_id
        WHERE h.resident_id = ?
        ORDER BY h.report_date DESC, h.id DESC`,
      [id]
    ),
  ]);

  const timesByPrescription = {};
  if (prescriptions.length) {
    const [schedules] = await pool.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) ORDER BY time_of_day',
      [prescriptions.map((p) => p.id)]
    );
    for (const s of schedules) {
      (timesByPrescription[s.prescription_id] ||= []).push(String(s.time_of_day).slice(0, 5));
    }
  }

  const prescriptionsWithTimes = prescriptions.map((p) => ({
    ...p,
    is_active: !!p.is_active,
    times: timesByPrescription[p.id] || [],
  }));

  const pdfBuffer = await buildHealthReportPdf({
    resident,
    takenDoses,
    prescriptions: prescriptionsWithTimes,
    reports,
    generatedBy: req.user.name,
  });

  const slug = resident.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'resident';
  const today = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="health-report-${slug}-${today}.pdf"`);
  res.send(pdfBuffer);
}));

module.exports = router;
