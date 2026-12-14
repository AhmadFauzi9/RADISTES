package migrations

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"strings"
	"time"
)

//go:embed *.sql
var files embed.FS

func Apply(ctx context.Context, db *sql.DB) error {
	conn, err := db.Conn(ctx)
	if err != nil {
		return err
	}
	defer conn.Close()

	// MariaDB associates advisory locks with a connection, so use the same
	// connection for acquiring the lock, applying SQL, and releasing it.
	var lock sql.NullInt64
	if err := conn.QueryRowContext(ctx, "SELECT GET_LOCK(CONCAT('radister:', SHA1(DATABASE())), 10)").Scan(&lock); err != nil {
		return err
	}
	if lock.Int64 != 1 {
		return fmt.Errorf("gagal memperoleh kunci migrasi")
	}
	defer func() {
		cleanup, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_, _ = conn.ExecContext(cleanup, "SELECT RELEASE_LOCK(CONCAT('radister:', SHA1(DATABASE())))")
	}()

	if _, err := conn.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS schema_migrations (
		version VARCHAR(120) PRIMARY KEY,
		applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
	)`); err != nil {
		return err
	}

	entries, err := files.ReadDir(".")
	if err != nil {
		return err
	}
	for _, entry := range entries {
		name := entry.Name()
		var applied bool
		if err := conn.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version = ?)", name).Scan(&applied); err != nil {
			return err
		}
		if applied {
			continue
		}
		if name == "038_hapus_kode_guru.sql" {
			if err := migrateTeacherIdentity(ctx, conn); err != nil {
				return fmt.Errorf("migrasi %s: %w", name, err)
			}
		}
		body, err := files.ReadFile(name)
		if err != nil {
			return err
		}
		// SQL files use semicolon-terminated DDL statements with no embedded
		// semicolons. DDL auto-commits, so each foundation statement is rerunnable.
		for _, statement := range strings.Split(string(body), ";") {
			if statement = strings.TrimSpace(statement); statement != "" {
				if _, err := conn.ExecContext(ctx, statement); err != nil {
					return fmt.Errorf("migrasi %s: %w", name, err)
				}
			}
		}
		if name == "039_hapus_login_guru.sql" {
			if err := migrateTeacherLoginArchive(ctx, conn); err != nil {
				return fmt.Errorf("migrasi %s: %w", name, err)
			}
		}
		if _, err := conn.ExecContext(ctx, "INSERT INTO schema_migrations (version) VALUES (?)", name); err != nil {
			return err
		}
	}
	return nil
}
