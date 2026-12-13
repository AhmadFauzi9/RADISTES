package services

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"

	"radistes/backend/migrations"
	"radistes/backend/models"
	"radistes/backend/third_party/mysql"
)

func TestDKNOnceMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_DKN_ONCE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_DKN_ONCE_TEST_DB_DSN to a fresh _test_dev database")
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
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	insert := func(q string, args ...any) uint64 {
		t.Helper()
		result, e := db.ExecContext(ctx, q, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := result.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2090/2091')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7A')`, year)
	student := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('001','Siswa Uji','L','Aktif')`)
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES ('admin-uji','Admin Uji',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	if _, err = db.ExecContext(ctx, `INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES (?,?,?,1)`, period, class, student); err != nil {
		t.Fatal(err)
	}
	if _, err = SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: true}}, 0); err != nil {
		t.Fatal(err)
	}
	zero := uint64(0)
	score := 80.0
	rows := []LedgerCorrection{{StudentID: student, Subject: "ipa", Score: &score, Revision: &zero}}
	actor := models.Account{ID: admin, Admin: true}
	key := "dkn-uji-identitas-001"
	if err = CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, key); err != nil {
		t.Fatal(err)
	}
	if err = CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, key); err != nil {
		t.Fatalf("replay: %v", err)
	}
	var revision uint64
	var stored float64
	if err = db.QueryRowContext(ctx, `SELECT revisi,nilai FROM nilai_leger WHERE siswa_id=?`, student).Scan(&revision, &stored); err != nil || revision != 1 || stored != 80 {
		t.Fatalf("replay changed value: %d %v %v", revision, stored, err)
	}
	changed := 90.0
	rows[0].Score = &changed
	if err = CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, key); err == nil {
		t.Fatal("changed payload accepted")
	}
	if err = CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, "dkn-uji-identitas-002"); err == nil {
		t.Fatal("stale revision accepted")
	}
	if _, _, err = ReadAdminOperation(ctx, db, admin, key); err != nil {
		t.Fatalf("status: %v", err)
	}
	teacher := insert(`INSERT INTO guru(kode,nama) VALUES ('guru-uji','Guru Uji')`)
	if _, err = db.ExecContext(ctx, `UPDATE akun SET guru_id=?,is_admin=FALSE WHERE id=?`, teacher, admin); err != nil {
		t.Fatal(err)
	}
	rows[0].Score = &score
	if err = CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, key); err == nil {
		t.Fatal("former admin replay accepted")
	}
	if _, err = db.ExecContext(ctx, `UPDATE akun SET is_admin=TRUE,guru_id=NULL WHERE id=?`, admin); err != nil {
		t.Fatal(err)
	}
	one := uint64(1)
	rows[0].Revision = &one
	results := make(chan error, 2)
	for i := 0; i < 2; i++ {
		go func() {
			results <- CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, "dkn-uji-identitas-003")
		}()
	}
	if first, second := <-results, <-results; first != nil || second != nil {
		t.Fatalf("concurrent replay: %v %v", first, second)
	}
	if err = db.QueryRowContext(ctx, `SELECT revisi FROM nilai_leger WHERE siswa_id=?`, student).Scan(&revision); err != nil || revision != 2 {
		t.Fatalf("concurrent revision: %d %v", revision, err)
	}
	completed, err := CloseDKNOperation(ctx, db, admin, "dkn-uji-identitas-003")
	if err != nil || completed["status"] != "selesai" {
		t.Fatalf("close completed: %v %v", completed, err)
	}
	cancelled, err := CloseDKNOperation(ctx, db, admin, "dkn-uji-identitas-004")
	if err != nil || cancelled["status"] != "dibatalkan" {
		t.Fatalf("cancel: %v %v", cancelled, err)
	}
	if again, e := CloseDKNOperation(ctx, db, admin, "dkn-uji-identitas-004"); e != nil || again["status"] != "dibatalkan" {
		t.Fatalf("cancel replay: %v %v", again, e)
	}
	two := uint64(2)
	rows[0].Revision = &two
	if err = CorrectLedgerBatchOnce(ctx, db, actor, period, class, rows, "dkn-uji-identitas-004"); err == nil {
		t.Fatal("delayed import after cancellation accepted")
	}
	if err = db.QueryRowContext(ctx, `SELECT revisi FROM nilai_leger WHERE siswa_id=?`, student).Scan(&revision); err != nil || revision != 2 {
		t.Fatalf("cancel changed value: %d %v", revision, err)
	}
}
