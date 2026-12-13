package models

import (
	"context"
	"database/sql"
	"errors"
)

type Student struct {
	ID           uint64  `json:"id"`
	NIS          string  `json:"nis"`
	NISN         *string `json:"nisn"`
	Nama         string  `json:"nama"`
	LP           string  `json:"lp"`
	Keterangan   string  `json:"keterangan"`
	TempatLahir  string  `json:"tempat_lahir"`
	TanggalLahir *string `json:"tanggal_lahir"`
	NamaOrangTua string  `json:"nama_orang_tua"`
}

func HasWaliAssignment(ctx context.Context, db *sql.DB, guruID sql.NullInt64, rombelID, periodeID uint64) (bool, error) {
	var assigned bool
	err := db.QueryRowContext(ctx, `
		SELECT EXISTS (SELECT 1 FROM penugasan_wali WHERE guru_id = ? AND rombel_id = ? AND periode_id = ?)
		   AND (SELECT COUNT(*) FROM penugasan_wali WHERE guru_id = ? AND periode_id = ?) = 1
	`, guruID, rombelID, periodeID, guruID, periodeID).Scan(&assigned)
	return assigned, err
}

func HasSubjectAssignment(ctx context.Context, db *sql.DB, guruID sql.NullInt64, rombelID, periodeID uint64) (bool, error) {
	var assigned bool
	err := db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM penugasan_guru_mapel WHERE aktif=TRUE AND guru_id=? AND rombel_id=? AND periode_id=?)`, guruID, rombelID, periodeID).Scan(&assigned)
	return assigned, err
}

func RombelCode(ctx context.Context, db *sql.DB, rombelID, periodeID uint64) (string, error) {
	var code string
	err := db.QueryRowContext(ctx, `
        SELECT r.kode FROM rombel r JOIN periode_penilaian p ON p.tahun_ajaran_id = r.tahun_ajaran_id
        WHERE r.id = ? AND p.id = ?
    `, rombelID, periodeID).Scan(&code)
	return code, err
}

func Roster(ctx context.Context, db *sql.DB, a Account, rombelID, periodeID uint64) ([]Student, error) {
	rows, err := db.QueryContext(ctx, `
        SELECT s.id, CASE WHEN h.siswa_id IS NOT NULL THEN h.nis ELSE s.nis END,
               CASE WHEN (? OR EXISTS (SELECT 1 FROM penugasan_wali pw WHERE pw.rombel_id=k.rombel_id AND pw.periode_id=k.periode_id AND pw.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1)) THEN CASE WHEN h.siswa_id IS NOT NULL THEN h.nisn ELSE s.nisn END ELSE NULL END,
               CASE WHEN h.siswa_id IS NOT NULL THEN h.nama ELSE s.nama END, COALESCE(CASE WHEN h.siswa_id IS NOT NULL THEN h.lp ELSE s.lp END,''),
               CASE WHEN (? OR EXISTS (SELECT 1 FROM penugasan_wali pw WHERE pw.rombel_id=k.rombel_id AND pw.periode_id=k.periode_id AND pw.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1)) THEN CASE WHEN h.siswa_id IS NOT NULL THEN h.keterangan ELSE s.keterangan END ELSE '' END,
               CASE WHEN (? OR EXISTS (SELECT 1 FROM penugasan_wali pw WHERE pw.rombel_id=k.rombel_id AND pw.periode_id=k.periode_id AND pw.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1)) THEN CASE WHEN h.siswa_id IS NOT NULL THEN h.tempat_lahir ELSE s.tempat_lahir END ELSE '' END,
               CASE WHEN (? OR EXISTS (SELECT 1 FROM penugasan_wali pw WHERE pw.rombel_id=k.rombel_id AND pw.periode_id=k.periode_id AND pw.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1)) THEN DATE_FORMAT(CASE WHEN h.siswa_id IS NOT NULL THEN h.tanggal_lahir ELSE s.tanggal_lahir END, '%Y-%m-%d') ELSE NULL END,
               CASE WHEN (? OR EXISTS (SELECT 1 FROM penugasan_wali pw WHERE pw.rombel_id=k.rombel_id AND pw.periode_id=k.periode_id AND pw.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1)) THEN CASE WHEN h.siswa_id IS NOT NULL THEN h.nama_orang_tua ELSE s.nama_orang_tua END ELSE '' END,
               COALESCE(l.terkunci,FALSE) AND h.siswa_id IS NULL
        FROM keanggotaan_rombel k JOIN siswa s ON s.id = k.siswa_id
        LEFT JOIN kunci_leger l ON l.periode_id=k.periode_id AND l.rombel_id=k.rombel_id AND l.terkunci=TRUE
        LEFT JOIN identitas_siswa_terkunci h ON h.periode_id=k.periode_id AND h.rombel_id=k.rombel_id AND h.siswa_id=k.siswa_id AND l.terkunci=TRUE
        WHERE k.rombel_id = ? AND k.periode_id = ? AND k.aktif = TRUE
          AND (? OR EXISTS (SELECT 1 FROM penugasan_wali pw
                            WHERE pw.rombel_id = k.rombel_id AND pw.periode_id = k.periode_id AND pw.guru_id = ? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=pw.periode_id AND w2.guru_id=pw.guru_id)=1)
                 OR EXISTS (SELECT 1 FROM penugasan_guru_mapel m WHERE m.aktif=TRUE AND m.rombel_id=k.rombel_id AND m.periode_id=k.periode_id AND m.guru_id=?))
        ORDER BY k.urutan
	`, a.Admin, a.GuruID, a.Admin, a.GuruID, a.Admin, a.GuruID, a.Admin, a.GuruID, a.Admin, a.GuruID, rombelID, periodeID, a.Admin, a.GuruID, a.GuruID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	students := []Student{}
	for rows.Next() {
		var item Student
		var missingLockedIdentity bool
		if err := rows.Scan(&item.ID, &item.NIS, &item.NISN, &item.Nama, &item.LP, &item.Keterangan,
			&item.TempatLahir, &item.TanggalLahir, &item.NamaOrangTua, &missingLockedIdentity); err != nil {
			return nil, err
		}
		if missingLockedIdentity {
			return nil, errors.New("locked student identity missing")
		}
		students = append(students, item)
	}
	return students, rows.Err()
}
