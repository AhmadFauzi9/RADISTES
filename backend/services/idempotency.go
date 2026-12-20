package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"regexp"
)

// IdempotentOperation is intended only for non-secret request data and results.
// The caller must perform the business mutation and store its result in the
// same transaction; committing a reservation separately is not safe.
type IdempotentOperation struct {
	AccountID uint64
	Key       string
	Kind      string
	Payload   []byte
}

var operationKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
var operationKindPattern = regexp.MustCompile(`^[a-z0-9_.:-]{1,100}$`)

var ErrOperationMismatch = errors.New("identitas proses sudah digunakan untuk permintaan lain")

func (operation IdempotentOperation) validate() error {
	if operation.AccountID == 0 || !operationKeyPattern.MatchString(operation.Key) || !operationKindPattern.MatchString(operation.Kind) || len(operation.Payload) == 0 {
		return errors.New("identitas proses tidak valid")
	}
	return nil
}

// ReadAdminOperation only reports committed, non-secret results owned by the
// requesting Admin. A missing row does not prove that a request has stopped.
func ReadAdminOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (string, json.RawMessage, error) {
	if accountID == 0 || !operationKeyPattern.MatchString(key) {
		return "", nil, studentInputError("Identitas proses tidak valid.")
	}
	var kind string
	var result []byte
	err := db.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis IN ('tahun_ajaran.aktif','tahun_ajaran.tambah','master_kelas.tambah','master_kelas.hapus','pengaturan_raport.simpan','mata_pelajaran.simpan','wali.penugasan','siswa.tambah','siswa.akhiri','siswa.pembersihan','siswa.perkembangan','siswa.edit','siswa.impor_biodata','leger.impor_dkn','guru.tambah','guru.edit','guru.hapus','guru.penugasan','guru.akhiri_penugasan','guru.aktifkan','guru.hapus_permanen')`, accountID, key).Scan(&kind, &result)
	if errors.Is(err, sql.ErrNoRows) {
		// A stop accepted before the import arrived is also a durable outcome.
		err = db.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis='dkn.dibatalkan'`, accountID, key).Scan(&kind, &result)
	}
	if err != nil {
		return "", nil, err
	}
	if !json.Valid(result) {
		return "", nil, errors.New("hasil proses tidak valid")
	}
	return kind, json.RawMessage(result), nil
}

// BeginIdempotentOperation reserves or locks the operation row. A replay is
// returned only after the transaction which performed the mutation committed.
func BeginIdempotentOperation(ctx context.Context, tx *sql.Tx, operation IdempotentOperation) (json.RawMessage, bool, error) {
	if err := operation.validate(); err != nil {
		return nil, false, err
	}
	hash := sha256.Sum256(operation.Payload)
	_, err := tx.ExecContext(ctx, `INSERT INTO operasi_idempoten (akun_id,kunci,jenis,hash_permintaan,dibuat_pada) VALUES (?,?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE kunci=kunci`, operation.AccountID, operation.Key, operation.Kind, hash[:])
	if err != nil {
		return nil, false, err
	}
	var kind string
	var existingHash, result []byte
	err = tx.QueryRowContext(ctx, `SELECT jenis,hash_permintaan,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, operation.AccountID, operation.Key).Scan(&kind, &existingHash, &result)
	if err != nil {
		return nil, false, err
	}
	if kind != operation.Kind || !equalOperationHash(existingHash, hash) {
		return nil, false, ErrOperationMismatch
	}
	if result != nil {
		if !json.Valid(result) {
			return nil, false, errors.New("hasil proses tidak valid")
		}
		return json.RawMessage(result), true, nil
	}
	return nil, false, nil
}

func equalOperationHash(existing []byte, expected [32]byte) bool {
	if len(existing) != len(expected) {
		return false
	}
	for i := range expected {
		if existing[i] != expected[i] {
			return false
		}
	}
	return true
}

// CompleteIdempotentOperation must be called before committing the same tx.
func CompleteIdempotentOperation(ctx context.Context, tx *sql.Tx, operation IdempotentOperation, result json.RawMessage) error {
	if err := operation.validate(); err != nil {
		return err
	}
	limit := 65536
	if operation.Kind == "guru.penugasan" || operation.Kind == "siswa.impor_biodata" || operation.Kind == "leger.impor_dkn" {
		limit = 1 << 20
	}
	if len(result) == 0 || len(result) > limit || !json.Valid(result) {
		return errors.New("hasil proses tidak valid")
	}
	hash := sha256.Sum256(operation.Payload)
	res, err := tx.ExecContext(ctx, `UPDATE operasi_idempoten SET hasil_json=? WHERE akun_id=? AND kunci=? AND jenis=? AND hash_permintaan=? AND hasil_json IS NULL`, []byte(result), operation.AccountID, operation.Key, operation.Kind, hash[:])
	if err != nil {
		return err
	}
	count, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if count != 1 {
		return errors.New("proses tidak ditemukan atau telah selesai")
	}
	return nil
}
