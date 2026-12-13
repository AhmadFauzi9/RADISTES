package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"radistes/backend/migrations"
	"radistes/backend/third_party/mysql"
)

func TestImportWaliRowsPreservesErrorsAndContinues(t *testing.T) {
	rows := []WaliImportRow{{Row: 4, Assignment: WaliAssignmentInput{Rombel: "7A", Nama: "Satu"}}, {Row: 7, Assignment: WaliAssignmentInput{Rombel: "7Z", Nama: "Dua"}}, {Row: 9, Assignment: WaliAssignmentInput{Rombel: "7B", Nama: "Tiga"}}, {Row: 10, Assignment: WaliAssignmentInput{Rombel: "7C"}}}
	results, err := importWaliRows(context.Background(), rows, func(_ context.Context, row WaliAssignmentInput) ([]WaliCredential, error) {
		if row.Rombel == "7Z" {
			return nil, &WaliInputError{Message: "Kelas tidak ditemukan."}
		}
		return []WaliCredential{{Kode: row.Rombel}}, nil
	})
	if err != nil || len(results) != 3 || results[1].Row != 7 || results[1].Error == nil || results[2].Error != nil {
		t.Fatalf("unexpected results: %+v %v", results, err)
	}
}

func TestWaliImportFailureMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_WALI_RESULT_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_WALI_RESULT_TEST_DB_DSN to a fresh _test_dev database")
	}
	cfg, err := mysql.ParseDSN(dsn)
	if err != nil || !strings.HasSuffix(cfg.DBName, "_test_dev") {
		t.Fatal("test database must end in _test_dev")
	}
	db, err := sql.Open("mysql", dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	ctx := context.Background()
	var tables int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&tables); err != nil || tables != 0 {
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	op := IdempotentOperation{AccountID: 1, Key: "hasil_impor_uji_12345", Kind: "wali.impor.manifest", Payload: []byte("fixture")}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = BeginIdempotentOperation(ctx, tx, op); err != nil {
		t.Fatal(err)
	}
	if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"terdaftar":true}`)); err != nil {
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	result := WaliImportResult{Row: 5, Class: "7A", Error: &WaliInputError{Row: 5, Message: "Kelas tidak tersedia."}}
	if err = storeWaliImportFailure(ctx, db, 1, op.Key, result); err != nil {
		t.Fatal(err)
	}
	result.Error.Message = "Tidak boleh menimpa hasil pertama."
	if err = storeWaliImportFailure(ctx, db, 1, op.Key, result); err != nil {
		t.Fatal(err)
	}
	got, err := readWaliImportFailure(ctx, db, 1, op.Key, 5)
	if err != nil || got == nil || got.Error.Message != "Kelas tidak tersedia." {
		t.Fatalf("failure read: %+v %v", got, err)
	}
	other, err := readWaliImportFailure(ctx, db, 2, op.Key, 5)
	if err != nil || other != nil {
		t.Fatalf("other account read failure: %+v %v", other, err)
	}
}

func TestImportWaliRowsRejectsAllDuplicateRowsAndStopsOnSystemFailure(t *testing.T) {
	rows := []WaliImportRow{{Assignment: WaliAssignmentInput{Rombel: "7A", Nama: "A"}}, {Assignment: WaliAssignmentInput{Rombel: "7A", Nama: "B"}}, {Assignment: WaliAssignmentInput{Rombel: "7B", Nama: "C"}}}
	called := 0
	results, err := importWaliRows(context.Background(), rows, func(context.Context, WaliAssignmentInput) ([]WaliCredential, error) {
		called++
		return nil, errors.New("database offline")
	})
	if err == nil || called != 1 || len(results) != 2 || results[0].Error == nil || results[1].Error == nil {
		t.Fatalf("unexpected results: %+v %v, calls=%d", results, err, called)
	}
}
