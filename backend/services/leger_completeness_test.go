package services

import (
	"math"
	"strings"
	"testing"
)

func TestCompleteLegerGrades(t *testing.T) {
	students := []archiveSourceStudent{{ID: 1, NIS: "001", Name: "Siswa Uji"}, {ID: 2, NIS: "002", Name: "Siswa Kedua"}}
	subjects := []SubjectCatalogItem{{ID: "mtk", Name: "Matematika"}, {ID: "indo", Name: "Bahasa Indonesia"}}
	grade := func(student uint64, subject string, value float64) archiveSourceGrade {
		return archiveSourceGrade{StudentID: student, Subject: subject, Value: &value}
	}
	valid := []archiveSourceGrade{grade(1, "mtk", 60), grade(1, "indo", 100), grade(2, "mtk", 70), grade(2, "indo", 80)}
	if err := validateCompleteLegerGrades(students, subjects, valid); err != nil {
		t.Fatal(err)
	}
	for _, value := range []float64{0, -1, 101, math.NaN(), math.Inf(1)} {
		t.Run("invalid", func(t *testing.T) {
			rows := append([]archiveSourceGrade(nil), valid...)
			rows[2] = grade(2, "mtk", value)
			err := validateCompleteLegerGrades(students, subjects, rows)
			if err == nil || !strings.Contains(err.Error(), "NIS 002") || !strings.Contains(err.Error(), "Matematika") {
				t.Fatalf("missing precise rejection: %v", err)
			}
		})
	}
	if err := validateCompleteLegerGrades(students, subjects, valid[:3]); err == nil || !strings.Contains(err.Error(), "Bahasa Indonesia") {
		t.Fatalf("missing grade accepted: %v", err)
	}
	rows := append([]archiveSourceGrade(nil), valid...)
	rows[0].Value = nil
	if err := validateCompleteLegerGrades(students, subjects, rows); err == nil {
		t.Fatal("null accepted")
	}
	if err := validateCompleteLegerGrades(nil, subjects, nil); err == nil {
		t.Fatal("empty class accepted")
	}
	if err := validateCompleteLegerGrades(students, nil, nil); err == nil {
		t.Fatal("empty catalog accepted")
	}
}

func TestCompleteLegerGradesUsesExistingPAIFallback(t *testing.T) {
	value := 75.0
	students := []archiveSourceStudent{{ID: 1, NIS: "001", Name: "Uji"}}
	grades := []archiveSourceGrade{{StudentID: 1, Subject: "fiqih", Value: &value}}
	if err := validateCompleteLegerGrades(students, []SubjectCatalogItem{{ID: "pai", Name: "PAI"}}, grades); err != nil {
		t.Fatal(err)
	}
	if err := validateCompleteLegerGrades(students, []SubjectCatalogItem{{ID: "aqidah", Name: "Akidah"}}, grades); err == nil {
		t.Fatal("missing active leaf subject accepted")
	}
}
