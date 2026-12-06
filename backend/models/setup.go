package models

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

var ErrAdminExists = errors.New("Admin sudah tersedia")

func AdminExists(ctx context.Context, q interface {
	QueryRowContext(context.Context, string, ...any) *sql.Row
}) (bool, error) {
	var exists bool
	err := q.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM akun WHERE is_admin = TRUE)").Scan(&exists)
	return exists, err
}

func InsertFirstAdmin(ctx context.Context, db *sql.DB, name, username string, salt, passwordHash []byte) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	const nameExpr = "CONCAT('radistes-admin:', SHA1(DATABASE()))"
	var locked sql.NullInt64
	if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK("+nameExpr+", 5)").Scan(&locked); err != nil {
		return err
	}
	if locked.Int64 != 1 {
		return errors.New("kunci setup sedang dipakai")
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_, _ = conn.ExecContext(cleanup, "SELECT RELEASE_LOCK("+nameExpr+")")
	}()

	exists, err := AdminExists(ctx, conn)
	if err != nil {
		return err
	}
	if exists {
		return ErrAdminExists
	}

	_, err = conn.ExecContext(ctx, `INSERT INTO akun (username, nama, is_admin, salt, password_hash)
		VALUES (?, ?, TRUE, ?, ?)`, username, name, salt, passwordHash)
	return err
}
