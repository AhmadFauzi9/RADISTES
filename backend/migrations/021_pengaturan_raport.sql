CREATE TABLE pengaturan_raport (
    id TINYINT UNSIGNED PRIMARY KEY,
    revisi BIGINT UNSIGNED NOT NULL DEFAULT 0,
    data_json MEDIUMTEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO pengaturan_raport (id) VALUES (1);

CREATE TABLE pengaturan_raport_wali (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    guru_id BIGINT UNSIGNED NOT NULL,
    revisi BIGINT UNSIGNED NOT NULL DEFAULT 0,
    nipy VARCHAR(160) NOT NULL DEFAULT '',
    tanda_tangan MEDIUMTEXT NOT NULL,
    PRIMARY KEY (periode_id,rombel_id,guru_id),
    CONSTRAINT fk_pengaturan_wali_periode FOREIGN KEY (periode_id) REFERENCES periode_penilaian(id),
    CONSTRAINT fk_pengaturan_wali_rombel FOREIGN KEY (rombel_id) REFERENCES rombel(id),
    CONSTRAINT fk_pengaturan_wali_guru FOREIGN KEY (guru_id) REFERENCES guru(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
