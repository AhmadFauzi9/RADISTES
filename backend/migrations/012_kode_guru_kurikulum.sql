-- Kode sekolah adalah identitas operasional terpisah dari kode internal guru.
ALTER TABLE guru ADD COLUMN kode_kurikulum VARCHAR(16) NULL;
ALTER TABLE guru ADD UNIQUE KEY uq_guru_kode_kurikulum (kode_kurikulum);
