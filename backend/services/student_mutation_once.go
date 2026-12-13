package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"radistes/backend/models"
)

// studentAdminMutation keeps the operation result and student change in the
// same transaction. Replays recheck the current account, not a role flag.
func studentAdminMutation(ctx context.Context, db *sql.DB, accountID uint64, key, kind string, payload any, change func(*sql.Tx) error) error {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	operation := IdempotentOperation{AccountID: accountID, Key: key, Kind: kind, Payload: encoded}
	if err = operation.validate(); err != nil {
		return studentInputError("Identitas proses siswa tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var admin, active bool
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&admin, &active); errors.Is(err, sql.ErrNoRows) {
		return ErrGradeForbidden
	}
	if err != nil {
		return err
	}
	if !admin || !active {
		return ErrGradeForbidden
	}
	_, replay, err := BeginIdempotentOperation(ctx, tx, operation)
	if errors.Is(err, ErrOperationMismatch) {
		return studentInputError("Identitas proses sudah digunakan untuk permintaan lain.")
	}
	if err != nil {
		return err
	}
	if replay {
		return tx.Commit()
	}
	if err = change(tx); err != nil {
		return err
	}
	if err = CompleteIdempotentOperation(ctx, tx, operation, json.RawMessage(`{"ok":true}`)); err != nil {
		return err
	}
	return tx.Commit()
}

func EditStudentOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, studentID, classID, periodID uint64, biodata models.Biodata, identity *StudentInput, expected StudentEditExpectation) error {
	if err := validateStudentEditExpectation(biodata, identity, expected); err != nil {
		return err
	}
	return studentEditOnce(ctx, db, accountID, key, studentID, classID, periodID, biodata, identity, &expected, "siswa.edit")
}

func SaveBiodataOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, studentID, classID, periodID uint64, biodata models.Biodata) error {
	if biodata.Empty() {
		return studentInputError("Pilih biodata yang akan diperbarui.")
	}
	return studentEditOnce(ctx, db, accountID, key, studentID, classID, periodID, biodata, nil, nil, "siswa.biodata")
}

func studentEditOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, studentID, classID, periodID uint64, biodata models.Biodata, identity *StudentInput, expected *StudentEditExpectation, kind string) error {
	payload, err := json.Marshal(struct {
		StudentID uint64                  `json:"siswa_id"`
		ClassID   uint64                  `json:"rombel_id"`
		PeriodID  uint64                  `json:"periode_id"`
		Biodata   models.Biodata          `json:"biodata"`
		Identity  *StudentInput           `json:"identitas"`
		Expected  *StudentEditExpectation `json:"data_awal"`
	}{studentID, classID, periodID, biodata, identity, expected})
	if err != nil {
		return err
	}
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: kind, Payload: payload}
	if err = op.validate(); err != nil {
		return studentInputError("Identitas proses siswa tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var account models.Account
	var active bool
	account.ID = accountID
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif,guru_id FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&account.Admin, &active, &account.GuruID); errors.Is(err, sql.ErrNoRows) {
		return ErrGradeForbidden
	}
	if err != nil {
		return err
	}
	if !active || (identity != nil && !account.Admin) {
		return ErrGradeForbidden
	}
	if !account.Admin {
		if err = lockStudentIdentityScopes(ctx, tx, studentID, classID); err != nil {
			return err
		}
		if err = models.LockMembership(ctx, tx, account, studentID, classID, periodID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return ErrGradeForbidden
			}
			return err
		}
	}
	_, replay, err := BeginIdempotentOperation(ctx, tx, op)
	if errors.Is(err, ErrOperationMismatch) {
		return studentInputError("Identitas proses sudah digunakan untuk permintaan lain.")
	}
	if err != nil {
		return err
	}
	if replay {
		return tx.Commit()
	}
	if err = editStudentTx(ctx, tx, account, studentID, classID, periodID, biodata, identity, expected); err != nil {
		return err
	}
	result, err := json.Marshal(struct {
		OK        bool   `json:"ok"`
		StudentID uint64 `json:"siswa_id"`
		ClassID   uint64 `json:"rombel_id"`
		PeriodID  uint64 `json:"periode_id"`
	}{true, studentID, classID, periodID})
	if err != nil {
		return err
	}
	if err = CompleteIdempotentOperation(ctx, tx, op, result); err != nil {
		return err
	}
	return tx.Commit()
}

// ReadStudentEditOperation checks ownership and current membership/role before
// returning a committed result. Missing does not imply an operation stopped.
func ReadStudentEditOperation(ctx context.Context, db *sql.DB, accountID uint64, key string) (json.RawMessage, error) {
	if accountID == 0 || !operationKeyPattern.MatchString(key) {
		return nil, studentInputError("Identitas proses siswa tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var account models.Account
	var active bool
	account.ID = accountID
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif,guru_id FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&account.Admin, &active, &account.GuruID); errors.Is(err, sql.ErrNoRows) {
		return nil, ErrGradeForbidden
	}
	if err != nil {
		return nil, err
	}
	if !active {
		return nil, ErrGradeForbidden
	}
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis IN ('siswa.edit','siswa.biodata')`, accountID, key).Scan(&raw); err != nil {
		return nil, err
	}
	var result struct {
		OK        bool   `json:"ok"`
		StudentID uint64 `json:"siswa_id"`
		ClassID   uint64 `json:"rombel_id"`
		PeriodID  uint64 `json:"periode_id"`
	}
	if json.Unmarshal(raw, &result) != nil || !result.OK || result.StudentID == 0 || result.ClassID == 0 || result.PeriodID == 0 {
		return nil, errors.New("hasil proses siswa tidak valid")
	}
	if !account.Admin {
		if err = lockStudentIdentityScopes(ctx, tx, result.StudentID, result.ClassID); err != nil {
			return nil, err
		}
		if err = models.LockMembership(ctx, tx, account, result.StudentID, result.ClassID, result.PeriodID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, ErrGradeForbidden
			}
			return nil, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return json.RawMessage(raw), nil
}

func AddStudentOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, input StudentInput) error {
	return studentAdminMutation(ctx, db, accountID, key, "siswa.tambah", input, func(tx *sql.Tx) error { return addStudentTx(ctx, tx, input) })
}

func EndStudentMembershipOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, studentID, classID, periodID uint64) error {
	payload := struct {
		StudentID uint64 `json:"siswa_id"`
		ClassID   uint64 `json:"rombel_id"`
		PeriodID  uint64 `json:"periode_id"`
	}{studentID, classID, periodID}
	return studentAdminMutation(ctx, db, accountID, key, "siswa.akhiri", payload, func(tx *sql.Tx) error {
		ok, err := endStudentMembershipTx(ctx, tx, studentID, classID, periodID)
		if err != nil {
			return err
		}
		if !ok {
			return sql.ErrNoRows
		}
		return nil
	})
}

func ImportBiodataOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, periodID uint64, rows []BiodataRow) (int, error) {
	payload, err := json.Marshal(struct {
		PeriodID uint64       `json:"periode_id"`
		Rows     []BiodataRow `json:"rows"`
	}{periodID, rows})
	if err != nil {
		return 0, err
	}
	op := IdempotentOperation{AccountID: accountID, Key: key, Kind: "siswa.impor_biodata", Payload: payload}
	if err = op.validate(); err != nil {
		return 0, studentInputError("Identitas proses siswa tidak valid.")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var admin, active bool
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, accountID).Scan(&admin, &active); errors.Is(err, sql.ErrNoRows) {
		return 0, ErrGradeForbidden
	}
	if err != nil {
		return 0, err
	}
	if !admin || !active {
		return 0, ErrGradeForbidden
	}
	previous, replay, err := BeginIdempotentOperation(ctx, tx, op)
	if errors.Is(err, ErrOperationMismatch) {
		return 0, studentInputError("Identitas proses sudah digunakan untuk permintaan lain.")
	}
	if err != nil {
		return 0, err
	}
	if replay {
		var saved struct {
			Updated int `json:"updated"`
		}
		if json.Unmarshal(previous, &saved) != nil || saved.Updated < 0 {
			return 0, errors.New("hasil impor biodata tidak valid")
		}
		if err = tx.Commit(); err != nil {
			return 0, err
		}
		return saved.Updated, nil
	}
	count, err := importBiodataTx(ctx, tx, models.Account{ID: accountID, Admin: true}, periodID, rows)
	if err != nil {
		return 0, err
	}
	result, err := json.Marshal(struct {
		Updated int `json:"updated"`
	}{count})
	if err != nil {
		return 0, err
	}
	if err = CompleteIdempotentOperation(ctx, tx, op, result); err != nil {
		return 0, err
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return count, nil
}
