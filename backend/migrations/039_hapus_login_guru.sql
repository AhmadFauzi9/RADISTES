ALTER TABLE guru ADD COLUMN IF NOT EXISTS akun_dihapus_pada DATETIME(6) NULL;
ALTER TABLE raport_penerbitan_pelaku ADD COLUMN IF NOT EXISTS guru_id BIGINT UNSIGNED NULL;
UPDATE raport_penerbitan_pelaku pelaku
JOIN raport_penerbitan p ON p.id=pelaku.penerbitan_id
JOIN akun a ON a.id=p.diterbitkan_oleh
SET pelaku.guru_id=a.guru_id
WHERE pelaku.guru_id IS NULL;
