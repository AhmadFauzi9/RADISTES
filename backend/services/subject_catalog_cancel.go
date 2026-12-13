package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
)

// CloseSubjectCatalogOperation waits for the account's in-flight catalog save.
// A marker blocks a delayed request when no save has committed yet.
func CloseSubjectCatalogOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (map[string]any, error) {
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "mata_pelajaran.dibatalkan", Payload: []byte("catalog.cancel.v1")}
	if op.validate() != nil {
		return nil, studentInputError("Identitas proses mata pelajaran tidak valid.")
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
		return map[string]any{"status": "dibatalkan"}, nil
	}
	if kind != "mata_pelajaran.simpan" {
		return nil, studentInputError("Identitas proses bukan proses mata pelajaran.")
	}
	var result struct {
		Revision uint64 `json:"revision"`
	}
	if json.Unmarshal(raw, &result) != nil || result.Revision == 0 {
		return nil, errors.New("hasil proses mata pelajaran tidak valid")
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]any{"status": "selesai", "revision": result.Revision}, nil
}
