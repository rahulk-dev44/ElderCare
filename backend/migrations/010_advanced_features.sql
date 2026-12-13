-- Advanced Features across all 5 modules:
--   1. Medication Safety: prescriptions.hold_rule
--   2. Caregiver Efficiency: caregiver_covers (temporary shift coverage)
--   3. Clinical & Doctor Tools: non-daily prescription schedules + resident_incidents
--   4. Manager Operations: medicine_batches (FEFO inventory)
--   5. Family Portal: residents.family_token & family_digest_opt_in

ALTER TABLE residents
  ADD COLUMN family_token VARCHAR(64) NULL UNIQUE AFTER emergency_contact_phone,
  ADD COLUMN family_digest_opt_in TINYINT(1) NOT NULL DEFAULT 0 AFTER family_token;

ALTER TABLE prescriptions
  ADD COLUMN hold_rule VARCHAR(255) NULL AFTER max_daily_doses,
  ADD COLUMN frequency_type ENUM('daily','days_of_week','interval') NOT NULL DEFAULT 'daily' AFTER hold_rule,
  ADD COLUMN days_of_week VARCHAR(20) NULL AFTER frequency_type,
  ADD COLUMN interval_days TINYINT UNSIGNED NULL AFTER days_of_week;

CREATE TABLE IF NOT EXISTS caregiver_covers (
  id                   INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  primary_caregiver_id INT UNSIGNED NOT NULL,
  cover_caregiver_id   INT UNSIGNED NOT NULL,
  start_date           DATE NOT NULL,
  end_date             DATE NOT NULL,
  note                 VARCHAR(255) NULL,
  is_active            TINYINT(1) NOT NULL DEFAULT 1,
  created_by           INT UNSIGNED NOT NULL,
  created_at           TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cc_primary FOREIGN KEY (primary_caregiver_id) REFERENCES users(id),
  CONSTRAINT fk_cc_cover   FOREIGN KEY (cover_caregiver_id)   REFERENCES users(id),
  CONSTRAINT fk_cc_creator FOREIGN KEY (created_by)           REFERENCES users(id),
  INDEX idx_cc_dates (is_active, start_date, end_date),
  INDEX idx_cc_cover (cover_caregiver_id, is_active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS resident_incidents (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id   INT UNSIGNED NOT NULL,
  reported_by   INT UNSIGNED NOT NULL,
  incident_type ENUM('fall','symptom','adverse_reaction','hospital_visit','other') NOT NULL DEFAULT 'symptom',
  severity      ENUM('low','medium','high') NOT NULL DEFAULT 'medium',
  title         VARCHAR(150) NOT NULL,
  description   TEXT NOT NULL,
  action_taken  TEXT NULL,
  status        ENUM('open','resolved') NOT NULL DEFAULT 'open',
  occurred_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at   DATETIME NULL,
  resolved_by   INT UNSIGNED NULL,
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_inc_resident FOREIGN KEY (resident_id) REFERENCES residents(id),
  CONSTRAINT fk_inc_reporter FOREIGN KEY (reported_by) REFERENCES users(id),
  CONSTRAINT fk_inc_resolver FOREIGN KEY (resolved_by) REFERENCES users(id),
  INDEX idx_inc_res_time (resident_id, occurred_at),
  INDEX idx_inc_status (status, severity)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS medicine_batches (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  medicine_id  INT UNSIGNED NOT NULL,
  batch_number VARCHAR(60) NOT NULL,
  quantity     INT UNSIGNED NOT NULL DEFAULT 0,
  expiry_date  DATE NULL,
  received_at  DATE NOT NULL,
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_mb_med FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  INDEX idx_mb_med_exp (medicine_id, is_active, expiry_date)
) ENGINE=InnoDB;

-- Seed initial batch rows for existing medicines so FEFO tracking starts cleanly
INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at)
SELECT id, CONCAT('LOT-', LPAD(id, 3, '0'), '-A'), stock, expiry_date, CURDATE()
  FROM medicines m
 WHERE NOT EXISTS (SELECT 1 FROM medicine_batches b WHERE b.medicine_id = m.id);

-- Seed a sample clinical incident for demo visibility
INSERT INTO resident_incidents (resident_id, reported_by, incident_type, severity, title, description, action_taken, status, occurred_at)
SELECT 7, 4, 'symptom', 'medium', 'Mild dizziness after morning walk',
       'Resident felt briefly lightheaded returning to Room 202. Seated immediately and hydrated.',
       'Checked vitals (BP normal); advised rest and notified Dr. Mehta.',
       'open', DATE_SUB(NOW(), INTERVAL 6 HOUR)
 WHERE NOT EXISTS (SELECT 1 FROM resident_incidents);
