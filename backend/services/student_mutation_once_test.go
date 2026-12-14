package services

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestStudentMutationsOnceMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_STUDENT_ONCE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_STUDENT_ONCE_TEST_DB_DSN to a fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("database uji tidak valid")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	var tables int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&tables); err != nil || tables != 0 {
		t.Fatal("database uji harus kosong")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	insert := func(q string, args ...any) uint64 {
		t.Helper()
		r, e := db.ExecContext(ctx, q, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := r.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES ('admin-uji','Admin Uji',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	teacher := insert(`INSERT INTO guru(kode,nama) VALUES ('guru-uji','Guru Uji')`)
	other := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'guru-uji','Guru Uji',FALSE,?,?)`, teacher, make([]byte, 16), make([]byte, 32))
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2090/2091')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year)
	insert(`INSERT INTO master_kelas(kode) VALUES ('7A')`)
	catalog := []SubjectCatalogItem{{ID: "ipa-uji", Name: "IPA Uji", Code: "IPA", Active: true}}
	const catalogKey = "catalog-proses-uji-001"
	catalogResults := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			revision, e := SaveSubjectCatalogOnce(ctx, db, admin, catalogKey, catalog, 0)
			if e == nil && revision != 1 {
				e = errors.New("revisi katalog tidak sesuai")
			}
			catalogResults <- e
		}()
	}
	if a, b := <-catalogResults, <-catalogResults; a != nil || b != nil {
		t.Fatalf("concurrent catalog: %v / %v", a, b)
	}
	changedCatalog := []SubjectCatalogItem{{ID: "ipa-uji", Name: "IPA Berubah", Code: "IPA", Active: true}}
	if _, err = SaveSubjectCatalogOnce(ctx, db, admin, catalogKey, changedCatalog, 0); err == nil {
		t.Fatal("catalog key reused with different payload")
	}
	if _, err = SaveSubjectCatalogOnce(ctx, db, other, "catalog-guru-uji-001", catalog, 1); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("teacher changed catalog: %v", err)
	}
	if _, err = SaveSubjectCatalog(ctx, db, changedCatalog, 1); err != nil {
		t.Fatal(err)
	}
	if revision, e := SaveSubjectCatalogOnce(ctx, db, admin, catalogKey, catalog, 0); e != nil || revision != 1 {
		t.Fatalf("catalog replay: %d %v", revision, e)
	}
	latest, err := ReadSubjectCatalog(ctx, db)
	if err != nil || latest.Revision != 2 || len(latest.Items) != 1 || latest.Items[0].Name != "IPA Berubah" {
		t.Fatalf("catalog replay changed later revision: %#v %v", latest, err)
	}
	if kind, result, e := ReadAdminOperation(ctx, db, admin, catalogKey); e != nil || kind != "mata_pelajaran.simpan" || string(result) != `{"revision":1}` {
		t.Fatalf("catalog status: %s %s %v", kind, result, e)
	}
	if result, e := CloseSubjectCatalogOperation(ctx, db, admin, catalogKey); e != nil || result["status"] != "selesai" {
		t.Fatalf("close committed catalog: %#v %v", result, e)
	}
	const closedCatalogKey = "catalog-dibatalkan-uji-001"
	if result, e := CloseSubjectCatalogOperation(ctx, db, admin, closedCatalogKey); e != nil || result["status"] != "dibatalkan" {
		t.Fatalf("close pending catalog: %#v %v", result, e)
	}
	if _, e := SaveSubjectCatalogOnce(ctx, db, admin, closedCatalogKey, catalog, 2); e == nil {
		t.Fatal("delayed cancelled catalog accepted")
	}
	if _, e := CloseSubjectCatalogOperation(ctx, db, other, closedCatalogKey); !errors.Is(e, ErrGradeForbidden) {
		t.Fatalf("teacher closed catalog operation: %v", e)
	}
	input := StudentInput{NIS: "12345", Name: "Siswa Uji", Gender: "L", Class: "7A", Year: "2090/2091", Semester: "GANJIL"}
	const key = "tambah-siswa-uji-001"
	if err = AddStudentOnce(ctx, db, other, key, input); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("guru add: %v", err)
	}
	outcomes := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() { outcomes <- AddStudentOnce(ctx, db, admin, key, input) }()
	}
	if a, b := <-outcomes, <-outcomes; a != nil || b != nil {
		t.Fatalf("concurrent add: %v / %v", a, b)
	}
	changed := input
	changed.Name = "Siswa Lain"
	if err = AddStudentOnce(ctx, db, admin, key, changed); err == nil {
		t.Fatal("same key accepted different input")
	}
	kind, result, err := ReadAdminOperation(ctx, db, admin, key)
	if err != nil || kind != "siswa.tambah" || string(result) != `{"ok":true}` {
		t.Fatalf("operation status: %s %s %v", kind, result, err)
	}
	if _, _, err = ReadAdminOperation(ctx, db, other, key); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("operation leaked: %v", err)
	}
	finished, err := CancelStudentOperation(ctx, db, admin, key)
	if err != nil || finished["status"] != "selesai" || finished["jenis"] != "siswa.tambah" {
		t.Fatalf("cancel committed operation: %#v %v", finished, err)
	}
	const cancelledKey = "tambah-siswa-dibatalkan-001"
	for i := 0; i < 2; i++ {
		cancelled, cancelErr := CancelStudentOperation(ctx, db, admin, cancelledKey)
		if cancelErr != nil || cancelled["status"] != "dibatalkan" {
			t.Fatalf("cancel or retry: %#v %v", cancelled, cancelErr)
		}
	}
	late := input
	late.NIS = "99999"
	if err = AddStudentOnce(ctx, db, admin, cancelledKey, late); err == nil {
		t.Fatal("delayed cancelled operation was accepted")
	}
	var cancelledCount int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM siswa WHERE nis=?`, late.NIS).Scan(&cancelledCount); err != nil || cancelledCount != 0 {
		t.Fatalf("delayed cancelled operation changed data: %d %v", cancelledCount, err)
	}
	// Cancellation must wait for an earlier in-flight write and report its
	// committed result instead of claiming that the write was cancelled.
	const runningKey = "tambah-siswa-berjalan-001"
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	var lockID uint64
	if err = tx.QueryRowContext(ctx, `SELECT id FROM akun WHERE id=? FOR UPDATE`, admin).Scan(&lockID); err != nil {
		t.Fatal(err)
	}
	running := IdempotentOperation{AccountID: admin, Key: runningKey, Kind: "siswa.tambah", Payload: []byte(`{"uji":true}`)}
	if _, _, err = BeginIdempotentOperation(ctx, tx, running); err != nil {
		t.Fatal(err)
	}
	if err = CompleteIdempotentOperation(ctx, tx, running, []byte(`{"ok":true}`)); err != nil {
		t.Fatal(err)
	}
	cancelResult := make(chan map[string]any, 1)
	cancelError := make(chan error, 1)
	go func() {
		result, err := CancelStudentOperation(ctx, db, admin, runningKey)
		cancelResult <- result
		cancelError <- err
	}()
	select {
	case <-cancelResult:
		t.Fatal("cancellation did not wait for the running write")
	case <-time.After(150 * time.Millisecond):
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if result, cancelErr := <-cancelResult, <-cancelError; cancelErr != nil || result["status"] != "selesai" {
		t.Fatalf("cancel running: %#v %v", result, cancelErr)
	}
	var student, class uint64
	if err = db.QueryRowContext(ctx, `SELECT s.id,r.id FROM siswa s JOIN keanggotaan_rombel k ON k.siswa_id=s.id JOIN rombel r ON r.id=k.rombel_id WHERE s.nis=? AND k.aktif=TRUE`, input.NIS).Scan(&student, &class); err != nil {
		t.Fatal(err)
	}
	const endKey = "akhiri-siswa-uji-001"
	if err = EndStudentMembershipOnce(ctx, db, other, endKey, student, class, period); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("guru end: %v", err)
	}
	if err = EndStudentMembershipOnce(ctx, db, admin, endKey, student, class, period); err != nil {
		t.Fatal(err)
	}
	if err = AddStudent(ctx, db, input); err != nil {
		t.Fatal(err)
	}
	if err = EndStudentMembershipOnce(ctx, db, admin, endKey, student, class, period); err != nil {
		t.Fatalf("replay end: %v", err)
	}
	var active bool
	if err = db.QueryRowContext(ctx, `SELECT aktif FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=? AND siswa_id=?`, period, class, student).Scan(&active); err != nil || !active {
		t.Fatalf("replay ended new membership: %v %v", active, err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?)`, period, class, teacher); err != nil {
		t.Fatal(err)
	}
	old, first, later := "", "Kota Wali", "Kota Admin"
	expected := StudentEditExpectation{Biodata: models.Biodata{TempatLahir: &old}}
	const editKey = "edit-siswa-wali-uji-001"
	if err = EditStudentOnce(ctx, db, other, editKey, student, class, period, models.Biodata{TempatLahir: &first}, nil, expected); err != nil {
		t.Fatalf("wali edit: %v", err)
	}
	if status, e := ReadStudentEditOperation(ctx, db, other, editKey); e != nil || !strings.Contains(string(status), `"ok":true`) {
		t.Fatalf("wali status: %s %v", status, e)
	}
	if _, e := ReadStudentEditOperation(ctx, db, admin, editKey); !errors.Is(e, sql.ErrNoRows) {
		t.Fatalf("other account saw status: %v", e)
	}
	if err = EditStudent(ctx, db, models.Account{Admin: true}, student, class, period, models.Biodata{TempatLahir: &later}, nil); err != nil {
		t.Fatal(err)
	}
	if err = EditStudentOnce(ctx, db, other, editKey, student, class, period, models.Biodata{TempatLahir: &first}, nil, expected); err != nil {
		t.Fatalf("wali replay: %v", err)
	}
	var saved string
	if err = db.QueryRowContext(ctx, `SELECT tempat_lahir FROM siswa WHERE id=?`, student).Scan(&saved); err != nil || saved != later {
		t.Fatalf("wali replay overwrote later edit: %q %v", saved, err)
	}
	if err = EditStudentOnce(ctx, db, other, editKey, student, class, period, models.Biodata{TempatLahir: &later}, nil, expected); err == nil {
		t.Fatal("same edit key accepted different payload")
	}
	direct := "Kota Biodata"
	const biodataKey = "biodata-wali-uji-001"
	if err = SaveBiodataOnce(ctx, db, other, biodataKey, student, class, period, models.Biodata{TempatLahir: &direct}); err != nil {
		t.Fatal(err)
	}
	if err = EditStudent(ctx, db, models.Account{Admin: true}, student, class, period, models.Biodata{TempatLahir: &later}, nil); err != nil {
		t.Fatal(err)
	}
	if err = SaveBiodataOnce(ctx, db, other, biodataKey, student, class, period, models.Biodata{TempatLahir: &direct}); err != nil {
		t.Fatalf("biodata replay: %v", err)
	}
	if err = db.QueryRowContext(ctx, `SELECT tempat_lahir FROM siswa WHERE id=?`, student).Scan(&saved); err != nil || saved != later {
		t.Fatalf("biodata replay overwrote later edit: %q %v", saved, err)
	}
	if _, err = ReadStudentEditOperation(ctx, db, other, biodataKey); err != nil {
		t.Fatalf("biodata status: %v", err)
	}
	if _, err = db.ExecContext(ctx, `DELETE FROM penugasan_wali WHERE periode_id=? AND rombel_id=?`, period, class); err != nil {
		t.Fatal(err)
	}
	if err = EditStudentOnce(ctx, db, other, editKey, student, class, period, models.Biodata{TempatLahir: &first}, nil, expected); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("former wali replay: %v", err)
	}
	if _, e := ReadStudentEditOperation(ctx, db, other, editKey); !errors.Is(e, ErrGradeForbidden) {
		t.Fatalf("former wali status: %v", e)
	}
	if _, e := CancelStudentOperation(ctx, db, other, editKey); !errors.Is(e, ErrGradeForbidden) {
		t.Fatalf("former wali cancellation exposed committed result: %v", e)
	}
	if result, e := CloseStudentOperation(ctx, db, other, editKey); e != nil || len(result) != 1 || result["status"] != "ditutup" {
		t.Fatalf("former wali closure exposed details: %#v %v", result, e)
	}
	const closedKey = "wali-proses-ditutup-001"
	if result, e := CloseStudentOperation(ctx, db, other, closedKey); e != nil || len(result) != 1 || result["status"] != "ditutup" {
		t.Fatalf("close absent operation: %#v %v", result, e)
	}
	if result, e := CloseStudentOperation(ctx, db, other, closedKey); e != nil || len(result) != 1 || result["status"] != "ditutup" {
		t.Fatalf("repeat closure: %#v %v", result, e)
	}
	if result, e := CancelStudentOperation(ctx, db, other, "wali-belum-diterima-001"); e != nil || result["status"] != "dibatalkan" {
		t.Fatalf("former wali cancellation of absent operation: %#v %v", result, e)
	}
	if err = SaveBiodataOnce(ctx, db, other, biodataKey, student, class, period, models.Biodata{TempatLahir: &direct}); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("former wali biodata replay: %v", err)
	}
	imported, afterImport := "Kota Impor", "Kota Berikutnya"
	rows := []BiodataRow{{Row: 7, NIS: input.NIS, Rombel: input.Class, Biodata: models.Biodata{TempatLahir: &imported}}}
	const importKey = "impor-biodata-uji-001"
	if n, e := ImportBiodataOnce(ctx, db, admin, importKey, period, rows); e != nil || n != 1 {
		t.Fatalf("import: %d %v", n, e)
	}
	if e := EditStudent(ctx, db, models.Account{Admin: true}, student, class, period, models.Biodata{TempatLahir: &afterImport}, nil); e != nil {
		t.Fatal(e)
	}
	if n, e := ImportBiodataOnce(ctx, db, admin, importKey, period, rows); e != nil || n != 1 {
		t.Fatalf("import replay: %d %v", n, e)
	}
	if e := db.QueryRowContext(ctx, `SELECT tempat_lahir FROM siswa WHERE id=?`, student).Scan(&saved); e != nil || saved != afterImport {
		t.Fatalf("import replay overwrote later edit: %q %v", saved, e)
	}
	if _, e := ImportBiodataOnce(ctx, db, other, importKey, period, rows); !errors.Is(e, ErrGradeForbidden) {
		t.Fatalf("wali import: %v", e)
	}
	bad := []BiodataRow{{Row: 8, NIS: "tidak-ada", Rombel: input.Class, Biodata: models.Biodata{TempatLahir: &imported}}}
	if _, e := ImportBiodataOnce(ctx, db, admin, "impor-biodata-gagal-001", period, bad); e == nil {
		t.Fatal("invalid import accepted")
	}
	if _, _, e := ReadAdminOperation(ctx, db, admin, "impor-biodata-gagal-001"); !errors.Is(e, sql.ErrNoRows) {
		t.Fatalf("failed import left operation: %v", e)
	}
	adminValue := "Kota Edit Admin"
	adminExpected := StudentEditExpectation{Biodata: models.Biodata{TempatLahir: &afterImport}}
	const adminEditKey = "edit-admin-pindah-uji-001"
	if e := EditStudentOnce(ctx, db, admin, adminEditKey, student, class, period, models.Biodata{TempatLahir: &adminValue}, nil, adminExpected); e != nil {
		t.Fatal(e)
	}
	if ended, e := EndStudentMembership(ctx, db, student, class, period); e != nil || !ended {
		t.Fatalf("end membership: %v %v", ended, e)
	}
	if e := EditStudentOnce(ctx, db, admin, adminEditKey, student, class, period, models.Biodata{TempatLahir: &adminValue}, nil, adminExpected); e != nil {
		t.Fatalf("admin replay after membership ends: %v", e)
	}
	if _, e := ReadStudentEditOperation(ctx, db, admin, adminEditKey); e != nil {
		t.Fatalf("admin status after membership ends: %v", e)
	}
	if _, err = db.ExecContext(ctx, `UPDATE akun SET aktif=FALSE WHERE id=?`, admin); err != nil {
		t.Fatal(err)
	}
	if err = EndStudentMembershipOnce(ctx, db, admin, endKey, student, class, period); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("inactive account replay: %v", err)
	}
}
