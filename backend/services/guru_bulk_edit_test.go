package services

import (
	"context"
	"testing"
)

func TestEditTeacherRejectsInvalidInputBeforeDatabase(t *testing.T) {
	ids := []uint64{}
	valid := TeacherEditInput{Year: "2026/2027", Semester: "GANJIL", Name: "Guru Uji", SchoolCode: "35", OriginalAssignmentIDs: &ids}
	tests := []TeacherEditInput{valid, valid, valid, valid}
	tests[0].SchoolCode = "bukan angka"
	tests[1].Name = " "
	tests[2].OriginalAssignmentIDs = nil
	tests[3].Semester = "LAIN"
	for _, input := range tests {
		if err := EditTeacherWithAssignments(context.Background(), nil, 1, input); err == nil {
			t.Fatal("invalid teacher edit was accepted")
		}
	}
}
