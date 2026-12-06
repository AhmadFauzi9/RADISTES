package services_test

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"strings"
	"testing"

	"radistes/backend/migrations"
	"radistes/backend/services"
	"radistes/backend/third_party/mysql"
)

// Uses only a freshly created, explicitly supplied disposable database.
func TestWaliAssignmentsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_WALI_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_WALI_TEST_DB_DSN to a fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("test database must end in _test_dev")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	ctx := context.Background()
	var count int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count); err != nil || count != 0 {
		t.Fatalf("test database must be empty: count=%d err=%v", count, err)
	}
	if err := migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}

	t.Run("batch gagal membatalkan tahun dan akun", func(t *testing.T) {
		_, err := services.SaveWaliAssignments(ctx, db, 0, "2030/2031", "GANJIL", []services.WaliAssignmentInput{
			{Rombel: "7A", Nama: "Wali Sama Uji"},
			{Rombel: "7B", Nama: "Wali Sama Uji"},
		})
		if err == nil {
			t.Fatal("duplicate teacher must be rejected")
		}
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM tahun_ajaran WHERE nama='2030/2031'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("rollback period failed: count=%d err=%v", count, err)
		}
	})
	t.Run("akun baru, login dan pengulangan", func(t *testing.T) {
		rows := []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Wali Contoh Uji", Telepon: "081234"}}
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(issued) != 1 {
			t.Fatalf("create: count=%d err=%v", len(issued), err)
		}
		if issued[0].Username != "wali.contoh.uji" || len(issued[0].Password) != 6 {
			t.Fatal("incorrect initial credentials")
		}
		if token, _, err := services.Login(ctx, db, issued[0].Username, issued[0].Password); err != nil || token == "" {
			t.Fatalf("login: %v", err)
		}
		repeated, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(repeated) != 0 {
			t.Fatalf("existing account must be preserved: %v", err)
		}
		if _, _, err := services.Login(ctx, db, issued[0].Username, issued[0].Password); err != nil {
			t.Fatalf("original password changed: %v", err)
		}
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali p JOIN guru g ON g.id=p.guru_id
			JOIN rombel r ON r.id=p.rombel_id WHERE r.kode='7A' AND g.nama='Wali Contoh Uji'`).Scan(&count); err != nil || count != 1 {
			t.Fatalf("assignment: count=%d err=%v", count, err)
		}
	})
	t.Run("nama sama memerlukan pilihan", func(t *testing.T) {
		result, err := db.ExecContext(ctx, "INSERT INTO guru (kode,nama) VALUES ('ganda-a','Wali Ganda Uji'),('ganda-b','Wali Ganda Uji')")
		if err != nil {
			t.Fatal(err)
		}
		firstID, err := result.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		rows := []services.WaliAssignmentInput{{Rombel: "7B", Nama: "Wali Ganda Uji"}}
		_, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		var inputErr *services.WaliInputError
		if !errors.As(err, &inputErr) || len(inputErr.Candidates) != 2 {
			t.Fatalf("expected two choices: %v", err)
		}
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM rombel WHERE kode='7B'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("ambiguous selection was not rolled back")
		}
		rows[0].GuruID = uint64(firstID)
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(issued) != 1 {
			t.Fatalf("selected teacher: %v", err)
		}
	})

	t.Run("pindah dari rombel yang belum tersimpan", func(t *testing.T) {
		rows := []services.WaliAssignmentInput{
			{Rombel: "7E", Nama: "Wali Pindah Uji"},
			{Rombel: "7D", Nama: ""},
		}
		issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", rows)
		if err != nil || len(issued) != 1 {
			t.Fatalf("moving from an empty class failed: %v", err)
		}
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM rombel WHERE kode='7D'").Scan(&count); err != nil || count != 0 {
			t.Fatalf("empty source class unexpectedly created: count=%d err=%v", count, err)
		}
		if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM penugasan_wali p
			JOIN rombel r ON r.id=p.rombel_id JOIN guru g ON g.id=p.guru_id
			WHERE r.kode='7E' AND g.nama='Wali Pindah Uji'`).Scan(&count); err != nil || count != 1 {
			t.Fatalf("destination assignment missing: count=%d err=%v", count, err)
		}
	})
}
