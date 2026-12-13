CREATE TABLE IF NOT EXISTS hasil_impor_wali_gagal (
    akun_id BIGINT UNSIGNED NOT NULL,
    kunci_proses VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    nomor_baris INT UNSIGNED NOT NULL,
    kelas VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    kesalahan_json BLOB NOT NULL,
    PRIMARY KEY (akun_id, kunci_proses, nomor_baris),
    CONSTRAINT fk_hasil_impor_wali_proses FOREIGN KEY (akun_id,kunci_proses)
        REFERENCES operasi_idempoten (akun_id,kunci)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
