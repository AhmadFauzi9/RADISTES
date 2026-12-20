package services

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"unicode/utf8"

	"radister/backend/models"
)

type StudentInput struct {
	NIS      string `json:"nis"`
	NISN     string `json:"nisn"`
	Name     string `json:"nama"`
	Gender   string `json:"lp"`
	Note     string `json:"keterangan"`
	Class    string `json:"rombel"`
	Year     string `json:"tahun_ajaran"`
	Semester string `json:"semester"`
}

type StudentInputError string

func (e StudentInputError) Error() string    { return string(e) }
func studentInputError(message string) error { return StudentInputError(message) }

type StudentImportRow struct {
	RowNumber int `json:"row_number"`
	StudentInput
}

type StudentImportFailure struct {
	Row     int    `json:"row_number"`
	Message string `json:"error"`
}
type StudentImportResult struct {
	Imported int                    `json:"imported"`
	Skipped  int                    `json:"skipped"`
	Failed   []StudentImportFailure `json:"failed"`
}

var errImportUnchanged = errors.New("data impor identik sudah tersedia")

// Each row is committed independently so a failed row does not undo another.
func ImportStudents(ctx context.Context, db *sql.DB, year, semester string, rows []StudentImportRow) (StudentImportResult, error) {
	result := StudentImportResult{Failed: []StudentImportFailure{}}
	if len(rows) == 0 || len(rows) > 1000 {
		return result, studentInputError("Jumlah baris impor harus antara 1 dan 1000.")
	}
	if !waliYearPattern.MatchString(strings.TrimSpace(year)) || (strings.ToUpper(strings.TrimSpace(semester)) != "GANJIL" && strings.ToUpper(strings.TrimSpace(semester)) != "GENAP") {
		return result, studentInputError("Tahun ajaran atau semester tidak valid.")
	}
	for index, row := range rows {
		number := row.RowNumber
		if number <= 0 {
			number = index + 1
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			for j := index; j < len(rows); j++ {
				n := rows[j].RowNumber
				if n <= 0 {
					n = j + 1
				}
				result.Failed = append(result.Failed, StudentImportFailure{Row: n, Message: "Belum diproses karena koneksi database bermasalah."})
			}
			return result, nil
		}
		row.Year, row.Semester = year, semester
		if err = addStudentTx(ctx, tx, row.StudentInput, true); errors.Is(err, errImportUnchanged) {
			_ = tx.Rollback()
			result.Imported++
			result.Skipped++
			continue
		} else if err != nil {
			_ = tx.Rollback()
			var invalid StudentInputError
			if errors.As(err, &invalid) {
				result.Failed = append(result.Failed, StudentImportFailure{Row: number, Message: invalid.Error()})
			} else {
				result.Failed = append(result.Failed, StudentImportFailure{Row: number, Message: "Gagal disimpan karena kesalahan database."})
			}
			continue
		}
		if err = tx.Commit(); err != nil {
			result.Failed = append(result.Failed, StudentImportFailure{Row: number, Message: "Hasil penyimpanan tidak dapat dipastikan; periksa daftar siswa sebelum mencoba lagi."})
			for j := index + 1; j < len(rows); j++ {
				n := rows[j].RowNumber
				if n <= 0 {
					n = j + 1
				}
				result.Failed = append(result.Failed, StudentImportFailure{Row: n, Message: "Belum diproses karena koneksi database bermasalah."})
			}
			return result, nil
		}
		result.Imported++
	}
	return result, nil
}

func validStudentIdentity(name, gender, note string) bool {
	return name != "" && utf8.RuneCountInString(name) <= 160 && (gender == "" || gender == "L" || gender == "P") && utf8.RuneCountInString(note) <= 160
}

func AddStudent(ctx context.Context, db *sql.DB, input StudentInput) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = addStudentTx(ctx, tx, input); err != nil {
		return err
	}
	return tx.Commit()
}

func addStudentTx(ctx context.Context, tx *sql.Tx, input StudentInput, importing ...bool) error {
	input.NIS = strings.TrimSpace(input.NIS)
	input.NISN = strings.TrimSpace(input.NISN)
	input.Name = strings.TrimSpace(input.Name)
	input.Note = strings.TrimSpace(input.Note)
	input.Gender = strings.ToUpper(strings.TrimSpace(input.Gender))
	input.Class = strings.ToUpper(strings.TrimSpace(input.Class))
	input.Year = strings.TrimSpace(input.Year)
	input.Semester = strings.ToUpper(strings.TrimSpace(input.Semester))
	if input.NIS == "" || len(input.NIS) > 32 || len(input.NISN) > 32 || !validStudentIdentity(input.Name, input.Gender, input.Note) || !waliYearPattern.MatchString(input.Year) || !waliClassPattern.MatchString(input.Class) || (input.Semester != "GANJIL" && input.Semester != "GENAP") {
		return studentInputError("Periksa NIS, NISN, nama, jenis kelamin, kelas, tahun ajaran, dan semester.")
	}
	var err error
	if len(importing) > 0 && importing[0] {
		var existingName, gender, class, note string
		var nisn sql.NullString
		err = tx.QueryRowContext(ctx, `SELECT s.nama,COALESCE(s.lp,''),s.nisn,r.kode,s.keterangan FROM siswa s JOIN keanggotaan_rombel k ON k.siswa_id=s.id AND k.aktif=TRUE JOIN rombel r ON r.id=k.rombel_id JOIN periode_penilaian p ON p.id=k.periode_id JOIN tahun_ajaran ta ON ta.id=p.tahun_ajaran_id WHERE BINARY s.nis=BINARY ? AND ta.nama=? AND p.semester=? AND p.jenis='STS' FOR UPDATE`, input.NIS, input.Year, input.Semester).Scan(&existingName, &gender, &nisn, &class, &note)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if err == nil {
			if existingName != input.Name || (input.Gender != "" && gender != input.Gender) || (input.NISN != "" && nisn.String != input.NISN) || (input.Note != "" && note != input.Note) {
				return studentInputError("NIS sudah terdaftar dengan identitas berbeda; periksa data siswa sebelum melanjutkan.")
			}
			if class != input.Class {
				return studentInputError("Siswa sudah terdaftar pada kelas lain di periode ini.")
			}
			return errImportUnchanged
		}
	}
	var yearID, masterID uint64
	if err = tx.QueryRowContext(ctx, "SELECT id FROM tahun_ajaran WHERE nama=? FOR UPDATE", input.Year).Scan(&yearID); errors.Is(err, sql.ErrNoRows) {
		return studentInputError("Tahun ajaran tidak tersedia.")
	} else if err != nil {
		return err
	}
	if err = tx.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode=? FOR UPDATE", input.Class).Scan(&masterID); errors.Is(err, sql.ErrNoRows) {
		return studentInputError("Kelas tidak tersedia pada master kelas.")
	} else if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO periode_penilaian (tahun_ajaran_id,semester,jenis) VALUES (?,?,'STS') ON DUPLICATE KEY UPDATE jenis=VALUES(jenis)", yearID, input.Semester); err != nil {
		return err
	}
	var periodID, classID uint64
	if err = tx.QueryRowContext(ctx, "SELECT id FROM periode_penilaian WHERE tahun_ajaran_id=? AND semester=? AND jenis='STS' FOR UPDATE", yearID, input.Semester).Scan(&periodID); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO rombel (tahun_ajaran_id,kode) VALUES (?,?) ON DUPLICATE KEY UPDATE kode=VALUES(kode)", yearID, input.Class); err != nil {
		return err
	}
	if err = tx.QueryRowContext(ctx, "SELECT id FROM rombel WHERE tahun_ajaran_id=? AND kode=? FOR UPDATE", yearID, input.Class).Scan(&classID); err != nil {
		return err
	}
	if err := ensureRosterUnlocked(ctx, tx, periodID, classID); err != nil {
		return err
	}
	var studentID uint64
	var name, gender string
	var existingNISN sql.NullString
	err = tx.QueryRowContext(ctx, "SELECT id,nama,COALESCE(lp,''),nisn FROM siswa WHERE nis=? AND BINARY nis=BINARY ? FOR UPDATE", input.NIS, input.NIS).Scan(&studentID, &name, &gender, &existingNISN)
	if errors.Is(err, sql.ErrNoRows) {
		if input.NISN != "" {
			var existing uint64
			e := tx.QueryRowContext(ctx, "SELECT id FROM siswa WHERE nisn=? FOR UPDATE", input.NISN).Scan(&existing)
			if e == nil {
				return studentInputError("NISN sudah digunakan siswa lain.")
			}
			if !errors.Is(e, sql.ErrNoRows) {
				return e
			}
		}
		result, e := tx.ExecContext(ctx, "INSERT INTO siswa (nis,nisn,nama,lp,keterangan) VALUES (?,NULLIF(?,''),?,NULLIF(?,''),?)", input.NIS, input.NISN, input.Name, input.Gender, input.Note)
		if e != nil {
			return e
		}
		id, e := result.LastInsertId()
		if e != nil {
			return e
		}
		studentID = uint64(id)
	} else if err != nil {
		return err
	} else if name != input.Name || (input.Gender != "" && gender != input.Gender) || (input.NISN != "" && (!existingNISN.Valid || existingNISN.String != input.NISN)) {
		return studentInputError("NIS sudah terdaftar dengan identitas berbeda; periksa data siswa sebelum melanjutkan.")
	}
	if err = EnsureStudentNotAlumni(ctx, tx, studentID, input.Year); err != nil {
		return err
	}
	var activeClass uint64
	err = tx.QueryRowContext(ctx, "SELECT rombel_id FROM keanggotaan_rombel WHERE periode_id=? AND siswa_id=? AND aktif=TRUE FOR UPDATE", periodID, studentID).Scan(&activeClass)
	if err == nil {
		return studentInputError("Siswa sudah terdaftar pada periode ini.")
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	var previousOrder uint64
	err = tx.QueryRowContext(ctx, "SELECT urutan FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=? AND siswa_id=? FOR UPDATE", periodID, classID, studentID).Scan(&previousOrder)
	if err == nil {
		_, err = tx.ExecContext(ctx, "UPDATE keanggotaan_rombel SET aktif=TRUE WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID)
		if err == nil {
			_, err = tx.ExecContext(ctx, "UPDATE riwayat_keanggotaan SET diaktifkan_pada=UTC_TIMESTAMP(6) WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND diaktifkan_pada IS NULL", periodID, classID, studentID)
		}
	} else if errors.Is(err, sql.ErrNoRows) {
		var next uint64
		if err = tx.QueryRowContext(ctx, "SELECT COALESCE(MAX(urutan),0)+1 FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=?", periodID, classID).Scan(&next); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO keanggotaan_rombel (periode_id,rombel_id,siswa_id,urutan) VALUES (?,?,?,?)", periodID, classID, studentID, next)
	}
	if err != nil {
		return err
	}
	return nil
}

func EditStudent(ctx context.Context, db *sql.DB, account models.Account, studentID, classID, periodID uint64, biodata models.Biodata, identity *StudentInput) error {
	return editStudent(ctx, db, account, studentID, classID, periodID, biodata, identity, nil)
}

var ErrStudentEditConflict = errors.New("data siswa telah berubah")

type StudentEditExpectation struct {
	Biodata  models.Biodata `json:"biodata"`
	Identity *StudentInput  `json:"identitas"`
}

func EditStudentIfUnchanged(ctx context.Context, db *sql.DB, account models.Account, studentID, classID, periodID uint64, biodata models.Biodata, identity *StudentInput, expected StudentEditExpectation) error {
	if err := validateStudentEditExpectation(biodata, identity, expected); err != nil {
		return err
	}
	return editStudent(ctx, db, account, studentID, classID, periodID, biodata, identity, &expected)
}

func validateStudentEditExpectation(biodata models.Biodata, identity *StudentInput, expected StudentEditExpectation) error {
	if (biodata.TempatLahir != nil && expected.Biodata.TempatLahir == nil) || (biodata.TanggalLahir != nil && expected.Biodata.TanggalLahir == nil) || (biodata.NamaOrangTua != nil && expected.Biodata.NamaOrangTua == nil) || (identity != nil && expected.Identity == nil) {
		return studentInputError("Data awal penyuntingan tidak lengkap. Muat ulang data siswa.")
	}
	return nil
}

func editStudent(ctx context.Context, db *sql.DB, account models.Account, studentID, classID, periodID uint64, biodata models.Biodata, identity *StudentInput, expected *StudentEditExpectation) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = editStudentTx(ctx, tx, account, studentID, classID, periodID, biodata, identity, expected); err != nil {
		return err
	}
	return tx.Commit()
}

func editStudentTx(ctx context.Context, tx *sql.Tx, account models.Account, studentID, classID, periodID uint64, biodata models.Biodata, identity *StudentInput, expected *StudentEditExpectation) error {
	fields, err := NormalizeBiodata(biodata, false)
	if err != nil {
		return studentInputError(err.Error())
	}
	if identity != nil {
		identity.Name = strings.TrimSpace(identity.Name)
		identity.Note = strings.TrimSpace(identity.Note)
		identity.Gender = strings.ToUpper(strings.TrimSpace(identity.Gender))
		if !account.Admin {
			return studentInputError("Identitas siswa hanya dapat diubah Admin.")
		}
		if !validStudentIdentity(identity.Name, identity.Gender, identity.Note) {
			return studentInputError("Nama, jenis kelamin, atau keterangan tidak valid.")
		}
	}
	if identity != nil || !fields.Empty() {
		if err = lockStudentIdentityScopes(ctx, tx, studentID, classID); err != nil {
			return err
		}
	}
	if err = models.LockMembership(ctx, tx, account, studentID, classID, periodID); err != nil {
		return err
	}
	if expected != nil {
		var name, gender, note, birthPlace, birthDate, parent string
		err = tx.QueryRowContext(ctx, `SELECT nama,COALESCE(lp,''),COALESCE(keterangan,''),COALESCE(tempat_lahir,''),COALESCE(DATE_FORMAT(tanggal_lahir,'%Y-%m-%d'),''),COALESCE(nama_orang_tua,'') FROM siswa WHERE id=? FOR UPDATE`, studentID).Scan(&name, &gender, &note, &birthPlace, &birthDate, &parent)
		if err != nil {
			return err
		}
		if (identity != nil && (expected.Identity.Name != name || expected.Identity.Gender != gender || expected.Identity.Note != note)) || (fields.TempatLahir != nil && *expected.Biodata.TempatLahir != birthPlace) || (fields.TanggalLahir != nil && *expected.Biodata.TanggalLahir != birthDate) || (fields.NamaOrangTua != nil && *expected.Biodata.NamaOrangTua != parent) {
			return ErrStudentEditConflict
		}
	}
	if identity != nil || !fields.Empty() {
		if err = ensureLockedIdentityPresent(ctx, tx, studentID); err != nil {
			return err
		}
	}
	if identity != nil {
		if _, err = tx.ExecContext(ctx, "UPDATE siswa SET nama=?,lp=NULLIF(?,''),keterangan=? WHERE id=?", identity.Name, identity.Gender, identity.Note, studentID); err != nil {
			return err
		}
	}
	if !fields.Empty() {
		if err = models.UpdateBiodata(ctx, tx, studentID, fields); err != nil {
			return err
		}
	}
	if identity != nil || !fields.Empty() {
		if err = syncLockedStudentIdentity(ctx, tx, studentID); err != nil {
			return err
		}
	}
	return nil
}

func EndStudentMembership(ctx context.Context, db *sql.DB, studentID, classID, periodID uint64) (bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	ok, err := endStudentMembershipTx(ctx, tx, studentID, classID, periodID)
	if err != nil || !ok {
		return ok, err
	}
	return true, tx.Commit()
}

func endStudentMembershipTx(ctx context.Context, tx *sql.Tx, studentID, classID, periodID uint64) (bool, error) {
	if err := ensureRosterUnlocked(ctx, tx, periodID, classID); err != nil {
		return false, err
	}
	result, err := tx.ExecContext(ctx, "UPDATE keanggotaan_rombel SET aktif=FALSE WHERE siswa_id=? AND rombel_id=? AND periode_id=? AND aktif=TRUE", studentID, classID, periodID)
	if err != nil {
		return false, err
	}
	n, err := result.RowsAffected()
	if err != nil || n == 0 {
		return false, err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO riwayat_keanggotaan (periode_id,rombel_id,siswa_id,diakhiri_pada) VALUES (?,?,?,UTC_TIMESTAMP(6))", periodID, classID, studentID); err != nil {
		return false, err
	}
	return true, nil
}
