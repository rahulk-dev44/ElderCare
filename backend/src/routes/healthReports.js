// Person B: POST /api/health-reports  (doctor). API.md section 8.
// (Reading a resident's reports lives in residents.js: GET /residents/:id/health-reports)
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, notFound, asyncHandler } = require('../utils/errors');
const { isValidDate, str, parseId } = require('../utils/validate');

const router = express.Router();

router.post('/', authenticate, requireRole('doctor'), asyncHandler(async (req, res) => {
  const residentId = parseId(req.body.resident_id, 'resident_id');
  const notes = str(req.body.notes);
  if (!notes) throw badRequest('notes is required');
  if (notes.length > 5000) throw badRequest('notes must be 5000 characters or fewer');

  let reportDate = null; // null -> the database uses today's date
  if (req.body.report_date !== undefined && req.body.report_date !== null) {
    if (!isValidDate(req.body.report_date)) throw badRequest('report_date must be a real date (YYYY-MM-DD)');
    reportDate = req.body.report_date;
  }

  const [resident] = await pool.query('SELECT id FROM residents WHERE id = ?', [residentId]);
  if (!resident.length) throw notFound('Resident not found');

  // doctor_id always comes from the token, never from the request body
  const [result] = await pool.query(
    'INSERT INTO health_reports (resident_id, doctor_id, notes, report_date) VALUES (?, ?, ?, COALESCE(?, CURDATE()))',
    [residentId, req.user.id, notes, reportDate]);

  const [rows] = await pool.query(
    `SELECT h.id, h.resident_id, h.doctor_id, u.name AS doctor_name, h.notes, h.report_date
       FROM health_reports h JOIN users u ON u.id = h.doctor_id WHERE h.id = ?`, [result.insertId]);
  res.status(201).json(rows[0]);
}));

module.exports = router;
