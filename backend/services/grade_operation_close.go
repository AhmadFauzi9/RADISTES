package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"

	"radistes/backend/models"
)

// CloseGradeOperation serializes against the operation row. A cancellation
// marker prevents a request arriving later from executing with the same key.
func CloseGradeOperation(ctx context.Context, db *sql.DB, actor models.Account, assignmentID uint64, key string) (map[string]any, error) {
	op := IdempotentOperation{AccountID: actor.ID, Key: key, Kind: "nilai.dibatalkan", Payload: []byte("nilai.cancel.v1")}
	if assignmentID == 0 || op.validate() != nil {
		return nil, studentInputError("Identitas proses nilai tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var active, admin bool
	if err = tx.QueryRowContext(ctx, `SELECT aktif,is_admin FROM akun WHERE id=?`, actor.ID).Scan(&active, &admin); errors.Is(err, sql.ErrNoRows) {
		return nil, ErrGradeForbidden
	}
	if err != nil {
		return nil, err
	}
	if !active || admin {
		return nil, ErrGradeForbidden
	}
	hash := sha256.Sum256(op.Payload)
	if _, err = tx.ExecContext(ctx, `INSERT INTO operasi_idempoten(akun_id,kunci,jenis,hash_permintaan,dibuat_pada) VALUES(?,?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE kunci=kunci`, actor.ID, key, op.Kind, hash[:]); err != nil {
		return nil, err
	}
	var kind string
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, actor.ID, key).Scan(&kind, &raw); err != nil {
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
	if kind != "nilai.draft" && kind != "nilai.kirim" {
		return nil, studentInputError("Identitas proses bukan proses nilai.")
	}
	var result struct {
		Assignment uint64 `json:"penugasan_id"`
	}
	if !json.Valid(raw) || json.Unmarshal(raw, &result) != nil || result.Assignment != assignmentID {
		return nil, ErrGradeForbidden
	}
	accessErr := authorizeGradeOperation(ctx, tx, actor, assignmentID)
	if accessErr != nil && !errors.Is(accessErr, ErrGradeForbidden) {
		return nil, accessErr
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	if accessErr != nil {
		return map[string]any{"status": "ditutup"}, nil
	}
	return map[string]any{"status": "selesai", "jenis": kind, "hasil": json.RawMessage(raw)}, nil
}
