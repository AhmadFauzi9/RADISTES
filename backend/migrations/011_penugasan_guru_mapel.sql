CREATE TABLE IF NOT EXISTS penugasan_guru_mapel (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    periode_id BIGINT UNSIGNED NOT NULL,
    guru_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    mapel_kode VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    UNIQUE KEY uq_penugasan_guru_mapel (periode_id, guru_id, rombel_id, mapel_kode),
    CONSTRAINT fk_penugasan_mapel_periode FOREIGN KEY (periode_id) REFERENCES periode_penilaian(id),
    CONSTRAINT fk_penugasan_mapel_guru FOREIGN KEY (guru_id) REFERENCES guru(id),
    CONSTRAINT fk_penugasan_mapel_rombel FOREIGN KEY (rombel_id) REFERENCES rombel(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
