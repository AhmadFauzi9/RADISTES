package services

import (
	"context"
	"database/sql"
	"errors"

	"radistes/backend/models"
)

// DeleteReportArchiveStudent removes PDF records, while retaining publication
// metadata and the original shared snapshot for the other students.
// allVersions applies to all existing publications for this student.
func DeleteReportArchiveStudent(ctx context.Context, db *sql.DB, actor models.Account, publicationID, studentID uint64, allVersions bool) (int64, error) {
	if actor.ID == 0 || publicationID == 0 || studentID == 0 {
		return 0, ErrGradeForbidden
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var admin, active bool
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, actor.ID).Scan(&admin, &active); errors.Is(err, sql.ErrNoRows) {
		return 0, ErrGradeForbidden
	}
	if err != nil {
		return 0, err
	}
	if !admin || !active {
		return 0, ErrGradeForbidden
	}

	// Lock the selected row first; an absent or already-deleted selection does
	// not authorize a broad deletion by student ID.
	var id uint64
	if err = tx.QueryRowContext(ctx, `SELECT siswa_id FROM raport_penerbitan_siswa WHERE penerbitan_id=? AND siswa_id=? FOR UPDATE`, publicationID, studentID).Scan(&id); err != nil {
		return 0, err
	}
	var result sql.Result
	if allVersions {
		if _, err = tx.ExecContext(ctx, `DELETE FROM raport_penerbitan_pdf_bagian WHERE siswa_id=?`, studentID); err != nil {
			return 0, err
		}
		result, err = tx.ExecContext(ctx, `DELETE FROM raport_penerbitan_siswa WHERE siswa_id=?`, studentID)
	} else {
		if _, err = tx.ExecContext(ctx, `DELETE FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=?`, publicationID, studentID); err != nil {
			return 0, err
		}
		result, err = tx.ExecContext(ctx, `DELETE FROM raport_penerbitan_siswa WHERE penerbitan_id=? AND siswa_id=?`, publicationID, studentID)
	}
	if err != nil {
		return 0, err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return 0, err
	}
	if count < 1 {
		return 0, sql.ErrNoRows
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return count, nil
}
