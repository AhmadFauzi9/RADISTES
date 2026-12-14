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
}
