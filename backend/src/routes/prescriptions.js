// Person C: prescriptions and their schedule times. Follows API.md section 7.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { isValidDate, parseId, optionalText } = require('../utils/validate');
const { createDailyDoses } = require('../jobs/doseScheduler');

const router = express.Router();

const PRESC_SELECT = `
  SELECT p.id, p.resident_id, r.name AS resident_name, p.medicine_id, m.name AS medicine_name,
         p.doctor_id, u.name AS doctor_name, p.dosage, p.quantity_per_dose, p.instructions,
         p.is_prn, p.max_daily_doses, p.start_date, p.end_date, p.is_active
    FROM prescriptions p
    JOIN residents r ON r.id = p.resident_id
    JOIN medicines m ON m.id = p.medicine_id
    JOIN users u     ON u.id = p.doctor_id`;

// Adds `times: ['06:30', '18:00']` to each row; key order matches API.md
async function withTimes(conn, rows) {
  const byId = {};
  if (rows.length) {
    const [schedules] = await conn.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) ORDER BY time_of_day',
      [rows.map((r) => r.id)]);
    for (const s of schedules) (byId[s.prescription_id] ||= []).push(String(s.time_of_day).slice(0, 5));
  }
  return rows.map((r) => ({
    id: r.id, resident_id: r.resident_id, resident_name: r.resident_name,
    medicine_id: r.medicine_id, medicine_name: r.medicine_name,
    doctor_id: r.doctor_id, doctor_name: r.doctor_name,
    dosage: r.dosage, quantity_per_dose: r.quantity_per_dose, instructions: r.instructions,
    is_prn: !!r.is_prn, max_daily_doses: r.max_daily_doses ?? null,
    start_date: r.start_date, end_date: r.end_date,
    times: byId[r.id] || [], is_active: !!r.is_active,
  }));
}

async function loadPrescription(conn, id) {
  const [rows] = await conn.query(`${PRESC_SELECT} WHERE p.id = ?`, [id]);
  return rows.length ? (await withTimes(conn, rows))[0] : null;
}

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

// ['18:00', '06:30'] -> ['06:30', '18:00'] after checking each one is a real HH:MM time
function parseTimes(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw badRequest('times must be a list with at least one time (HH:MM)');
  }
  if (value.length > 12) throw badRequest('times can have at most 12 entries');
  for (const t of value) {
    if (typeof t !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) {
      throw badRequest('Every time must look like HH:MM in 24-hour format, e.g. 08:00 or 18:30');
    }
  }
  if (new Set(value).size !== value.length) throw badRequest('times must not repeat');
  return [...value].sort();
}

// GET /api/prescriptions?resident_id=3[&include_inactive=true]
// manager, doctor: any resident.  caregiver: only their own residents.
router.get('/', authenticate, asyncHandler(async (req, res) => {
  if (req.query.resident_id === undefined) throw badRequest('resident_id is required');
  const residentId = parseId(req.query.resident_id, 'resident_id');

  const [residents] = await pool.query('SELECT id, caregiver_id FROM residents WHERE id = ?', [residentId]);
  if (!residents.length) throw notFound('Resident not found');
  if (req.user.role === 'caregiver' && residents[0].caregiver_id !== req.user.id) {
    throw forbidden('This resident is not assigned to you');
  }

  const activeOnly = req.query.include_inactive === 'true' ? '' : 'AND p.is_active = 1';
  const [rows] = await pool.query(
    `${PRESC_SELECT} WHERE p.resident_id = ? ${activeOnly} ORDER BY p.is_active DESC, m.name, p.start_date DESC`,
    [residentId]);
  res.json(await withTimes(pool, rows));
}));

// POST /api/prescriptions   (doctor)
router.post('/', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const b = req.body;
  const residentId = parseId(b.resident_id, 'resident_id');
  const medicineId = parseId(b.medicine_id, 'medicine_id');

  // Dosage is optional (removed from Prescribe UI); store '' when omitted since schema.sql marks it NOT NULL
  const dosage = optionalText(b.dosage, 50, 'dosage') ?? '';

  let quantity = 1;
  if (b.quantity_per_dose !== undefined) {
    quantity = Number(b.quantity_per_dose);
    if (b.quantity_per_dose === null || b.quantity_per_dose === '' || typeof b.quantity_per_dose === 'boolean'
        || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw badRequest('quantity_per_dose must be a whole number from 1 to 20');
    }
  }
  const instructions = optionalText(b.instructions, 255, 'instructions');
  const isPrn = Boolean(b.is_prn);
  if (b.is_prn !== undefined && typeof b.is_prn !== 'boolean') {
    throw badRequest('is_prn must be true or false');
  }

  let maxDailyDoses = null;
  if (isPrn) {
    const rawMax = b.max_daily_doses === undefined || b.max_daily_doses === null || b.max_daily_doses === ''
      ? 3 : Number(b.max_daily_doses);
    if (typeof b.max_daily_doses === 'boolean' || !Number.isInteger(rawMax) || rawMax < 1 || rawMax > 12) {
      throw badRequest('max_daily_doses must be a whole number from 1 to 12');
    }
    maxDailyDoses = rawMax;
  }

  if (!isValidDate(b.start_date)) throw badRequest('start_date is required and must be a real date (YYYY-MM-DD)');
  let endDate = null;
  if (b.end_date !== undefined && b.end_date !== null && b.end_date !== '') {
    if (!isValidDate(b.end_date)) throw badRequest('end_date must be a real date (YYYY-MM-DD)');
    if (b.end_date < b.start_date) throw badRequest('end_date must not be before start_date');
    endDate = b.end_date;
  }
  const times = isPrn ? [] : parseTimes(b.times);

  const prescription = await withTransaction(async (conn) => {
    // Lock the resident row so two doctors cannot add the same medicine at the same moment
    const [res1] = await conn.query('SELECT id, is_active FROM residents WHERE id = ? FOR UPDATE', [residentId]);
    if (!res1.length) throw notFound('Resident not found');
    if (!res1[0].is_active) throw badRequest('This resident is not active');

    const [med] = await conn.query('SELECT id, is_active FROM medicines WHERE id = ?', [medicineId]);
    if (!med.length) throw notFound('Medicine not found');
    if (!med[0].is_active) throw badRequest('This medicine is not active');

    // Same resident + same medicine + overlapping dates (an empty end date means "ongoing")
    const [dup] = await conn.query(
      `SELECT id FROM prescriptions
        WHERE resident_id = ? AND medicine_id = ? AND is_active = 1
          AND start_date <= COALESCE(?, '9999-12-31')
          AND COALESCE(end_date, '9999-12-31') >= ?
        LIMIT 1`,
      [residentId, medicineId, endDate, b.start_date]);
    if (dup.length) {
      throw conflict('DUPLICATE_PRESCRIPTION',
        'This resident already has an active prescription for this medicine in those dates');
    }

    // doctor_id comes from the token, never from the request body
    const [result] = await conn.query(
      `INSERT INTO prescriptions
         (resident_id, medicine_id, doctor_id, dosage, quantity_per_dose, instructions,
          is_prn, max_daily_doses, start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [residentId, medicineId, req.user.id, dosage, quantity, instructions,
        isPrn ? 1 : 0, maxDailyDoses, b.start_date, endDate]);

    if (!isPrn) {
      await conn.query('INSERT INTO schedules (prescription_id, time_of_day) VALUES ?',
        [times.map((t) => [result.insertId, `${t}:00`])]);

      // Generate today's upcoming dose_logs immediately instead of waiting for the 5-minute cron
      await createDailyDoses({ onlyUpcoming: true, prescriptionId: result.insertId, conn });
    }

    return loadPrescription(conn, result.insertId);
  });
  res.status(201).json(prescription);
}));

// PATCH /api/prescriptions/:id/stop   (doctor)
router.patch('/:id/stop', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'prescription id');

  const prescription = await withTransaction(async (conn) => {
    const [cur] = await conn.query('SELECT id, is_active FROM prescriptions WHERE id = ? FOR UPDATE', [id]);
    if (!cur.length) throw notFound('Prescription not found');
    if (!cur[0].is_active) throw conflict('CONFLICT', 'This prescription is already stopped');

    // End date = today, unless it already ends earlier; never before the start date
    await conn.query(
      `UPDATE prescriptions
          SET is_active = 0,
              end_date = GREATEST(start_date, LEAST(COALESCE(end_date, CURDATE()), CURDATE()))
        WHERE id = ?`, [id]);

    // A stopped medicine must NOT stay in the caregivers' "Due now" list.
    // Doses that were never given are removed (given and missed history is kept).
    await conn.query(
      `DELETE d FROM dose_logs d
         JOIN schedules s ON s.id = d.schedule_id
        WHERE s.prescription_id = ? AND d.status = 'pending'`, [id]);

    return loadPrescription(conn, id);
  });
  res.json(prescription);
}));

module.exports = router;
