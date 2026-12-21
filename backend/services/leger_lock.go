package services

import (
	"context"
	"database/sql"
	"errors"
	"radister/backend/models"
)

var ErrLegerLocked = StudentInputError("Leger kelas terkunci; buka kunci sebelum melakukan perubahan.")

func lockRombel(ctx context.Context, tx *sql.Tx, periodID, classID uint64) error {
	var id uint64
	return tx.QueryRowContext(ctx, `SELECT r.id FROM rombel r JOIN periode_penilaian p ON p.tahun_ajaran_id=r.tahun_ajaran_id WHERE r.id=? AND p.id=? FOR UPDATE`, classID, periodID).Scan(&id)
}

func ensureRosterUnlocked(ctx context.Context, tx *sql.Tx, periodID, classID uint64) error {
	if err := lockRombel(ctx, tx, periodID, classID); err != nil {
		return err
	}
	var locked bool
	err := tx.QueryRowContext(ctx, "SELECT terkunci FROM kunci_leger WHERE periode_id=? AND rombel_id=? FOR UPDATE", periodID, classID).Scan(&locked)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if locked {
		return ErrLegerLocked
	}
	return nil
}

func SetLegerLock(ctx context.Context, db *sql.DB, account models.Account, periodID, classID uint64, locked bool) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = lockRombel(ctx, tx, periodID, classID); err != nil {
		return err
	}
	if !account.Admin {
		var assigned uint64
		err = tx.QueryRowContext(ctx, "SELECT w.guru_id FROM penugasan_wali w WHERE w.periode_id=? AND w.rombel_id=? AND w.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=w.periode_id AND w2.guru_id=w.guru_id)=1 FOR UPDATE", periodID, classID, account.GuruID).Scan(&assigned)
		if errors.Is(err, sql.ErrNoRows) {
			return studentInputError("Hanya Admin atau Wali Kelas yang bertugas dapat mengubah kunci.")
		}
		if err != nil {
			return err
		}
	}
	var wasLocked bool
	if err = tx.QueryRowContext(ctx, "SELECT terkunci FROM kunci_leger WHERE periode_id=? AND rombel_id=? FOR UPDATE", periodID, classID).Scan(&wasLocked); err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if locked {
		if err = ensureCompleteLegerGrades(ctx, tx, periodID, classID); err != nil {
			return err
		}
	}
	if locked && !wasLocked {
		if _, err = tx.ExecContext(ctx, `INSERT INTO identitas_siswa_terkunci
			(periode_id,rombel_id,siswa_id,nis,nisn,nama,lp,keterangan,tempat_lahir,tanggal_lahir,nama_orang_tua)
			SELECT k.periode_id,k.rombel_id,k.siswa_id,s.nis,s.nisn,s.nama,s.lp,s.keterangan,s.tempat_lahir,s.tanggal_lahir,s.nama_orang_tua
			FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id WHERE k.periode_id=? AND k.rombel_id=? AND k.aktif=TRUE
			ON DUPLICATE KEY UPDATE nis=VALUES(nis),nisn=VALUES(nisn),nama=VALUES(nama),lp=VALUES(lp),keterangan=VALUES(keterangan),tempat_lahir=VALUES(tempat_lahir),tanggal_lahir=VALUES(tanggal_lahir),nama_orang_tua=VALUES(nama_orang_tua)`, periodID, classID); err != nil {
			return err
		}
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO kunci_leger (periode_id,rombel_id,terkunci,diperbarui_pada) VALUES (?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE terkunci=VALUES(terkunci),diperbarui_pada=VALUES(diperbarui_pada)", periodID, classID, locked); err != nil {
		return err
	}
	return tx.Commit()
}
