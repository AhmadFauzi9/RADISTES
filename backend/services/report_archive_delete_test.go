package services

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"strings"
	"testing"

	"radistes/backend/migrations"
	"radistes/backend/models"
	"radistes/backend/third_party/mysql"
)

func TestDeleteReportArchiveMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_ARCHIVE_DELETE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_ARCHIVE_DELETE_TEST_DB_DSN to a fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("database uji tidak valid")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	var tables int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&tables); err != nil || tables != 0 {
		t.Fatal("database uji harus kosong")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	insert := func(query string, args ...any) uint64 {
		t.Helper()
		r, e := db.ExecContext(ctx, query, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := r.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2090/2091')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7A')`, year)
	a := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('001','Siswa A','L','Aktif')`)
	b := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('002','Siswa B','P','Aktif')`)
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES ('admin-uji','Admin Uji',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	teacher := insert(`INSERT INTO guru(kode,nama) VALUES ('guru-uji','Wali Uji')`)
	other := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'wali-uji','Wali Uji',FALSE,?,?)`, teacher, make([]byte, 16), make([]byte, 32))
	pdf := []byte("%PDF-1.4\ncontoh\n%%EOF")
	var versions []uint64
	for version := uint32(1); version <= 2; version++ {
		tx, e := db.BeginTx(ctx, nil)
		if e != nil {
			t.Fatal(e)
		}
		id, e := storeReportArchiveTx(ctx, tx, reportArchiveDraft{PeriodID: period, ClassID: class, ActorID: admin, ActorName: "Admin Uji", Version: version, TemplateVersion: "uji", SourceVersion: 1, Source: []byte("snapshot sintetis"), Documents: []reportArchiveDocument{{StudentID: a, NIS: "001", Name: "Siswa A", PDF: pdf}, {StudentID: b, NIS: "002", Name: "Siswa B", PDF: pdf}}})
		if e != nil {
			tx.Rollback()
			t.Fatal(e)
		}
		if e = tx.Commit(); e != nil {
			t.Fatal(e)
		}
		versions = append(versions, id)
	}
	otherYear := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2091/2092')`)
	otherPeriod := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, otherYear)
	otherClass := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'8A')`, otherYear)
	otherTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = storeReportArchiveTx(ctx, otherTx, reportArchiveDraft{PeriodID: otherPeriod, ClassID: otherClass, ActorID: admin, ActorName: "Admin Uji", Version: 1, TemplateVersion: "uji", SourceVersion: 1, Source: []byte("snapshot lain"), Documents: []reportArchiveDocument{{StudentID: b, NIS: "002", Name: "Siswa B", PDF: pdf}}})
	if err != nil {
		otherTx.Rollback()
		t.Fatal(err)
	}
	if err = otherTx.Commit(); err != nil {
		t.Fatal(err)
	}
	if _, err = DeleteReportArchiveStudent(ctx, db, models.Account{ID: other, Admin: true}, versions[0], a, true); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("non-admin: %v", err)
	}
	if _, err = DeleteReportArchiveStudent(ctx, db, models.Account{ID: admin}, 999, a, true); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("anchor tidak ada: %v", err)
	}
	n, err := DeleteReportArchiveStudent(ctx, db, models.Account{ID: admin}, versions[0], a, false)
	if err != nil || n != 1 {
		t.Fatalf("hapus satu: %d %v", n, err)
	}
	var remaining int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM raport_penerbitan_siswa WHERE siswa_id=?`, a).Scan(&remaining); err != nil || remaining != 1 {
		t.Fatalf("sisa A: %d %v", remaining, err)
	}
	n, err = DeleteReportArchiveStudent(ctx, db, models.Account{ID: admin}, versions[1], a, true)
	if err != nil || n != 1 {
		t.Fatalf("hapus semua: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM raport_penerbitan_siswa WHERE siswa_id=?`, b).Scan(&remaining); err != nil || remaining != 3 {
		t.Fatalf("siswa B berubah: %d %v", remaining, err)
	}
	n, err = DeleteReportArchiveStudent(ctx, db, models.Account{ID: admin}, versions[1], b, true)
	if err != nil || n != 3 {
		t.Fatalf("hapus semua versi B lintas periode: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM raport_penerbitan_sumber_bagian`).Scan(&remaining); err != nil || remaining != 3 {
		t.Fatalf("sumber bersama berubah: %d %v", remaining, err)
	}
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM raport_penerbitan_pdf_bagian WHERE siswa_id=?`, a).Scan(&remaining); err != nil || remaining != 0 {
		t.Fatalf("bagian PDF tertinggal: %d %v", remaining, err)
	}
}
