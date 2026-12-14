package config_test

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"radister/backend/helper"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

func TestTeacherIDMigration(t *testing.T) {
	dsn := os.Getenv("RADISTER_TEACHER_SCHEMA_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_TEACHER_SCHEMA_TEST_DSN to an empty _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("requires a test database")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	var count int
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("requires an empty test database", err)
	}
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher-key"))
	for _, query := range []string{
		`CREATE TABLE schema_migrations(version VARCHAR(120) PRIMARY KEY,applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
		`INSERT INTO schema_migrations(version) VALUES('038_hapus_kode_guru.sql')`,
	} {
		if _, err = db.Exec(query); err != nil {
			t.Fatal(err)
		}
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	encrypted, err := helper.EncryptTeacherPassword("wali-lama-uji", "Sandi12")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO guru(id,kode,nama) VALUES(500,'wali-lama-uji','WARAS, S.Pd.I')`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO akun(guru_id,username,nama,salt,password_hash,password_guru_terenkripsi) VALUES(500,'waras','WARAS, S.Pd.I',UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)),?)`, encrypted); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`DELETE FROM schema_migrations WHERE version='038_hapus_kode_guru.sql'`); err != nil {
		t.Fatal(err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal("migration replay", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='guru' AND column_name='kode'`).Scan(&count); err != nil || count != 0 {
		t.Fatal("legacy column remains", err)
	}
	accounts, err := models.TeacherAccounts(ctx, db)
	if err != nil || len(accounts) != 1 || accounts[0].Code != "500" {
		t.Fatal("account lookup failed", err)
	}
	password, err := helper.DecryptTeacherPassword(accounts[0].Code, accounts[0].EncryptedPassword)
	if err != nil || password != "Sandi12" {
		t.Fatal("password was not preserved", err)
	}
	if err = services.RegisterMapelTeacher(ctx, db, "5", "H. Waras, S.Pd.I", ""); err != nil {
		t.Fatal("link existing wali", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM guru`).Scan(&count); err != nil || count != 1 {
		t.Fatal("created duplicate teacher", err)
	}
	if _, err = db.Exec(`INSERT INTO tahun_ajaran(nama) VALUES('2090/2091')`); err != nil {
		t.Fatal(err)
	}
	ids := []uint64{}
	if err = services.EditTeacherWithAssignments(ctx, db, 500, services.TeacherEditInput{Year: "2090/2091", Semester: "GANJIL", Name: "H. Waras, S.Pd.I", SchoolCode: "5", OriginalName: "WARAS, S.Pd.I", OriginalSchoolCode: "5", OriginalAssignmentIDs: &ids}); err != nil {
		t.Fatal("identity-only edit", err)
	}
	if _, err = db.Exec(`INSERT INTO master_kelas(kode) VALUES('7A')`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO master_mata_pelajaran(id,nama,kode,aktif,urutan) VALUES('ipa','IPA','IPA',TRUE,1)`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`UPDATE status_master_mata_pelajaran SET terinisialisasi=TRUE WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	if err = services.SaveMapelAssignments(ctx, db, "2090/2091", "GANJIL", []services.MapelInput{{Code: "5", Name: "WARAS, S.Pd.I", TeacherCode: "500", Class: "7A", Subject: "ipa"}}, "", ""); err != nil {
		t.Fatal("assignment after migration", err)
	}
	if _, err = db.Exec(`INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES(900,'admin-import','Admin Import',TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO master_kelas(kode) VALUES('7B')`); err != nil {
		t.Fatal(err)
	}
	batch := []services.MapelInput{
		{Code: "5", Name: "WARAS, S.Pd.I", Class: "7A", Subject: "ipa"},
		{Code: "5", Name: "WARAS, S.Pd.I", Class: "7Z", Subject: "ipa"},
		{Code: "5", Name: "WARAS, S.Pd.I", Class: "7B", Subject: "ipa"},
	}
	op, err := services.NewTeacherOperation(900, strings.Repeat("a", 32), "guru.penugasan", batch)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		result, e := services.ImportMapelAssignments(ctx, db, "2090/2091", "GANJIL", batch, op)
		if e != nil || result.Added != 1 || result.Skipped != 1 || len(result.Failed) != 1 || result.Failed[0].Row != 2 {
			t.Fatalf("partial import/replay: %+v %v", result, e)
		}
	}
	studentRows := []services.StudentImportRow{
		{RowNumber: 4, StudentInput: services.StudentInput{NIS: "UJI001", Name: "SISWA FIKTIF SATU", Class: "7A"}},
		{RowNumber: 5, StudentInput: services.StudentInput{NIS: "UJI002", Name: "SISWA FIKTIF DUA", Class: "7A"}},
		{RowNumber: 6, StudentInput: services.StudentInput{NIS: "UJI003", Name: "SISWA FIKTIF GAGAL", Class: "7Z"}},
	}
	for index, key := range []string{strings.Repeat("b", 32), strings.Repeat("c", 32), strings.Repeat("c", 32)} {
		result, e := services.ImportStudentsOnce(ctx, db, 900, key, "2090/2091", "GANJIL", studentRows)
		wantSkipped := 0
		if index > 0 {
			wantSkipped = 2
		}
		if e != nil || result.Imported != 2 || result.Skipped != wantSkipped || len(result.Failed) != 1 {
			t.Fatalf("student partial/skip/replay: %+v %v", result, e)
		}
	}
	var period, class, first, second uint64
	if err = db.QueryRow(`SELECT k.periode_id,k.rombel_id,s.id FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id WHERE s.nis='UJI001'`).Scan(&period, &class, &first); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(`SELECT id FROM siswa WHERE nis='UJI002'`).Scan(&second); err != nil {
		t.Fatal(err)
	}
	place := "KOTA FIKTIF"
	biodata := []services.BiodataRow{
		{Row: 4, NIS: "UJI001", Rombel: "7A", Biodata: models.Biodata{TempatLahir: &place}},
		{Row: 5, NIS: "TIDAKADA", Rombel: "7A", Biodata: models.Biodata{TempatLahir: &place}},
		{Row: 6, NIS: "UJI002", Rombel: "7A", Biodata: models.Biodata{TempatLahir: &place}},
	}
	for index, key := range []string{strings.Repeat("d", 32), strings.Repeat("e", 32), strings.Repeat("e", 32)} {
		result, e := services.ImportBiodataPartialOnce(ctx, db, 900, key, period, biodata)
		wantUpdated, wantSkipped := 2, 0
		if index > 0 {
			wantUpdated, wantSkipped = 0, 2
		}
		if e != nil || result.Updated != wantUpdated || result.Skipped != wantSkipped || len(result.Failed) != 1 || result.Failed[0].Row != 5 {
			t.Fatalf("biodata partial/skip/replay: %+v %v", result, e)
		}
	}
	score, revision := 80.0, uint64(0)
	grades := []services.LedgerCorrection{
		{RowNumber: 7, StudentID: first, Subject: "ipa", Score: &score, Revision: &revision},
		{RowNumber: 8, StudentID: 999999, Subject: "ipa", Score: &score, Revision: &revision},
		{RowNumber: 9, StudentID: second, Subject: "ipa", Score: &score, Revision: &revision},
	}
	for index, key := range []string{strings.Repeat("f", 32), strings.Repeat("1", 32), strings.Repeat("1", 32)} {
		result, e := services.ImportLedgerPartialOnce(ctx, db, models.Account{ID: 900, Admin: true}, period, class, grades, key)
		wantUpdated, wantSkipped := 2, 0
		if index > 0 {
			wantUpdated, wantSkipped = 0, 2
		}
		if e != nil || result.Updated != wantUpdated || result.Skipped != wantSkipped || len(result.Failed) != 1 || result.Failed[0].Row != 8 {
			t.Fatalf("DKN partial/skip/replay: %+v %v", result, e)
		}
	}
	for index, key := range []string{strings.Repeat("2", 32), strings.Repeat("3", 32), strings.Repeat("3", 32)} {
		result, e := services.ImportMasterClassOnce(ctx, db, 900, key, "2090/2091", "7C")
		wantUpdated, wantSkipped := 1, 0
		if index > 0 {
			wantUpdated, wantSkipped = 0, 1
		}
		if e != nil || result.Updated != wantUpdated || result.Skipped != wantSkipped || len(result.Failed) != 0 {
			t.Fatalf("class skip/replay: %+v %v", result, e)
		}
	}
}
