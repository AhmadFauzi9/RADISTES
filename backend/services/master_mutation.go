package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
)

var ErrMasterClassUnavailable = errors.New("kelas tidak ditemukan atau sudah digunakan")

// masterMutation commits the operation record and the master-data change together.
func masterMutation(ctx context.Context, db *sql.DB, accountID uint64, key, kind string, payload any, change func(*sql.Tx) error) error {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	var operation *IdempotentOperation
	if key != "" {
		operation = &IdempotentOperation{AccountID: accountID, Key: key, Kind: kind, Payload: encoded}
		if err = operation.validate(); err != nil {
			return studentInputError("Identitas proses tidak valid.")
		}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if operation != nil {
		var admin, active bool
		if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&admin, &active); errors.Is(err, sql.ErrNoRows) {
			return ErrGradeForbidden
		}
		if err != nil {
			return err
		}
		if !admin || !active {
			return ErrGradeForbidden
		}
		_, replay, beginErr := BeginIdempotentOperation(ctx, tx, *operation)
		if errors.Is(beginErr, ErrOperationMismatch) {
			return studentInputError("Identitas proses sudah digunakan untuk permintaan lain.")
		}
		if beginErr != nil {
			return beginErr
		}
		if replay {
			return tx.Commit()
		}
	}
	if err = change(tx); err != nil {
		return err
	}
	if operation != nil {
		if err = CompleteIdempotentOperation(ctx, tx, *operation, json.RawMessage(`{"ok":true}`)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func AddAcademicYearOnce(ctx context.Context, db *sql.DB, accountID uint64, key, year string) error {
	return masterMutation(ctx, db, accountID, key, "tahun_ajaran.tambah", year, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO tahun_ajaran (nama) VALUES (?)`, year)
		return err
	})
}

func AddMasterClassOnce(ctx context.Context, db *sql.DB, accountID uint64, key, year, code string) error {
	payload := struct {
		Year string `json:"year"`
		Code string `json:"code"`
	}{year, code}
	return masterMutation(ctx, db, accountID, key, "master_kelas.tambah", payload, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO master_kelas (kode) VALUES (?)`, code)
		return err
	})
}

func ImportMasterClassOnce(ctx context.Context, db *sql.DB, accountID uint64, key, year, code string) (ImportBatchResult, error) {
	payload, err := json.Marshal(struct {
		Year   string `json:"year"`
		Code   string `json:"code"`
		Import bool   `json:"impor"`
	}{year, code, true})
	if err != nil {
		return ImportBatchResult{}, err
	}
	return importBatchOnce(ctx, db, IdempotentOperation{AccountID: accountID, Key: key, Kind: "master_kelas.tambah", Payload: payload}, 1, func(tx *sql.Tx, index int) (bool, ImportRowFailure, error) {
		var exists bool
		if e := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM master_kelas WHERE kode=?)", code).Scan(&exists); e != nil {
			return false, ImportRowFailure{}, e
		}
		if exists {
			return false, ImportRowFailure{}, nil
		}
		_, e := tx.ExecContext(ctx, "INSERT INTO master_kelas(kode) VALUES(?) ON DUPLICATE KEY UPDATE kode=kode", code)
		return e == nil, ImportRowFailure{}, e
	})
}

func DeleteMasterClassOnce(ctx context.Context, db *sql.DB, accountID uint64, key, id string) error {
	return masterMutation(ctx, db, accountID, key, "master_kelas.hapus", id, func(tx *sql.Tx) error {
		result, err := tx.ExecContext(ctx, `DELETE FROM master_kelas WHERE id=? AND NOT EXISTS (SELECT 1 FROM rombel WHERE rombel.kode=master_kelas.kode)`, id)
		if err != nil {
			return err
		}
		n, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if n == 0 {
			return ErrMasterClassUnavailable
		}
		return nil
	})
}
