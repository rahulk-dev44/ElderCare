-- Staff details: contact phone, address and job title on every user.
-- Run:  mysql -u root -p medcare < migrations/003_staff_details.sql
ALTER TABLE users
  ADD COLUMN phone_number VARCHAR(20) NULL AFTER avatar_url,
  ADD COLUMN address VARCHAR(255) NULL AFTER phone_number,
  ADD COLUMN job_title VARCHAR(100) NULL AFTER address;

UPDATE users SET phone_number = '+919845012345', address = '12 MG Road, Bengaluru, Karnataka 560001', job_title = 'Home Manager' WHERE id = 1;
UPDATE users SET phone_number = '+919845012346', address = '8 Clinic Road, Bengaluru, Karnataka 560002', job_title = 'General Physician' WHERE id = 2;
UPDATE users SET phone_number = '+919342003250', address = '21 Lake View Layout, Bengaluru, Karnataka 560004', job_title = 'Senior Caregiver' WHERE id = 3;
UPDATE users SET phone_number = '+919845012348', address = '45 Temple Street, Bengaluru, Karnataka 560003', job_title = 'Caregiver' WHERE id = 4;
