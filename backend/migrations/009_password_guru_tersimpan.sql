ALTER TABLE akun ADD COLUMN IF NOT EXISTS password_guru_terenkripsi VARBINARY(2048) NULL;

UPDATE akun SET password_sementara_sampai = NULL WHERE is_admin = FALSE AND password_sementara_sampai IS NOT NULL;
