CREATE TABLE IF NOT EXISTS aktivitas_aplikasi_admin (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    akun_id BIGINT UNSIGNED NOT NULL,
    nama_pelaku VARCHAR(160) NOT NULL,
    username_pelaku VARCHAR(64) NOT NULL,
    metode VARCHAR(8) NOT NULL,
    rute VARCHAR(255) NOT NULL,
    status_http SMALLINT UNSIGNED NOT NULL,
    waktu DATETIME(6) NOT NULL,
    INDEX idx_aktivitas_aplikasi_waktu (waktu, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
