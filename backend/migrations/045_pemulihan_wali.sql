CREATE TABLE pemulihan_wali (
    akun_id BIGINT UNSIGNED NOT NULL,
    lingkup VARCHAR(24) NOT NULL,
    kunci VARCHAR(64) NOT NULL,
    hash_isi BINARY(32) NOT NULL,
    ukuran INT UNSIGNED NOT NULL,
    jumlah_bagian INT UNSIGNED NOT NULL,
    PRIMARY KEY (akun_id,lingkup),
    FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE bagian_pemulihan_wali (
    akun_id BIGINT UNSIGNED NOT NULL,
    lingkup VARCHAR(24) NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    isi MEDIUMBLOB NOT NULL,
    PRIMARY KEY (akun_id,lingkup,urutan),
    FOREIGN KEY (akun_id,lingkup) REFERENCES pemulihan_wali(akun_id,lingkup) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
