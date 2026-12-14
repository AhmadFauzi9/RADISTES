package services

import (
	"strings"
	"testing"
)

func TestMapelImportRequestLimits(t *testing.T) {
	for _, count := range []int{1, 100, 101, 560, 1000} {
		if err := validateMapelAssignmentRequest("2026/2027", "GANJIL", count); err != nil {
			t.Fatalf("%d assignments rejected: %v", count, err)
		}
	}
	for _, tc := range []struct {
		year, semester string
		count          int
		message        string
	}{
		{"2026/2027", "GENAP", 1001, "1001 penugasan; maksimal 1000"},
		{"2026/2027", "GANJIL", 0, "Tidak ada penugasan"},
		{"2026-2027", "GANJIL", 560, "Tahun ajaran tidak valid"},
		{"2026/2027", "SALAH", 560, "Semester tidak valid"},
	} {
		err := validateMapelAssignmentRequest(tc.year, tc.semester, tc.count)
		if err == nil || !strings.Contains(err.Error(), tc.message) {
			t.Fatalf("%+v: %v", tc, err)
		}
	}
}

func TestTeacherIdentityDegreeWithoutComma(t *testing.T) {
	if teacherNameIdentity("JAZILATUN NA'IMAH, S.Pd") != teacherNameIdentity("Jazilatun Naimah, S.Pd") || teacherNameIdentity("Jazilatun Na’imah") != teacherNameIdentity("Jazilatun Naimah") {
		t.Fatal("apostrophe creates a second identity")
	}
	if teacherNameIdentity("Eko Dewi Nugro Heti, S.Pd") != teacherNameIdentity("EKO DEWI NUGROHETI, S.Pd.") {
		t.Fatal("word spacing creates a second identity")
	}
	if teacherNameIdentity("Eko Dewi Nigro Heti") == teacherNameIdentity("Eko Dewi Nugroheti") {
		t.Fatal("different spelling guessed")
	}
	if teacherNameIdentity("Guru Contoh S.Pd.I., Gr.") != teacherNameIdentity("Guru Contoh, S.Pd.I., Gr.") {
		t.Fatal("degree punctuation creates a second identity")
	}
	if teacherNameIdentity("M. Harun Al Rosyid, S.Pd., Gr.") != teacherNameIdentity("MOH. HARUN AL ROSYID, S.Pd., Gr.") {
		t.Fatal("equivalent given-name abbreviations differ")
	}
	if teacherNameIdentity("H. Waras, S.Pd.I") != teacherNameIdentity("WARAS, S.Pd.I") {
		t.Fatal("honorific creates a second identity")
	}
	if teacherNameIdentity("M. Harun Al Rosyid") == teacherNameIdentity("Harun Al Rosyid") {
		t.Fatal("given name was removed")
	}
	if teacherNameIdentity("Guru Sholihah") == teacherNameIdentity("Guru Sholehah") {
		t.Fatal("different spelling guessed")
	}
}
