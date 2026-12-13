-- Profile pictures: stock avatars for the seeded users (frontend/public/avatars/).
-- Run:  mysql -u root -p medcare < migrations/002_profile_pictures.sql
-- avatar_url holds a site-relative path (/avatars/avatar-1.jpg), an https URL,
-- or (for uploads, resized client-side) a data:image/...;base64 string.
ALTER TABLE users ADD COLUMN avatar_url TEXT NULL AFTER whatsapp_opted_in_at;

UPDATE users SET avatar_url = '/avatars/avatar-1.jpg' WHERE id = 1; -- Anita Rao (manager)
UPDATE users SET avatar_url = '/avatars/avatar-2.jpg' WHERE id = 2; -- Dr. Rahul Mehta (doctor)
UPDATE users SET avatar_url = '/avatars/avatar-3.jpg' WHERE id = 3; -- Priya Nair (caregiver)
UPDATE users SET avatar_url = '/avatars/avatar-4.jpg' WHERE id = 4; -- Suresh Kumar (caregiver)
