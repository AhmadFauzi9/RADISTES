package services

import (
	"context"
	"database/sql"
	"fmt"
	"math"
	"strings"
)

// Called while holding the rombel lock shared by roster and grade writers.
// Only final grades for active subjects are mandatory; UH columns remain optional.
func ensureCompleteLegerGrades(ctx context.Context, tx *sql.Tx, periodID, classID uint64) error {
	var initialized bool
	if err := tx.QueryRowContext(ctx, `SELECT terinisialisasi FROM status_master_mata_pelajaran WHERE id=1 FOR UPDATE`).Scan(&initialized); err != nil {
		return err
	}
	if !initialized {
		return studentInputError("Leger belum dapat dikunci. Siapkan Master Mata Pelajaran terlebih dahulu.")
	}
	subjects := []SubjectCatalogItem{}
	rows, err := tx.QueryContext(ctx, `SELECT id,nama FROM master_mata_pelajaran WHERE aktif=TRUE AND dihapus=FALSE ORDER BY urutan,id`)
	if err != nil {
		return err
	}
	for rows.Next() {
		var item SubjectCatalogItem
		if err = rows.Scan(&item.ID, &item.Name); err != nil {
			rows.Close()
			return err
		}
		subjects = append(subjects, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	students := []archiveSourceStudent{}
	rows, err = tx.QueryContext(ctx, `SELECT s.id,s.nis,s.nama FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id WHERE k.periode_id=? AND k.rombel_id=? AND k.aktif=TRUE ORDER BY k.urutan,s.id`, periodID, classID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var item archiveSourceStudent
		if err = rows.Scan(&item.ID, &item.NIS, &item.Name); err != nil {
			rows.Close()
			return err
		}
		students = append(students, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	grades := []archiveSourceGrade{}
	rows, err = tx.QueryContext(ctx, `SELECT siswa_id,mapel_kode,nilai FROM nilai_leger WHERE periode_id=? AND rombel_id=?`, periodID, classID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var item archiveSourceGrade
		var score sql.NullFloat64
		if err = rows.Scan(&item.StudentID, &item.Subject, &score); err != nil {
			rows.Close()
			return err
		}
		if score.Valid {
			item.Value = &score.Float64
		}
		grades = append(grades, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	return validateCompleteLegerGrades(students, subjects, grades)
}

func validateCompleteLegerGrades(students []archiveSourceStudent, subjects []SubjectCatalogItem, grades []archiveSourceGrade) error {
	if len(students) == 0 {
		return studentInputError("Leger belum dapat dikunci karena kelas belum memiliki siswa aktif.")
	}
	if len(subjects) == 0 {
		return studentInputError("Leger belum dapat dikunci karena belum ada mata pelajaran aktif.")
	}
	values := make(map[uint64]map[string]*float64)
	for _, row := range grades {
		if values[row.StudentID] == nil {
			values[row.StudentID] = make(map[string]*float64)
		}
		values[row.StudentID][row.Subject] = row.Value
	}
	var details []string
	missing := 0
	for _, student := range students {
		for _, subject := range subjects {
			score := archiveSubjectGrade(values[student.ID], subject.ID)
			if score == nil || math.IsNaN(*score) || math.IsInf(*score, 0) || *score <= 0 || *score > 100 {
				missing++
				if len(details) < 12 {
					details = append(details, fmt.Sprintf("%s (NIS %s): %s", student.Name, student.NIS, subject.Name))
				}
			}
		}
	}
	if missing == 0 {
		return nil
	}
	message := fmt.Sprintf("Leger belum dapat dikunci. Ada %d nilai kosong, 0, atau tidak valid. Isi nilai akhir seluruh mapel aktif dengan angka lebih dari 0 sampai 100. %s.", missing, strings.Join(details, "; "))
	if missing > len(details) {
		message += fmt.Sprintf(" Masih ada %d nilai lainnya; periksa sel kosong atau 0 pada Leger.", missing-len(details))
	}
	return studentInputError(message)
}
