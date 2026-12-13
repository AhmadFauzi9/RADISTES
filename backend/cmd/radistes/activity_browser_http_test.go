package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"radistes/backend/middleware"
	"radistes/backend/migrations"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
	"radistes/backend/third_party/mysql"
)

func TestBrowserActivityHTTPMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_ACTIVITY_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_ACTIVITY_TEST_DB_DSN to a fresh _test_dev database")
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
	ctx := context.Background()
	var tables int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&tables); err != nil || tables != 0 {
		t.Fatal("test database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	const password = "PasswordUji123!"
	if err = seed.Demo(ctx, db, cfg.DBName, password); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO akun(username,nama,is_admin,salt,password_hash) SELECT 'admin-lain','Admin Lain',TRUE,salt,password_hash FROM akun WHERE username='admin-demo'`); err != nil {
		t.Fatal(err)
	}
	login := func(name string) string {
		t.Helper()
		token, _, e := services.Login(ctx, db, name, password)
		if e != nil {
			t.Fatal(e)
		}
		return token
	}
	adminA, adminB, teacher := login("admin-demo"), login("admin-lain"), login("guru-demo")
	mux := routes.NewWithRecovery(db, false, nil)
	call := func(method, path, token, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		if body != "" {
			r.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	if got := call("POST", "/api/v1/admin/aktivitas-browser", adminA, `{"aksi":"cetak_raport"}`); got.Code != http.StatusNoContent {
		t.Fatalf("record: %d %s", got.Code, got.Body.String())
	}
	if got := call("POST", "/api/v1/admin/aktivitas-browser", adminA, `{"aksi":"buka_leger"}`); got.Code != http.StatusNoContent {
		t.Fatalf("record menu: %d", got.Code)
	}
	if got := call("POST", "/api/v1/admin/aktivitas-browser", teacher, `{"aksi":"cetak_raport"}`); got.Code != http.StatusForbidden {
		t.Fatalf("teacher record: %d", got.Code)
	}
	for _, action := range []string{"cetak_raport", "cetak_leger", "unduh_raport", "unduh_leger", "cetak_biodata", "unduh_siswa", "unduh_guru", "unduh_wali", "unduh_status_setoran", "unduh_template_siswa", "unduh_template_biodata", "unduh_template_wali", "unduh_template_guru", "unduh_contoh_dkn", "buka_dashboard", "buka_data_siswa", "buka_wali_kelas", "buka_guru_mapel", "buka_mata_pelajaran", "buka_leger", "buka_raport", "buka_setor_nilai", "buka_pengaturan_raport", "buka_master_kelas", "buka_nilai_terbaik"} {
		got := call("POST", "/api/v1/admin/aktivitas-browser", adminA, `{"aksi":"`+action+`"}`)
		if got.Code != http.StatusNoContent {
			t.Fatalf("action %s: %d %s", action, got.Code, got.Body.String())
		}
		var n int
		if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM aktivitas_aplikasi_admin WHERE rute=? AND nama_pelaku='Admin Uji'`, action).Scan(&n); err != nil || n < 1 {
			t.Fatalf("missing action %s: %v", action, err)
		}
	}
	for _, route := range []string{"/api/v1/siswa/impor/status", "/api/v1/siswa/impor/tutup", "/api/v1/siswa/impor/pemulihan", "/api/v1/admin/operasi-dkn/salah/tutup"} {
		got := call("POST", route+"?jangan_dicatat=rahasia", adminA, `{}`)
		if got.Code < 400 {
			t.Fatalf("invalid mutation accepted: %s", route)
		}
		var n int
		pattern := "POST " + strings.ReplaceAll(route, "/salah/", "/{id}/")
		if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM aktivitas_aplikasi_admin WHERE metode='POST' AND status_http=? AND rute=?`, got.Code, pattern).Scan(&n); err != nil || n < 1 {
			t.Fatalf("missing failed action: %s %v", route, err)
		}
	}
	shared := call("GET", "/api/v1/admin/aktivitas-aplikasi", adminB, "")
	if shared.Code != http.StatusOK || !strings.Contains(shared.Body.String(), "cetak_raport") || !strings.Contains(shared.Body.String(), "buka_leger") || !strings.Contains(shared.Body.String(), "Admin Uji") {
		t.Fatalf("shared activity: %d %s", shared.Code, shared.Body.String())
	}
	var adminAID uint64
	if err = db.QueryRowContext(ctx, `SELECT id FROM akun WHERE username='admin-demo'`).Scan(&adminAID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO aktivitas_akun_admin(akun_id,aktivitas,waktu) VALUES (?,'ubah_sandi',UTC_TIMESTAMP(6))`, adminAID); err != nil {
		t.Fatal(err)
	}
	privateA := call("GET", "/api/v1/me/aktivitas", adminA, "")
	privateB := call("GET", "/api/v1/me/aktivitas", adminB, "")
	var a, b map[string]json.RawMessage
	if json.Unmarshal(privateA.Body.Bytes(), &a) != nil || json.Unmarshal(privateB.Body.Bytes(), &b) != nil || !strings.Contains(string(a["aktivitas"]), "ubah_sandi") || strings.Contains(string(b["aktivitas"]), "ubah_sandi") {
		t.Fatalf("private history mismatch: %d %d", privateA.Code, privateB.Code)
	}
}
