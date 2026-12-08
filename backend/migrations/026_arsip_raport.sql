-- Storage foundation only. No migration creates or publishes a report.
CREATE TABLE IF NOT EXISTS raport_penerbitan (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    versi INT UNSIGNED NOT NULL,
    diterbitkan_oleh BIGINT UNSIGNED NOT NULL,
    diterbitkan_pada DATETIME(6) NOT NULL,
    alasan VARCHAR(1000) NOT NULL DEFAULT '',
    template_versi VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    sumber_versi INT UNSIGNED NOT NULL,
    sumber_sha256 BINARY(32) NOT NULL,
    sumber_ukuran BIGINT UNSIGNED NOT NULL,
    UNIQUE KEY uq_raport_versi (periode_id, rombel_id, versi),
    FOREIGN KEY (periode_id) REFERENCES periode_penilaian(id),
    FOREIGN KEY (rombel_id) REFERENCES rombel(id),
    FOREIGN KEY (diterbitkan_oleh) REFERENCES akun(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS raport_penerbitan_sumber_bagian (
    penerbitan_id BIGINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    data_bagian BLOB NOT NULL,
    PRIMARY KEY (penerbitan_id, urutan),
    FOREIGN KEY (penerbitan_id) REFERENCES raport_penerbitan(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS raport_penerbitan_siswa (
    penerbitan_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    nis VARCHAR(32) NOT NULL,
    nama VARCHAR(160) NOT NULL,
    pdf_sha256 BINARY(32) NOT NULL,
    pdf_ukuran BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (penerbitan_id, siswa_id),
    FOREIGN KEY (penerbitan_id) REFERENCES raport_penerbitan(id),
    FOREIGN KEY (siswa_id) REFERENCES siswa(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS raport_penerbitan_pdf_bagian (
    penerbitan_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    data_bagian BLOB NOT NULL,
    PRIMARY KEY (penerbitan_id, siswa_id, urutan),
    FOREIGN KEY (penerbitan_id, siswa_id) REFERENCES raport_penerbitan_siswa(penerbitan_id, siswa_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
