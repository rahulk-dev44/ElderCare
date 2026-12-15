-- Clinical Safety & "5 Rights" Verification:
--   1. Resident wristband QR codes (Right Resident verification)
--   2. High-alert prescription flags, pre-dose vital checks, and witness sign-off requirements
--   3. 'held' dose status + verification/witness/pre-dose vital audit fields on dose_logs

ALTER TABLE residents
  ADD COLUMN wristband_code VARCHAR(32) NULL UNIQUE AFTER family_digest_opt_in;

UPDATE residents
   SET wristband_code = CONCAT('EC-RES-', LPAD(id, 4, '0'))
 WHERE wristband_code IS NULL;

ALTER TABLE prescriptions
  ADD COLUMN is_high_alert TINYINT(1) NOT NULL DEFAULT 0 AFTER hold_rule,
  ADD COLUMN pre_dose_vital_type ENUM('none','bp','blood_sugar','pulse','spo2','temperature') NOT NULL DEFAULT 'none' AFTER is_high_alert,
  ADD COLUMN requires_witness TINYINT(1) NOT NULL DEFAULT 0 AFTER pre_dose_vital_type;

-- Auto-flag existing high-alert geriatric prescriptions and infer pre-dose vital checks from hold_rule
UPDATE prescriptions p
  JOIN medicines m ON m.id = p.medicine_id
   SET p.is_high_alert = 1,
       p.requires_witness = CASE
         WHEN LOWER(m.name) REGEXP 'insulin|warfarin|heparin|digoxin' THEN 1
         ELSE p.requires_witness
       END
 WHERE LOWER(m.name) REGEXP 'insulin|warfarin|apixaban|rivaroxaban|heparin|digoxin|glimepiride|clopidogrel|methotrexate';

UPDATE prescriptions p
  JOIN medicines m ON m.id = p.medicine_id
   SET p.pre_dose_vital_type = CASE
         WHEN LOWER(COALESCE(p.hold_rule, '')) REGEXP 'bp|systolic|diastolic' THEN 'bp'
         WHEN LOWER(COALESCE(p.hold_rule, '')) REGEXP 'sugar|glucose' OR LOWER(m.name) LIKE '%insulin%' THEN 'blood_sugar'
         WHEN LOWER(COALESCE(p.hold_rule, '')) REGEXP 'pulse|heart rate|hr' THEN 'pulse'
         WHEN LOWER(COALESCE(p.hold_rule, '')) REGEXP 'spo2|oxygen' THEN 'spo2'
         WHEN LOWER(COALESCE(p.hold_rule, '')) REGEXP 'temp' THEN 'temperature'
         ELSE p.pre_dose_vital_type
       END
 WHERE p.pre_dose_vital_type = 'none';

ALTER TABLE dose_logs
  MODIFY COLUMN status ENUM('pending','given','missed','held') NOT NULL DEFAULT 'pending',
  ADD COLUMN verified_method ENUM('none','qr_scan','manual_code','five_rights') NOT NULL DEFAULT 'none' AFTER note,
  ADD COLUMN witness_name VARCHAR(100) NULL AFTER verified_method,
  ADD COLUMN pre_dose_vital_id INT UNSIGNED NULL AFTER witness_name,
  ADD CONSTRAINT fk_dose_vital FOREIGN KEY (pre_dose_vital_id) REFERENCES resident_vitals(id) ON DELETE SET NULL;
