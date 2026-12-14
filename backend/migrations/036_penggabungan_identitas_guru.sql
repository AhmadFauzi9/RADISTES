-- Keep source identity/account for historical references, hide it from active master.
CREATE TABLE IF NOT EXISTS penggabungan_identitas_guru (
    guru_asal_id BIGINT UNSIGNED PRIMARY KEY,
    guru_tujuan_id BIGINT UNSIGNED NOT NULL,
    digabung_pada DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (guru_asal_id) REFERENCES guru(id),
    FOREIGN KEY (guru_tujuan_id) REFERENCES guru(id),
    CHECK (guru_asal_id <> guru_tujuan_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
