package services

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"net/url"
	"time"

	"radistes/backend/models"
	"radistes/backend/third_party/mysql"
)

var (
	ErrRecoveryProof       = errors.New("Kode atau data pemulihan tidak cocok atau sudah kedaluwarsa.")
	ErrRecoveryEnrolled    = errors.New("Authenticator sudah aktif.")
	ErrRecoveryUnavailable = errors.New("Pemulihan akun belum dikonfigurasi.")
	ErrRecoveryWait        = errors.New("Tunggu satu menit sebelum meminta kode baru.")
	ErrRecoverySendLimit   = errors.New("Batas pengiriman kode telah tercapai. Coba lagi nanti.")
)

type Recovery struct {
	db   *sql.DB
	key  []byte
	mail RecoveryMailer
}

func NewRecovery(db *sql.DB, key string, mail RecoveryMailer) *Recovery {
	decoded, err := base64.RawURLEncoding.DecodeString(key)
	if err != nil || len(decoded) != 32 {
		decoded = nil
	}
	return &Recovery{db: db, key: decoded, mail: mail}
}

func (r *Recovery) Available() bool      { return len(r.key) == 32 }
func (r *Recovery) EmailAvailable() bool { return r.Available() && r.mail != nil }

type RecoveryStatus struct {
	Enabled        bool   `json:"tersedia"`
	Authenticator  bool   `json:"authenticator_aktif"`
	Backup         bool   `json:"kode_cadangan_aktif"`
	EmailAvailable bool   `json:"email_tersedia"`
	Email          string `json:"email_terverifikasi,omitempty"`
}

func (r *Recovery) Status(ctx context.Context, account uint64) (RecoveryStatus, error) {
	status := RecoveryStatus{Enabled: r.Available(), EmailAvailable: r.EmailAvailable()}
	err := r.db.QueryRowContext(ctx, `SELECT hash_kode_cadangan IS NOT NULL, COALESCE(email, '')
		FROM pemulihan_akun WHERE akun_id = ?`, account).Scan(&status.Backup, &status.Email)
	if errors.Is(err, sql.ErrNoRows) {
		return status, nil
	}
	status.Authenticator = err == nil
	return status, err
}

type AuthenticatorSetup struct {
	Secret string `json:"kunci"`
	URI    string `json:"uri"`
	Ticket string `json:"tiket"`
}

func enrollmentScope(id uint64, session [32]byte) string {
	return fmt.Sprintf("enroll:%d:%x", id, session)
}

func authenticatorScope(id uint64) string { return fmt.Sprintf("totp:%d", id) }

func (r *Recovery) StartAuthenticator(ctx context.Context, a models.Account, session [32]byte, password string) (AuthenticatorSetup, error) {
	if err := r.checkPassword(ctx, a.ID, password); err != nil {
		return AuthenticatorSetup{}, err
	}
	status, err := r.Status(ctx, a.ID)
	if err != nil {
		return AuthenticatorSetup{}, err
	}
	if status.Authenticator {
		return AuthenticatorSetup{}, ErrRecoveryEnrolled
	}
	return r.makeAuthenticatorSetup(a.Username, enrollmentScope(a.ID, session))
}

func (r *Recovery) makeAuthenticatorSetup(username, scope string) (AuthenticatorSetup, error) {
	var setup [28]byte
	rand.Read(setup[8:])
	binary.BigEndian.PutUint64(setup[:8], uint64(time.Now().Add(10*time.Minute).Unix()))
	ticket, err := r.seal(scope, setup[:])
	if err != nil {
		return AuthenticatorSetup{}, err
	}
	secret := recoveryBase32.EncodeToString(setup[8:])
	query := url.Values{"secret": {secret}, "issuer": {"RADISTES"}, "period": {"30"}, "digits": {"6"}, "algorithm": {"SHA1"}}
	uri := url.URL{Scheme: "otpauth", Host: "totp", Path: "/RADISTES:" + username, RawQuery: query.Encode()}
	return AuthenticatorSetup{Secret: secret, URI: uri.String(), Ticket: base64.RawURLEncoding.EncodeToString(ticket)}, nil
}

func (r *Recovery) readAuthenticatorSetup(scope, ticket, totp string) ([]byte, int64, error) {
	ciphertext, err := base64.RawURLEncoding.DecodeString(ticket)
	if err != nil {
		return nil, 0, ErrRecoveryProof
	}
	setup, err := r.open(scope, ciphertext)
	now := time.Now()
	if err != nil || len(setup) != 28 || now.Unix() >= int64(binary.BigEndian.Uint64(setup[:8])) {
		return nil, 0, ErrRecoveryProof
	}
	step, ok := matchingStep(setup[8:], totp, now, -1)
	if !ok {
		return nil, 0, ErrRecoveryProof
	}
	return setup[8:], step, nil
}

func (r *Recovery) ConfirmAuthenticator(ctx context.Context, id uint64, session [32]byte, ticket, totp string) (string, error) {
	newSecret, step, err := r.readAuthenticatorSetup(enrollmentScope(id, session), ticket, totp)
	if err != nil {
		return "", err
	}
	secret, err := r.seal(authenticatorScope(id), newSecret)
	if err != nil {
		return "", err
	}
	backup := backupCode()
	result, err := r.db.ExecContext(ctx, `INSERT INTO pemulihan_akun (akun_id, totp_terenkripsi, langkah_terakhir, hash_kode_cadangan)
		SELECT a.id, ?, ?, ? FROM akun a WHERE a.id = ? AND a.aktif = TRUE AND a.is_admin = TRUE AND EXISTS (
			SELECT 1 FROM sesi s WHERE s.akun_id = a.id AND s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(6)
		)`, secret, step, r.digest("backup", id, normalizeBackup(backup)), id, session[:])
	var dbError *mysql.MySQLError
	if errors.As(err, &dbError) && dbError.Number == 1062 {
		return "", ErrRecoveryEnrolled
	}
	if err != nil {
		return "", err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return "", err
	}
	if count == 0 {
		return "", ErrRecoveryProof
	}
	return backup, nil
}

func (r *Recovery) checkPassword(ctx context.Context, id uint64, password string) error {
	if password == "" || len(password) > 1024 {
		return ErrRecoveryProof
	}
	salt, expected, err := models.AccountPassword(ctx, r.db, id)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrRecoveryProof
	}
	if err != nil {
		return err
	}
	actual, err := PasswordHash(password, salt)
	if err != nil {
		return err
	}
	if subtle.ConstantTimeCompare(actual, expected) != 1 {
		return ErrRecoveryProof
	}
	return nil
}

type recoveryAccount struct {
	id       uint64
	secret   []byte
	lastStep int64
	backup   []byte
	email    string
}

func recoveryTarget(ctx context.Context, tx *sql.Tx, username string) (uint64, error) {
	var id uint64
	err := tx.QueryRowContext(ctx, `SELECT id FROM akun WHERE username = ? AND is_admin = TRUE AND aktif = TRUE FOR UPDATE`, username).Scan(&id)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrRecoveryProof
	}
	return id, err
}

func recoveryRecord(ctx context.Context, tx *sql.Tx, id uint64) (recoveryAccount, error) {
	account := recoveryAccount{id: id}
	err := tx.QueryRowContext(ctx, `SELECT totp_terenkripsi, langkah_terakhir, hash_kode_cadangan, COALESCE(email, '')
		FROM pemulihan_akun WHERE akun_id = ? FOR UPDATE`, id).Scan(&account.secret, &account.lastStep, &account.backup, &account.email)
	if errors.Is(err, sql.ErrNoRows) {
		err = ErrRecoveryProof
	}
	return account, err
}

func (r *Recovery) verifyAuthenticator(account recoveryAccount, code string, now time.Time) (int64, error) {
	secret, err := r.open(authenticatorScope(account.id), account.secret)
	if err != nil {
		return 0, fmt.Errorf("buka kunci Authenticator: %w", err)
	}
	step, ok := matchingStep(secret, code, now, account.lastStep)
	if !ok {
		return 0, ErrRecoveryProof
	}
	return step, nil
}

func (r *Recovery) Reset(ctx context.Context, username, method, totp, code, password string) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	id, err := recoveryTarget(ctx, tx, username)
	if err != nil {
		return err
	}
	account, err := recoveryRecord(ctx, tx, id)
	if err != nil {
		return err
	}
	now := time.Now()
	step, err := r.verifyAuthenticator(account, totp, now)
	if err != nil {
		return err
	}
	if method == "email" {
		email, valid, err := r.checkEmailCode(ctx, tx, id, "reset", code, now)
		if err != nil {
			return err
		}
		if !valid || email != account.email {
			if err := tx.Commit(); err != nil {
				return err
			}
			return ErrRecoveryProof
		}
	} else if subtle.ConstantTimeCompare(r.digest("backup", id, normalizeBackup(code)), account.backup) != 1 {
		return ErrRecoveryProof
	}
	if method != "email" {
		account.backup = nil
	}
	if _, err := tx.ExecContext(ctx, `UPDATE pemulihan_akun SET langkah_terakhir = ?, hash_kode_cadangan = ? WHERE akun_id = ?`, step, account.backup, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM kode_email_pemulihan WHERE akun_id = ?", id); err != nil {
		return err
	}
	if err := finishRecovery(ctx, tx, id, method, password); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *Recovery) RenewBackup(ctx context.Context, id uint64, password, totp string) (string, error) {
	if err := r.checkPassword(ctx, id, password); err != nil {
		return "", err
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	account, err := recoveryRecord(ctx, tx, id)
	if err != nil {
		return "", err
	}
	step, err := r.verifyAuthenticator(account, totp, time.Now())
	if err != nil {
		return "", err
	}
	code := backupCode()
	if _, err := tx.ExecContext(ctx, "UPDATE pemulihan_akun SET langkah_terakhir = ?, hash_kode_cadangan = ? WHERE akun_id = ?", step, r.digest("backup", id, normalizeBackup(code)), id); err != nil {
		return "", err
	}
	return code, tx.Commit()
}

func ResetAdminLocally(ctx context.Context, db *sql.DB, username, password string) error {
	if err := ValidateNewPassword(password); err != nil {
		return err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	id, err := recoveryTarget(ctx, tx, username)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM pemulihan_akun WHERE akun_id = ?", id); err != nil {
		return err
	}
	if err := finishRecovery(ctx, tx, id, "terminal", password); err != nil {
		return err
	}
	return tx.Commit()
}

func finishRecovery(ctx context.Context, tx *sql.Tx, id uint64, method, password string) error {
	var salt [16]byte
	rand.Read(salt[:])
	hash, err := PasswordHash(password, salt[:])
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE akun SET salt = ?, password_hash = ? WHERE id = ?", salt[:], hash, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM sesi WHERE akun_id = ?", id); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO riwayat_pemulihan_akun (akun_id, metode, waktu) VALUES (?, ?, UTC_TIMESTAMP())", id, method)
	return err
}
