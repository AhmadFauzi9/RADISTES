package seed

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"radister/backend/services"
	"time"
)

// Superadmin seeds one dedicated account without promoting or resetting Admins.
func Superadmin(ctx context.Context, db *sql.DB, name, username, password string) (bool, error) {
	var exists bool
	if err := db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM akun WHERE is_superadmin=TRUE)`).Scan(&exists); err != nil {
		return false, err
	}
	if exists {
		return false, nil
	}
	if password == "" {
		return false, errors.New("Atur RADISTER_SUPERADMIN_PASSWORD untuk membuat akun Superadmin pertama")
	}
	normalized, ok := services.NormalizeUsername(username)
	if !ok {
		return false, errors.New("Username seed Superadmin tidak valid")
	}
	if _, err := services.NewFirstAdmin(name, normalized, password); err != nil {
		return false, err
	}
	var salt [16]byte
	if _, err := rand.Read(salt[:]); err != nil {
		return false, err
	}
	hash, err := services.PasswordHash(password, salt[:])
	if err != nil {
		return false, err
	}
	conn, err := db.Conn(ctx)
	if err != nil {
		return false, err
	}
	defer conn.Close()
	var locked int
	if err = conn.QueryRowContext(ctx, `SELECT GET_LOCK(CONCAT('radister-superadmin:',SHA1(DATABASE())),10)`).Scan(&locked); err != nil {
		return false, err
	}
	if locked != 1 {
		return false, errors.New("Seed Superadmin sedang diproses")
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		conn.ExecContext(cleanup, `SELECT RELEASE_LOCK(CONCAT('radister-superadmin:',SHA1(DATABASE())))`)
	}()
	if err = conn.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM akun WHERE is_superadmin=TRUE)`).Scan(&exists); err != nil {
		return false, err
	}
	if exists {
		return false, nil
	}
	var taken bool
	if err = conn.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM akun WHERE username=?)`, normalized).Scan(&taken); err != nil {
		return false, err
	}
	if taken {
		return false, errors.New("Username seed Superadmin sudah dipakai akun lain. Atur RADISTER_SUPERADMIN_USERNAME; akun lama tidak diubah.")
	}
	_, err = conn.ExecContext(ctx, `INSERT INTO akun(username,nama,is_admin,is_superadmin,salt,password_hash) VALUES(?,?,TRUE,TRUE,?,?)`, normalized, name, salt[:], hash)
	return err == nil, err
}
