-- Clinical & Health Tracking (Part 2):
--   1. Daily resident vitals log (BP, blood sugar, temperature, pulse, SpO2)
--   2. Soft-deactivatable schedules so doctors can edit prescription times without breaking dose history
-- Run:  mysql -u root -p medcare < migrations/008_clinical_tracking.sql

CREATE TABLE IF NOT EXISTS resident_vitals (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id     INT UNSIGNED NOT NULL,
  recorded_by     INT UNSIGNED NOT NULL,
  recorded_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  systolic_bp     SMALLINT UNSIGNED NULL,
  diastolic_bp    SMALLINT UNSIGNED NULL,
  blood_sugar     SMALLINT UNSIGNED NULL,
  temperature_c   DECIMAL(4,1) NULL,
  pulse_bpm       SMALLINT UNSIGNED NULL,
  spo2_pct        TINYINT UNSIGNED NULL,
  notes           VARCHAR(500) NULL,
  CONSTRAINT fk_vitals_res  FOREIGN KEY (resident_id) REFERENCES residents(id),
  CONSTRAINT fk_vitals_user FOREIGN KEY (recorded_by) REFERENCES users(id),
  INDEX idx_vitals_res_time (resident_id, recorded_at)
) ENGINE=InnoDB;

ALTER TABLE schedules
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER time_of_day;

INSERT INTO resident_vitals (resident_id, recorded_by, recorded_at, systolic_bp, diastolic_bp, blood_sugar, temperature_c, pulse_bpm, spo2_pct, notes) VALUES
  (1, 2, DATE_SUB(NOW(), INTERVAL 1 DAY), 128, 82, 118, 36.7, 74, 98, 'Routine morning check; feeling well.'),
  (2, 3, DATE_SUB(NOW(), INTERVAL 12 HOUR), 136, 86, 132, 36.8, 78, 97, 'After breakfast reading.'),
  (3, 2, DATE_SUB(NOW(), INTERVAL 2 DAY), 122, 78, 104, 36.6, 70, 98, 'Stable on Levothyroxine.');
