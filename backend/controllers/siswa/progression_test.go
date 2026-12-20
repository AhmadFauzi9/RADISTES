package siswa

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

func TestStudentProgressionValidation(t *testing.T) {
	for _, call := range []func(*httptest.ResponseRecorder){
		func(w *httptest.ResponseRecorder) {
			Controller{}.Alumni(w, httptest.NewRequest("GET", "/alumni", nil), models.Account{})
		},
		func(w *httptest.ResponseRecorder) {
			Controller{}.ProgressionCandidates(w, httptest.NewRequest("GET", "/siswa/perkembangan", nil), models.Account{})
		},
		func(w *httptest.ResponseRecorder) {
			Controller{}.AdvanceStudent(w, httptest.NewRequest("POST", "/siswa/1/perkembangan", nil), models.Account{})
		},
	} {
		w := httptest.NewRecorder()
		call(w)
		if w.Code != 403 {
			t.Fatal(w.Code)
		}
	}
	for _, q := range []string{"halaman=0", "batas=1000", "tahun_id=-1"} {
		w := httptest.NewRecorder()
		Controller{}.Alumni(w, httptest.NewRequest("GET", "/alumni?"+q, nil), models.Account{Admin: true})
		if w.Code != 400 {
			t.Fatal(q, w.Code)
		}
	}
}

func TestStudentProgressionMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_STUDENT_PROGRESSION_TEST_DSN")
	if dsn == "" {
		t.Skip("requires a fresh empty _test_dev database")
	}
	cfg, e := mysql.ParseDSN(dsn)
	if e != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("invalid test database")
	}
	db, e := sql.Open("mysql", dsn)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	ctx := context.Background()
	var count int
	if e = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); e != nil || count != 0 {
		t.Fatal("must use empty test database", e)
	}
	if e = migrations.Apply(ctx, db); e != nil {
		t.Fatal(e)
	}
	insert := func(q string, args ...any) uint64 {
		t.Helper()
		r, err := db.Exec(q, args...)
		if err != nil {
			t.Fatal(q, err)
		}
		id, err := r.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		return uint64(id)
	}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.Exec(q, args...); err != nil {
			t.Fatal(q, err)
		}
	}
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('progress-admin','Admin Fiktif',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	teacher := insert(`INSERT INTO guru(nama) VALUES('Guru Fiktif')`)
	waliAccount := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES(?,'wali-uji','Wali Uji',FALSE,?,?)`, teacher, make([]byte, 16), make([]byte, 32))
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2096/2097')`)
	target := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2097/2098')`)
	skipYear := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2098/2099')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GENAP','STS')`, year)
	classes := map[string]uint64{}
	for _, code := range []string{"9Z", "7A", "7B", "8A", "9A"} {
		classes[code] = insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,?)`, year, code)
	}
	for _, code := range []string{"7A", "7B", "8A", "8B", "9A"} {
		exec(`INSERT INTO master_kelas(kode) VALUES(?)`, code)
	}
	seq := 0
	student := func(code string) (uint64, string) {
		seq++
		nis := fmt.Sprintf("PROMO%03d", seq)
		id := insert(`INSERT INTO siswa(nis,nama,lp,nama_orang_tua) VALUES(?,?,'L','Orang Tua Fiktif')`, nis, "Siswa Fiktif "+nis)
		insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan,aktif) VALUES(?,?,?,?,TRUE)`, period, classes[code], id, seq)
		return id, nis
	}
	id, nis := student("7A")
	unselected, _ := student("7A")
	eighth, eighthNIS := student("8A")
	graduate, graduateNIS := student("9A")
	exec(`INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai) VALUES(?,?,?,'uji',88)`, period, classes["7A"], id)
	exec(`INSERT INTO kunci_leger(periode_id,rombel_id,terkunci,diperbarui_pada) VALUES(?,?,TRUE,UTC_TIMESTAMP(6))`, period, classes["7A"])
	input := services.StudentProgressionInput{Mode: "naik", TargetYear: target, TargetClass: "8B", NIS: nis}
	for _, key := range []string{strings.Repeat("a", 32), strings.Repeat("a", 32), strings.Repeat("b", 32)} {
		if e = services.AdvanceStudentOnce(ctx, db, admin, key, id, classes["7A"], period, input); e != nil {
			t.Fatal("promotion/replay", e)
		}
	}
	var targetPeriod, targetClass uint64
	if e = db.QueryRow(`SELECT k.periode_id,k.rombel_id FROM keanggotaan_rombel k JOIN periode_penilaian p ON p.id=k.periode_id JOIN rombel r ON r.id=k.rombel_id WHERE k.siswa_id=? AND p.tahun_ajaran_id=? AND p.semester='GANJIL' AND r.kode='8B'`, id, target).Scan(&targetPeriod, &targetClass); e != nil {
		t.Fatal("target", e)
	}
	db.QueryRow(`SELECT COUNT(*) FROM perkembangan_siswa WHERE siswa_id=?`, id).Scan(&count)
	if count != 1 {
		t.Fatal("duplicate progression")
	}
	db.QueryRow(`SELECT COUNT(*) FROM nilai_leger WHERE siswa_id=? AND periode_id=?`, id, targetPeriod).Scan(&count)
	if count != 0 {
		t.Fatal("grades copied")
	}
	var value float64
	db.QueryRow(`SELECT nilai FROM nilai_leger WHERE siswa_id=? AND periode_id=?`, id, period).Scan(&value)
	if value != 88 {
		t.Fatal("old grade changed")
	}
	db.QueryRow(`SELECT COUNT(*) FROM keanggotaan_rombel WHERE siswa_id=? AND periode_id=? AND aktif=TRUE`, id, period).Scan(&count)
	if count != 1 {
		t.Fatal("historical roster ended")
	}
	db.QueryRow(`SELECT COUNT(*) FROM perkembangan_siswa WHERE siswa_id=?`, unselected).Scan(&count)
	if count != 0 {
		t.Fatal("unselected student processed")
	}
	bad := input
	bad.TargetClass = "8A"
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("c", 32), id, classes["7A"], period, bad); e == nil {
		t.Fatal("different destination accepted")
	}
	bad = input
	bad.TargetYear = skipYear
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("d", 32), id, classes["7A"], period, bad); e == nil {
		t.Fatal("skipped year accepted")
	}
	bad = input
	bad.TargetClass = "9A"
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("e", 32), id, classes["7A"], period, bad); e == nil {
		t.Fatal("skipped grade accepted")
	}
	bad = input
	bad.TargetClass = "8Z"
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("5", 32), id, classes["7A"], period, bad); e == nil || !strings.Contains(e.Error(), "Master Kelas") {
		t.Fatal("missing master", e)
	}
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("6", 32), id, classes["7A"], period, services.StudentProgressionInput{Mode: "lulus", NIS: nis}); e == nil {
		t.Fatal("grade7 graduated")
	}
	if e = services.AdvanceStudentOnce(ctx, db, waliAccount, strings.Repeat("f", 32), id, classes["7A"], period, input); !errors.Is(e, services.ErrGradeForbidden) {
		t.Fatal("wali role", e)
	}
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("1", 32), eighth, classes["8A"], period, services.StudentProgressionInput{Mode: "naik", TargetYear: target, TargetClass: "9A", NIS: eighthNIS}); e != nil {
		t.Fatal("8 to9", e)
	}
	gradInput := services.StudentProgressionInput{Mode: "lulus", NIS: graduateNIS}
	for i := 0; i < 2; i++ {
		if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("2", 32), graduate, classes["9A"], period, gradInput); e != nil {
			t.Fatal("graduation/replay", e)
		}
	}
	if e = services.AddStudent(ctx, db, services.StudentInput{NIS: graduateNIS, Name: "Siswa Fiktif " + graduateNIS, Gender: "L", Year: "2097/2098", Semester: "GANJIL", Class: "9A"}); e == nil || !strings.Contains(e.Error(), "alumni") {
		t.Fatal("alumni admitted as active", e)
	}
	if e = services.CleanupStudentOnce(ctx, db, admin, strings.Repeat("3", 32), graduate, services.StudentCleanupInput{ClassID: classes["9A"], PeriodID: period, Scope: "identitas", NIS: graduateNIS}); e == nil || !strings.Contains(e.Error(), "alumni") {
		t.Fatal("alumni identity deleted", e)
	}
	// Another active future membership prevents accidental graduation.
	future, futureNIS := student("9A")
	insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan,aktif) VALUES(?,?,?,?,TRUE)`, targetPeriod, targetClass, future, 99)
	if e = services.AdvanceStudentOnce(ctx, db, admin, strings.Repeat("4", 32), future, classes["9A"], period, services.StudentProgressionInput{Mode: "lulus", NIS: futureNIS}); e == nil || !strings.Contains(e.Error(), "setelah kelulusan") {
		t.Fatal("future membership", e)
	}
	for i := 0; i < 10; i++ {
		sid, snis := student("9A")
		if e = services.AdvanceStudentOnce(ctx, db, admin, fmt.Sprintf("%032x", 100+i), sid, classes["9A"], period, services.StudentProgressionInput{Mode: "lulus", NIS: snis}); e != nil {
			t.Fatal(e)
		}
	}
	readAlumni := func(q string) map[string]any {
		t.Helper()
		w := httptest.NewRecorder()
		Controller{DB: db}.Alumni(w, httptest.NewRequest("GET", "/alumni?"+q, nil), models.Account{ID: admin, Admin: true})
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		var result map[string]any
		json.Unmarshal(w.Body.Bytes(), &result)
		return result
	}
	a := readAlumni("")
	if a["total"] != float64(11) || len(a["alumni"].([]any)) != 10 {
		t.Fatal("alumni pagination", a)
	}
	if len(readAlumni("halaman=2")["alumni"].([]any)) != 1 {
		t.Fatal("alumni page2")
	}
	if readAlumni("cari=" + graduateNIS)["total"] != float64(1) {
		t.Fatal("alumni search")
	}
	if readAlumni(fmt.Sprintf("tahun_id=%d", target))["total"] != float64(0) {
		t.Fatal("alumni year filter")
	}
	// Transfer information is a short note on the student's existing detail.
	exec(`UPDATE kunci_leger SET terkunci=FALSE WHERE periode_id=? AND rombel_id=?`, period, classes["7A"])
	w := httptest.NewRecorder()
	Controller{DB: db}.StudentUpdates(w, httptest.NewRequest("GET", fmt.Sprintf("/siswa/pembaruan?periode_id=%d", period), nil), models.Account{ID: admin, Admin: true})
	if w.Code != 200 || !strings.Contains(w.Body.String(), `"status_tahun":"naik"`) || !strings.Contains(w.Body.String(), `"status_tahun":"lulus"`) {
		t.Fatal("source status badges", w.Code, w.Body.String())
	}
	w = httptest.NewRecorder()
	Controller{DB: db}.StudentUpdates(w, httptest.NewRequest("GET", fmt.Sprintf("/siswa/pembaruan?periode_id=%d", targetPeriod), nil), models.Account{ID: admin, Admin: true})
	if w.Code != 200 || strings.Contains(w.Body.String(), graduateNIS) {
		t.Fatal("alumni in next year", w.Code, w.Body.String())
	}
	if _, e = services.EndStudentMembership(ctx, db, unselected, classes["7A"], period); e != nil {
		t.Fatal(e)
	}
	var movedNIS string
	db.QueryRow(`SELECT nis FROM siswa WHERE id=?`, unselected).Scan(&movedNIS)
	if e = services.AddStudent(ctx, db, services.StudentInput{NIS: movedNIS, Name: "Siswa Fiktif " + movedNIS, Gender: "L", Year: "2096/2097", Semester: "GENAP", Class: "7B"}); e != nil {
		t.Fatal(e)
	}
	readNote := func(class uint64, actor models.Account) (int, string) {
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", fmt.Sprintf("/siswa/%d/perpindahan?periode_id=%d&rombel_id=%d", unselected, period, class), nil)
		r.SetPathValue("id", fmt.Sprint(unselected))
		Controller{DB: db}.StudentTransferNote(w, r, actor)
		return w.Code, w.Body.String()
	}
	if code, note := readNote(classes["7B"], models.Account{ID: admin, Admin: true}); code != 200 || !strings.Contains(note, "Pindahan dari 7A") {
		t.Fatal(code, note)
	}
	if code, _ := readNote(classes["7B"], models.Account{ID: waliAccount}); code != 403 {
		t.Fatal("teacher leaked transfer note", code)
	}
	insert(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES(?,?,?)`, period, classes["7B"], teacher)
	if code, note := readNote(classes["7B"], models.Account{ID: waliAccount, GuruID: sql.NullInt64{Int64: int64(teacher), Valid: true}}); code != 200 || !strings.Contains(note, "7A") {
		t.Fatal("assigned wali", code, note)
	}
	if _, e = services.EndStudentMembership(ctx, db, unselected, classes["7B"], period); e != nil {
		t.Fatal(e)
	}
	if e = services.AddStudent(ctx, db, services.StudentInput{NIS: movedNIS, Name: "Siswa Fiktif " + movedNIS, Gender: "L", Year: "2096/2097", Semester: "GENAP", Class: "7A"}); e != nil {
		t.Fatal(e)
	}
	if code, note := readNote(classes["7A"], models.Account{ID: admin, Admin: true}); code != 200 || !strings.Contains(note, "Pindahan dari 7B") {
		t.Fatal("return transfer", code, note)
	}
}
