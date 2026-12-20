package services

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"os"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
	"strings"
	"testing"
)

func TestStoredReportPDFIntegrityMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_ARCHIVE_INTEGRITY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_ARCHIVE_INTEGRITY_TEST_DSN to a fresh empty _test_dev database")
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
	actor := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-fiktif','Admin Fiktif',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	denied := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-nonaktif-fiktif','Admin Nonaktif',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	if _, e := db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=?`, denied); e != nil {
		t.Fatal(e)
	}
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2098/2099')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	first := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES('UJI001','Siswa Fiktif A','L','Aktif')`)
	second := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES('UJI002','Siswa Fiktif B','P','Aktif')`)
	raw, e := os.ReadFile("testdata/jspdf-a4.pdf")
	if e != nil {
		t.Fatal(e)
	}
	if len(raw) <= archivePartSize*2 {
		t.Fatal("test needs a multi-part PDF")
	}
	store := func(version uint32) uint64 {
		t.Helper()
		tx, e := db.BeginTx(ctx, nil)
		if e != nil {
			t.Fatal(e)
		}
		id, e := storeReportArchiveTx(ctx, tx, reportArchiveDraft{PeriodID: period, ClassID: class, ActorID: actor, ActorName: "Admin Fiktif", Version: version, TemplateVersion: "uji", SourceVersion: 1, Source: []byte(`{"sintetis":true}`), Documents: []reportArchiveDocument{{StudentID: first, NIS: "UJI001", Name: "Siswa Fiktif A", PDF: raw}, {StudentID: second, NIS: "UJI002", Name: "Siswa Fiktif B", PDF: raw}}})
		if e != nil {
			tx.Rollback()
			t.Fatal(e)
		}
		if e = tx.Commit(); e != nil {
			t.Fatal(e)
		}
		return id
	}
	version1, version2 := store(1), store(2)
	admin := models.Account{ID: actor, Admin: true}
	exec := func(q string, args ...any) {
		t.Helper()
		if _, e := db.ExecContext(ctx, q, args...); e != nil {
			t.Fatal(e)
		}
	}
	restore := func() {
		t.Helper()
		exec(`DELETE FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=?`, version1, first)
		tx, e := db.BeginTx(ctx, nil)
		if e != nil {
			t.Fatal(e)
		}
		if e = writeArchiveParts(ctx, tx, `INSERT INTO raport_penerbitan_pdf_bagian(penerbitan_id,siswa_id,urutan,data_bagian) VALUES(?,?,?,?)`, []any{version1, first}, raw); e != nil {
			tx.Rollback()
			t.Fatal(e)
		}
		if e = tx.Commit(); e != nil {
			t.Fatal(e)
		}
		exec(`UPDATE raport_penerbitan_siswa s JOIN raport_penerbitan_siswa original ON original.penerbitan_id=? AND original.siswa_id=s.siswa_id SET s.pdf_ukuran=original.pdf_ukuran,s.pdf_sha256=original.pdf_sha256 WHERE s.penerbitan_id=? AND s.siswa_id=?`, version2, version1, first)
	}
	cases := []struct {
		name, want string
		damage     func()
	}{
		{"missing middle", "bagian ke-2", func() {
			exec(`DELETE FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=? AND urutan=1`, version1, first)
		}},
		{"missing all", "isi berkas tidak lengkap: terbaca 0", func() {
			exec(`DELETE FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=?`, version1, first)
		}},
		{"missing tail", "isi berkas tidak lengkap", func() {
			exec(`DELETE FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=? AND urutan=?`, version1, first, (len(raw)-1)/archivePartSize)
		}},
		{"empty part", "bagian berkas ke-1 kosong", func() {
			exec(`UPDATE raport_penerbitan_pdf_bagian SET data_bagian='' WHERE penerbitan_id=? AND siswa_id=? AND urutan=0`, version1, first)
		}},
		{"oversize part", "melebihi ukuran penyimpanan 32 KiB", func() {
			exec(`UPDATE raport_penerbitan_pdf_bagian SET data_bagian=? WHERE penerbitan_id=? AND siswa_id=? AND urutan=0`, bytes.Repeat([]byte("X"), archivePartSize+1), version1, first)
		}},
		{"size overflow", "ukuran isi berkas melebihi catatan arsip", func() {
			exec(`UPDATE raport_penerbitan_siswa SET pdf_ukuran=pdf_ukuran-1 WHERE penerbitan_id=? AND siswa_id=?`, version1, first)
		}},
		{"zero metadata", "catatan ukuran PDF 0 byte tidak valid", func() {
			exec(`UPDATE raport_penerbitan_siswa SET pdf_ukuran=0 WHERE penerbitan_id=? AND siswa_id=?`, version1, first)
		}},
		{"oversize metadata", "maksimal 20 MiB", func() {
			exec(`UPDATE raport_penerbitan_siswa SET pdf_ukuran=? WHERE penerbitan_id=? AND siswa_id=?`, maxArchivePDFBytes+1, version1, first)
		}},
		{"same-size change", "hasil pemeriksaan keutuhan berkas tidak cocok", func() {
			part := append([]byte(nil), raw[:archivePartSize]...)
			part[0] ^= 1
			exec(`UPDATE raport_penerbitan_pdf_bagian SET data_bagian=? WHERE penerbitan_id=? AND siswa_id=? AND urutan=0`, part, version1, first)
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			restore()
			tc.damage()
			file, e := readReportArchivePDF(ctx, db, admin, version1, first)
			var broken *ReportArchiveIntegrityError
			if !errors.As(e, &broken) || broken.Name != "Siswa Fiktif A" || broken.NIS != "UJI001" || broken.Version != 1 || broken.PublicationID != version1 || broken.StudentID != first || !strings.Contains(broken.Reason, tc.want) {
				t.Fatalf("missing specific integrity error: %v", e)
			}
			if len(file.Data) != 0 {
				t.Fatal("partial/damaged PDF returned")
			}
			// Unauthorized requests must not learn the affected student's identity.
			if _, e = readReportArchivePDF(ctx, db, models.Account{ID: denied, Admin: true}, version1, first); !errors.Is(e, ErrGradeForbidden) {
				t.Fatalf("denied request leaked integrity details: %v", e)
			}
			for _, target := range []struct{ publication, student uint64 }{{version1, second}, {version2, first}} {
				good, e := readReportArchivePDF(ctx, db, admin, target.publication, target.student)
				if e != nil || !bytes.Equal(good.Data, raw) {
					t.Fatalf("unrelated archive changed: %v", e)
				}
			}
		})
	}
	restore()
	restored, e := readReportArchivePDF(ctx, db, admin, version1, first)
	if e != nil || !bytes.Equal(restored.Data, raw) {
		t.Fatal("restored original rejected", e)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM raport_penerbitan`).Scan(&count); err != nil || count != 2 {
		t.Fatal("read created replacement version", count, err)
	}
}
