CREATE TABLE kunci_leger (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    terkunci BOOLEAN NOT NULL DEFAULT FALSE,
    diperbarui_pada DATETIME(6) NOT NULL,
    PRIMARY KEY (periode_id, rombel_id),
    FOREIGN KEY (periode_id) REFERENCES periode_penilaian(id),
    FOREIGN KEY (rombel_id) REFERENCES rombel(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
