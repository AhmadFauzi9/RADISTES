package models

import (
	"context"
	"database/sql"
	"time"
)

type Account struct {
	ID                 uint64        `json:"id"`
	GuruID             sql.NullInt64 `json:"-"`
	GuruCode           string        `json:"kode_guru,omitempty"`
	Username           string        `json:"username"`
	UsernameAwal       string        `json:"username_awal,omitempty"`
	Nama               string        `json:"nama"`
	Admin              bool          `json:"-"`
	Superadmin         bool          `json:"-"`
	SessionRemainingMS int64         `json:"sesi_tersisa_ms"`
}

type WaliAssignment struct {
	RombelID  uint64 `json:"rombel_id"`
	PeriodeID uint64 `json:"periode_id"`
	Kode      string `json:"kode"`
}

type TeacherAccount struct {
	Code                string `json:"kode"`
	Name                string `json:"nama_guru"`
	Username            string `json:"username"`
	Password            string `json:"password,omitempty"`
	PasswordUnavailable bool   `json:"password_tidak_tersedia,omitempty"`
	EncryptedPassword   []byte `json:"-"`
}

func TeacherAccounts(ctx context.Context, db *sql.DB) ([]TeacherAccount, error) {
	rows, err := db.QueryContext(ctx, `
		SELECT CAST(g.id AS CHAR), g.nama, a.username, a.password_guru_terenkripsi
		FROM guru g JOIN akun a ON a.guru_id = g.id
		WHERE a.is_admin = FALSE AND a.aktif = TRUE
		ORDER BY CAST(g.id AS CHAR)
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	accounts := []TeacherAccount{}
	for rows.Next() {
		var account TeacherAccount
		if err := rows.Scan(&account.Code, &account.Name, &account.Username, &account.EncryptedPassword); err != nil {
			return nil, err
		}
		accounts = append(accounts, account)
	}
	return accounts, rows.Err()
}

func LoginCredentials(ctx context.Context, db *sql.DB, username string) (id uint64, salt, hash []byte, err error) {
	err = db.QueryRowContext(ctx, `
        SELECT id, salt, password_hash FROM akun WHERE username = ? AND aktif = TRUE
        AND (password_sementara_sampai IS NULL OR password_sementara_sampai > UTC_TIMESTAMP(6))
    `, username).Scan(&id, &salt, &hash)
	return
}

func SessionAccount(ctx context.Context, db *sql.DB, tokenHash [32]byte) (Account, error) {
	var a Account
	err := db.QueryRowContext(ctx, `
		SELECT a.id, a.guru_id, COALESCE(CAST(g.id AS CHAR), ''), a.username, COALESCE(a.username_awal, ''), a.nama, a.is_admin,a.is_superadmin,
			TIMESTAMPDIFF(MICROSECOND, UTC_TIMESTAMP(6), s.expires_at) DIV 1000
        FROM sesi s JOIN akun a ON a.id = s.akun_id LEFT JOIN guru g ON g.id = a.guru_id
        WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(6) AND a.aktif = TRUE
    `, tokenHash[:]).Scan(&a.ID, &a.GuruID, &a.GuruCode, &a.Username, &a.UsernameAwal, &a.Nama, &a.Admin, &a.Superadmin, &a.SessionRemainingMS)
	return a, err
}

func InsertSession(ctx context.Context, db *sql.DB, hash [32]byte, accountID uint64, passwordHash []byte, expiresAt time.Time) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	// Serialize session creation with password changes after authentication finishes.
	var id uint64
	if err := tx.QueryRowContext(ctx, `SELECT id FROM akun
		WHERE id = ? AND aktif = TRUE AND password_hash = ?
		AND (password_sementara_sampai IS NULL OR password_sementara_sampai > UTC_TIMESTAMP(6)) FOR UPDATE`,
		accountID, passwordHash).Scan(&id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO sesi (token_hash, akun_id, expires_at)
		SELECT ?, id, LEAST(TIMESTAMP(?), COALESCE(password_sementara_sampai, TIMESTAMP(?))) FROM akun WHERE id = ?`,
		hash[:], expiresAt, expiresAt, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO aktivitas_akun_admin (akun_id,aktivitas,waktu) SELECT id,'masuk',UTC_TIMESTAMP(6) FROM akun WHERE id=? AND is_admin=TRUE`, id); err != nil {
		return err
	}
	return tx.Commit()
}

func DeleteSession(ctx context.Context, db *sql.DB, hash [32]byte) error {
	_, err := db.ExecContext(ctx, "DELETE FROM sesi WHERE token_hash = ?", hash[:])
	return err
}

func WaliAssignments(ctx context.Context, db *sql.DB, guruID int64) ([]WaliAssignment, error) {
	rows, err := db.QueryContext(ctx, `
        SELECT pw.rombel_id, pw.periode_id, r.kode
        FROM penugasan_wali pw JOIN rombel r ON r.id = pw.rombel_id
        WHERE pw.guru_id = ? ORDER BY pw.periode_id DESC, pw.rombel_id
    `, guruID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	assignments := []WaliAssignment{}
	for rows.Next() {
		var assignment WaliAssignment
		if err := rows.Scan(&assignment.RombelID, &assignment.PeriodeID, &assignment.Kode); err != nil {
			return nil, err
		}
		assignments = append(assignments, assignment)
	}
	return assignments, rows.Err()
}
