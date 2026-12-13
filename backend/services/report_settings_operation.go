package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
)

// The operation contains only a revision. Its owner must still be assigned
// to the requested class before a result is disclosed.
func ReadWaliSettingsOperation(ctx context.Context, db *sql.DB, accountID, period, class uint64, key string) (json.RawMessage, error) {
	if !operationKeyPattern.MatchString(key) {
		return nil, studentInputError("Identitas proses tidak valid.")
	}
	var allowed bool
	err := db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM akun a JOIN penugasan_wali w ON w.guru_id=a.guru_id WHERE a.id=? AND a.aktif=TRUE AND a.is_admin=FALSE AND w.periode_id=? AND w.rombel_id=? AND (SELECT COUNT(*) FROM penugasan_wali x WHERE x.periode_id=w.periode_id AND x.guru_id=w.guru_id)=1)`, accountID, period, class).Scan(&allowed)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrGradeForbidden
	}
	var raw []byte
	err = db.QueryRowContext(ctx, `SELECT hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis='pengaturan_wali.simpan'`, accountID, key).Scan(&raw)
	if err != nil {
		return nil, err
	}
	if !json.Valid(raw) {
		return nil, studentInputError("Hasil proses belum tersedia.")
	}
	var saved struct {
		Period uint64 `json:"periode_id"`
		Class  uint64 `json:"rombel_id"`
	}
	if json.Unmarshal(raw, &saved) != nil || saved.Period != period || saved.Class != class {
		return nil, ErrGradeForbidden
	}
	return json.RawMessage(raw), nil
}

// Closure waits on the same operation row as a save. It never returns settings
// data, so an active owner can clear recovery after losing an assignment.
func CloseSettingsOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (map[string]string, error) {
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "pengaturan.dibatalkan", Payload: []byte("settings.cancel.v1")}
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
	status := "ditutup"
	if kind == op.Kind {
		if raw == nil {
			if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"dibatalkan":true}`)); err != nil {
				return nil, err
			}
		}
		status = "dibatalkan"
	} else if kind != "pengaturan_raport.simpan" && kind != "pengaturan_wali.simpan" && kind != "tahun_ajaran.aktif" {
		return nil, studentInputError("Identitas bukan proses pengaturan.")
	} else if !json.Valid(raw) {
		return nil, studentInputError("Hasil proses belum dapat dipastikan.")
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]string{"status": status}, nil
}
