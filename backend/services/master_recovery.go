package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"
)

var ErrMasterRecoveryBusy = errors.New("Masih ada proses kelas atau tahun ajaran pada akun ini. Periksa proses tersebut terlebih dahulu.")
var ErrMasterRecoveryUnfinished = errors.New("Hasil proses master belum pasti. Periksa atau tutup proses terlebih dahulu.")
var ErrMasterRecoveryFinal = errors.New("Proses master sudah selesai atau ditutup. Catatan lama tidak dibuka kembali.")

type MasterRecovery struct {
	Key  string            `json:"key"`
	Kind string            `json:"kind"`
	Args []json.RawMessage `json:"args"`
}

func validateMasterRecovery(r MasterRecovery) error {
	if !operationKeyPattern.MatchString(r.Key) {
		return studentInputError("Identitas proses master tidak valid.")
	}
	if r.Kind == "class-add" || r.Kind == "year-add" {
		expected := 1
		if r.Kind == "class-add" {
			expected = 2
		}
		if len(r.Args) != expected {
			return studentInputError("Isi pemulihan master tidak lengkap.")
		}
		var year string
		if json.Unmarshal(r.Args[0], &year) != nil || !waliYearPattern.MatchString(year) {
			return studentInputError("Tahun ajaran tidak valid.")
		}
		if expected == 2 {
			var code string
			if json.Unmarshal(r.Args[1], &code) != nil || len(code) != 2 || code[0] < '7' || code[0] > '9' || code[1] < 'A' || code[1] > 'Z' {
				return studentInputError("Kode kelas tidak valid.")
			}
		}
		return nil
	}
	if (r.Kind != "class-delete" && r.Kind != "year-activate") || len(r.Args) != 1 {
		return studentInputError("Jenis proses master tidak valid.")
	}
	var id uint64
	if json.Unmarshal(r.Args[0], &id) != nil {
		var raw string
		if json.Unmarshal(r.Args[0], &raw) != nil {
			return studentInputError("ID master tidak valid.")
		}
		var e error
		id, e = strconv.ParseUint(raw, 10, 63)
		if e != nil {
			return studentInputError("ID master tidak valid.")
		}
	}
	if id == 0 {
		return studentInputError("ID master tidak valid.")
	}
	return nil
}
func finalMasterRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses master tidak valid.")
	}
	var kind string
	var raw []byte
	err := tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=?`, id, key).Scan(&kind, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return (kind == "master.dibatalkan" || kind == "master_kelas.tambah" || kind == "master_kelas.hapus" || kind == "tahun_ajaran.tambah" || kind == "tahun_ajaran.aktif") && json.Valid(raw), nil
}
func ReserveMasterRecovery(ctx context.Context, db *sql.DB, id uint64, record MasterRecovery) error {
	if err := validateMasterRecovery(record); err != nil {
		return err
	}
	raw, err := json.Marshal(record)
	if err != nil {
		return err
	}
	if len(raw) > 8192 {
		return studentInputError("Isi pemulihan master terlalu besar.")
	}
	digest := sha256.Sum256(raw)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return err
	}
	var key string
	var hash []byte
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_master WHERE akun_id=? FOR UPDATE`, id).Scan(&key, &hash)
	if err == nil {
		if key != record.Key {
			return ErrMasterRecoveryBusy
		}
		if !equalOperationHash(hash, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalMasterRecovery(ctx, tx, id, record.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrMasterRecoveryFinal
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_master(akun_id,kunci,hash_isi,isi) VALUES(?,?,?,?)`, id, record.Key, digest[:], raw); err != nil {
		return err
	}
	return tx.Commit()
}
func ReadMasterRecovery(ctx context.Context, db *sql.DB, id uint64, localKey string) (*MasterRecovery, bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return nil, false, err
	}
	final, err := finalMasterRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key string
	var hash, raw []byte
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi,isi FROM pemulihan_master WHERE akun_id=?`, id).Scan(&key, &hash, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	digest := sha256.Sum256(raw)
	var record MasterRecovery
	if len(raw) > 8192 || !equalOperationHash(hash, digest) || json.Unmarshal(raw, &record) != nil || record.Key != key {
		return nil, false, errors.New("isi pemulihan master tidak valid")
	}
	if err = validateMasterRecovery(record); err != nil {
		return nil, false, err
	}
	if err = tx.Commit(); err != nil {
		return nil, false, err
	}
	return &record, final, nil
}
func FinishMasterRecovery(ctx context.Context, db *sql.DB, id uint64, key string) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return err
	}
	final, err := finalMasterRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrMasterRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_master WHERE akun_id=? AND kunci=?`, id, key); err != nil {
		return err
	}
	return tx.Commit()
}
