-- Password ciphertext is rebound to guru.id by migrateTeacherIdentity before dropping the legacy column.
ALTER TABLE guru DROP COLUMN IF EXISTS kode;
