package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"radistes/backend/migrations"
	"radistes/backend/third_party/mysql"
)

func TestStudentImportOnceMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_STUDENT_IMPORT_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_STUDENT_IMPORT_TEST_DB_DSN to a fresh _test_dev database")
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
	for _, query := range []string{`INSERT INTO tahun_ajaran(nama) VALUES ('2090/2091')`, `INSERT INTO master_kelas(kode) VALUES ('7A')`, `INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES (1,'admin-uji','Admin Uji',TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`} {
		if _, err = db.ExecContext(ctx, query); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES (2,'admin-uji-2','Admin Uji 2',TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))`); err != nil {
		t.Fatal(err)
	}
	rows := []StudentImportRow{{RowNumber: 1, StudentInput: StudentInput{NIS: "uji-1", Name: "Siswa Uji", Class: "7A"}}, {RowNumber: 2, StudentInput: StudentInput{NIS: "", Name: "Siswa Gagal", Class: "7A"}}}
	const key = "siswa-impor-uji-001"
	first, err := ImportStudentsOnce(ctx, db, 1, key, "2090/2091", "GANJIL", rows)
	if err != nil || first.Imported != 1 || len(first.Failed) != 1 || first.Failed[0].Row != 2 {
		t.Fatalf("first: %+v %v", first, err)
	}
	status, err := InspectStudentImportOnce(ctx, db, 1, key, "2090/2091", "GANJIL", rows)
	if err != nil || status.Imported != 1 || len(status.Failed) != 1 || len(status.Pending) != 0 || status.Failed[0].Row != 2 {
		t.Fatalf("status: %+v %v", status, err)
	}
	again, err := ImportStudentsOnce(ctx, db, 1, key, "2090/2091", "GANJIL", rows)
	if err != nil || again.Imported != 1 || len(again.Failed) != 1 || again.Failed[0] != first.Failed[0] {
		t.Fatalf("replay: %+v %v", again, err)
	}
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM siswa WHERE nis='uji-1'`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("student count %d: %v", count, err)
	}
	changed := append([]StudentImportRow(nil), rows...)
	changed[0].Name = "Nama Lain"
	if _, err = InspectStudentImportOnce(ctx, db, 1, key, "2090/2091", "GANJIL", changed); !errors.Is(err, ErrOperationMismatch) {
		t.Fatalf("different status payload: %v", err)
	}
	if _, err = ImportStudentsOnce(ctx, db, 1, key, "2090/2091", "GANJIL", changed); !errors.Is(err, ErrOperationMismatch) {
		t.Fatalf("different payload: %v", err)
	}
	closed, err := CloseStudentImportOnce(ctx, db, 1, key, "2090/2091", "GANJIL", rows)
	if err != nil || !closed.Closed || closed.Imported != 1 || len(closed.Failed) != 1 || len(closed.Pending) != 0 {
		t.Fatalf("close completed batch: %+v %v", closed, err)
	}
	if _, err = ImportStudentsOnce(ctx, db, 1, key, "2090/2091", "GANJIL", rows); err == nil {
		t.Fatal("closed batch replay accepted")
	}
	const stoppedKey = "siswa-impor-stop-001"
	for i := 0; i < 2; i++ {
		closed, err = CloseStudentImportOnce(ctx, db, 1, stoppedKey, "2090/2091", "GANJIL", rows)
		if err != nil || !closed.Closed || len(closed.Pending) != 2 {
			t.Fatalf("close unsent batch: %+v %v", closed, err)
		}
	}
	if _, err = ImportStudentsOnce(ctx, db, 1, stoppedKey, "2090/2091", "GANJIL", rows); err == nil {
		t.Fatal("late closed batch accepted")
	}
	// The close operation must wait for an in-flight holder of the manifest.
	const waitingKey = "siswa-impor-tunggu-001"
	if _, err = ImportStudentsOnce(ctx, db, 1, waitingKey, "2090/2091", "GANJIL", rows); err != nil {
		t.Fatal(err)
	}
	holder, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer holder.Rollback()
	var locked string
	if err = holder.QueryRowContext(ctx, `SELECT jenis FROM operasi_idempoten WHERE akun_id=1 AND kunci=? FOR UPDATE`, waitingKey).Scan(&locked); err != nil {
		t.Fatal(err)
	}
	closedResult := make(chan error, 1)
	go func() {
		_, e := CloseStudentImportOnce(ctx, db, 1, waitingKey, "2090/2091", "GANJIL", rows)
		closedResult <- e
	}()
	select {
	case e := <-closedResult:
		t.Fatalf("close returned while locked: %v", e)
	case <-time.After(150 * time.Millisecond):
	}
	if err = holder.Commit(); err != nil {
		t.Fatal(err)
	}
	select {
	case e := <-closedResult:
		if e != nil {
			t.Fatal(e)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("close did not finish")
	}
	// Recovery input belongs to one Admin, survives a new client, and cannot
	// be cleared while any batch is neither complete nor explicitly stopped.
	recovery := StudentImportRecovery{Key: strings.Repeat("a", 32), Year: "2090/2091", Semester: "GANJIL", Source: json.RawMessage(`[{"row_number":3},{"row_number":4}]`), InitialFailed: []StudentImportFailure{}, Batches: []StudentImportRecoveryBatch{
		{Key: strings.Repeat("b", 32), Rows: []StudentImportRow{{RowNumber: 3, StudentInput: StudentInput{NIS: "uji-3", Name: "Siswa Ketiga", Class: "7A"}}}},
		{Key: strings.Repeat("c", 32), Rows: []StudentImportRow{{RowNumber: 4, StudentInput: StudentInput{NIS: "uji-4", Name: "Siswa Keempat", Class: "7A"}}}},
	}}
	if err = RegisterStudentImportRecovery(ctx, db, 1, recovery); err != nil {
		t.Fatal(err)
	}
	if err = RegisterStudentImportRecovery(ctx, db, 1, recovery); err != nil {
		t.Fatalf("registration replay: %v", err)
	}
	changedRecovery := recovery
	changedRecovery.Year = "2091/2092"
	if err = RegisterStudentImportRecovery(ctx, db, 1, changedRecovery); !errors.Is(err, ErrOperationMismatch) {
		t.Fatalf("changed recovery: %v", err)
	}
	other := recovery
	other.Key = strings.Repeat("d", 32)
	if err = RegisterStudentImportRecovery(ctx, db, 1, other); err == nil {
		t.Fatal("second active recovery accepted")
	}
	loaded, err := ReadStudentImportRecovery(ctx, db, 1)
	if err != nil || loaded == nil || loaded.Key != recovery.Key || len(loaded.Batches) != 2 {
		t.Fatalf("read recovery: %+v %v", loaded, err)
	}
	if loaded, err = ReadStudentImportRecovery(ctx, db, 2); err != nil || loaded != nil {
		t.Fatalf("other account recovery: %+v %v", loaded, err)
	}
	if _, err = ImportStudentsOnce(ctx, db, 1, recovery.Batches[0].Key, recovery.Year, recovery.Semester, recovery.Batches[0].Rows); err != nil {
		t.Fatal(err)
	}
	if err = FinishStudentImportRecovery(ctx, db, 1, recovery.Key); err == nil {
		t.Fatal("unfinished recovery deleted")
	}
	if _, err = CloseStudentImportOnce(ctx, db, 1, recovery.Batches[1].Key, recovery.Year, recovery.Semester, recovery.Batches[1].Rows); err != nil {
		t.Fatal(err)
	}
	if err = FinishStudentImportRecovery(ctx, db, 1, recovery.Key); err != nil {
		t.Fatalf("finish recovery: %v", err)
	}
	if err = FinishStudentImportRecovery(ctx, db, 1, recovery.Key); err != nil {
		t.Fatalf("finish replay: %v", err)
	}
	if err = RegisterStudentImportRecovery(ctx, db, 1, recovery); err == nil {
		t.Fatal("closed job resurrected")
	}
	var scrubbed bool
	if err = db.QueryRowContext(ctx, `SELECT isi IS NULL FROM pemulihan_impor_siswa WHERE akun_id=1 AND kunci=?`, recovery.Key).Scan(&scrubbed); err != nil || !scrubbed {
		t.Fatalf("sensitive input not removed: %v", err)
	}
	if _, err = db.ExecContext(ctx, `UPDATE akun SET aktif=FALSE WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	if _, err = ImportStudentsOnce(ctx, db, 1, key, "2090/2091", "GANJIL", rows); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("inactive account: %v", err)
	}
}
