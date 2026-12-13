package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
)

var ErrAcademicYearNotFound = errors.New("tahun ajaran tidak ditemukan")

// ActivateAcademicYear changes the year and saves the replay result atomically.
func ActivateAcademicYear(ctx context.Context, db *sql.DB, accountID, id uint64, key string) error {
	payload, err := json.Marshal(struct {
		ID uint64 `json:"id"`
	}{id})
	if err != nil {
		return err
	}
	var operation *IdempotentOperation
	if key != "" {
		operation = &IdempotentOperation{AccountID: accountID, Key: key, Kind: "tahun_ajaran.aktif", Payload: payload}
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
	var exists bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM tahun_ajaran WHERE id=?)`, id).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return ErrAcademicYearNotFound
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO pengaturan_tahun_ajaran (id,tahun_ajaran_id) VALUES (1,?) ON DUPLICATE KEY UPDATE tahun_ajaran_id=VALUES(tahun_ajaran_id)`, id); err != nil {
		return err
	}
	if operation != nil {
		if err = CompleteIdempotentOperation(ctx, tx, *operation, json.RawMessage(`{"ok":true}`)); err != nil {
			return err
		}
	}
	return tx.Commit()
}
