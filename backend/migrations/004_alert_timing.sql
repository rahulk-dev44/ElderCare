-- Editable alert timing (Manager → Settings page).
-- Run:  mysql -u root -p medcare < migrations/004_alert_timing.sql
-- lead_minutes: send the WhatsApp reminder this many minutes BEFORE the
--   scheduled dose time (0 = exactly at dose time, the previous behaviour).
-- missed_after_minutes: mark a pending dose 'missed' this many minutes
--   AFTER its scheduled time if it was not given (was fixed at 30).
CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  value VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO settings (setting_key, value) VALUES
  ('lead_minutes', '0'),
  ('missed_after_minutes', '30');
