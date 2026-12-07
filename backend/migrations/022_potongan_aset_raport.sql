CREATE TABLE pengaturan_raport_bagian (
    pengaturan_id TINYINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    data_bagian TEXT NOT NULL,
    PRIMARY KEY (pengaturan_id,urutan),
    CONSTRAINT fk_bagian_pengaturan_raport FOREIGN KEY (pengaturan_id) REFERENCES pengaturan_raport(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE pengaturan_raport_wali_bagian (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    guru_id BIGINT UNSIGNED NOT NULL,
    urutan INT UNSIGNED NOT NULL,
    data_bagian TEXT NOT NULL,
    PRIMARY KEY (periode_id,rombel_id,guru_id,urutan),
    CONSTRAINT fk_bagian_pengaturan_wali FOREIGN KEY (periode_id,rombel_id,guru_id) REFERENCES pengaturan_raport_wali(periode_id,rombel_id,guru_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
