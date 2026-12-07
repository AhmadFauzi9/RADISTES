CREATE TABLE draft_penilaian (
    penugasan_id BIGINT UNSIGNED PRIMARY KEY,
    revisi BIGINT UNSIGNED NOT NULL DEFAULT 0,
    revisi_terkirim BIGINT UNSIGNED NULL,
    FOREIGN KEY (penugasan_id) REFERENCES penugasan_guru_mapel(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE draft_nilai (
    penugasan_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    sts DOUBLE NULL, uh1 DOUBLE NULL, uh2 DOUBLE NULL, uh3 DOUBLE NULL, uh4 DOUBLE NULL, uh5 DOUBLE NULL,
    PRIMARY KEY (penugasan_id, siswa_id),
    FOREIGN KEY (penugasan_id) REFERENCES penugasan_guru_mapel(id),
    FOREIGN KEY (siswa_id) REFERENCES siswa(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE setoran_nilai (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    penugasan_id BIGINT UNSIGNED NOT NULL,
    revisi BIGINT UNSIGNED NOT NULL,
    dikirim_pada DATETIME(6) NOT NULL,
    UNIQUE KEY uq_setoran_revisi (penugasan_id,revisi),
    FOREIGN KEY (penugasan_id) REFERENCES penugasan_guru_mapel(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE detail_setoran_nilai (
    setoran_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    sts DOUBLE NOT NULL, uh1 DOUBLE NULL, uh2 DOUBLE NULL, uh3 DOUBLE NULL, uh4 DOUBLE NULL, uh5 DOUBLE NULL,
    rata_rata DOUBLE NOT NULL,
    PRIMARY KEY (setoran_id,siswa_id),
    FOREIGN KEY (setoran_id) REFERENCES setoran_nilai(id),
    FOREIGN KEY (siswa_id) REFERENCES siswa(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE nilai_leger (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    mapel_kode VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    nilai DOUBLE NULL,
    setoran_id BIGINT UNSIGNED NULL,
    PRIMARY KEY (periode_id,rombel_id,siswa_id,mapel_kode),
    FOREIGN KEY (periode_id,rombel_id,siswa_id) REFERENCES keanggotaan_rombel(periode_id,rombel_id,siswa_id),
    FOREIGN KEY (setoran_id) REFERENCES setoran_nilai(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE data_pendukung_raport (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    data_json JSON NOT NULL,
    revisi BIGINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (periode_id,rombel_id,siswa_id),
    FOREIGN KEY (periode_id,rombel_id,siswa_id) REFERENCES keanggotaan_rombel(periode_id,rombel_id,siswa_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
