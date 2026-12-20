package siswa

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

func TestMembershipHistoryValidation(t *testing.T) {
	for _, q := range []string{"periode_id=0", "periode_id=1&halaman=0", "periode_id=1&batas=1000", "periode_id=1&status=salah", "periode_id=1&rombel_id=-1", "periode_id=1&siswa_id=1"} {
		w := httptest.NewRecorder()
		Controller{}.MembershipHistory(w, httptest.NewRequest("GET", "/siswa/riwayat-keanggotaan?"+q, nil), models.Account{Admin: true})
		if w.Code != 400 {
			t.Fatalf("%s: %d", q, w.Code)
		}
	}
	w := httptest.NewRecorder()
	Controller{}.MembershipHistory(w, httptest.NewRequest("GET", "/siswa/riwayat-keanggotaan?periode_id=1", nil), models.Account{})
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
	w = httptest.NewRecorder()
	Controller{}.CleanupStudent(w, httptest.NewRequest("POST", "/siswa/1/pembersihan", nil), models.Account{})
	if w.Code != 403 {
		t.Fatal(w.Code)
	}
}

func TestMembershipCleanupMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_STUDENT_CLEANUP_TEST_DSN")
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
	var count int
	if e = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); e != nil || count != 0 {
		t.Fatal("test database must be empty", e)
	}
	ctx := context.Background()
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
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('cleanup-admin','Admin Fiktif',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2097/2098')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	otherPeriod := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GENAP','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	classB := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7B')`, year)
	teacher := insert(`INSERT INTO guru(nama) VALUES('Guru Cleanup Fiktif')`)
	assignment := insert(`INSERT INTO penugasan_guru_mapel(guru_id,periode_id,rombel_id,mapel_kode) VALUES(?,?,?,'uji')`, teacher, period, class)
	seq := 0
	student := func(active bool) uint64 {
		seq++
		id := insert(`INSERT INTO siswa(nis,nama,lp) VALUES(?,?,'L')`, fmt.Sprintf("CLEAN%03d", seq), fmt.Sprintf("Siswa Fiktif %03d", seq))
		insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan,aktif) VALUES(?,?,?,?,?)`, period, class, id, seq, active)
		return id
	}
	key := 0
	cleanup := func(id uint64, scope string) error {
		key++
		var nis string
		if e := db.QueryRow(`SELECT nis FROM siswa WHERE id=?`, id).Scan(&nis); e != nil {
			return e
		}
		return services.CleanupStudentOnce(ctx, db, admin, fmt.Sprintf("%032x", key), id, services.StudentCleanupInput{ClassID: class, PeriodID: period, Scope: scope, NIS: nis})
	}
	type historyResult struct {
		Total int              `json:"total"`
		Page  int              `json:"halaman"`
		Size  int              `json:"batas"`
		Items []map[string]any `json:"riwayat"`
	}
	read := func(q string) historyResult {
		t.Helper()
		w := httptest.NewRecorder()
		Controller{DB: db}.MembershipHistory(w, httptest.NewRequest("GET", fmt.Sprintf("/siswa/riwayat-keanggotaan?periode_id=%d&%s", period, q), nil), models.Account{ID: admin, Admin: true})
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		var result historyResult
		if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		return result
	}
	id := student(false)
	for i := 0; i < 12; i++ {
		insert(`INSERT INTO riwayat_keanggotaan(periode_id,rombel_id,siswa_id,diakhiri_pada,diaktifkan_pada) VALUES(?,?,?,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))`, period, class, id)
	}
	for i := 0; i < 11; i++ {
		next := student(i%2 == 0)
		insert(`INSERT INTO riwayat_keanggotaan(periode_id,rombel_id,siswa_id,diakhiri_pada) VALUES(?,?,?,UTC_TIMESTAMP(6))`, period, class, next)
	}
	if result := read(""); result.Total != 12 || len(result.Items) != 10 || result.Size != 10 {
		t.Fatalf("summary: %+v", result)
	}
	if result := read("halaman=2"); len(result.Items) != 2 {
		t.Fatalf("page2: %+v", result)
	}
	if result := read("cari=CLEAN001"); result.Total != 1 || result.Items[0]["jumlah_kejadian"] != float64(12) || result.Items[0]["aktif"] != false {
		t.Fatalf("group: %+v", result)
	}
	if result := read("status=aktif"); result.Total != 6 {
		t.Fatalf("status: %+v", result)
	}
	if result := read(fmt.Sprintf("rombel_id=%d", classB)); result.Total != 0 {
		t.Fatal(result)
	}
	if result := read(fmt.Sprintf("siswa_id=%d&rombel_id=%d&halaman=2", id, class)); result.Total != 12 || len(result.Items) != 2 {
		t.Fatalf("details: %+v", result)
	}
	exec(`UPDATE keanggotaan_rombel SET aktif=TRUE WHERE siswa_id=?`, id)
	if result := read("cari=CLEAN001"); result.Items[0]["aktif"] != true {
		t.Fatal("status must follow membership")
	}
	input := services.StudentCleanupInput{ClassID: class, PeriodID: period, Scope: "keanggotaan", NIS: "CLEAN001"}
	for i := 0; i < 2; i++ {
		if e = services.CleanupStudentOnce(ctx, db, admin, strings.Repeat("a", 32), id, input); e != nil {
			t.Fatal("cleanup/replay", e)
		}
	}
	if result := read("cari=CLEAN001"); result.Total != 0 {
		t.Fatal("history remains", result)
	}
	if e = db.QueryRow(`SELECT COUNT(*) FROM siswa WHERE id=?`, id).Scan(&count); e != nil || count != 1 {
		t.Fatal("identity removed by membership cleanup", e)
	}
	input.Scope = "identitas"
	if e = services.CleanupStudentOnce(ctx, db, admin, strings.Repeat("a", 32), id, input); e == nil {
		t.Fatal("same key accepted different scope")
	}
	id = student(true)
	if e = cleanup(id, "identitas"); e != nil {
		t.Fatal(e)
	}
	db.QueryRow(`SELECT COUNT(*) FROM siswa WHERE id=?`, id).Scan(&count)
	if count != 0 {
		t.Fatal("identity not deleted")
	}
	id = student(false)
	insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES(?,?,?,?)`, otherPeriod, classB, id, seq)
	if e = cleanup(id, "identitas"); e == nil || !strings.Contains(e.Error(), "periode lain") {
		t.Fatal("other membership", e)
	}
	if e = cleanup(id, "keanggotaan"); e != nil {
		t.Fatal(e)
	}
	db.QueryRow(`SELECT COUNT(*) FROM keanggotaan_rombel WHERE siswa_id=?`, id).Scan(&count)
	if count != 1 {
		t.Fatal("other period damaged")
	}
	publication := insert(`INSERT INTO raport_penerbitan(periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) VALUES(?,?,1,?,UTC_TIMESTAMP(6),'uji',1,?,1)`, period, class, admin, make([]byte, 32))
	setoran := insert(`INSERT INTO setoran_nilai(penugasan_id,revisi,dikirim_pada) VALUES(?,1,UTC_TIMESTAMP(6))`, assignment)
	tests := []struct {
		label string
		add   func(uint64)
	}{
		{"nilai Leger", func(id uint64) {
			exec(`INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai) VALUES(?,?,?,'uji',80)`, period, class, id)
		}},
		{"draft nilai", func(id uint64) {
			exec(`INSERT INTO draft_nilai(penugasan_id,siswa_id,sts) VALUES(?,?,80)`, assignment, id)
		}},
		{"setoran", func(id uint64) {
			exec(`INSERT INTO detail_setoran_nilai(setoran_id,siswa_id,sts,rata_rata) VALUES(?,?,80,80)`, setoran, id)
		}},
		{"data pendukung", func(id uint64) {
			exec(`INSERT INTO data_pendukung_raport(periode_id,rombel_id,siswa_id,data_json) VALUES(?,?,?,'{}')`, period, class, id)
		}},
		{"salinan identitas", func(id uint64) {
			exec(`INSERT INTO identitas_siswa_terkunci(periode_id,rombel_id,siswa_id,nis,nama,lp,keterangan,tempat_lahir,nama_orang_tua) VALUES(?,?,?,'UJI','Uji','L','','','')`, period, class, id)
		}},
		{"arsip raport", func(id uint64) {
			exec(`INSERT INTO raport_penerbitan_siswa(penerbitan_id,siswa_id,nis,nama,pdf_sha256,pdf_ukuran) VALUES(?,?,'UJI','Uji',?,1)`, publication, id, make([]byte, 32))
		}},
	}
	for _, test := range tests {
		t.Run(test.label, func(t *testing.T) {
			id := student(false)
			test.add(id)
			err := cleanup(id, "keanggotaan")
			if err == nil || !strings.Contains(err.Error(), test.label) || !strings.Contains(err.Error(), "NIS CLEAN") {
				t.Fatal("missing specific rejection", err)
			}
			if err = cleanup(id, "identitas"); err == nil {
				t.Fatal("identity cleanup bypassed academic protection")
			}
			db.QueryRow(`SELECT COUNT(*) FROM keanggotaan_rombel WHERE siswa_id=?`, id).Scan(&count)
			if count != 1 {
				t.Fatal("partial deletion")
			}
		})
	}
	// A value committed by another Admin while cleanup waits for the class lock
	// must be observed by the dependency check before any row is removed.
	id = student(false)
	var nis string
	db.QueryRow(`SELECT nis FROM siswa WHERE id=?`, id).Scan(&nis)
	tx, e := db.BeginTx(ctx, nil)
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback()
	var locked uint64
	if e = tx.QueryRow(`SELECT id FROM rombel WHERE id=? FOR UPDATE`, class).Scan(&locked); e != nil {
		t.Fatal(e)
	}
	out := make(chan error, 1)
	go func() {
		out <- services.CleanupStudentOnce(ctx, db, admin, strings.Repeat("b", 32), id, services.StudentCleanupInput{ClassID: class, PeriodID: period, Scope: "keanggotaan", NIS: nis})
	}()
	select {
	case err := <-out:
		t.Fatal("did not wait for class lock", err)
	case <-time.After(100 * time.Millisecond):
	}
	if _, e = tx.Exec(`INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai) VALUES(?,?,?,'uji',85)`, period, class, id); e != nil {
		t.Fatal(e)
	}
	if e = tx.Commit(); e != nil {
		t.Fatal(e)
	}
	select {
	case err := <-out:
		if err == nil || !strings.Contains(err.Error(), "nilai Leger") {
			t.Fatal("concurrent value missed", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("cleanup did not finish")
	}
	cleanID := student(false)
	var cleanNIS string
	db.QueryRow(`SELECT nis FROM siswa WHERE id=?`, cleanID).Scan(&cleanNIS)
	cleanInput := services.StudentCleanupInput{ClassID: class, PeriodID: period, Scope: "identitas", NIS: cleanNIS}
	badInput := cleanInput
	badInput.NIS = "NIS-SALAH"
	if e = services.CleanupStudentOnce(ctx, db, admin, strings.Repeat("d", 32), cleanID, badInput); e == nil || !strings.Contains(e.Error(), "NIS siswa berubah") {
		t.Fatal("NIS guard", e)
	}
	exec(`INSERT INTO kunci_leger(periode_id,rombel_id,terkunci,diperbarui_pada) VALUES(?,?,TRUE,UTC_TIMESTAMP(6))`, period, class)
	if e = cleanup(cleanID, "keanggotaan"); e == nil || !strings.Contains(e.Error(), "terkunci") {
		t.Fatal("locked roster", e)
	}
	exec(`UPDATE kunci_leger SET terkunci=FALSE WHERE periode_id=? AND rombel_id=?`, period, class)
	// Exercise the HTTP contract and durable recovery after physical deletion.
	raw, _ := json.Marshal(cleanInput)
	req := httptest.NewRequest("POST", "/siswa/pembersihan", bytes.NewReader(raw))
	req.SetPathValue("id", fmt.Sprint(cleanID))
	req.Header.Set("Idempotency-Key", strings.Repeat("e", 32))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	Controller{DB: db}.CleanupStudent(w, req, models.Account{ID: admin, Admin: true})
	if w.Code != 200 {
		t.Fatal("cleanup HTTP", w.Code, w.Body.String())
	}
	if kind, result, err := services.ReadAdminOperation(ctx, db, admin, strings.Repeat("e", 32)); err != nil || kind != "siswa.pembersihan" || !strings.Contains(string(result), "true") {
		t.Fatal("result recovery", kind, err)
	}
	if result, err := services.CancelStudentOperation(ctx, db, admin, strings.Repeat("e", 32)); err != nil || result["status"] != "selesai" {
		t.Fatal("committed cleanup cancelled", result, err)
	}
	if e = services.CleanupStudentOnce(ctx, db, admin, "invalid", id, input); e == nil {
		t.Fatal("invalid key accepted")
	}
	exec(`UPDATE akun SET is_admin=FALSE,guru_id=? WHERE id=?`, teacher, admin)
	e = services.CleanupStudentOnce(ctx, db, admin, strings.Repeat("c", 32), id, input)
	if !errors.Is(e, services.ErrGradeForbidden) {
		t.Fatal("current role not rechecked", e)
	}
}
