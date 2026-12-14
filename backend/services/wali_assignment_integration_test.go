package services_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	waliController "radister/backend/controllers/wali"
	"radister/backend/middleware"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/routes"
	"radister/backend/seed"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

// Uses only a freshly created, explicitly supplied disposable database.
func TestWaliAssignmentsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_WALI_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_WALI_TEST_DB_DSN to a fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("test database must end in _test_dev")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher.key"))
	ctx := context.Background()
	var count int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count); err != nil || count != 0 {
		t.Fatalf("test database must be empty: count=%d err=%v", count, err)
	}
	if err := migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, "INSERT INTO master_kelas (kode) VALUES ('7A'),('7B'),('7D'),('7E'),('8A'),('8B'),('8C')"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, "INSERT INTO tahun_ajaran (nama) VALUES ('2026/2027'),('2030/2031'),('2032/2033'),('2034/2035')"); err != nil {
		t.Fatal(err)
	}
	t.Run("kelas di luar master ditolak", func(t *testing.T) {
		_, err := services.SaveWaliAssignments(ctx, db, 0, "2034/2035", "GANJIL", []services.WaliAssignmentInput{{Rombel: "9Z", Nama: "Guru Uji"}})
		if err == nil {
			t.Fatal("class absent from master must be rejected")
		}
	})
	t.Run("permintaan identik bersamaan hanya membuat satu akun", func(t *testing.T) {
		if _, e := db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2042/2043')"); e != nil {
			t.Fatal(e)
		}
		type outcome struct {
			credentials []services.WaliCredential
			err         error
		}
		start := make(chan struct{})
		results := make(chan outcome, 2)
		for i := 0; i < 2; i++ {
			go func() {
				<-start
				issued, e := services.SaveWaliAssignmentsOnce(ctx, db, 501, "wali_bersamaan_uji_123", 0, "2042/2043", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7E", Nama: "Zuhri Sintetis"}})
				results <- outcome{issued, e}
			}()
		}
		close(start)
		created := 0
		for i := 0; i < 2; i++ {
			result := <-results
			if result.err != nil {
				t.Fatal(result.err)
			}
			created += len(result.credentials)
		}
		if created != 1 {
			t.Fatalf("created credentials count = %d", created)
		}
		var teachers, assignments int
		if e := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE nama='Zuhri Sintetis'").Scan(&teachers); e != nil {
			t.Fatal(e)
		}
		if e := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_wali w JOIN periode_penilaian p ON p.id=w.periode_id JOIN tahun_ajaran y ON y.id=p.tahun_ajaran_id WHERE y.nama='2042/2043'").Scan(&assignments); e != nil {
			t.Fatal(e)
		}
		if teachers != 1 || assignments != 1 {
			t.Fatalf("teachers=%d assignments=%d", teachers, assignments)
		}
	})
	t.Run("impor parsial dapat diulang tanpa membuat akun ganda", func(t *testing.T) {
		if _, e := db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2046/2047')"); e != nil {
			t.Fatal(e)
		}
		rows := []services.WaliImportRow{
			{Row: 4, Assignment: services.WaliAssignmentInput{Rombel: "7D", Nama: "Parsa Sintetis"}},
			{Row: 5, Assignment: services.WaliAssignmentInput{Rombel: "9Z", Nama: "Tidak Ada"}},
			{Row: 6, Assignment: services.WaliAssignmentInput{Rombel: "7E", Nama: "Rafli Sintetis"}},
		}
		const key = "impor_parsial_uji_123"
		first, e := services.ImportWaliAssignmentsOnce(ctx, db, 501, key, 0, "2046/2047", "GANJIL", rows)
		if e != nil || len(first) != 3 || first[0].Error != nil || first[1].Error == nil || first[1].Row != 5 || first[2].Error != nil {
			t.Fatalf("partial import: %+v %v", first, e)
		}
		if _, e = db.ExecContext(ctx, "INSERT INTO master_kelas (kode) VALUES ('9Z')"); e != nil {
			t.Fatal(e)
		}
		second, e := services.ImportWaliAssignmentsOnce(ctx, db, 501, key, 0, "2046/2047", "GANJIL", rows)
		if e != nil || len(second) != 3 || len(second[0].Credentials) != 0 || second[1].Error == nil || len(second[2].Credentials) != 0 {
			t.Fatalf("partial replay: %+v %v", second, e)
		}
		if first[1].Error.Message != second[1].Error.Message {
			t.Fatal("replay changed the recorded row failure")
		}
		var total int
		if e = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE nama IN ('Parsa Sintetis','Rafli Sintetis')").Scan(&total); e != nil || total != 2 {
			t.Fatalf("duplicate teachers: %d %v", total, e)
		}
		changed := append([]services.WaliImportRow(nil), rows...)
		changed[0].Assignment.Nama = "Berbeda"
		if _, e = services.ImportWaliAssignmentsOnce(ctx, db, 501, key, 0, "2046/2047", "GANJIL", changed); e == nil {
			t.Fatal("same manifest key accepted changed batch")
		}
	})
	t.Run("impor identik bersamaan memiliki hasil konsisten", func(t *testing.T) {
		if _, e := db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2048/2049')"); e != nil {
			t.Fatal(e)
		}
		rows := []services.WaliImportRow{
			{Row: 2, Assignment: services.WaliAssignmentInput{Rombel: "7D", Nama: "Bersamaan Sintetis"}},
			{Row: 3, Assignment: services.WaliAssignmentInput{Rombel: "9Y", Nama: "Kelas Tidak Ada"}},
		}
		type outcome struct {
			results []services.WaliImportResult
			err     error
		}
		start := make(chan struct{})
		outcomes := make(chan outcome, 2)
		for i := 0; i < 2; i++ {
			go func() {
				<-start
				result, err := services.ImportWaliAssignmentsOnce(ctx, db, 501, "impor_bersamaan_uji_123", 0, "2048/2049", "GANJIL", rows)
				outcomes <- outcome{result, err}
			}()
		}
		close(start)
		created := 0
		for i := 0; i < 2; i++ {
			result := <-outcomes
			if result.err != nil || len(result.results) != 2 || result.results[0].Error != nil || result.results[1].Error == nil {
				t.Fatalf("concurrent import: %+v %v", result.results, result.err)
			}
			created += len(result.results[0].Credentials)
		}
		if created != 1 {
			t.Fatalf("created credentials count = %d", created)
		}
	})
	t.Run("controller impor menyimpan baris valid dan mengembalikan baris gagal", func(t *testing.T) {
		if _, e := db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2050/2051')"); e != nil {
			t.Fatal(e)
		}
		empty := ""
		rows := []services.WaliImportRow{
			{Row: 7, Assignment: services.WaliAssignmentInput{Rombel: "7D", Nama: "Guru Impor Sintetis", ExpectedCode: &empty, ExpectedName: &empty, ExpectedPhone: &empty}},
			{Row: 9, Assignment: services.WaliAssignmentInput{Rombel: "9Y", Nama: "Guru Gagal Sintetis", ExpectedCode: &empty, ExpectedName: &empty, ExpectedPhone: &empty}},
		}
		body, e := json.Marshal(map[string]any{"tahun_ajaran": "2050/2051", "semester": "GANJIL", "rows": rows})
		if e != nil {
			t.Fatal(e)
		}
		for attempt := 0; attempt < 2; attempt++ {
			r := httptest.NewRequest(http.MethodPost, "/api/v1/wali/penugasan/impor", bytes.NewReader(body))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("Idempotency-Key", "impor_controller_uji_123")
			w := httptest.NewRecorder()
			(waliController.Controller{DB: db}).Import(w, r, models.Account{ID: 501, Admin: true})
			var result struct {
				Hasil []struct {
					Row   int                      `json:"row"`
					Class string                   `json:"kelas"`
					Error *services.WaliInputError `json:"error"`
				} `json:"hasil"`
				Baru []services.WaliCredential `json:"baru"`
			}
			if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &result) != nil || len(result.Hasil) != 2 || result.Hasil[0].Error != nil || result.Hasil[1].Row != 9 || result.Hasil[1].Class != "9Y" || result.Hasil[1].Error == nil {
				t.Fatalf("response: %d %s", w.Code, w.Body.String())
			}
			if attempt == 1 && len(result.Baru) != 0 {
				t.Fatal("replay must not reissue credentials")
			}
		}
	})

	t.Run("batch gagal membatalkan tahun dan akun", func(t *testing.T) {
		_, err := services.SaveWaliAssignments(ctx, db, 0, "2030/2031", "GANJIL", []services.WaliAssignmentInput{
			{Rombel: "7A", Nama: "Wali Sama Uji"},
			{Rombel: "7B", Nama: "Wali Sama Uji"},
		})
		if err == nil {
			t.Fatal("duplicate teacher must be rejected")
		}
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM periode_penilaian p JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id WHERE t.nama='2030/2031'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("rollback period failed: count=%d err=%v", count, err)
		}
	})
	t.Run("akun baru, login dan pengulangan", func(t *testing.T) {
		rows := []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Wali Contoh Uji", Telepon: "081234"}}
		const operationKey = "wali_proses_uji_123456"
		issued, err := services.SaveWaliAssignmentsOnce(ctx, db, 99, operationKey, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(issued) != 1 {
			t.Fatalf("create: count=%d err=%v", len(issued), err)
		}
		if issued[0].Username != "wali" || len(issued[0].Password) != 6 {
			t.Fatal("incorrect initial credentials")
		}
		_, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Guru Pengganti", HanyaKosong: true}})
		if err == nil {
			t.Fatal("adding to an occupied class must fail")
		}
		if token, _, err := services.Login(ctx, db, issued[0].Username, issued[0].Password); err != nil || token == "" {
			t.Fatalf("login: %v", err)
		}
		repeated, err := services.SaveWaliAssignmentsOnce(ctx, db, 99, operationKey, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(repeated) != 0 {
			t.Fatalf("existing account must be preserved: %v", err)
		}
		if _, _, err := services.Login(ctx, db, issued[0].Username, issued[0].Password); err != nil {
			t.Fatalf("original password changed: %v", err)
		}
		var stored string
		if err = db.QueryRowContext(ctx, "SELECT hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=?", 99, operationKey).Scan(&stored); err != nil || strings.Contains(stored, issued[0].Password) {
			t.Fatalf("sensitive operation result: %q %v", stored, err)
		}
		if _, err = services.SaveWaliAssignmentsOnce(ctx, db, 99, operationKey, 0, "2026/2027", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7B", Nama: "Lain"}}); err == nil {
			t.Fatal("same operation key accepted different assignment")
		}
		cleared := []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Wali Contoh Uji", Telepon: ""}}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", cleared); err != nil {
			t.Fatalf("clear phone: %v", err)
		}
		var phone string
		if err = db.QueryRowContext(ctx, `SELECT k.telepon FROM kontak_guru k JOIN guru g ON g.id=k.guru_id WHERE g.kode=?`, issued[0].Kode).Scan(&phone); err != nil || phone != "" {
			t.Fatalf("phone was not cleared: %q %v", phone, err)
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows); err != nil {
			t.Fatalf("restore phone: %v", err)
		}
		expectedCode, expectedName, expectedPhone := issued[0].Kode, "Wali Contoh Uji", "081234"
		changedPhone := "081999"
		checked := []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Wali Contoh Uji", Telepon: changedPhone, ExpectedCode: &expectedCode, ExpectedName: &expectedName, ExpectedPhone: &expectedPhone}}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", checked); err != nil {
			t.Fatalf("checked edit: %v", err)
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", checked); err == nil {
			t.Fatal("stale phone accepted")
		}
		if err = db.QueryRowContext(ctx, `SELECT k.telepon FROM kontak_guru k JOIN guru g ON g.id=k.guru_id WHERE g.kode=?`, issued[0].Kode).Scan(&phone); err != nil || phone != changedPhone {
			t.Fatalf("stale write changed phone: %q %v", phone, err)
		}
		empty := ""
		batch := []services.WaliAssignmentInput{
			{Rombel: "7B", Nama: "Guru Tidak Jadi", ExpectedCode: &empty, ExpectedName: &empty, ExpectedPhone: &empty},
			{Rombel: "7A", Nama: "Wali Contoh Uji", ExpectedCode: &expectedCode, ExpectedName: &expectedName, ExpectedPhone: &expectedPhone},
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", batch); err == nil {
			t.Fatal("batch with stale row accepted")
		}
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE nama='Guru Tidak Jadi'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("stale batch created teacher: %d %v", count, err)
		}
		if _, err = db.ExecContext(ctx, "UPDATE guru SET nama='Nama Terbaru Uji' WHERE kode=?", expectedCode); err != nil {
			t.Fatal(err)
		}
		checked[0].ExpectedPhone = &changedPhone
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", checked); err == nil {
			t.Fatal("stale teacher name accepted")
		}
		if _, err = db.ExecContext(ctx, "UPDATE guru SET nama=? WHERE kode=?", expectedName, expectedCode); err != nil {
			t.Fatal(err)
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows); err != nil {
			t.Fatalf("restore phone after conflict: %v", err)
		}
		if _, err = seed.Superuser(ctx, db, "Admin Uji", "admin-wali-uji", "PasswordUji123!"); err != nil {
			t.Fatal(err)
		}
		firstToken, _, err := services.Login(ctx, db, "admin-wali-uji", "PasswordUji123!")
		if err != nil {
			t.Fatal(err)
		}
		secondToken, _, err := services.Login(ctx, db, "admin-wali-uji", "PasswordUji123!")
		if err != nil || firstToken == secondToken {
			t.Fatalf("two sessions: %v", err)
		}
		handler := routes.New(db, false)
		var adminID uint64
		if err = db.QueryRowContext(ctx, "SELECT id FROM akun WHERE username='admin-wali-uji'").Scan(&adminID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2045/2046')"); err != nil {
			t.Fatal(err)
		}
		statusKey := "status_penugasan_uji_123"
		created, err := services.SaveWaliAssignmentsOnce(ctx, db, adminID, statusKey, 0, "2045/2046", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7E", Nama: "Pengajar Status Sintetis"}})
		if err != nil || len(created) != 1 {
			t.Fatalf("create status fixture: %+v %v", created, err)
		}
		statusRequest := httptest.NewRequest(http.MethodGet, "/api/v1/admin/operasi/"+statusKey, nil)
		statusRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: firstToken})
		statusResponse := httptest.NewRecorder()
		handler.ServeHTTP(statusResponse, statusRequest)
		if statusResponse.Code != http.StatusOK || !strings.Contains(statusResponse.Body.String(), `"jenis":"wali.penugasan"`) || strings.Contains(statusResponse.Body.String(), created[0].Password) {
			t.Fatalf("operation status: %d %s", statusResponse.Code, statusResponse.Body.String())
		}
		anonymousStatus := httptest.NewRecorder()
		handler.ServeHTTP(anonymousStatus, httptest.NewRequest(http.MethodGet, "/api/v1/admin/operasi/"+statusKey, nil))
		if anonymousStatus.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous operation status: %d", anonymousStatus.Code)
		}
		request := func(token, newPhone string) int {
			t.Helper()
			body, e := json.Marshal(map[string]any{"tahun_ajaran": "2026/2027", "semester": "GANJIL", "rows": []any{map[string]any{"rombel": "7A", "nama": expectedName, "telepon": newPhone, "kode_wali_asal": expectedCode, "nama_wali_asal": expectedName, "telepon_asal": expectedPhone}}})
			if e != nil {
				t.Fatal(e)
			}
			r := httptest.NewRequest(http.MethodPost, "/api/v1/wali/penugasan", bytes.NewReader(body))
			r.Header.Set("Content-Type", "application/json")
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, r)
			return w.Code
		}
		if status := request(secondToken, "082222"); status != http.StatusOK {
			t.Fatalf("second session: %d", status)
		}
		if status := request(firstToken, "083333"); status != http.StatusUnprocessableEntity {
			t.Fatalf("stale first session: %d", status)
		}
		if err = db.QueryRowContext(ctx, `SELECT k.telepon FROM kontak_guru k JOIN guru g ON g.id=k.guru_id WHERE g.kode=?`, expectedCode).Scan(&phone); err != nil || phone != "082222" {
			t.Fatalf("stale session overwrote phone: %q %v", phone, err)
		}
		importBody, e := json.Marshal(map[string]any{"tahun_ajaran": "2026/2027", "semester": "GANJIL", "rows": []any{
			map[string]any{"row": 4, "assignment": map[string]any{"rombel": "7A", "nama": expectedName, "telepon": "083333", "kode_wali_asal": expectedCode, "nama_wali_asal": expectedName, "telepon_asal": expectedPhone}},
			map[string]any{"row": 5, "assignment": map[string]any{"rombel": "7B", "nama": "Guru Parsial Router Sintetis", "telepon": "", "kode_wali_asal": "", "nama_wali_asal": "", "telepon_asal": ""}},
		}})
		if e != nil {
			t.Fatal(e)
		}
		importRequest := func(token string) *httptest.ResponseRecorder {
			r := httptest.NewRequest(http.MethodPost, "/api/v1/wali/penugasan/impor", bytes.NewReader(importBody))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("Idempotency-Key", "impor_router_uji_123456")
			if token != "" {
				r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
			}
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, r)
			return w
		}
		if w := importRequest(""); w.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous import: %d", w.Code)
		}
		w := importRequest(firstToken)
		var imported struct {
			Hasil []struct {
				Row   int                      `json:"row"`
				Error *services.WaliInputError `json:"error"`
			} `json:"hasil"`
		}
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &imported) != nil || len(imported.Hasil) != 2 || imported.Hasil[0].Row != 4 || imported.Hasil[0].Error == nil || imported.Hasil[1].Row != 5 || imported.Hasil[1].Error != nil {
			t.Fatalf("partial conflict through router: %d %s", w.Code, w.Body.String())
		}
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE nama='Guru Parsial Router Sintetis'").Scan(&count); err != nil || count != 1 {
			t.Fatalf("valid row was not saved: %d %v", count, err)
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7B", Nama: ""}}); err != nil {
			t.Fatalf("clear synthetic assignment: %v", err)
		}
		if _, err = db.ExecContext(ctx, `DELETE r FROM rombel r JOIN tahun_ajaran t ON t.id=r.tahun_ajaran_id WHERE r.kode='7B' AND t.nama='2026/2027'`); err != nil {
			t.Fatalf("clear synthetic class: %v", err)
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows); err != nil {
			t.Fatal(err)
		}
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali p JOIN guru g ON g.id=p.guru_id
			JOIN rombel r ON r.id=p.rombel_id WHERE r.kode='7A' AND g.nama='Wali Contoh Uji'`).Scan(&count); err != nil || count != 1 {
			t.Fatalf("assignment: count=%d err=%v", count, err)
		}
	})
	t.Run("username mencoba nama kedua sebelum angka", func(t *testing.T) {
		if _, err := db.ExecContext(ctx, "INSERT INTO guru(kode,nama,kode_kurikulum) VALUES ('test-kode-35','Achmad Hadi Tiga','35')"); err != nil {
			t.Fatal(err)
		}
		rows := []services.WaliAssignmentInput{
			{Rombel: "8A", Nama: "Achmad Hadi Satu"},
			{Rombel: "8B", Nama: "Achmad Hadi Dua"},
			{Rombel: "8C", Nama: "Achmad Hadi Tiga"},
		}
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2032/2033", "GANJIL", rows)
		if err != nil || len(issued) != 3 {
			t.Fatalf("create: count=%d err=%v", len(issued), err)
		}
		for i, want := range []string{"achmad", "hadi", "achmad35"} {
			if issued[i].Username != want {
				t.Errorf("username[%d] = %q, want %q", i, issued[i].Username, want)
			}
		}
	})
	t.Run("username melewati singkatan dan menangani benturan", func(t *testing.T) {
		if _, err := db.ExecContext(ctx, "INSERT INTO guru(kode,nama,kode_kurikulum) VALUES ('test-kode-36','Moch. Fauzi','36')"); err != nil {
			t.Fatal(err)
		}
		rows := []services.WaliAssignmentInput{
			{Rombel: "8A", Nama: "Ah. Fauzi Uji"},
			{Rombel: "8B", Nama: "Moh. Fauzi Ahmad"},
			{Rombel: "8C", Nama: "Moch. Fauzi"},
		}
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2034/2035", "GANJIL", rows)
		if err != nil || len(issued) != 3 {
			t.Fatalf("create: count=%d err=%v", len(issued), err)
		}
		for i, want := range []string{"fauzi", "ahmad", "fauzi36"} {
			if issued[i].Username != want {
				t.Errorf("username[%d] = %q, want %q", i, issued[i].Username, want)
			}
		}
		_, err = services.SaveWaliAssignments(ctx, db, 0, "2034/2035", "GANJIL", []services.WaliAssignmentInput{{Rombel: "8A", Nama: "Ah. Fauzi Ahmad Empat"}})
		var inputErr *services.WaliInputError
		if !errors.As(err, &inputErr) || !strings.Contains(inputErr.Message, "kode kurikulum") {
			t.Fatalf("missing curriculum code: %v", err)
		}
	})
	t.Run("nama sama memerlukan pilihan", func(t *testing.T) {
		result, err := db.ExecContext(ctx, "INSERT INTO guru (kode,nama) VALUES ('ganda-a','Wali Ganda Uji'),('ganda-b','Wali Ganda Uji')")
		if err != nil {
			t.Fatal(err)
		}
		firstID, err := result.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		rows := []services.WaliAssignmentInput{{Rombel: "7B", Nama: "Wali Ganda Uji"}}
		_, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		var inputErr *services.WaliInputError
		if !errors.As(err, &inputErr) || len(inputErr.Candidates) != 2 {
			t.Fatalf("expected two choices: %v", err)
		}
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM rombel WHERE kode='7B'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("ambiguous selection was not rolled back")
		}
		rows[0].GuruID = uint64(firstID)
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(issued) != 1 {
			t.Fatalf("selected teacher: %v", err)
		}
	})

	t.Run("pindah dari rombel yang belum tersimpan", func(t *testing.T) {
		rows := []services.WaliAssignmentInput{
			{Rombel: "7E", Nama: "Wali Pindah Uji"},
			{Rombel: "7D", Nama: ""},
		}
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(issued) != 1 {
			t.Fatalf("moving from an empty class failed: %v", err)
		}
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM rombel r JOIN tahun_ajaran t ON t.id=r.tahun_ajaran_id WHERE r.kode='7D' AND t.nama='2026/2027'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("empty source class unexpectedly created: count=%d err=%v", count, err)
		}
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali p
			JOIN rombel r ON r.id=p.rombel_id JOIN guru g ON g.id=p.guru_id
			WHERE r.kode='7E' AND g.nama='Wali Pindah Uji'`).Scan(&count); err != nil || count != 1 {
			t.Fatalf("destination assignment missing: count=%d err=%v", count, err)
		}
	})
	t.Run("database lama tanpa indeks tetap menolak wali ganda", func(t *testing.T) {
		var index string
		err := db.QueryRowContext(ctx, `SELECT INDEX_NAME FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='penugasan_wali' AND NON_UNIQUE=0 GROUP BY INDEX_NAME HAVING GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX)='periode_id,guru_id'`).Scan(&index)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "ALTER TABLE penugasan_wali ADD INDEX uji_periode_guru (periode_id,guru_id)"); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "ALTER TABLE penugasan_wali DROP INDEX `"+strings.ReplaceAll(index, "`", "``")+"`"); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2052/2053'),('2054/2055'),('2056/2057')"); err != nil {
			t.Fatal(err)
		}
		legacyIssued, err := services.SaveWaliAssignments(ctx, db, 0, "2052/2053", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Guru Legacy Sintetis"}})
		if err != nil || len(legacyIssued) != 1 {
			t.Fatal(err)
		}
		_, err = services.SaveWaliAssignments(ctx, db, 0, "2052/2053", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7B", Nama: "Guru Legacy Sintetis"}})
		var invalid *services.WaliInputError
		if !errors.As(err, &invalid) || !strings.Contains(invalid.Message, "rombel lain") {
			t.Fatalf("duplicate was not rejected: %v", err)
		}
		var total int
		if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali w JOIN guru g ON g.id=w.guru_id WHERE g.nama='Guru Legacy Sintetis'`).Scan(&total); err != nil || total != 1 {
			t.Fatalf("assignments=%d err=%v", total, err)
		}
		var teacherID, periodID, firstClassID, secondClassID uint64
		if err = db.QueryRowContext(ctx, `SELECT w.guru_id,w.periode_id,w.rombel_id FROM penugasan_wali w JOIN guru g ON g.id=w.guru_id WHERE g.nama='Guru Legacy Sintetis'`).Scan(&teacherID, &periodID, &firstClassID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO rombel(tahun_ajaran_id,kode) SELECT id,'7B' FROM tahun_ajaran WHERE nama='2052/2053'`); err != nil {
			t.Fatal(err)
		}
		if err = db.QueryRowContext(ctx, `SELECT r.id FROM rombel r JOIN tahun_ajaran t ON t.id=r.tahun_ajaran_id WHERE t.nama='2052/2053' AND r.kode='7B'`).Scan(&secondClassID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?)`, periodID, secondClassID, teacherID); err != nil {
			t.Fatal(err)
		}
		for _, classID := range []uint64{firstClassID, secondClassID} {
			allowed, err := models.HasWaliAssignment(ctx, db, sql.NullInt64{Int64: int64(teacherID), Valid: true}, classID, periodID)
			if err != nil || allowed {
				t.Fatalf("duplicate class authorized: %v %v", allowed, err)
			}
		}
		teacher := sql.NullInt64{Int64: int64(teacherID), Valid: true}
		var accountID uint64
		if err = db.QueryRowContext(ctx, `SELECT id FROM akun WHERE guru_id=?`, teacherID).Scan(&accountID); err != nil {
			t.Fatal(err)
		}
		account := models.Account{ID: accountID, GuruID: teacher}
		if err = services.AuthorizeReportArchive(ctx, db, account, periodID, firstClassID); !errors.Is(err, services.ErrGradeForbidden) {
			t.Fatalf("archive access allowed: %v", err)
		}
		if err = services.SetLegerLock(ctx, db, account, periodID, firstClassID, true); err == nil {
			t.Fatal("duplicate wali may not lock ledger")
		}
		settings, err := services.ReadWaliReportSettings(ctx, db, periodID, false, teacher)
		if err != nil || len(settings) != 0 {
			t.Fatalf("duplicate wali settings exposed: %+v %v", settings, err)
		}
		settings, err = services.ReadWaliReportSettings(ctx, db, periodID, true, sql.NullInt64{})
		if err != nil || len(settings) != 2 {
			t.Fatalf("admin cannot inspect duplicate settings: %+v %v", settings, err)
		}
		if _, err = services.SaveWaliReportSettings(ctx, db, periodID, firstClassID, teacher, 0, "", ""); !errors.Is(err, services.ErrGradeForbidden) {
			t.Fatalf("duplicate wali may save settings: %v", err)
		}
		token, _, err := services.Login(ctx, db, legacyIssued[0].Username, legacyIssued[0].Password)
		if err != nil {
			t.Fatal(err)
		}
		for _, path := range []string{fmt.Sprintf("/api/v1/rombel/%d/leger?periode_id=%d", firstClassID, periodID), fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", firstClassID, periodID)} {
			r := httptest.NewRequest(http.MethodGet, path, nil)
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
			w := httptest.NewRecorder()
			routes.New(db, false).ServeHTTP(w, r)
			if w.Code != http.StatusForbidden {
				t.Fatalf("duplicate access %s: %d %s", path, w.Code, w.Body.String())
			}
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel(periode_id,guru_id,rombel_id,mapel_kode) VALUES (?,?,?,'TEST')`, periodID, teacherID, firstClassID); err != nil {
			t.Fatal(err)
		}
		other, err := db.ExecContext(ctx, `INSERT INTO guru(kode,nama) VALUES ('mapel-lain-legacy','Mapel Lain Sintetis')`)
		if err != nil {
			t.Fatal(err)
		}
		otherID, err := other.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel(periode_id,guru_id,rombel_id,mapel_kode) VALUES (?,?,?,'OTHER')`, periodID, otherID, firstClassID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO kunci_leger(periode_id,rombel_id,terkunci,diperbarui_pada) VALUES (?,?,FALSE,UTC_TIMESTAMP(6)),(?,?,FALSE,UTC_TIMESTAMP(6))`, periodID, firstClassID, periodID, secondClassID); err != nil {
			t.Fatal(err)
		}
		for _, test := range []struct{ path, must, mustNot string }{
			{fmt.Sprintf("/api/v1/setoran?periode_id=%d", periodID), "TEST", "OTHER"},
			{fmt.Sprintf("/api/v1/kunci-leger?periode_id=%d", periodID), "7A", "7B"},
		} {
			r := httptest.NewRequest(http.MethodGet, test.path, nil)
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
			w := httptest.NewRecorder()
			routes.New(db, false).ServeHTTP(w, r)
			if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), test.must) || strings.Contains(w.Body.String(), test.mustNot) {
				t.Fatalf("subject scope %s: %d %s", test.path, w.Code, w.Body.String())
			}
		}
		result, err := db.ExecContext(ctx, `INSERT INTO siswa(nis,nisn,nama,keterangan) VALUES ('NIS-SINTETIS','998877','Siswa Sintetis','Catatan Pribadi')`)
		if err != nil {
			t.Fatal(err)
		}
		studentID, err := result.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, `INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES (?,?,?,1)`, periodID, firstClassID, studentID); err != nil {
			t.Fatal(err)
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		if err = models.LockMembership(ctx, tx, account, uint64(studentID), firstClassID, periodID); !errors.Is(err, sql.ErrNoRows) {
			tx.Rollback()
			t.Fatalf("duplicate wali may edit biodata: %v", err)
		}
		tx.Rollback()
		for _, path := range []string{fmt.Sprintf("/api/v1/rombel/%d/leger?periode_id=%d", firstClassID, periodID), fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", firstClassID, periodID)} {
			r := httptest.NewRequest(http.MethodGet, path, nil)
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
			w := httptest.NewRecorder()
			routes.New(db, false).ServeHTTP(w, r)
			if w.Code != http.StatusOK || strings.Contains(w.Body.String(), "998877") || strings.Contains(w.Body.String(), "Catatan Pribadi") {
				t.Fatalf("subject assignment access %s: %d %s", path, w.Code, w.Body.String())
			}
		}
		if _, err = services.SaveWaliAssignments(ctx, db, periodID, "", "", []services.WaliAssignmentInput{{Rombel: "7B", Nama: ""}}); err != nil {
			t.Fatal(err)
		}
		allowed, err := models.HasWaliAssignment(ctx, db, sql.NullInt64{Int64: int64(teacherID), Valid: true}, firstClassID, periodID)
		if err != nil || !allowed {
			t.Fatalf("access not restored after correction: %v %v", allowed, err)
		}
		tx, err = db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		if err = models.LockMembership(ctx, tx, account, uint64(studentID), firstClassID, periodID); err != nil {
			tx.Rollback()
			t.Fatalf("biodata access not restored: %v", err)
		}
		tx.Rollback()
		start := make(chan struct{})
		outcomes := make(chan error, 2)
		for _, class := range []string{"7D", "7E"} {
			go func(class string) {
				<-start
				_, err := services.SaveWaliAssignments(ctx, db, 0, "2054/2055", "GANJIL", []services.WaliAssignmentInput{{Rombel: class, Nama: "Zafira Uji Bersamaan"}})
				outcomes <- err
			}(class)
		}
		close(start)
		succeeded, rejected := 0, 0
		var reasons []string
		for i := 0; i < 2; i++ {
			err := <-outcomes
			if err == nil {
				succeeded++
			} else if errors.As(err, &invalid) {
				rejected++
				reasons = append(reasons, invalid.Message)
			} else {
				t.Fatalf("unexpected concurrent error: %v", err)
			}
		}
		if succeeded != 1 || rejected != 1 {
			t.Fatalf("succeeded=%d rejected=%d reasons=%v", succeeded, rejected, reasons)
		}
		importRows := []services.WaliImportRow{
			{Row: 2, Assignment: services.WaliAssignmentInput{Rombel: "7A", Nama: "Sulastri Impor Sintetis"}},
			{Row: 3, Assignment: services.WaliAssignmentInput{Rombel: "7B", Nama: "Sulastri Impor Sintetis"}},
		}
		imported, err := services.ImportWaliAssignmentsOnce(ctx, db, 501, "legacy_impor_duplikat_123", 0, "2056/2057", "GANJIL", importRows)
		if err != nil || len(imported) != 2 || imported[0].Error != nil || imported[1].Error == nil {
			t.Fatalf("import allowed duplicate: %+v %v", imported, err)
		}
		if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali w JOIN guru g ON g.id=w.guru_id WHERE g.nama='Sulastri Impor Sintetis'`).Scan(&total); err != nil || total != 1 {
			t.Fatalf("import assignments=%d err=%v", total, err)
		}
	})
}
