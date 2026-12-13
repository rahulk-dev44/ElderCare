// Person A: the core dose flow + safety guardrails, shift cover, batch give, undo, and FEFO stock.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { optionalText } = require('../utils/validate');
const { canCaregiverAccessResident, CAREGIVER_ACCESS_SQL } = require('../utils/caregiverAccess');
const { deductFefoBatches, restoreBatchStock } = require('../utils/batchStock');

const router = express.Router();

const UNDO_WINDOW_SECONDS = 300; // 5 minutes for caregivers

// The "dose object" from API.md + hold_rule & shift-cover metadata.
const DOSE_SELECT = `
  SELECT d.id, d.scheduled_at, d.status, d.given_at, d.given_by, d.note,
         r.id AS resident_id, r.name AS resident_name, r.allergies, r.avatar_url AS resident_avatar_url,
         r.caregiver_id, cu.name AS assigned_caregiver_name,
         m.name AS medicine_name, m.expiry_date,
         (m.expiry_date IS NOT NULL AND m.expiry_date < CURDATE()) AS is_expired,
         p.dosage, p.quantity_per_dose, p.instructions, p.is_prn, p.hold_rule
    FROM dose_logs d
    LEFT JOIN schedules s ON s.id = d.schedule_id
    JOIN prescriptions p  ON p.id = COALESCE(s.prescription_id, d.prescription_id)
    JOIN residents r      ON r.id = p.resident_id
    LEFT JOIN users cu    ON cu.id = r.caregiver_id
    JOIN medicines m      ON m.id = p.medicine_id`;

function parseId(value, label = 'dose id') {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw badRequest(`Invalid ${label}`);
  return id;
}

// Attach latest vitals per resident and covering_for_name if the logged-in caregiver is covering.
async function enrichDoses(rows, viewerUserId) {
  const residentIds = [...new Set(rows.map((r) => r.resident_id))];
  const vitalsByResident = {};
  if (residentIds.length) {
    const [vRows] = await pool.query(
      `SELECT v.resident_id, v.recorded_at, v.systolic_bp, v.diastolic_bp,
              v.blood_sugar, v.temperature_c, v.pulse_bpm, v.spo2_pct
         FROM resident_vitals v
         JOIN (
           SELECT resident_id, MAX(id) AS max_id
             FROM resident_vitals
            WHERE resident_id IN (?)
            GROUP BY resident_id
         ) latest ON latest.max_id = v.id`,
      [residentIds]);
    for (const v of vRows) {
      vitalsByResident[v.resident_id] = {
        ...v,
        temperature_c: v.temperature_c !== null ? Number(v.temperature_c) : null,
      };
    }
  }
  return rows.map((r) => ({
    ...r,
    is_expired: !!r.is_expired,
    is_prn: !!r.is_prn,
    covering_for_name: viewerUserId && r.caregiver_id && r.caregiver_id !== viewerUserId
      ? r.assigned_caregiver_name
      : null,
    latest_vitals: vitalsByResident[r.resident_id] || null,
  }));
}

// Inside a transaction: lock the dose row, check it is this caregiver's resident (or covered)
// and still pending. Returns what the caller needs (medicine + quantity).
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

  if (!info.length) throw notFound('Dose schedule not found');
  if (!(await canCaregiverAccessResident(conn, info[0].caregiver_id, caregiverId))) {
    throw forbidden('This resident is not assigned to you');
  }
  if (locked[0].status !== 'pending') throw conflict('ALREADY_LOGGED', `This dose is already ${locked[0].status}`);
  return info[0];
}

// GET /api/doses/due  (caregiver)
// Pending doses due within the next 15 minutes, plus overdue ones not yet marked missed.
router.get('/due', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `${DOSE_SELECT}
      WHERE ${CAREGIVER_ACCESS_SQL} AND r.is_active = 1
        AND d.status = 'pending'
        AND d.scheduled_at <= DATE_ADD(NOW(), INTERVAL 15 MINUTE)
      ORDER BY d.scheduled_at, r.name`,
    [req.user.id, req.user.id]);
  res.json(await enrichDoses(rows, req.user.id));
}));

// GET /api/doses/today  (caregiver)
router.get('/today', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `${DOSE_SELECT}
      WHERE ${CAREGIVER_ACCESS_SQL} AND r.is_active = 1
        AND d.scheduled_at >= CURDATE()
        AND d.scheduled_at <  DATE_ADD(CURDATE(), INTERVAL 1 DAY)
      ORDER BY d.scheduled_at, r.name`,
    [req.user.id, req.user.id]);
  res.json(await enrichDoses(rows, req.user.id));
}));

// GET /api/doses/prn  (caregiver)
// Active PRN ("as-needed") prescriptions for the caregiver's (or covered) residents, with today's count.
router.get('/prn', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id AS prescription_id, p.resident_id, r.name AS resident_name, r.allergies,
            r.avatar_url AS resident_avatar_url, r.caregiver_id, cu.name AS assigned_caregiver_name,
            p.medicine_id, m.name AS medicine_name, m.unit, m.stock,
            m.expiry_date, (m.expiry_date IS NOT NULL AND m.expiry_date < CURDATE()) AS is_expired,
            p.dosage, p.quantity_per_dose, p.instructions, p.hold_rule, p.max_daily_doses,
            (SELECT COUNT(*) FROM dose_logs d
              WHERE d.prescription_id = p.id AND d.status = 'given'
                AND d.scheduled_at >= CURDATE() AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)) AS given_today,
            (SELECT MAX(d.given_at) FROM dose_logs d
              WHERE d.prescription_id = p.id AND d.status = 'given'
                AND d.scheduled_at >= CURDATE() AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)) AS last_given_at
       FROM prescriptions p
       JOIN residents r ON r.id = p.resident_id
       LEFT JOIN users cu ON cu.id = r.caregiver_id
       JOIN medicines m ON m.id = p.medicine_id
      WHERE ${CAREGIVER_ACCESS_SQL} AND r.is_active = 1
        AND p.is_active = 1 AND p.is_prn = 1
        AND p.start_date <= CURDATE()
        AND (p.end_date IS NULL OR p.end_date >= CURDATE())
      ORDER BY r.name, m.name`,
    [req.user.id, req.user.id]);
  const enriched = await enrichDoses(rows, req.user.id);
  res.json(enriched.map((r) => ({ ...r, given_today: Number(r.given_today) })));
}));

// POST /api/doses/prn/:prescriptionId/give  (caregiver)
// Record an as-needed dose right now in one transaction, enforcing max_daily_doses, expiry, and FEFO stock.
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

    if (!(await canCaregiverAccessResident(conn, p.caregiver_id, req.user.id))) {
      throw forbidden('This resident is not assigned to you');
    }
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

    const fefo = await deductFefoBatches(conn, med.id, p.quantity_per_dose);
    if (fefo.insufficientNonExpired) {
      throw conflict('MEDICINE_EXPIRED', `No non-expired batch of ${med.name} has enough stock.`);
    }
    const newStock = fefo.newStock;

    const [inserted] = await conn.query(
      `INSERT INTO dose_logs (schedule_id, prescription_id, scheduled_at, status, given_at, given_by, note)
       VALUES (NULL, ?, NOW(), 'given', NOW(), ?, ?)`,
      [prescriptionId, req.user.id, note]);
    const batchNote = fefo.usedBatches?.length
      ? `PRN dose given (${fefo.usedBatches.map((b) => `${b.batch_number} x${b.taken}`).join(', ')})`
      : 'PRN dose given';
    await conn.query(
      "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'dose_given', ?)",
      [med.id, req.user.id, -p.quantity_per_dose, newStock, batchNote.slice(0, 255)]);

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

// PUT /api/doses/:id/give  (caregiver): ONE transaction, FEFO batch deduction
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

    const fefo = await deductFefoBatches(conn, med.id, info.quantity_per_dose);
    if (fefo.insufficientNonExpired) {
      throw conflict('MEDICINE_EXPIRED', `No non-expired batch of ${med.name} has enough stock.`);
    }
    const newStock = fefo.newStock;

    await conn.query(
      "UPDATE dose_logs SET status = 'given', given_at = NOW(), given_by = ? WHERE id = ?",
      [req.user.id, doseId]);
    const batchNote = fefo.usedBatches?.length
      ? fefo.usedBatches.map((b) => `${b.batch_number} x${b.taken}`).join(', ').slice(0, 255)
      : null;
    await conn.query(
      "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'dose_given', ?)",
      [med.id, req.user.id, -info.quantity_per_dose, newStock, batchNote]);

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

// POST /api/doses/resident/:residentId/give-all  (caregiver)
// Batch-marks all pending doses due within 30 minutes (or overdue today) for one resident.
router.post('/resident/:residentId/give-all', authenticate, requireRole('caregiver'), asyncHandler(async (req, res) => {
  const residentId = parseId(req.params.residentId, 'resident id');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [resRows] = await conn.query(
      'SELECT id, name, caregiver_id, is_active FROM residents WHERE id = ? FOR UPDATE', [residentId]);
    if (!resRows.length) throw notFound('Resident not found');
    if (!resRows[0].is_active) throw badRequest('This resident is not active');
    if (!(await canCaregiverAccessResident(conn, resRows[0].caregiver_id, req.user.id))) {
      throw forbidden('This resident is not assigned to you');
    }

    const [pending] = await conn.query(
      `SELECT d.id, p.medicine_id, p.quantity_per_dose, m.name AS medicine_name,
              m.stock, m.low_stock_limit, m.expiry_date,
              (m.expiry_date IS NOT NULL AND m.expiry_date < CURDATE()) AS is_expired
         FROM dose_logs d
         JOIN schedules s     ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
         JOIN medicines m     ON m.id = p.medicine_id
        WHERE p.resident_id = ?
          AND d.status = 'pending'
          AND d.scheduled_at >= CURDATE()
          AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
          AND d.scheduled_at <= DATE_ADD(NOW(), INTERVAL 30 MINUTE)
        ORDER BY d.scheduled_at, d.id
        FOR UPDATE`,
      [residentId]);

    if (!pending.length) {
      throw conflict('CONFLICT', 'No due or overdue pending doses found for this resident');
    }

    let givenCount = 0;
    const skipped = [];
    const lowStockMap = new Map();

    for (const item of pending) {
      const [[med]] = await conn.query(
        'SELECT id, name, stock, low_stock_limit, expiry_date, (expiry_date IS NOT NULL AND expiry_date < CURDATE()) AS is_expired FROM medicines WHERE id = ? FOR UPDATE',
        [item.medicine_id]);

      if (med.is_expired) {
        skipped.push({ dose_id: item.id, medicine_name: med.name, reason: `Expired on ${med.expiry_date}` });
        continue;
      }
      if (med.stock < item.quantity_per_dose) {
        skipped.push({ dose_id: item.id, medicine_name: med.name, reason: 'Out of stock' });
        continue;
      }

      const fefo = await deductFefoBatches(conn, med.id, item.quantity_per_dose);
      if (fefo.insufficientNonExpired) {
        skipped.push({ dose_id: item.id, medicine_name: med.name, reason: 'No non-expired batch in stock' });
        continue;
      }
      const newStock = fefo.newStock;

      await conn.query(
        "UPDATE dose_logs SET status = 'given', given_at = NOW(), given_by = ?, note = COALESCE(note, 'Batch round') WHERE id = ?",
        [req.user.id, item.id]);
      await conn.query(
        "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'dose_given', 'Batch round')",
        [med.id, req.user.id, -item.quantity_per_dose, newStock]);

      givenCount += 1;
      if (newStock <= med.low_stock_limit) {
        lowStockMap.set(med.id, { id: med.id, name: med.name, stock: newStock });
      }
    }

    await conn.commit();
    res.json({
      resident_id: residentId,
      given_count: givenCount,
      skipped,
      low_stock_alerts: [...lowStockMap.values()],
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
    await conn.query("UPDATE dose_logs SET status = 'missed', given_by = ?, note = ? WHERE id = ?", [req.user.id, note, doseId]);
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

// POST /api/doses/:id/undo  (caregiver within 5 min, or manager)
// Reverts a recently logged dose back to 'pending' (or removes PRN ad-hoc row) and restores stock if it was 'given'.
router.post('/:id/undo', authenticate, requireRole('caregiver', 'manager'), asyncHandler(async (req, res) => {
  const doseId = parseId(req.params.id);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT d.id, d.schedule_id, d.prescription_id, d.scheduled_at, d.status, d.given_at, d.given_by,
              COALESCE(s.prescription_id, d.prescription_id) AS eff_presc_id,
              p.medicine_id, p.quantity_per_dose, r.caregiver_id
         FROM dose_logs d
         LEFT JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p  ON p.id = COALESCE(s.prescription_id, d.prescription_id)
         JOIN residents r      ON r.id = p.resident_id
        WHERE d.id = ? FOR UPDATE`,
      [doseId]);
    if (!rows.length) throw notFound('Dose not found');
    const d = rows[0];

    if (d.status === 'pending') throw conflict('CONFLICT', 'This dose is already pending');

    if (req.user.role === 'caregiver') {
      if (!(await canCaregiverAccessResident(conn, d.caregiver_id, req.user.id))) {
        throw forbidden('This resident is not assigned to you');
      }
      const refTime = d.given_at || d.scheduled_at;
      const [[ageRow]] = await conn.query('SELECT TIMESTAMPDIFF(SECOND, ?, NOW()) AS secs', [refTime]);
      if (d.status === 'given' && Number(ageRow.secs) > UNDO_WINDOW_SECONDS) {
        throw conflict('UNDO_EXPIRED', 'Undo window (5 minutes) has passed. Ask a manager to adjust.');
      }
      if (d.status === 'missed' && d.given_by !== req.user.id) {
        throw conflict('UNDO_EXPIRED', 'Only doses you recently marked as not given can be undone.');
      }
    }

    if (d.status === 'given') {
      const nextStock = await restoreBatchStock(conn, d.medicine_id, d.quantity_per_dose);
      await conn.query(
        "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'adjustment', ?)",
        [d.medicine_id, req.user.id, d.quantity_per_dose, nextStock, `Undo logged dose #${doseId}`]);
    }

    if (d.schedule_id === null) {
      // Ad-hoc PRN dose: delete the row
      await conn.query('DELETE FROM dose_logs WHERE id = ?', [doseId]);
      await conn.commit();
      return res.json({ undone: true, deleted_prn: true, id: doseId });
    }

    await conn.query(
      "UPDATE dose_logs SET status = 'pending', given_at = NULL, given_by = NULL, note = NULL WHERE id = ?",
      [doseId]);
    const [updated] = await conn.query(`${DOSE_SELECT} WHERE d.id = ?`, [doseId]);
    await conn.commit();
    res.json({ undone: true, dose: updated[0] });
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
