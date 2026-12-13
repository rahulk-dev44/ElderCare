const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { badRequest, unauthorized, forbidden, asyncHandler } = require('../utils/errors');

const router = express.Router();

// A real bcrypt hash of a random string. We compare against it when the email
// does not exist, so "unknown email" and "wrong password" take the same time.
const DUMMY_HASH = '$2b$10$iw50uInfGF5IRLX2CLeYQuZJ2ctEZ2mk4GRtG0.FdMpeGewJv0zsa';

// POST /api/auth/login        (public)
router.post('/login', asyncHandler(async (req, res) => {
  const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body.password === 'string' ? req.body.password : '';
  if (!email || !password) throw badRequest('email and password are required');

  const [rows] = await pool.query(
    `SELECT id, name, email, role, password_hash, is_active, avatar_url,
            phone_number, address, job_title, whatsapp_number, whatsapp_opt_in, created_at
       FROM users WHERE email = ?`,
    [email]
  );
  const user = rows[0];

  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  // Same message for "no such user", "inactive user" and "wrong password"
  if (!user || !user.is_active || !ok) throw unauthorized('Invalid email or password');

  const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });

  res.json({
    token,
    user: {
      id: user.id, name: user.name, email: user.email, role: user.role,
      avatar_url: user.avatar_url || null, created_at: user.created_at || null,
      phone_number: user.phone_number || null,
      address: user.address || null,
      job_title: user.job_title || null,
      ...(user.role === 'caregiver' ? {
        whatsapp_number: user.whatsapp_number || null,
        whatsapp_opt_in: !!user.whatsapp_opt_in,
      } : {}),
    },
  });
}));

// GET /api/auth/me            (any logged-in role)
router.get('/me', authenticate, (req, res) => {
  res.json(req.user); // { id, name, email, role, avatar_url, ... }, set by authenticate
});

// PATCH /api/auth/me/avatar   (manager only — caregivers/doctors are read-only)
// body: { avatar_url } — a preset path (/avatars/avatar-1.jpg), an https URL,
// or a resized data:image upload from the profile popup. null/empty clears it.
router.patch('/me/avatar', authenticate, asyncHandler(async (req, res) => {
  if (req.user.role !== 'manager') throw forbidden('Only managers can change profile photos');
  const raw = req.body.avatar_url;
  let value = null;
  if (raw !== null && raw !== undefined && raw !== '') {
    if (typeof raw !== 'string' || raw.length > 250000) {
      throw badRequest('avatar_url is too large');
    }
    const ok = /^(\/|https?:\/\/|data:image\/(png|jpeg|jpg|webp);base64,)/.test(raw);
    if (!ok) throw badRequest('avatar_url must be an image path, URL or uploaded image');
    value = raw;
  }
  await pool.query('UPDATE users SET avatar_url = ? WHERE id = ?', [value, req.user.id]);
  res.json({ avatar_url: value });
}));

module.exports = router;
