package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"
)

var ErrCatalogRecoveryBusy = errors.New("Masih ada proses mata pelajaran pada akun ini. Periksa proses tersebut terlebih dahulu.")
var ErrCatalogRecoveryUnfinished = errors.New("Hasil proses mata pelajaran belum pasti. Periksa atau tutup proses terlebih dahulu.")
var ErrCatalogRecoveryFinal = errors.New("Proses mata pelajaran sudah selesai atau ditutup. Catatan lama tidak dibuka kembali.")

type CatalogRecovery struct {
	AccountID string               `json:"accountId"`
	Key       string               `json:"key"`
	Items     []SubjectCatalogItem `json:"items"`
	Revision  uint64               `json:"revision"`
}

func finalCatalogRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses mata pelajaran tidak valid.")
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
	return (kind == "mata_pelajaran.simpan" || kind == "mata_pelajaran.dibatalkan") && json.Valid(raw), nil
}

func ReserveCatalogRecovery(ctx context.Context, db *sql.DB, id uint64, record CatalogRecovery) error {
	if !operationKeyPattern.MatchString(record.Key) {
		return studentInputError("Identitas proses mata pelajaran tidak valid.")
	}
	if err := ValidateSubjectCatalog(record.Items); err != nil {
		return err
	}
	record.AccountID = strconv.FormatUint(id, 10)
	raw, err := json.Marshal(record)
	if err != nil {
		return err
	}
	if len(raw) > 1<<20 {
		return studentInputError("Isi pemulihan katalog melebihi batas 1 MiB.")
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
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_katalog WHERE akun_id=? FOR UPDATE`, id).Scan(&key, &hash)
	if err == nil {
		if key != record.Key {
			return ErrCatalogRecoveryBusy
		}
		if !equalOperationHash(hash, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalCatalogRecovery(ctx, tx, id, record.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrCatalogRecoveryFinal
	}
	count := (len(raw) + 32767) / 32768
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_katalog(akun_id,kunci,hash_isi,ukuran,jumlah_bagian) VALUES(?,?,?,?,?)`, id, record.Key, digest[:], len(raw), count); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		end := (i + 1) * 32768
		if end > len(raw) {
			end = len(raw)
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO bagian_pemulihan_katalog(akun_id,urutan,isi) VALUES(?,?,?)`, id, i, raw[i*32768:end]); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func ReadCatalogRecovery(ctx context.Context, db *sql.DB, id uint64, localKey string) (*CatalogRecovery, bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return nil, false, err
	}
	final, err := finalCatalogRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key string
	var hash []byte
	var size, count int
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi,ukuran,jumlah_bagian FROM pemulihan_katalog WHERE akun_id=?`, id).Scan(&key, &hash, &size, &count)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	if size < 1 || size > 1<<20 || count != (size+32767)/32768 {
		return nil, false, errors.New("ukuran pemulihan katalog tidak valid")
	}
	rows, err := tx.QueryContext(ctx, `SELECT urutan,isi FROM bagian_pemulihan_katalog WHERE akun_id=? ORDER BY urutan`, id)
	if err != nil {
		return nil, false, err
	}
	raw := make([]byte, 0, size)
	index := 0
	for rows.Next() {
		var sequence int
		var part []byte
		if err = rows.Scan(&sequence, &part); err != nil {
			rows.Close()
			return nil, false, err
		}
		if sequence != index || len(part) > 32768 || len(raw)+len(part) > size {
			rows.Close()
			return nil, false, errors.New("bagian pemulihan katalog tidak valid")
		}
		raw = append(raw, part...)
		index++
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, false, err
	}
	digest := sha256.Sum256(raw)
	if len(raw) != size || index != count || !equalOperationHash(hash, digest) {
		return nil, false, errors.New("isi pemulihan katalog tidak lengkap")
	}
	var result CatalogRecovery
	if json.Unmarshal(raw, &result) != nil || result.Key != key || result.AccountID != strconv.FormatUint(id, 10) {
		return nil, false, errors.New("catatan pemulihan katalog tidak valid")
	}
	if err = tx.Commit(); err != nil {
		return nil, false, err
	}
	return &result, final, nil
}

func FinishCatalogRecovery(ctx context.Context, db *sql.DB, id uint64, key string) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return err
	}
	final, err := finalCatalogRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrCatalogRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_katalog WHERE akun_id=? AND kunci=?`, id, key); err != nil {
		return err
	}
	return tx.Commit()
}
