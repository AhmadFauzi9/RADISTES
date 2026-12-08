CREATE TABLE IF NOT EXISTS aktivitas_akun_admin (
    id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
    akun_id BIGINT UNSIGNED NOT NULL,
    aktivitas ENUM('masuk','ubah_sandi') NOT NULL,
    waktu DATETIME(6) NOT NULL,
    INDEX idx_aktivitas_admin_waktu (akun_id,waktu,id),
    FOREIGN KEY (akun_id) REFERENCES akun(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
