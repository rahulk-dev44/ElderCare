// Person A: background jobs (node-cron). See API.md section 9.
//   1) 00:00 daily     create today's pending doses
//   2) every 5 minutes top-up: catches prescriptions a doctor adds during the day
//                      (and fills the day in if the server was off at midnight)
//   3) every minute    mark doses more than 30 minutes late as 'missed'
// INSERT IGNORE + the UNIQUE key (schedule_id, scheduled_at) means running
// the create jobs again can never produce duplicates.
const cron = require('node-cron');
const pool = require('../config/db');
const { isConfigured, sendMedicationAlert } = require('../services/whatsapp');
const { getAlertSettings } = require('../services/settings');

const CREATE_DOSES = `
  INSERT IGNORE INTO dose_logs (schedule_id, scheduled_at)
  SELECT s.id, TIMESTAMP(CURDATE(), s.time_of_day)
    FROM schedules s
    JOIN prescriptions p ON p.id = s.prescription_id
    JOIN residents r     ON r.id = p.resident_id AND r.is_active = 1
   WHERE s.is_active = 1
     AND p.is_active = 1
     AND p.is_prn = 0
     AND p.start_date <= CURDATE()
     AND (p.end_date IS NULL OR p.end_date >= CURDATE())
     AND (
       p.frequency_type = 'daily'
       OR (p.frequency_type = 'days_of_week' AND p.days_of_week IS NOT NULL
           AND FIND_IN_SET(CAST(DAYOFWEEK(CURDATE()) - 1 AS CHAR), p.days_of_week) > 0)
       OR (p.frequency_type = 'interval' AND p.interval_days IS NOT NULL AND p.interval_days >= 2
           AND MOD(DATEDIFF(CURDATE(), p.start_date), p.interval_days) = 0)
     )`;

// onlyUpcoming = true skips times that are already more than 30 minutes past,
// otherwise a mid-day top-up would create doses that are instantly 'missed'.
async function createDailyDoses({ onlyUpcoming = false, prescriptionId = null, conn = pool } = {}) {
  const params = [];
  let sql = CREATE_DOSES;
  if (prescriptionId !== null) {
    sql += ' AND p.id = ?';
    params.push(prescriptionId);
  }
  if (onlyUpcoming) {
    sql += ' AND TIMESTAMP(CURDATE(), s.time_of_day) > DATE_SUB(NOW(), INTERVAL 30 MINUTE)';
  }
  const [result] = await conn.query(sql, params);
  return result.affectedRows;
}

async function markMissedDoses() {
  // Manager-editable (Settings page); getAlertSettings clamps to a safe int.
  const { missed_after_minutes } = await getAlertSettings();
  const [result] = await pool.query(
    `UPDATE dose_logs
        SET status = 'missed', note = COALESCE(note, 'Not given in time')
      WHERE status = 'pending' AND scheduled_at < DATE_SUB(NOW(), INTERVAL ${missed_after_minutes} MINUTE)`);
  return result.affectedRows;
}

const ALERT_DETAILS = `
  SELECT a.id, a.recipient_number, a.attempts,
         u.name AS caregiver_name, r.name AS resident_name, r.details AS resident_details,
         r.allergies, d.scheduled_at, m.name AS medicine_name, m.unit,
         p.dosage, p.quantity_per_dose, p.instructions
    FROM alert_logs a
    JOIN users u ON u.id = a.caregiver_id
    JOIN dose_logs d ON d.id = a.dose_id
    JOIN schedules s ON s.id = d.schedule_id
    JOIN prescriptions p ON p.id = s.prescription_id
    JOIN residents r ON r.id = p.resident_id
    JOIN medicines m ON m.id = p.medicine_id`;

// Queue one alert per matching dose for opted-in caregivers.
// `windowClause` is a trusted SQL fragment built from validated settings ints.
async function queueAlerts(windowClause) {
  const [result] = await pool.query(
    `INSERT IGNORE INTO alert_logs (dose_id, caregiver_id, recipient_number)
       SELECT d.id, r.caregiver_id, u.whatsapp_number
         FROM dose_logs d
         JOIN schedules s ON s.id = d.schedule_id
         JOIN prescriptions p ON p.id = s.prescription_id
         JOIN residents r ON r.id = p.resident_id AND r.is_active = 1
         JOIN users u ON u.id = r.caregiver_id
        WHERE d.status = 'pending'
          AND ${windowClause}
          AND u.role = 'caregiver'
          AND u.is_active = 1
          AND u.whatsapp_opt_in = 1
          AND u.whatsapp_number IS NOT NULL
          AND u.whatsapp_number <> ''
          AND NOT EXISTS (SELECT 1 FROM alert_logs existing WHERE existing.dose_id = d.id)`, []);
  return result.affectedRows;
}

// Mode 'before': queue doses whose reminder time (scheduled_at - lead) has passed.
async function queueDueAlerts(leadMinutes = null) {
  if (!isConfigured()) return 0;
  const lead = Number.isInteger(leadMinutes) ? leadMinutes : (await getAlertSettings()).lead_minutes;
  return queueAlerts(`d.scheduled_at <= DATE_ADD(NOW(), INTERVAL ${lead} MINUTE)`);
}

// Mode 'at_time': queue doses due in the next 12 hours (still pending and
// not already counted as missed), for the daily clock-time reminder.
async function queueUpcomingAlerts() {
  if (!isConfigured()) return 0;
  const { missed_after_minutes } = await getAlertSettings();
  return queueAlerts(
    `d.scheduled_at > DATE_SUB(NOW(), INTERVAL ${missed_after_minutes} MINUTE)
     AND d.scheduled_at <= DATE_ADD(NOW(), INTERVAL 12 HOUR)`);
}

// True during the 5 minutes after today's reminder_time. The scheduler
// ticks every minute, so a small window makes the daily send robust
// (alert_logs uniqueness prevents any double-send within the window).
function inReminderWindow(settings, now = new Date()) {
  const [h, m] = String(settings.reminder_time || '19:30').split(':').map(Number);
  const at = new Date(now);
  at.setHours(h, m, 0, 0);
  const diffMin = (now - at) / 60000;
  return diffMin >= 0 && diffMin < 5;
}

async function dispatchDueAlerts() {
  if (!isConfigured()) return 0;
  const settings = await getAlertSettings();
  if (settings.alert_mode === 'at_time') {
    if (inReminderWindow(settings)) await queueUpcomingAlerts();
  } else {
    await queueDueAlerts(settings.lead_minutes);
  }
  const [alerts] = await pool.query(
    `${ALERT_DETAILS}
      WHERE a.status IN ('queued', 'failed')
        AND a.attempts < 3
        AND (a.next_attempt_at IS NULL OR a.next_attempt_at <= NOW())
      ORDER BY a.created_at
      LIMIT 25`);
  let processed = 0;
  for (const alert of alerts) {
    try {
      const providerId = await sendMedicationAlert(alert);
      await pool.query(
        `UPDATE alert_logs
            SET status = 'sent', provider_message_id = ?, attempts = attempts + 1,
                last_error = NULL, next_attempt_at = NULL, sent_at = COALESCE(sent_at, NOW())
          WHERE id = ? AND status IN ('queued', 'failed')`, [providerId, alert.id]);
    } catch (err) {
      const nextAttempt = alert.attempts === 0 ? 1 : alert.attempts === 1 ? 5 : 15;
      await pool.query(
        `UPDATE alert_logs
            SET status = 'failed', attempts = attempts + 1, last_error = ?,
                next_attempt_at = IF(attempts + 1 < 3, DATE_ADD(NOW(), INTERVAL ${nextAttempt} MINUTE), NULL)
          WHERE id = ? AND status IN ('queued', 'failed')`, [String(err.message).slice(0, 500), alert.id]);
    }
    processed += 1;
  }
  return processed;
}

// A failing job must never crash the server
function safe(name, fn) {
  return async () => {
    try {
      const n = await fn();
      if (n) console.log(`[scheduler] ${name}: ${n} row(s)`);
    } catch (err) {
      console.error(`[scheduler] ${name} failed:`, err.message);
    }
  };
}

function start() {
  const midnight = safe('create daily doses', () => createDailyDoses());
  const topUp = safe('top-up doses', () => createDailyDoses({ onlyUpcoming: true }));
  const missed = safe('mark missed', markMissedDoses);
  const alerts = safe('whatsapp alerts', dispatchDueAlerts);

  topUp(); // once on startup
  cron.schedule('0 0 * * *', midnight);
  cron.schedule('*/5 * * * *', topUp);
  cron.schedule('* * * * *', missed);
  alerts();
  cron.schedule('* * * * *', alerts);
  console.log('Dose scheduler started');
}

module.exports = { start, createDailyDoses, markMissedDoses, queueDueAlerts, queueUpcomingAlerts, inReminderWindow, dispatchDueAlerts };
