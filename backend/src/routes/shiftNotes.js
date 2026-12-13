// Manager Operations & Accountability: caregiver shift handoff / daily notes.
const express = require('express');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { badRequest, forbidden, notFound, asyncHandler } = require('../utils/errors');
const { parseId, optionalText } = require('../utils/validate');

const router = express.Router();
const SHIFTS = new Set(['morning', 'afternoon', 'night']);

function defaultShift() {
  const h = new Date().getHours();
  if (h < 14) return 'morning';
  if (h < 21) return 'afternoon';
  return 'night';
}

const NOTE_SELECT = `
  SELECT s.id, s.resident_id, r.name AS resident_name, r.avatar_url AS resident_avatar_url,
         s.author_id, u.name AS author_name, u.role AS author_role,
         s.shift, s.note, s.created_at
    FROM shift_notes s
    JOIN users u ON u.id = s.author_id
    LEFT JOIN residents r ON r.id = s.resident_id`;

// GET /api/shift-notes?resident_id=&shift=&limit=50
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const where = [];
  const params = [];

  if (req.query.resident_id !== undefined && req.query.resident_id !== '') {
    const residentId = parseId(req.query.resident_id, 'resident_id');
    const [resRows] = await pool.query('SELECT id, caregiver_id FROM residents WHERE id = ?', [residentId]);
    if (!resRows.length) throw notFound('Resident not found');
    if (req.user.role === 'caregiver' && resRows[0].caregiver_id !== req.user.id) {
      throw forbidden('This resident is not assigned to you');
    }
    where.push('s.resident_id = ?');
    params.push(residentId);
  } else if (req.user.role === 'caregiver') {
    where.push('(s.resident_id IS NULL OR r.caregiver_id = ?)');
    params.push(req.user.id);
  }

  if (req.query.shift !== undefined && req.query.shift !== '') {
    if (!SHIFTS.has(req.query.shift)) throw badRequest("shift must be 'morning', 'afternoon', or 'night'");
    where.push('s.shift = ?');
    params.push(req.query.shift);
  }

  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 100);
  const sql = `${NOTE_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY s.created_at DESC, s.id DESC LIMIT ?`;
  const [rows] = await pool.query(sql, [...params, limit]);
  res.json(rows);
}));

// POST /api/shift-notes  (caregiver, doctor, manager)
router.post('/', authenticate, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const note = optionalText(b.note, 2000, 'note');
  if (!note) throw badRequest('note is required');

  const shift = b.shift === undefined || b.shift === '' ? defaultShift() : b.shift;
  if (!SHIFTS.has(shift)) throw badRequest("shift must be 'morning', 'afternoon', or 'night'");

  let residentId = null;
  if (b.resident_id !== undefined && b.resident_id !== null && b.resident_id !== '') {
    residentId = parseId(b.resident_id, 'resident_id');
    const [resRows] = await pool.query('SELECT id, caregiver_id, is_active FROM residents WHERE id = ?', [residentId]);
    if (!resRows.length) throw notFound('Resident not found');
    if (!resRows[0].is_active) throw badRequest('This resident is not active');
    if (req.user.role === 'caregiver' && resRows[0].caregiver_id !== req.user.id) {
      throw forbidden('This resident is not assigned to you');
    }
  }

  const [result] = await pool.query(
    'INSERT INTO shift_notes (resident_id, author_id, shift, note) VALUES (?, ?, ?, ?)',
    [residentId, req.user.id, shift, note]);
  const [rows] = await pool.query(`${NOTE_SELECT} WHERE s.id = ?`, [result.insertId]);
  res.status(201).json(rows[0]);
}));

module.exports = router;
