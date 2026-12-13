const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, asyncHandler } = require('../utils/errors');
const { RANGES, getAlertSettings, setAlertSettings } = require('../services/settings');

const router = express.Router();

// GET /api/settings   (any logged-in role) — current alert timing
router.get('/', authenticate, asyncHandler(async (req, res) => {
  res.json(await getAlertSettings());
}));

// PUT /api/settings   (manager only) — body: { lead_minutes?, missed_after_minutes? }
router.put('/', authenticate, requireRole('manager'), asyncHandler(async (req, res) => {
  const updates = {};
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (req.body[key] === undefined) continue;
    const value = Number(req.body[key]);
    if (!Number.isInteger(value) || value < min || value > max) {
      throw badRequest(`${key} must be a whole number between ${min} and ${max}`);
    }
    updates[key] = value;
  }
  if (!Object.keys(updates).length) {
    throw badRequest('Send lead_minutes and/or missed_after_minutes');
  }
  res.json(await setAlertSettings(updates));
}));

module.exports = router;
