package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"radister/backend/models"
)

func ledgerWriteOperation(account uint64, key, kind string, period, class uint64, data any) (IdempotentOperation, error) {
	raw, err := json.Marshal(struct {
		Period uint64 `json:"periode_id"`
		Class  uint64 `json:"rombel_id"`
		Data   any    `json:"data"`
	}{period, class, data})
	if err != nil {
		return IdempotentOperation{}, err
	}
	op := IdempotentOperation{AccountID: account, Key: key, Kind: kind, Payload: raw}
	if period == 0 || class == 0 || op.validate() != nil {
		return op, studentInputError("Identitas proses penyimpanan Leger tidak valid.")
	}
	return op, nil
}

func CorrectLedgerDirectOnce(ctx context.Context, db *sql.DB, a models.Account, period, class uint64, rows []LedgerCorrection, key string) error {
	op, err := ledgerWriteOperation(a.ID, key, "leger.koreksi", period, class, rows)
	if err != nil {
		return err
	}
	return correctLedgerBatch(ctx, db, a, period, class, rows, &op)
}

// Results belong to the original account and class/period. A missing result
// does not prove that a delayed request cannot still commit.
func ReadLedgerWrite(ctx context.Context, db *sql.DB, a models.Account, period, class uint64, key string) (map[string]any, error) {
	if _, err := ledgerWriteOperation(a.ID, key, "leger.status", period, class, nil); err != nil {
		return nil, err
	}
	var kind string
	var raw []byte
	err := db.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=?`, a.ID, key).Scan(&kind, &raw)
	if err != nil {
		return nil, err
	}
	return ledgerWriteResult(kind, raw, period, class)
}

func ledgerWriteResult(kind string, raw []byte, period, class uint64) (map[string]any, error) {
	var scope struct {
		Period uint64 `json:"periode_id"`
		Class  uint64 `json:"rombel_id"`
	}
	if (kind != "leger.koreksi" && kind != "leger.pendukung" && kind != "leger.dibatalkan") || json.Unmarshal(raw, &scope) != nil || scope.Period != period || scope.Class != class {
		return nil, ErrGradeForbidden
	}
	status := "selesai"
	if kind == "leger.dibatalkan" {
		status = "dibatalkan"
	}
	return map[string]any{"status": status, "jenis": kind, "hasil": json.RawMessage(raw)}, nil
}

// The cancellation row serializes with a write using the same account/key.
// A late write cannot pass BeginIdempotentOperation after this commits.
func CloseLedgerWrite(ctx context.Context, db *sql.DB, a models.Account, period, class uint64, key string) (map[string]any, error) {
	op, err := ledgerWriteOperation(a.ID, key, "leger.dibatalkan", period, class, nil)
	if err != nil {
		return nil, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var active bool
	if err = tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=? FOR UPDATE`, a.ID).Scan(&active); err != nil {
		return nil, err
	}
	if !active {
		return nil, ErrGradeForbidden
	}
	hash := sha256.Sum256(op.Payload)
	if _, err = tx.ExecContext(ctx, `INSERT INTO operasi_idempoten(akun_id,kunci,jenis,hash_permintaan,dibuat_pada) VALUES(?,?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE kunci=kunci`, a.ID, key, op.Kind, hash[:]); err != nil {
		return nil, err
	}
	var kind string
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, a.ID, key).Scan(&kind, &raw); err != nil {
		return nil, err
	}
	if kind == op.Kind && raw == nil {
		raw, _ = json.Marshal(map[string]any{"dibatalkan": true, "periode_id": period, "rombel_id": class})
		if err = CompleteIdempotentOperation(ctx, tx, op, raw); err != nil {
			return nil, err
		}
	}
	result, err := ledgerWriteResult(kind, raw, period, class)
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return result, nil
}
