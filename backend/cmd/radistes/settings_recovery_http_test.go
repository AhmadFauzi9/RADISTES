package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"radister/backend/middleware"
	"radister/backend/migrations"
	"radister/backend/routes"
	"radister/backend/seed"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
	"strings"
	"testing"
)

func TestSettingsRecoveryHTTPMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_SETTINGS_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_SETTINGS_TEST_DB_DSN to a fresh _test_dev database")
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
	var n int
	if e = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&n); e != nil || n != 0 {
		t.Fatal("database must be empty")
	}
	if e = migrations.Apply(ctx, db); e != nil {
		t.Fatal(e)
	}
	if e = seed.Demo(ctx, db, cfg.DBName, "UjiSintetis123!"); e != nil {
		t.Fatal(e)
	}
	mux := routes.NewWithRecovery(db, false, nil)
	login := func(user string) string {
		token, _, err := services.Login(ctx, db, user, "UjiSintetis123!")
		if err != nil {
			t.Fatal(err)
		}
		return token
	}
	admin, wali, other := login("admin-demo"), login("wali-demo"), login("guru-demo")
	call := func(method, path, token, key, body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		if key != "" {
			r.Header.Set("Idempotency-Key", key)
		}
		if body != "" {
			r.Header.Set("Content-Type", "application/json")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	check := func(w *httptest.ResponseRecorder, status int) {
		t.Helper()
		if w.Code != status {
			t.Fatalf("%d want %d: %s", w.Code, status, w.Body.String())
		}
	}
	key := strings.Repeat("a", 32)
	body := `{"revision":0,"data":{"namaMadrasah":"Sekolah Sintetis"}}`
	check(call("PUT", "/api/v1/pengaturan-raport", admin, key, body), 200)
	check(call("PUT", "/api/v1/pengaturan-raport", admin, key, body), 200)
	check(call("PUT", "/api/v1/pengaturan-raport", admin, strings.Repeat("b", 32), body), 422)
	check(call("PUT", "/api/v1/pengaturan-raport", wali, strings.Repeat("b", 32), body), 403)
	check(call("POST", "/api/v1/operasi-pengaturan/"+key+"/tutup", admin, "", ""), 200)
	stopped := strings.Repeat("c", 32)
	for i := 0; i < 2; i++ {
		check(call("POST", "/api/v1/operasi-pengaturan/"+stopped+"/tutup", admin, "", ""), 200)
	}
	check(call("PUT", "/api/v1/pengaturan-raport", admin, stopped, `{"revision":1,"data":{"namaMadrasah":"Kiriman Terlambat"}}`), 422)
	waliKey := strings.Repeat("d", 32)
	path := "/api/v1/rombel/1/pengaturan-raport?periode_id=1"
	waliBody := `{"revision":0,"nipy":"12345678901234","signature":""}`
	check(call("PUT", path, wali, waliKey, waliBody), 200)
	check(call("PUT", path, wali, waliKey, waliBody), 200)
	statusPath := "/api/v1/rombel/1/operasi-pengaturan/" + waliKey + "?periode_id=1"
	check(call("GET", statusPath, wali, "", ""), 200)
	check(call("GET", statusPath, other, "", ""), 403)
	check(call("GET", statusPath, "", "", ""), 401)
	check(call("GET", "/api/v1/rombel/1/operasi-pengaturan/"+waliKey+"?periode_id=999", wali, "", ""), 403)
	if _, e = db.Exec(`UPDATE penugasan_wali SET guru_id=(SELECT id FROM guru WHERE kode='guru-demo') WHERE periode_id=1 AND rombel_id=1`); e != nil {
		t.Fatal(e)
	}
	check(call("GET", statusPath, wali, "", ""), 403)
	check(call("PUT", path, wali, waliKey, waliBody), 403)
	closed := call("POST", "/api/v1/operasi-pengaturan/"+waliKey+"/tutup", wali, "", "")
	check(closed, 200)
	var value map[string]any
	if json.Unmarshal(closed.Body.Bytes(), &value) != nil || value["status"] != "ditutup" || len(value) != 1 {
		t.Fatal("closure exposes result")
	}
	var revision int
	if e = db.QueryRow(`SELECT revisi FROM pengaturan_raport WHERE id=1`).Scan(&revision); e != nil || revision != 1 {
		t.Fatalf("admin revision %d %v", revision, e)
	}
	if e = db.QueryRow(`SELECT revisi FROM pengaturan_wali_permanen WHERE guru_id=(SELECT id FROM guru WHERE kode='wali-demo')`).Scan(&revision); e != nil || revision != 1 {
		t.Fatalf("wali revision %d %v", revision, e)
	}
}
