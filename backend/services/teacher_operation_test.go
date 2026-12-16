package services

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
	"strings"
	"testing"
)

func TestTeacherOperationsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_TEACHER_ONCE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_TEACHER_ONCE_TEST_DB_DSN to fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("invalid database")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "key"))
	var count int
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	for _, q := range []string{`INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES(1,'admin-uji','Admin Uji',1,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`, `INSERT INTO tahun_ajaran(nama) VALUES('2090/2091')`, `INSERT INTO master_kelas(kode) VALUES('7A')`} {
		if _, err = db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	op := func(key, kind string, payload any) *IdempotentOperation {
		t.Helper()
		v, e := NewTeacherOperation(1, key, kind, payload)
		if e != nil {
			t.Fatal(e)
		}
		return v
	}
	if _, err = db.Exec(`UPDATE akun SET is_superadmin=TRUE WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	add := op(strings.Repeat("a", 32), "guru.tambah", []string{"35", "Guru Sintetis"})
	out := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() { out <- RegisterMapelTeacher(ctx, db, "35", "Guru Sintetis", "", add) }()
	}
	if a, b := <-out, <-out; a != nil || b != nil {
		t.Fatalf("concurrent add %v %v", a, b)
	}
	var teacher uint64
	if err = db.QueryRow(`SELECT id FROM guru WHERE kode_kurikulum='35'`).Scan(&teacher); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM akun WHERE guru_id=?`, teacher).Scan(&count); err != nil || count != 1 {
		t.Fatalf("account count %d %v", count, err)
	}
	changed := op(add.Key, "guru.tambah", []string{"36", "Guru Berbeda"})
	if err = RegisterMapelTeacher(ctx, db, "36", "Guru Berbeda", "", changed); !errors.Is(err, ErrOperationMismatch) {
		t.Fatalf("changed request %v", err)
	}
	if _, err = SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: true}}, 0); err != nil {
		t.Fatal(err)
	}
	rows := []MapelInput{{Code: "35", Name: "Guru Sintetis", Class: "7A", Subject: "ipa"}}
	save := op(strings.Repeat("b", 32), "guru.penugasan", rows)
	for i := 0; i < 2; i++ {
		if err = SaveMapelAssignmentsChecked(ctx, db, "2090/2091", "GANJIL", append([]MapelInput(nil), rows...), "", "", nil, save); err != nil {
			t.Fatal(err)
		}
	}
	var assignment uint64
	if err = db.QueryRow(`SELECT id FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=1`, teacher).Scan(&assignment); err != nil {
		t.Fatal(err)
	}
	if err = DeleteTeacher(ctx, db, teacher, op(strings.Repeat("c", 32), "guru.hapus", teacher)); !errors.Is(err, ErrTeacherAssigned) {
		t.Fatalf("active teacher removed: %v", err)
	}
	ids := []uint64{assignment}
	editInput := TeacherEditInput{Year: "2090/2091", Semester: "GANJIL", Name: "Guru Sintetis Baru", SchoolCode: "35", OriginalName: "Guru Sintetis", OriginalSchoolCode: "35", OriginalAssignmentIDs: &ids, Assignments: []TeacherEditAssignment{{Class: "7A", Subject: "ipa"}}}
	edit := op(strings.Repeat("2", 32), "guru.edit", editInput)
	for i := 0; i < 2; i++ {
		if err = EditTeacherWithAssignments(ctx, db, teacher, editInput, edit); err != nil {
			t.Fatalf("edit replay %v", err)
		}
	}
	end := op(strings.Repeat("d", 32), "guru.akhiri_penugasan", assignment)
	for i := 0; i < 2; i++ {
		go func() { out <- EndMapelAssignment(ctx, db, assignment, end) }()
	}
	if a, b := <-out, <-out; a != nil || b != nil {
		t.Fatalf("concurrent assignment deletion %v %v", a, b)
	}
	if _, err = db.Exec(`INSERT INTO draft_penilaian(penugasan_id) VALUES(?)`, assignment); err != nil {
		t.Fatal(err)
	}
	if err = DeleteTeacher(ctx, db, teacher, op(strings.Repeat("e", 32), "guru.hapus", teacher)); !errors.Is(err, ErrTeacherHistory) {
		t.Fatalf("history deleted %v", err)
	}
	if _, kindResult, err := ReadAdminOperation(ctx, db, 1, end.Key); err != nil || string(kindResult) != `{"ok":true}` {
		t.Fatalf("status %s %v", kindResult, err)
	}
	second := op(strings.Repeat("f", 32), "guru.tambah", []string{"36", "Guru Kedua"})
	if err = RegisterMapelTeacher(ctx, db, "36", "Guru Kedua", "", second); err != nil {
		t.Fatal(err)
	}
	var id uint64
	if err = db.QueryRow(`SELECT id FROM guru WHERE kode_kurikulum='36'`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	del := op(strings.Repeat("1", 32), "guru.hapus", id)
	for i := 0; i < 2; i++ {
		go func() { out <- DeleteTeacher(ctx, db, id, del) }()
	}
	if a, b := <-out, <-out; a != nil || b != nil {
		t.Fatalf("concurrent teacher deletion %v %v", a, b)
	}
	if result, e := CloseTeacherOperation(ctx, db, 1, del.Key); e != nil || result["status"] != "selesai" {
		t.Fatalf("close completed %v %v", result, e)
	}
	closedKey := strings.Repeat("3", 32)
	for i := 0; i < 2; i++ {
		if result, e := CloseTeacherOperation(ctx, db, 1, closedKey); e != nil || result["status"] != "dibatalkan" {
			t.Fatalf("cancel %v %v", result, e)
		}
	}
	if e := EndMapelAssignment(ctx, db, assignment, op(closedKey, "guru.akhiri_penugasan", assignment)); !errors.Is(e, ErrOperationMismatch) {
		t.Fatalf("late request accepted %v", e)
	}
	missing := op(strings.Repeat("4", 32), "guru.akhiri_penugasan", uint64(999999))
	for i := 0; i < 2; i++ {
		var failure *TeacherMutationFailure
		if e := EndMapelAssignment(ctx, db, 999999, missing); !errors.As(e, &failure) || failure.Status != 404 {
			t.Fatalf("recorded failure %v", e)
		}
	}
	if result, e := CloseTeacherOperation(ctx, db, 1, missing.Key); e != nil || result["status"] != "gagal" {
		t.Fatalf("failed row closure %v %v", result, e)
	}
	if _, err = db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	if err = RegisterMapelTeacher(ctx, db, "35", "Guru Sintetis", "", add); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("inactive replay %v", err)
	}
}
