package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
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

func TestSubmissionNoticesHTTPMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_NOTICE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_NOTICE_TEST_DB_DSN to a fresh _test_dev database")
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
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&tables); err != nil || tables != 0 {
		t.Fatal("test database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	const password = "PasswordUji123!"
	if err = seed.Demo(ctx, db, cfg.DBName, password); err != nil {
		t.Fatal(err)
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, e := db.ExecContext(ctx, query, args...); e != nil {
			t.Fatal(e)
		}
	}
	exec(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) SELECT 'admin-lain','Admin Lain',TRUE,salt,password_hash FROM akun WHERE username='admin-demo'`)
	exec(`INSERT INTO rombel(tahun_ajaran_id,kode) SELECT id,'7B' FROM tahun_ajaran WHERE nama='2026/2027'`)
	exec(`INSERT INTO penugasan_guru_mapel(periode_id,guru_id,rombel_id,mapel_kode) SELECT p.id,g.id,r.id,'ipa' FROM periode_penilaian p JOIN guru g ON g.kode='guru-demo' JOIN rombel r ON r.tahun_ajaran_id=p.tahun_ajaran_id`)
	exec(`INSERT INTO setoran_nilai(penugasan_id,revisi,dikirim_pada) SELECT id,1,UTC_TIMESTAMP(6) FROM penugasan_guru_mapel`)
	exec(`INSERT INTO setoran_nilai(penugasan_id,revisi,dikirim_pada) SELECT p.id,2,UTC_TIMESTAMP(6) FROM penugasan_guru_mapel p JOIN rombel r ON r.id=p.rombel_id WHERE r.kode='7A'`)
	var period, one, other uint64
	if err = db.QueryRowContext(ctx, `SELECT p.id,s.id FROM setoran_nilai s JOIN penugasan_guru_mapel p ON p.id=s.penugasan_id JOIN rombel r ON r.id=p.rombel_id WHERE r.kode='7A' AND s.revisi=1`).Scan(&period, &one); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, `SELECT s.id FROM setoran_nilai s JOIN penugasan_guru_mapel p ON p.id=s.penugasan_id JOIN rombel r ON r.id=p.rombel_id WHERE r.kode='7B'`).Scan(&other); err != nil {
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
	admin, admin2, wali, guru := login("admin-demo"), login("admin-lain"), login("wali-demo"), login("guru-demo")
	mux := routes.NewWithRecovery(db, false, nil)
	call := func(method, path, token string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, nil)
		if token != "" {
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	path := fmt.Sprintf("/api/v1/notifikasi-setoran?periode_id=%d", period)
	count := func(token string) int {
		t.Helper()
		w := call("GET", path, token)
		if w.Code != 200 {
			t.Fatalf("notices: %d %s", w.Code, w.Body.String())
		}
		var data struct {
			Rows []json.RawMessage `json:"setoran"`
		}
		if e := json.Unmarshal(w.Body.Bytes(), &data); e != nil {
			t.Fatal(e)
		}
		return len(data.Rows)
	}
	if count(admin) != 3 || count(admin2) != 3 || count(wali) != 2 || count(guru) != 0 {
		t.Fatal("scope or historical submissions incorrect")
	}
	mark := fmt.Sprintf("/api/v1/notifikasi-setoran/%d/dibaca", one)
	if w := call("POST", mark, ""); w.Code != 401 {
		t.Fatalf("anonymous: %d", w.Code)
	}
	if w := call("POST", mark, guru); w.Code != 403 {
		t.Fatalf("teacher marked: %d", w.Code)
	}
	if w := call("POST", fmt.Sprintf("/api/v1/notifikasi-setoran/%d/dibaca", other), wali); w.Code != 403 {
		t.Fatalf("other class: %d", w.Code)
	}
	for i := 0; i < 2; i++ {
		if w := call("POST", mark, admin); w.Code != 200 {
			t.Fatalf("mark replay: %d %s", w.Code, w.Body.String())
		}
	}
	if count(admin) != 2 || count(admin2) != 3 || count(wali) != 2 {
		t.Fatal("read status not account-specific")
	}
	if w := call("POST", mark, wali); w.Code != 200 {
		t.Fatalf("wali mark: %d", w.Code)
	}
	if count(admin) != 2 || count(admin2) != 3 || count(wali) != 1 {
		t.Fatal("wali read affected another account")
	}
	results := make(chan int, 2)
	for i := 0; i < 2; i++ {
		go func() { results <- call("POST", mark, admin2).Code }()
	}
	if first, second := <-results, <-results; first != 200 || second != 200 {
		t.Fatalf("concurrent reads: %d %d", first, second)
	}
	exec(`INSERT INTO setoran_nilai(penugasan_id,revisi,dikirim_pada) SELECT p.id,3,UTC_TIMESTAMP(6) FROM penugasan_guru_mapel p JOIN rombel r ON r.id=p.rombel_id WHERE r.kode='7A'`)
	if count(admin) != 3 || count(admin2) != 3 || count(wali) != 2 {
		t.Fatal("new submission did not produce a new unread event")
	}
	exec(`DELETE FROM penugasan_wali WHERE guru_id=(SELECT id FROM guru WHERE kode='wali-demo')`)
	if count(wali) != 0 {
		t.Fatal("former wali retains notices")
	}
	if w := call("POST", mark, wali); w.Code != 403 {
		t.Fatalf("former wali mark: %d", w.Code)
	}
}
