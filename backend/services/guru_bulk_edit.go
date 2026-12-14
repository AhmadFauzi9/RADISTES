package services

import (
	"context"
	"database/sql"
	"errors"
	"strings"
	"unicode/utf8"
)

type TeacherEditAssignment struct {
	Class   string `json:"rombel"`
	Subject string `json:"mapel_kode"`
}

type TeacherEditInput struct {
	Year                  string                  `json:"tahun_ajaran"`
	Semester              string                  `json:"semester"`
	Name                  string                  `json:"nama"`
	SchoolCode            string                  `json:"kode_kurikulum"`
	OriginalName          string                  `json:"nama_asal"`
	OriginalSchoolCode    string                  `json:"kode_kurikulum_asal"`
	OriginalAssignmentIDs *[]uint64               `json:"penugasan_asal_ids"`
	Assignments           []TeacherEditAssignment `json:"penugasan"`
}

// EditTeacherWithAssignments updates a shared teacher and one period's active
// assignments atomically, retaining inactive records and their grade history.
func EditTeacherWithAssignments(ctx context.Context, db *sql.DB, teacherID uint64, input TeacherEditInput, operations ...*IdempotentOperation) error {
	input.Year = strings.TrimSpace(input.Year)
	input.Semester = strings.ToUpper(strings.TrimSpace(input.Semester))
	input.Name = strings.TrimSpace(input.Name)
	input.SchoolCode = strings.TrimSpace(input.SchoolCode)
	if teacherID == 0 || !waliYearPattern.MatchString(input.Year) || (input.Semester != "GANJIL" && input.Semester != "GENAP") || input.Name == "" || utf8.RuneCountInString(input.Name) > 160 || (input.SchoolCode != "" && !curriculumCodePattern.MatchString(input.SchoolCode)) || input.OriginalAssignmentIDs == nil || len(input.Assignments) > 1000 {
		return &WaliInputError{Message: "Data guru atau penugasan tidak valid."}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	replay, opErr := beginTeacherMutation(ctx, tx, operations)
	if opErr != nil {
		return opErr
	}
	if replay {
		return tx.Commit()
	}
	var yearID uint64
	if err = tx.QueryRowContext(ctx, "SELECT id FROM tahun_ajaran WHERE nama=? FOR UPDATE", input.Year).Scan(&yearID); errors.Is(err, sql.ErrNoRows) {
		return &WaliInputError{Message: "Tahun ajaran belum tersedia."}
	} else if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO periode_penilaian (tahun_ajaran_id,semester,jenis) VALUES (?,?,'STS') ON DUPLICATE KEY UPDATE jenis=VALUES(jenis)", yearID, input.Semester); err != nil {
		return err
	}
	var periodID uint64
	if err = tx.QueryRowContext(ctx, "SELECT id FROM periode_penilaian WHERE tahun_ajaran_id=? AND semester=? AND jenis='STS' FOR UPDATE", yearID, input.Semester).Scan(&periodID); err != nil {
		return err
	}
	var oldName string
	var oldCode sql.NullString
	if err = tx.QueryRowContext(ctx, "SELECT nama,kode_kurikulum FROM guru WHERE id=? FOR UPDATE", teacherID).Scan(&oldName, &oldCode); errors.Is(err, sql.ErrNoRows) {
		return &WaliInputError{Message: "Guru tidak ditemukan."}
	} else if err != nil {
		return err
	}
	if oldName != input.OriginalName || oldCode.String != input.OriginalSchoolCode {
		return &WaliInputError{Message: "Data guru telah berubah; muat ulang sebelum menyimpan."}
	}
	if input.SchoolCode != "" {
		var owner uint64
		e := tx.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode_kurikulum=? FOR UPDATE", input.SchoolCode).Scan(&owner)
		if e != nil && !errors.Is(e, sql.ErrNoRows) {
			return e
		}
		if e == nil && owner != teacherID {
			return &WaliInputError{Message: "Kode kurikulum sudah digunakan guru lain."}
		}
	}
	if input.Name != oldName {
		candidates, e := waliCandidates(ctx, tx, input.Name)
		if e != nil {
			return e
		}
		for _, c := range candidates {
			if c.ID != teacherID {
				return &WaliInputError{Message: "Nama cocok dengan guru lain; periksa identitas sebelum menyimpan."}
			}
		}
	}
	expected := map[uint64]bool{}
	for _, id := range *input.OriginalAssignmentIDs {
		if id == 0 || expected[id] {
			return &WaliInputError{Message: "Penugasan asal tidak valid."}
		}
		expected[id] = true
	}
	rows, err := tx.QueryContext(ctx, `SELECT p.id,r.kode,p.mapel_kode FROM penugasan_guru_mapel p JOIN rombel r ON r.id=p.rombel_id WHERE p.guru_id=? AND p.periode_id=? AND p.aktif=TRUE FOR UPDATE`, teacherID, periodID)
	if err != nil {
		return err
	}
	current := map[string]uint64{}
	count := 0
	for rows.Next() {
		var id uint64
		var class, subject string
		if err = rows.Scan(&id, &class, &subject); err != nil {
			rows.Close()
			return err
		}
		if !expected[id] {
			rows.Close()
			return &WaliInputError{Message: "Penugasan telah berubah; muat ulang sebelum menyimpan."}
		}
		current[class+"\x00"+subject] = id
		count++
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	if count != len(expected) {
		return &WaliInputError{Message: "Penugasan telah berubah; muat ulang sebelum menyimpan."}
	}
	desired := map[string]bool{}
	for _, a := range input.Assignments {
		a.Class = strings.ToUpper(strings.TrimSpace(a.Class))
		a.Subject = strings.TrimSpace(a.Subject)
		key := a.Class + "\x00" + a.Subject
		if !waliClassPattern.MatchString(a.Class) || !mapelKeyPattern.MatchString(a.Subject) || desired[key] {
			return &WaliInputError{Message: "Kelas atau mapel tidak valid atau tercantum ganda."}
		}
		desired[key] = true
		if current[key] != 0 {
			continue
		}
		if err = requireActiveSubject(ctx, tx, a.Subject); err != nil {
			var invalid StudentInputError
			if errors.As(err, &invalid) {
				return &WaliInputError{Message: invalid.Error()}
			}
			return err
		}
		var masterID uint64
		if err = tx.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode=? FOR UPDATE", a.Class).Scan(&masterID); errors.Is(err, sql.ErrNoRows) {
			return &WaliInputError{Message: "Kelas tidak tersedia di master kelas."}
		} else if err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO rombel (tahun_ajaran_id,kode) VALUES (?,?) ON DUPLICATE KEY UPDATE kode=VALUES(kode)", yearID, a.Class); err != nil {
			return err
		}
		var classID uint64
		if err = tx.QueryRowContext(ctx, "SELECT id FROM rombel WHERE tahun_ajaran_id=? AND kode=? FOR UPDATE", yearID, a.Class).Scan(&classID); err != nil {
			return err
		}
		var other uint64
		e := tx.QueryRowContext(ctx, `SELECT guru_id FROM penugasan_guru_mapel WHERE aktif=TRUE AND periode_id=? AND rombel_id=? AND mapel_kode=? AND guru_id<>? LIMIT 1 FOR UPDATE`, periodID, classID, a.Subject, teacherID).Scan(&other)
		if e == nil {
			return &WaliInputError{Message: "Mapel pada kelas tersebut sudah ditugaskan kepada guru lain."}
		}
		if !errors.Is(e, sql.ErrNoRows) {
			return e
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel (periode_id,guru_id,rombel_id,mapel_kode) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE aktif=TRUE`, periodID, teacherID, classID, a.Subject); err != nil {
			return err
		}
	}
	for key, id := range current {
		if !desired[key] {
			if _, err = tx.ExecContext(ctx, "UPDATE penugasan_guru_mapel SET aktif=FALSE WHERE id=?", id); err != nil {
				return err
			}
		}
	}
	var code any
	if input.SchoolCode != "" {
		code = input.SchoolCode
	}
	if _, err = tx.ExecContext(ctx, "UPDATE guru SET nama=?,kode_kurikulum=? WHERE id=?", input.Name, code, teacherID); err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "UPDATE akun SET nama=? WHERE guru_id=? AND is_admin=FALSE", input.Name, teacherID); err != nil {
		return err
	}
	return finishTeacherMutation(ctx, tx, operations)
}
