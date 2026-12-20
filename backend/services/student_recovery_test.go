package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestStudentRecoveryAcrossConnectionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_STUDENT_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_STUDENT_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	insert := func(q string, args ...any) uint64 {
		t.Helper()
		r, e := db.Exec(q, args...)
		if e != nil {
			t.Fatal(e)
		}
		id, e := r.LastInsertId()
		if e != nil {
			t.Fatal(e)
		}
		return uint64(id)
	}
	admin := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-a','Admin Fiktif A',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	adminB := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-b','Admin Fiktif B',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	guru := insert(`INSERT INTO guru(nama) VALUES('Wali Fiktif')`)
	wali := insert(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES(?,'wali-uji','Wali Fiktif',FALSE,?,?)`, guru, make([]byte, 16), make([]byte, 32))
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2094/2095')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	student := insert(`INSERT INTO siswa(nis,nama,lp,keterangan,tempat_lahir) VALUES('UJI001','Siswa Fiktif','L','Aktif','Kota Awal')`)
	insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES(?,?,?,1)`, period, class, student)
	insert(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES(?,?,?)`, period, class, guru)
	args := func(values ...any) []json.RawMessage {
		result := make([]json.RawMessage, len(values))
		for i, v := range values {
			result[i], _ = json.Marshal(v)
		}
		return result
	}
	old := "Kota Awal"
	fresh := "Kota Baru"
	fields := models.Biodata{TempatLahir: &fresh}
	expected := StudentEditExpectation{Biodata: models.Biodata{TempatLahir: &old}}
	record := StudentRecovery{Key: strings.Repeat("a", 32), Kind: "edit", Args: args(student, class, period, map[string]any{"biodata": fields, "data_awal": expected})}
	if err = ReserveStudentRecovery(ctx, db, admin, record); err != nil {
		t.Fatal(err)
	}
	stored, _, err := ReadStudentRecovery(ctx, other, admin, "")
	if err != nil || stored == nil || stored.Key != record.Key || stored.Restricted || len(stored.Args) != 4 {
		t.Fatalf("second connection: %+v %v", stored, err)
	}
	if hidden, _, e := ReadStudentRecovery(ctx, other, adminB, record.Key); e != nil || hidden != nil {
		t.Fatal("another account saw recovery", hidden, e)
	}
	if err = FinishStudentRecovery(ctx, other, admin, record.Key); !errors.Is(err, ErrStudentRecoveryUnfinished) {
		t.Fatal("unfinished payload removed", err)
	}
	conflicting := record
	conflicting.Key = strings.Repeat("b", 32)
	if err = ReserveStudentRecovery(ctx, other, admin, conflicting); !errors.Is(err, ErrStudentRecoveryBusy) {
		t.Fatal("second process accepted", err)
	}
	changed := record
	changed.Args = args(student, class, period, map[string]any{"biodata": models.Biodata{}, "data_awal": expected})
	if err = ReserveStudentRecovery(ctx, other, admin, changed); !errors.Is(err, ErrOperationMismatch) {
		t.Fatal("payload changed", err)
	}
	results := make(chan error, 2)
	for _, conn := range []*sql.DB{db, other} {
		go func(conn *sql.DB) {
			results <- EditStudentOnce(ctx, conn, admin, record.Key, student, class, period, fields, nil, expected)
		}(conn)
	}
	for i := 0; i < 2; i++ {
		if e := <-results; e != nil {
			t.Fatal("replay", e)
		}
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM operasi_idempoten WHERE akun_id=? AND kunci=?`, admin, record.Key).Scan(&count); err != nil || count != 1 {
		t.Fatal("duplicate operation", count, err)
	}
	if err = FinishStudentRecovery(ctx, other, admin, record.Key); err != nil {
		t.Fatal(err)
	}
	if err = ReserveStudentRecovery(ctx, db, admin, record); !errors.Is(err, ErrStudentRecoveryFinal) {
		t.Fatal("completed recovery reopened", err)
	}
	if pending, final, e := ReadStudentRecovery(ctx, db, admin, record.Key); e != nil || pending != nil || !final {
		t.Fatal("completed process not reconciled", pending, final, e)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM bagian_pemulihan_perubahan_siswa WHERE akun_id=?`, admin).Scan(&count); err != nil || count != 0 {
		t.Fatal("temporary data retained", count, err)
	}
	// Registering is not saving student data. A later conflicting edit must
	// be rejected on resume and may then be stopped without undoing Admin B.
	old = fresh
	expected.Biodata.TempatLahir = &old
	fresh = "Isian dari proses lama"
	record.Key = strings.Repeat("c", 32)
	record.Args = args(student, class, period, map[string]any{"biodata": fields, "data_awal": expected})
	if err = ReserveStudentRecovery(ctx, db, admin, record); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`UPDATE siswa SET tempat_lahir='Perubahan Admin B' WHERE id=?`, student); err != nil {
		t.Fatal(err)
	}
	if err = EditStudentOnce(ctx, other, admin, record.Key, student, class, period, fields, nil, expected); !errors.Is(err, ErrStudentEditConflict) {
		t.Fatal("conflict overwritten", err)
	}
	if _, err = CloseStudentOperation(ctx, other, admin, record.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishStudentRecovery(ctx, other, admin, record.Key); err != nil {
		t.Fatal(err)
	}
	if err = EditStudentOnce(ctx, db, admin, record.Key, student, class, period, fields, nil, expected); err == nil {
		t.Fatal("late request after stop applied")
	}
	// Revocation hides the stored request even on a device without a local
	// copy, but still permits owner-only closure and payload cleanup.
	record.Key = strings.Repeat("d", 32)
	if err = ReserveStudentRecovery(ctx, db, wali, record); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(`DELETE FROM penugasan_wali WHERE guru_id=?`, guru); err != nil {
		t.Fatal(err)
	}
	restricted, _, err := ReadStudentRecovery(ctx, other, wali, "")
	if err != nil || restricted == nil || !restricted.Restricted || len(restricted.Args) != 0 {
		t.Fatal("revoked biodata exposed", restricted, err)
	}
	if _, err = CloseStudentOperation(ctx, other, wali, record.Key); err != nil {
		t.Fatal(err)
	}
	if err = FinishStudentRecovery(ctx, other, wali, record.Key); err != nil {
		t.Fatal(err)
	}
	// Payloads larger than a 1 MiB MySQL packet are stored in small chunks.
	large := make([]BiodataRow, 1000)
	text := strings.Repeat("X", 1200)
	for i := range large {
		large[i] = BiodataRow{Row: i + 1, NIS: "UJI", Rombel: "7A", Biodata: models.Biodata{TempatLahir: &text}}
	}
	record = StudentRecovery{Key: strings.Repeat("e", 32), Kind: "impor-biodata", Args: args(period, large)}
	if err = ReserveStudentRecovery(ctx, db, admin, record); err != nil {
		t.Fatal("chunked registration", err)
	}
	loaded, _, err := ReadStudentRecovery(ctx, other, admin, "")
	if err != nil || loaded == nil || len(loaded.Args[1]) < 1<<20 {
		t.Fatal("large recovery", err)
	}
	if _, err = db.Exec(`UPDATE bagian_pemulihan_perubahan_siswa SET isi='rusak' WHERE akun_id=? AND urutan=0`, admin); err != nil {
		t.Fatal(err)
	}
	if _, _, err = ReadStudentRecovery(ctx, other, admin, ""); err == nil {
		t.Fatal("corrupt payload accepted")
	}
}
