CREATE TABLE riwayat_keanggotaan (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    diakhiri_pada DATETIME(6) NULL,
    diaktifkan_pada DATETIME(6) NULL,
    INDEX idx_riwayat_periode (periode_id, rombel_id, id),
    CONSTRAINT fk_riwayat_anggota FOREIGN KEY (periode_id, rombel_id, siswa_id)
        REFERENCES keanggotaan_rombel(periode_id, rombel_id, siswa_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO riwayat_keanggotaan (periode_id, rombel_id, siswa_id)
SELECT periode_id, rombel_id, siswa_id FROM keanggotaan_rombel WHERE aktif=FALSE;
