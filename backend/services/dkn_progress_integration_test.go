package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"strconv"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestDKNProgressMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_DKN_PROGRESS_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_DKN_PROGRESS_TEST_DSN to a fresh empty _test_dev database")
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
		t.Fatal("database must be empty", err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	insert := func(query string, args ...any) uint64 {
		t.Helper()
		res, e := db.Exec(query, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := res.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2091/2092')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7A')`, year)
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES ('uji-dkn','Admin Fiktif',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	a := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('UJI001','Siswa Fiktif A','L','Aktif')`)
	b := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('UJI002','Siswa Fiktif B','P','Aktif')`)
	for i, id := range []uint64{a, b} {
		if _, err = db.Exec(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES (?,?,?,?)`, period, class, id, i+1); err != nil {
			t.Fatal(err)
		}
	}
	catalog, err := ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: true}}, catalog.Revision); err != nil {
		t.Fatal(err)
	}
	actor := models.Account{ID: admin, Admin: true}
	zero := uint64(0)
	score := 80.0
	rows := []LedgerCorrection{{RowNumber: 7, StudentID: a, Subject: "ipa", Score: &score, Revision: &zero}, {RowNumber: 8, StudentID: b, Subject: "ipa", Score: &score, Revision: &zero}}
	// A database failure on row two must not undo row one or count row two
	// as a data validation failure. The same request later resumes that row.
	if _, err = db.Exec(`CREATE TRIGGER uji_dkn_putus BEFORE INSERT ON nilai_leger FOR EACH ROW BEGIN IF NEW.siswa_id = ` + strconv.FormatUint(b, 10) + ` THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Gangguan database uji'; END IF; END`); err != nil {
		t.Fatal(err)
	}
	key := "uji-dkn-putus-lanjut-001"
	if _, err = ImportLedgerPartialOnce(ctx, db, actor, period, class, rows, key); err == nil {
		t.Fatal("injected database error ignored")
	}
	read := func(key string) ImportBatchResult {
		t.Helper()
		_, raw, e := ReadAdminOperation(ctx, db, admin, key)
		if e != nil {
			t.Fatal(e)
		}
		var result ImportBatchResult
		if e = json.Unmarshal(raw, &result); e != nil {
			t.Fatal(e)
		}
		return result
	}
	progress := read(key)
	if progress.Updated != 1 || len(progress.Pending) != 1 || len(progress.Failed) != 0 || progress.Pending[0].NIS != "UJI002" || progress.Pending[0].Name != "Siswa Fiktif B" || progress.Pending[0].Row != 8 {
		t.Fatalf("lost progress: %+v", progress)
	}
	// Another Admin's subsequent correction must survive continuation, even
	// though the original file still contains the old value for row one.
	if _, err = db.Exec(`UPDATE nilai_leger SET nilai=90,revisi=revisi+1 WHERE siswa_id=?`, a); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`DROP TRIGGER uji_dkn_putus`); err != nil {
		t.Fatal(err)
	}
	result, err := ImportLedgerPartialOnce(ctx, db, actor, period, class, rows, key)
	if err != nil || result.Updated != 2 || len(result.Pending) != 0 {
		t.Fatalf("resume: %+v %v", result, err)
	}
	var value float64
	var revision uint64
	if err = db.QueryRow(`SELECT nilai,revisi FROM nilai_leger WHERE siswa_id=?`, a).Scan(&value, &revision); err != nil || value != 90 || revision != 2 {
		t.Fatalf("reapplied completed row: %v %d %v", value, revision, err)
	}
	if _, err = ImportLedgerPartialOnce(ctx, db, actor, period, class, rows, key); err != nil {
		t.Fatal("replay", err)
	}
	if err = db.QueryRow(`SELECT revisi FROM nilai_leger WHERE siswa_id=?`, b).Scan(&revision); err != nil || revision != 1 {
		t.Fatalf("replay duplicated: %d %v", revision, err)
	}
	other := append([]LedgerCorrection(nil), rows...)
	other[0].RowNumber = 99
	if _, err = ImportLedgerPartialOnce(ctx, db, actor, period, class, other, key); !errors.Is(err, ErrOperationMismatch) {
		t.Fatal("changed payload accepted", err)
	}
	// Validation failures are reported with identity while other rows proceed.
	bad := append(append([]LedgerCorrection(nil), rows...), LedgerCorrection{RowNumber: 9, StudentID: 999999, Subject: "ipa", Score: &score, Revision: &zero})
	result, err = ImportLedgerPartialOnce(ctx, db, actor, period, class, bad, "uji-dkn-validasi-001")
	if err != nil || len(result.Failed) != 2 || result.Skipped != 1 || len(result.Pending) != 0 || result.Failed[0].NIS != "UJI001" {
		t.Fatalf("validation: %+v %v", result, err)
	}
	// Stop after a committed row; resubmission of the stopped key cannot write
	// the remaining row. A repeated stop returns the same retained results.
	stopRows := append([]LedgerCorrection(nil), rows...)
	stopKey := "uji-dkn-hentikan-001"
	payload, _ := json.Marshal(struct {
		Period uint64             `json:"periode_id"`
		Class  uint64             `json:"rombel_id"`
		Rows   []LedgerCorrection `json:"nilai"`
	}{period, class, stopRows})
	op := IdempotentOperation{AccountID: admin, Key: stopKey, Kind: "leger.impor_dkn", Payload: payload}
	interrupt := errors.New("gangguan uji")
	_, err = importDKNRowsOnce(ctx, db, op, stopRows, func(tx *sql.Tx, index int) (bool, ImportRowFailure, error) {
		if index == 1 {
			return false, ImportRowFailure{}, interrupt
		}
		_, e := tx.ExecContext(ctx, `UPDATE nilai_leger SET nilai=88,revisi=revisi+1 WHERE siswa_id=?`, a)
		return true, ImportRowFailure{}, e
	})
	if !errors.Is(err, interrupt) {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		closed, e := CloseDKNOperation(ctx, db, admin, stopKey)
		if e != nil || closed["status"] != "dihentikan" {
			t.Fatalf("stop: %v %v", closed, e)
		}
	}
	result, err = ImportLedgerPartialOnce(ctx, db, actor, period, class, stopRows, stopKey)
	if err != nil || !result.Stopped || result.Updated != 1 || len(result.Pending) != 1 {
		t.Fatalf("stopped replay: %+v %v", result, err)
	}
	if err = db.QueryRow(`SELECT nilai,revisi FROM nilai_leger WHERE siswa_id=?`, a).Scan(&value, &revision); err != nil || value != 88 || revision != 3 {
		t.Fatalf("stop reverted grade: %v %d %v", value, revision, err)
	}
	closed, e := CloseDKNOperation(ctx, db, admin, "uji-dkn-belum-mulai-001")
	if e != nil || closed["status"] != "dibatalkan" {
		t.Fatal("stop before start", closed, e)
	}
	if kind, _, e := ReadAdminOperation(ctx, db, admin, "uji-dkn-belum-mulai-001"); e != nil || kind != "dkn.dibatalkan" {
		t.Fatal("inspect cancellation", kind, e)
	}
	if _, e = ImportLedgerPartialOnce(ctx, db, actor, period, class, rows, "uji-dkn-belum-mulai-001"); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("late request after stop accepted", e)
	}
	// Concurrent continuation must reuse the cursor and never increment the
	// same grade revision twice.
	three := uint64(3)
	concurrent := append([]LedgerCorrection(nil), rows...)
	concurrent[0].Revision = &three
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			_, e := ImportLedgerPartialOnce(ctx, db, actor, period, class, concurrent, "uji-dkn-bersamaan-001")
			results <- e
		}()
	}
	for i := 0; i < 2; i++ {
		if e := <-results; e != nil {
			t.Fatal(e)
		}
	}
	if err = db.QueryRow(`SELECT nilai,revisi FROM nilai_leger WHERE siswa_id=?`, a).Scan(&value, &revision); err != nil || value != 80 || revision != 4 {
		t.Fatalf("concurrent write duplicated: %v %d %v", value, revision, err)
	}
	// Losing the request context during a row rolls back both that grade and
	// its progress, while the preceding committed row remains recoverable.
	abortKey := "uji-dkn-koneksi-putus-001"
	abortPayload := append([]byte(nil), payload...)
	abortOp := IdempotentOperation{AccountID: admin, Key: abortKey, Kind: "leger.impor_dkn", Payload: abortPayload}
	abortCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	_, err = importDKNRowsOnce(abortCtx, db, abortOp, stopRows, func(tx *sql.Tx, index int) (bool, ImportRowFailure, error) {
		id := a
		if index == 1 {
			id = b
		}
		_, e := tx.ExecContext(abortCtx, `UPDATE nilai_leger SET nilai=91,revisi=revisi+1 WHERE siswa_id=?`, id)
		if index == 1 {
			cancel()
		}
		return true, ImportRowFailure{}, e
	})
	if err == nil {
		t.Fatal("interrupted row committed")
	}
	progress = read(abortKey)
	if progress.Updated != 1 || len(progress.Pending) != 1 {
		t.Fatalf("interrupted progress: %+v", progress)
	}
	if err = db.QueryRow(`SELECT nilai,revisi FROM nilai_leger WHERE siswa_id=?`, a).Scan(&value, &revision); err != nil || value != 91 || revision != 5 {
		t.Fatalf("earlier commit lost: %v %d %v", value, revision, err)
	}
	if err = db.QueryRow(`SELECT nilai,revisi FROM nilai_leger WHERE siswa_id=?`, b).Scan(&value, &revision); err != nil || value != 80 || revision != 1 {
		t.Fatalf("interrupted row not rolled back: %v %d %v", value, revision, err)
	}
}
