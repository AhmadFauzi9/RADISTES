package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
)

// CloseDKNOperation waits only for the current row, then stops subsequent rows.
// The grade changes and progress already committed are retained.
func CloseDKNOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (map[string]any, error) {
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "dkn.dibatalkan", Payload: []byte("dkn.cancel.v1")}
	if op.validate() != nil {
		return nil, studentInputError("Identitas proses DKN tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var admin, active bool
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&admin, &active); errors.Is(err, sql.ErrNoRows) {
		return nil, ErrGradeForbidden
	}
	if err != nil {
		return nil, err
	}
	if !admin || !active {
		return nil, ErrGradeForbidden
	}
	hash := sha256.Sum256(op.Payload)
	if _, err = tx.ExecContext(ctx, `INSERT INTO operasi_idempoten(akun_id,kunci,jenis,hash_permintaan,dibuat_pada) VALUES(?,?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE kunci=kunci`, accountID, key, op.Kind, hash[:]); err != nil {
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
		return map[string]any{"status": "dibatalkan"}, nil
	}
	if kind != "leger.impor_dkn" {
		return nil, studentInputError("Identitas proses bukan impor DKN.")
	}
	var result ImportBatchResult
	if json.Unmarshal(raw, &result) != nil || !result.OK {
		return nil, errors.New("hasil proses DKN tidak valid")
	}
	status := "selesai"
	if len(result.Pending) > 0 {
		result.Stopped = true
		status = "dihentikan"
		raw, err = json.Marshal(result)
		if err != nil {
			return nil, err
		}
		if _, err = tx.ExecContext(ctx, `UPDATE operasi_idempoten SET hasil_json=? WHERE akun_id=? AND kunci=?`, raw, accountID, key); err != nil {
			return nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]any{"status": status, "jenis": kind, "hasil": result}, nil
}
