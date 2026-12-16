package services

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"radister/backend/helper"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestInactiveTeacherLifecycleMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_INACTIVE_TEACHER_TEST_DSN")
	if dsn == "" {
		t.Skip("requires an empty _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("invalid test database")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var count int
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("requires empty database", err)
	}
	ctx := context.Background()
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher-key"))
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES(1,'admin-uji','Admin Uji',TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`UPDATE akun SET is_superadmin=TRUE WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES(2,'admin-biasa','Admin Biasa',TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`); err != nil {
		t.Fatal(err)
	}
	if err = RegisterMapelTeacher(ctx, db, "35", "Fauzi Fiktif", ""); err != nil {
		t.Fatal(err)
	}
	var teacher, account uint64
	var username string
	var encrypted []byte
	if err = db.QueryRow(`SELECT g.id,a.id,a.username,a.password_guru_terenkripsi FROM guru g JOIN akun a ON a.guru_id=g.id WHERE g.kode_kurikulum='35'`).Scan(&teacher, &account, &username, &encrypted); err != nil {
		t.Fatal(err)
	}
	old, err := helper.DecryptTeacherPassword(strconv.FormatUint(teacher, 10), encrypted)
	if err != nil {
		t.Fatal(err)
	}
	op := func(char, kind string) *IdempotentOperation {
		v, e := NewTeacherOperation(1, strings.Repeat(char, 32), kind, teacher)
		if e != nil {
			t.Fatal(e)
		}
		return v
	}
	if err = DeleteInactiveTeacherLogin(ctx, db, teacher, op("a", "guru.hapus_permanen")); err == nil {
		t.Fatal("active login deleted")
	}
	note := "Guru sudah tidak mengajar.\nPindah tugas."
	deactivation, e := NewTeacherOperation(1, strings.Repeat("8", 32), "guru.hapus", struct {
		ID   uint64
		Note string
	}{teacher, note})
	if e != nil {
		t.Fatal(e)
	}
	for i := 0; i < 2; i++ {
		if err = DeactivateTeacherWithNote(ctx, db, teacher, note, deactivation); err != nil {
			t.Fatal(err)
		}
	}
	var savedNote string
	if err = db.QueryRow(`SELECT catatan_penghapusan FROM guru WHERE id=?`, teacher).Scan(&savedNote); err != nil || savedNote != note {
		t.Fatal("deactivation note missing", err)
	}
	changed, e := NewTeacherOperation(1, deactivation.Key, "guru.hapus", struct {
		ID   uint64
		Note string
	}{teacher, "Catatan lain"})
	if e != nil {
		t.Fatal(e)
	}
	if err = DeactivateTeacherWithNote(ctx, db, teacher, "Catatan lain", changed); !errors.Is(err, ErrOperationMismatch) {
		t.Fatal("changed note reused key", err)
	}
	if _, err = NormalizeTeacherDeletionNote(" "); err == nil {
		t.Fatal(err)
	}
	denied, e := NewTeacherOperation(2, strings.Repeat("z", 32), "guru.hapus_permanen", teacher)
	if e != nil {
		t.Fatal(e)
	}
	if err = DeleteInactiveTeacherLogin(ctx, db, teacher, denied); !errors.Is(err, ErrGradeForbidden) {
		t.Fatal("ordinary Admin accepted", err)
	}
	if _, _, err = Login(ctx, db, username, old); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("old password accepted: %v", err)
	}
	activation := op("b", "guru.aktifkan")
	if err = ActivateTeacherAccount(ctx, db, teacher, activation); err != nil {
		t.Fatal(err)
	}
	readPassword := func() string {
		t.Helper()
		var user string
		var data []byte
		if e := db.QueryRow(`SELECT username,password_guru_terenkripsi FROM akun WHERE id=? AND aktif=TRUE`, account).Scan(&user, &data); e != nil {
			t.Fatal(e)
		}
		if user != username {
			t.Fatal("username changed")
		}
		password, e := helper.DecryptTeacherPassword(strconv.FormatUint(teacher, 10), data)
		if e != nil || len(password) != 6 {
			t.Fatal("invalid password", e)
		}
		return password
	}
	fresh := readPassword()
	if fresh == old {
		t.Fatal("old password restored")
	}
	if _, _, err = Login(ctx, db, username, fresh); err != nil {
		t.Fatal("reactivated login failed", err)
	}
	if err = ActivateTeacherAccount(ctx, db, teacher, activation); err != nil {
		t.Fatal(err)
	}
	if readPassword() != fresh {
		t.Fatal("replay rotated password")
	}
	if err = ActivateTeacherAccount(ctx, db, teacher, op("c", "guru.aktifkan")); err != nil {
		t.Fatal(err)
	}
	if readPassword() != fresh {
		t.Fatal("already-active request rotated password")
	}
	// Repair an account previously activated by the old implementation.
	if _, err = db.Exec(`UPDATE akun SET password_guru_terenkripsi=NULL WHERE id=?`, account); err != nil {
		t.Fatal(err)
	}
	if err = ActivateTeacherAccount(ctx, db, teacher, op("d", "guru.aktifkan")); err != nil {
		t.Fatal(err)
	}
	repaired := readPassword()
	if _, _, err = Login(ctx, db, username, repaired); err != nil {
		t.Fatal("repaired login failed", err)
	}
	exec := func(query string, args ...any) uint64 {
		t.Helper()
		r, e := db.Exec(query, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := r.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	year := exec(`INSERT INTO tahun_ajaran(nama) VALUES('2091/2092')`)
	period := exec(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	class := exec(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	assignment := exec(`INSERT INTO penugasan_guru_mapel(periode_id,rombel_id,guru_id,mapel_kode,aktif) VALUES(?,?,?,'ipa',FALSE)`, period, class, teacher)
	exec(`INSERT INTO draft_penilaian(penugasan_id) VALUES(?)`, assignment)
	publication := exec(`INSERT INTO raport_penerbitan(periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) VALUES(?,?,1,?,UTC_TIMESTAMP(6),'uji',1,UNHEX(REPEAT('00',32)),0)`, period, class, account)
	student := exec(`INSERT INTO siswa(nis,nama,lp) VALUES('UJI001','SISWA FIKTIF','L')`)
	pdf := "%PDF-1.4 arsip fiktif"
	exec(`INSERT INTO raport_penerbitan_siswa(penerbitan_id,siswa_id,nis,nama,pdf_sha256,pdf_ukuran) VALUES(?,?,'UJI001','SISWA FIKTIF',UNHEX(SHA2(?,256)),?)`, publication, student, pdf, len(pdf))
	exec(`INSERT INTO raport_penerbitan_pdf_bagian(penerbitan_id,siswa_id,urutan,data_bagian) VALUES(?,?,0,?)`, publication, student, []byte(pdf))
	exec(`INSERT INTO raport_penerbitan_pelaku(penerbitan_id,nama) VALUES(?,'Fauzi Fiktif')`, publication)
	// Rerun migration after a simulated interrupted upgrade; snapshots backfill.
	exec(`DELETE FROM schema_migrations WHERE version='039_hapus_login_guru.sql'`)
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err = DeactivateTeacherAndAssignments(ctx, db, teacher); err != nil {
		t.Fatal(err)
	}
	deletion := op("e", "guru.hapus_permanen")
	for i := 0; i < 2; i++ {
		if err = DeleteInactiveTeacherLoginWithNote(ctx, db, teacher, "Akun login tidak dipakai lagi.", deletion); err != nil {
			t.Fatal("permanent deletion/replay", err)
		}
	}
	if err = db.QueryRow(`SELECT catatan_penghapusan FROM guru WHERE id=?`, teacher).Scan(&savedNote); err != nil || savedNote != "Akun login tidak dipakai lagi." {
		t.Fatal("permanent deletion note missing", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM akun WHERE id=?`, account).Scan(&count); err != nil || count != 0 {
		t.Fatal("login remains", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM guru WHERE id=? AND akun_dihapus_pada IS NOT NULL`, teacher).Scan(&count); err != nil || count != 1 {
		t.Fatal("identity lost", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM draft_penilaian WHERE penugasan_id=?`, assignment).Scan(&count); err != nil || count != 1 {
		t.Fatal("draft lost", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM sesi WHERE akun_id=?`, account).Scan(&count); err != nil || count != 0 {
		t.Fatal("session remains", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM raport_penerbitan p JOIN raport_penerbitan_pelaku a ON a.penerbitan_id=p.id WHERE p.id=? AND p.diterbitkan_oleh IS NULL AND a.nama='Fauzi Fiktif' AND a.guru_id=?`, publication, teacher).Scan(&count); err != nil || count != 1 {
		t.Fatal("publication identity lost", err)
	}
	versions, err := listReportArchiveVersions(ctx, db, models.Account{ID: 1, Admin: true}, period, class)
	if err != nil || len(versions) != 1 || versions[0].Actor != "Fauzi Fiktif" {
		t.Fatal("archive no longer readable", err)
	}
	document, e := readReportArchivePDF(ctx, db, models.Account{ID: 1, Admin: true}, publication, student)
	if e != nil || string(document.Data) != pdf {
		t.Fatal("archived PDF changed or unreadable", e)
	}
	pending, err := models.UnregisteredTeachers(ctx, db, 100)
	if err != nil || len(pending) != 0 {
		t.Fatal("deleted login would be reprovisioned", err)
	}
	if err = RegisterMapelTeacher(ctx, db, "35", "Fauzi Fiktif", ""); err == nil {
		t.Fatal("deleted login recreated")
	}
	if err = ActivateTeacherAccount(ctx, db, teacher, op("f", "guru.aktifkan")); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("deleted login reactivated", err)
	}
}
