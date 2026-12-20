package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
	"strconv"
	"strings"
	"testing"
)

func TestProfileRecoveryValidation(t *testing.T) {
	for _, r := range []ProfileRecovery{
		{Key: strings.Repeat("a", 32), Kind: "password", Args: settingsTestArgs("JanganSimpan123!")},
		{Key: strings.Repeat("a", 32), Kind: "identitas", Args: settingsTestArgs(map[string]string{"nama": "Fiktif", "password": "dilarang"})},
		{Key: strings.Repeat("a", 32), Kind: "foto", Args: settingsTestArgs(map[string]string{"type": "text/plain", "data": "YQ=="})},
	} {
		if err := validateProfileRecovery(r); err == nil {
			t.Fatal("secret or invalid profile recovery accepted", r.Kind)
		}
	}
	if err := validateProfileRecovery(ProfileRecovery{Key: strings.Repeat("a", 32), Kind: "password", Args: []json.RawMessage{}}); err != nil {
		t.Fatal(err)
	}
}
func TestProfileRecoveryAcrossSessionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_PROFILE_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_PROFILE_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	other, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close()
	ctx := context.Background()
	var count int
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("database must be empty", err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher.key"))
	insert := func(query string, args ...any) uint64 {
		t.Helper()
		res, e := db.ExecContext(ctx, query, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := res.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	salt := make([]byte, 16)
	hash, e := PasswordHash("AwalFiktif123!", salt)
	if e != nil {
		t.Fatal(e)
	}
	sessions := map[uint64][][32]byte{}
	var accounts []uint64
	for i := 0; i < 3; i++ {
		var guru any
		if i > 0 {
			guru = insert(`INSERT INTO guru(kode_kurikulum,nama) VALUES(?,?)`, strconv.Itoa(990+i), "Guru Fiktif "+strconv.Itoa(i))
		}
		id := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES(?,?,?,?,?,?)`, guru, "profil-fiktif-"+strconv.Itoa(i), "Akun Fiktif", i == 0, salt, hash)
		accounts = append(accounts, id)
		for n := 0; n < 2; n++ {
			s := sha256.Sum256([]byte("sesi-fiktif-" + strconv.FormatUint(id, 10) + "-" + strconv.Itoa(n)))
			sessions[id] = append(sessions[id], s)
			insert(`INSERT INTO sesi(token_hash,akun_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))`, s[:], id)
		}
	}
	// Admin, Wali and mapel account profiles have the same account-bound recovery.
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2093/2094')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	var waliGuru uint64
	if err = db.QueryRow(`SELECT guru_id FROM akun WHERE id=?`, accounts[1]).Scan(&waliGuru); err != nil {
		t.Fatal(err)
	}
	insert(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES(?,?,?)`, period, class, waliGuru)
	for _, id := range accounts {
		a, b := sessions[id][0], sessions[id][1]
		r := ProfileRecovery{Key: strings.Repeat("a", 32), Kind: "identitas", Args: settingsTestArgs(map[string]string{"nama": "Nama Fiktif Baru", "username": "baru-fiktif-" + strconv.FormatUint(id, 10)})}
		if err = ReserveProfileRecovery(ctx, db, id, a, r); err != nil {
			t.Fatal(err)
		}
		if stored, _, e := ReadProfileRecovery(ctx, other, id, b, ""); e != nil || stored == nil || stored.AccountID != strconv.FormatUint(id, 10) || !bytes.Equal(stored.Args[0], r.Args[0]) {
			t.Fatal("second session recovery", stored, e)
		}
		otherID := accounts[0]
		if otherID == id {
			otherID = accounts[1]
		}
		if stored, _, e := ReadProfileRecovery(ctx, other, otherID, sessions[otherID][0], r.Key); e != nil || stored != nil {
			t.Fatal("other account saw recovery", stored, e)
		}
		if _, _, e := ReadProfileRecovery(ctx, other, id, sessions[otherID][0], ""); !errors.Is(e, ErrInvalidCredentials) {
			t.Fatal("wrong session accepted", e)
		}
		changed := r
		changed.Key = strings.Repeat("b", 32)
		if e := ReserveProfileRecovery(ctx, other, id, b, changed); !errors.Is(e, ErrProfileRecoveryBusy) {
			t.Fatal("second process", e)
		}
		changed = r
		changed.Args = settingsTestArgs(map[string]string{"nama": "Isi Berbeda"})
		if e := ReserveProfileRecovery(ctx, other, id, b, changed); !errors.Is(e, ErrOperationMismatch) {
			t.Fatal("different payload", e)
		}
		if e := FinishProfileRecovery(ctx, db, id, a, r.Key); !errors.Is(e, ErrProfileRecoveryUnfinished) {
			t.Fatal("premature cleanup", e)
		}
		name, username := "Nama Fiktif Baru", "baru-fiktif-"+strconv.FormatUint(id, 10)
		if e := SaveProfileIdentityOnce(ctx, other, id, b, r.Key, &name, &username); e != nil {
			t.Fatal(e)
		}
		if e := SaveProfileIdentityOnce(ctx, db, id, a, r.Key, &name, &username); e != nil {
			t.Fatal("cross-session replay", e)
		}
		if err = FinishProfileRecovery(ctx, other, id, b, r.Key); err != nil {
			t.Fatal(err)
		}
		if stored, final, e := ReadProfileRecovery(ctx, db, id, a, r.Key); e != nil || stored != nil || !final {
			t.Fatal("origin cleanup", stored, final, e)
		}
		if e := ReserveProfileRecovery(ctx, db, id, a, r); !errors.Is(e, ErrProfileRecoveryFinal) {
			t.Fatal("old process reopened", e)
		}
	}
	id := accounts[0]
	a, b := sessions[id][0], sessions[id][1]
	png, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aL8AAAAASUVORK5CYII=")
	image := append(png, make([]byte, 40000)...)
	photo := ProfileRecovery{Key: strings.Repeat("c", 32), Kind: "foto", Args: settingsTestArgs(profileRecoveryPhoto{Type: "image/png", Data: image})}
	if err = ReserveProfileRecovery(ctx, db, id, a, photo); err != nil {
		t.Fatal(err)
	}
	stored, _, e := ReadProfileRecovery(ctx, other, id, b, "")
	if e != nil || stored == nil {
		t.Fatal(e)
	}
	var recovered profileRecoveryPhoto
	if json.Unmarshal(stored.Args[0], &recovered) != nil || !bytes.Equal(recovered.Data, image) {
		t.Fatal("photo chunks changed")
	}
	if err = SaveProfilePhotoOnce(ctx, other, id, b, photo.Key, recovered.Type, recovered.Data); err != nil {
		t.Fatal(err)
	}
	if err = FinishProfileRecovery(ctx, db, id, a, photo.Key); err != nil {
		t.Fatal(err)
	}
	if e = SaveProfilePhotoOnce(ctx, db, id, a, photo.Key, recovered.Type, recovered.Data); e != nil {
		t.Fatal(e)
	}
	// Password recovery stores only kind/key, never either entered password.
	password := ProfileRecovery{Key: strings.Repeat("d", 32), Kind: "password", Args: []json.RawMessage{}}
	if err = ReserveProfileRecovery(ctx, db, id, a, password); err != nil {
		t.Fatal(err)
	}
	if stored, _, e = ReadProfileRecovery(ctx, other, id, b, ""); e != nil || stored == nil || len(stored.Args) != 0 {
		t.Fatal("password marker", stored, e)
	}
	if err = ChangeProfilePasswordOnce(ctx, db, id, a, password.Key, "AwalFiktif123!", "BaruFiktif123!"); err != nil {
		t.Fatal(err)
	}
	var storedSalt, storedHash []byte
	if err = db.QueryRow(`SELECT salt,password_hash FROM akun WHERE id=?`, id).Scan(&storedSalt, &storedHash); err != nil {
		t.Fatal(err)
	}
	// The preexisting B session was revoked by password change. A fresh login
	// with the same account can inspect its process, but cannot replay passwords.
	if _, _, e = ReadProfileRecovery(ctx, other, id, b, ""); !errors.Is(e, ErrInvalidCredentials) {
		t.Fatal("revoked session accepted", e)
	}
	fresh := sha256.Sum256([]byte("login-baru-fiktif"))
	insert(`INSERT INTO sesi(token_hash,akun_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))`, fresh[:], id)
	if stored, final, e := ReadProfileRecovery(ctx, other, id, fresh, password.Key); e != nil || stored == nil || !final || len(stored.Args) != 0 {
		t.Fatal("new login recovery", stored, final, e)
	}
	result, e := ReadProfileOperation(ctx, other, id, password.Key)
	if e != nil || result["jenis"] != "profil.password" {
		t.Fatal("password result", result, e)
	}
	if err = FinishProfileRecovery(ctx, other, id, fresh, password.Key); err != nil {
		t.Fatal(err)
	}
	var afterSalt, afterHash []byte
	db.QueryRow(`SELECT salt,password_hash FROM akun WHERE id=?`, id).Scan(&afterSalt, &afterHash)
	if !bytes.Equal(afterSalt, storedSalt) || !bytes.Equal(afterHash, storedHash) {
		t.Fatal("recovery changed password")
	}
	var raw []byte
	if err = db.QueryRow(`SELECT isi FROM bagian_pemulihan_profil LIMIT 1`).Scan(&raw); !errors.Is(err, sql.ErrNoRows) {
		t.Fatal("recovery chunks not cleaned", err)
	}
	// Closing from a new session prevents a delayed original from applying.
	cancel := ProfileRecovery{Key: strings.Repeat("e", 32), Kind: "hapus_foto", Args: []json.RawMessage{}}
	if err = ReserveProfileRecovery(ctx, db, id, a, cancel); err != nil {
		t.Fatal(err)
	}
	if _, err = CloseProfileOperation(ctx, other, id, fresh, cancel.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishProfileRecovery(ctx, other, id, fresh, cancel.Key); err != nil {
		t.Fatal(err)
	}
	if e := DeleteProfilePhotoOnce(ctx, db, id, a, cancel.Key); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("late photo delete applied", e)
	}
	if _, err = db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=?`, id); err != nil {
		t.Fatal(err)
	}
	if _, _, e = ReadProfileRecovery(ctx, other, id, fresh, ""); !errors.Is(e, ErrInvalidCredentials) {
		t.Fatal("inactive account accepted", e)
	}
}
