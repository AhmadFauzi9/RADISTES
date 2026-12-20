package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
)

type StudentProgressionInput struct {
	Mode        string `json:"jenis"`
	TargetYear  uint64 `json:"tahun_tujuan_id"`
	TargetClass string `json:"kelas_tujuan"`
	NIS         string `json:"nis"`
}

func EnsureStudentNotAlumni(ctx context.Context, tx *sql.Tx, studentID uint64, year string) error {
	var graduated uint64
	err := tx.QueryRowContext(ctx, `SELECT p.siswa_id FROM perkembangan_siswa p JOIN tahun_ajaran t ON t.id=p.tahun_asal_id WHERE p.siswa_id=? AND p.jenis='lulus' AND t.nama<=? LIMIT 1 FOR UPDATE`, studentID, year).Scan(&graduated)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if graduated != 0 {
		return studentInputError("Siswa sudah ditetapkan sebagai alumni; tidak dapat ditambahkan sebagai siswa aktif pada tahun kelulusan atau sesudahnya.")
	}
	return nil
}

// Progression adds a new-year membership, retaining previous rosters and grades.
// Graduation records alumni without rewriting any academic history.
func AdvanceStudentOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, studentID, classID, periodID uint64, input StudentProgressionInput) error {
	if studentID == 0 || classID == 0 || periodID == 0 || input.NIS == "" || (input.Mode != "naik" && input.Mode != "lulus") {
		return studentInputError("Pilih siswa, kelas asal dan jenis pemrosesan yang valid.")
	}
	if input.Mode == "naik" && (input.TargetYear == 0 || !waliClassPattern.MatchString(input.TargetClass)) {
		return studentInputError("Pilih tahun dan kelas tujuan dari master.")
	}
	if input.Mode == "lulus" && (input.TargetYear != 0 || input.TargetClass != "") {
		return studentInputError("Kelulusan tidak memakai kelas atau tahun tujuan.")
	}
	var sourceYear uint64
	var sourceYearName, sourceClass string
	if err := db.QueryRowContext(ctx, `SELECT p.tahun_ajaran_id,t.nama,r.kode FROM periode_penilaian p JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id JOIN rombel r ON r.tahun_ajaran_id=t.id WHERE p.id=? AND r.id=?`, periodID, classID).Scan(&sourceYear, &sourceYearName, &sourceClass); err != nil {
		return err
	}
	if !waliYearPattern.MatchString(sourceYearName) || !waliClassPattern.MatchString(sourceClass) {
		return studentInputError("Tahun atau kelas asal tidak valid.")
	}
	return studentAdminMutation(ctx, db, accountID, key, "siswa.perkembangan", struct {
		StudentID, ClassID, PeriodID uint64
		Input                        StudentProgressionInput
	}{studentID, classID, periodID, input}, func(tx *sql.Tx) error {
		// Match enrollment's lock order: year, master, period, class, student.
		rows, err := tx.QueryContext(ctx, `SELECT id FROM tahun_ajaran WHERE id=? OR id=? ORDER BY id FOR UPDATE`, sourceYear, input.TargetYear)
		if err != nil {
			return err
		}
		for rows.Next() {
			var id uint64
			if err = rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		level, err := strconv.Atoi(sourceClass[:1])
		if err != nil {
			return studentInputError("Tingkat kelas asal tidak valid.")
		}
		var targetClass, targetPeriod uint64
		if input.Mode == "naik" {
			if level != 7 && level != 8 {
				return studentInputError("Kenaikan kelas hanya untuk kelas 7 ke 8 atau kelas 8 ke 9.")
			}
			if input.TargetClass[:1] != strconv.Itoa(level+1) {
				return studentInputError("Tingkat kelas tujuan harus satu tingkat di atas kelas asal.")
			}
			var targetYearName string
			if err = tx.QueryRowContext(ctx, `SELECT nama FROM tahun_ajaran WHERE id=?`, input.TargetYear).Scan(&targetYearName); errors.Is(err, sql.ErrNoRows) {
				return studentInputError("Tahun tujuan belum tersedia pada master tahun ajaran.")
			} else if err != nil {
				return err
			}
			start, e := strconv.Atoi(sourceYearName[:4])
			if e != nil || targetYearName != fmt.Sprintf("%04d/%04d", start+1, start+2) {
				return studentInputError("Tahun tujuan harus tahun ajaran berikutnya.")
			}
			var master uint64
			if err = tx.QueryRowContext(ctx, `SELECT id FROM master_kelas WHERE kode=? FOR UPDATE`, input.TargetClass).Scan(&master); errors.Is(err, sql.ErrNoRows) {
				return studentInputError("Kelas tujuan belum tersedia pada Master Kelas.")
			} else if err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS') ON DUPLICATE KEY UPDATE jenis=VALUES(jenis)`, input.TargetYear); err != nil {
				return err
			}
			if err = tx.QueryRowContext(ctx, `SELECT id FROM periode_penilaian WHERE tahun_ajaran_id=? AND semester='GANJIL' AND jenis='STS' FOR UPDATE`, input.TargetYear).Scan(&targetPeriod); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,?) ON DUPLICATE KEY UPDATE kode=VALUES(kode)`, input.TargetYear, input.TargetClass); err != nil {
				return err
			}
			if err = tx.QueryRowContext(ctx, `SELECT id FROM rombel WHERE tahun_ajaran_id=? AND kode=?`, input.TargetYear, input.TargetClass).Scan(&targetClass); err != nil {
				return err
			}
		} else if level != 9 {
			return studentInputError("Hanya siswa kelas 9 yang dapat ditetapkan sebagai alumni.")
		}
		// Both classes are locked in ID order to serialize with grade/roster writes.
		rows, err = tx.QueryContext(ctx, `SELECT id FROM rombel WHERE id=? OR id=? ORDER BY id FOR UPDATE`, classID, targetClass)
		if err != nil {
			return err
		}
		for rows.Next() {
			var id uint64
			if err = rows.Scan(&id); err != nil {
				rows.Close()
				return err
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		var nis string
		if err = tx.QueryRowContext(ctx, `SELECT nis FROM siswa WHERE id=? FOR UPDATE`, studentID).Scan(&nis); err != nil {
			return err
		}
		if nis != input.NIS {
			return studentInputError("NIS siswa berubah. Muat ulang daftar sebelum memproses.")
		}
		prefix := fmt.Sprintf("NIS %s · %s · %s: ", nis, sourceClass, sourceYearName)
		var member uint64
		if err = tx.QueryRowContext(ctx, `SELECT siswa_id FROM keanggotaan_rombel WHERE siswa_id=? AND rombel_id=? AND periode_id=? AND aktif=TRUE FOR UPDATE`, studentID, classID, periodID).Scan(&member); errors.Is(err, sql.ErrNoRows) {
			return studentInputError(prefix + "keanggotaan asal sudah berubah atau tidak aktif.")
		} else if err != nil {
			return err
		}
		var previousMode string
		var previousSource uint64
		var previousTarget sql.NullInt64
		err = tx.QueryRowContext(ctx, `SELECT jenis,rombel_asal_id,rombel_tujuan_id FROM perkembangan_siswa WHERE siswa_id=? AND tahun_asal_id=? FOR UPDATE`, studentID, sourceYear).Scan(&previousMode, &previousSource, &previousTarget)
		if err == nil {
			if previousMode != input.Mode || previousSource != classID || uint64(previousTarget.Int64) != targetClass {
				return studentInputError(prefix + "sudah diproses dengan tujuan berbeda. Periksa data tahun tujuan.")
			}
			if input.Mode == "naik" {
				var active bool
				e := tx.QueryRowContext(ctx, `SELECT aktif FROM keanggotaan_rombel WHERE siswa_id=? AND rombel_id=? AND periode_id=?`, studentID, targetClass, targetPeriod).Scan(&active)
				if e != nil && !errors.Is(e, sql.ErrNoRows) {
					return e
				}
				if e != nil || !active {
					return studentInputError(prefix + "keanggotaan tujuan telah berubah. Periksa Data Siswa pada tahun tujuan.")
				}
			}
			return nil
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		var alumni uint64
		err = tx.QueryRowContext(ctx, `SELECT siswa_id FROM perkembangan_siswa WHERE siswa_id=? AND jenis='lulus' LIMIT 1 FOR UPDATE`, studentID).Scan(&alumni)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if alumni != 0 {
			return studentInputError(prefix + "siswa sudah menjadi alumni.")
		}
		if input.Mode == "naik" {
			if err = ensureRosterUnlocked(ctx, tx, targetPeriod, targetClass); err != nil {
				return err
			}
			var used bool
			if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM keanggotaan_rombel WHERE siswa_id=? AND periode_id=?)`, studentID, targetPeriod).Scan(&used); err != nil {
				return err
			}
			if used {
				return studentInputError(prefix + "sudah memiliki keanggotaan di semester ganjil tahun tujuan. Periksa sebelum menaikkan kelas.")
			}
			var next uint64
			if err = tx.QueryRowContext(ctx, `SELECT COALESCE(MAX(urutan),0)+1 FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=?`, targetPeriod, targetClass).Scan(&next); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan,aktif) VALUES(?,?,?,?,TRUE)`, targetPeriod, targetClass, studentID, next); err != nil {
				return err
			}
		} else {
			var future bool
			if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM keanggotaan_rombel k JOIN periode_penilaian p ON p.id=k.periode_id JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id WHERE k.siswa_id=? AND k.aktif=TRUE AND t.nama>?)`, studentID, sourceYearName).Scan(&future); err != nil {
				return err
			}
			if future {
				return studentInputError(prefix + "masih memiliki keanggotaan aktif pada tahun setelah kelulusan. Periksa sebelum menetapkan alumni.")
			}
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO perkembangan_siswa(siswa_id,tahun_asal_id,periode_asal_id,rombel_asal_id,jenis,tahun_tujuan_id,periode_tujuan_id,rombel_tujuan_id,diproses_oleh,diproses_pada) VALUES(?,?,?,?,?,NULLIF(?,0),NULLIF(?,0),NULLIF(?,0),?,UTC_TIMESTAMP(6))`, studentID, sourceYear, periodID, classID, input.Mode, input.TargetYear, targetPeriod, targetClass, accountID)
		return err
	})
}
