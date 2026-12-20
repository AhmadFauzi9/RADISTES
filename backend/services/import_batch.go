package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"

	"radister/backend/models"
)

type ImportRowFailure struct {
	Row     int    `json:"row_number"`
	NIS     string `json:"nis,omitempty"`
	Name    string `json:"nama,omitempty"`
	Class   string `json:"rombel,omitempty"`
	Subject string `json:"mapel_kode,omitempty"`
	Message string `json:"error"`
}

type ImportBatchResult struct {
	OK      bool               `json:"ok"`
	Updated int                `json:"updated"`
	Skipped int                `json:"skipped"`
	Failed  []ImportRowFailure `json:"failed"`
	Pending []ImportRowFailure `json:"pending,omitempty"`
	Stopped bool               `json:"stopped,omitempty"`
}

// A savepoint isolates validation failures while keeping accepted changes and
// the final replay result in one commit. Database/transport failures abort the
// transaction, so a lost response can be inspected or replayed with the same key.
func importBatchOnce(ctx context.Context, db *sql.DB, op IdempotentOperation, count int, apply func(*sql.Tx, int) (bool, ImportRowFailure, error)) (ImportBatchResult, error) {
	result := ImportBatchResult{OK: true, Failed: []ImportRowFailure{}}
	if count < 1 || count > 1000 || op.validate() != nil {
		return result, studentInputError("Kirim 1–1.000 baris dengan identitas proses yang valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, op.AccountID); err != nil {
		return result, err
	}
	previous, replay, err := BeginIdempotentOperation(ctx, tx, op)
	if err != nil {
		return result, err
	}
	if replay {
		if err = json.Unmarshal(previous, &result); err != nil {
			return result, err
		}
		return result, tx.Commit()
	}
	for index := 0; index < count; index++ {
		if _, err = tx.ExecContext(ctx, "SAVEPOINT import_row"); err != nil {
			return result, err
		}
		changed, failure, rowErr := apply(tx, index)
		if rowErr != nil {
			var input StudentInputError
			var biodata *BiodataRowError
			if !errors.As(rowErr, &input) && !errors.As(rowErr, &biodata) && !errors.Is(rowErr, sql.ErrNoRows) {
				return result, rowErr
			}
			if _, err = tx.ExecContext(ctx, "ROLLBACK TO SAVEPOINT import_row"); err != nil {
				return result, err
			}
			if failure.Row <= 0 {
				failure.Row = index + 1
			}
			failure.Message = rowErr.Error()
			if errors.Is(rowErr, sql.ErrNoRows) {
				failure.Message = "Siswa tidak ditemukan pada kelas dan periode yang dipilih."
			}
			result.Failed = append(result.Failed, failure)
		} else if changed {
			result.Updated++
		} else {
			result.Skipped++
		}
	}
	raw, err := json.Marshal(result)
	if err != nil {
		return result, err
	}
	if err = CompleteIdempotentOperation(ctx, tx, op, raw); err != nil {
		return result, err
	}
	return result, tx.Commit()
}

func ImportBiodataPartialOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, period uint64, rows []BiodataRow) (ImportBatchResult, error) {
	payload, err := json.Marshal(struct {
		Period uint64       `json:"periode_id"`
		Rows   []BiodataRow `json:"rows"`
	}{period, rows})
	if err != nil {
		return ImportBatchResult{}, err
	}
	seen := map[string]string{}
	conflicts := map[string]bool{}
	for _, row := range rows {
		id := strings.TrimSpace(row.NIS)
		data, _ := json.Marshal(row.Biodata)
		value := strings.ToUpper(strings.TrimSpace(row.Rombel)) + string(data)
		if previous, ok := seen[id]; ok && previous != value {
			conflicts[id] = true
		}
		seen[id] = value
	}
	return importBatchOnce(ctx, db, IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.impor_biodata", Payload: payload}, len(rows), func(tx *sql.Tx, index int) (bool, ImportRowFailure, error) {
		row := rows[index]
		failure := ImportRowFailure{Row: row.Row, NIS: row.NIS, Class: row.Rombel}
		if conflicts[strings.TrimSpace(row.NIS)] {
			return false, failure, studentInputError("NIS tercantum dengan biodata atau kelas yang berbeda dalam file yang sama.")
		}
		count, e := importBiodataTx(ctx, tx, models.Account{ID: accountID, Admin: true}, period, []BiodataRow{row})
		return count > 0, failure, e
	})
}

func ImportLedgerPartialOnce(ctx context.Context, db *sql.DB, actor models.Account, period, class uint64, rows []LedgerCorrection, key string) (ImportBatchResult, error) {
	payload, err := json.Marshal(struct {
		Period uint64             `json:"periode_id"`
		Class  uint64             `json:"rombel_id"`
		Rows   []LedgerCorrection `json:"nilai"`
	}{period, class, rows})
	if err != nil {
		return ImportBatchResult{}, err
	}
	seen := map[string]string{}
	conflicts := map[string]bool{}
	for _, row := range rows {
		id := fmt.Sprintf("%d:%s", row.StudentID, row.Subject)
		score, _ := json.Marshal(row.Score)
		if previous, ok := seen[id]; ok && previous != string(score) {
			conflicts[id] = true
		}
		seen[id] = string(score)
	}
	return importDKNRowsOnce(ctx, db, IdempotentOperation{AccountID: actor.ID, Key: key, Kind: "leger.impor_dkn", Payload: payload}, rows, func(tx *sql.Tx, index int) (bool, ImportRowFailure, error) {
		row := rows[index]
		failure := ImportRowFailure{Row: row.RowNumber, Subject: row.Subject}
		if failure.Row <= 0 {
			failure.Row = index + 1
		}
		if row.StudentID == 0 || !mapelKeyPattern.MatchString(row.Subject) || row.Revision == nil {
			return false, failure, studentInputError("Identitas siswa, mapel, atau revisi nilai tidak valid.")
		}
		if conflicts[fmt.Sprintf("%d:%s", row.StudentID, row.Subject)] {
			return false, failure, studentInputError("Siswa dan mapel tercantum dengan nilai yang berbeda dalam satu file.")
		}
		if row.Score != nil && (math.IsNaN(*row.Score) || math.IsInf(*row.Score, 0) || *row.Score < 0 || *row.Score > 100) {
			return false, failure, studentInputError("Nilai harus berada pada rentang 0–100.")
		}
		if e := ensureRosterUnlocked(ctx, tx, period, class); e != nil {
			return false, failure, e
		}
		if e := requireActiveSubject(ctx, tx, row.Subject); e != nil {
			return false, failure, e
		}
		if e := models.LockMembership(ctx, tx, actor, row.StudentID, class, period); e != nil {
			return false, failure, e
		}
		if e := tx.QueryRowContext(ctx, "SELECT nis FROM siswa WHERE id=?", row.StudentID).Scan(&failure.NIS); e != nil {
			return false, failure, e
		}
		var current sql.NullFloat64
		var revision uint64
		e := tx.QueryRowContext(ctx, `SELECT nilai,revisi FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode=? FOR UPDATE`, period, class, row.StudentID, row.Subject).Scan(&current, &revision)
		if e != nil && !errors.Is(e, sql.ErrNoRows) {
			return false, failure, e
		}
		var score *float64
		if row.Score != nil {
			rounded := math.Round(*row.Score)
			score = &rounded
		}
		if e == nil && ((score == nil && !current.Valid) || (score != nil && current.Valid && *score == current.Float64)) {
			return false, failure, nil
		}
		if revision != *row.Revision {
			return false, failure, studentInputError("Nilai telah berubah di sesi lain. Muat ulang dan periksa sebelum menyimpan.")
		}
		if score == nil && errors.Is(e, sql.ErrNoRows) {
			return false, failure, nil
		}
		_, e = tx.ExecContext(ctx, `INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai,setoran_id) VALUES(?,?,?,?,?,NULL) ON DUPLICATE KEY UPDATE nilai=VALUES(nilai),setoran_id=NULL,revisi=revisi+1`, period, class, row.StudentID, row.Subject, score)
		return e == nil, failure, e
	})
}
