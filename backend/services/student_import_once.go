package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

var studentImportSlots = make(chan struct{}, 3)

// ImportStudentsOnce binds a batch to its identity and commits each result
// together with that row. A repeated batch reuses its original outcomes.
func ImportStudentsOnce(ctx context.Context, db *sql.DB, accountID uint64, key, year, semester string, rows []StudentImportRow) (StudentImportResult, error) {
	result := StudentImportResult{Failed: []StudentImportFailure{}}
	select {
	case studentImportSlots <- struct{}{}:
		defer func() { <-studentImportSlots }()
	case <-ctx.Done():
		return result, ctx.Err()
	}
	if len(rows) == 0 || len(rows) > 1000 {
		return result, studentInputError("Jumlah baris impor harus antara 1 dan 1000.")
	}
	if !waliYearPattern.MatchString(strings.TrimSpace(year)) || (strings.ToUpper(strings.TrimSpace(semester)) != "GANJIL" && strings.ToUpper(strings.TrimSpace(semester)) != "GENAP") {
		return result, studentInputError("Tahun ajaran atau semester tidak valid.")
	}
	seen := make(map[int]bool, len(rows))
	for i := range rows {
		if rows[i].RowNumber <= 0 {
			rows[i].RowNumber = i + 1
		}
		if seen[rows[i].RowNumber] {
			return result, studentInputError("Nomor baris impor harus unik.")
		}
		seen[rows[i].RowNumber] = true
	}
	payload, err := json.Marshal(struct {
		Year     string             `json:"tahun_ajaran"`
		Semester string             `json:"semester"`
		Rows     []StudentImportRow `json:"rows"`
	}{year, semester, rows})
	if err != nil {
		return result, err
	}
	manifest := IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.impor.manifest", Payload: payload}
	if manifest.validate() != nil {
		return result, studentInputError("Identitas proses impor tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if err = requireActiveAdminRead(ctx, tx, accountID); err != nil {
		return result, err
	}
	_, replay, err := BeginIdempotentOperation(ctx, tx, manifest)
	if err != nil {
		return result, err
	}
	if !replay {
		if err = CompleteIdempotentOperation(ctx, tx, manifest, json.RawMessage(`{"terdaftar":true}`)); err != nil {
			return result, err
		}
	}
	if err = tx.Commit(); err != nil {
		return result, err
	}
	// Serialize continuation with explicit closure without holding the account
	// row while waiting: each row uses a separate transaction and account lock.
	lockTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer lockTx.Rollback()
	var state []byte
	if err = lockTx.QueryRowContext(ctx, `SELECT hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, accountID, key).Scan(&state); err != nil {
		return result, err
	}
	var manifestState struct {
		Closed bool `json:"ditutup"`
	}
	if json.Unmarshal(state, &manifestState) != nil {
		return result, errors.New("catatan impor tidak valid")
	}
	if manifestState.Closed {
		return result, studentInputError("Kelompok impor sudah dihentikan.")
	}
	for _, row := range rows {
		if err = ctx.Err(); err != nil {
			return result, err
		}
		row.StudentInput.Year, row.StudentInput.Semester = year, semester
		digest := sha256.Sum256([]byte(fmt.Sprintf("%s\x00%d", key, row.RowNumber)))
		failure, skipped, err := importStudentRowOnce(ctx, db, accountID, hex.EncodeToString(digest[:]), row)
		if err != nil {
			return result, err
		}
		if failure != "" {
			result.Failed = append(result.Failed, StudentImportFailure{Row: row.RowNumber, Message: failure})
		} else {
			result.Imported++
			if skipped {
				result.Skipped++
			}
		}
	}
	if err = lockTx.Commit(); err != nil {
		return result, err
	}
	return result, nil
}

// CloseStudentImportOnce waits for the batch lock, then prevents late replays.
// Already committed row results stay available through InspectStudentImportOnce.
func CloseStudentImportOnce(ctx context.Context, db *sql.DB, accountID uint64, key, year, semester string, rows []StudentImportRow) (StudentImportStatus, error) {
	status := StudentImportStatus{}
	if len(rows) == 0 || len(rows) > 1000 {
		return status, studentInputError("Jumlah baris impor tidak valid.")
	}
	seen := map[int]bool{}
	for i := range rows {
		if rows[i].RowNumber <= 0 {
			rows[i].RowNumber = i + 1
		}
		if seen[rows[i].RowNumber] {
			return status, studentInputError("Nomor baris impor harus unik.")
		}
		seen[rows[i].RowNumber] = true
	}
	payload, err := json.Marshal(struct {
		Year     string             `json:"tahun_ajaran"`
		Semester string             `json:"semester"`
		Rows     []StudentImportRow `json:"rows"`
	}{year, semester, rows})
	if err != nil {
		return status, err
	}
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.impor.manifest", Payload: payload}
	if op.validate() != nil {
		return status, studentInputError("Identitas proses impor tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return status, err
	}
	defer tx.Rollback()
	if err = requireActiveAdminRead(ctx, tx, accountID); err != nil {
		return status, err
	}
	_, replay, err := BeginIdempotentOperation(ctx, tx, op)
	if err != nil {
		return status, err
	}
	if !replay {
		if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"ditutup":true}`)); err != nil {
			return status, err
		}
	} else {
		if _, err = tx.ExecContext(ctx, `UPDATE operasi_idempoten SET hasil_json=? WHERE akun_id=? AND kunci=?`, []byte(`{"ditutup":true}`), accountID, key); err != nil {
			return status, err
		}
	}
	if err = tx.Commit(); err != nil {
		return status, err
	}
	return InspectStudentImportOnce(ctx, db, accountID, key, year, semester, rows)
}

func requireActiveAdminRead(ctx context.Context, tx *sql.Tx, accountID uint64) error {
	var admin, active bool
	err := tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=?`, accountID).Scan(&admin, &active)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrGradeForbidden
	}
	if err != nil {
		return err
	}
	if !admin || !active {
		return ErrGradeForbidden
	}
	return nil
}

func requireActiveAdmin(ctx context.Context, tx *sql.Tx, accountID uint64) error {
	var admin, active bool
	err := tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&admin, &active)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrGradeForbidden
	}
	if err != nil {
		return err
	}
	if !admin || !active {
		return ErrGradeForbidden
	}
	return nil
}

type StudentImportStatus struct {
	Imported int                    `json:"imported"`
	Skipped  int                    `json:"skipped"`
	Failed   []StudentImportFailure `json:"failed"`
	Pending  []int                  `json:"pending"`
	Closed   bool                   `json:"ditutup"`
}

// InspectStudentImportOnce reports committed rows only. Missing rows may be
// processing; callers must not treat them as cancelled.
func InspectStudentImportOnce(ctx context.Context, db *sql.DB, accountID uint64, key, year, semester string, rows []StudentImportRow) (StudentImportStatus, error) {
	status := StudentImportStatus{Failed: []StudentImportFailure{}, Pending: []int{}}
	if len(rows) == 0 || len(rows) > 1000 {
		return status, studentInputError("Jumlah baris impor tidak valid.")
	}
	seen := map[int]bool{}
	for i := range rows {
		if rows[i].RowNumber <= 0 {
			rows[i].RowNumber = i + 1
		}
		if seen[rows[i].RowNumber] {
			return status, studentInputError("Nomor baris impor harus unik.")
		}
		seen[rows[i].RowNumber] = true
	}
	payload, err := json.Marshal(struct {
		Year     string             `json:"tahun_ajaran"`
		Semester string             `json:"semester"`
		Rows     []StudentImportRow `json:"rows"`
	}{year, semester, rows})
	if err != nil {
		return status, err
	}
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.impor.manifest", Payload: payload}
	if op.validate() != nil {
		return status, studentInputError("Identitas proses impor tidak valid.")
	}
	var admin, active bool
	if err = db.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=?`, accountID).Scan(&admin, &active); err != nil {
		return status, err
	}
	if !admin || !active {
		return status, ErrGradeForbidden
	}
	var kind string
	var hash, manifest []byte
	if err = db.QueryRowContext(ctx, `SELECT jenis,hash_permintaan,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=?`, accountID, key).Scan(&kind, &hash, &manifest); err != nil {
		return status, err
	}
	expected := sha256.Sum256(payload)
	if kind != op.Kind || !equalOperationHash(hash, expected) {
		return status, ErrOperationMismatch
	}
	if !json.Valid(manifest) {
		return status, errors.New("catatan impor tidak valid")
	}
	var manifestState struct {
		Closed bool `json:"ditutup"`
	}
	if json.Unmarshal(manifest, &manifestState) != nil {
		return status, errors.New("catatan impor tidak valid")
	}
	status.Closed = manifestState.Closed
	for _, row := range rows {
		digest := sha256.Sum256([]byte(fmt.Sprintf("%s\x00%d", key, row.RowNumber)))
		var raw []byte
		err = db.QueryRowContext(ctx, `SELECT hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis='siswa.impor.baris'`, accountID, hex.EncodeToString(digest[:])).Scan(&raw)
		if errors.Is(err, sql.ErrNoRows) {
			status.Pending = append(status.Pending, row.RowNumber)
			continue
		}
		if err != nil {
			return status, err
		}
		var saved struct {
			Error   string `json:"error"`
			Skipped bool   `json:"skipped"`
		}
		if !json.Valid(raw) || json.Unmarshal(raw, &saved) != nil {
			return status, errors.New("hasil impor tidak valid")
		}
		if saved.Error == "" {
			status.Imported++
			if saved.Skipped {
				status.Skipped++
			}
		} else {
			status.Failed = append(status.Failed, StudentImportFailure{Row: row.RowNumber, Message: saved.Error})
		}
	}
	return status, nil
}

func importStudentRowOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, row StudentImportRow) (string, bool, error) {
	payload, err := json.Marshal(row)
	if err != nil {
		return "", false, err
	}
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.impor.baris", Payload: payload}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return "", false, err
	}
	defer tx.Rollback()
	if err = requireActiveAdmin(ctx, tx, accountID); err != nil {
		return "", false, err
	}
	previous, replay, err := BeginIdempotentOperation(ctx, tx, op)
	if err != nil {
		return "", false, err
	}
	var stored struct {
		Error   string `json:"error"`
		Skipped bool   `json:"skipped"`
	}
	if replay {
		if err = json.Unmarshal(previous, &stored); err != nil {
			return "", false, err
		}
		return stored.Error, stored.Skipped, tx.Commit()
	}
	if _, err = tx.ExecContext(ctx, `SAVEPOINT siswa_import_row`); err != nil {
		return "", false, err
	}
	if err = addStudentTx(ctx, tx, row.StudentInput, true); errors.Is(err, errImportUnchanged) {
		stored.Skipped = true
	} else if err != nil {
		var invalid StudentInputError
		if !errors.As(err, &invalid) {
			return "", false, err
		}
		if _, err = tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT siswa_import_row`); err != nil {
			return "", false, err
		}
		stored.Error = invalid.Error()
	}
	raw, err := json.Marshal(stored)
	if err != nil {
		return "", false, err
	}
	if err = CompleteIdempotentOperation(ctx, tx, op, raw); err != nil {
		return "", false, err
	}
	if err = tx.Commit(); err != nil {
		return "", false, err
	}
	return stored.Error, stored.Skipped, nil
}
