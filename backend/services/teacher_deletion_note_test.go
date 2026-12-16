package services

import (
	"strings"
	"testing"
)

func TestTeacherDeletionNote(t *testing.T) {
	for _, note := range []string{"", " \n\t", strings.Repeat("a", 1001)} {
		if _, err := NormalizeTeacherDeletionNote(note); err == nil {
			t.Fatal("invalid note accepted")
		}
	}
	note, err := NormalizeTeacherDeletionNote("  Tidak mengajar lagi.\nPindah tugas.  ")
	if err != nil || note != "Tidak mengajar lagi.\nPindah tugas." {
		t.Fatal(note, err)
	}
	if _, err = NormalizeTeacherDeletionNote(strings.Repeat("é", 1000)); err != nil {
		t.Fatal("unicode length", err)
	}
}
