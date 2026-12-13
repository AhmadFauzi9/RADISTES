package models

import (
	"context"
	"database/sql"
)

type Biodata struct {
	TempatLahir  *string `json:"tempat_lahir"`
	TanggalLahir *string `json:"tanggal_lahir"`
	NamaOrangTua *string `json:"nama_orang_tua"`
}

func (b Biodata) Empty() bool {
	return b.TempatLahir == nil && b.TanggalLahir == nil && b.NamaOrangTua == nil
}

// LockMembership verifies the roster and, for a wali kelas, the current assignment
// in the same transaction used to write biodata.
func LockMembership(ctx context.Context, tx *sql.Tx, a Account, studentID, rombelID, periodeID uint64) error {
	var id uint64
	return tx.QueryRowContext(ctx, `
		SELECT k.siswa_id
		FROM keanggotaan_rombel k
		JOIN rombel r ON r.id = k.rombel_id
		JOIN periode_penilaian p ON p.id = k.periode_id AND p.tahun_ajaran_id = r.tahun_ajaran_id
		LEFT JOIN penugasan_wali pw ON pw.rombel_id = k.rombel_id AND pw.periode_id = k.periode_id
		WHERE k.siswa_id = ? AND k.rombel_id = ? AND k.periode_id = ? AND k.aktif = TRUE
		  AND (? OR (pw.guru_id = ? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1))
		FOR UPDATE
	`, studentID, rombelID, periodeID, a.Admin, a.GuruID).Scan(&id)
}

func StudentByNIS(ctx context.Context, tx *sql.Tx, periodeID uint64, rombel, nis string) (studentID, rombelID uint64, err error) {
	err = tx.QueryRowContext(ctx, `
		SELECT s.id, r.id
		FROM siswa s
		JOIN keanggotaan_rombel k ON k.siswa_id = s.id
		JOIN rombel r ON r.id = k.rombel_id
		JOIN periode_penilaian p ON p.id = k.periode_id AND p.tahun_ajaran_id = r.tahun_ajaran_id
		WHERE k.periode_id = ? AND k.aktif = TRUE AND r.kode = ? AND s.nis = ? AND BINARY s.nis = BINARY ?
	`, periodeID, rombel, nis, nis).Scan(&studentID, &rombelID)
	return
}

func UpdateBiodata(ctx context.Context, tx *sql.Tx, studentID uint64, fields Biodata) error {
	_, err := tx.ExecContext(ctx, `
		UPDATE siswa
		SET tempat_lahir = COALESCE(?, tempat_lahir),
		    tanggal_lahir = CASE WHEN ? IS NULL THEN tanggal_lahir ELSE NULLIF(?, '') END,
		    nama_orang_tua = COALESCE(?, nama_orang_tua)
		WHERE id = ?
	`, fields.TempatLahir, fields.TanggalLahir, fields.TanggalLahir, fields.NamaOrangTua, studentID)
	return err
}
