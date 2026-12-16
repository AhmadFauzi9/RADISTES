package services

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"unicode/utf8"

	"radister/backend/helper"
)

var ErrTeacherAssigned = errors.New("guru masih memiliki penugasan aktif")
var ErrTeacherHistory = errors.New("guru memiliki riwayat yang dilindungi")

func NormalizeTeacherDeletionNote(note string) (string, error) {
	note = strings.TrimSpace(note)
	if note == "" {
		return "", studentInputError("Catatan penghapusan akun guru wajib diisi.")
	}
	if utf8.RuneCountInString(note) > 1000 {
		return "", studentInputError("Catatan penghapusan maksimal 1.000 karakter.")
	}
	return note, nil
}

func DeactivateTeacherWithNote(ctx context.Context, db *sql.DB, id uint64, note string, operations ...*IdempotentOperation) error {
	normalized, err := NormalizeTeacherDeletionNote(note)
	if err != nil {
		return err
	}
	return deactivateTeacherAndAssignments(ctx, db, id, normalized, operations...)
}

func DeleteInactiveTeacherLoginWithNote(ctx context.Context, db *sql.DB, id uint64, note string, operations ...*IdempotentOperation) error {
	normalized, err := NormalizeTeacherDeletionNote(note)
	if err != nil {
		return err
	}
	return deleteInactiveTeacherLogin(ctx, db, id, normalized, operations...)
}

func requireTeacherDeletionSuperadmin(ctx context.Context, tx *sql.Tx, operations []*IdempotentOperation) error {
	if len(operations) == 0 || operations[0] == nil {
		return ErrGradeForbidden
	}
	var allowed bool
	err := tx.QueryRowContext(ctx, `SELECT is_admin AND is_superadmin AND aktif FROM akun WHERE id=? FOR UPDATE`, operations[0].AccountID).Scan(&allowed)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrGradeForbidden
	}
	if err != nil {
		return err
	}
	if !allowed {
		return ErrGradeForbidden
	}
	return nil
}

// Reactivation keeps the username and issues a new persistent six-character
// password. Replaying the operation does not rotate the password again.
func ActivateTeacherAccount(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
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
	var accountID uint64
	var active bool
	var encrypted []byte
	if err = tx.QueryRowContext(ctx, `SELECT a.id,a.aktif,a.password_guru_terenkripsi FROM akun a JOIN guru g ON g.id=a.guru_id WHERE a.guru_id=? AND a.is_admin=FALSE AND g.akun_dihapus_pada IS NULL FOR UPDATE`, id).Scan(&accountID, &active, &encrypted); err != nil {
		return err
	}
	if !active || len(encrypted) == 0 {
		password, e := NewWaliTemporaryPassword()
		if e != nil {
			return e
		}
		var salt [16]byte
		if _, err = rand.Read(salt[:]); err != nil {
			return err
		}
		hash, e := PasswordHash(password, salt[:])
		if e != nil {
			return e
		}
		encrypted, e = helper.EncryptTeacherPassword(strconv.FormatUint(id, 10), password)
		if e != nil {
			return e
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM sesi WHERE akun_id=?`, accountID); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `UPDATE akun SET aktif=TRUE,salt=?,password_hash=?,password_guru_terenkripsi=?,password_sementara_sampai=NULL WHERE id=?`, salt[:], hash, encrypted, accountID); err != nil {
			return err
		}
	}
	return finishTeacherMutation(ctx, tx, operations)
}

// DeleteInactiveTeacherLogin removes only login credentials and sessions.
// Teacher identities, assignments, grades and publication snapshots remain.
func DeleteInactiveTeacherLogin(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
	return deleteInactiveTeacherLogin(ctx, db, id, "", operations...)
}

func deleteInactiveTeacherLogin(ctx context.Context, db *sql.DB, id uint64, note string, operations ...*IdempotentOperation) error {
	if len(operations) == 0 || operations[0] == nil {
		return ErrGradeForbidden
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireTeacherDeletionSuperadmin(ctx, tx, operations); err != nil {
		return err
	}
	replay, err := beginTeacherMutation(ctx, tx, operations)
	if err != nil {
		return err
	}
	if replay {
		return tx.Commit()
	}
	var teacher uint64
	if err = tx.QueryRowContext(ctx, `SELECT id FROM guru WHERE id=? AND akun_dihapus_pada IS NULL FOR UPDATE`, id).Scan(&teacher); err != nil {
		return err
	}
	var account uint64
	var active bool
	if err = tx.QueryRowContext(ctx, `SELECT id,aktif FROM akun WHERE guru_id=? AND is_admin=FALSE FOR UPDATE`, id).Scan(&account, &active); err != nil {
		return err
	}
	if active {
		return studentInputError("Akun guru masih aktif. Nonaktifkan terlebih dahulu sebelum menghapus permanen.")
	}
	// Preserve the publisher name even for legacy publications without a snapshot.
	if _, err = tx.ExecContext(ctx, `INSERT IGNORE INTO raport_penerbitan_pelaku(penerbitan_id,nama,guru_id) SELECT p.id,a.nama,a.guru_id FROM raport_penerbitan p JOIN akun a ON a.id=p.diterbitkan_oleh WHERE a.id=?`, account); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `UPDATE guru SET akun_dihapus_pada=UTC_TIMESTAMP(6),catatan_penghapusan=CASE WHEN ?='' THEN catatan_penghapusan ELSE ? END WHERE id=?`, note, note, id); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM akun WHERE id=? AND aktif=FALSE AND is_admin=FALSE`, account); err != nil {
		return err
	}
	return finishTeacherMutation(ctx, tx, operations)
}

func DeleteTeacher(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
	return deleteTeacher(ctx, db, id, false, operations...)
}

func DeleteTeacherAndAssignments(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
	return DeactivateTeacherAndAssignments(ctx, db, id, operations...)
}

// DeactivateTeacherAndAssignments revokes login access and ends active
// assignments while preserving the teacher identity and all academic history.
// A teacher row must remain addressable because grades, archives and identity
// merges can refer to it long after the account is no longer used.
func DeactivateTeacherAndAssignments(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
	return deactivateTeacherAndAssignments(ctx, db, id, "", operations...)
}

func deactivateTeacherAndAssignments(ctx context.Context, db *sql.DB, id uint64, note string, operations ...*IdempotentOperation) error {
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
	var exists bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM guru WHERE id=?)`, id).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return sql.ErrNoRows
	}
	if _, err = tx.ExecContext(ctx, `UPDATE guru SET catatan_penghapusan=CASE WHEN ?='' THEN catatan_penghapusan ELSE ? END WHERE id=?`, note, note, id); err != nil {
		return err
	}
	var accountID uint64
	err = tx.QueryRowContext(ctx, `SELECT id FROM akun WHERE guru_id=? AND is_admin=FALSE FOR UPDATE`, id).Scan(&accountID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	// Do not delete wali history from the identity tables. The current
	// assignment can be replaced by Admin; the inactive account cannot use it.
	if _, err = tx.ExecContext(ctx, `UPDATE penugasan_guru_mapel SET aktif=FALSE WHERE guru_id=? AND aktif=TRUE`, id); err != nil {
		return err
	}
	if accountID != 0 {
		if _, err = tx.ExecContext(ctx, `DELETE FROM sesi WHERE akun_id=?`, accountID); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `UPDATE akun SET aktif=FALSE, password_hash=UNHEX(SHA2(UUID(),256)), salt=UNHEX(SUBSTRING(SHA2(UUID(),256),1,32)), password_sementara_sampai=NULL, password_guru_terenkripsi=NULL WHERE id=?`, accountID); err != nil {
			return err
		}
	}
	return finishTeacherMutation(ctx, tx, operations)
}

func deleteTeacher(ctx context.Context, db *sql.DB, id uint64, includeAssignments bool, operations ...*IdempotentOperation) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = requireTeacherDeletionSuperadmin(ctx, tx, operations); err != nil {
		return err
	}
	replay, err := beginTeacherMutation(ctx, tx, operations)
	if err != nil {
		return err
	}
	if replay {
		return tx.Commit()
	}
	var existing uint64
	if err = tx.QueryRowContext(ctx, `SELECT id FROM guru WHERE id=? AND akun_dihapus_pada IS NULL FOR UPDATE`, id).Scan(&existing); err != nil {
		return err
	}
	var used bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE guru_id=?) OR EXISTS(SELECT 1 FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=TRUE)`, id, id).Scan(&used); err != nil {
		return err
	}
	if used && !includeAssignments {
		return ErrTeacherAssigned
	}
	var history bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_guru_mapel p WHERE p.guru_id=? AND (EXISTS(SELECT 1 FROM draft_penilaian d WHERE d.penugasan_id=p.id) OR EXISTS(SELECT 1 FROM draft_nilai d WHERE d.penugasan_id=p.id) OR EXISTS(SELECT 1 FROM setoran_nilai s WHERE s.penugasan_id=p.id))) OR EXISTS(SELECT 1 FROM pengaturan_raport_wali WHERE guru_id=?) OR EXISTS(SELECT 1 FROM pengaturan_wali_permanen WHERE guru_id=?)`, id, id, id).Scan(&history); err != nil {
		return err
	}
	if history {
		return ErrTeacherHistory
	}
	if includeAssignments {
		var protected bool
		if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM raport_penerbitan p JOIN akun a ON a.id=p.diterbitkan_oleh WHERE a.guru_id=?) OR EXISTS(SELECT 1 FROM penggabungan_identitas_guru WHERE guru_asal_id=? OR guru_tujuan_id=?)`, id, id, id).Scan(&protected); err != nil {
			return err
		}
		if protected {
			return ErrTeacherHistory
		}
		rows, e := tx.QueryContext(ctx, `SELECT periode_id,rombel_id FROM penugasan_wali WHERE guru_id=? UNION SELECT periode_id,rombel_id FROM penugasan_guru_mapel WHERE guru_id=? ORDER BY periode_id,rombel_id`, id, id)
		if e != nil {
			return e
		}
		var contexts [][2]uint64
		for rows.Next() {
			var entry [2]uint64
			if e = rows.Scan(&entry[0], &entry[1]); e != nil {
				rows.Close()
				return e
			}
			contexts = append(contexts, entry)
		}
		e = rows.Err()
		rows.Close()
		if e != nil {
			return e
		}
		for _, entry := range contexts {
			if err = ensureRosterUnlocked(ctx, tx, entry[0], entry[1]); err != nil {
				return err
			}
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM penugasan_wali WHERE guru_id=?`, id); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM penugasan_guru_mapel WHERE guru_id=?`, id); err != nil {
			return err
		}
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
