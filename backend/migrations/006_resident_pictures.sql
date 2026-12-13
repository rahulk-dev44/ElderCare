-- Resident profile pictures (uploaded or URL/preset).
-- Run:  mysql -u root -p medcare < migrations/006_resident_pictures.sql
-- avatar_url holds a site-relative path (/avatars/resident-1.jpg), an https URL,
-- or (for uploads, resized client-side) a data:image/...;base64 string.
ALTER TABLE residents ADD COLUMN avatar_url TEXT NULL AFTER allergies;

UPDATE residents SET avatar_url = '/avatars/resident-1.jpg'  WHERE id = 1;
UPDATE residents SET avatar_url = '/avatars/resident-2.jpg'  WHERE id = 2;
UPDATE residents SET avatar_url = '/avatars/resident-3.jpg'  WHERE id = 3;
UPDATE residents SET avatar_url = '/avatars/resident-4.jpg'  WHERE id = 4;
UPDATE residents SET avatar_url = '/avatars/resident-5.jpg'  WHERE id = 5;
UPDATE residents SET avatar_url = '/avatars/resident-6.jpg'  WHERE id = 6;
UPDATE residents SET avatar_url = '/avatars/resident-7.jpg'  WHERE id = 7;
UPDATE residents SET avatar_url = '/avatars/resident-8.jpg'  WHERE id = 8;
UPDATE residents SET avatar_url = '/avatars/resident-9.jpg'  WHERE id = 9;
UPDATE residents SET avatar_url = '/avatars/resident-10.jpg' WHERE id = 10;
