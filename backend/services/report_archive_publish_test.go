package services

import (
	"context"
	"testing"

	"radistes/backend/models"
)

func TestPublishReportArchiveRejectsTemplateBeforeDatabase(t *testing.T) {
	for _, template := range []string{"", "raport-sts-v0", "raport-sts-v2"} {
		_, _, err := PublishReportArchive(context.Background(), nil, models.Account{Admin: true}, 1, 2, [32]byte{}, "", template, nil)
		if err == nil {
			t.Fatalf("template %q accepted", template)
		}
	}
}

func TestReportArchiveSourceMinimum(t *testing.T) {
	zero := 0.0
	base := func() reportArchiveSource {
		return reportArchiveSource{
			FormatVersion: 1, PeriodID: 1, ClassID: 2, Year: "2026/2027", Semester: "GANJIL", Class: "7A",
			Catalog:  SubjectCatalog{Initialized: true, Items: []SubjectCatalogItem{{ID: "ipa", Active: true}}},
			Settings: ReportSettings{Data: map[string]string{"namaMadrasah": "Sekolah Uji", "judulRaport": "Raport", "tglRaport": "1 Januari", "kepalaMadrasah": "Kepala Uji", "semester": "GANJIL"}},
			Wali:     &archiveSourceWali{ID: 1, Name: "Wali Uji"}, Students: []archiveSourceStudent{{ID: 3, NIS: "001", Name: "Siswa Uji"}},
			Grades: []archiveSourceGrade{{StudentID: 3, Subject: "ipa", Value: &zero}},
		}
	}
	if err := validateReportArchiveSource(base()); err != nil {
		t.Fatalf("zero or optional gender rejected: %v", err)
	}
	missing := base()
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
