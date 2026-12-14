package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
)

func CloseTeacherOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (map[string]string, error) {
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "guru.dibatalkan", Payload: []byte("teacher.cancel.v1")}
	if op.validate() != nil {
		return nil, studentInputError("Identitas proses tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var active bool
	if err = tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=?`, accountID).Scan(&active); err != nil {
		return nil, err
	}
	if !active {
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
	status := "selesai"
	var failure TeacherMutationFailure
	if kind == op.Kind {
		if raw == nil {
			if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"dibatalkan":true}`)); err != nil {
				return nil, err
			}
		}
		status = "dibatalkan"
	} else if kind != "guru.tambah" && kind != "guru.edit" && kind != "guru.hapus" && kind != "guru.penugasan" && kind != "guru.akhiri_penugasan" && kind != "guru.aktifkan" && kind != "guru.hapus_permanen" {
		return nil, studentInputError("Identitas bukan proses guru.")
	} else if !json.Valid(raw) {
		return nil, studentInputError("Hasil proses belum dapat dipastikan.")
	}
	if kind != op.Kind && json.Unmarshal(raw, &failure) == nil && failure.Message != "" {
		status = "gagal"
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	result := map[string]string{"status": status}
	if status == "gagal" {
		result["error"] = failure.Message
	}
	return result, nil
}
