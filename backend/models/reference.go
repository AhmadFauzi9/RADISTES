package models

import (
	"context"
	"database/sql"
)

type Period struct {
	ID          uint64 `json:"id"`
	TahunAjaran string `json:"tahun_ajaran"`
	Semester    string `json:"semester"`
	Jenis       string `json:"jenis"`
}

type Class struct {
	ID       uint64  `json:"id"`
	Kode     string  `json:"kode"`
	Wali     *string `json:"wali"`
	GuruID   *uint64 `json:"guru_id"`
	Telepon  *string `json:"telepon"`
	KodeGuru *string `json:"kode_guru"`
}

func ListPeriods(ctx context.Context, db *sql.DB, a Account) ([]Period, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT p.id, t.nama, p.semester, p.jenis
		FROM periode_penilaian p JOIN tahun_ajaran t ON t.id = p.tahun_ajaran_id
		WHERE ? OR EXISTS (SELECT 1 FROM penugasan_wali w WHERE w.periode_id = p.id AND w.guru_id = ?)
			OR EXISTS (SELECT 1 FROM penugasan_guru_mapel m WHERE m.aktif=TRUE AND m.periode_id = p.id AND m.guru_id = ?)
		ORDER BY t.nama DESC, p.semester DESC, p.id DESC
	`, a.Admin, a.GuruID, a.GuruID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	periods := []Period{}
	for rows.Next() {
		var item Period
		if err := rows.Scan(&item.ID, &item.TahunAjaran, &item.Semester, &item.Jenis); err != nil {
			return nil, err
		}
		periods = append(periods, item)
	}
	return periods, rows.Err()
}

func ListClasses(ctx context.Context, db *sql.DB, a Account, periodeID uint64) ([]Class, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT r.id, r.kode, g.nama, g.id, k.telepon, CAST(g.id AS CHAR)
		FROM rombel r
		JOIN periode_penilaian p ON p.tahun_ajaran_id = r.tahun_ajaran_id
		LEFT JOIN penugasan_wali w ON w.rombel_id = r.id AND w.periode_id = p.id
		LEFT JOIN guru g ON g.id = w.guru_id
		LEFT JOIN kontak_guru k ON k.guru_id = g.id
		WHERE p.id = ? AND (? OR w.guru_id = ?)
		ORDER BY r.kode, r.id
	`, periodeID, a.Admin, a.GuruID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	classes := []Class{}
	for rows.Next() {
		var item Class
		if err := rows.Scan(&item.ID, &item.Kode, &item.Wali, &item.GuruID, &item.Telepon, &item.KodeGuru); err != nil {
			return nil, err
		}
		classes = append(classes, item)
	}
	return classes, rows.Err()
}
