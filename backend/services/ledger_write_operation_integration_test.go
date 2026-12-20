package services_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/seed"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

func TestLedgerDirectRecoveryMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_LEDGER_WRITE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_LEDGER_WRITE_TEST_DB_DSN to a fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("fresh _test_dev database required")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	var count int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("test database must be empty", err)
	}
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "key"))
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if err = seed.Demo(ctx, db, cfg.DBName, "SandiFiktif123!"); err != nil {
		t.Fatal(err)
	}
	catalog, err := services.ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveSubjectCatalog(ctx, db, []services.SubjectCatalogItem{{ID: "ipa", Code: "IPA", Name: "Sains Fiktif", Active: true}}, catalog.Revision); err != nil {
		t.Fatal(err)
	}
	var actor models.Account
	actor.Admin = true
	if err = db.QueryRowContext(ctx, `SELECT id FROM akun WHERE username='admin-demo'`).Scan(&actor.ID); err != nil {
		t.Fatal(err)
	}
	var wali models.Account
	if err = db.QueryRowContext(ctx, `SELECT id,guru_id FROM akun WHERE username='wali-demo'`).Scan(&wali.ID, &wali.GuruID); err != nil {
		t.Fatal(err)
	}
	var period, class, student, student2 uint64
	if err = db.QueryRowContext(ctx, `SELECT periode_id,rombel_id,MIN(siswa_id),MAX(siswa_id) FROM keanggotaan_rombel GROUP BY periode_id,rombel_id LIMIT 1`).Scan(&period, &class, &student, &student2); err != nil {
		t.Fatal(err)
	}
	revision := uint64(0)
	score := 80.0
	rows := []services.LedgerCorrection{{StudentID: student, Subject: "ipa", Score: &score, Revision: &revision}}
	key := "a3_direct_correction_0001"
	for i := 0; i < 2; i++ {
		if err = services.CorrectLedgerDirectOnce(ctx, db, actor, period, class, rows, key); err != nil {
			t.Fatal("correction replay", err)
		}
	}
	var actual uint64
	if err = db.QueryRowContext(ctx, `SELECT revisi FROM nilai_leger WHERE siswa_id=? AND periode_id=? AND rombel_id=? AND mapel_kode='ipa'`, student, period, class).Scan(&actual); err != nil || actual != 1 {
		t.Fatal("correction applied more than once", actual, err)
	}
	if result, e := services.ReadLedgerWrite(ctx, db, actor, period, class, key); e != nil || result["status"] != "selesai" {
		t.Fatal("read saved correction", result, e)
	}
	if _, e := services.ReadLedgerWrite(ctx, db, wali, period, class, key); !errors.Is(e, sql.ErrNoRows) {
		t.Fatal("different account read result", e)
	}
	if _, e := services.ReadLedgerWrite(ctx, db, actor, period, class+100, key); e == nil {
		t.Fatal("wrong class read result")
	}
	altered := append([]services.LedgerCorrection(nil), rows...)
	different := 81.0
	altered[0].Score = &different
	if e := services.CorrectLedgerDirectOnce(ctx, db, actor, period, class, altered, key); e == nil {
		t.Fatal("same key accepted a different correction")
	}

	support := json.RawMessage(`{"catatanWali":"Catatan fiktif untuk uji respons hilang"}`)
	skey := "a3_support_recovery_0001"
	for i := 0; i < 2; i++ {
		if rev, e := services.SaveReportSupportOnce(ctx, db, wali, period, class, student, support, 0, skey); e != nil || rev != 1 {
			t.Fatal("support replay", rev, e)
		}
	}
	if err = db.QueryRowContext(ctx, `SELECT revisi FROM data_pendukung_raport WHERE siswa_id=? AND periode_id=? AND rombel_id=?`, student, period, class).Scan(&actual); err != nil || actual != 1 {
		t.Fatal("support revision repeated", actual, err)
	}
	if result, e := services.ReadLedgerWrite(ctx, db, wali, period, class, skey); e != nil || result["status"] != "selesai" {
		t.Fatal("wali result", result, e)
	}
	if _, e := services.SaveReportSupportOnce(ctx, db, wali, period, class, student, json.RawMessage(`{"catatanWali":"Berbeda"}`), 0, skey); e == nil {
		t.Fatal("same support key accepted changed contents")
	}
	if result, e := services.CloseLedgerWrite(ctx, db, wali, period, class, skey); e != nil || result["status"] != "selesai" {
		t.Fatal("close committed must retain result", result, e)
	}

	for _, kind := range []string{"nilai", "pendukung"} {
		stopKey := "a3_cancel_before_" + kind
		if result, e := services.CloseLedgerWrite(ctx, db, actor, period, class, stopKey); e != nil || result["status"] != "dibatalkan" {
			t.Fatal("cancel before write", result, e)
		}
		var e error
		if kind == "nilai" {
			e = services.CorrectLedgerDirectOnce(ctx, db, actor, period, class, rows, stopKey)
		} else {
			_, e = services.SaveReportSupportOnce(ctx, db, actor, period, class, student, support, 1, stopKey)
		}
		if e == nil {
			t.Fatal("late write accepted after close", kind)
		}
	}
	// Concurrent delivery must increment the support revision just once.
	var wg sync.WaitGroup
	outcomes := make(chan error, 2)
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, e := services.SaveReportSupportOnce(ctx, db, wali, period, class, student2, support, 0, "a3_support_concurrent_01")
			outcomes <- e
		}()
	}
	wg.Wait()
	close(outcomes)
	for e := range outcomes {
		if e != nil {
			t.Fatal("concurrent support replay", e)
		}
	}
	if err = db.QueryRowContext(ctx, `SELECT revisi FROM data_pendukung_raport WHERE siswa_id=? AND periode_id=? AND rombel_id=?`, student2, period, class).Scan(&actual); err != nil || actual != 1 {
		t.Fatal("concurrent support duplicated", actual, err)
	}
	// Revisions still protect against a different process overwriting old data.
	if _, e := services.SaveReportSupportOnce(ctx, db, wali, period, class, student, support, 0, "a3_conflicting_revision01"); e == nil {
		t.Fatal("stale revision accepted")
	}
}
