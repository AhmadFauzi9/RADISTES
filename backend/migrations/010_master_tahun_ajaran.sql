CREATE TABLE IF NOT EXISTS pengaturan_tahun_ajaran (
    id TINYINT UNSIGNED PRIMARY KEY,
    tahun_ajaran_id BIGINT UNSIGNED NOT NULL,
    CONSTRAINT fk_pengaturan_tahun_ajaran FOREIGN KEY (tahun_ajaran_id) REFERENCES tahun_ajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO pengaturan_tahun_ajaran (id,tahun_ajaran_id)
SELECT 1,id FROM tahun_ajaran ORDER BY nama DESC LIMIT 1;

CREATE TABLE IF NOT EXISTS tahun_ajaran_external_identity (
    tahun_ajaran_id BIGINT UNSIGNED NOT NULL,
    sumber VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    lingkup VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    external_id VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (sumber,lingkup,external_id),
    UNIQUE KEY uq_tahun_external_scope (tahun_ajaran_id,sumber,lingkup),
    CONSTRAINT fk_tahun_external_identity FOREIGN KEY (tahun_ajaran_id) REFERENCES tahun_ajaran(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
