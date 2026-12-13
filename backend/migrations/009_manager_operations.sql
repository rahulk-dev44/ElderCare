-- Manager Operations & Accountability (Part 3):
--   1. Medicine stock audit log (initial, restock, dose_given, manual adjustment)
--   2. Caregiver shift handoff / daily notes
-- Run:  mysql -u root -p medcare < migrations/009_manager_operations.sql

CREATE TABLE IF NOT EXISTS stock_logs (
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

CREATE TABLE IF NOT EXISTS shift_notes (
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

INSERT INTO shift_notes (resident_id, author_id, shift, note) VALUES
  (3, 3, 'morning', 'Savitri Bai preferred taking Calcium after lunch today; reminded evening shift.'),
  (NULL, 1, 'morning', 'Aspirin 75 mg is running low; restock order placed for tomorrow morning.');
