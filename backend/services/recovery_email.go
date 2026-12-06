package services

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"database/sql"
	"errors"
	"fmt"
	"math/big"
	"net/mail"
	"strings"
	"time"
)

const recoveryEmailLife = 5 * time.Minute

type RecoveryMailer interface {
	SendCode(context.Context, string, string, string) error
}

func RecoveryEmailAddress(value string) (string, bool) {
	value = strings.TrimSpace(value)
	address, err := mail.ParseAddress(value)
	return value, err == nil && address.Address == value && len(value) <= 254 && !strings.ContainsAny(value, "\r\n")
}

func (r *Recovery) BeginEmailVerification(ctx context.Context, id uint64, password, totp, address string) error {
	if !r.EmailAvailable() {
		return ErrRecoveryUnavailable
	}
	if err := r.checkPassword(ctx, id, password); err != nil {
		return err
	}
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	account, err := recoveryRecord(ctx, tx, id)
	if err != nil {
		return err
	}
	now := time.Now()
	step, err := r.verifyAuthenticator(account, totp, now)
	if err != nil {
		return err
	}
	code, err := r.issueEmailCode(ctx, tx, id, "verifikasi", address, now)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE pemulihan_akun SET langkah_terakhir = ? WHERE akun_id = ?", step, id); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return r.mail.SendCode(ctx, address, "Verifikasi email RADISTES", code)
}

func (r *Recovery) ConfirmEmail(ctx context.Context, id uint64, code string) error {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := recoveryRecord(ctx, tx, id); err != nil {
		return err
	}
	address, valid, err := r.checkEmailCode(ctx, tx, id, "verifikasi", code, time.Now())
	if err != nil {
		return err
	}
	if !valid {
		if err := tx.Commit(); err != nil {
			return err
		}
		return ErrRecoveryProof
	}
	if _, err := tx.ExecContext(ctx, "UPDATE pemulihan_akun SET email = ? WHERE akun_id = ?", address, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM kode_email_pemulihan WHERE akun_id = ?", id); err != nil {
		return err
	}
	return tx.Commit()
}

func (r *Recovery) SendResetEmail(ctx context.Context, username string) error {
	if !r.EmailAvailable() {
		return ErrRecoveryUnavailable
	}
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
	if err != nil || account.email == "" {
		return err
	}
	code, err := r.issueEmailCode(ctx, tx, id, "reset", account.email, time.Now())
	if err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return r.mail.SendCode(ctx, account.email, "Pemulihan password RADISTES", code)
}

func (r *Recovery) issueEmailCode(ctx context.Context, tx *sql.Tx, id uint64, purpose, address string, now time.Time) (string, error) {
	var sent, window int64
	var count int
	err := tx.QueryRowContext(ctx, `SELECT dikirim_pada, awal_periode, jumlah_kirim FROM kode_email_pemulihan
		WHERE akun_id = ? AND tujuan = ? FOR UPDATE`, id, purpose).Scan(&sent, &window, &count)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return "", err
	}
	if now.Unix()-sent < 60 {
		return "", ErrRecoveryWait
	}
	if now.Unix()-window >= 3600 {
		window, count = now.Unix(), 0
	}
	if count >= 5 {
		return "", ErrRecoverySendLimit
	}
	random, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return "", err
	}
	code := fmt.Sprintf("%06d", random.Int64())
	_, err = tx.ExecContext(ctx, `INSERT INTO kode_email_pemulihan
		(akun_id, tujuan, email, hash_kode, dikirim_pada, batas_waktu, awal_periode, jumlah_kirim)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE email = VALUES(email), hash_kode = VALUES(hash_kode),
		dikirim_pada = VALUES(dikirim_pada), batas_waktu = VALUES(batas_waktu), percobaan = 0,
		awal_periode = VALUES(awal_periode), jumlah_kirim = VALUES(jumlah_kirim)`, id, purpose, address,
		r.digest("email:"+purpose, id, code), now.Unix(), now.Add(recoveryEmailLife).Unix(), window, count+1)
	return code, err
}

func (r *Recovery) checkEmailCode(ctx context.Context, tx *sql.Tx, id uint64, purpose, code string, now time.Time) (address string, valid bool, err error) {
	var hash []byte
	var expires int64
	var attempts int
	err = tx.QueryRowContext(ctx, `SELECT email, hash_kode, batas_waktu, percobaan FROM kode_email_pemulihan
		WHERE akun_id = ? AND tujuan = ? FOR UPDATE`, id, purpose).Scan(&address, &hash, &expires, &attempts)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil || now.Unix() >= expires || attempts >= 5 {
		return "", false, err
	}
	if subtle.ConstantTimeCompare(r.digest("email:"+purpose, id, code), hash) == 1 {
		return address, true, nil
	}
	_, err = tx.ExecContext(ctx, `UPDATE kode_email_pemulihan SET percobaan = percobaan + 1 WHERE akun_id = ? AND tujuan = ?`, id, purpose)
	return "", false, err
}
