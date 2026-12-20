package services

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
	"strconv"
	"strings"
	"testing"
)

func settingsTestArgs(values ...any) []json.RawMessage {
	raw := make([]json.RawMessage, len(values))
	for i, v := range values {
		raw[i], _ = json.Marshal(v)
	}
	return raw
}
func TestSettingsRecoveryValidation(t *testing.T) {
	for _, r := range []SettingsRecovery{
		{Key: strings.Repeat("a", 32), Kind: "admin", Args: settingsTestArgs(map[string]string{"password": "dilarang"}, 0)},
		{Key: strings.Repeat("a", 32), Kind: "year", Args: settingsTestArgs(0)},
		{Key: strings.Repeat("a", 32), Kind: "wali", Args: settingsTestArgs(1, 2, 0, "NIPY", "bukan gambar")},
		{Key: strings.Repeat("a", 32), Kind: "lainnya", Args: settingsTestArgs(1)},
	} {
		if err := validateSettingsRecovery(r); err == nil {
			t.Fatalf("invalid recovery accepted: %s", r.Kind)
		}
	}
}

func TestSettingsRecoveryAcrossConnectionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_SETTINGS_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_SETTINGS_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	a := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-fiktif-a','Admin A',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	b := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-fiktif-b','Admin B',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	pixels := image.NewNRGBA(image.Rect(0, 0, 120, 120))
	state := uint32(23)
	for y := 0; y < 120; y++ {
		for x := 0; x < 120; x++ {
			state = state*1664525 + 1013904223
			pixels.SetNRGBA(x, y, color.NRGBA{R: byte(state >> 24), G: byte(state >> 16), B: byte(state >> 8), A: 255})
		}
	}
	var encoded bytes.Buffer
	if err = png.Encode(&encoded, pixels); err != nil {
		t.Fatal(err)
	}
	asset := "data:image/png;base64," + base64.StdEncoding.EncodeToString(encoded.Bytes())
	data := map[string]string{"namaMadrasah": "Sekolah Fiktif", "logoKop": asset, "ttdKepala": asset, "nipyKepala": "12345678901234"}
	before, err := ReadReportSettings(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	r := SettingsRecovery{Key: strings.Repeat("a", 32), Kind: "admin", Args: settingsTestArgs(data, before.Revision)}
	if err = ReserveSettingsRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadSettingsRecovery(ctx, other, a, ""); e != nil || stored == nil || stored.AccountID != strconv.FormatUint(a, 10) || !bytes.Equal(stored.Args[0], r.Args[0]) {
		t.Fatal("other device payload", stored, e)
	}
	if stored, _, e := ReadSettingsRecovery(ctx, other, b, r.Key); e != nil || stored != nil {
		t.Fatal("other Admin saw request", e)
	}
	changed := r
	changed.Key = strings.Repeat("b", 32)
	if e := ReserveSettingsRecovery(ctx, other, a, changed); !errors.Is(e, ErrSettingsRecoveryBusy) {
		t.Fatal("second process", e)
	}
	changed = r
	changed.Args = settingsTestArgs(data, before.Revision+1)
	if e := ReserveSettingsRecovery(ctx, other, a, changed); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("changed payload", e)
	}
	if e := FinishSettingsRecovery(ctx, other, a, r.Key); !errors.Is(e, ErrSettingsRecoveryUnfinished) {
		t.Fatal("premature cleanup", e)
	}
	for _, conn := range []*sql.DB{other, db} {
		rev, e := SaveReportSettingsOnce(ctx, conn, a, r.Key, data, before.Revision)
		if e != nil || rev != before.Revision+1 {
			t.Fatal("save/replay", rev, e)
		}
	}
	if err = FinishSettingsRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	if stored, final, e := ReadSettingsRecovery(ctx, db, a, r.Key); e != nil || stored != nil || !final {
		t.Fatal("stale device cleanup", stored, final, e)
	}
	if e := ReserveSettingsRecovery(ctx, db, a, r); !errors.Is(e, ErrSettingsRecoveryFinal) {
		t.Fatal("reopened final process", e)
	}
	saved, err := ReadReportSettings(ctx, other)
	if err != nil || saved.Revision != before.Revision+1 || saved.Data["logoKop"] != asset || saved.Data["ttdKepala"] != asset {
		t.Fatal("chunked asset roundtrip", err)
	}

	canceled := r
	canceled.Key = strings.Repeat("c", 32)
	canceled.Args = settingsTestArgs(data, saved.Revision)
	if err = ReserveSettingsRecovery(ctx, db, a, canceled); err != nil {
		t.Fatal(err)
	}
	if _, err = CloseSettingsOperation(ctx, other, a, canceled.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishSettingsRecovery(ctx, db, a, canceled.Key); err != nil {
		t.Fatal(err)
	}
	if _, e := SaveReportSettingsOnce(ctx, other, a, canceled.Key, data, saved.Revision); e == nil {
		t.Fatal("late save accepted")
	}

	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2094/2095')`)
	activation := SettingsRecovery{Key: strings.Repeat("d", 32), Kind: "year", Args: settingsTestArgs(year)}
	if err = ReserveSettingsRecovery(ctx, db, a, activation); err != nil {
		t.Fatal(err)
	}
	if err = ActivateAcademicYear(ctx, other, a, year, activation.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishSettingsRecovery(ctx, db, a, activation.Key); err != nil {
		t.Fatal(err)
	}

	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	guru := insert(`INSERT INTO guru(kode_kurikulum,nama) VALUES('991','Wali Fiktif')`)
	wali := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES(?,'wali-fiktif','Wali Fiktif',FALSE,?,?)`, guru, make([]byte, 16), make([]byte, 32))
	insert(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES(?,?,?)`, period, class, guru)
	wr := SettingsRecovery{Key: strings.Repeat("e", 32), Kind: "wali", Args: settingsTestArgs(class, period, 0, "12345678901234", asset)}
	if err = ReserveSettingsRecovery(ctx, db, wali, wr); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadSettingsRecovery(ctx, other, wali, ""); e != nil || stored == nil || stored.Restricted || len(stored.Args) != 5 {
		t.Fatal("Wali device recovery", stored, e)
	}
	for _, conn := range []*sql.DB{other, db} {
		rev, e := SaveWaliReportSettingsResolvedOnce(ctx, conn, wali, wr.Key, period, class, sql.NullInt64{Int64: int64(guru), Valid: true}, 0, "12345678901234", asset, false, "")
		if e != nil || rev != 1 {
			t.Fatal("Wali replay", rev, e)
		}
	}
	if _, err = db.Exec(`DELETE FROM penugasan_wali WHERE guru_id=?`, guru); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadSettingsRecovery(ctx, other, wali, ""); e != nil || stored == nil || !stored.Restricted || len(stored.Args) != 0 {
		t.Fatal("lost assignment exposed payload", stored, e)
	}
	if e := ReserveSettingsRecovery(ctx, other, wali, wr); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("lost assignment reserved", e)
	}
	if _, e := ReadWaliSettingsOperation(ctx, other, wali, period, class, wr.Key); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("lost assignment saw result", e)
	}
	status, e := CloseSettingsOperation(ctx, other, wali, wr.Key)
	if e != nil || len(status) != 1 || status["status"] != "ditutup" {
		t.Fatal("restricted close", status, e)
	}
	if err = FinishSettingsRecovery(ctx, db, wali, wr.Key); err != nil {
		t.Fatal(err)
	}
	var nipy string
	if err = db.QueryRow(`SELECT nipy FROM pengaturan_wali_permanen WHERE guru_id=?`, guru).Scan(&nipy); err != nil || nipy != "12345678901234" {
		t.Fatal("closure lost permanent settings", nipy, err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM bagian_pemulihan_pengaturan`).Scan(&count); err != nil || count != 0 {
		t.Fatal("orphan chunks", count, err)
	}
	if _, err = db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=?`, a); err != nil {
		t.Fatal(err)
	}
	if _, _, e := ReadSettingsRecovery(ctx, other, a, ""); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("inactive account read", e)
	}
}
