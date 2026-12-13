CREATE TABLE IF NOT EXISTS pemulihan_impor_siswa (
    akun_id BIGINT UNSIGNED NOT NULL,
    kunci CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    aktif TINYINT NULL,
    hash_isi BINARY(32) NOT NULL,
    isi LONGBLOB NULL,
    dibuat_pada DATETIME(6) NOT NULL,
    PRIMARY KEY (akun_id, kunci),
    UNIQUE KEY satu_impor_aktif (akun_id, aktif)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
