package services

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"errors"
	"fmt"
	"time"
	"unicode/utf8"

	"radistes/backend/helper"
	"radistes/backend/models"
)

const SessionAge = 8 * time.Hour
const tokenSize = 32

var ErrInvalidCredentials = errors.New("username atau password salah")

func PasswordHash(password string, salt []byte) ([]byte, error) {
	return pbkdf2.Key(sha256.New, password, salt, 600_000, 32)
}

func ValidateNewPassword(password string) error {
	if utf8.RuneCountInString(password) < 8 {
		return errors.New("Password minimal 8 karakter.")
	}
	if len(password) > 1024 {
		return errors.New("Gunakan password yang lebih pendek.")
	}
	return nil
}

func Login(ctx context.Context, db *sql.DB, username, password string) (string, time.Time, error) {
	accountID, salt, expected, err := models.LoginCredentials(ctx, db, username)
	found := err == nil
	if errors.Is(err, sql.ErrNoRows) {
		salt, expected = make([]byte, 16), make([]byte, 32)
	} else if err != nil {
		return "", time.Time{}, fmt.Errorf("baca akun: %w", err)
	}
	actual, err := PasswordHash(password, salt)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("periksa password: %w", err)
	}
	if subtle.ConstantTimeCompare(actual, expected) != 1 || !found {
		return "", time.Time{}, ErrInvalidCredentials
	}

	var random [tokenSize]byte
	rand.Read(random[:])
	token := base64.RawURLEncoding.EncodeToString(random[:])
	expiresAt := time.Now().Add(SessionAge).UTC()
	if err := models.InsertSession(ctx, db, sha256.Sum256([]byte(token)), accountID, expected, expiresAt); errors.Is(err, sql.ErrNoRows) {
		return "", time.Time{}, ErrInvalidCredentials
	} else if err != nil {
		return "", time.Time{}, fmt.Errorf("buat sesi: %w", err)
	}
	return token, expiresAt, nil
}

func ChangePassword(ctx context.Context, db *sql.DB, id uint64, session [32]byte, current, next string, teacherCode ...string) error {
	salt, expected, err := models.AccountPassword(ctx, db, id)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrInvalidCredentials
	}
	if err != nil {
		return err
	}
	actual, err := PasswordHash(current, salt)
	if err != nil {
		return err
	}
	if subtle.ConstantTimeCompare(actual, expected) != 1 {
		return ErrInvalidCredentials
	}

	var newSalt [16]byte
	rand.Read(newSalt[:])
	newHash, err := PasswordHash(next, newSalt[:])
	if err != nil {
		return err
	}
	var encrypted []byte
	if len(teacherCode) > 0 && teacherCode[0] != "" {
		encrypted, err = helper.EncryptTeacherPassword(teacherCode[0], next)
		if err != nil {
			return err
		}
	}
	if err := models.UpdateAccountPassword(ctx, db, id, session, expected, newSalt[:], newHash, encrypted); errors.Is(err, sql.ErrNoRows) {
		return ErrInvalidCredentials
	} else {
		return err
	}
}

func SessionHash(token string) ([32]byte, bool) {
	if len(token) != base64.RawURLEncoding.EncodedLen(tokenSize) {
		return [32]byte{}, false
	}
	return sha256.Sum256([]byte(token)), true
}
