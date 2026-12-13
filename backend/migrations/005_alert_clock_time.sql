-- Alert timing mode: 'before' (lead_minutes before each dose, the original
-- behaviour) or 'at_time' (once a day at reminder_time, remind about doses
-- due in the next 12 hours).
-- Run:  mysql -u root -p medcare < migrations/005_alert_clock_time.sql
INSERT IGNORE INTO settings (setting_key, value) VALUES
  ('alert_mode', 'before'),
  ('reminder_time', '19:30');
