package services

import (
	"context"
	"database/sql"
	"errors"
)

var ErrTeacherAssigned = errors.New("guru masih memiliki penugasan aktif")
var ErrTeacherHistory = errors.New("guru memiliki riwayat yang dilindungi")

func DeleteTeacher(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	replay, err := beginTeacherMutation(ctx, tx, operations)
	if err != nil {
		return err
	}
	if replay {
		return tx.Commit()
	}
	var existing uint64
	if err = tx.QueryRowContext(ctx, `SELECT id FROM guru WHERE id=? FOR UPDATE`, id).Scan(&existing); err != nil {
		return err
	}
	var used bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE guru_id=?) OR EXISTS(SELECT 1 FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=TRUE)`, id, id).Scan(&used); err != nil {
		return err
	}
	if used {
		return ErrTeacherAssigned
	}
	var history bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_guru_mapel p WHERE p.guru_id=? AND (EXISTS(SELECT 1 FROM draft_penilaian d WHERE d.penugasan_id=p.id) OR EXISTS(SELECT 1 FROM draft_nilai d WHERE d.penugasan_id=p.id) OR EXISTS(SELECT 1 FROM setoran_nilai s WHERE s.penugasan_id=p.id))) OR EXISTS(SELECT 1 FROM pengaturan_raport_wali WHERE guru_id=?) OR EXISTS(SELECT 1 FROM pengaturan_wali_permanen WHERE guru_id=?)`, id, id, id).Scan(&history); err != nil {
		return err
	}
	if history {
		return ErrTeacherHistory
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=FALSE`, id); err != nil {
		return err
	}
	for _, query := range []string{`DELETE FROM akun WHERE guru_id=? AND is_admin=FALSE`, `DELETE FROM kontak_guru WHERE guru_id=?`, `DELETE FROM guru WHERE id=?`} {
		if _, err = tx.ExecContext(ctx, query, id); err != nil {
			return err
		}
	}
	return finishTeacherMutation(ctx, tx, operations)
}
