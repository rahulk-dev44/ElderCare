const pool = require('../config/db');

// Editable timing settings (Manager → Settings page), stored as key/value
// rows in the `settings` table. Defaults match the previous hardcoded
// behaviour: remind at dose time, mark missed after 30 minutes.
// alert_mode: 'before' = lead_minutes before each dose;
//             'at_time' = once a day at reminder_time (HH:MM), remind
//                         about doses due in the next 12 hours.
const DEFAULTS = { lead_minutes: 0, missed_after_minutes: 30, alert_mode: 'before', reminder_time: '19:30' };
const RANGES = {
  lead_minutes: [0, 120],
  missed_after_minutes: [5, 240],
};
const MODES = ['before', 'at_time'];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

async function getAlertSettings() {
  try {
    const keys = Object.keys(DEFAULTS);
    const [rows] = await pool.query(
      `SELECT setting_key, value FROM settings WHERE setting_key IN (${keys.map(() => '?').join(', ')})`,
      keys);
    const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.value]));
    return {
      lead_minutes: clampInt(map.lead_minutes, ...RANGES.lead_minutes, DEFAULTS.lead_minutes),
      missed_after_minutes: clampInt(map.missed_after_minutes, ...RANGES.missed_after_minutes, DEFAULTS.missed_after_minutes),
      alert_mode: MODES.includes(map.alert_mode) ? map.alert_mode : DEFAULTS.alert_mode,
      reminder_time: TIME_RE.test(map.reminder_time || '') ? map.reminder_time : DEFAULTS.reminder_time,
    };
  } catch {
    return { ...DEFAULTS }; // settings table not migrated yet — behave as before
  }
}

async function setAlertSettings(updates) {
  for (const [key, value] of Object.entries(updates)) {
    await pool.query(
      `INSERT INTO settings (setting_key, value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE value = VALUES(value)`,
      [key, String(value)]);
  }
  return getAlertSettings();
}

module.exports = { DEFAULTS, RANGES, MODES, TIME_RE, getAlertSettings, setAlertSettings };
