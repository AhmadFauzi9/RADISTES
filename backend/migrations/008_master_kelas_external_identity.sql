CREATE TABLE IF NOT EXISTS master_kelas_external_identity (
    master_kelas_id BIGINT UNSIGNED NOT NULL,
    sumber VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    lingkup VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    external_id VARCHAR(128) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
    PRIMARY KEY (sumber, lingkup, external_id),
    UNIQUE KEY uq_master_kelas_external_scope (master_kelas_id, sumber, lingkup),
    CONSTRAINT fk_master_kelas_external_identity FOREIGN KEY (master_kelas_id) REFERENCES master_kelas(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
