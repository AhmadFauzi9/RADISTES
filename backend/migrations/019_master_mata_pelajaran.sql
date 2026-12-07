CREATE TABLE IF NOT EXISTS master_mata_pelajaran (
    id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
    nama VARCHAR(160) NOT NULL,
    kode VARCHAR(32) NOT NULL,
    induk_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    aktif BOOLEAN NOT NULL DEFAULT FALSE,
    urutan INT UNSIGNED NOT NULL,
    dihapus BOOLEAN NOT NULL DEFAULT FALSE,
    CONSTRAINT fk_master_mapel_induk FOREIGN KEY (induk_id) REFERENCES master_mata_pelajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS status_master_mata_pelajaran (
    id TINYINT UNSIGNED PRIMARY KEY,
    revisi BIGINT UNSIGNED NOT NULL DEFAULT 0,
    terinisialisasi BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO status_master_mata_pelajaran (id) VALUES (1) ON DUPLICATE KEY UPDATE id=id;
