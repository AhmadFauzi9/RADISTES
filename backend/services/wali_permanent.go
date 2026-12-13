package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
)

// WaliLegacyCandidate keeps the original context visible when prior values
// differ; nothing is selected automatically in that case.
type WaliLegacyCandidate struct {
	PeriodID  uint64 `json:"periode_id"`
	ClassID   uint64 `json:"rombel_id"`
	Year      string `json:"tahun_ajaran"`
	Semester  string `json:"semester"`
	Class     string `json:"rombel"`
	NIPY      string `json:"nipy"`
	Signature string `json:"signature"`
}

type waliPermanent struct {
	Revision      uint64
	NIPY          string
	Signature     string
	Conflict      bool
	HasHistory    bool
	Candidates    []WaliLegacyCandidate
	ConflictToken string
}

func readWaliPermanent(ctx context.Context, tx *sql.Tx, teacherID uint64, lock bool) (waliPermanent, error) {
	value := waliPermanent{}
	query := `SELECT revisi,nipy FROM pengaturan_wali_permanen WHERE guru_id=?`
	if lock {
		query += ` FOR UPDATE`
	}
	err := tx.QueryRowContext(ctx, query, teacherID).Scan(&value.Revision, &value.NIPY)
	if err == nil {
		value.HasHistory = true
		parts, _, err := archiveReadTextParts(ctx, tx, `SELECT urutan,data_bagian FROM pengaturan_wali_permanen_bagian WHERE guru_id=? ORDER BY urutan`, teacherID)
		value.Signature = parts
		return value, err
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return value, err
	}
	query = `SELECT s.periode_id,s.rombel_id,t.nama,p.semester,r.kode,s.nipy,s.tanda_tangan FROM pengaturan_raport_wali s JOIN periode_penilaian p ON p.id=s.periode_id JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id JOIN rombel r ON r.id=s.rombel_id WHERE s.guru_id=? AND s.revisi>0 ORDER BY s.periode_id,s.rombel_id`
	if lock {
		query += ` FOR UPDATE`
	}
	rows, err := tx.QueryContext(ctx, query, teacherID)
	if err != nil {
		return value, err
	}
	var candidates []WaliLegacyCandidate
	for rows.Next() {
		var item WaliLegacyCandidate
		if err = rows.Scan(&item.PeriodID, &item.ClassID, &item.Year, &item.Semester, &item.Class, &item.NIPY, &item.Signature); err != nil {
			rows.Close()
			return value, err
		}
		item.NIPY = strings.TrimSpace(item.NIPY)
		candidates = append(candidates, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return value, err
	}
	for i := range candidates {
		parts, present, err := archiveReadTextParts(ctx, tx, `SELECT urutan,data_bagian FROM pengaturan_raport_wali_bagian WHERE periode_id=? AND rombel_id=? AND guru_id=? ORDER BY urutan`, candidates[i].PeriodID, candidates[i].ClassID, teacherID)
		if err != nil {
			return value, err
		}
		if present {
			candidates[i].Signature = parts
		}
	}
	if len(candidates) == 0 {
		return value, nil
	}
	value.HasHistory = true
	value.NIPY, value.Signature = candidates[0].NIPY, candidates[0].Signature
	for _, candidate := range candidates[1:] {
		if candidate.NIPY != value.NIPY || candidate.Signature != value.Signature {
			value.Conflict = true
			break
		}
	}
	if value.Conflict {
		value.NIPY = ""
		value.Signature = ""
		value.Candidates = candidates
		encoded, err := json.Marshal(candidates)
		if err != nil {
			return value, err
		}
		hash := sha256.Sum256(encoded)
		value.ConflictToken = hex.EncodeToString(hash[:])
	}
	return value, nil
}
