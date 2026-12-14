package models

import (
	"context"
	"database/sql"
)

func SetTeacherTemporaryPassword(ctx context.Context, db *sql.DB, code string, salt, hash, encrypted []byte) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var id uint64
	err = tx.QueryRowContext(ctx, `SELECT a.id FROM akun a JOIN guru g ON g.id = a.guru_id
		WHERE CAST(g.id AS CHAR) = ? AND a.aktif = TRUE AND a.is_admin = FALSE FOR UPDATE`, code).Scan(&id)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE akun SET salt = ?, password_hash = ?, password_sementara_sampai = NULL, password_guru_terenkripsi = ? WHERE id = ?`, salt, hash, encrypted, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM sesi WHERE akun_id = ?`, id); err != nil {
		return err
	}
	return tx.Commit()
}
