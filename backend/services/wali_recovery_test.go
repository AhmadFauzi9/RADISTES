package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
)

func waliRecoveryFixture(key string, imported bool) WaliRecovery {
	empty := ""
	row := WaliAssignmentInput{Rombel: "7A", Nama: "Guru Fiktif", Telepon: "081234", ExpectedCode: &empty, ExpectedName: &empty, ExpectedPhone: &empty}
	var raw []byte
	if imported {
		raw, _ = json.Marshal([]WaliImportRow{{Row: 8, Assignment: row}})
	} else {
		raw, _ = json.Marshal([]WaliAssignmentInput{row})
	}
	r := WaliRecovery{Key: key, Request: WaliRecoveryRequest{Year: "2096/2097", Semester: "GANJIL", Rows: raw}}
	if imported {
		r.Request.Kind = "impor"
	}
	return r
}

func TestWaliRecoveryValidation(t *testing.T) {
	for _, imported := range []bool{false, true} {
		if err := validateWaliRecovery(waliRecoveryFixture(strings.Repeat("a", 32), imported)); err != nil {
			t.Fatal(err)
		}
	}
	r := waliRecoveryFixture(strings.Repeat("a", 32), false)
	r.Request.Rows = json.RawMessage(`[{"rombel":"7A","nama":"Guru","telepon":"","kode_wali_asal":"","nama_wali_asal":"","telepon_asal":"","password":"dilarang"}]`)
	if err := validateWaliRecovery(r); err == nil {
		t.Fatal("password in recovery accepted")
	}
	r = waliRecoveryFixture(strings.Repeat("a", 32), true)
	r.Request.Kind = "other"
	if err := validateWaliRecovery(r); err == nil {
		t.Fatal("unknown kind accepted")
	}
}

func TestWaliRecoveryAcrossConnectionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_WALI_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_WALI_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	a := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-fiktif-a','Admin A',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	b := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-fiktif-b','Admin B',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	insert(`INSERT INTO tahun_ajaran(nama) VALUES('2096/2097')`)
	insert(`INSERT INTO master_kelas(kode) VALUES('7A')`)
	insert(`INSERT INTO master_kelas(kode) VALUES('7B')`)
	r := waliRecoveryFixture(strings.Repeat("a", 32), false)
	if err = ReserveWaliRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadWaliRecovery(ctx, other, a, r.Request.Year, r.Request.Semester, ""); e != nil || stored == nil || stored.Key != r.Key || string(stored.Request.Rows) != string(r.Request.Rows) {
		t.Fatal("second connection recovery", stored, e)
	}
	if stored, _, e := ReadWaliRecovery(ctx, other, b, r.Request.Year, r.Request.Semester, r.Key); e != nil || stored != nil {
		t.Fatal("other Admin saw request", e)
	}
	if stored, _, e := ReadWaliRecovery(ctx, other, a, r.Request.Year, "GENAP", ""); e != nil || stored != nil {
		t.Fatal("cross-period request exposed", e)
	}
	changed := r
	changed.Key = strings.Repeat("b", 32)
	if e := ReserveWaliRecovery(ctx, other, a, changed); !errors.Is(e, ErrWaliRecoveryBusy) {
		t.Fatal("second process", e)
	}
	changed = r
	changed.Request.PeriodID = 999
	if e := ReserveWaliRecovery(ctx, other, a, changed); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("changed payload", e)
	}
	var rows []WaliAssignmentInput
	json.Unmarshal(r.Request.Rows, &rows)
	for _, conn := range []*sql.DB{other, db} {
		if _, e := SaveWaliAssignmentsOnce(ctx, conn, a, r.Key, 0, r.Request.Year, r.Request.Semester, rows); e != nil {
			t.Fatal("save/replay", e)
		}
	}
	if err = FinishWaliRecovery(ctx, other, a, r.Request.Year, r.Request.Semester, r.Key); err != nil {
		t.Fatal(err)
	}
	if stored, final, e := ReadWaliRecovery(ctx, db, a, r.Request.Year, r.Request.Semester, r.Key); e != nil || stored != nil || !final {
		t.Fatal("stale browser cleanup", stored, final, e)
	}
	if e := ReserveWaliRecovery(ctx, db, a, r); !errors.Is(e, ErrWaliRecoveryFinal) {
		t.Fatal("old recovery reopened", e)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM penugasan_wali`).Scan(&count); err != nil || count != 1 {
		t.Fatal("duplicated assignment", count, err)
	}

	// A definitively rejected/not-submitted request can be acknowledged; a
	// delayed original must never apply after its recovery payload is removed.
	canceled := waliRecoveryFixture(strings.Repeat("c", 32), false)
	if err = ReserveWaliRecovery(ctx, db, a, canceled); err != nil {
		t.Fatal(err)
	}
	if err = FinishWaliRecovery(ctx, other, a, canceled.Request.Year, canceled.Request.Semester, canceled.Key); err != nil {
		t.Fatal(err)
	}
	if _, e := SaveWaliAssignmentsOnce(ctx, db, a, canceled.Key, 0, r.Request.Year, r.Request.Semester, rows); e == nil {
		t.Fatal("late save applied after cleanup")
	}

	// An import manifest alone is not a finished batch. Resume from the same
	// identity and retain per-row success/failure across connections.
	imported := waliRecoveryFixture(strings.Repeat("d", 32), true)
	var importRows []WaliImportRow
	json.Unmarshal(imported.Request.Rows, &importRows)
	importRows[0].Assignment.Rombel = "7B"
	importRows[0].Assignment.Nama = "Pengajar Fiktif"
	bad := importRows[0]
	bad.Row = 9
	bad.Assignment.Rombel = "9Z"
	importRows = append(importRows, bad)
	imported.Request.Rows, _ = json.Marshal(importRows)
	if err = ReserveWaliRecovery(ctx, db, a, imported); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(struct {
		Period   uint64          `json:"period"`
		Year     string          `json:"year"`
		Semester string          `json:"semester"`
		Rows     []WaliImportRow `json:"rows"`
	}{0, r.Request.Year, r.Request.Semester, importRows})
	op := IdempotentOperation{AccountID: a, Key: imported.Key, Kind: "wali.impor.manifest", Payload: payload}
	tx, e := db.BeginTx(ctx, nil)
	if e != nil {
		t.Fatal(e)
	}
	if _, _, e = BeginIdempotentOperation(ctx, tx, op); e != nil {
		tx.Rollback()
		t.Fatal(e)
	}
	if e = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"terdaftar":true}`)); e != nil {
		tx.Rollback()
		t.Fatal(e)
	}
	if e = tx.Commit(); e != nil {
		t.Fatal(e)
	}
	if e = FinishWaliRecovery(ctx, other, a, r.Request.Year, r.Request.Semester, imported.Key); !errors.Is(e, ErrWaliRecoveryUnfinished) {
		t.Fatal("incomplete manifest cleaned", e)
	}
	for _, conn := range []*sql.DB{other, db} {
		result, e := ImportWaliAssignmentsOnce(ctx, conn, a, imported.Key, 0, r.Request.Year, r.Request.Semester, importRows)
		if e != nil || len(result) != 2 || result[0].Error != nil || result[1].Error == nil {
			t.Fatal("import resume/replay", result, e)
		}
	}
	if err = FinishWaliRecovery(ctx, other, a, r.Request.Year, r.Request.Semester, imported.Key); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM penugasan_wali`).Scan(&count); err != nil || count != 2 {
		t.Fatal("import duplicated assignment", count, err)
	}

	// Payloads larger than a MySQL packet fragment remain readable and are
	// deleted through the parent FK after acknowledgement.
	large := waliRecoveryFixture(strings.Repeat("e", 32), false)
	largeRows := make([]WaliAssignmentInput, 100)
	for i := range largeRows {
		largeRows[i] = rows[0]
		largeRows[i].Nama = strings.Repeat("N", 160)
		largeRows[i].ExpectedName = &largeRows[i].Nama
	}
	large.Request.Rows, _ = json.Marshal(largeRows)
	if err = ReserveWaliRecovery(ctx, db, a, large); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadWaliRecovery(ctx, other, a, r.Request.Year, r.Request.Semester, ""); e != nil || stored == nil || len(stored.Request.Rows) < 32768 {
		t.Fatal("chunked payload", e)
	}
	if err = FinishWaliRecovery(ctx, db, a, r.Request.Year, r.Request.Semester, large.Key); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM bagian_pemulihan_wali`).Scan(&count); err != nil || count != 0 {
		t.Fatal("orphan recovery chunks", count, err)
	}
	if _, err = db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=?`, a); err != nil {
		t.Fatal(err)
	}
	if _, _, e := ReadWaliRecovery(ctx, other, a, r.Request.Year, r.Request.Semester, ""); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("inactive Admin read recovery", e)
	}
}
