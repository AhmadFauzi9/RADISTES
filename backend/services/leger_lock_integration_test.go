package services

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestLegerLockCompleteMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_LOCK_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_LOCK_TEST_DB_DSN to an empty _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("requires isolated _test_dev database")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	var count int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("requires empty database")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	insert := func(query string, args ...any) uint64 {
		t.Helper()
		result, e := db.ExecContext(ctx, query, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := result.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2098/2099')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7A')`, year)
	student := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('TEST001','Siswa Sintetis','L','Aktif')`)
	insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES (?,?,?,1)`, period, class, student)
	teacher := insert(`INSERT INTO guru(kode_kurikulum,nama) VALUES ('991','Guru Sintetis')`)
	insert(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?)`, period, class, teacher)
	assignment := insert(`INSERT INTO penugasan_guru_mapel(periode_id,rombel_id,guru_id,mapel_kode) VALUES (?,?,?,'mtk')`, period, class, teacher)
	catalog, err := ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	_, err = SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "mtk", Name: "Matematika", Code: "MTK", Active: true}, {ID: "ipa", Name: "IPA", Code: "IPA", Active: true}}, catalog.Revision)
	if err != nil {
		t.Fatal(err)
	}
	admin := models.Account{Admin: true}
	wali := models.Account{GuruID: sql.NullInt64{Int64: int64(teacher), Valid: true}}
	value := 75.0
	if _, err = SaveGradeDraft(ctx, db, wali, assignment, []GradeLine{{StudentID: student, STS: &value}}, 0); err != nil {
		t.Fatal(err)
	}
	if err = SetLegerLock(ctx, db, wali, period, class, true); err == nil || !strings.Contains(err.Error(), "TEST001") {
		t.Fatalf("missing grades did not reject lock precisely: %v", err)
	}
	if err = CorrectLedger(ctx, db, admin, period, class, LedgerCorrection{StudentID: student, Subject: "mtk", Score: &value}); err != nil {
		t.Fatal(err)
	}
	zero := 0.0
	if err = CorrectLedger(ctx, db, admin, period, class, LedgerCorrection{StudentID: student, Subject: "ipa", Score: &zero}); err != nil {
		t.Fatal(err)
	}
	if err = SetLegerLock(ctx, db, wali, period, class, true); err == nil || !strings.Contains(err.Error(), "IPA") {
		t.Fatalf("zero grade accepted: %v", err)
	}
	if err = CorrectLedger(ctx, db, admin, period, class, LedgerCorrection{StudentID: student, Subject: "ipa", Score: &value}); err != nil {
		t.Fatal(err)
	}
	if err = SetLegerLock(ctx, db, wali, period, class, true); err != nil {
		t.Fatal(err)
	}
	if _, err = SubmitGradeDraft(ctx, db, wali, assignment); err == nil || !strings.Contains(err.Error(), "Nilai tidak terkirim karena Leger") {
		t.Fatalf("locked submission lacks specific rejection: %v", err)
	}
	if err = CorrectLedger(ctx, db, admin, period, class, LedgerCorrection{StudentID: student, Subject: "ipa", Score: &value}); err == nil {
		t.Fatal("locked grade changed")
	}
	if err = SetLegerLock(ctx, db, admin, period, class, false); err != nil {
		t.Fatal(err)
	}
	value = 90
	if err = CorrectLedger(ctx, db, admin, period, class, LedgerCorrection{StudentID: student, Subject: "ipa", Score: &value}); err != nil {
		t.Fatal(err)
	}
	if err = SetLegerLock(ctx, db, wali, period, class, true); err != nil {
		t.Fatal(err)
	}
	var locked bool
	if err = db.QueryRowContext(ctx, `SELECT terkunci FROM kunci_leger WHERE periode_id=? AND rombel_id=?`, period, class).Scan(&locked); err != nil || !locked {
		t.Fatalf("relock failed: %v", err)
	}
}
