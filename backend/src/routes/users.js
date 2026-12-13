// Person B: staff accounts. Follows API.md section 4. Manager only.
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { isEmail, str, parseId, isValidDate, optionalText } = require('../utils/validate');

const router = express.Router();
router.use(authenticate, requireRole('manager')); // every route in this file is manager-only

// Optional contact phone: spaces/dashes stripped, international format.
// Returns the normalized number, null when empty, throws when invalid.
function parsePhone(raw, field = 'phone_number') {
  const number = str(raw).replace(/[\s()-]/g, '');
  if (!number) return null;
  if (!/^\+?[1-9]\d{7,14}$/.test(number)) {
    throw badRequest(`${field} must be a valid phone number, e.g. +919876543210`);
  }
  return number;
}

// Optional short text (address, job title): trimmed, length-capped, null when empty.
function parseOptionalText(raw, field, max) {
  const text = str(raw).slice(0, max + 1);
  if (text.length > max) throw badRequest(`${field} must be at most ${max} characters`);
  return text || null;
}

const toUser = (row) => ({
  id: row.id, name: row.name, email: row.email, role: row.role, is_active: !!row.is_active,
  avatar_url: row.avatar_url || null,
  phone_number: row.phone_number || null,
  address: row.address || null,
  job_title: row.job_title || null,
  ...(row.role === 'caregiver' ? {
    whatsapp_number: row.whatsapp_number || null,
    whatsapp_opt_in: !!row.whatsapp_opt_in,
    whatsapp_opted_in_at: row.whatsapp_opted_in_at || null,
  } : {}),
});

// GET /api/users?role=caregiver
// Lists doctors and caregivers (manager accounts are not managed here).
router.get('/', asyncHandler(async (req, res) => {
  const role = req.query.role;
  if (role !== undefined && !['doctor', 'caregiver'].includes(role)) {
    throw badRequest("role must be 'doctor' or 'caregiver'");
  }
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.is_active, u.avatar_url,
            u.phone_number, u.address, u.job_title,
            u.whatsapp_number, u.whatsapp_opt_in, u.whatsapp_opted_in_at,
            (SELECT COUNT(*) FROM residents r WHERE r.caregiver_id = u.id AND r.is_active = 1) AS resident_count
       FROM users u
      WHERE u.role IN ('doctor', 'caregiver') AND (? IS NULL OR u.role = ?)
      ORDER BY u.is_active DESC, u.role, u.name`,
    [role ?? null, role ?? null]);

  res.json(rows.map((r) => {
    const user = toUser(r);
    if (r.role === 'caregiver') user.resident_count = Number(r.resident_count);
    return user;
  }));
}));

// POST /api/users
router.post('/', asyncHandler(async (req, res) => {
  const name = str(req.body.name);
  const email = str(req.body.email).toLowerCase();
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  const role = req.body.role;

  if (!name || name.length > 100) throw badRequest('name is required (max 100 characters)');
  if (!isEmail(email)) throw badRequest('A valid email is required');
  if (password.length < 8 || password.length > 72) throw badRequest('password must be 8 to 72 characters');
  if (!['doctor', 'caregiver'].includes(role)) throw badRequest("role must be 'doctor' or 'caregiver'");

  const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
  if (existing.length) throw conflict('EMAIL_EXISTS', 'A user with this email already exists');

  const phone_number = req.body.phone_number !== undefined ? parsePhone(req.body.phone_number) : null;
  const address = req.body.address !== undefined ? parseOptionalText(req.body.address, 'address', 255) : null;
  const job_title = req.body.job_title !== undefined ? parseOptionalText(req.body.job_title, 'job_title', 100) : null;

  const hash = await bcrypt.hash(password, 10);
  let result;
  try {
    [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role, phone_number, address, job_title) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [name, email, hash, role, phone_number, address, job_title]);
  } catch (err) {
    // two people creating the same email at the same moment
    if (err.code === 'ER_DUP_ENTRY') throw conflict('EMAIL_EXISTS', 'A user with this email already exists');
    throw err;
  }

  const [rows] = await pool.query('SELECT id, name, email, role, is_active, avatar_url, phone_number, address, job_title, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at FROM users WHERE id = ?', [result.insertId]);
  res.status(201).json(toUser(rows[0]));
}));

// PATCH /api/users/:id   body: any of { name, is_active }
router.patch('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user id');

  const [found] = await pool.query('SELECT id, name, email, role, is_active, avatar_url, phone_number, address, job_title, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at FROM users WHERE id = ?', [id]);
  if (!found.length) throw notFound('User not found');
  const user = found[0];
  if (!['doctor', 'caregiver'].includes(user.role)) throw forbidden('Manager accounts cannot be changed here');

  const sets = [];
  const vals = [];

  if (req.body.name !== undefined) {
    const name = str(req.body.name);
    if (!name || name.length > 100) throw badRequest('name must be 1 to 100 characters');
    sets.push('name = ?'); vals.push(name);
  }
  if (req.body.email !== undefined) {
    const email = str(req.body.email).toLowerCase();
    if (!isEmail(email)) throw badRequest('A valid email is required');
    if (email !== user.email) {
      const [dupe] = await pool.query('SELECT id FROM users WHERE email = ? AND id <> ?', [email, id]);
      if (dupe.length) throw conflict('EMAIL_EXISTS', 'A user with this email already exists');
    }
    sets.push('email = ?'); vals.push(email);
  }
  if (req.body.phone_number !== undefined) {
    sets.push('phone_number = ?'); vals.push(parsePhone(req.body.phone_number));
  }
  if (req.body.address !== undefined) {
    sets.push('address = ?'); vals.push(parseOptionalText(req.body.address, 'address', 255));
  }
  if (req.body.job_title !== undefined) {
    sets.push('job_title = ?'); vals.push(parseOptionalText(req.body.job_title, 'job_title', 100));
  }
  if (req.body.is_active !== undefined) {
    if (typeof req.body.is_active !== 'boolean') throw badRequest('is_active must be true or false');
    if (req.body.is_active === false && user.role === 'caregiver') {
      const [[c]] = await pool.query(
        'SELECT COUNT(*) AS n FROM residents WHERE caregiver_id = ? AND is_active = 1', [id]);
      if (Number(c.n) > 0) throw conflict('CONFLICT', 'Reassign their residents first');
    }
    sets.push('is_active = ?'); vals.push(req.body.is_active ? 1 : 0);
  }
  if (req.body.avatar_url !== undefined) {
    const raw = req.body.avatar_url;
    if (raw === null || raw === '') {
      sets.push('avatar_url = ?'); vals.push(null);
    } else {
      if (typeof raw !== 'string' || raw.length > 250000) throw badRequest('avatar_url is too large');
      if (!/^(\/|https?:\/\/|data:image\/(png|jpeg|jpg|webp);base64,)/.test(raw)) {
        throw badRequest('avatar_url must be an image path, URL or uploaded image');
      }
      sets.push('avatar_url = ?'); vals.push(raw);
    }
  }
  if (req.body.whatsapp_number !== undefined || req.body.whatsapp_opt_in !== undefined) {
    if (user.role !== 'caregiver') throw badRequest('WhatsApp settings are only available for caregivers');
  }
  if (req.body.whatsapp_number !== undefined) {
    const number = str(req.body.whatsapp_number).replace(/[\s()-]/g, '');
    if (number && !/^\+[1-9]\d{7,14}$/.test(number)) {
      throw badRequest('whatsapp_number must use international format, e.g. +919876543210');
    }
    sets.push('whatsapp_number = ?'); vals.push(number || null);
    if (!number) {
      sets.push('whatsapp_opt_in = 0');
      sets.push('whatsapp_opted_in_at = NULL');
    }
  }
  if (req.body.whatsapp_opt_in !== undefined) {
    if (typeof req.body.whatsapp_opt_in !== 'boolean') throw badRequest('whatsapp_opt_in must be true or false');
    const effectiveNumber = req.body.whatsapp_number !== undefined
      ? str(req.body.whatsapp_number).replace(/[\s()-]/g, '')
      : user.whatsapp_number;
    if (req.body.whatsapp_opt_in && !effectiveNumber) {
      throw badRequest('A WhatsApp number is required before opting in');
    }
    sets.push('whatsapp_opt_in = ?'); vals.push(req.body.whatsapp_opt_in ? 1 : 0);
    sets.push('whatsapp_opted_in_at = ?'); vals.push(req.body.whatsapp_opt_in ? new Date() : null);
  }
  if (!sets.length) throw badRequest('Nothing to update (send name and/or is_active)');

  await pool.query(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
  const [rows] = await pool.query('SELECT id, name, email, role, is_active, avatar_url, phone_number, address, job_title, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at FROM users WHERE id = ?', [id]);
  res.json(toUser(rows[0]));
}));

// ---- Temporary Caregiver Shift Covers (manager) --------------------------

// GET /api/users/covers
router.get('/covers', asyncHandler(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT c.id, c.primary_caregiver_id, p.name AS primary_caregiver_name,
            c.cover_caregiver_id, cv.name AS cover_caregiver_name,
            c.start_date, c.end_date, c.note, c.is_active,
            (c.is_active = 1 AND CURDATE() BETWEEN c.start_date AND c.end_date) AS is_currently_active
       FROM caregiver_covers c
       JOIN users p  ON p.id = c.primary_caregiver_id
       JOIN users cv ON cv.id = c.cover_caregiver_id
      WHERE c.is_active = 1 AND c.end_date >= CURDATE()
      ORDER BY c.start_date ASC, c.id DESC`);
  res.json(rows.map((r) => ({ ...r, is_active: !!r.is_active, is_currently_active: !!r.is_currently_active })));
}));

// POST /api/users/covers   body: { primary_caregiver_id, cover_caregiver_id, start_date, end_date, note? }
router.post('/covers', asyncHandler(async (req, res) => {
  const b = req.body || {};
  const primaryId = parseId(b.primary_caregiver_id, 'primary_caregiver_id');
  const coverId = parseId(b.cover_caregiver_id, 'cover_caregiver_id');
  if (primaryId === coverId) throw badRequest('A caregiver cannot cover for themselves');
  if (!isValidDate(b.start_date) || !isValidDate(b.end_date)) {
    throw badRequest('start_date and end_date must be YYYY-MM-DD');
  }
  if (b.end_date < b.start_date) throw badRequest('end_date must not be before start_date');
  const note = optionalText(b.note, 255, 'note');

  const [users] = await pool.query(
    "SELECT id, role, is_active FROM users WHERE id IN (?) AND role = 'caregiver' AND is_active = 1",
    [[primaryId, coverId]]);
  if (users.length < 2) throw badRequest('Both primary and cover caregivers must be active caregivers');

  const [result] = await pool.query(
    `INSERT INTO caregiver_covers
       (primary_caregiver_id, cover_caregiver_id, start_date, end_date, note, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [primaryId, coverId, b.start_date, b.end_date, note, req.user.id]);

  const [rows] = await pool.query(
    `SELECT c.id, c.primary_caregiver_id, p.name AS primary_caregiver_name,
            c.cover_caregiver_id, cv.name AS cover_caregiver_name,
            c.start_date, c.end_date, c.note, c.is_active,
            (c.is_active = 1 AND CURDATE() BETWEEN c.start_date AND c.end_date) AS is_currently_active
       FROM caregiver_covers c
       JOIN users p  ON p.id = c.primary_caregiver_id
       JOIN users cv ON cv.id = c.cover_caregiver_id
      WHERE c.id = ?`,
    [result.insertId]);
  res.status(201).json({ ...rows[0], is_active: !!rows[0].is_active, is_currently_active: !!rows[0].is_currently_active });
}));

// DELETE /api/users/covers/:id
router.delete('/covers/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'cover id');
  const [result] = await pool.query('UPDATE caregiver_covers SET is_active = 0 WHERE id = ? AND is_active = 1', [id]);
  if (!result.affectedRows) throw notFound('Shift cover not found');
  res.json({ deleted: true, id });
}));

module.exports = router;
