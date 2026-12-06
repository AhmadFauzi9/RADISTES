package services

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	"radistes/backend/models"
	"radistes/backend/third_party/mysql"
)

var usernamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9._-]{2,63}$`)

var ErrAdminUsernameTaken = errors.New("Username sudah digunakan.")

type FirstAdmin struct {
	name     string
	username string
	password string
}

func NormalizeUsername(value string) (string, bool) {
	username := strings.ToLower(strings.TrimSpace(value))
	return username, usernamePattern.MatchString(username)
}

func NewFirstAdmin(name, username, password string) (FirstAdmin, error) {
	name = strings.TrimSpace(name)
	username, validUsername := NormalizeUsername(username)
	if name == "" || utf8.RuneCountInString(name) > 160 || !validUsername {
		return FirstAdmin{}, errors.New("Isi nama dan username yang valid. Username 3–64 karakter, gunakan huruf, angka, titik, garis bawah, atau tanda hubung.")
	}
	if err := ValidateNewPassword(password); err != nil {
		return FirstAdmin{}, err
	}
	return FirstAdmin{name: name, username: username, password: password}, nil
}

func (admin FirstAdmin) Create(ctx context.Context, db *sql.DB) error {
	var salt [16]byte
	rand.Read(salt[:])
	hash, err := PasswordHash(admin.password, salt[:])
	if err != nil {
		return fmt.Errorf("siapkan password Admin: %w", err)
	}
	err = models.InsertFirstAdmin(ctx, db, admin.name, admin.username, salt[:], hash)
	var dbError *mysql.MySQLError
	if errors.As(err, &dbError) && dbError.Number == 1062 {
		return ErrAdminUsernameTaken
	}
	return err
}
