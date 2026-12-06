package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"radistes/backend/models"
)

func rotationScope(account recoveryAccount, session [32]byte) string {
	return fmt.Sprintf("rotate:%d:%x:%x", account.id, session, sha256.Sum256(account.secret))
}

func lockRotationAccount(ctx context.Context, tx *sql.Tx, id uint64, session [32]byte) error {
	var activeID uint64
	err := tx.QueryRowContext(ctx, `SELECT id FROM akun WHERE id = ? AND aktif = TRUE AND is_admin = TRUE
		AND EXISTS (SELECT 1 FROM sesi WHERE akun_id = ? AND token_hash = ? AND expires_at > UTC_TIMESTAMP(6))
		FOR UPDATE`, id, id, session[:]).Scan(&activeID)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrRecoveryProof
	}
	return err
}

func (r *Recovery) StartAuthenticatorRotation(ctx context.Context, a models.Account, session [32]byte, password, oldCode string) (AuthenticatorSetup, error) {
	if err := r.checkPassword(ctx, a.ID, password); err != nil {
		return AuthenticatorSetup{}, err
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return AuthenticatorSetup{}, err
	}
	defer tx.Rollback()
	if err := lockRotationAccount(ctx, tx, a.ID, session); err != nil {
		return AuthenticatorSetup{}, err
	}
	account, err := recoveryRecord(ctx, tx, a.ID)
	if err != nil {
		return AuthenticatorSetup{}, err
	}
	step, err := r.verifyAuthenticator(account, oldCode, time.Now())
	if err != nil {
		return AuthenticatorSetup{}, err
	}
	setup, err := r.makeAuthenticatorSetup(a.Username, rotationScope(account, session))
	if err != nil {
		return AuthenticatorSetup{}, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE pemulihan_akun SET langkah_terakhir = ? WHERE akun_id = ?`, step, a.ID); err != nil {
		return AuthenticatorSetup{}, err
	}
	return setup, tx.Commit()
}

func (r *Recovery) ConfirmAuthenticatorRotation(ctx context.Context, id uint64, session [32]byte, ticket, newCode string) (string, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return "", err
	}
	defer tx.Rollback()
	if err := lockRotationAccount(ctx, tx, id, session); err != nil {
		return "", err
	}
	account, err := recoveryRecord(ctx, tx, id)
	if err != nil {
		return "", err
	}
	newSecret, step, err := r.readAuthenticatorSetup(rotationScope(account, session), ticket, newCode)
	if err != nil {
		return "", err
	}
	secret, err := r.seal(authenticatorScope(id), newSecret)
	if err != nil {
		return "", err
	}
	backup := backupCode()
	if _, err := tx.ExecContext(ctx, `UPDATE pemulihan_akun SET totp_terenkripsi = ?, langkah_terakhir = ?, hash_kode_cadangan = ?
		WHERE akun_id = ?`, secret, step, r.digest("backup", id, normalizeBackup(backup)), id); err != nil {
		return "", err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM kode_email_pemulihan WHERE akun_id = ?`, id); err != nil {
		return "", err
	}
	return backup, tx.Commit()
}
