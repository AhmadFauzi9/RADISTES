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

func TestCatalogRecoveryAcrossConnectionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_CATALOG_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_CATALOG_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	insert := func(name string, admin bool) uint64 {
		t.Helper()
		var guru any
		if !admin {
			r, e := db.Exec(`INSERT INTO guru(nama) VALUES(?)`, name)
			if e != nil {
				t.Fatal(e)
			}
			id, e := r.LastInsertId()
			if e != nil {
				t.Fatal(e)
			}
			guru = id
		}
		r, e := db.Exec(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES(?,?,?,?,?,?)`, guru, strings.ToLower(strings.ReplaceAll(name, " ", "-")), name, admin, make([]byte, 16), make([]byte, 32))
		if e != nil {
			t.Fatal(e)
		}
		id, e := r.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	a, b, teacher := insert("Admin Fiktif A", true), insert("Admin Fiktif B", true), insert("Guru Fiktif", false)
	catalog, err := ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	items := []SubjectCatalogItem{{ID: "ipa_uji", Name: "IPA Fiktif", Code: "IPA_UJI", Active: true}}
	record := CatalogRecovery{Key: strings.Repeat("a", 32), Items: items, Revision: catalog.Revision}
	if err = ReserveCatalogRecovery(ctx, db, a, record); err != nil {
		t.Fatal(err)
	}
	if r, _, e := ReadCatalogRecovery(ctx, other, a, ""); e != nil || r == nil || r.Items[0].Name != items[0].Name || r.Revision != catalog.Revision {
		t.Fatal("second connection", r, e)
	}
	if r, _, e := ReadCatalogRecovery(ctx, other, b, record.Key); e != nil || r != nil {
		t.Fatal("other account saw draft", r, e)
	}
	if _, _, e := ReadCatalogRecovery(ctx, other, teacher, ""); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("teacher accessed recovery", e)
	}
	if e := FinishCatalogRecovery(ctx, other, a, record.Key); !errors.Is(e, ErrCatalogRecoveryUnfinished) {
		t.Fatal("unconfirmed cleanup", e)
	}
	second := record
	second.Key = strings.Repeat("b", 32)
	if e := ReserveCatalogRecovery(ctx, other, a, second); !errors.Is(e, ErrCatalogRecoveryBusy) {
		t.Fatal("second process", e)
	}
	changed := record
	changed.Revision++
	if e := ReserveCatalogRecovery(ctx, other, a, changed); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("changed payload", e)
	}
	results := make(chan error, 2)
	for _, conn := range []*sql.DB{db, other} {
		go func(conn *sql.DB) {
			_, e := SaveSubjectCatalogOnce(ctx, conn, a, record.Key, items, record.Revision)
			results <- e
		}(conn)
	}
	for i := 0; i < 2; i++ {
		if e := <-results; e != nil {
			t.Fatal("replay", e)
		}
	}
	saved, err := ReadSubjectCatalog(ctx, db)
	if err != nil || saved.Revision != catalog.Revision+1 {
		t.Fatal("revision duplicated", saved.Revision, err)
	}
	if err = FinishCatalogRecovery(ctx, other, a, record.Key); err != nil {
		t.Fatal(err)
	}
	if r, final, e := ReadCatalogRecovery(ctx, db, a, record.Key); e != nil || r != nil || !final {
		t.Fatal("cleanup not reconciled", r, final, e)
	}
	if err = ReserveCatalogRecovery(ctx, db, a, record); !errors.Is(err, ErrCatalogRecoveryFinal) {
		t.Fatal("completed process reopened", err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM bagian_pemulihan_katalog WHERE akun_id=?`, a).Scan(&count); err != nil || count != 0 {
		t.Fatal("payload retained", count, err)
	}
	second.Revision = saved.Revision
	if err = ReserveCatalogRecovery(ctx, db, a, second); err != nil {
		t.Fatal(err)
	}
	if _, err = CloseSubjectCatalogOperation(ctx, other, a, second.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishCatalogRecovery(ctx, other, a, second.Key); err != nil {
		t.Fatal(err)
	}
	if _, err = SaveSubjectCatalogOnce(ctx, db, a, second.Key, items, second.Revision); err == nil {
		t.Fatal("late save accepted")
	}
	// An independent Admin save invalidates the revision in the pending draft.
	record.Key = strings.Repeat("c", 32)
	record.Revision = saved.Revision
	if err = ReserveCatalogRecovery(ctx, db, a, record); err != nil {
		t.Fatal(err)
	}
	updated := append([]SubjectCatalogItem(nil), items...)
	updated[0].Name = "Perubahan Admin B"
	if _, err = SaveSubjectCatalogOnce(ctx, other, b, strings.Repeat("d", 32), updated, saved.Revision); err != nil {
		t.Fatal(err)
	}
	if _, err = SaveSubjectCatalogOnce(ctx, other, a, record.Key, items, record.Revision); err == nil {
		t.Fatal("stale catalog overwrote Admin B")
	}
	if _, err = CloseSubjectCatalogOperation(ctx, other, a, record.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishCatalogRecovery(ctx, other, a, record.Key); err != nil {
		t.Fatal(err)
	}
	fresh, err := ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, item := range fresh.Items {
		if item.ID == "ipa_uji" && item.Name == "Perubahan Admin B" {
			found = true
		}
	}
	if !found {
		t.Fatal("Admin B lost data", fresh)
	}
	// Missing chunks must never be returned as a recoverable request.
	record.Key = strings.Repeat("e", 32)
	record.Revision = fresh.Revision
	if err = ReserveCatalogRecovery(ctx, db, a, record); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`DELETE FROM bagian_pemulihan_katalog WHERE akun_id=?`, a); err != nil {
		t.Fatal(err)
	}
	if _, _, err = ReadCatalogRecovery(ctx, other, a, ""); err == nil {
		t.Fatal("incomplete payload accepted")
	}
}
