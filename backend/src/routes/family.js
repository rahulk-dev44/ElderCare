// Family Portal & Opt-In Digest: read-only tokenized resident updates for emergency contacts.
const crypto = require('crypto');
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, notFound, asyncHandler } = require('../utils/errors');
const { parseId } = require('../utils/validate');

const router = express.Router();

async function buildFamilySummary(residentId) {
  const [resRows] = await pool.query(
    `SELECT r.id, r.name, r.age, r.blood_group, r.allergies, r.avatar_url,
            r.emergency_contact_name, r.emergency_contact_relation, r.emergency_contact_phone,
            r.family_token, r.family_digest_opt_in, r.is_active,
            u.name AS caregiver_name
       FROM residents r
       LEFT JOIN users u ON u.id = r.caregiver_id
      WHERE r.id = ? AND r.is_active = 1`,
    [residentId]);
  if (!resRows.length) return null;
  const r = resRows[0];

  const [[prescriptions], [adh7], [adh30], [vitals], [reports]] = await Promise.all([
    pool.query(
      `SELECT p.id, m.name AS medicine_name, p.dosage, p.instructions, p.is_prn, p.frequency_type
         FROM prescriptions p
         JOIN medicines m ON m.id = p.medicine_id
        WHERE p.resident_id = ? AND p.is_active = 1
        ORDER BY p.is_prn, m.name`,
      [residentId]),
    pool.query(
      `SELECT SUM(d.status = 'given') AS given_count,
              SUM(d.status = 'missed') AS missed_count
         FROM dose_logs d
         JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
        WHERE p.resident_id = ? AND d.status IN ('given', 'missed')
          AND d.scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
          AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)`,
      [residentId]),
    pool.query(
      `SELECT SUM(d.status = 'given') AS given_count,
              SUM(d.status = 'missed') AS missed_count
         FROM dose_logs d
         JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
        WHERE p.resident_id = ? AND d.status IN ('given', 'missed')
          AND d.scheduled_at >= DATE_SUB(CURDATE(), INTERVAL 29 DAY)
          AND d.scheduled_at < DATE_ADD(CURDATE(), INTERVAL 1 DAY)`,
      [residentId]),
    pool.query(
      `SELECT recorded_at, systolic_bp, diastolic_bp, blood_sugar, temperature_c, pulse_bpm, spo2_pct
         FROM resident_vitals
        WHERE resident_id = ?
        ORDER BY recorded_at DESC, id DESC
        LIMIT 7`,
      [residentId]),
    pool.query(
      `SELECT h.report_date, h.notes, u.name AS doctor_name
         FROM health_reports h
         JOIN users u ON u.id = h.doctor_id
        WHERE h.resident_id = ?
        ORDER BY h.report_date DESC, h.id DESC
        LIMIT 5`,
      [residentId]),
  ]);

  const timesByPresc = {};
  if (prescriptions.length) {
    const [scheds] = await pool.query(
      'SELECT prescription_id, time_of_day FROM schedules WHERE prescription_id IN (?) AND is_active = 1 ORDER BY time_of_day',
      [prescriptions.map((p) => p.id)]);
    for (const s of scheds) {
      (timesByPresc[s.prescription_id] ||= []).push(String(s.time_of_day).slice(0, 5));
    }
  }

  const fmtAdh = (row) => {
    const g = Number(row?.given_count || 0);
    const m = Number(row?.missed_count || 0);
    const tot = g + m;
    return { given: g, missed: m, pct: tot > 0 ? Math.round((g * 100) / tot) : null };
  };

  return {
    resident: {
      id: r.id,
      name: r.name,
      age: r.age,
      blood_group: r.blood_group || null,
      allergies: r.allergies || null,
      avatar_url: r.avatar_url || null,
      caregiver_name: r.caregiver_name || null,
      emergency_contact_name: r.emergency_contact_name || null,
      emergency_contact_relation: r.emergency_contact_relation || null,
      emergency_contact_phone: r.emergency_contact_phone || null,
      family_digest_opt_in: !!r.family_digest_opt_in,
    },
    adherence_7d: fmtAdh(adh7[0]),
    adherence_30d: fmtAdh(adh30[0]),
    prescriptions: prescriptions.map((p) => ({
      medicine_name: p.medicine_name,
      dosage: p.dosage,
      instructions: p.instructions,
      is_prn: !!p.is_prn,
      frequency_type: p.frequency_type || 'daily',
      times: timesByPresc[p.id] || [],
    })),
    vitals: vitals.map((v) => ({
      ...v,
      temperature_c: v.temperature_c !== null ? Number(v.temperature_c) : null,
    })),
    reports,
  };
}

// POST /api/family/residents/:id/token   (manager)
// Generates (or rotates) a shareable read-only family token and sets opt-in = 1.
router.post('/residents/:id/token', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const [rows] = await pool.query('SELECT id, is_active FROM residents WHERE id = ?', [id]);
  if (!rows.length) throw notFound('Resident not found');
  if (!rows[0].is_active) throw badRequest('Cannot enable family link for an inactive resident');

  const token = crypto.randomBytes(24).toString('hex');
  await pool.query(
    'UPDATE residents SET family_token = ?, family_digest_opt_in = 1 WHERE id = ?',
    [token, id]);
  res.json({ resident_id: id, family_token: token, family_digest_opt_in: true });
}));

// DELETE /api/family/residents/:id/token   (manager)
// Revokes the resident's shareable family link.
router.delete('/residents/:id/token', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const [result] = await pool.query(
    'UPDATE residents SET family_token = NULL, family_digest_opt_in = 0 WHERE id = ?',
    [id]);
  if (!result.affectedRows) throw notFound('Resident not found');
  res.json({ resident_id: id, family_token: null, family_digest_opt_in: false });
}));

// GET /api/family/residents/:id/digest   (manager, doctor)
// Builds a ready-to-share weekly care digest message + WhatsApp share link.
router.get('/residents/:id/digest', authenticate, requireRole('manager', 'doctor'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'resident id');
  const data = await buildFamilySummary(id);
  if (!data) throw notFound('Resident not found');

  const [[tokRow]] = await pool.query('SELECT family_token FROM residents WHERE id = ?', [id]);
  const r = data.resident;
  const latestV = data.vitals[0];
  const vParts = [];
  if (latestV?.systolic_bp) vParts.push(`BP ${latestV.systolic_bp}/${latestV.diastolic_bp}`);
  if (latestV?.blood_sugar) vParts.push(`Sugar ${latestV.blood_sugar} mg/dL`);
  if (latestV?.spo2_pct) vParts.push(`SpO2 ${latestV.spo2_pct}%`);
  if (latestV?.temperature_c !== null && latestV?.temperature_c !== undefined) vParts.push(`Temp ${latestV.temperature_c}°C`);

  const baseUrl = (process.env.APP_BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
  const portalUrl = tokRow?.family_token ? `${baseUrl}/family/${tokRow.family_token}` : null;

  const lines = [
    `ElderCare Weekly Care Update — ${r.name}`,
    `Caregiver: ${r.caregiver_name || 'Care Team'}`,
    `7-day medication adherence: ${data.adherence_7d.pct !== null ? `${data.adherence_7d.pct}% (${data.adherence_7d.given} given, ${data.adherence_7d.missed} missed)` : 'No scheduled doses logged'}`,
    vParts.length ? `Latest vitals: ${vParts.join(', ')}` : 'Latest vitals: Not recorded recently',
    data.reports[0] ? `Latest doctor note (${data.reports[0].report_date}): ${data.reports[0].notes}` : null,
    portalUrl ? `Live read-only care portal: ${portalUrl}` : null,
  ].filter(Boolean);

  const message = lines.join('\n');
  const digits = (r.emergency_contact_phone || '').replace(/[^\d]/g, '');
  const wa_url = digits ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}` : null;

  res.json({ message, wa_url, portal_url: portalUrl });
}));

// GET /api/family/:token   (PUBLIC, read-only)
router.get('/:token', asyncHandler(async (req, res) => {
  const token = String(req.params.token || '').trim();
  if (!/^[a-f0-9]{24,64}$/.test(token)) throw notFound('Family care link not found or expired');

  const [rows] = await pool.query(
    'SELECT id FROM residents WHERE family_token = ? AND is_active = 1 LIMIT 1',
    [token]);
  if (!rows.length) throw notFound('Family care link not found or expired');

  const summary = await buildFamilySummary(rows[0].id);
  if (!summary) throw notFound('Family care link not found or expired');

  // Strip phone number before returning on public endpoint
  delete summary.resident.emergency_contact_phone;
  res.json(summary);
}));

module.exports = router;
