const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const { badRequest, asyncHandler } = require('../utils/errors');
const { RANGES, MODES, TIME_RE, getAlertSettings, setAlertSettings } = require('../services/settings');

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
  if (req.body.alert_mode !== undefined) {
    if (!MODES.includes(req.body.alert_mode)) {
      throw badRequest(`alert_mode must be one of: ${MODES.join(', ')}`);
    }
    updates.alert_mode = req.body.alert_mode;
  }
  if (req.body.reminder_time !== undefined) {
    if (!TIME_RE.test(req.body.reminder_time || '')) {
      throw badRequest('reminder_time must be 24-hour HH:MM, e.g. 19:30');
    }
    updates.reminder_time = req.body.reminder_time;
  }
  if (!Object.keys(updates).length) {
    throw badRequest('Send lead_minutes and/or missed_after_minutes and/or alert_mode and/or reminder_time');
  }
  res.json(await setAlertSettings(updates));
}));

module.exports = router;
