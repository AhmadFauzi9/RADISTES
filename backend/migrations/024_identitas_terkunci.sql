CREATE TABLE IF NOT EXISTS identitas_siswa_terkunci (
    periode_id BIGINT UNSIGNED NOT NULL,
    rombel_id BIGINT UNSIGNED NOT NULL,
    siswa_id BIGINT UNSIGNED NOT NULL,
    nis VARCHAR(32) NOT NULL,
    nisn VARCHAR(32) NULL,
    nama VARCHAR(160) NOT NULL,
    lp ENUM('L','P') NULL,
    keterangan VARCHAR(160) NOT NULL,
    tempat_lahir VARCHAR(100) NOT NULL,
    tanggal_lahir DATE NULL,
    nama_orang_tua VARCHAR(160) NOT NULL,
    PRIMARY KEY (periode_id, rombel_id, siswa_id),
    FOREIGN KEY (periode_id, rombel_id, siswa_id) REFERENCES keanggotaan_rombel(periode_id, rombel_id, siswa_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Existing locked rosters can only be captured as they exist at migration time.
INSERT IGNORE INTO identitas_siswa_terkunci
    (periode_id,rombel_id,siswa_id,nis,nisn,nama,lp,keterangan,tempat_lahir,tanggal_lahir,nama_orang_tua)
SELECT k.periode_id,k.rombel_id,k.siswa_id,s.nis,s.nisn,s.nama,s.lp,s.keterangan,s.tempat_lahir,s.tanggal_lahir,s.nama_orang_tua
FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id
JOIN kunci_leger l ON l.periode_id=k.periode_id AND l.rombel_id=k.rombel_id AND l.terkunci=TRUE
WHERE k.aktif=TRUE;
