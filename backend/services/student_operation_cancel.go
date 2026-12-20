package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"

	"radister/backend/models"
)

// CancelStudentOperation serializes with student writes through the account
// row. A cancellation marker prevents a delayed request using the same key.
func CancelStudentOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (map[string]any, error) {
	return cancelStudentOperation(ctx, db, accountID, key, false)
}

// CloseStudentOperation hides the result when the owner no longer has access
// to the student. It still serializes with writes and prevents late execution.
func CloseStudentOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (map[string]any, error) {
	return cancelStudentOperation(ctx, db, accountID, key, true)
}

func cancelStudentOperation(ctx context.Context, db *sql.DB, accountID uint64, key string, anonymous bool) (map[string]any, error) {
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.dibatalkan", Payload: []byte("siswa.cancel.v1")}
	if op.validate() != nil {
		return nil, studentInputError("Identitas proses siswa tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	account := models.Account{ID: accountID}
	var active bool
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif,guru_id FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&account.Admin, &active, &account.GuruID); errors.Is(err, sql.ErrNoRows) {
		return nil, ErrGradeForbidden
	}
	if err != nil {
		return nil, err
	}
	if !active {
		return nil, ErrGradeForbidden
	}
	hash := sha256.Sum256(op.Payload)
	if _, err = tx.ExecContext(ctx, `INSERT INTO operasi_idempoten (akun_id,kunci,jenis,hash_permintaan,dibuat_pada) VALUES (?,?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE kunci=kunci`, accountID, key, op.Kind, hash[:]); err != nil {
		return nil, err
	}
	var kind string
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, accountID, key).Scan(&kind, &raw); err != nil {
		return nil, err
	}
	if kind == op.Kind {
		if raw == nil {
			if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"dibatalkan":true}`)); err != nil {
				return nil, err
			}
		}
		if err = tx.Commit(); err != nil {
			return nil, err
		}
		if anonymous {
			return map[string]any{"status": "ditutup"}, nil
		}
		return map[string]any{"status": "dibatalkan"}, nil
	}
	if anonymous {
		switch kind {
		case "siswa.tambah", "siswa.akhiri", "siswa.pembersihan", "siswa.perkembangan", "siswa.impor_biodata", "siswa.edit", "siswa.biodata":
		default:
			return nil, studentInputError("Identitas proses bukan proses siswa.")
		}
		if !json.Valid(raw) {
			return nil, errors.New("hasil proses siswa tidak valid")
		}
		if err = tx.Commit(); err != nil {
			return nil, err
		}
		return map[string]any{"status": "ditutup"}, nil
	}
	switch kind {
	case "siswa.tambah", "siswa.akhiri", "siswa.pembersihan", "siswa.perkembangan", "siswa.impor_biodata":
		if !account.Admin {
			return nil, ErrGradeForbidden
		}
	case "siswa.edit", "siswa.biodata":
		if !account.Admin {
			var result struct {
				OK        bool   `json:"ok"`
				StudentID uint64 `json:"siswa_id"`
				ClassID   uint64 `json:"rombel_id"`
				PeriodID  uint64 `json:"periode_id"`
			}
			if json.Unmarshal(raw, &result) != nil || !result.OK || result.StudentID == 0 || result.ClassID == 0 || result.PeriodID == 0 {
				return nil, errors.New("hasil proses siswa tidak valid")
			}
			if err = lockStudentIdentityScopes(ctx, tx, result.StudentID, result.ClassID); err != nil {
				return nil, err
			}
			if err = models.LockMembership(ctx, tx, account, result.StudentID, result.ClassID, result.PeriodID); errors.Is(err, sql.ErrNoRows) {
				return nil, ErrGradeForbidden
			}
			if err != nil {
				return nil, err
			}
		}
	default:
		return nil, studentInputError("Identitas proses bukan proses siswa.")
	}
	if !json.Valid(raw) {
		return nil, errors.New("hasil proses siswa tidak valid")
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]any{"status": "selesai", "jenis": kind, "hasil": json.RawMessage(raw)}, nil
}
