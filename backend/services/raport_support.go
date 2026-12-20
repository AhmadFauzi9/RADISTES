package services

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"unicode/utf8"

	"radister/backend/models"
)

type SupportMark struct {
	Value json.RawMessage `json:"nilai"`
	Note  string          `json:"ket"`
}
type ReportSupport struct {
	Development struct {
		Kind  string `json:"jenis"`
		Value string `json:"nilai"`
		Note  string `json:"keterangan"`
	} `json:"pengembanganDiri"`
	Character struct {
		Conduct   SupportMark `json:"kelakuan"`
		Diligence SupportMark `json:"kerajinan"`
		Neatness  SupportMark `json:"kerapian"`
	} `json:"akhlak"`
	Attendance struct {
		Sick       *int `json:"sakit"`
		Permission *int `json:"izin"`
		Absent     *int `json:"alpa"`
	} `json:"absensi"`
	Note string `json:"catatanWali"`
}

func SaveReportSupport(ctx context.Context, db *sql.DB, a models.Account, periodID, classID, studentID uint64, raw json.RawMessage, expected uint64) (uint64, error) {
	return saveReportSupport(ctx, db, a, periodID, classID, studentID, raw, expected, nil)
}

func SaveReportSupportOnce(ctx context.Context, db *sql.DB, a models.Account, periodID, classID, studentID uint64, raw json.RawMessage, expected uint64, key string) (uint64, error) {
	op, err := ledgerWriteOperation(a.ID, key, "leger.pendukung", periodID, classID, struct {
		Student  uint64
		Data     json.RawMessage
		Revision uint64
	}{studentID, raw, expected})
	if err != nil {
		return 0, err
	}
	return saveReportSupport(ctx, db, a, periodID, classID, studentID, raw, expected, &op)
}

func saveReportSupport(ctx context.Context, db *sql.DB, a models.Account, periodID, classID, studentID uint64, raw json.RawMessage, expected uint64, operation *IdempotentOperation) (uint64, error) {
	if len(raw) == 0 || len(raw) > 16384 {
		return 0, studentInputError("Data pendukung tidak valid.")
	}
	var data ReportSupport
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&data); err != nil {
		return 0, studentInputError("Format data pendukung tidak valid.")
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		return 0, studentInputError("Format data pendukung tidak valid.")
	}
	if utf8.RuneCountInString(data.Development.Kind) > 160 || utf8.RuneCountInString(data.Development.Value) > 20 || utf8.RuneCountInString(data.Development.Note) > 1000 || utf8.RuneCountInString(data.Note) > 4000 {
		return 0, studentInputError("Data pendukung terlalu panjang.")
	}
	for _, days := range []*int{data.Attendance.Sick, data.Attendance.Permission, data.Attendance.Absent} {
		if days != nil && (*days < 0 || *days > 366) {
			return 0, studentInputError("Jumlah absensi tidak valid.")
		}
	}
	for _, mark := range []SupportMark{data.Character.Conduct, data.Character.Diligence, data.Character.Neatness} {
		if utf8.RuneCountInString(mark.Note) > 1000 {
			return 0, studentInputError("Keterangan akhlak terlalu panjang.")
		}
		if len(mark.Value) > 0 && string(mark.Value) != "null" && string(mark.Value) != "\"\"" {
			var value float64
			if json.Unmarshal(mark.Value, &value) != nil || value < 0 || value > 100 {
				return 0, studentInputError("Nilai akhlak harus berada pada rentang 0–100.")
			}
		}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if operation != nil {
		var active bool
		if err = tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=? FOR UPDATE`, a.ID).Scan(&active); err != nil {
			return 0, err
		}
		if !active {
			return 0, ErrGradeForbidden
		}
		result, replay, e := BeginIdempotentOperation(ctx, tx, *operation)
		if e != nil {
			return 0, e
		}
		if replay {
			var saved struct {
				Revision uint64 `json:"revisi"`
			}
			if e = json.Unmarshal(result, &saved); e != nil {
				return 0, e
			}
			return saved.Revision, tx.Commit()
		}
	}
	if err = ensureRosterUnlocked(ctx, tx, periodID, classID); err != nil {
		return 0, err
	}
	if err = models.LockMembership(ctx, tx, a, studentID, classID, periodID); err != nil {
		if errors.Is(err, sql.ErrNoRows) && !a.Admin {
			return 0, ErrGradeForbidden
		}
		return 0, err
	}
	clean, err := json.Marshal(data)
	if err != nil {
		return 0, err
	}
	var revision uint64
	err = tx.QueryRowContext(ctx, "SELECT revisi FROM data_pendukung_raport WHERE periode_id=? AND rombel_id=? AND siswa_id=? FOR UPDATE", periodID, classID, studentID).Scan(&revision)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	if revision != expected {
		return 0, studentInputError("Data pendukung telah berubah di sesi lain. Muat ulang sebelum menyimpan.")
	}
	revision++
	if _, err = tx.ExecContext(ctx, `INSERT INTO data_pendukung_raport (periode_id,rombel_id,siswa_id,data_json,revisi) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE data_json=VALUES(data_json),revisi=VALUES(revisi)`, periodID, classID, studentID, string(clean), revision); err != nil {
		return 0, err
	}
	if operation != nil {
		result, _ := json.Marshal(map[string]any{"revisi": revision, "periode_id": periodID, "rombel_id": classID})
		if err = CompleteIdempotentOperation(ctx, tx, *operation, result); err != nil {
			return 0, err
		}
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return revision, nil
}
