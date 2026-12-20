package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"strings"
)

// WaliImportRow keeps the spreadsheet row number for actionable errors.
type WaliImportRow struct {
	Row        int                 `json:"row"`
	Assignment WaliAssignmentInput `json:"assignment"`
}

// ImportWaliAssignmentsOnce binds the complete request to a durable manifest
// and each class mutation to its own deterministic idempotency key. It does
// not persist credentials or declare the entire batch complete in advance.
func ImportWaliAssignmentsOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, periodID uint64, year, semester string, rows []WaliImportRow) ([]WaliImportResult, error) {
	if len(rows) == 0 || len(rows) > 100 {
		return nil, &WaliInputError{Message: "Kirim 1–100 baris penugasan."}
	}
	seenRows := make(map[int]bool, len(rows))
	for i := range rows {
		if rows[i].Row <= 0 {
			rows[i].Row = i + 1
		}
		if seenRows[rows[i].Row] {
			return nil, &WaliInputError{Message: "Nomor baris impor harus unik."}
		}
		seenRows[rows[i].Row] = true
	}
	payload, err := json.Marshal(struct {
		Period   uint64          `json:"period"`
		Year     string          `json:"year"`
		Semester string          `json:"semester"`
		Rows     []WaliImportRow `json:"rows"`
	}{periodID, year, semester, rows})
	if err != nil {
		return nil, err
	}
	manifest := IdempotentOperation{AccountID: accountID, Key: key, Kind: "wali.impor.manifest", Payload: payload}
	if err = manifest.validate(); err != nil {
		return nil, &WaliInputError{Message: "Identitas proses tidak valid."}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	_, replay, err := BeginIdempotentOperation(ctx, tx, manifest)
	if errors.Is(err, ErrOperationMismatch) {
		return nil, &WaliInputError{Message: "Identitas proses sudah digunakan untuk kiriman lain."}
	}
	if err != nil {
		return nil, err
	}
	if !replay {
		if err = CompleteIdempotentOperation(ctx, tx, manifest, json.RawMessage(`{"terdaftar":true}`)); err != nil {
			return nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	lockTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer lockTx.Rollback()
	var locked uint64
	if err = lockTx.QueryRowContext(ctx, `SELECT akun_id FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, accountID, key).Scan(&locked); err != nil {
		return nil, err
	}
	results, err := importWaliRowsRecorded(ctx, rows, func(ctx context.Context, assignment WaliAssignmentInput) ([]WaliCredential, error) {
		class := strings.ToUpper(strings.TrimSpace(assignment.Rombel))
		digest := sha256.Sum256([]byte(key + "\x00" + class))
		rowKey := hex.EncodeToString(digest[:])
		return SaveWaliAssignmentsOnce(ctx, db, accountID, rowKey, periodID, year, semester, []WaliAssignmentInput{assignment})
	}, func(row int) (*WaliImportResult, error) {
		return readWaliImportFailure(ctx, lockTx, accountID, key, row)
	}, func(result WaliImportResult) error {
		return storeWaliImportFailure(ctx, lockTx, accountID, key, result)
	})
	if err != nil {
		return results, err
	}
	if _, err = lockTx.ExecContext(ctx, `UPDATE operasi_idempoten SET hasil_json=? WHERE akun_id=? AND kunci=? AND jenis='wali.impor.manifest'`, []byte(`{"selesai":true}`), accountID, key); err != nil {
		return results, err
	}
	if err = lockTx.Commit(); err != nil {
		return results, err
	}
	return results, nil
}

type WaliImportResult struct {
	Row         int
	Class       string
	Credentials []WaliCredential
	Error       *WaliInputError
}

// storeWaliImportFailure persists only validation details, never credentials.
// The manifest must already be committed before this function is called.
type waliImportStore interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
	QueryRowContext(context.Context, string, ...any) *sql.Row
}

func storeWaliImportFailure(ctx context.Context, db waliImportStore, accountID uint64, key string, result WaliImportResult) error {
	if accountID == 0 || !operationKeyPattern.MatchString(key) || result.Row <= 0 || result.Error == nil {
		return errors.New("hasil impor Wali tidak valid")
	}
	encoded, err := json.Marshal(struct {
		Class string          `json:"kelas"`
		Error *WaliInputError `json:"error"`
	}{result.Class, result.Error})
	if err != nil {
		return err
	}
	if len(encoded) > 65535 {
		return errors.New("hasil impor Wali terlalu besar")
	}
	_, err = db.ExecContext(ctx, `INSERT INTO hasil_impor_wali_gagal (akun_id,kunci_proses,nomor_baris,kelas,kesalahan_json) VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE nomor_baris=nomor_baris`, accountID, key, result.Row, "", encoded)
	return err
}

func readWaliImportFailure(ctx context.Context, db waliImportStore, accountID uint64, key string, row int) (*WaliImportResult, error) {
	var class string
	var encoded []byte
	err := db.QueryRowContext(ctx, `SELECT kelas,kesalahan_json FROM hasil_impor_wali_gagal WHERE akun_id=? AND kunci_proses=? AND nomor_baris=?`, accountID, key, row).Scan(&class, &encoded)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var stored struct {
		Class string          `json:"kelas"`
		Error *WaliInputError `json:"error"`
	}
	if err = json.Unmarshal(encoded, &stored); err != nil {
		return nil, err
	}
	if stored.Error == nil {
		var legacy WaliInputError
		if err = json.Unmarshal(encoded, &legacy); err != nil {
			return nil, err
		}
		stored.Class, stored.Error = class, &legacy
	}
	if stored.Error.Row != row || stored.Error.Message == "" {
		return nil, errors.New("hasil impor Wali tidak valid")
	}
	return &WaliImportResult{Row: row, Class: stored.Class, Error: stored.Error}, nil
}

// importWaliRows processes each row independently. The caller must provide
// durable per-row idempotency before exposing this through a network endpoint.
func importWaliRows(ctx context.Context, rows []WaliImportRow, save func(context.Context, WaliAssignmentInput) ([]WaliCredential, error)) ([]WaliImportResult, error) {
	return importWaliRowsRecorded(ctx, rows, save, func(int) (*WaliImportResult, error) { return nil, nil }, func(WaliImportResult) error { return nil })
}

func importWaliRowsRecorded(ctx context.Context, rows []WaliImportRow, save func(context.Context, WaliAssignmentInput) ([]WaliCredential, error), read func(int) (*WaliImportResult, error), record func(WaliImportResult) error) ([]WaliImportResult, error) {
	counts := make(map[string]int, len(rows))
	for _, row := range rows {
		if strings.TrimSpace(row.Assignment.Nama) != "" {
			counts[strings.ToUpper(strings.TrimSpace(row.Assignment.Rombel))]++
		}
	}
	results := make([]WaliImportResult, 0, len(rows))
	for i, row := range rows {
		if err := ctx.Err(); err != nil {
			return results, err
		}
		if strings.TrimSpace(row.Assignment.Nama) == "" {
			continue
		}
		number := row.Row
		if number <= 0 {
			number = i + 1
		}
		previous, err := read(number)
		if err != nil {
			return results, err
		}
		if previous != nil {
			results = append(results, *previous)
			continue
		}
		class := strings.ToUpper(strings.TrimSpace(row.Assignment.Rombel))
		result := WaliImportResult{Row: number, Class: class}
		if counts[class] > 1 {
			result.Error = &WaliInputError{Row: number, Message: "Kelas tercantum lebih dari sekali; periksa semua baris kelas tersebut."}
			if err := record(result); err != nil {
				return results, err
			}
			results = append(results, result)
			continue
		}
		credentials, err := save(ctx, row.Assignment)
		if err != nil {
			var invalid *WaliInputError
			if !errors.As(err, &invalid) {
				return results, err
			}
			copyError := *invalid
			copyError.Row = number
			result.Error = &copyError
			if err := record(result); err != nil {
				return results, err
			}
		} else {
			result.Credentials = credentials
		}
		results = append(results, result)
	}
	return results, nil
}
