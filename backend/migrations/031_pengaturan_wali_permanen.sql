CREATE TABLE pengaturan_wali_permanen (
    guru_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    revisi BIGINT UNSIGNED NOT NULL DEFAULT 0,
    nipy VARCHAR(160) NOT NULL DEFAULT '',
    CONSTRAINT fk_pengaturan_wali_permanen_guru FOREIGN KEY (guru_id) REFERENCES guru(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE pengaturan_wali_permanen_bagian (
    guru_id BIGINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    data_bagian TEXT NOT NULL,
    PRIMARY KEY (guru_id,urutan),
    CONSTRAINT fk_pengaturan_wali_permanen_bagian FOREIGN KEY (guru_id) REFERENCES pengaturan_wali_permanen(guru_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
