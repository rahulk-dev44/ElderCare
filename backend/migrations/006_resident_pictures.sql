-- Resident profile pictures (uploaded or URL/preset).
-- Run:  mysql -u root -p medcare < migrations/006_resident_pictures.sql
-- avatar_url holds a site-relative path, an https URL,
-- or (for uploads, resized client-side) a data:image/...;base64 string.
ALTER TABLE residents ADD COLUMN avatar_url TEXT NULL AFTER allergies;
