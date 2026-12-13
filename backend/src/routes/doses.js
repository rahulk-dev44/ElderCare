// Person A: the core dose flow. Follows API.md section 9 exactly.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');

const router = express.Router();

// The "dose object" from API.md. Works with the pool or with a transaction connection.
const DOSE_SELECT = `
  SELECT d.id, d.scheduled_at, d.status, d.given_at, d.given_by, d.note,
         r.id AS resident_id, r.name AS resident_name, r.allergies, r.avatar_url AS resident_avatar_url,
         m.name AS medicine_name, p.dosage, p.quantity_per_dose, p.instructions
    FROM dose_logs d
    JOIN schedules s     ON s.id = d.schedule_id
    JOIN prescriptions p ON p.id = s.prescription_id
    JOIN residents r     ON r.id = p.resident_id
    JOIN medicines m     ON m.id = p.medicine_id`;

function parseId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest('Invalid dose id');
  return id;
}

// Inside a transaction: lock the dose row, check it is this caregiver's resident
// and still pending. Returns what the caller needs (medicine + quantity).
// Locking (FOR UPDATE) means two requests for the same dose can never both succeed.
async function lockOwnedPendingDose(conn, doseId, caregiverId) {
  const [locked] = await conn.query('SELECT id, status FROM dose_logs WHERE id = ? FOR UPDATE', [doseId]);
  if (locked.length === 0) throw notFound('Dose not found');

  const [info] = await conn.query(
    `SELECT r.caregiver_id, p.medicine_id, p.quantity_per_dose
       FROM dose_logs d
       JOIN schedules s     ON s.id = d.schedule_id
       JOIN prescriptions p ON p.id = s.prescription_id
       JOIN residents r     ON r.id = p.resident_id
      WHERE d.id = ?`, [doseId]);

  if (info[0].caregiver_id !== caregiverId) throw forbidden('This resident is not assigned to you');
  if (locked[0].status !== 'pending') throw conflict('ALREADY_LOGGED', `This dose is already ${locked[0].status}`);
  return info[0];
}

// GET /api/doses/due  (caregiver)
// Pending doses due within the next 15 minutes, plus overdue ones not yet marked missed.
router.get('/due', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `${DOSE_SELECT}
      WHERE r.caregiver_id = ? AND r.is_active = 1
        AND d.status = 'pending'
        AND d.scheduled_at <= DATE_ADD(NOW(), INTERVAL 15 MINUTE)
      ORDER BY d.scheduled_at, r.name`, [req.user.id]);
  res.json(rows);
}));

// GET /api/doses/today  (caregiver)
router.get('/today', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `${DOSE_SELECT}
      WHERE r.caregiver_id = ? AND r.is_active = 1
        AND d.scheduled_at >= CURDATE()
        AND d.scheduled_at <  DATE_ADD(CURDATE(), INTERVAL 1 DAY)
      ORDER BY d.scheduled_at, r.name`, [req.user.id]);
  res.json(rows);
}));

// PUT /api/doses/:id/give  (caregiver): ONE transaction, see API.md
router.put('/:id/give', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const doseId = parseId(req.params.id);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const info = await lockOwnedPendingDose(conn, doseId, req.user.id);

    const [meds] = await conn.query(
      'SELECT id, name, stock, low_stock_limit FROM medicines WHERE id = ? FOR UPDATE', [info.medicine_id]);
    const med = meds[0];
    if (med.stock < info.quantity_per_dose) {
      throw conflict('STOCK_EMPTY', `Not enough ${med.name} in stock`);
    }

    await conn.query(
      "UPDATE dose_logs SET status = 'given', given_at = NOW(), given_by = ? WHERE id = ?",
      [req.user.id, doseId]);
    await conn.query('UPDATE medicines SET stock = stock - ? WHERE id = ?',
      [info.quantity_per_dose, med.id]);

    const [dose] = await conn.query(`${DOSE_SELECT} WHERE d.id = ?`, [doseId]);
    await conn.commit();

    const newStock = med.stock - info.quantity_per_dose;
    res.json({
      dose: dose[0],
      medicine: { id: med.id, name: med.name, stock: newStock, is_low_stock: newStock <= med.low_stock_limit },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

// PUT /api/doses/:id/not-given  (caregiver): saves as 'missed' with a reason. Stock unchanged.
router.put('/:id/not-given', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const doseId = parseId(req.params.id);
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  if (!note) throw badRequest('note is required');
  if (note.length > 255) throw badRequest('note must be 255 characters or fewer');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await lockOwnedPendingDose(conn, doseId, req.user.id);
    await conn.query("UPDATE dose_logs SET status = 'missed', note = ? WHERE id = ?", [note, doseId]);
    const [dose] = await conn.query(`${DOSE_SELECT} WHERE d.id = ?`, [doseId]);
    await conn.commit();
    res.json(dose[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}));

// GET /api/doses/missed?from=&to=&resident_id=  (manager, doctor)
router.get('/missed', authenticate, requireRole('manager', 'doctor'), asyncHandler(async (req, res) => {
  const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
  const from = req.query.from ?? null;
  const to = req.query.to ?? null;
  if (from !== null && !isDate(from)) throw badRequest('from must be YYYY-MM-DD');
  if (to !== null && !isDate(to)) throw badRequest('to must be YYYY-MM-DD');

  let residentId = null;
  if (req.query.resident_id !== undefined) {
    residentId = Number(req.query.resident_id);
    if (!Number.isInteger(residentId) || residentId < 1) throw badRequest('resident_id must be a number');
  }

  // Defaults: the last 7 days (today and the 6 days before it)
  const [rows] = await pool.query(
    `${DOSE_SELECT}
      WHERE d.status = 'missed'
        AND d.scheduled_at >= COALESCE(?, DATE_SUB(CURDATE(), INTERVAL 6 DAY))
        AND d.scheduled_at <  DATE_ADD(COALESCE(?, CURDATE()), INTERVAL 1 DAY)
        AND (? IS NULL OR r.id = ?)
      ORDER BY d.scheduled_at DESC`,
    [from, to, residentId, residentId]);
  res.json(rows);
}));

module.exports = router;
