CREATE TABLE IF NOT EXISTS notifikasi_setoran_dibaca (
    akun_id BIGINT UNSIGNED NOT NULL,
    setoran_id BIGINT UNSIGNED NOT NULL,
    dibaca_pada DATETIME(6) NOT NULL,
    PRIMARY KEY (akun_id, setoran_id),
    CONSTRAINT fk_notifikasi_setoran_akun FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE,
    CONSTRAINT fk_notifikasi_setoran_setoran FOREIGN KEY (setoran_id) REFERENCES setoran_nilai(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
