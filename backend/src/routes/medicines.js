// Person C: medicine inventory. Follows API.md section 6.
// Stock is counted in UNITS (tablets, capsules ...). It only changes by
// restocking (here) or by giving a dose (doses.js).
const express = require('express');
const pool = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, notFound, conflict, asyncHandler } = require('../utils/errors');
const { isValidDate, str, parseId, optionalText } = require('../utils/validate');
const { syncMedicineFromBatches } = require('../utils/batchStock');

const router = express.Router();

// is_low_stock, expires_soon, and daily_usage are worked out here, never stored
const MED_SELECT = `
  SELECT m.id, m.name, m.unit, m.stock, m.low_stock_limit, m.expiry_date, m.is_active,
         (m.stock <= m.low_stock_limit) AS is_low_stock,
         (m.expiry_date IS NOT NULL AND m.expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)) AS expires_soon,
         COALESCE((
           SELECT SUM(p.quantity_per_dose)
             FROM prescriptions p
             JOIN residents r ON r.id = p.resident_id AND r.is_active = 1
             JOIN schedules s ON s.prescription_id = p.id AND s.is_active = 1
            WHERE p.medicine_id = m.id
              AND p.is_active = 1 AND p.is_prn = 0
              AND p.start_date <= CURDATE()
              AND (p.end_date IS NULL OR p.end_date >= CURDATE())
         ), 0) AS daily_usage
    FROM medicines m`;

// Key order matches the example in API.md
const toMedicine = (r) => {
  const dailyUsage = Number(r.daily_usage || 0);
  return {
    id: r.id, name: r.name, unit: r.unit, stock: r.stock, low_stock_limit: r.low_stock_limit,
    expiry_date: r.expiry_date, is_low_stock: !!r.is_low_stock, expires_soon: !!r.expires_soon,
    daily_usage: dailyUsage,
    days_left: dailyUsage > 0 ? Math.floor(r.stock / dailyUsage) : null,
    is_active: !!r.is_active,
  };
};

async function loadMedicine(id, conn = pool) {
  const [rows] = await conn.query(`${MED_SELECT} WHERE m.id = ?`, [id]);
  return rows.length ? toMedicine(rows[0]) : null;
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

// A whole number >= 0 (for stock and low_stock_limit)
function wholeNumber(value, label) {
  const n = Number(value);
  if (value === null || value === '' || typeof value === 'boolean' || Array.isArray(value)
      || !Number.isInteger(n) || n < 0 || n > 1000000) {
    throw badRequest(`${label} must be a whole number from 0 to 1000000`);
  }
  return n;
}

function validName(value) {
  const name = str(value);
  if (!name || name.length > 120) throw badRequest('name is required (max 120 characters)');
  return name;
}

function validUnit(value) {
  const unit = str(value);
  if (!unit || unit.length > 20) throw badRequest('unit must be 1 to 20 characters (e.g. tablet, capsule, ml)');
  return unit;
}

// null / '' -> null (no expiry), otherwise it must be a real date
function validExpiry(value) {
  if (value === null || value === '') return null;
  if (!isValidDate(value)) throw badRequest('expiry_date must be a real date (YYYY-MM-DD)');
  return value;
}

// GET /api/medicines?search=para   (any role, active medicines)
// The manager may add &include_inactive=true to also see deactivated medicines.
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const where = [];
  const params = [];
  const withInactive = req.user.role === 'manager' && req.query.include_inactive === 'true';
  if (!withInactive) where.push('is_active = 1');

  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  if (search) { where.push('name LIKE ?'); params.push(`%${search}%`); }

  const [rows] = await pool.query(
    `${MED_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY name`, params);
  res.json(rows.map(toMedicine));
}));

// GET /api/medicines/alerts   (manager)
router.get('/alerts', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const [low] = await pool.query(`${MED_SELECT} WHERE is_active = 1 AND stock <= low_stock_limit ORDER BY stock, name`);
  const [soon] = await pool.query(
    `${MED_SELECT} WHERE is_active = 1 AND expiry_date IS NOT NULL
        AND expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY) ORDER BY expiry_date, name`);
  res.json({ low_stock: low.map(toMedicine), expiring_soon: soon.map(toMedicine) });
}));

// POST /api/medicines   (manager)
router.post('/', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const b = req.body;
  const name = validName(b.name);
  if (b.stock === undefined) throw badRequest('stock is required');
  const stock = wholeNumber(b.stock, 'stock');
  const unit = b.unit === undefined || b.unit === null || b.unit === '' ? 'tablet' : validUnit(b.unit);
  const limit = b.low_stock_limit === undefined ? 10 : wholeNumber(b.low_stock_limit, 'low_stock_limit');
  const expiry = b.expiry_date === undefined ? null : validExpiry(b.expiry_date);
  const batchNo = optionalText(b.batch_number, 60, 'batch_number');

  const med = await withTransaction(async (conn) => {
    const [result] = await conn.query(
      'INSERT INTO medicines (name, unit, stock, low_stock_limit, expiry_date) VALUES (?, ?, ?, ?, ?)',
      [name, unit, stock, limit, expiry]);
    if (stock > 0) {
      await conn.query(
        'INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at) VALUES (?, ?, ?, ?, CURDATE())',
        [result.insertId, batchNo || `LOT-${String(result.insertId).padStart(3, '0')}-A`, stock, expiry]);
      await conn.query(
        "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'initial', 'Initial stock')",
        [result.insertId, req.user.id, stock, stock]);
    }
    return loadMedicine(result.insertId, conn);
  });
  res.status(201).json(med);
}));

// PATCH /api/medicines/:id   (manager)  any of: name, unit, low_stock_limit, expiry_date, is_active
router.patch('/:id', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'medicine id');
  const b = req.body;
  if (b.stock !== undefined) throw badRequest('Stock cannot be changed here. Use POST /medicines/:id/restock');

  const sets = [];
  const vals = [];
  if (b.name !== undefined) { sets.push('name = ?'); vals.push(validName(b.name)); }
  if (b.unit !== undefined) { sets.push('unit = ?'); vals.push(validUnit(b.unit)); }
  if (b.low_stock_limit !== undefined) { sets.push('low_stock_limit = ?'); vals.push(wholeNumber(b.low_stock_limit, 'low_stock_limit')); }
  if (b.expiry_date !== undefined) { sets.push('expiry_date = ?'); vals.push(validExpiry(b.expiry_date)); }
  if (b.is_active !== undefined) {
    if (typeof b.is_active !== 'boolean') throw badRequest('is_active must be true or false');
    sets.push('is_active = ?'); vals.push(b.is_active ? 1 : 0);
  }
  if (!sets.length) throw badRequest('Nothing to update');

  if (!(await loadMedicine(id))) throw notFound('Medicine not found');

  // A medicine that is still prescribed must not disappear from the prescribe list
  if (b.is_active === false) {
    const [[used]] = await pool.query(
      'SELECT COUNT(*) AS n FROM prescriptions WHERE medicine_id = ? AND is_active = 1', [id]);
    if (Number(used.n) > 0) {
      throw conflict('CONFLICT', `This medicine is used in ${used.n} active prescription(s). Stop them first.`);
    }
  }

  await pool.query(`UPDATE medicines SET ${sets.join(', ')} WHERE id = ?`, [...vals, id]);
  res.json(await loadMedicine(id));
}));

// POST /api/medicines/:id/restock   (manager)  body: { quantity, batch_number?, expiry_date?, note? }
router.post('/:id/restock', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'medicine id');
  const q = Number(req.body.quantity);
  if (req.body.quantity === null || req.body.quantity === '' || typeof req.body.quantity === 'boolean'
      || !Number.isInteger(q) || q < 1 || q > 100000) {
    throw badRequest('quantity must be a whole number from 1 to 100000');
  }
  const note = optionalText(req.body.note, 255, 'note');
  const batchNumber = optionalText(req.body.batch_number, 60, 'batch_number');
  const expiryDate = req.body.expiry_date !== undefined ? validExpiry(req.body.expiry_date) : undefined;

  const med = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT id, stock, expiry_date FROM medicines WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) throw notFound('Medicine not found');

    const effectiveExpiry = expiryDate !== undefined ? expiryDate : rows[0].expiry_date;
    const lotLabel = batchNumber || `LOT-${String(id).padStart(3, '0')}-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`;

    await conn.query(
      'INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at) VALUES (?, ?, ?, ?, CURDATE())',
      [id, lotLabel, q, effectiveExpiry]);

    const nextStock = await syncMedicineFromBatches(conn, id);
    const logNote = note ? `${lotLabel}: ${note}` : `Batch ${lotLabel}`;
    await conn.query(
      "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'restock', ?)",
      [id, req.user.id, q, nextStock, logNote.slice(0, 255)]);
    return loadMedicine(id, conn);
  });
  res.json(med);
}));

// GET /api/medicines/:id/batches   (manager)
router.get('/:id/batches', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'medicine id');
  if (!(await loadMedicine(id))) throw notFound('Medicine not found');
  const [rows] = await pool.query(
    `SELECT id, medicine_id, batch_number, quantity, expiry_date, received_at,
            (expiry_date IS NOT NULL AND expiry_date < CURDATE()) AS is_expired,
            (expiry_date IS NOT NULL AND expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)) AS expires_soon
       FROM medicine_batches
      WHERE medicine_id = ? AND is_active = 1 AND quantity > 0
      ORDER BY (expiry_date IS NULL) ASC, expiry_date ASC, id ASC`,
    [id]);
  res.json(rows.map((r) => ({ ...r, is_expired: !!r.is_expired, expires_soon: !!r.expires_soon })));
}));

// POST /api/medicines/:id/batches/:batchId/discard   (manager)
router.post('/:id/batches/:batchId/discard', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'medicine id');
  const batchId = parseId(req.params.batchId, 'batch id');
  const note = optionalText(req.body?.note, 255, 'note') || 'Expired/damaged batch discarded';

  const result = await withTransaction(async (conn) => {
    const [bRows] = await conn.query(
      'SELECT id, batch_number, quantity FROM medicine_batches WHERE id = ? AND medicine_id = ? AND is_active = 1 FOR UPDATE',
      [batchId, id]);
    if (!bRows.length) throw notFound('Batch not found');
    const qty = bRows[0].quantity;
    await conn.query('UPDATE medicine_batches SET quantity = 0, is_active = 0 WHERE id = ?', [batchId]);
    const nextStock = await syncMedicineFromBatches(conn, id);
    if (qty > 0) {
      await conn.query(
        "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'adjustment', ?)",
        [id, req.user.id, -qty, nextStock, `${bRows[0].batch_number}: ${note}`.slice(0, 255)]);
    }
    return loadMedicine(id, conn);
  });
  res.json(result);
}));

// POST /api/medicines/:id/adjust   (manager)  body: { delta, note }
// Manual stock correction (damaged, expired batch discarded, physical recount).
router.post('/:id/adjust', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'medicine id');
  const delta = Number(req.body.delta);
  if (req.body.delta === null || req.body.delta === '' || typeof req.body.delta === 'boolean'
      || !Number.isInteger(delta) || delta === 0 || delta < -100000 || delta > 100000) {
    throw badRequest('delta must be a non-zero whole number (-100000 to 100000)');
  }
  const note = optionalText(req.body.note, 255, 'note');
  if (!note) throw badRequest('note is required for stock adjustments');

  const med = await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT id, stock, expiry_date FROM medicines WHERE id = ? FOR UPDATE', [id]);
    if (!rows.length) throw notFound('Medicine not found');
    const nextStock = rows[0].stock + delta;
    if (nextStock < 0) throw badRequest(`Stock cannot go below 0 (current stock is ${rows[0].stock})`);

    const [batches] = await conn.query(
      `SELECT id, quantity FROM medicine_batches
        WHERE medicine_id = ? AND is_active = 1
        ORDER BY (expiry_date IS NULL) ASC, expiry_date ASC, id ASC FOR UPDATE`,
      [id]);

    if (delta > 0) {
      if (batches.length) {
        await conn.query('UPDATE medicine_batches SET quantity = quantity + ? WHERE id = ?', [delta, batches[0].id]);
      } else {
        await conn.query(
          'INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at) VALUES (?, ?, ?, ?, CURDATE())',
          [id, `ADJ-${Date.now().toString().slice(-4)}`, delta, rows[0].expiry_date]);
      }
    } else {
      let rem = -delta;
      for (const b of batches) {
        if (rem <= 0) break;
        const take = Math.min(rem, b.quantity);
        if (take > 0) {
          await conn.query('UPDATE medicine_batches SET quantity = quantity - ? WHERE id = ?', [take, b.id]);
          rem -= take;
        }
      }
    }

    const synced = await syncMedicineFromBatches(conn, id);
    await conn.query(
      "INSERT INTO stock_logs (medicine_id, user_id, change_amount, balance_after, reason, note) VALUES (?, ?, ?, ?, 'adjustment', ?)",
      [id, req.user.id, delta, synced, note]);
    return loadMedicine(id, conn);
  });
  res.json(med);
}));

// GET /api/medicines/:id/stock-logs   (manager)
router.get('/:id/stock-logs', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const id = parseId(req.params.id, 'medicine id');
  if (!(await loadMedicine(id))) throw notFound('Medicine not found');
  const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
  const [rows] = await pool.query(
    `SELECT l.id, l.medicine_id, l.user_id, u.name AS user_name,
            l.change_amount, l.balance_after, l.reason, l.note, l.created_at
       FROM stock_logs l
       JOIN users u ON u.id = l.user_id
      WHERE l.medicine_id = ?
      ORDER BY l.created_at DESC, l.id DESC
      LIMIT ?`,
    [id, limit]);
  res.json(rows);
}));

module.exports = router;
