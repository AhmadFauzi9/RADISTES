CREATE TABLE IF NOT EXISTS kehadiran_wali (
    token_hash BINARY(32) PRIMARY KEY,
    diperbarui_pada DATETIME(6) NOT NULL,
    CONSTRAINT fk_kehadiran_wali_sesi FOREIGN KEY (token_hash) REFERENCES sesi(token_hash) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
