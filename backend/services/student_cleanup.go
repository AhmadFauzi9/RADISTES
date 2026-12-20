package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

type StudentCleanupInput struct {
	ClassID  uint64 `json:"rombel_id"`
	PeriodID uint64 `json:"periode_id"`
	Scope    string `json:"cakupan"`
	NIS      string `json:"nis"`
}

// The class and student locks serialize cleanup with enrollment, grade writes,
// ledger locking and publication. FK checks remain a final integrity barrier.
func CleanupStudentOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, studentID uint64, input StudentCleanupInput) error {
	if studentID == 0 || input.ClassID == 0 || input.PeriodID == 0 || strings.TrimSpace(input.NIS) == "" || (input.Scope != "keanggotaan" && input.Scope != "identitas") {
		return studentInputError("Pilih cakupan pembersihan, NIS, kelas dan periode yang valid.")
	}
	return studentAdminMutation(ctx, db, accountID, key, "siswa.pembersihan", struct {
		StudentID uint64
		Input     StudentCleanupInput
	}{studentID, input}, func(tx *sql.Tx) error {
		if err := lockStudentIdentityScopes(ctx, tx, studentID, input.ClassID); err != nil {
			return err
		}
		var nis, class, year, semester string
		if err := tx.QueryRowContext(ctx, `SELECT s.nis FROM siswa s WHERE s.id=? FOR UPDATE`, studentID).Scan(&nis); err != nil {
			return err
		}
		if nis != input.NIS {
			return studentInputError("NIS siswa berubah. Muat ulang daftar sebelum melakukan pembersihan.")
		}
		if err := tx.QueryRowContext(ctx, `SELECT r.kode,t.nama,p.semester FROM keanggotaan_rombel k JOIN rombel r ON r.id=k.rombel_id JOIN periode_penilaian p ON p.id=k.periode_id JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id WHERE k.siswa_id=? AND k.rombel_id=? AND k.periode_id=? FOR UPDATE`, studentID, input.ClassID, input.PeriodID).Scan(&class, &year, &semester); err != nil {
			return err
		}
		prefix := fmt.Sprintf("NIS %s · Kelas %s · %s %s: ", nis, class, year, semester)
		if err := ensureRosterUnlocked(ctx, tx, input.PeriodID, input.ClassID); err != nil {
			var invalid StudentInputError
			if errors.As(err, &invalid) {
				return studentInputError(prefix + invalid.Error())
			}
			return err
		}
		// An identity cleanup cannot silently remove other memberships, even when
		// inactive. Admin must inspect and clean each mistaken context separately.
		if input.Scope == "identitas" {
			var other bool
			if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM keanggotaan_rombel WHERE siswa_id=? AND NOT(rombel_id=? AND periode_id=?))`, studentID, input.ClassID, input.PeriodID).Scan(&other); err != nil {
				return err
			}
			if other {
				return studentInputError(prefix + "identitas masih digunakan pada kelas atau periode lain. Bersihkan keanggotaan yang salah satu per satu; data lain tidak dihapus.")
			}
		}
		checks := []struct {
			label, query string
			args         []any
		}{
			{"nilai Leger", `SELECT EXISTS(SELECT 1 FROM nilai_leger WHERE siswa_id=? AND rombel_id=? AND periode_id=?)`, []any{studentID, input.ClassID, input.PeriodID}},
			{"data pendukung raport", `SELECT EXISTS(SELECT 1 FROM data_pendukung_raport WHERE siswa_id=? AND rombel_id=? AND periode_id=?)`, []any{studentID, input.ClassID, input.PeriodID}},
			{"salinan identitas Leger terkunci", `SELECT EXISTS(SELECT 1 FROM identitas_siswa_terkunci WHERE siswa_id=? AND rombel_id=? AND periode_id=?)`, []any{studentID, input.ClassID, input.PeriodID}},
			{"draft nilai guru", `SELECT EXISTS(SELECT 1 FROM draft_nilai d JOIN penugasan_guru_mapel p ON p.id=d.penugasan_id WHERE d.siswa_id=? AND p.rombel_id=? AND p.periode_id=?)`, []any{studentID, input.ClassID, input.PeriodID}},
			{"riwayat setoran nilai", `SELECT EXISTS(SELECT 1 FROM detail_setoran_nilai d JOIN setoran_nilai s ON s.id=d.setoran_id JOIN penugasan_guru_mapel p ON p.id=s.penugasan_id WHERE d.siswa_id=? AND p.rombel_id=? AND p.periode_id=?)`, []any{studentID, input.ClassID, input.PeriodID}},
			{"arsip raport", `SELECT EXISTS(SELECT 1 FROM raport_penerbitan_siswa s JOIN raport_penerbitan p ON p.id=s.penerbitan_id WHERE s.siswa_id=? AND p.rombel_id=? AND p.periode_id=?)`, []any{studentID, input.ClassID, input.PeriodID}},
		}
		if input.Scope == "identitas" {
			// Also catch historical references without a membership in this context.
			checks = append(checks, struct {
				label, query string
				args         []any
			}{"rujukan akademik pada identitas siswa", `SELECT EXISTS(SELECT 1 FROM draft_nilai WHERE siswa_id=?) OR EXISTS(SELECT 1 FROM detail_setoran_nilai WHERE siswa_id=?) OR EXISTS(SELECT 1 FROM raport_penerbitan_siswa WHERE siswa_id=?)`, []any{studentID, studentID, studentID}})
		}
		checks = append(checks, struct {
			label, query string
			args         []any
		}{"riwayat kenaikan kelas atau alumni", `SELECT EXISTS(SELECT 1 FROM perkembangan_siswa WHERE siswa_id=? AND (? OR (periode_asal_id=? AND rombel_asal_id=?) OR (periode_tujuan_id=? AND rombel_tujuan_id=?)))`, []any{studentID, input.Scope == "identitas", input.PeriodID, input.ClassID, input.PeriodID, input.ClassID}})
		var blockers []string
		for _, check := range checks {
			var found bool
			if err := tx.QueryRowContext(ctx, check.query, check.args...).Scan(&found); err != nil {
				return err
			}
			if found {
				blockers = append(blockers, check.label)
			}
		}
		if len(blockers) > 0 {
			return studentInputError(prefix + "tidak dapat dihapus permanen karena mempunyai " + strings.Join(blockers, ", ") + ". Gunakan pengakhiran keanggotaan untuk mempertahankan riwayat.")
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM riwayat_keanggotaan WHERE siswa_id=? AND rombel_id=? AND periode_id=?`, studentID, input.ClassID, input.PeriodID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM keanggotaan_rombel WHERE siswa_id=? AND rombel_id=? AND periode_id=?`, studentID, input.ClassID, input.PeriodID); err != nil {
			return err
		}
		if input.Scope == "identitas" {
			_, err := tx.ExecContext(ctx, `DELETE FROM siswa WHERE id=?`, studentID)
			return err
		}
		return nil
	})
}
