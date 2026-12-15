// Person B: residents, caregiver assignment, and a resident's health reports.
// Follows API.md sections 5 and 8.
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { str, parseId, optionalText, validAvatarUrl, optionalPhone, optionalBloodGroup } = require('../utils/validate');
const { buildHealthReportPdf } = require('../services/healthReportPdf');
const { buildMarPdf } = require('../services/marPdf');
const { canCaregiverAccessResident, CAREGIVER_ACCESS_SQL } = require('../utils/caregiverAccess');
const { parseWristbandPayload } = require('../utils/clinicalSafety');

const router = express.Router();
const MAX_RESIDENTS_PER_CAREGIVER = 5;

const RESIDENT_SELECT = `
  SELECT r.id, r.name, r.age, r.details, r.allergies, r.avatar_url,
         r.blood_group, r.emergency_contact_name, r.emergency_contact_relation, r.emergency_contact_phone,
         r.family_token, r.family_digest_opt_in, r.wristband_code,
         r.caregiver_id, u.name AS caregiver_name, r.is_active
    FROM residents r
    LEFT JOIN users u ON u.id = r.caregiver_id`;

const toResident = (row, includeFamilyToken = false) => ({
  id: row.id,
  name: row.name,
  age: row.age,
  details: row.details,
  allergies: row.allergies,
  avatar_url: row.avatar_url || null,
  blood_group: row.blood_group || null,
  emergency_contact_name: row.emergency_contact_name || null,
  emergency_contact_relation: row.emergency_contact_relation || null,
  emergency_contact_phone: row.emergency_contact_phone || null,
  wristband_code: row.wristband_code || (row.id ? `EC-RES-${String(row.id).padStart(4, '0')}` : null),
  ...(includeFamilyToken ? {
    family_token: row.family_token || null,
    family_digest_opt_in: !!row.family_digest_opt_in,
  } : {}),
  caregiver_id: row.caregiver_id,
  caregiver_name: row.caregiver_name || null,
  is_active: !!row.is_active,
});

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

async function loadResident(conn, id, includeFamilyToken = false) {
  const [rows] = await conn.query(`${RESIDENT_SELECT} WHERE r.id = ?`, [id]);
  return rows.length ? toResident(rows[0], includeFamilyToken) : null;
}

// GET /api/residents?search=sav
// manager, doctor: all active residents.  caregiver: ONLY their own + actively covered residents.
// Includes 7-day adherence summary per resident.
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const where = ['r.is_active = 1'];
  const params = [];
  if (req.user.role === 'caregiver') {
    where.push(CAREGIVER_ACCESS_SQL);
    params.push(req.user.id, req.user.id);
  }
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search) {
    where.push('r.name LIKE ?');
    params.push(`%${search}%`);
  }
  const [rows] = await pool.query(`${RESIDENT_SELECT} WHERE ${where.join(' AND ')} ORDER BY r.name`, params);

  const adherenceById = {};
  if (rows.length) {
    const [adhRows] = await pool.query(
      `SELECT p.resident_id,
              SUM(d.status = 'given') AS given_count,
              SUM(d.status = 'missed') AS missed_count
         FROM dose_logs d
         JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
        WHERE p.resident_id IN (?)
          AND d.status IN ('given', 'missed')
          AND d.scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
          AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
        GROUP BY p.resident_id`,
      [rows.map((r) => r.id)]);
    for (const a of adhRows) {
      const given = Number(a.given_count || 0);
      const missed = Number(a.missed_count || 0);
      const total = given + missed;
      adherenceById[a.resident_id] = {
        given,
        missed,
        pct: total > 0 ? Math.round((given * 100) / total) : null,
      };
    }
  }

  res.json(rows.map((r) => ({
    ...toResident(r, req.user.role === 'manager'),
    covering_for_name: req.user.role === 'caregiver' && r.caregiver_id && r.caregiver_id !== req.user.id
      ? r.caregiver_name
      : null,
    adherence_7d: adherenceById[r.id] || { given: 0, missed: 0, pct: null },
  })));
}));

// GET /api/residents/verify-code?code=EC-RES-0001  (any staff; caregivers limited to assigned/covered residents)
router.get('/verify-code', authenticate, asyncHandler(async (req, res) => {
  const parsed = parseWristbandPayload(req.query.code);
  if (!parsed || !parsed.code) throw badRequest('code is required');

  const [rows] = await pool.query(
    `${RESIDENT_SELECT}
      WHERE r.is_active = 1
        AND (UPPER(r.wristband_code) = ? OR (? IS NOT NULL AND r.id = ? AND CONCAT('EC-RES-', LPAD(r.id, 4, '0')) = ?))
      LIMIT 1`,
    [parsed.code, parsed.residentId, parsed.residentId, parsed.code]);
  if (!rows.length) throw notFound('No active resident matches that wristband / QR code');

  const r = rows[0];
  if (parsed.residentId !== null && parsed.residentId !== r.id) {
    throw notFound('QR code resident ID does not match wristband code');
  }
  if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, r.caregiver_id, req.user.id))) {
    throw forbidden('This resident is not assigned to you');
  }

  res.json({ verified: true, resident: toResident(r, false) });
}));

// GET /api/residents/:id  -> resident + current prescriptions
router.get('/:id', authenticate, asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const resident = await loadResident(pool, id, req.user.role === 'manager');
  if (!resident) throw notFound('Resident not found');
  if (req.user.role === 'caregiver' && !(await canCaregiverAccessResident(pool, resident.caregiver_id, req.user.id))) {
    throw forbidden('This resident is not assigned to you');
  }

  const [prescriptions] = await pool.query(
    `SELECT p.id, p.medicine_id, m.name AS medicine_name, m.expiry_date,
            (m.expiry_date IS NOT NULL AND m.expiry_date < CURDATE()) AS is_expired,
            p.dosage, p.quantity_per_dose, p.instructions, p.is_prn, p.max_daily_doses,
            p.hold_rule, p.is_high_alert, p.pre_dose_vital_type, p.requires_witness,
            p.frequency_type, p.days_of_week, p.interval_days, p.start_date, p.end_date
       FROM prescriptions p
       JOIN medicines m ON m.id = p.medicine_id
      WHERE p.resident_id = ? AND p.is_active = 1
      ORDER BY p.is_prn, m.name`, [id]);

  const timesByPrescription = {};
  const prnGivenToday = {};
  if (prescriptions.length) {
    const [schedules] = await pool.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) AND is_active = 1 ORDER BY time_of_day',
      [prescriptions.map((p) => p.id)]);
    for (const s of schedules) {
      (timesByPrescription[s.prescription_id] ||= []).push(String(s.time_of_day).slice(0, 5)); // 'HH:MM'
    }
    const prnIds = prescriptions.filter((p) => p.is_prn).map((p) => p.id);
    if (prnIds.length) {
      const [prnCounts] = await pool.query(
        `SELECT prescription_id, COUNT(*) AS n
           FROM dose_logs
          WHERE prescription_id IN (?) AND status = 'given'
            AND scheduled_at >= CURDATE() AND scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)
          GROUP BY prescription_id`,
        [prnIds]);
      for (const row of prnCounts) prnGivenToday[row.prescription_id] = Number(row.n);
    }
  }

  res.json({
    ...resident,
    covering_for_name: req.user.role === 'caregiver' && resident.caregiver_id && resident.caregiver_id !== req.user.id
      ? resident.caregiver_name
      : null,
    prescriptions: prescriptions.map((p) => ({
      ...p,
      is_expired: !!p.is_expired,
      is_prn: !!p.is_prn,
      max_daily_doses: p.max_daily_doses ?? null,
      hold_rule: p.hold_rule ?? null,
      is_high_alert: !!p.is_high_alert,
      pre_dose_vital_type: p.pre_dose_vital_type || 'none',
      requires_witness: !!p.requires_witness,
      frequency_type: p.frequency_type || 'daily',
      days_of_week: p.days_of_week ? String(p.days_of_week).split(',').map(Number) : [],
      interval_days: p.interval_days ?? null,
      prn_given_today: p.is_prn ? (prnGivenToday[p.id] || 0) : undefined,
      times: timesByPrescription[p.id] || [],
    })),
  });
}));

// POST /api/residents  (manager)
router.post('/', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const name = validName(req.body.name);
  const age = validAge(req.body.age);
  const details = optionalText(req.body.details, 2000, 'details');
  const allergies = optionalText(req.body.allergies, 255, 'allergies');
  const avatarUrl = req.body.avatar_url !== undefined ? validAvatarUrl(req.body.avatar_url) : null;
  const bloodGroup = optionalBloodGroup(req.body.blood_group);
  const emergencyName = optionalText(req.body.emergency_contact_name, 100, 'emergency_contact_name');
  const emergencyRelation = optionalText(req.body.emergency_contact_relation, 50, 'emergency_contact_relation');
  const emergencyPhone = optionalPhone(req.body.emergency_contact_phone, 'emergency_contact_phone');
  const caregiverId = req.body.caregiver_id === undefined || req.body.caregiver_id === null
    ? null : parseId(req.body.caregiver_id, 'caregiver_id');

  const resident = await withTransaction(async (conn) => {
    if (caregiverId) await assertCaregiverHasRoom(conn, caregiverId, null);
    const [result] = await conn.query(
      `INSERT INTO residents
         (name, age, details, allergies, avatar_url, blood_group,
          emergency_contact_name, emergency_contact_relation, emergency_contact_phone, caregiver_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [name, age, details, allergies, avatarUrl, bloodGroup, emergencyName, emergencyRelation, emergencyPhone, caregiverId]);
    const wristbandCode = `EC-RES-${String(result.insertId).padStart(4, '0')}`;
    await conn.query('UPDATE residents SET wristband_code = ? WHERE id = ?', [wristbandCode, result.insertId]);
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
  if (req.body.blood_group !== undefined) { sets.push('blood_group = ?'); vals.push(optionalBloodGroup(req.body.blood_group)); }
  if (req.body.emergency_contact_name !== undefined) {
    sets.push('emergency_contact_name = ?');
    vals.push(optionalText(req.body.emergency_contact_name, 100, 'emergency_contact_name'));
  }
  if (req.body.emergency_contact_relation !== undefined) {
    sets.push('emergency_contact_relation = ?');
    vals.push(optionalText(req.body.emergency_contact_relation, 50, 'emergency_contact_relation'));
  }
  if (req.body.emergency_contact_phone !== undefined) {
    sets.push('emergency_contact_phone = ?');
    vals.push(optionalPhone(req.body.emergency_contact_phone, 'emergency_contact_phone'));
  }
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

// POST /api/residents/reassign  (manager)  body: { assignments: [{ resident_id, caregiver_id }] }
// Atomic bulk/swap reassignment: validates final per-caregiver cap (max 5 active residents)
// so two full caregivers can swap residents in one request without hitting CAREGIVER_FULL mid-step.
router.post('/reassign', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const list = req.body?.assignments;
  if (!Array.isArray(list) || list.length === 0 || list.length > 50) {
    throw badRequest('assignments must be a non-empty list (max 50)');
  }
  const parsed = list.map((item) => ({
    resident_id: parseId(item?.resident_id, 'resident_id'),
    caregiver_id: parseId(item?.caregiver_id, 'caregiver_id'),
  }));
  if (new Set(parsed.map((p) => p.resident_id)).size !== parsed.length) {
    throw badRequest('assignments must not contain duplicate resident_id values');
  }

  const updated = await withTransaction(async (conn) => {
    const [activeResidents] = await conn.query(
      'SELECT id, caregiver_id, is_active FROM residents WHERE is_active = 1 FOR UPDATE');
    const byResId = new Map(activeResidents.map((r) => [r.id, r]));
    for (const a of parsed) {
      if (!byResId.has(a.resident_id)) throw notFound(`Active resident ${a.resident_id} not found`);
    }

    const targetCaregiverIds = [...new Set(parsed.map((a) => a.caregiver_id))];
    const [cgRows] = await conn.query(
      'SELECT id, name, role, is_active FROM users WHERE id IN (?) FOR UPDATE',
      [targetCaregiverIds]);
    const cgById = new Map(cgRows.map((u) => [u.id, u]));
    for (const cgId of targetCaregiverIds) {
      const cg = cgById.get(cgId);
      if (!cg || cg.role !== 'caregiver' || !cg.is_active) {
        throw badRequest('Every caregiver_id must belong to an active caregiver');
      }
    }

    // Compute final resident counts per caregiver after applying all moves simultaneously
    const moveMap = new Map(parsed.map((a) => [a.resident_id, a.caregiver_id]));
    const finalCounts = new Map();
    for (const r of activeResidents) {
      const nextCg = moveMap.has(r.id) ? moveMap.get(r.id) : r.caregiver_id;
      if (nextCg) finalCounts.set(nextCg, (finalCounts.get(nextCg) || 0) + 1);
    }
    for (const cgId of targetCaregiverIds) {
      if ((finalCounts.get(cgId) || 0) > MAX_RESIDENTS_PER_CAREGIVER) {
        throw conflict('CAREGIVER_FULL', `${cgById.get(cgId).name} would exceed ${MAX_RESIDENTS_PER_CAREGIVER} residents`);
      }
    }

    for (const a of parsed) {
      await conn.query('UPDATE residents SET caregiver_id = ? WHERE id = ?', [a.caregiver_id, a.resident_id]);
    }
    const [rows] = await conn.query(
      `${RESIDENT_SELECT} WHERE r.id IN (?) ORDER BY r.name`,
      [parsed.map((a) => a.resident_id)]);
    return rows.map(toResident);
  });

  res.json(updated);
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

  const [[takenDoses], [prescriptions], [reports], [vitals]] = await Promise.all([
    pool.query(
      `SELECT d.id, d.scheduled_at, d.given_at, d.note,
              m.name AS medicine_name, p.dosage, p.quantity_per_dose,
              gu.name AS given_by_name
         FROM dose_logs d
         LEFT JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p  ON p.id = COALESCE(s.prescription_id, d.prescription_id)
         JOIN medicines m      ON m.id = p.medicine_id
         LEFT JOIN users gu    ON gu.id = d.given_by
        WHERE p.resident_id = ? AND d.status = 'given'
        ORDER BY COALESCE(d.given_at, d.scheduled_at) DESC, m.name ASC`,
      [id]
    ),
    pool.query(
      `SELECT p.id, m.name AS medicine_name, u.name AS doctor_name,
              p.dosage, p.quantity_per_dose, p.instructions, p.is_prn, p.max_daily_doses,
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
    pool.query(
      `SELECT v.id, v.recorded_at, v.systolic_bp, v.diastolic_bp, v.blood_sugar,
              v.temperature_c, v.pulse_bpm, v.spo2_pct, v.notes, u.name AS recorded_by_name
         FROM resident_vitals v
         JOIN users u ON u.id = v.recorded_by
        WHERE v.resident_id = ?
        ORDER BY v.recorded_at DESC, v.id DESC
        LIMIT 15`,
      [id]
    ),
  ]);

  const timesByPrescription = {};
  if (prescriptions.length) {
    const [schedules] = await pool.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) AND is_active = 1 ORDER BY time_of_day',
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
    vitals,
    generatedBy: req.user.name,
  });

  const slug = resident.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'resident';
  const today = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="health-report-${slug}-${today}.pdf"`);
  res.send(pdfBuffer);
}));

// GET /api/residents/:id/mar/pdf?month=YYYY-MM  (manager, doctor)
router.get('/:id/mar/pdf', authenticate, requireRole('manager', 'doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const resident = await loadResident(pool, id);
  if (!resident) throw notFound('Resident not found');

  const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
    ? req.query.month
    : new Date().toISOString().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  if (m < 1 || m > 12) throw badRequest('month must be YYYY-MM');
  const daysInMonth = new Date(y, m, 0).getDate();
  const start = `${month}-01`;
  const end = `${month}-${String(daysInMonth).padStart(2, '0')}`;

  const [rows] = await pool.query(
    `SELECT d.scheduled_at, d.status, m.name AS medicine_name, p.dosage, p.is_prn
       FROM dose_logs d
       LEFT JOIN schedules s ON s.id = d.schedule_id
       JOIN prescriptions p  ON p.id = COALESCE(s.prescription_id, d.prescription_id)
       JOIN medicines m      ON m.id = p.medicine_id
      WHERE p.resident_id = ?
        AND d.scheduled_at >= ?
        AND d.scheduled_at < DATE_ADD(?, INTERVAL 1 DAY)
      ORDER BY m.name, d.scheduled_at`,
    [id, start, end]);

  const pdfBuffer = await buildMarPdf({
    resident,
    month,
    daysInMonth,
    rows,
    generatedBy: req.user.name,
  });

  const slug = resident.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'resident';
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="mar-${slug}-${month}.pdf"`);
  res.send(pdfBuffer);
}));

module.exports = router;
