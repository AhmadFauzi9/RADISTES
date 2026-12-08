CREATE TABLE IF NOT EXISTS raport_penerbitan_pelaku (
    penerbitan_id BIGINT UNSIGNED PRIMARY KEY,
    nama VARCHAR(160) NOT NULL,
    FOREIGN KEY (penerbitan_id) REFERENCES raport_penerbitan(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO raport_penerbitan_pelaku (penerbitan_id,nama)
SELECT p.id,a.nama FROM raport_penerbitan p JOIN akun a ON a.id=p.diterbitkan_oleh;
