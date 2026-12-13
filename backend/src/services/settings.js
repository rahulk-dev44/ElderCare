const pool = require('../config/db');

// Editable timing settings (Manager → Settings page), stored as key/value
// rows in the `settings` table. Defaults match the previous hardcoded
// behaviour: remind at dose time, mark missed after 30 minutes.
const DEFAULTS = { lead_minutes: 0, missed_after_minutes: 30 };
const RANGES = {
  lead_minutes: [0, 120],
  missed_after_minutes: [5, 240],
};

function clampInt(value, min, max, fallback) {
  const n = parseInt(value, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
}

async function getAlertSettings() {
  try {
    const [rows] = await pool.query(
      'SELECT setting_key, value FROM settings WHERE setting_key IN (?, ?)',
      ['lead_minutes', 'missed_after_minutes']);
    const map = Object.fromEntries(rows.map((r) => [r.setting_key, r.value]));
    return {
      lead_minutes: clampInt(map.lead_minutes, ...RANGES.lead_minutes, DEFAULTS.lead_minutes),
      missed_after_minutes: clampInt(map.missed_after_minutes, ...RANGES.missed_after_minutes, DEFAULTS.missed_after_minutes),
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

module.exports = { DEFAULTS, RANGES, getAlertSettings, setAlertSettings };
