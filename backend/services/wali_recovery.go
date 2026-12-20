package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"unicode/utf8"
)

var ErrWaliRecoveryBusy = errors.New("Masih ada proses Wali pada akun dan periode ini. Periksa proses tersebut terlebih dahulu.")
var ErrWaliRecoveryUnfinished = errors.New("Impor Wali belum selesai. Ulangi proses yang sama untuk memeriksa hasil setiap baris.")
var ErrWaliRecoveryFinal = errors.New("Proses Wali sudah selesai atau ditutup. Catatan lama tidak dibuka kembali.")

type WaliRecoveryRequest struct {
	Kind        string          `json:"kind,omitempty"`
	PeriodID    uint64          `json:"periodId"`
	Year        string          `json:"year"`
	Semester    string          `json:"semester"`
	Rows        json.RawMessage `json:"rows"`
	LocalErrors []struct {
		Row     int    `json:"row"`
		Message string `json:"message"`
	} `json:"localErrors,omitempty"`
}
type WaliRecovery struct {
	Key     string              `json:"key"`
	Request WaliRecoveryRequest `json:"request"`
}

func waliRecoveryScope(year, semester string) (string, error) {
	if !waliYearPattern.MatchString(year) || (semester != "GANJIL" && semester != "GENAP") {
		return "", studentInputError("Periode pemulihan Wali tidak valid.")
	}
	return year + "-" + semester, nil
}
func validateWaliRecovery(r WaliRecovery) error {
	if !operationKeyPattern.MatchString(r.Key) {
		return studentInputError("Identitas proses Wali tidak valid.")
	}
	if _, err := waliRecoveryScope(r.Request.Year, r.Request.Semester); err != nil {
		return err
	}
	if r.Request.Kind != "" && r.Request.Kind != "impor" {
		return studentInputError("Jenis proses Wali tidak valid.")
	}
	decoder := json.NewDecoder(bytes.NewReader(r.Request.Rows))
	decoder.DisallowUnknownFields()
	var rows []WaliAssignmentInput
	if r.Request.Kind == "impor" {
		var imported []WaliImportRow
		if err := decoder.Decode(&imported); err != nil {
			return studentInputError("Baris pemulihan impor Wali tidak valid.")
		}
		seen := map[int]bool{}
		for _, row := range imported {
			if row.Row < 1 || seen[row.Row] {
				return studentInputError("Nomor baris impor Wali tidak valid atau ganda.")
			}
			seen[row.Row] = true
			rows = append(rows, row.Assignment)
		}
	} else if err := decoder.Decode(&rows); err != nil {
		return studentInputError("Baris pemulihan Wali tidak valid.")
	}
	if len(rows) < 1 || len(rows) > 100 {
		return studentInputError("Pemulihan Wali memerlukan 1–100 baris.")
	}
	for _, row := range rows {
		if !waliClassPattern.MatchString(row.Rombel) || utf8.RuneCountInString(row.Nama) > 160 || utf8.RuneCountInString(row.Telepon) > 64 || row.ExpectedCode == nil || row.ExpectedName == nil || row.ExpectedPhone == nil {
			return studentInputError("Data pemulihan penugasan Wali tidak lengkap atau tidak valid.")
		}
	}
	if len(r.Request.LocalErrors) > 1000 {
		return studentInputError("Terlalu banyak kesalahan lokal impor Wali.")
	}
	for _, item := range r.Request.LocalErrors {
		if r.Request.Kind != "impor" || item.Row < 1 || len(item.Message) > 4096 {
			return studentInputError("Catatan kesalahan impor Wali tidak valid.")
		}
	}
	return nil
}

// Reading with a lock also waits for a running import's manifest transaction.
func finalWaliRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses Wali tidak valid.")
	}
	var kind string
	var raw []byte
	err := tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, id, key).Scan(&kind, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if kind == "wali.penugasan" || kind == "wali.dibatalkan" {
		return json.Valid(raw), nil
	}
	var result struct {
		Done bool `json:"selesai"`
	}
	return kind == "wali.impor.manifest" && json.Unmarshal(raw, &result) == nil && result.Done, nil
}

func ReserveWaliRecovery(ctx context.Context, db *sql.DB, id uint64, r WaliRecovery) error {
	if err := validateWaliRecovery(r); err != nil {
		return err
	}
	scope, _ := waliRecoveryScope(r.Request.Year, r.Request.Semester)
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if len(raw) > 1<<20 {
		return studentInputError("Isi pemulihan Wali melebihi batas 1 MiB.")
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
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_wali WHERE akun_id=? AND lingkup=? FOR UPDATE`, id, scope).Scan(&key, &hash)
	if err == nil {
		if key != r.Key {
			return ErrWaliRecoveryBusy
		}
		if !equalOperationHash(hash, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalWaliRecovery(ctx, tx, id, r.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrWaliRecoveryFinal
	}
	count := (len(raw) + 32767) / 32768
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_wali(akun_id,lingkup,kunci,hash_isi,ukuran,jumlah_bagian) VALUES(?,?,?,?,?,?)`, id, scope, r.Key, digest[:], len(raw), count); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		end := (i + 1) * 32768
		if end > len(raw) {
			end = len(raw)
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO bagian_pemulihan_wali(akun_id,lingkup,urutan,isi) VALUES(?,?,?,?)`, id, scope, i, raw[i*32768:end]); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func ReadWaliRecovery(ctx context.Context, db *sql.DB, id uint64, year, semester, localKey string) (*WaliRecovery, bool, error) {
	scope, err := waliRecoveryScope(year, semester)
	if err != nil {
		return nil, false, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return nil, false, err
	}
	final, err := finalWaliRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key string
	var hash []byte
	var size, count int
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi,ukuran,jumlah_bagian FROM pemulihan_wali WHERE akun_id=? AND lingkup=?`, id, scope).Scan(&key, &hash, &size, &count)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	if size < 1 || size > 1<<20 || count != (size+32767)/32768 {
		return nil, false, errors.New("ukuran pemulihan Wali tidak valid")
	}
	parts, err := tx.QueryContext(ctx, `SELECT urutan,isi FROM bagian_pemulihan_wali WHERE akun_id=? AND lingkup=? ORDER BY urutan`, id, scope)
	if err != nil {
		return nil, false, err
	}
	raw := make([]byte, 0, size)
	index := 0
	for parts.Next() {
		var n int
		var data []byte
		if err = parts.Scan(&n, &data); err != nil {
			parts.Close()
			return nil, false, err
		}
		if n != index || len(data) > 32768 || len(raw)+len(data) > size {
			parts.Close()
			return nil, false, errors.New("bagian pemulihan Wali tidak valid")
		}
		raw = append(raw, data...)
		index++
	}
	err = parts.Err()
	parts.Close()
	if err != nil {
		return nil, false, err
	}
	digest := sha256.Sum256(raw)
	if len(raw) != size || index != count || !equalOperationHash(hash, digest) {
		return nil, false, errors.New("isi pemulihan Wali tidak lengkap")
	}
	var r WaliRecovery
	if json.Unmarshal(raw, &r) != nil || r.Key != key || r.Request.Year != year || r.Request.Semester != semester {
		return nil, false, errors.New("catatan pemulihan Wali tidak valid")
	}
	if err = validateWaliRecovery(r); err != nil {
		return nil, false, err
	}
	if err = tx.Commit(); err != nil {
		return nil, false, err
	}
	return &r, final, nil
}

// Finish is called only after a definite result (success or input rejection).
// A tombstone prevents a delayed, not-yet-started request from mutating later.
func FinishWaliRecovery(ctx context.Context, db *sql.DB, id uint64, year, semester, key string) error {
	scope, err := waliRecoveryScope(year, semester)
	if err != nil {
		return err
	}
	if !operationKeyPattern.MatchString(key) {
		return studentInputError("Identitas proses Wali tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, id); err != nil {
		return err
	}
	op := IdempotentOperation{AccountID: id, Key: key, Kind: "wali.dibatalkan", Payload: []byte(`{}`)}
	// INSERT shares the mutation's unique operation key, so a running save wins
	// or the tombstone wins; it cannot be acknowledged and then apply later.
	_, replay, e := BeginIdempotentOperation(ctx, tx, op)
	if e != nil && !errors.Is(e, ErrOperationMismatch) {
		return e
	}
	if e == nil && !replay {
		if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"ditutup":true}`)); err != nil {
			return err
		}
	}
	final, err := finalWaliRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrWaliRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_wali WHERE akun_id=? AND lingkup=? AND kunci=?`, id, scope, key); err != nil {
		return err
	}
	return tx.Commit()
}
