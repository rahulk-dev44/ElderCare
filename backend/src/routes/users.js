// Person B: staff accounts. Follows API.md section 4. Manager only.
const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, forbidden, notFound, conflict, asyncHandler } = require('../utils/errors');
const { isEmail, str, parseId } = require('../utils/validate');

const router = express.Router();
router.use(authenticate, requireRole('manager')); // every route in this file is manager-only

const toUser = (row) => ({
  id: row.id, name: row.name, email: row.email, role: row.role, is_active: !!row.is_active,
  avatar_url: row.avatar_url || null,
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

  const hash = await bcrypt.hash(password, 10);
  let result;
  try {
    [result] = await pool.query(
      'INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [name, email, hash, role]);
  } catch (err) {
    // two people creating the same email at the same moment
    if (err.code === 'ER_DUP_ENTRY') throw conflict('EMAIL_EXISTS', 'A user with this email already exists');
    throw err;
  }

  const [rows] = await pool.query('SELECT id, name, email, role, is_active, avatar_url, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at FROM users WHERE id = ?', [result.insertId]);
  res.status(201).json(toUser(rows[0]));
}));

// PATCH /api/users/:id   body: any of { name, is_active }
router.patch('/:id', asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'user id');

  const [found] = await pool.query('SELECT id, name, email, role, is_active, avatar_url, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at FROM users WHERE id = ?', [id]);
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
  const [rows] = await pool.query('SELECT id, name, email, role, is_active, avatar_url, whatsapp_number, whatsapp_opt_in, whatsapp_opted_in_at FROM users WHERE id = ?', [id]);
  res.json(toUser(rows[0]));
}));

module.exports = router;
