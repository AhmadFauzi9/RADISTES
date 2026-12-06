CREATE TABLE IF NOT EXISTS pemulihan_akun (
    akun_id BIGINT UNSIGNED PRIMARY KEY,
    totp_terenkripsi VARBINARY(96) NOT NULL,
    langkah_terakhir BIGINT NOT NULL,
    hash_kode_cadangan BINARY(32),
    email VARCHAR(254),
    FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kode_email_pemulihan (
    akun_id BIGINT UNSIGNED NOT NULL,
    tujuan ENUM('verifikasi', 'reset') NOT NULL,
    email VARCHAR(254) NOT NULL,
    hash_kode BINARY(32) NOT NULL,
    dikirim_pada BIGINT NOT NULL,
    batas_waktu BIGINT NOT NULL,
    percobaan INT NOT NULL DEFAULT 0,
    awal_periode BIGINT NOT NULL,
    jumlah_kirim INT NOT NULL,
    PRIMARY KEY (akun_id, tujuan),
    FOREIGN KEY (akun_id) REFERENCES pemulihan_akun(akun_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS riwayat_pemulihan_akun (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    akun_id BIGINT UNSIGNED NOT NULL,
    metode ENUM('cadangan', 'email', 'terminal') NOT NULL,
    waktu DATETIME NOT NULL,
    FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
