package services_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"radistes/backend/middleware"
	"radistes/backend/migrations"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
	"radistes/backend/third_party/mysql"
)

// Uses only a freshly created, explicitly supplied disposable database.
func TestWaliAssignmentsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_WALI_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_WALI_TEST_DB_DSN to a fresh _test_dev database")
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
	t.Setenv("RADISTES_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher.key"))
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
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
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
		repeated, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(repeated) != 0 {
			t.Fatalf("existing account must be preserved: %v", err)
		}
		if _, _, err := services.Login(ctx, db, issued[0].Username, issued[0].Password); err != nil {
			t.Fatalf("original password changed: %v", err)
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
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM rombel WHERE kode='7D'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("empty source class unexpectedly created: count=%d err=%v", count, err)
		}
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali p
			JOIN rombel r ON r.id=p.rombel_id JOIN guru g ON g.id=p.guru_id
			WHERE r.kode='7E' AND g.nama='Wali Pindah Uji'`).Scan(&count); err != nil || count != 1 {
			t.Fatalf("destination assignment missing: count=%d err=%v", count, err)
		}
	})
}
