package services

import (
	"bytes"
	"context"
	"testing"

	"radistes/backend/models"
)

func TestArchiveOperationPayloadBindsDocumentsAndContext(t *testing.T) {
	a := []archiveUpload{{StudentID: 2, PDF: []byte("dua")}, {StudentID: 1, PDF: []byte("satu")}}
	b := []archiveUpload{{StudentID: 1, PDF: []byte("satu")}, {StudentID: 2, PDF: []byte("dua")}}
	first, err := archiveOperationPayload(1, 2, [32]byte{1}, " alasan ", "v3", a)
	if err != nil {
		t.Fatal(err)
	}
	reordered, err := archiveOperationPayload(1, 2, [32]byte{1}, "alasan", "v3", b)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(first, reordered) {
		t.Fatal("urutan dokumen mengubah identitas")
	}
	b[0].PDF = []byte("beda")
	changed, err := archiveOperationPayload(1, 2, [32]byte{1}, "alasan", "v3", b)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(first, changed) {
		t.Fatal("perubahan PDF tidak terikat pada identitas")
	}
	changed, err = archiveOperationPayload(1, 3, [32]byte{1}, "alasan", "v3", a)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(first, changed) {
		t.Fatal("perubahan rombel tidak terikat pada identitas")
	}
}

func TestPublishReportArchiveRejectsTemplateBeforeDatabase(t *testing.T) {
	for _, template := range []string{"", "raport-sts-v0", "raport-sts-v1"} {
		_, _, err := PublishReportArchive(context.Background(), nil, models.Account{Admin: true}, 1, 2, [32]byte{}, "", template, nil)
		if err == nil {
			t.Fatalf("template %q accepted", template)
		}
	}
}

func TestReportArchiveSourceMinimum(t *testing.T) {
	valid := 70.0
	base := func() reportArchiveSource {
		return reportArchiveSource{
			FormatVersion: 1, PeriodID: 1, ClassID: 2, Year: "2026/2027", Semester: "GANJIL", Class: "7A",
			Catalog:  SubjectCatalog{Initialized: true, Items: []SubjectCatalogItem{{ID: "ipa", Active: true}}},
			Settings: ReportSettings{Data: map[string]string{"namaMadrasah": "Sekolah Uji", "judulRaport": "Raport", "tglRaport": "1 Januari", "kepalaMadrasah": "Kepala Uji", "semester": "GANJIL", "logoKop": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aL8AAAAASUVORK5CYII="}},
			Wali:     &archiveSourceWali{ID: 1, Name: "Wali Uji"}, Students: []archiveSourceStudent{{ID: 3, NIS: "001", Name: "Siswa Uji"}},
			Grades: []archiveSourceGrade{{StudentID: 3, Subject: "ipa", Value: &valid}},
		}
	}
	if err := validateReportArchiveSource(base()); err != nil {
		t.Fatalf("valid grade or optional gender rejected: %v", err)
	}
	for _, score := range []float64{0, -1, 101} {
		invalid := base()
		invalid.Grades[0].Value = &score
		if err := validateReportArchiveSource(invalid); err == nil {
			t.Fatalf("invalid report grade %v accepted", score)
		}
	}
	missing := base()
	missing.Settings.Data["logoKop"] = ""
	if err := validateReportArchiveSource(missing); err == nil {
		t.Fatal("missing logo accepted")
	}
	missing = base()
	missing.Settings.Data["logoKop"] = "bukan gambar"
	if err := validateReportArchiveSource(missing); err == nil {
		t.Fatal("invalid logo accepted")
	}
	missing = base()
	missing.Grades = nil
	if err := validateReportArchiveSource(missing); err == nil {
		t.Fatal("missing grade accepted")
	}
	missing = base()
	missing.Settings.Data["judulRaport"] = ""
	if err := validateReportArchiveSource(missing); err == nil {
		t.Fatal("missing title accepted")
	}
	missing = base()
	missing.Students = append(missing.Students, missing.Students[0])
	if err := validateReportArchiveSource(missing); err == nil {
		t.Fatal("duplicate student accepted")
	}
	missing = base()
	missing.Settings.Data["semester"] = "GENAP"
	if err := validateReportArchiveSource(missing); err == nil {
		t.Fatal("wrong semester accepted")
	}
}

func TestArchiveSubjectGradePAIFallback(t *testing.T) {
	a, b := 80.0, 90.0
	grades := map[string]*float64{"aqidah": &a, "fiqih": &b}
	if score := archiveSubjectGrade(grades, "pai"); score == nil || *score != 85 {
		t.Fatalf("fallback = %v", score)
	}
	grades["pai"] = nil
	if score := archiveSubjectGrade(grades, "pai"); score != nil {
		t.Fatal("explicit empty parent was overwritten")
	}
}
