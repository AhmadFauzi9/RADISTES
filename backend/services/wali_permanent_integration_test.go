package services

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
)

func TestWaliPermanentAcrossPeriodsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_WALI_PERMANENT_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_WALI_PERMANENT_TEST_DB_DSN to a fresh _test_dev database")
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
	exec := func(query string, args ...any) {
		t.Helper()
		if _, e := db.ExecContext(ctx, query, args...); e != nil {
			t.Fatal(e)
		}
	}
	year1 := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2090/2091')`)
	year2 := insert(`INSERT INTO tahun_ajaran(nama) VALUES ('2091/2092')`)
	period1 := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year1)
	period2 := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')`, year2)
	class1 := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7A')`, year1)
	class2 := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'8A')`, year2)
	conflictClass1 := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7B')`, year1)
	conflictClass2 := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'8B')`, year2)
	alice := insert(`INSERT INTO guru(kode,nama) VALUES ('wali-a','Wali A')`)
	bob := insert(`INSERT INTO guru(kode,nama) VALUES ('wali-b','Wali B')`)
	cara := insert(`INSERT INTO guru(kode,nama) VALUES ('wali-c','Wali C')`)
	account := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'wali-c','Wali C',FALSE,?,?)`, cara, make([]byte, 16), make([]byte, 32))
	for _, row := range []struct{ period, class, teacher uint64 }{{period1, class1, alice}, {period2, class2, alice}, {period1, conflictClass1, cara}, {period2, conflictClass2, cara}} {
		exec(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?)`, row.period, row.class, row.teacher)
	}
	const signature = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aL8AAAAASUVORK5CYII="
	for _, row := range []struct {
		period, class, teacher uint64
		nipy                   string
	}{{period1, class1, alice, "123"}, {period2, class2, alice, "123"}, {period1, conflictClass1, cara, "456"}, {period2, conflictClass2, cara, "789"}} {
		exec(`INSERT INTO pengaturan_raport_wali(periode_id,rombel_id,guru_id,revisi,nipy,tanda_tangan) VALUES (?,?,?,1,?,'')`, row.period, row.class, row.teacher, row.nipy)
		for i, part := range []string{signature[:40], signature[40:]} {
			exec(`INSERT INTO pengaturan_raport_wali_bagian(periode_id,rombel_id,guru_id,urutan,data_bagian) VALUES (?,?,?,?,?)`, row.period, row.class, row.teacher, i, part)
		}
	}
	byTeacher := func(period, teacher uint64) WaliReportSettings {
		t.Helper()
		rows, e := ReadWaliReportSettings(ctx, db, period, false, sql.NullInt64{Int64: int64(teacher), Valid: true})
		if e != nil || len(rows) != 1 {
			t.Fatalf("wali read: %#v %v", rows, e)
		}
		return rows[0]
	}
	first := byTeacher(period2, alice)
	if first.NIPY != "123" || first.Signature != signature || first.NeedsReview || first.LegacySafe || first.Revision != 0 {
		t.Fatalf("consistent history: %#v", first)
	}
	rev, err := SaveWaliReportSettings(ctx, db, period1, class1, sql.NullInt64{Int64: int64(alice), Valid: true}, 0, "111", signature)
	if err != nil || rev != 1 {
		t.Fatalf("save shared value: %d %v", rev, err)
	}
	second := byTeacher(period2, alice)
	if second.NIPY != "111" || second.Signature != signature || second.Revision != 1 {
		t.Fatalf("cross-period value: %#v", second)
	}
	exec(`UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?`, bob, period2, class2)
	if replacement := byTeacher(period2, bob); replacement.NIPY != "" || replacement.Signature != "" {
		t.Fatalf("replacement inherited another teacher: %#v", replacement)
	}
	exec(`UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?`, alice, period2, class2)
	if restored := byTeacher(period2, alice); restored.NIPY != "111" {
		t.Fatalf("teacher data missing on reassignment: %#v", restored)
	}
	conflict := byTeacher(period1, cara)
	if !conflict.NeedsReview || len(conflict.Candidates) != 2 || conflict.NIPY != "" || conflict.Signature != "" || len(conflict.ConflictToken) != 64 {
		t.Fatalf("conflict not held: %#v", conflict)
	}
	teacher := sql.NullInt64{Int64: int64(cara), Valid: true}
	if _, err = SaveWaliReportSettings(ctx, db, period1, conflictClass1, teacher, 0, "456", signature); err == nil {
		t.Fatal("conflict saved without confirmation")
	}
	if _, err = SaveWaliReportSettingsResolvedOnce(ctx, db, account, "wali-konflik-uji-001", period1, conflictClass1, teacher, 0, "456", signature, true, strings.Repeat("0", 64)); err == nil {
		t.Fatal("stale conflict token accepted")
	}
	exec(`UPDATE pengaturan_raport_wali SET nipy='999' WHERE periode_id=? AND rombel_id=? AND guru_id=?`, period2, conflictClass2, cara)
	if _, err = SaveWaliReportSettingsResolvedOnce(ctx, db, account, "wali-konflik-uji-001", period1, conflictClass1, teacher, 0, "456", signature, true, conflict.ConflictToken); err == nil {
		t.Fatal("changed legacy history accepted with stale token")
	}
	conflict = byTeacher(period1, cara)
	exec(`INSERT INTO kunci_leger(periode_id,rombel_id,terkunci,diperbarui_pada) VALUES (?,?,TRUE,UTC_TIMESTAMP(6))`, period1, conflictClass1)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = readReportArchiveSourceTx(ctx, tx, period1, conflictClass1); err == nil || !strings.Contains(err.Error(), "berbeda antarperiode") {
		t.Fatalf("archive accepted conflict: %v", err)
	}
	tx.Rollback()
	rev, err = SaveWaliReportSettingsResolvedOnce(ctx, db, account, "wali-konflik-uji-001", period1, conflictClass1, teacher, 0, "456", signature, true, conflict.ConflictToken)
	if err != nil || rev != 1 {
		t.Fatalf("resolve conflict: %d %v", rev, err)
	}
	resolved := byTeacher(period2, cara)
	if resolved.NeedsReview || resolved.NIPY != "456" || resolved.Signature != signature || resolved.Revision != 1 {
		t.Fatalf("resolved value: %#v", resolved)
	}
	if _, err = SaveWaliReportSettings(ctx, db, period1, conflictClass1, teacher, 0, "lain", ""); err == nil {
		t.Fatal("stale revision accepted")
	}
	if _, err = SaveWaliReportSettings(ctx, db, period1, conflictClass1, sql.NullInt64{Int64: int64(bob), Valid: true}, 1, "lain", ""); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("unassigned teacher saved: %v", err)
	}
	var history int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM pengaturan_raport_wali WHERE guru_id=?`, cara).Scan(&history); err != nil || history != 2 {
		t.Fatalf("legacy history changed: %d %v", history, err)
	}
	class3 := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7C')`, year1)
	class4 := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'8C')`, year2)
	dave := insert(`INSERT INTO guru(kode,nama) VALUES ('wali-d','Wali D')`)
	exec(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?),(?,?,?)`, period1, class3, dave, period2, class4, dave)
	results := make(chan error, 2)
	for _, entry := range []struct {
		period, class uint64
		nipy          string
	}{{period1, class3, "101"}, {period2, class4, "202"}} {
		go func(period, class uint64, nipy string) {
			_, e := SaveWaliReportSettings(ctx, db, period, class, sql.NullInt64{Int64: int64(dave), Valid: true}, 0, nipy, signature)
			results <- e
		}(entry.period, entry.class, entry.nipy)
	}
	e1, e2 := <-results, <-results
	if (e1 == nil) == (e2 == nil) {
		t.Fatalf("concurrent saves must have exactly one winner: %v; %v", e1, e2)
	}
	left, right := byTeacher(period1, dave), byTeacher(period2, dave)
	if left.Revision != 1 || left.NIPY != right.NIPY || left.Signature != right.Signature {
		t.Fatalf("shared concurrent result differs: %#v %#v", left, right)
	}
}
