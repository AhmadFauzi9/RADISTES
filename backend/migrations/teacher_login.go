package migrations

import (
	"context"
	"database/sql"
	"strings"
)

// Publisher snapshots outlive the login. Older databases use generated FK names.
func migrateTeacherLoginArchive(ctx context.Context, conn *sql.Conn) error {
	var nullable string
	if err := conn.QueryRowContext(ctx, `SELECT IS_NULLABLE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='raport_penerbitan' AND COLUMN_NAME='diterbitkan_oleh'`).Scan(&nullable); err != nil {
		return err
	}
	rows, err := conn.QueryContext(ctx, `SELECT k.CONSTRAINT_NAME,r.DELETE_RULE FROM information_schema.KEY_COLUMN_USAGE k JOIN information_schema.REFERENTIAL_CONSTRAINTS r ON r.CONSTRAINT_SCHEMA=k.CONSTRAINT_SCHEMA AND r.CONSTRAINT_NAME=k.CONSTRAINT_NAME AND r.TABLE_NAME=k.TABLE_NAME WHERE k.TABLE_SCHEMA=DATABASE() AND k.TABLE_NAME='raport_penerbitan' AND k.COLUMN_NAME='diterbitkan_oleh' AND k.REFERENCED_TABLE_NAME='akun'`)
	if err != nil {
		return err
	}
	var constraints []string
	ready := false
	for rows.Next() {
		var name, rule string
		if err = rows.Scan(&name, &rule); err != nil {
			rows.Close()
			return err
		}
		constraints = append(constraints, name)
		ready = nullable == "YES" && rule == "SET NULL"
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if ready {
		return nil
	}
	for _, name := range constraints {
		if _, err = conn.ExecContext(ctx, "ALTER TABLE raport_penerbitan DROP FOREIGN KEY `"+strings.ReplaceAll(name, "`", "``")+"`"); err != nil {
			return err
		}
	}
	if _, err = conn.ExecContext(ctx, `ALTER TABLE raport_penerbitan MODIFY diterbitkan_oleh BIGINT UNSIGNED NULL`); err != nil {
		return err
	}
	_, err = conn.ExecContext(ctx, `ALTER TABLE raport_penerbitan ADD CONSTRAINT fk_raport_penerbit_akun FOREIGN KEY(diterbitkan_oleh) REFERENCES akun(id) ON DELETE SET NULL`)
	return err
}
