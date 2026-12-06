CREATE TABLE IF NOT EXISTS tahun_ajaran (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    nama VARCHAR(16) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS periode_penilaian (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    tahun_ajaran_id BIGINT UNSIGNED NOT NULL,
    semester ENUM('GANJIL', 'GENAP') NOT NULL,
    jenis VARCHAR(16) NOT NULL,
    UNIQUE (tahun_ajaran_id, semester, jenis),
    FOREIGN KEY (tahun_ajaran_id) REFERENCES tahun_ajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS rombel (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    tahun_ajaran_id BIGINT UNSIGNED NOT NULL,
    kode VARCHAR(12) NOT NULL,
    UNIQUE (tahun_ajaran_id, kode),
    FOREIGN KEY (tahun_ajaran_id) REFERENCES tahun_ajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS siswa (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    nis VARCHAR(32) NOT NULL UNIQUE,
    nisn VARCHAR(32) UNIQUE,
    nama VARCHAR(160) NOT NULL,
    lp ENUM('L', 'P') NOT NULL,
    keterangan VARCHAR(160) NOT NULL DEFAULT '',
    tempat_lahir VARCHAR(100) NOT NULL DEFAULT '',
    tanggal_lahir DATE,
    nama_orang_tua VARCHAR(160) NOT NULL DEFAULT ''
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS keanggotaan_rombel (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    PRIMARY KEY (periode_id, rombel_id, siswa_id),
    UNIQUE (periode_id, rombel_id, urutan),
    FOREIGN KEY (periode_id) REFERENCES periode_penilaian(id),
    FOREIGN KEY (rombel_id) REFERENCES rombel(id),
    FOREIGN KEY (siswa_id) REFERENCES siswa(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS guru (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    kode VARCHAR(64) NOT NULL UNIQUE,
    nama VARCHAR(160) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS akun (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    guru_id BIGINT UNSIGNED UNIQUE,
    username VARCHAR(64) NOT NULL UNIQUE,
    nama VARCHAR(160) NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    aktif BOOLEAN NOT NULL DEFAULT TRUE,
    salt BINARY(16) NOT NULL,
    password_hash BINARY(32) NOT NULL,
    FOREIGN KEY (guru_id) REFERENCES guru(id),
    CHECK (is_admin OR guru_id IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS penugasan_wali (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    guru_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (periode_id, rombel_id),
    UNIQUE (periode_id, guru_id),
    FOREIGN KEY (periode_id) REFERENCES periode_penilaian(id),
    FOREIGN KEY (rombel_id) REFERENCES rombel(id),
    FOREIGN KEY (guru_id) REFERENCES guru(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sesi (
    token_hash BINARY(32) PRIMARY KEY,
    akun_id BIGINT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    INDEX (akun_id, expires_at),
    FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
