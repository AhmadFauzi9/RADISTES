package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
)

func TestProfileOperationsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_PROFILE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_PROFILE_TEST_DB_DSN to an empty _test_dev database")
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
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "key"))
	salt := make([]byte, 16)
	hash, err := PasswordHash("AwalSintetis123!", salt)
	if err != nil {
		t.Fatal(err)
	}
	sessions := map[uint64][32]byte{}
	for id := uint64(1); id <= 3; id++ {
		var teacher any
		if id != 1 {
			teacher = id
			if _, err = db.Exec(`INSERT INTO guru(id,kode,nama) VALUES(?,?,'Guru Uji')`, id, "uji-"+string(rune('a'+id))); err != nil {
				t.Fatal(err)
			}
		}
		if _, err = db.Exec(`INSERT INTO akun(id,guru_id,username,nama,is_admin,salt,password_hash) VALUES(?,?,?,?,?,?,?)`, id, teacher, "akun-uji-"+string(rune('a'+id)), "Akun Uji", id == 1, salt, hash); err != nil {
			t.Fatal(err)
		}
		session := sha256.Sum256([]byte{byte(id)})
		sessions[id] = session
		if _, err = db.Exec(`INSERT INTO sesi(token_hash,akun_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))`, session[:], id); err != nil {
			t.Fatal(err)
		}
	}
	key := func(c string) string { return strings.Repeat(c, 32) }
	for id := uint64(1); id <= 3; id++ {
		session := sessions[id]
		name := "Nama Uji"
		opKey := key(string(rune('a' + id)))
		out := make(chan error, 2)
		for i := 0; i < 2; i++ {
			go func() { out <- SaveProfileIdentityOnce(ctx, db, id, session, opKey, &name, nil) }()
		}
		if a, b := <-out, <-out; a != nil || b != nil {
			t.Fatalf("identity replay %v %v", a, b)
		}
		other := "Berbeda"
		if err = SaveProfileIdentityOnce(ctx, db, id, session, opKey, &other, nil); !errors.Is(err, ErrOperationMismatch) {
			t.Fatalf("mismatched payload %v", err)
		}
		if _, err = ReadProfileOperation(ctx, db, id%3+1, opKey); !errors.Is(err, sql.ErrNoRows) {
			t.Fatalf("other account status %v", err)
		}
	}
	session := sessions[1]
	photo := []byte("synthetic-image-service-fixture")
	if err = SaveProfilePhotoOnce(ctx, db, 1, session, key("f"), "image/png", photo); err != nil {
		t.Fatal(err)
	}
	if err = DeleteProfilePhotoOnce(ctx, db, 1, session, key("g")); err != nil {
		t.Fatal(err)
	}
	if err = SaveProfilePhotoOnce(ctx, db, 1, session, key("f"), "image/png", photo); err != nil {
		t.Fatal(err)
	}
	db.QueryRow(`SELECT COUNT(*) FROM foto_akun`).Scan(&count)
	if count != 0 {
		t.Fatal("old replay restored deleted photo")
	}
	extra := sha256.Sum256([]byte("other-session"))
	db.Exec(`INSERT INTO sesi(token_hash,akun_id,expires_at) VALUES(?,1,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))`, extra[:])
	if err = ChangeProfilePasswordOnce(ctx, db, 1, session, key("p"), "SalahSintetis123!", "BaruSintetis123!"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatal(err)
	}
	if _, err = ReadProfileOperation(ctx, db, 1, key("p")); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("failed request committed operation")
	}
	out := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			out <- ChangeProfilePasswordOnce(ctx, db, 1, session, key("p"), "AwalSintetis123!", "BaruSintetis123!")
		}()
	}
	if a, b := <-out, <-out; a != nil || b != nil {
		t.Fatalf("password replay %v %v", a, b)
	}
	var firstHash, secondHash []byte
	db.QueryRow(`SELECT password_hash FROM akun WHERE id=1`).Scan(&firstHash)
	if err = ChangeProfilePasswordOnce(ctx, db, 1, session, key("p"), "AwalSintetis123!", "BaruSintetis123!"); err != nil {
		t.Fatal(err)
	}
	db.QueryRow(`SELECT password_hash FROM akun WHERE id=1`).Scan(&secondHash)
	if string(firstHash) != string(secondHash) {
		t.Fatal("password hashed again")
	}
	if err = ChangeProfilePasswordOnce(ctx, db, 1, session, key("p"), "AwalSintetis123!", "LainSintetis123!"); !errors.Is(err, ErrOperationMismatch) {
		t.Fatal("different password replay", err)
	}
	if err = ChangeProfilePasswordOnce(ctx, db, 1, extra, key("q"), "BaruSintetis123!", "LainSintetis123!"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatal("revoked session", err)
	}
	db.QueryRow(`SELECT COUNT(*) FROM sesi WHERE akun_id=1`).Scan(&count)
	if count != 1 {
		t.Fatalf("sessions %d", count)
	}
	db.QueryRow(`SELECT COUNT(*) FROM aktivitas_akun_admin WHERE akun_id=1 AND aktivitas='ubah_sandi'`).Scan(&count)
	if count != 1 {
		t.Fatalf("activity duplicated %d", count)
	}
	var kind string
	var result, requestHash []byte
	db.QueryRow(`SELECT jenis,hasil_json,hash_permintaan FROM operasi_idempoten WHERE akun_id=1 AND kunci=?`, key("p")).Scan(&kind, &result, &requestHash)
	if string(result) != `{"ok":true}` || len(requestHash) != 32 || strings.Contains(string(result), "Sintetis") {
		t.Fatal("secret in operation")
	}
	status, err := CloseProfileOperation(ctx, db, 1, session, key("p"))
	if err != nil || status["status"] != "selesai" {
		t.Fatalf("close committed %v %v", status, err)
	}
	status, err = CloseProfileOperation(ctx, db, 1, session, key("z"))
	if err != nil || status["status"] != "dibatalkan" {
		t.Fatalf("close pending %v %v", status, err)
	}
	name := "Terlambat"
	if err = SaveProfileIdentityOnce(ctx, db, 1, session, key("z"), &name, nil); !errors.Is(err, ErrOperationMismatch) {
		t.Fatal("late request", err)
	}
	db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=1`)
	if err = SaveProfileIdentityOnce(ctx, db, 1, session, key("a"), &name, nil); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatal("inactive account", err)
	}
}
