ALTER TABLE users
  ADD COLUMN whatsapp_number VARCHAR(20) NULL AFTER is_active,
  ADD COLUMN whatsapp_opt_in TINYINT(1) NOT NULL DEFAULT 0 AFTER whatsapp_number,
  ADD COLUMN whatsapp_opted_in_at DATETIME NULL AFTER whatsapp_opt_in;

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
