package seed_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"os"
	"radister/backend/controllers/auth"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/seed"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
	"strings"
	"testing"
)

func TestSuperadminSeedMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_SUPERADMIN_TEST_DSN")
	if dsn == "" {
		t.Skip("requires empty _test_dev database")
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
	var count int
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("requires empty database", err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-lama','Admin Lama',TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`); err != nil {
		t.Fatal(err)
	}
	if created, e := seed.Superadmin(ctx, db, "Superadmin Uji", "admin-lama", "PasswordUji123!"); created || e == nil {
		t.Fatal("promoted existing account", e)
	}
	if created, e := seed.Superadmin(ctx, db, "Superadmin Uji", "superadmin-uji", ""); created || e == nil {
		t.Fatal("missing password accepted", e)
	}
	created, e := seed.Superadmin(ctx, db, "Superadmin Uji", "superadmin-uji", "PasswordUji123!")
	if e != nil || !created {
		t.Fatal("failed initial seed", e)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM akun WHERE username='admin-lama' AND is_admin=TRUE AND is_superadmin=FALSE`).Scan(&count); err != nil || count != 1 {
		t.Fatal("existing Admin changed", err)
	}
	if created, e = seed.Superadmin(ctx, db, "New Name", "other-superadmin", ""); e != nil || created {
		t.Fatal("repeat seed changed account", e)
	}
	token, _, e := services.Login(ctx, db, "superadmin-uji", "PasswordUji123!")
	if e != nil {
		t.Fatal("seed login", e)
	}
	hash, ok := services.SessionHash(token)
	if !ok {
		t.Fatal("invalid session")
	}
	actor, e := models.SessionAccount(ctx, db, hash)
	if e != nil || !actor.Admin || !actor.Superadmin {
		t.Fatal("superadmin session flags", e)
	}
	response := httptest.NewRecorder()
	controller := auth.Controller{DB: db}
	controller.Me(response, httptest.NewRequest("GET", "/api/v1/me", nil), actor)
	var profile struct {
		Role string `json:"role"`
	}
	if e = json.Unmarshal(response.Body.Bytes(), &profile); e != nil || profile.Role != "superadmin" {
		t.Fatal("profile role", response.Body.String(), e)
	}
	_, e = db.Exec(`INSERT INTO akun(username,nama,is_admin,is_superadmin,salt,password_hash) VALUES('superadmin-lain','Tidak Boleh',TRUE,TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`)
	if e == nil {
		t.Fatal("second Superadmin accepted")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal("migration replay", err)
	}
}
