-- =====================================================================
--  Medicine Management System for an Old Age Home  |  MySQL schema + seed
--  Run:  mysql -u root -p < schema.sql
--
--  Rules baked into this schema (see API.md for the rest):
--   * Nothing important is ever deleted. Use is_active = 0 instead.
--   * Stock is counted in UNITS (tablets, capsules, ml...), not boxes.
--     A dose uses prescriptions.quantity_per_dose units.
--   * dose_logs.status is one of: pending, given, missed, held.
--     A caregiver pressing "Not given" sets status = 'missed' + a note.
--     A caregiver pressing "Hold dose" sets status = 'held' + a clinical hold reason.
--   * A caregiver may have at most 5 active residents. MySQL cannot
--     enforce this cleanly, so the API checks it (409 CAREGIVER_FULL).
--
--  Seed logins (all use the password:  Password@123)
--     manager@medcare.test    doctor@medcare.test
--     priya@medcare.test      suresh@medcare.test   (caregivers)
-- =====================================================================

DROP DATABASE IF EXISTS medcare;
CREATE DATABASE medcare CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE medcare;

-- ---------------------------------------------------------------------
--  TABLES
-- ---------------------------------------------------------------------

CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('manager','doctor','caregiver') NOT NULL,
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  whatsapp_number VARCHAR(20) NULL,
  whatsapp_opt_in TINYINT(1) NOT NULL DEFAULT 0,
  whatsapp_opted_in_at DATETIME NULL,
  avatar_url TEXT NULL, -- profile picture: /avatars/*.jpg preset, https URL, or data:image upload
  phone_number VARCHAR(20) NULL, -- contact phone (international format; may differ from WhatsApp)
  address VARCHAR(255) NULL,
  job_title VARCHAR(100) NULL, -- e.g. 'Senior Caregiver', 'General Physician' (role enum stays the permission level)
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE residents (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(100) NOT NULL,
  age          TINYINT UNSIGNED NOT NULL,
  details      TEXT NULL,
  allergies    VARCHAR(255) NULL,
  avatar_url   TEXT NULL, -- resident photo: /avatars/*.jpg, https URL, or data:image upload
  blood_group  VARCHAR(10) NULL,
  emergency_contact_name     VARCHAR(100) NULL,
  emergency_contact_relation VARCHAR(50) NULL,
  emergency_contact_phone    VARCHAR(20) NULL,
  family_token               VARCHAR(64) NULL UNIQUE,
  family_digest_opt_in       TINYINT(1) NOT NULL DEFAULT 0,
  wristband_code             VARCHAR(32) NULL UNIQUE,
  caregiver_id INT UNSIGNED NULL,
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_res_caregiver FOREIGN KEY (caregiver_id) REFERENCES users(id),
  INDEX idx_res_caregiver (caregiver_id)
) ENGINE=InnoDB;

CREATE TABLE medicines (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(120) NOT NULL,
  unit            VARCHAR(20) NOT NULL DEFAULT 'tablet',
  stock           INT UNSIGNED NOT NULL DEFAULT 0,
  low_stock_limit INT UNSIGNED NOT NULL DEFAULT 10,
  expiry_date     DATE NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE prescriptions (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id       INT UNSIGNED NOT NULL,
  medicine_id       INT UNSIGNED NOT NULL,
  doctor_id         INT UNSIGNED NOT NULL,
  dosage            VARCHAR(50) NOT NULL,            -- e.g. '500 mg'
  quantity_per_dose TINYINT UNSIGNED NOT NULL DEFAULT 1,
  instructions      VARCHAR(255) NULL,               -- e.g. 'After food'
  is_prn            TINYINT(1) NOT NULL DEFAULT 0,   -- 1 = as-needed (no fixed schedule)
  max_daily_doses   TINYINT UNSIGNED NULL,           -- max doses/day when is_prn = 1
  hold_rule         VARCHAR(255) NULL,               -- e.g. 'Hold if systolic BP < 100'
  is_high_alert     TINYINT(1) NOT NULL DEFAULT 0,   -- 1 = high-alert med requiring 5-Rights check
  pre_dose_vital_type ENUM('none','bp','blood_sugar','pulse','spo2','temperature') NOT NULL DEFAULT 'none',
  requires_witness  TINYINT(1) NOT NULL DEFAULT 0,   -- 1 = second caregiver / witness sign-off required
  frequency_type    ENUM('daily','days_of_week','interval') NOT NULL DEFAULT 'daily',
  days_of_week      VARCHAR(20) NULL,                -- comma-separated 0..6 (Sun..Sat)
  interval_days     TINYINT UNSIGNED NULL,           -- e.g. 2 = every 2 days
  start_date        DATE NOT NULL,
  end_date          DATE NULL,                       -- NULL = ongoing
  is_active         TINYINT(1) NOT NULL DEFAULT 1,
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_presc_resident FOREIGN KEY (resident_id) REFERENCES residents(id),
  CONSTRAINT fk_presc_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT fk_presc_doctor   FOREIGN KEY (doctor_id)   REFERENCES users(id),
  INDEX idx_presc_resident (resident_id)
) ENGINE=InnoDB;

CREATE TABLE schedules (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  prescription_id INT UNSIGNED NOT NULL,
  time_of_day     TIME NOT NULL,                     -- e.g. '08:00:00'
  is_active       TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_sched_presc FOREIGN KEY (prescription_id) REFERENCES prescriptions(id) ON DELETE CASCADE,
  UNIQUE KEY uq_sched (prescription_id, time_of_day)
) ENGINE=InnoDB;

CREATE TABLE dose_logs (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  schedule_id     INT UNSIGNED NULL,                 -- NULL for ad-hoc PRN doses
  prescription_id INT UNSIGNED NULL,                 -- set for ad-hoc PRN doses
  scheduled_at    DATETIME NOT NULL,                 -- the exact due time (or given time for PRN)
  status          ENUM('pending','given','missed','held') NOT NULL DEFAULT 'pending',
  given_at        DATETIME NULL,
  given_by        INT UNSIGNED NULL,
  note            VARCHAR(255) NULL,                 -- reason when not given / held, or PRN note
  verified_method ENUM('none','qr_scan','manual_code','five_rights') NOT NULL DEFAULT 'none',
  witness_name    VARCHAR(100) NULL,
  pre_dose_vital_id INT UNSIGNED NULL,
  CONSTRAINT fk_dose_sched FOREIGN KEY (schedule_id)     REFERENCES schedules(id),
  CONSTRAINT fk_dose_presc FOREIGN KEY (prescription_id) REFERENCES prescriptions(id),
  CONSTRAINT fk_dose_user  FOREIGN KEY (given_by)        REFERENCES users(id),
  CONSTRAINT fk_dose_vital FOREIGN KEY (pre_dose_vital_id) REFERENCES resident_vitals(id) ON DELETE SET NULL,
  UNIQUE KEY uq_dose (schedule_id, scheduled_at),    -- cron can never create duplicates
  INDEX idx_dose_status_time (status, scheduled_at),
  INDEX idx_dose_presc_time (prescription_id, scheduled_at)
) ENGINE=InnoDB;

CREATE TABLE alert_logs (
  id                  INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  dose_id             INT UNSIGNED NOT NULL,
  caregiver_id        INT UNSIGNED NOT NULL,
  recipient_number    VARCHAR(20) NOT NULL,
  status              ENUM('queued','sent','delivered','failed') NOT NULL DEFAULT 'queued',
  provider_message_id VARCHAR(255) NULL,
  attempts            TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_error          VARCHAR(500) NULL,
  next_attempt_at     DATETIME NULL,
  sent_at             DATETIME NULL,
  delivered_at        DATETIME NULL,
  created_at          TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_alert_dose FOREIGN KEY (dose_id) REFERENCES dose_logs(id),
  CONSTRAINT fk_alert_caregiver FOREIGN KEY (caregiver_id) REFERENCES users(id),
  UNIQUE KEY uq_alert_dose (dose_id),
  INDEX idx_alert_status_attempt (status, next_attempt_at),
  INDEX idx_alert_created (created_at)
) ENGINE=InnoDB;

-- Editable timing settings (lead_minutes = remind this many minutes BEFORE
-- the dose; missed_after_minutes = mark missed this long after). See
-- migrations/004_alert_timing.sql and src/services/settings.js.
CREATE TABLE settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  value VARCHAR(255) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT INTO settings (setting_key, value) VALUES
  ('lead_minutes', '0'),
  ('missed_after_minutes', '30'),
  ('alert_mode', 'before'),
  ('reminder_time', '19:30');

CREATE TABLE health_reports (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id INT UNSIGNED NOT NULL,
  doctor_id   INT UNSIGNED NOT NULL,
  notes       TEXT NOT NULL,
  report_date DATE NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_hr_resident FOREIGN KEY (resident_id) REFERENCES residents(id),
  CONSTRAINT fk_hr_doctor   FOREIGN KEY (doctor_id)   REFERENCES users(id),
  INDEX idx_hr_resident (resident_id)
) ENGINE=InnoDB;

CREATE TABLE resident_vitals (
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

CREATE TABLE stock_logs (
  id              INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  medicine_id     INT UNSIGNED NOT NULL,
  user_id         INT UNSIGNED NOT NULL,
  change_amount   INT NOT NULL,
  balance_after   INT UNSIGNED NOT NULL,
  reason          ENUM('initial','restock','dose_given','adjustment') NOT NULL,
  note            VARCHAR(255) NULL,
  created_at      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sl_med  FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT fk_sl_user FOREIGN KEY (user_id)     REFERENCES users(id),
  INDEX idx_sl_med_time (medicine_id, created_at)
) ENGINE=InnoDB;

CREATE TABLE shift_notes (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  resident_id INT UNSIGNED NULL,
  author_id   INT UNSIGNED NOT NULL,
  shift       ENUM('morning','afternoon','night') NOT NULL DEFAULT 'morning',
  note        TEXT NOT NULL,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sn_res    FOREIGN KEY (resident_id) REFERENCES residents(id),
  CONSTRAINT fk_sn_author FOREIGN KEY (author_id)   REFERENCES users(id),
  INDEX idx_sn_created (created_at)
) ENGINE=InnoDB;

CREATE TABLE caregiver_covers (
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

CREATE TABLE resident_incidents (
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

CREATE TABLE medicine_batches (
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

-- ---------------------------------------------------------------------
--  SEED DATA
-- ---------------------------------------------------------------------

-- Users (password for everyone: Password@123)
INSERT INTO users (id, name, email, password_hash, role, avatar_url, phone_number, address, job_title) VALUES
 (1, 'Anita Rao',      'manager@medcare.test',  '$2b$10$oI051K0TyOjoMGLaQ.onXOxoF68IJio2MMG6kZRtBh2AVzZmTK5OW', 'manager',   '/avatars/avatar-1.jpg', '+919845012345', '12 MG Road, Bengaluru, Karnataka 560001', 'Home Manager'),
 (2, 'Dr. Rahul Mehta','doctor@medcare.test',   '$2b$10$oI051K0TyOjoMGLaQ.onXOxoF68IJio2MMG6kZRtBh2AVzZmTK5OW', 'doctor',    '/avatars/avatar-2.jpg', '+919845012346', '8 Clinic Road, Bengaluru, Karnataka 560002', 'General Physician'),
 (3, 'Priya Nair',     'priya@medcare.test',    '$2b$10$oI051K0TyOjoMGLaQ.onXOxoF68IJio2MMG6kZRtBh2AVzZmTK5OW', 'caregiver', '/avatars/avatar-3.jpg', '+919342003250', '21 Lake View Layout, Bengaluru, Karnataka 560004', 'Senior Caregiver'),
 (4, 'Suresh Kumar',   'suresh@medcare.test',   '$2b$10$oI051K0TyOjoMGLaQ.onXOxoF68IJio2MMG6kZRtBh2AVzZmTK5OW', 'caregiver', '/avatars/avatar-4.jpg', '+919845012348', '45 Temple Street, Bengaluru, Karnataka 560003', 'Caregiver');

-- Residents (1-5 -> Priya, 6-10 -> Suresh; exactly 5 each = the maximum)
INSERT INTO residents (id, name, age, details, allergies, avatar_url, blood_group, emergency_contact_name, emergency_contact_relation, emergency_contact_phone, caregiver_id) VALUES
 (1,  'Lakshmi Devi',     82, 'Room 101. Uses a walking stick.',            NULL,            '/avatars/resident-1.jpg',  'O+',  'Anand Devi',    'Son',      '+919845111001', 3),
 (2,  'Ramesh Iyer',      78, 'Room 102. Prefers medicines with water.',     NULL,            '/avatars/resident-2.jpg',  'A+',  'Kavita Iyer',   'Daughter', '+919845111002', 3),
 (3,  'Savitri Bai',      85, 'Room 103. Hard of hearing, speak clearly.',   'Penicillin',    '/avatars/resident-3.jpg',  'B+',  'Rajesh Bai',    'Son',      '+919845111003', 3),
 (4,  'Mohan Das',        74, 'Room 104. Early riser.',                      NULL,            '/avatars/resident-4.jpg',  'AB+', 'Sunita Das',    'Wife',     '+919845111004', 3),
 (5,  'Kamala Rao',       80, 'Room 105. Short course of pain relief.',      NULL,            '/avatars/resident-5.jpg',  'O-',  'Prakash Rao',   'Son',      '+919845111005', 3),
 (6,  'Abdul Rahman',     79, 'Room 201. Needs help with tablets.',          NULL,            '/avatars/resident-6.jpg',  'B-',  'Farida Rahman', 'Daughter', '+919845111006', 4),
 (7,  'Shanta Kumari',    88, 'Room 202. Wheelchair user.',                  NULL,            '/avatars/resident-7.jpg',  'A-',  'Deepak Kumari', 'Nephew',   '+919845111007', 4),
 (8,  'George Thomas',    76, 'Room 203.',                                   'Sulfa drugs',   '/avatars/resident-8.jpg',  'O+',  'Mary Thomas',   'Wife',     '+919845111008', 4),
 (9,  'Meera Menon',      83, 'Room 204. Takes evening medicine at bedtime.',NULL,            '/avatars/resident-9.jpg',  'A+',  'Arun Menon',    'Son',      '+919845111009', 4),
 (10, 'Venkatesh Gowda',  81, 'Room 205.',                                   NULL,            '/avatars/resident-10.jpg', 'B+',  'Shilpa Gowda',  'Daughter', '+919845111010', 4);

-- Medicines (units = tablets). Aspirin is deliberately LOW on stock and
-- Calcium + Vitamin D3 expires soon, so those features can be demoed.
INSERT INTO medicines (id, name, unit, stock, low_stock_limit, expiry_date) VALUES
 (1,  'Paracetamol 500 mg',      'tablet', 120, 20, '2027-08-31'),
 (2,  'Metformin 500 mg',        'tablet', 200, 30, '2027-05-31'),
 (3,  'Amlodipine 5 mg',         'tablet', 150, 30, '2027-03-31'),
 (4,  'Atorvastatin 10 mg',      'tablet', 100, 20, '2027-06-30'),
 (5,  'Aspirin 75 mg',           'tablet',   8, 10, '2027-02-28'),
 (6,  'Omeprazole 20 mg',        'capsule', 90, 20, '2027-04-30'),
 (7,  'Levothyroxine 50 mcg',    'tablet',  60, 15, '2027-07-31'),
 (8,  'Losartan 50 mg',          'tablet', 140, 30, '2027-09-30'),
 (9,  'Calcium + Vitamin D3',    'tablet',  70, 15, '2026-12-20'),
 (10, 'Vitamin B12 500 mcg',     'tablet',  80, 15, '2027-10-31');

-- Prescriptions (all by Dr. Mehta; none conflict with the allergies above)
INSERT INTO prescriptions (id, resident_id, medicine_id, doctor_id, dosage, quantity_per_dose, instructions, start_date, end_date) VALUES
 (1,  1,  2,  2, '500 mg',    1, 'After food',    '2026-11-01', NULL),
 (2,  1,  3,  2, '5 mg',      1, NULL,            '2026-11-01', NULL),
 (3,  2,  5,  2, '75 mg',     1, 'After food',    '2026-11-01', NULL),
 (4,  2,  4,  2, '10 mg',     1, 'At bedtime',    '2026-11-01', NULL),
 (5,  3,  7,  2, '50 mcg',    1, 'Empty stomach', '2026-11-01', NULL),
 (6,  3,  9,  2, '1 tablet',  1, 'After lunch',   '2026-11-01', NULL),
 (7,  4,  8,  2, '50 mg',     1, NULL,            '2026-11-01', NULL),
 (8,  5,  1,  2, '500 mg',    1, 'Only if needed for pain; max 3 a day', '2026-11-28', '2026-12-05'),
 (9,  6,  6,  2, '20 mg',     1, 'Before breakfast', '2026-11-01', NULL),
 (10, 6,  2,  2, '500 mg',    1, 'After food',    '2026-11-01', NULL),
 (11, 7,  10, 2, '500 mcg',   1, NULL,            '2026-11-01', NULL),
 (12, 8,  3,  2, '5 mg',      1, NULL,            '2026-11-01', NULL),
 (13, 9,  4,  2, '10 mg',     1, 'At bedtime',    '2026-11-01', NULL),
 (14, 10, 8,  2, '50 mg',     1, NULL,            '2026-11-01', NULL);

-- Schedules (ids are assigned in this order: 1..18)
INSERT INTO schedules (id, prescription_id, time_of_day) VALUES
 (1,  1,  '08:00:00'), (2,  1,  '20:00:00'),
 (3,  2,  '08:00:00'),
 (4,  3,  '09:00:00'),
 (5,  4,  '21:00:00'),
 (6,  5,  '06:30:00'),
 (7,  6,  '13:00:00'),
 (8,  7,  '08:00:00'),
 (9,  8,  '08:00:00'), (10, 8,  '14:00:00'), (11, 8,  '20:00:00'),
 (12, 9,  '07:30:00'),
 (13, 10, '08:00:00'), (14, 10, '20:00:00'),
 (15, 11, '09:00:00'),
 (16, 12, '08:00:00'),
 (17, 13, '21:00:00'),
 (18, 14, '08:00:00');

-- A little history for 30 Nov 2026 so the missed-dose log has something
-- to show on day one. The cron job creates all future rows.
INSERT INTO dose_logs (schedule_id, scheduled_at, status, given_at, given_by, note) VALUES
 (1,  '2026-11-30 08:00:00', 'given',  '2026-11-30 08:05:00', 3, NULL),
 (2,  '2026-11-30 20:00:00', 'given',  '2026-11-30 20:10:00', 3, NULL),
 (3,  '2026-11-30 08:00:00', 'given',  '2026-11-30 08:05:00', 3, NULL),
 (4,  '2026-11-30 09:00:00', 'missed', NULL, NULL, 'Resident refused the tablet'),
 (6,  '2026-11-30 06:30:00', 'missed', NULL, NULL, 'Resident was still asleep'),
 (8,  '2026-11-30 08:00:00', 'given',  '2026-11-30 08:15:00', 3, NULL),
 (12, '2026-11-30 07:30:00', 'given',  '2026-11-30 07:35:00', 4, NULL),
 (13, '2026-11-30 08:00:00', 'given',  '2026-11-30 08:05:00', 4, NULL),
 (14, '2026-11-30 20:00:00', 'given',  '2026-11-30 20:05:00', 4, NULL),
 (16, '2026-11-30 08:00:00', 'missed', NULL, NULL, NULL);

INSERT INTO health_reports (resident_id, doctor_id, notes, report_date) VALUES
 (1, 2, 'Blood sugar stable on current Metformin dose. Review again in 4 weeks.', '2026-11-25'),
 (3, 2, 'Thyroid medicine continued. Advised calcium supplement after lunch.',     '2026-11-25');

INSERT INTO resident_vitals (resident_id, recorded_by, recorded_at, systolic_bp, diastolic_bp, blood_sugar, temperature_c, pulse_bpm, spo2_pct, notes) VALUES
 (1, 2, '2026-12-01 08:30:00', 128, 82, 118, 36.7, 74, 98, 'Routine morning check; feeling well.'),
 (2, 3, '2026-12-01 09:15:00', 136, 86, 132, 36.8, 78, 97, 'After breakfast reading.'),
 (3, 2, '2026-11-30 10:00:00', 122, 78, 104, 36.6, 70, 98, 'Stable on Levothyroxine.');

INSERT INTO shift_notes (resident_id, author_id, shift, note) VALUES
 (3, 3, 'morning', 'Savitri Bai preferred taking Calcium after lunch today; reminded evening shift.'),
 (NULL, 1, 'morning', 'Aspirin 75 mg is running low; restock order placed for tomorrow morning.');

INSERT INTO medicine_batches (medicine_id, batch_number, quantity, expiry_date, received_at)
SELECT id, CONCAT('LOT-', LPAD(id, 3, '0'), '-A'), stock, expiry_date, CURDATE() FROM medicines;

INSERT INTO resident_incidents (resident_id, reported_by, incident_type, severity, title, description, action_taken, status, occurred_at) VALUES
 (7, 4, 'symptom', 'medium', 'Mild dizziness after morning walk',
  'Resident felt briefly lightheaded returning to Room 202. Seated immediately and hydrated.',
  'Checked vitals (BP normal); advised rest and notified Dr. Mehta.',
  'open', '2026-12-01 09:00:00');

-- ---------------------------------------------------------------------
--  HANDY QUERIES (reference for the API code)
-- ---------------------------------------------------------------------

-- 1) Medicines that are low on stock
--    SELECT * FROM medicines WHERE is_active = 1 AND stock <= low_stock_limit;

-- 2) Medicines expiring within 30 days
--    SELECT * FROM medicines
--     WHERE is_active = 1 AND expiry_date IS NOT NULL
--       AND expiry_date <= DATE_ADD(CURDATE(), INTERVAL 30 DAY);

-- 3) A caregiver's doses that are due (next 15 min) or overdue (:caregiver_id)
--    SELECT d.id, d.scheduled_at, r.name AS resident_name, m.name AS medicine_name,
--           p.dosage, p.quantity_per_dose, p.instructions
--      FROM dose_logs d
--      JOIN schedules s      ON s.id = d.schedule_id
--      JOIN prescriptions p  ON p.id = s.prescription_id
--      JOIN residents r      ON r.id = p.resident_id
--      JOIN medicines m      ON m.id = p.medicine_id
--     WHERE r.caregiver_id = :caregiver_id
--       AND d.status = 'pending'
--       AND d.scheduled_at <= DATE_ADD(NOW(), INTERVAL 15 MINUTE)
--     ORDER BY d.scheduled_at;

-- 4) Daily cron (00:00): create today's pending doses
--    INSERT IGNORE INTO dose_logs (schedule_id, scheduled_at)
--    SELECT s.id, TIMESTAMP(CURDATE(), s.time_of_day)
--      FROM schedules s
--      JOIN prescriptions p ON p.id = s.prescription_id
--     WHERE p.is_active = 1
--       AND p.start_date <= CURDATE()
--       AND (p.end_date IS NULL OR p.end_date >= CURDATE());
--    (the UNIQUE KEY uq_dose makes INSERT IGNORE safe to re-run)

-- 5) Every-minute cron: mark overdue doses as missed (30 min grace)
--    UPDATE dose_logs SET status = 'missed', note = COALESCE(note, 'Not given in time')
--     WHERE status = 'pending' AND scheduled_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE);
