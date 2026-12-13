CREATE TABLE IF NOT EXISTS operasi_idempoten (
    akun_id BIGINT UNSIGNED NOT NULL,
    kunci VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    jenis VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    hash_permintaan BINARY(32) NOT NULL,
    hasil_json MEDIUMBLOB NULL,
    dibuat_pada DATETIME(6) NOT NULL,
    PRIMARY KEY (akun_id, kunci)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
