package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
	"strconv"
	"strings"
	"testing"
)

func TestMasterRecoveryAcrossConnectionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_MASTER_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_MASTER_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	insert := func(name string) uint64 {
		t.Helper()
		r, e := db.Exec(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES(?,?,TRUE,?,?)`, name, name, make([]byte, 16), make([]byte, 32))
		if e != nil {
			t.Fatal(e)
		}
		id, e := r.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	a, b := insert("admin-fiktif-a"), insert("admin-fiktif-b")
	args := func(values ...any) []json.RawMessage {
		result := make([]json.RawMessage, len(values))
		for i, v := range values {
			result[i], _ = json.Marshal(v)
		}
		return result
	}
	r := MasterRecovery{Key: strings.Repeat("a", 32), Kind: "year-add", Args: args("2097/2098")}
	if err = ReserveMasterRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadMasterRecovery(ctx, other, a, ""); e != nil || stored == nil || stored.Kind != r.Kind || string(stored.Args[0]) != `"2097/2098"` {
		t.Fatal("second connection", stored, e)
	}
	if stored, _, e := ReadMasterRecovery(ctx, other, b, r.Key); e != nil || stored != nil {
		t.Fatal("other Admin saw recovery", stored, e)
	}
	if e := FinishMasterRecovery(ctx, other, a, r.Key); !errors.Is(e, ErrMasterRecoveryUnfinished) {
		t.Fatal("early cleanup", e)
	}
	different := r
	different.Key = strings.Repeat("b", 32)
	if e := ReserveMasterRecovery(ctx, other, a, different); !errors.Is(e, ErrMasterRecoveryBusy) {
		t.Fatal("second process", e)
	}
	different = r
	different.Args = args("2098/2099")
	if e := ReserveMasterRecovery(ctx, other, a, different); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("changed payload", e)
	}
	results := make(chan error, 2)
	for _, conn := range []*sql.DB{db, other} {
		go func(conn *sql.DB) { results <- AddAcademicYearOnce(ctx, conn, a, r.Key, "2097/2098") }(conn)
	}
	for i := 0; i < 2; i++ {
		if e := <-results; e != nil {
			t.Fatal("replay", e)
		}
	}
	if e := db.QueryRow(`SELECT COUNT(*) FROM tahun_ajaran WHERE nama='2097/2098'`).Scan(&count); e != nil || count != 1 {
		t.Fatal("duplicate year", count, e)
	}
	if err = FinishMasterRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	if stored, final, e := ReadMasterRecovery(ctx, db, a, r.Key); e != nil || stored != nil || !final {
		t.Fatal("cleanup reconciliation", stored, final, e)
	}
	if e := ReserveMasterRecovery(ctx, db, a, r); !errors.Is(e, ErrMasterRecoveryFinal) {
		t.Fatal("finished process reopened", e)
	}
	r = MasterRecovery{Key: strings.Repeat("b", 32), Kind: "class-add", Args: args("2097/2098", "9Z")}
	if err = ReserveMasterRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if err = AddMasterClassOnce(ctx, other, a, r.Key, "2097/2098", "9Z"); err != nil {
		t.Fatal(err)
	}
	if err = FinishMasterRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	var class, year uint64
	if err = db.QueryRow(`SELECT id FROM master_kelas WHERE kode='9Z'`).Scan(&class); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(`SELECT id FROM tahun_ajaran WHERE nama='2097/2098'`).Scan(&year); err != nil {
		t.Fatal(err)
	}
	r = MasterRecovery{Key: strings.Repeat("c", 32), Kind: "class-delete", Args: args(class)}
	if err = ReserveMasterRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if err = DeleteMasterClassOnce(ctx, other, a, r.Key, strconv.FormatUint(class, 10)); err != nil {
		t.Fatal(err)
	}
	if err = FinishMasterRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	r = MasterRecovery{Key: strings.Repeat("d", 32), Kind: "year-activate", Args: args(strconv.FormatUint(year, 10))}
	if err = ReserveMasterRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if err = ActivateAcademicYear(ctx, other, a, year, r.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishMasterRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	var active uint64
	if err = db.QueryRow(`SELECT tahun_ajaran_id FROM pengaturan_tahun_ajaran WHERE id=1`).Scan(&active); err != nil || active != year {
		t.Fatal("activation", active, err)
	}
	r = MasterRecovery{Key: strings.Repeat("e", 32), Kind: "year-add", Args: args("2098/2099")}
	if err = ReserveMasterRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if _, err = CloseMasterOperation(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishMasterRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	if err = AddAcademicYearOnce(ctx, db, a, r.Key, "2098/2099"); err == nil {
		t.Fatal("late request after stop accepted")
	}
	r.Key = strings.Repeat("f", 32)
	if err = ReserveMasterRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`UPDATE pemulihan_master SET isi='rusak' WHERE akun_id=?`, a); err != nil {
		t.Fatal(err)
	}
	if _, _, err = ReadMasterRecovery(ctx, other, a, ""); err == nil {
		t.Fatal("corrupt recovery accepted")
	}
}
