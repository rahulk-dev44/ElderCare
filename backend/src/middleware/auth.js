const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { unauthorized, forbidden, asyncHandler } = require('../utils/errors');

// 1) authenticate: checks the "Authorization: Bearer <token>" header.
//    On success it sets  req.user = { id, name, email, role }.
//    The user is re-read from the database on every request, so a user who
//    is deactivated (is_active = 0) is locked out immediately.
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (err) {
    throw unauthorized(); // expired, tampered, or malformed token
  }

  const [rows] = await pool.query(
    `SELECT id, name, email, role, avatar_url, phone_number, address, job_title,
            whatsapp_number, whatsapp_opt_in, created_at
       FROM users WHERE id = ? AND is_active = 1`,
    [payload.id]
  );
  if (rows.length === 0) throw unauthorized();

  req.user = rows[0];
  next();
});

// 2) requireRole: use AFTER authenticate to restrict a route to some roles.
//      router.post('/', authenticate, requireRole('manager'), handler)
//      router.get('/',  authenticate, requireRole('manager', 'doctor'), handler)
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};

module.exports = { authenticate, requireRole };
