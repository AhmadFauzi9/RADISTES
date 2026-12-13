package services

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
)

// StudentImportRecovery is the immutable input needed to reconstruct a job.
// Per-row results remain in operasi_idempoten; replay never repeats a commit.
type StudentImportRecovery struct {
	Key           string                       `json:"key"`
	Year          string                       `json:"year"`
	Semester      string                       `json:"semester"`
	Batches       []StudentImportRecoveryBatch `json:"batches"`
	Source        json.RawMessage              `json:"source"`
	InitialFailed []StudentImportFailure       `json:"initialFailed"`
}

type StudentImportRecoveryBatch struct {
	Key  string             `json:"key"`
	Rows []StudentImportRow `json:"rows"`
}

func validateStudentImportRecovery(record StudentImportRecovery, accountID uint64) error {
	if len(record.Key) != 32 || (IdempotentOperation{AccountID: accountID, Key: record.Key, Kind: "siswa.impor.pemulihan", Payload: []byte(`{}`)}).validate() != nil || !waliYearPattern.MatchString(record.Year) || (record.Semester != "GANJIL" && record.Semester != "GENAP") || len(record.Batches) == 0 || len(record.Batches) > 100 || len(record.Source) == 0 || !json.Valid(record.Source) {
		return studentInputError("Data pemulihan impor tidak valid.")
	}
	keys := map[string]bool{record.Key: true}
	rowNumbers := map[int]bool{}
	for _, batch := range record.Batches {
		if (IdempotentOperation{AccountID: accountID, Key: batch.Key, Kind: "siswa.impor.manifest", Payload: []byte(`{}`)}).validate() != nil || keys[batch.Key] || len(batch.Rows) == 0 || len(batch.Rows) > 250 {
			return studentInputError("Kelompok pemulihan impor tidak valid.")
		}
		keys[batch.Key] = true
		for _, row := range batch.Rows {
			if row.RowNumber <= 0 || rowNumbers[row.RowNumber] {
				return studentInputError("Nomor baris impor harus unik.")
			}
			rowNumbers[row.RowNumber] = true
		}
	}
	return nil
}

func RegisterStudentImportRecovery(ctx context.Context, db *sql.DB, accountID uint64, record StudentImportRecovery) error {
	if err := validateStudentImportRecovery(record, accountID); err != nil {
		return err
	}
	raw, err := json.Marshal(record)
	if err != nil {
		return err
	}
	var compressed bytes.Buffer
	zw := gzip.NewWriter(&compressed)
	if _, err = zw.Write(raw); err != nil {
		return err
	}
	if err = zw.Close(); err != nil {
		return err
	}
	// Keep each SQL packet below common 1 MiB MySQL defaults.
	if compressed.Len() > 512*1024 {
		return studentInputError("Data pemulihan terlalu besar; bagi file menjadi beberapa impor.")
	}
	hash := sha256.Sum256(raw)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireActiveAdminRead(ctx, tx, accountID); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, `INSERT IGNORE INTO pemulihan_impor_siswa (akun_id,kunci,aktif,hash_isi,isi,dibuat_pada) VALUES (?,?,1,?,?,NOW(6))`, accountID, record.Key, hash[:], compressed.Bytes())
	if err != nil {
		return err
	}
	var savedHash []byte
	var active sql.NullInt64
	err = tx.QueryRowContext(ctx, `SELECT hash_isi,aktif FROM pemulihan_impor_siswa WHERE akun_id=? AND kunci=?`, accountID, record.Key).Scan(&savedHash, &active)
	if errors.Is(err, sql.ErrNoRows) {
		return studentInputError("Masih ada impor siswa lain yang belum selesai pada akun ini.")
	}
	if err != nil {
		return err
	}
	if !bytes.Equal(savedHash, hash[:]) {
		return ErrOperationMismatch
	}
	if !active.Valid {
		return studentInputError("Proses impor ini sudah ditutup; muat ulang halaman.")
	}
	return tx.Commit()
}

func ReadStudentImportRecovery(ctx context.Context, db *sql.DB, accountID uint64) (*StudentImportRecovery, error) {
	var admin, active bool
	if err := db.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=?`, accountID).Scan(&admin, &active); err != nil {
		return nil, err
	}
	if !admin || !active {
		return nil, ErrGradeForbidden
	}
	var compressed []byte
	err := db.QueryRowContext(ctx, `SELECT isi FROM pemulihan_impor_siswa WHERE akun_id=? AND aktif=1`, accountID).Scan(&compressed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	zr, err := gzip.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	raw, err := io.ReadAll(io.LimitReader(zr, 8<<20))
	if err != nil {
		return nil, err
	}
	var record StudentImportRecovery
	if err = json.Unmarshal(raw, &record); err != nil {
		return nil, err
	}
	if err = validateStudentImportRecovery(record, accountID); err != nil {
		return nil, err
	}
	return &record, nil
}

// Completion is accepted only after every batch is committed or explicitly
// closed. This prevents another device from discarding an in-flight job.
func FinishStudentImportRecovery(ctx context.Context, db *sql.DB, accountID uint64, key string) error {
	record, err := ReadStudentImportRecovery(ctx, db, accountID)
	if err != nil {
		return err
	}
	if record == nil || record.Key != key {
		var active sql.NullInt64
		e := db.QueryRowContext(ctx, `SELECT aktif FROM pemulihan_impor_siswa WHERE akun_id=? AND kunci=?`, accountID, key).Scan(&active)
		if e == nil && !active.Valid {
			return nil
		}
		if e != nil && !errors.Is(e, sql.ErrNoRows) {
			return e
		}
		return studentInputError("Proses impor tidak ditemukan atau sudah ditutup.")
	}
	for _, batch := range record.Batches {
		status, e := InspectStudentImportOnce(ctx, db, accountID, batch.Key, record.Year, record.Semester, batch.Rows)
		if e != nil {
			return e
		}
		if len(status.Pending) != 0 && !status.Closed {
			return studentInputError("Masih ada baris impor yang belum diproses.")
		}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireActiveAdminRead(ctx, tx, accountID); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `UPDATE pemulihan_impor_siswa SET aktif=NULL,isi=NULL WHERE akun_id=? AND kunci=? AND aktif=1`, accountID, key)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return studentInputError("Proses impor sudah ditutup.")
	}
	return tx.Commit()
}
