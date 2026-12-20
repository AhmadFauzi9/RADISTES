CREATE TABLE pemulihan_perubahan_siswa (
    akun_id BIGINT UNSIGNED PRIMARY KEY,
    kunci VARCHAR(64) NOT NULL,
    jenis VARCHAR(32) NOT NULL,
    hash_isi BINARY(32) NOT NULL,
    ukuran INT UNSIGNED NOT NULL,
    jumlah_bagian INT UNSIGNED NOT NULL,
    dibuat_pada DATETIME(6) NOT NULL,
    FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE bagian_pemulihan_perubahan_siswa (
    akun_id BIGINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    isi MEDIUMBLOB NOT NULL,
    PRIMARY KEY (akun_id,urutan),
    FOREIGN KEY (akun_id) REFERENCES pemulihan_perubahan_siswa(akun_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
