// Person A: the core dose flow. Follows API.md section 9 exactly.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { optionalText } = require('../utils/validate');

const router = express.Router();

// The "dose object" from API.md. Works with the pool or with a transaction connection.
const DOSE_SELECT = `
  SELECT d.id, d.scheduled_at, d.status, d.given_at, d.given_by, d.note,
         r.id AS resident_id, r.name AS resident_name, r.allergies, r.avatar_url AS resident_avatar_url,
         m.name AS medicine_name, m.expiry_date,
         (m.expiry_date IS NOT NULL AND m.expiry_date < CURDATE()) AS is_expired,
         p.dosage, p.quantity_per_dose, p.instructions, p.is_prn
    FROM dose_logs d
    LEFT JOIN schedules s ON s.id = d.schedule_id
    JOIN prescriptions p  ON p.id = COALESCE(s.prescription_id, d.prescription_id)
    JOIN residents r      ON r.id = p.resident_id
    JOIN medicines m      ON m.id = p.medicine_id`;

function parseId(value, label = 'dose id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest(`Invalid ${label}`);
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
  res.json(rows.map((r) => ({ ...r, is_expired: !!r.is_expired })));
}));

// GET /api/doses/today  (caregiver)
router.get('/today', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `${DOSE_SELECT}
      WHERE r.caregiver_id = ? AND r.is_active = 1
        AND d.scheduled_at >= CURDATE()
        AND d.scheduled_at <  DATE_ADD(CURDATE(), INTERVAL 1 DAY)
      ORDER BY d.scheduled_at, r.name`, [req.user.id]);
  res.json(rows.map((r) => ({ ...r, is_expired: !!r.is_expired })));
}));

// GET /api/doses/prn  (caregiver)
// Active PRN ("as-needed") prescriptions for the caregiver's residents, with today's count.
router.get('/prn', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id AS prescription_id, p.resident_id, r.name AS resident_name, r.allergies,
            r.avatar_url AS resident_avatar_url, p.medicine_id, m.name AS medicine_name, m.unit, m.stock,
            m.expiry_date, (m.expiry_date IS NOT NULL AND m.expiry_date < CURDATE()) AS is_expired,
            p.dosage, p.quantity_per_dose, p.instructions, p.max_daily_doses,
            (SELECT COUNT(*) FROM dose_logs d
              WHERE d.prescription_id = p.id AND d.status = 'given'
                AND d.scheduled_at >= CURDATE() AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)) AS given_today,
            (SELECT MAX(d.given_at) FROM dose_logs d
              WHERE d.prescription_id = p.id AND d.status = 'given'
                AND d.scheduled_at >= CURDATE() AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)) AS last_given_at
       FROM prescriptions p
       JOIN residents r ON r.id = p.resident_id
       JOIN medicines m ON m.id = p.medicine_id
      WHERE r.caregiver_id = ? AND r.is_active = 1
        AND p.is_active = 1 AND p.is_prn = 1
        AND p.start_date <= CURDATE()
        AND (p.end_date IS NULL OR p.end_date >= CURDATE())
      ORDER BY r.name, m.name`,
    [req.user.id]);
  res.json(rows.map((r) => ({ ...r, given_today: Number(r.given_today), is_expired: !!r.is_expired })));
}));

// POST /api/doses/prn/:prescriptionId/give  (caregiver)
// Record an as-needed dose right now in one transaction, enforcing max_daily_doses and stock.
router.post('/prn/:prescriptionId/give', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const prescriptionId = parseId(req.params.prescriptionId, 'prescription id');
  const note = optionalText(req.body?.note, 255, 'note');

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [prescRows] = await conn.query(
      `SELECT p.id, p.medicine_id, p.quantity_per_dose, p.is_prn, p.max_daily_doses, p.is_active,
              p.start_date, p.end_date, r.caregiver_id, r.is_active AS resident_active,
              CURDATE() AS today
         FROM prescriptions p
         JOIN residents r ON r.id = p.resident_id
        WHERE p.id = ? FOR UPDATE`,
      [prescriptionId]);
    if (!prescRows.length) throw notFound('Prescription not found');
    const p = prescRows[0];

    if (p.caregiver_id !== req.user.id) throw forbidden('This resident is not assigned to you');
    if (!p.is_prn) throw badRequest('This prescription is scheduled, not PRN');
    if (!p.is_active || !p.resident_active) throw conflict('CONFLICT', 'This prescription is not active');
    if (p.start_date > p.today || (p.end_date && p.end_date < p.today)) {
      throw conflict('CONFLICT', 'This prescription is outside its active date range');
    }

    if (p.max_daily_doses !== null) {
      const [[c]] = await conn.query(
        `SELECT COUNT(*) AS n FROM dose_logs
          WHERE prescription_id = ? AND status = 'given'
            AND scheduled_at >= CURDATE() AND scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)`,
        [prescriptionId]);
      if (Number(c.n) >= p.max_daily_doses) {
        throw conflict('PRN_LIMIT_REACHED', `Daily limit of ${p.max_daily_doses} dose(s) reached for today`);
      }
    }

    const [meds] = await conn.query(
      'SELECT id, name, stock, low_stock_limit, expiry_date, (expiry_date IS NOT NULL AND expiry_date < CURDATE()) AS is_expired FROM medicines WHERE id = ? FOR UPDATE',
      [p.medicine_id]);
    const med = meds[0];
    if (med.is_expired) {
      throw conflict('MEDICINE_EXPIRED', `${med.name} expired on ${med.expiry_date}. Do not administer; ask the manager to replace stock.`);
    }
    if (med.stock < p.quantity_per_dose) {
      throw conflict('STOCK_EMPTY', `Not enough ${med.name} in stock`);
    }

    const [inserted] = await conn.query(
      `INSERT INTO dose_logs (schedule_id, prescription_id, scheduled_at, status, given_at, given_by, note)
       VALUES (NULL, ?, NOW(), 'given', NOW(), ?, ?)`,
      [prescriptionId, req.user.id, note]);
    const newStock = med.stock - p.quantity_per_dose;
    await conn.query('UPDATE medicines SET stock = ? WHERE id = ?', [newStock, med.id]);
    await conn.query(
      "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'dose_given', 'PRN dose given')",
      [med.id, req.user.id, -p.quantity_per_dose, newStock]);

    const [dose] = await conn.query(`${DOSE_SELECT} WHERE d.id = ?`, [inserted.insertId]);
    await conn.commit();

    res.status(201).json({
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

// PUT /api/doses/:id/give  (caregiver): ONE transaction, see API.md
router.put('/:id/give', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const doseId = parseId(req.params.id);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const info = await lockOwnedPendingDose(conn, doseId, req.user.id);

    const [meds] = await conn.query(
      'SELECT id, name, stock, low_stock_limit, expiry_date, (expiry_date IS NOT NULL AND expiry_date < CURDATE()) AS is_expired FROM medicines WHERE id = ? FOR UPDATE',
      [info.medicine_id]);
    const med = meds[0];
    if (med.is_expired) {
      throw conflict('MEDICINE_EXPIRED', `${med.name} expired on ${med.expiry_date}. Do not administer; ask the manager to replace stock.`);
    }
    if (med.stock < info.quantity_per_dose) {
      throw conflict('STOCK_EMPTY', `Not enough ${med.name} in stock`);
    }

    await conn.query(
      "UPDATE dose_logs SET status = 'given', given_at = NOW(), given_by = ? WHERE id = ?",
      [req.user.id, doseId]);
    const newStock = med.stock - info.quantity_per_dose;
    await conn.query('UPDATE medicines SET stock = ? WHERE id = ?',
      [newStock, med.id]);
    await conn.query(
      "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason) VALUES (?, ?, ?, ?, 'dose_given')",
      [med.id, req.user.id, -info.quantity_per_dose, newStock]);

    const [dose] = await conn.query(`${DOSE_SELECT} WHERE d.id = ?`, [doseId]);
    await conn.commit();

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
