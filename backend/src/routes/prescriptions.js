// Person C: prescriptions and their schedule times. Follows API.md section 7.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { isValidDate, parseId, optionalText } = require('../utils/validate');
const { findAllergyMatches, findDrugInteractions } = require('../utils/drugSafety');
const { VITAL_TYPES, suggestHighAlertDefaults } = require('../utils/clinicalSafety');
const { createDailyDoses } = require('../jobs/doseScheduler');

const router = express.Router();

const PRESC_SELECT = `
  SELECT p.id, p.resident_id, r.name AS resident_name, p.medicine_id, m.name AS medicine_name,
         p.doctor_id, u.name AS doctor_name, p.dosage, p.quantity_per_dose, p.instructions,
         p.is_prn, p.max_daily_doses, p.hold_rule, p.is_high_alert, p.pre_dose_vital_type, p.requires_witness,
         p.frequency_type, p.days_of_week, p.interval_days,
         p.start_date, p.end_date, p.is_active
    FROM prescriptions p
    JOIN residents r ON r.id = p.resident_id
    JOIN medicines m ON m.id = p.medicine_id
    JOIN users u     ON u.id = p.doctor_id`;

// Adds `times: ['06:30', '18:00']` to each row; key order matches API.md
async function withTimes(conn, rows) {
  const byId = {};
  if (rows.length) {
    const [schedules] = await conn.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) AND is_active = 1 ORDER BY time_of_day',
      [rows.map((r) => r.id)]);
    for (const s of schedules) (byId[s.prescription_id] ||= []).push(String(s.time_of_day).slice(0, 5));
  }
  return rows.map((r) => ({
    id: r.id, resident_id: r.resident_id, resident_name: r.resident_name,
    medicine_id: r.medicine_id, medicine_name: r.medicine_name,
    doctor_id: r.doctor_id, doctor_name: r.doctor_name,
    dosage: r.dosage, quantity_per_dose: r.quantity_per_dose, instructions: r.instructions,
    is_prn: !!r.is_prn, max_daily_doses: r.max_daily_doses ?? null,
    hold_rule: r.hold_rule ?? null,
    is_high_alert: !!r.is_high_alert,
    pre_dose_vital_type: r.pre_dose_vital_type || 'none',
    requires_witness: !!r.requires_witness,
    frequency_type: r.frequency_type || 'daily',
    days_of_week: r.days_of_week ? String(r.days_of_week).split(',').map(Number) : [],
    interval_days: r.interval_days ?? null,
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

function parseFrequency(b, isPrn) {
  if (isPrn) return { frequency_type: 'daily', days_of_week: null, interval_days: null };
  const fType = b.frequency_type || 'daily';
  if (!['daily', 'days_of_week', 'interval'].includes(fType)) {
    throw badRequest('frequency_type must be daily, days_of_week, or interval');
  }
  if (fType === 'days_of_week') {
    if (!Array.isArray(b.days_of_week) || b.days_of_week.length === 0) {
      throw badRequest('Select at least one day of the week');
    }
    const nums = [...new Set(b.days_of_week.map(Number))];
    if (nums.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) {
      throw badRequest('days_of_week values must be integers 0 (Sun) through 6 (Sat)');
    }
    nums.sort((a, b2) => a - b2);
    return { frequency_type: 'days_of_week', days_of_week: nums.join(','), interval_days: null };
  }
  if (fType === 'interval') {
    const iv = Number(b.interval_days);
    if (!Number.isInteger(iv) || iv < 2 || iv > 30) {
      throw badRequest('interval_days must be a whole number between 2 and 30');
    }
    return { frequency_type: 'interval', days_of_week: null, interval_days: iv };
  }
  return { frequency_type: 'daily', days_of_week: null, interval_days: null };
}

async function computeSafetyWarnings(conn, resident, medicine) {
  const [activeRx] = await conn.query(
    `SELECT m.name AS medicine_name
       FROM prescriptions p
       JOIN medicines m ON m.id = p.medicine_id
      WHERE p.resident_id = ? AND p.is_active = 1`,
    [resident.id]);
  const allergyConflicts = findAllergyMatches(resident.allergies, medicine.name);
  const drugInteractions = findDrugInteractions(medicine.name, activeRx.map((r) => r.medicine_name));
  return { allergy_conflicts: allergyConflicts, drug_interactions: drugInteractions };
}

// GET /api/prescriptions/safety-check?resident_id=3&medicine_id=5   (doctor)
router.get('/safety-check', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const residentId = parseId(req.query.resident_id, 'resident_id');
  const medicineId = parseId(req.query.medicine_id, 'medicine_id');
  const [resRows] = await pool.query('SELECT id, allergies FROM residents WHERE id = ?', [residentId]);
  if (!resRows.length) throw notFound('Resident not found');
  const [medRows] = await pool.query(
    'SELECT id, name, expiry_date, (expiry_date IS NOT NULL AND expiry_date < CURDATE()) AS is_expired FROM medicines WHERE id = ?',
    [medicineId]);
  if (!medRows.length) throw notFound('Medicine not found');

  const safety = await computeSafetyWarnings(pool, resRows[0], medRows[0]);
  const suggestions = suggestHighAlertDefaults(medRows[0].name);
  res.json({
    ...safety,
    ...suggestions,
    is_expired: !!medRows[0].is_expired,
    expiry_date: medRows[0].expiry_date,
  });
}));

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
  const holdRule = optionalText(b.hold_rule, 255, 'hold_rule');
  const isHighAlert = Boolean(b.is_high_alert);
  if (b.is_high_alert !== undefined && typeof b.is_high_alert !== 'boolean') {
    throw badRequest('is_high_alert must be true or false');
  }
  const preDoseVitalType = b.pre_dose_vital_type || 'none';
  if (!VITAL_TYPES.has(preDoseVitalType)) {
    throw badRequest('pre_dose_vital_type must be none, bp, blood_sugar, pulse, spo2, or temperature');
  }
  const requiresWitness = Boolean(b.requires_witness);
  if (b.requires_witness !== undefined && typeof b.requires_witness !== 'boolean') {
    throw badRequest('requires_witness must be true or false');
  }
  const isPrn = Boolean(b.is_prn);
  if (b.is_prn !== undefined && typeof b.is_prn !== 'boolean') {
    throw badRequest('is_prn must be true or false');
  }
  const freq = parseFrequency(b, isPrn);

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
    const [res1] = await conn.query('SELECT id, allergies, is_active FROM residents WHERE id = ? FOR UPDATE', [residentId]);
    if (!res1.length) throw notFound('Resident not found');
    if (!res1[0].is_active) throw badRequest('This resident is not active');

    const [med] = await conn.query('SELECT id, name, is_active FROM medicines WHERE id = ?', [medicineId]);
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

    if (!b.override_warnings) {
      const safety = await computeSafetyWarnings(conn, res1[0], med[0]);
      if (safety.allergy_conflicts.length > 0 || safety.drug_interactions.length > 0) {
        const parts = [];
        if (safety.allergy_conflicts.length) parts.push(`Allergy conflict: ${safety.allergy_conflicts.join(', ')}`);
        if (safety.drug_interactions.length) {
          parts.push(`Interaction with ${safety.drug_interactions.map((i) => i.other_medicine).join(', ')}`);
        }
        throw conflict('SAFETY_WARNING', `${parts.join('. ')}. Confirm override to prescribe anyway.`);
      }
    }

    // doctor_id comes from the token, never from the request body
    const [result] = await conn.query(
      `INSERT INTO prescriptions
         (resident_id, medicine_id, doctor_id, dosage, quantity_per_dose, instructions,
          is_prn, max_daily_doses, hold_rule, is_high_alert, pre_dose_vital_type, requires_witness,
          frequency_type, days_of_week, interval_days,
          start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [residentId, medicineId, req.user.id, dosage, quantity, instructions,
        isPrn ? 1 : 0, maxDailyDoses, holdRule,
        isHighAlert ? 1 : 0, preDoseVitalType, requiresWitness ? 1 : 0,
        freq.frequency_type, freq.days_of_week, freq.interval_days,
        b.start_date, endDate]);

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

// PATCH /api/prescriptions/:id   (doctor)  edit an active prescription
router.patch('/:id', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'prescription id');
  const b = req.body || {};

  const prescription = await withTransaction(async (conn) => {
    const [curRows] = await conn.query(
      'SELECT id, resident_id, medicine_id, start_date, is_prn, is_active FROM prescriptions WHERE id = ? FOR UPDATE',
      [id]);
    if (!curRows.length) throw notFound('Prescription not found');
    const cur = curRows[0];
    if (!cur.is_active) throw conflict('CONFLICT', 'Stopped prescriptions cannot be edited; renew instead');

    const sets = [];
    const vals = [];

    if (b.dosage !== undefined) {
      sets.push('dosage = ?');
      vals.push(optionalText(b.dosage, 50, 'dosage') ?? '');
    }
    if (b.quantity_per_dose !== undefined) {
      const qty = Number(b.quantity_per_dose);
      if (b.quantity_per_dose === null || b.quantity_per_dose === '' || typeof b.quantity_per_dose === 'boolean'
          || !Number.isInteger(qty) || qty < 1 || qty > 20) {
        throw badRequest('quantity_per_dose must be a whole number from 1 to 20');
      }
      sets.push('quantity_per_dose = ?');
      vals.push(qty);
    }
    if (b.instructions !== undefined) {
      sets.push('instructions = ?');
      vals.push(optionalText(b.instructions, 255, 'instructions'));
    }
    if (b.hold_rule !== undefined) {
      sets.push('hold_rule = ?');
      vals.push(optionalText(b.hold_rule, 255, 'hold_rule'));
    }
    if (b.is_high_alert !== undefined) {
      if (typeof b.is_high_alert !== 'boolean') throw badRequest('is_high_alert must be true or false');
      sets.push('is_high_alert = ?');
      vals.push(b.is_high_alert ? 1 : 0);
    }
    if (b.pre_dose_vital_type !== undefined) {
      if (!VITAL_TYPES.has(b.pre_dose_vital_type)) {
        throw badRequest('pre_dose_vital_type must be none, bp, blood_sugar, pulse, spo2, or temperature');
      }
      sets.push('pre_dose_vital_type = ?');
      vals.push(b.pre_dose_vital_type);
    }
    if (b.requires_witness !== undefined) {
      if (typeof b.requires_witness !== 'boolean') throw badRequest('requires_witness must be true or false');
      sets.push('requires_witness = ?');
      vals.push(b.requires_witness ? 1 : 0);
    }
    if (b.frequency_type !== undefined) {
      if (cur.is_prn) throw badRequest('PRN prescriptions do not have frequency schedules');
      const freq = parseFrequency(b, false);
      sets.push('frequency_type = ?', 'days_of_week = ?', 'interval_days = ?');
      vals.push(freq.frequency_type, freq.days_of_week, freq.interval_days);
    }
    if (b.end_date !== undefined) {
      let endDate = null;
      if (b.end_date !== null && b.end_date !== '') {
        if (!isValidDate(b.end_date)) throw badRequest('end_date must be a real date (YYYY-MM-DD)');
        if (b.end_date < cur.start_date) throw badRequest('end_date must not be before start_date');
        endDate = b.end_date;
      }
      const [dup] = await conn.query(
        `SELECT id FROM prescriptions
          WHERE resident_id = ? AND medicine_id = ? AND is_active = 1 AND id <> ?
            AND start_date <= COALESCE(?, '9999-12-31')
            AND COALESCE(end_date, '9999-12-31') >= ?
          LIMIT 1`,
        [cur.resident_id, cur.medicine_id, id, endDate, cur.start_date]);
      if (dup.length) {
        throw conflict('DUPLICATE_PRESCRIPTION',
          'This resident already has another active prescription for this medicine in those dates');
      }
      sets.push('end_date = ?');
      vals.push(endDate);
    }
    if (b.max_daily_doses !== undefined) {
      if (!cur.is_prn) throw badRequest('max_daily_doses only applies to PRN prescriptions');
      const maxDoses = Number(b.max_daily_doses);
      if (b.max_daily_doses === null || b.max_daily_doses === '' || typeof b.max_daily_doses === 'boolean'
          || !Number.isInteger(maxDoses) || maxDoses < 1 || maxDoses > 12) {
        throw badRequest('max_daily_doses must be a whole number from 1 to 12');
      }
      sets.push('max_daily_doses = ?');
      vals.push(maxDoses);
    }

    let nextTimes = null;
    if (b.times !== undefined) {
      if (cur.is_prn) throw badRequest('PRN prescriptions do not have fixed schedule times');
      nextTimes = parseTimes(b.times);
    }

    if (!sets.length && nextTimes === null) throw badRequest('Nothing to update');

    if (sets.length) {
      await conn.query(`UPDATE prescriptions SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
    }

    if (nextTimes !== null) {
      const nextTimeSet = new Set(nextTimes.map((t) => `${t}:00`));
      const [existing] = await conn.query(
        'SELECT id, time_of_day, is_active FROM schedules WHERE prescription_id = ?', [id]);
      const existingByTime = new Map(existing.map((s) => [String(s.time_of_day).slice(0, 8), s]));

      for (const s of existing) {
        const key = String(s.time_of_day).slice(0, 8);
        if (!nextTimeSet.has(key) && s.is_active) {
          await conn.query("DELETE FROM dose_logs WHERE schedule_id = ? AND status = 'pending'", [s.id]);
          const [[hist]] = await conn.query('SELECT COUNT(*) AS n FROM dose_logs WHERE schedule_id = ?', [s.id]);
          if (Number(hist.n) === 0) {
            await conn.query('DELETE FROM schedules WHERE id = ?', [s.id]);
          } else {
            await conn.query('UPDATE schedules SET is_active = 0 WHERE id = ?', [s.id]);
          }
        }
      }

      for (const tFull of nextTimeSet) {
        const prev = existingByTime.get(tFull);
        if (prev) {
          if (!prev.is_active) await conn.query('UPDATE schedules SET is_active = 1 WHERE id = ?', [prev.id]);
        } else {
          await conn.query('INSERT INTO schedules (prescription_id, time_of_day, is_active) VALUES (?, ?, 1)', [id, tFull]);
        }
      }

      await createDailyDoses({ onlyUpcoming: true, prescriptionId: id, conn });
    }

    return loadPrescription(conn, id);
  });
  res.json(prescription);
}));

// POST /api/prescriptions/:id/renew   (doctor)  create a new active prescription from an old one
router.post('/:id/renew', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'prescription id');
  const b = req.body || {};

  const renewed = await withTransaction(async (conn) => {
    const old = await loadPrescription(conn, id);
    if (!old) throw notFound('Prescription not found');

    const [resRows] = await conn.query('SELECT id, is_active FROM residents WHERE id = ? FOR UPDATE', [old.resident_id]);
    if (!resRows.length || !resRows[0].is_active) throw badRequest('This resident is not active');
    const [medRows] = await conn.query('SELECT id, is_active FROM medicines WHERE id = ?', [old.medicine_id]);
    if (!medRows.length || !medRows[0].is_active) throw badRequest('This medicine is no longer active');

    const [[{ today }]] = await conn.query('SELECT CURDATE() AS today');
    const startDate = b.start_date !== undefined ? b.start_date : today;
    if (!isValidDate(startDate)) throw badRequest('start_date must be a real date (YYYY-MM-DD)');

    let endDate = null;
    if (b.end_date !== undefined && b.end_date !== null && b.end_date !== '') {
      if (!isValidDate(b.end_date)) throw badRequest('end_date must be a real date (YYYY-MM-DD)');
      if (b.end_date < startDate) throw badRequest('end_date must not be before start_date');
      endDate = b.end_date;
    }

    const [dup] = await conn.query(
      `SELECT id FROM prescriptions
        WHERE resident_id = ? AND medicine_id = ? AND is_active = 1
          AND start_date <= COALESCE(?, '9999-12-31')
          AND COALESCE(end_date, '9999-12-31') >= ?
        LIMIT 1`,
      [old.resident_id, old.medicine_id, endDate, startDate]);
    if (dup.length) {
      throw conflict('DUPLICATE_PRESCRIPTION',
        'This resident already has an active prescription for this medicine in those dates');
    }

    const quantity = b.quantity_per_dose !== undefined ? Number(b.quantity_per_dose) : old.quantity_per_dose;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      throw badRequest('quantity_per_dose must be a whole number from 1 to 20');
    }
    const instructions = b.instructions !== undefined
      ? optionalText(b.instructions, 255, 'instructions')
      : old.instructions;
    const holdRule = b.hold_rule !== undefined
      ? optionalText(b.hold_rule, 255, 'hold_rule')
      : old.hold_rule;
    const isHighAlert = b.is_high_alert !== undefined ? Boolean(b.is_high_alert) : old.is_high_alert;
    const preDoseVitalType = b.pre_dose_vital_type !== undefined ? b.pre_dose_vital_type : (old.pre_dose_vital_type || 'none');
    if (!VITAL_TYPES.has(preDoseVitalType)) {
      throw badRequest('pre_dose_vital_type must be none, bp, blood_sugar, pulse, spo2, or temperature');
    }
    const requiresWitness = b.requires_witness !== undefined ? Boolean(b.requires_witness) : old.requires_witness;
    const freq = old.is_prn
      ? { frequency_type: 'daily', days_of_week: null, interval_days: null }
      : (b.frequency_type !== undefined
        ? parseFrequency(b, false)
        : {
            frequency_type: old.frequency_type || 'daily',
            days_of_week: old.days_of_week?.length ? old.days_of_week.join(',') : null,
            interval_days: old.interval_days ?? null,
          });
    const times = old.is_prn ? [] : (b.times !== undefined ? parseTimes(b.times) : old.times);
    const maxDailyDoses = old.is_prn
      ? (b.max_daily_doses !== undefined ? Number(b.max_daily_doses) : (old.max_daily_doses ?? 3))
      : null;

    const [result] = await conn.query(
      `INSERT INTO prescriptions
         (resident_id, medicine_id, doctor_id, dosage, quantity_per_dose, instructions,
          is_prn, max_daily_doses, hold_rule, is_high_alert, pre_dose_vital_type, requires_witness,
          frequency_type, days_of_week, interval_days,
          start_date, end_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [old.resident_id, old.medicine_id, req.user.id, old.dosage || '', quantity, instructions,
        old.is_prn ? 1 : 0, maxDailyDoses, holdRule,
        isHighAlert ? 1 : 0, preDoseVitalType, requiresWitness ? 1 : 0,
        freq.frequency_type, freq.days_of_week, freq.interval_days,
        startDate, endDate]);

    if (!old.is_prn) {
      await conn.query('INSERT INTO schedules (prescription_id, time_of_day) VALUES ?',
        [times.map((t) => [result.insertId, `${t}:00`])]);
      await createDailyDoses({ onlyUpcoming: true, prescriptionId: result.insertId, conn });
    }

    return loadPrescription(conn, result.insertId);
  });

  res.status(201).json(renewed);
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
