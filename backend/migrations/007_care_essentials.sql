-- Caregiver & Resident Care Essentials:
--   1. Resident blood group & emergency contact fields
--   2. PRN ("as-needed") prescriptions & ad-hoc PRN dose logs
-- Run:  mysql -u root -p medcare < migrations/007_care_essentials.sql

ALTER TABLE residents
  ADD COLUMN blood_group VARCHAR(10) NULL AFTER avatar_url,
  ADD COLUMN emergency_contact_name VARCHAR(100) NULL AFTER blood_group,
  ADD COLUMN emergency_contact_relation VARCHAR(50) NULL AFTER emergency_contact_name,
  ADD COLUMN emergency_contact_phone VARCHAR(20) NULL AFTER emergency_contact_relation;

ALTER TABLE prescriptions
  ADD COLUMN is_prn TINYINT(1) NOT NULL DEFAULT 0 AFTER instructions,
  ADD COLUMN max_daily_doses TINYINT UNSIGNED NULL AFTER is_prn;

ALTER TABLE dose_logs
  MODIFY COLUMN schedule_id INT UNSIGNED NULL,
  ADD COLUMN prescription_id INT UNSIGNED NULL AFTER schedule_id,
  ADD CONSTRAINT fk_dose_presc FOREIGN KEY (prescription_id) REFERENCES prescriptions(id),
  ADD INDEX idx_dose_presc_time (prescription_id, scheduled_at);

UPDATE residents SET blood_group = 'O+',  emergency_contact_name = 'Anand Devi',    emergency_contact_relation = 'Son',      emergency_contact_phone = '+919845111001' WHERE id = 1;
UPDATE residents SET blood_group = 'A+',  emergency_contact_name = 'Kavita Iyer',   emergency_contact_relation = 'Daughter', emergency_contact_phone = '+919845111002' WHERE id = 2;
UPDATE residents SET blood_group = 'B+',  emergency_contact_name = 'Rajesh Bai',    emergency_contact_relation = 'Son',      emergency_contact_phone = '+919845111003' WHERE id = 3;
UPDATE residents SET blood_group = 'AB+', emergency_contact_name = 'Sunita Das',    emergency_contact_relation = 'Wife',     emergency_contact_phone = '+919845111004' WHERE id = 4;
UPDATE residents SET blood_group = 'O-',  emergency_contact_name = 'Prakash Rao',   emergency_contact_relation = 'Son',      emergency_contact_phone = '+919845111005' WHERE id = 5;
UPDATE residents SET blood_group = 'B-',  emergency_contact_name = 'Farida Rahman', emergency_contact_relation = 'Daughter', emergency_contact_phone = '+919845111006' WHERE id = 6;
UPDATE residents SET blood_group = 'A-',  emergency_contact_name = 'Deepak Kumari', emergency_contact_relation = 'Nephew',   emergency_contact_phone = '+919845111007' WHERE id = 7;
UPDATE residents SET blood_group = 'O+',  emergency_contact_name = 'Mary Thomas',   emergency_contact_relation = 'Wife',     emergency_contact_phone = '+919845111008' WHERE id = 8;
UPDATE residents SET blood_group = 'A+',  emergency_contact_name = 'Arun Menon',    emergency_contact_relation = 'Son',      emergency_contact_phone = '+919845111009' WHERE id = 9;
UPDATE residents SET blood_group = 'B+',  emergency_contact_name = 'Shilpa Gowda',  emergency_contact_relation = 'Daughter', emergency_contact_phone = '+919845111010' WHERE id = 10;
