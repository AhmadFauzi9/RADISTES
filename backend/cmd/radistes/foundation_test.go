package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	"radistes/backend/third_party/mysql"

	"radistes/backend/migrations"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
)

func TestFoundationMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_TEST_DB_DSN to a fresh test database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("test DSN must point to a database ending in _test_dev")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	ctx := t.Context()
	var tableCount int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()").Scan(&tableCount); err != nil {
		t.Fatal(err)
	}
	if tableCount != 0 {
		t.Fatal("test database must be empty")
	}

	for range 2 {
		if err := migrations.Apply(ctx, db); err != nil {
			t.Fatal(err)
		}
	}
	var versions int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM schema_migrations").Scan(&versions); err != nil || versions != 34 {
		t.Fatalf("migration count = %d, error: %v", versions, err)
	}
	t.Run("upgrade arsip dari skema sebelumnya", func(t *testing.T) {
		for _, table := range []string{"raport_penerbitan_pelaku", "raport_penerbitan_pdf_bagian", "raport_penerbitan_siswa", "raport_penerbitan_sumber_bagian", "raport_penerbitan"} {
			if _, err := db.ExecContext(ctx, "DROP TABLE "+table); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM schema_migrations WHERE version IN ('026_arsip_raport.sql','027_pelaku_arsip_raport.sql')"); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, "INSERT INTO tahun_ajaran (nama) VALUES ('2098/2099')"); err != nil {
			t.Fatal(err)
		}
		if err := migrations.Apply(ctx, db); err != nil {
			t.Fatal(err)
		}
		var count int
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM tahun_ajaran WHERE nama='2098/2099'").Scan(&count); err != nil || count != 1 {
			t.Fatalf("existing data changed: %d %v", count, err)
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM tahun_ajaran WHERE nama='2098/2099'"); err != nil {
			t.Fatal(err)
		}
	})
	password := rand.Text()
	t.Run("bootstrap Admin pertama", func(t *testing.T) {
		token := rand.Text() + rand.Text()
		t.Setenv("RADISTES_SETUP_TOKEN", token)
		api := httptest.NewServer(routes.New(db, false))
		defer api.Close()
		status, err := api.Client().Get(api.URL + "/api/v1/setup")
		if err != nil {
			t.Fatal(err)
		}
		var setup map[string]bool
		err = json.NewDecoder(status.Body).Decode(&setup)
		status.Body.Close()
		if err != nil || status.StatusCode != 200 || !setup["available"] || setup["initialized"] {
			t.Fatalf("invalid initial setup status: %v (%v)", setup, err)
		}
		type result struct {
			username string
			code     int
			err      error
		}
		create := func(username, setupToken string) result {
			body, err := json.Marshal(map[string]string{"nama": "Admin Setup Uji", "username": username, "password": password, "setup_token": setupToken})
			if err != nil {
				return result{err: err}
			}
			response, err := api.Client().Post(api.URL+"/api/v1/setup/superuser", "application/json", bytes.NewReader(body))
			if err != nil {
				return result{err: err}
			}
			response.Body.Close()
			return result{username: username, code: response.StatusCode}
		}
		if invalid := create("setup-a", "salah"); invalid.err != nil || invalid.code != 403 {
			t.Fatalf("invalid setup token: %d (%v)", invalid.code, invalid.err)
		}
		results := make(chan result, 2)
		go func() { results <- create("setup-a", token) }()
		go func() { results <- create("setup-b", token) }()
		var created string
		var conflicts int
		for range 2 {
			attempt := <-results
			if attempt.err != nil {
				t.Fatal(attempt.err)
			}
			switch attempt.code {
			case 201:
				created = attempt.username
			case 409:
				conflicts++
			default:
				t.Fatalf("unexpected setup status: %d", attempt.code)
			}
		}
		if created == "" || conflicts != 1 {
			t.Fatal("expected a single Admin from two concurrent setup requests")
		}
		body, err := json.Marshal(map[string]string{"username": created, "password": password})
		if err != nil {
			t.Fatal(err)
		}
		login, err := api.Client().Post(api.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		login.Body.Close()
		if login.StatusCode != 204 || len(login.Cookies()) != 1 {
			t.Fatal("new Admin could not log in")
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM akun WHERE username IN ('setup-a', 'setup-b')"); err != nil {
			t.Fatal(err)
		}
	})
	if t.Failed() {
		return
	}
	t.Run("seeder Admin pertama", func(t *testing.T) {
		const seedPassword = "Abcdefé1"
		if created, err := seed.Superuser(ctx, db, "Admin Seeder", "seed-admin", "ééééééé"); err == nil || created {
			t.Fatalf("short password accepted: %t (%v)", created, err)
		}
		if created, err := seed.Superuser(ctx, db, "Admin Seeder", " Seed-Admin ", seedPassword); err != nil || !created {
			t.Fatalf("seed Admin: %t (%v)", created, err)
		}
		if created, err := seed.Superuser(ctx, db, "Admin Tambahan", "seed-extra", rand.Text()); err != nil || created {
			t.Fatalf("second seeding: %t (%v)", created, err)
		}
		if _, _, err := services.Login(ctx, db, "seed-admin", seedPassword); err != nil {
			t.Fatalf("seeded Admin login: %v", err)
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM akun WHERE username = 'seed-admin'"); err != nil {
			t.Fatal(err)
		}
	})
	if t.Failed() {
		return
	}
	if err := seed.Demo(ctx, db, cfg.DBName, password); err != nil {
		t.Fatal(err)
	}
	t.Run("pemulihan Google Authenticator, email, dan terminal", func(t *testing.T) {
		testAdminRecovery(t, db, password)
	})

	var classID, periodID, yearID int64
	if err := db.QueryRowContext(ctx, "SELECT id, tahun_ajaran_id FROM rombel WHERE kode = '7A'").Scan(&classID, &yearID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRowContext(ctx, "SELECT id FROM periode_penilaian WHERE tahun_ajaran_id = ?", yearID).Scan(&periodID); err != nil {
		t.Fatal(err)
	}
	t.Run("struktur arsip raport", func(t *testing.T) {
		var adminID, studentID int64
		if err := db.QueryRowContext(ctx, "SELECT id FROM akun WHERE username='admin-demo'").Scan(&adminID); err != nil {
			t.Fatal(err)
		}
		if err := db.QueryRowContext(ctx, "SELECT id FROM siswa WHERE nis='00001'").Scan(&studentID); err != nil {
			t.Fatal(err)
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback()
		hash := sha256.Sum256([]byte("sumber sintetis"))
		insert := `INSERT INTO raport_penerbitan (periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) VALUES (?,?,?,?,UTC_TIMESTAMP(6),'uji',1,?,?)`
		first, err := tx.ExecContext(ctx, insert, periodID, classID, 1, adminID, hash[:], 15)
		if err != nil {
			t.Fatal(err)
		}
		publicationID, err := first.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		if _, err = tx.ExecContext(ctx, insert, periodID, classID, 1, adminID, hash[:], 15); err == nil {
			t.Fatal("duplicate report version accepted")
		}
		if _, err = tx.ExecContext(ctx, insert, periodID, classID, 2, adminID, hash[:], 15); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO raport_penerbitan_sumber_bagian VALUES (?,?,?)", publicationID, 0, []byte("sumber sintetis")); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO raport_penerbitan_siswa VALUES (?,?,?,?,?,?)", publicationID, studentID, "00001", "Siswa Uji", hash[:], 8); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO raport_penerbitan_pdf_bagian VALUES (?,?,?,?)", publicationID, studentID, 0, []byte("pdf uji")); err != nil {
			t.Fatal(err)
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO raport_penerbitan_pdf_bagian VALUES (?,?,?,?)", publicationID, studentID+99999, 0, []byte("pdf uji")); err == nil {
			t.Fatal("orphan report chunk accepted")
		}
		var count int
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM raport_penerbitan WHERE periode_id=? AND rombel_id=?", periodID, classID).Scan(&count); err != nil || count != 2 {
			t.Fatalf("report versions: %d %v", count, err)
		}
	})
	t.Run("upgrade nama pelaku arsip", func(t *testing.T) {
		var adminID int64
		if err := db.QueryRowContext(ctx, "SELECT id FROM akun WHERE username='admin-demo'").Scan(&adminID); err != nil {
			t.Fatal(err)
		}
		hash := sha256.Sum256([]byte("sumber uji"))
		result, err := db.ExecContext(ctx, `INSERT INTO raport_penerbitan (periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) VALUES (?,?,1,?,UTC_TIMESTAMP(6),'uji',1,?,?)`, periodID, classID, adminID, hash[:], 10)
		if err != nil {
			t.Fatal(err)
		}
		id, err := result.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "DROP TABLE raport_penerbitan_pelaku"); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "DELETE FROM schema_migrations WHERE version='027_pelaku_arsip_raport.sql'"); err != nil {
			t.Fatal(err)
		}
		if err = migrations.Apply(ctx, db); err != nil {
			t.Fatal(err)
		}
		var name string
		if err = db.QueryRowContext(ctx, "SELECT nama FROM raport_penerbitan_pelaku WHERE penerbitan_id=?", id).Scan(&name); err != nil || name != "Admin Uji" {
			t.Fatalf("actor backfill: %q %v", name, err)
		}
		if _, err = db.ExecContext(ctx, "DELETE FROM raport_penerbitan_pelaku WHERE penerbitan_id=?", id); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "DELETE FROM raport_penerbitan WHERE id=?", id); err != nil {
			t.Fatal(err)
		}
	})
	result, err := db.ExecContext(ctx, "INSERT INTO rombel (tahun_ajaran_id, kode) VALUES (?, '7B')", yearID)
	if err != nil {
		t.Fatal(err)
	}
	otherID, err := result.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}

	server := httptest.NewTLSServer(routes.New(db, true))
	t.Cleanup(server.Close)
	newClient := func() *http.Client {
		jar, err := cookiejar.New(nil)
		if err != nil {
			t.Fatal(err)
		}
		client := *server.Client()
		client.Jar = jar
		return &client
	}
	var studentOperationCounter atomic.Uint64
	call := func(client *http.Client, method, path string, body []byte, status int) ([]byte, *http.Response) {
		t.Helper()
		request, err := http.NewRequestWithContext(ctx, method, server.URL+path, bytes.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		if body != nil {
			request.Header.Set("Content-Type", "application/json")
		}
		if strings.HasPrefix(path, "/api/v1/siswa") && !strings.HasPrefix(path, "/api/v1/siswa/impor") && (method == http.MethodPost || method == http.MethodPatch || method == http.MethodDelete) {
			request.Header.Set("Idempotency-Key", fmt.Sprintf("student-foundation-%08d", studentOperationCounter.Add(1)))
		}
		response, err := client.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		payload, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != status {
			t.Fatalf("%s %s: got %d, want %d. %s", method, path, response.StatusCode, status, payload)
		}
		return payload, response
	}

	endpoint := func(rombel, period int64) string {
		return fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", rombel, period)
	}
	anon := newClient()
	call(anon, http.MethodGet, "/api/v1/health", nil, 200)
	call(anon, http.MethodGet, endpoint(classID, periodID), nil, 401)
	for _, request := range []struct{ method, path, body string }{
		{http.MethodGet, "/api/v1/master-kelas?tahun_ajaran=2026%2F2027", ""},
		{http.MethodGet, "/api/v1/tahun-ajaran", ""},
		{http.MethodPost, "/api/v1/master-kelas", `{}`},
		{http.MethodDelete, "/api/v1/master-kelas/0", ""},
		{http.MethodPost, "/api/v1/tahun-ajaran", `{}`},
		{http.MethodPut, "/api/v1/tahun-ajaran/0/aktif", ""},
	} {
		var body []byte
		if request.body != "" {
			body = []byte(request.body)
		}
		call(anon, request.method, request.path, body, 401)
	}
	call(anon, http.MethodPost, "/api/v1/auth/login", []byte(`{"username":"admin-demo","password":"wrong"}`), 401)

	t.Run("batas login dan sesi kedaluwarsa", func(t *testing.T) {
		wrong := []byte(`{"username":"limit-fixture","password":"wrong"}`)
		for range 4 {
			call(anon, http.MethodPost, "/api/v1/auth/login", wrong, 401)
		}
		_, limited := call(anon, http.MethodPost, "/api/v1/auth/login", wrong, 429)
		if limited.Header.Get("Retry-After") != "900" {
			t.Fatalf("unexpected cooldown header: %q", limited.Header.Get("Retry-After"))
		}
		call(anon, http.MethodPost, "/api/v1/auth/login", []byte(`{"username":" LIMIT-FIXTURE ","password":"wrong"}`), 429)

		client := newClient()
		body, err := json.Marshal(map[string]string{"username": "admin-demo", "password": password})
		if err != nil {
			t.Fatal(err)
		}
		_, login := call(client, http.MethodPost, "/api/v1/auth/login", body, 204)
		profile, _ := call(client, http.MethodGet, "/api/v1/me", nil, 200)
		var session struct {
			Remaining int64 `json:"sesi_tersisa_ms"`
		}
		if err := json.Unmarshal(profile, &session); err != nil || session.Remaining <= 0 || session.Remaining > 8*60*60*1000 {
			t.Fatalf("incorrect session duration: %d (%v)", session.Remaining, err)
		}
		hash := sha256.Sum256([]byte(login.Cookies()[0].Value))
		if _, err := db.ExecContext(ctx, "UPDATE sesi SET expires_at = UTC_TIMESTAMP() WHERE token_hash = ?", hash[:]); err != nil {
			t.Fatal(err)
		}
		call(client, http.MethodGet, "/api/v1/me", nil, 401)
	})

	t.Run("profil akun", func(t *testing.T) {
		const profilePath = "/api/v1/me"
		const photoPath = profilePath + "/foto"
		const passwordPath = profilePath + "/password"
		call(anon, http.MethodPatch, profilePath, []byte(`{"nama":"Tanpa Sesi"}`), 401)
		call(anon, http.MethodGet, photoPath, nil, 401)
		call(anon, http.MethodPut, passwordPath, []byte(`{}`), 401)

		loginBody := func(username, secret string) []byte {
			body, err := json.Marshal(map[string]string{"username": username, "password": secret})
			if err != nil {
				t.Fatal(err)
			}
			return body
		}
		active, other, admin := newClient(), newClient(), newClient()
		for _, client := range []*http.Client{active, other} {
			call(client, http.MethodPost, "/api/v1/auth/login", loginBody("guru-demo", password), 204)
		}
		call(admin, http.MethodPost, "/api/v1/auth/login", loginBody("admin-demo", password), 204)
		call(active, http.MethodPatch, profilePath, []byte(`{"nama":"  "}`), 422)
		call(active, http.MethodPatch, profilePath, []byte(`{"nama":"Guru Baru","role":"admin"}`), 400)
		call(active, http.MethodPatch, profilePath, []byte(`{"nama":" Guru Baru "}`), 204)
		call(active, http.MethodPatch, profilePath, []byte(`{"username":"@tidak-valid"}`), 422)
		conflict, _ := call(active, http.MethodPatch, profilePath, []byte(`{"nama":"Nama Bentrok","username":" ADMIN-DEMO "}`), 409)
		if !bytes.Contains(conflict, []byte("Username sudah tersedia.")) {
			t.Fatalf("unexpected duplicate username response: %s", conflict)
		}
		call(active, http.MethodPatch, profilePath, []byte(`{"username":" Guru-BARU "}`), 204)
		call(anon, http.MethodPost, "/api/v1/auth/login", loginBody("guru-demo", password), 401)
		call(other, http.MethodPost, "/api/v1/auth/login", loginBody("guru-baru", password), 204)

		putPhoto := func(data []byte, mediaType string, status int) {
			t.Helper()
			req, err := http.NewRequestWithContext(ctx, http.MethodPut, server.URL+photoPath, bytes.NewReader(data))
			if err != nil {
				t.Fatal(err)
			}
			req.Header.Set("Content-Type", mediaType)
			response, err := active.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer response.Body.Close()
			if response.StatusCode != status {
				t.Fatalf("photo status %d, want %d", response.StatusCode, status)
			}
		}
		photo, err := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/hr0AAAAASUVORK5CYII=")
		if err != nil {
			t.Fatal(err)
		}
		call(active, http.MethodGet, photoPath, nil, 404)
		putPhoto([]byte("bukan gambar"), "image/png", 422)
		putPhoto(photo, "image/svg+xml", 415)
		putPhoto(make([]byte, (1<<20)+1), "image/png", 413)
		putPhoto(photo, "image/png", 204)
		data, response := call(active, http.MethodGet, photoPath, nil, 200)
		if !bytes.Equal(data, photo) || response.Header.Get("Content-Type") != "image/png" {
			t.Fatal("saved photo differs from upload")
		}
		call(admin, http.MethodGet, photoPath, nil, 404)
		profile, _ := call(active, http.MethodGet, profilePath, nil, 200)
		var current struct {
			Name         string `json:"nama"`
			Username     string `json:"username"`
			UsernameAwal string `json:"username_awal"`
			Role         string `json:"role"`
			PhotoURL     string `json:"foto_url"`
		}
		if err := json.Unmarshal(profile, &current); err != nil || current.Name != "Guru Baru" || current.Username != "guru-baru" || current.UsernameAwal != "guru-demo" || current.Role != "gurumapel" || current.PhotoURL != photoPath {
			t.Fatalf("unexpected profile: %s (%v)", profile, err)
		}
		call(active, http.MethodPatch, profilePath, []byte(`{"username":"guru-demo"}`), 204)
		call(active, http.MethodDelete, photoPath, nil, 204)
		call(active, http.MethodGet, photoPath, nil, 404)

		const newPassword = "Abcdefé1"
		changeBody := func(old, next string) []byte {
			body, err := json.Marshal(map[string]string{"password_saat_ini": old, "password_baru": next})
			if err != nil {
				t.Fatal(err)
			}
			return body
		}
		for _, example := range []struct{ password, message string }{
			{"ééééééé", "Password minimal 8 karakter."},
			{strings.Repeat("a", 1025), "Gunakan password yang lebih pendek."},
		} {
			body, _ := call(active, http.MethodPut, passwordPath, changeBody(password, example.password), 422)
			if !bytes.Contains(body, []byte(example.message)) {
				t.Fatalf("unexpected password validation response: %s", body)
			}
		}
		call(active, http.MethodPut, passwordPath, changeBody("salah", newPassword), 403)
		call(active, http.MethodPut, passwordPath, changeBody(password, newPassword), 204)
		call(active, http.MethodGet, profilePath, nil, 200)
		call(other, http.MethodGet, profilePath, nil, 401)
		call(admin, http.MethodGet, profilePath, nil, 200)
		call(anon, http.MethodPost, "/api/v1/auth/login", loginBody("guru-demo", password), 401)
		call(other, http.MethodPost, "/api/v1/auth/login", loginBody("guru-demo", newPassword), 204)
		call(active, http.MethodPut, passwordPath, changeBody(newPassword, password), 204)
	})

	for _, scenario := range []struct {
		username, role string
	}{
		{"admin-demo", "admin"},
		{"wali-demo", "walikelas"},
		{"guru-demo", "gurumapel"},
	} {
		t.Run(scenario.role, func(t *testing.T) {
			client := newClient()
			body, err := json.Marshal(map[string]string{"username": scenario.username, "password": password})
			if err != nil {
				t.Fatal(err)
			}
			_, response := call(client, http.MethodPost, "/api/v1/auth/login", body, 204)
			cookies := response.Cookies()
			if len(cookies) != 1 || !cookies[0].Secure || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteStrictMode {
				t.Fatal("missing secure session cookie")
			}
			var plaintextCount int
			if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM sesi WHERE token_hash = ?", cookies[0].Value).Scan(&plaintextCount); err != nil || plaintextCount != 0 {
				t.Fatal("token must not be stored as plaintext")
			}
			profile, _ := call(client, http.MethodGet, "/api/v1/me", nil, 200)
			var actual struct {
				Role string `json:"role"`
			}
			if err := json.Unmarshal(profile, &actual); err != nil || actual.Role != scenario.role {
				t.Fatalf("unexpected role %q: %v", actual.Role, err)
			}
			call(client, http.MethodGet, "/api/v1/master-kelas?tahun_ajaran=2026%2F2027", nil, 200)
			call(client, http.MethodGet, "/api/v1/tahun-ajaran", nil, 200)
			changeStatus, classDeleteStatus, yearActivateStatus := 403, 403, 403
			if scenario.role == "admin" {
				changeStatus, classDeleteStatus, yearActivateStatus = 422, 409, 400
			}
			call(client, http.MethodPost, "/api/v1/master-kelas", []byte(`{}`), changeStatus)
			call(client, http.MethodDelete, "/api/v1/master-kelas/0", nil, classDeleteStatus)
			call(client, http.MethodPost, "/api/v1/tahun-ajaran", []byte(`{}`), changeStatus)
			call(client, http.MethodPut, "/api/v1/tahun-ajaran/0/aktif", nil, yearActivateStatus)
			if scenario.role != "gurumapel" {
				roster, _ := call(client, http.MethodGet, endpoint(classID, periodID), nil, 200)
				var listing struct {
					Code     string `json:"kode_rombel"`
					Students []struct {
						NIS string `json:"nis"`
					} `json:"siswa"`
				}
				if err := json.Unmarshal(roster, &listing); err != nil || listing.Code != "7A" ||
					len(listing.Students) != 2 || listing.Students[0].NIS != "00001" || listing.Students[1].NIS != "00002" {
					t.Fatalf("invalid roster: %s, error: %v", roster, err)
				}
			} else {
				call(client, http.MethodGet, endpoint(classID, periodID), nil, 403)
			}
			if scenario.role == "admin" {
				call(client, http.MethodGet, endpoint(otherID, periodID), nil, 200)
				call(client, http.MethodGet, endpoint(classID, periodID+99), nil, 404)
			} else {
				call(client, http.MethodGet, endpoint(otherID, periodID), nil, 403)
				call(client, http.MethodGet, endpoint(classID, periodID+99), nil, 403)
			}
			call(client, http.MethodPost, "/api/v1/auth/logout", nil, 204)
			replayed, err := http.NewRequestWithContext(ctx, http.MethodGet, server.URL+"/api/v1/me", nil)
			if err != nil {
				t.Fatal(err)
			}
			replayed.AddCookie(cookies[0])
			old, err := client.Do(replayed)
			if err != nil {
				t.Fatal(err)
			}
			old.Body.Close()
			if old.StatusCode != 401 {
				t.Fatalf("revoked session accepted: %d", old.StatusCode)
			}
		})
	}

	t.Run("data siswa dan biodata", func(t *testing.T) {
		login := func(username string) *http.Client {
			client := newClient()
			body, err := json.Marshal(map[string]string{"username": username, "password": password})
			if err != nil {
				t.Fatal(err)
			}
			call(client, http.MethodPost, "/api/v1/auth/login", body, 204)
			return client
		}
		admin, wali, guru := login("admin-demo"), login("wali-demo"), login("guru-demo")
		for _, tc := range []struct {
			client              *http.Client
			periods, classCount int
		}{
			{admin, 1, 2}, {wali, 1, 1}, {guru, 0, 0},
		} {
			for _, list := range []struct {
				path, key string
				count     int
			}{
				{"/api/v1/periode", "periode", tc.periods},
				{fmt.Sprintf("/api/v1/rombel?periode_id=%d", periodID), "rombel", tc.classCount},
			} {
				body, _ := call(tc.client, http.MethodGet, list.path, nil, 200)
				var payload map[string][]json.RawMessage
				if err := json.Unmarshal(body, &payload); err != nil || payload[list.key] == nil || len(payload[list.key]) != list.count {
					t.Fatalf("invalid list %s: %s (%v)", list.path, body, err)
				}
			}
		}

		var studentID int64
		if err := db.QueryRowContext(ctx, "SELECT id FROM siswa WHERE nis = '00001'").Scan(&studentID); err != nil {
			t.Fatal(err)
		}
		editPath := func(rombel int64) string {
			return fmt.Sprintf("/api/v1/siswa/%d/biodata?rombel_id=%d&periode_id=%d", studentID, rombel, periodID)
		}
		importPath := fmt.Sprintf("/api/v1/siswa/biodata/impor?periode_id=%d", periodID)
		call(wali, http.MethodPatch, editPath(classID), []byte(`{"tempat_lahir":" Jember ","tanggal_lahir":"2012-08-17","nama_orang_tua":"Orang Tua Awal"}`), 204)
		call(wali, http.MethodPatch, editPath(otherID), []byte(`{"tempat_lahir":"Tidak diizinkan"}`), 403)
		call(guru, http.MethodPatch, editPath(classID), []byte(`{"tempat_lahir":"Tidak diizinkan"}`), 403)
		call(wali, http.MethodPost, importPath, []byte(`{"rows":[]}`), 403)
		call(admin, http.MethodPatch, editPath(classID), []byte(`{"tanggal_lahir":"2012-02-30"}`), 422)
		call(admin, http.MethodPatch, editPath(classID), []byte(`{"nama_orang_tua":"Orang Tua Diedit"}`), 204)

		verify := func(client *http.Client, place, date, parent string) {
			t.Helper()
			body, _ := call(client, http.MethodGet, endpoint(classID, periodID), nil, 200)
			var listing struct {
				Students []struct {
					Place  string  `json:"tempat_lahir"`
					Date   *string `json:"tanggal_lahir"`
					Parent string  `json:"nama_orang_tua"`
				} `json:"siswa"`
			}
			if err := json.Unmarshal(body, &listing); err != nil || len(listing.Students) != 2 {
				t.Fatalf("invalid biodata: %s (%v)", body, err)
			}
			first := listing.Students[0]
			if first.Place != place || first.Parent != parent || (date == "" && first.Date != nil) ||
				(date != "" && (first.Date == nil || *first.Date != date)) {
				t.Fatalf("unexpected biodata: %s", body)
			}
		}
		verify(wali, "Jember", "2012-08-17", "Orang Tua Diedit")
		for _, invalid := range []string{
			`{"row_number":7,"nis":"00009","rombel":"7A","biodata":{"tempat_lahir":"Tidak cocok"}}`,
			`{"row_number":7,"nis":"00001","rombel":"7A","biodata":{"tempat_lahir":"Duplikat"}}`,
			`{"row_number":7,"nis":"00002","rombel":"7A","biodata":{"tanggal_lahir":"2012-02-30"}}`,
		} {
			batch := `{"rows":[{"row_number":5,"nis":"00001","rombel":"7A","biodata":{"nama_orang_tua":"Tidak boleh tersimpan"}},` + invalid + `]}`
			body, _ := call(admin, http.MethodPost, importPath, []byte(batch), 422)
			var problem struct {
				Row int `json:"row_number"`
			}
			if err := json.Unmarshal(body, &problem); err != nil || problem.Row != 7 {
				t.Fatalf("invalid row error: %s (%v)", body, err)
			}
			verify(admin, "Jember", "2012-08-17", "Orang Tua Diedit")
		}

		call(admin, http.MethodPost, importPath, []byte(`{"rows":[{"row_number":5,"nis":"00001","rombel":"7a","biodata":{"tempat_lahir":" ","nama_orang_tua":"Orang Tua Impor"}}]}`), 200)
		verify(wali, "Jember", "2012-08-17", "Orang Tua Impor")
		call(wali, http.MethodPatch, editPath(classID), []byte(`{"tanggal_lahir":""}`), 204)
		verify(admin, "Jember", "", "Orang Tua Impor")
	})

	t.Run("admin mengelola master kelas dan tahun", func(t *testing.T) {
		admin := newClient()
		body, err := json.Marshal(map[string]string{"username": "admin-demo", "password": password})
		if err != nil {
			t.Fatal(err)
		}
		call(admin, http.MethodPost, "/api/v1/auth/login", body, 204)
		call(admin, http.MethodPost, "/api/v1/tahun-ajaran", []byte(`{"nama":"2031/2032"}`), 200)
		call(admin, http.MethodPost, "/api/v1/tahun-ajaran", []byte(`{"nama":"2031/2032"}`), 409)
		var newYearID int64
		if err := db.QueryRowContext(ctx, "SELECT id FROM tahun_ajaran WHERE nama='2031/2032'").Scan(&newYearID); err != nil {
			t.Fatal(err)
		}
		call(admin, http.MethodPut, fmt.Sprintf("/api/v1/tahun-ajaran/%d/aktif", newYearID), nil, 200)
		var activeID int64
		if err := db.QueryRowContext(ctx, "SELECT tahun_ajaran_id FROM pengaturan_tahun_ajaran WHERE id=1").Scan(&activeID); err != nil || activeID != newYearID {
			t.Fatalf("active year: %d (%v)", activeID, err)
		}
		call(admin, http.MethodPost, "/api/v1/master-kelas", []byte(`{"tahun_ajaran":"2031/2032","kode":"9Z"}`), 200)
		call(admin, http.MethodPost, "/api/v1/master-kelas", []byte(`{"tahun_ajaran":"2026/2027","kode":"9Z"}`), 409)
		for _, year := range []string{"2026%2F2027", "2031%2F2032"} {
			listing, _ := call(admin, http.MethodGet, "/api/v1/master-kelas?tahun_ajaran="+year, nil, 200)
			if !bytes.Contains(listing, []byte(`"kode":"9Z"`)) {
				t.Fatalf("master class missing for %s: %s", year, listing)
			}
		}
		var masterID int64
		if err := db.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode='9Z'").Scan(&masterID); err != nil {
			t.Fatal(err)
		}
		call(admin, http.MethodDelete, fmt.Sprintf("/api/v1/master-kelas/%d", masterID), nil, 200)
		var count int
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM rombel WHERE id=? AND tahun_ajaran_id=?", classID, yearID).Scan(&count); err != nil || count != 1 {
			t.Fatalf("existing class changed: %d (%v)", count, err)
		}
	})
}
