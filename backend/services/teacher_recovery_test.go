package services

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"radister/backend/migrations"
	"radister/backend/third_party/mysql"
	"strings"
	"testing"
)

func TestTeacherRecoveryValidation(t *testing.T) {
	for _, r := range []TeacherRecovery{
		{Key: strings.Repeat("a", 32), Kind: "edit", Args: settingsTestArgs(1, map[string]any{"nama": "Fiktif", "password": "dilarang"})},
		{Key: strings.Repeat("a", 32), Kind: "penugasan", Args: settingsTestArgs("2090/2091", "GANJIL", []map[string]any{{"nama": "Fiktif", "password": "dilarang"}})},
		{Key: strings.Repeat("a", 32), Kind: "hapus-terpilih", Args: settingsTestArgs(1), Items: []TeacherRecoveryItem{{ID: 1, Key: strings.Repeat("a", 32)}}},
	} {
		if err := validateTeacherRecovery(r); err == nil {
			t.Fatal("invalid teacher recovery accepted", r.Kind)
		}
	}
}
func TestTeacherRecoveryAcrossConnectionsMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_TEACHER_RECOVERY_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_TEACHER_RECOVERY_TEST_DSN to a fresh empty _test_dev database")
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
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher.key"))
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
	a := insert(`INSERT INTO akun(username,nama,is_admin,is_superadmin,salt,password_hash) VALUES('admin-fiktif-a','Admin A',TRUE,TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	b := insert(`INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES('admin-fiktif-b','Admin B',TRUE,?,?)`, make([]byte, 16), make([]byte, 32))
	r := TeacherRecovery{Key: strings.Repeat("a", 32), Kind: "tambah", Args: settingsTestArgs("991", "Guru Fiktif", "")}
	if err = ReserveTeacherRecovery(ctx, db, a, r); err != nil {
		t.Fatal(err)
	}
	if stored, _, e := ReadTeacherRecovery(ctx, other, a, ""); e != nil || stored == nil || stored.Key != r.Key || string(stored.Args[1]) != `"Guru Fiktif"` {
		t.Fatal("second device", stored, e)
	}
	if stored, _, e := ReadTeacherRecovery(ctx, other, b, r.Key); e != nil || stored != nil {
		t.Fatal("other Admin saw request", e)
	}
	changed := r
	changed.Key = strings.Repeat("b", 32)
	if e := ReserveTeacherRecovery(ctx, other, a, changed); !errors.Is(e, ErrTeacherRecoveryBusy) {
		t.Fatal("second process", e)
	}
	changed = r
	changed.Args = settingsTestArgs("992", "Guru Fiktif", "")
	if e := ReserveTeacherRecovery(ctx, other, a, changed); !errors.Is(e, ErrOperationMismatch) {
		t.Fatal("changed payload", e)
	}
	op, e := NewTeacherOperation(a, r.Key, "guru.tambah", []string{"991", "Guru Fiktif", ""})
	if e != nil {
		t.Fatal(e)
	}
	for _, conn := range []*sql.DB{other, db} {
		if e = RegisterMapelTeacher(ctx, conn, "991", "Guru Fiktif", "", op); e != nil {
			t.Fatal("register/replay", e)
		}
	}
	if err = FinishTeacherRecovery(ctx, other, a, r.Key); err != nil {
		t.Fatal(err)
	}
	if stored, final, e := ReadTeacherRecovery(ctx, db, a, r.Key); e != nil || stored != nil || !final {
		t.Fatal("cleanup reconciliation", stored, final, e)
	}
	if e = ReserveTeacherRecovery(ctx, db, a, r); !errors.Is(e, ErrTeacherRecoveryFinal) {
		t.Fatal("reopened old process", e)
	}
	var guru uint64
	if err = db.QueryRow(`SELECT id FROM guru WHERE kode_kurikulum='991'`).Scan(&guru); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM akun WHERE guru_id=?`, guru).Scan(&count); err != nil || count != 1 {
		t.Fatal("duplicated account", count, err)
	}
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2092/2093')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	class := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	assignment := insert(`INSERT INTO penugasan_guru_mapel(periode_id,rombel_id,guru_id,mapel_kode) VALUES(?,?,?,'ipa')`, period, class, guru)
	batch := TeacherRecovery{Key: strings.Repeat("b", 32), Kind: "hapus-terpilih", Args: settingsTestArgs(period), Items: []TeacherRecoveryItem{
		{ID: assignment, Key: strings.Repeat("c", 32), ClassID: "7A", SubjectKey: "ipa"},
		{ID: 999991, Key: strings.Repeat("d", 32), ClassID: "7B", SubjectKey: "ipa"},
		{ID: 999992, Key: strings.Repeat("e", 32), ClassID: "7C", SubjectKey: "ipa"},
	}}
	if err = ReserveTeacherRecovery(ctx, db, a, batch); err != nil {
		t.Fatal(err)
	}
	if e = FinishTeacherRecovery(ctx, other, a, batch.Key); !errors.Is(e, ErrTeacherRecoveryUnfinished) {
		t.Fatal("unfinished batch cleared", e)
	}
	end, e := NewTeacherOperation(a, batch.Items[0].Key, "guru.akhiri_penugasan", assignment)
	if e != nil {
		t.Fatal(e)
	}
	for _, conn := range []*sql.DB{other, db} {
		if e = EndMapelAssignment(ctx, conn, assignment, end); e != nil {
			t.Fatal("assignment delete/replay", e)
		}
	}
	fail, e := NewTeacherOperation(a, batch.Items[1].Key, "guru.akhiri_penugasan", uint64(999991))
	if e != nil {
		t.Fatal(e)
	}
	var failure *TeacherMutationFailure
	if e = EndMapelAssignment(ctx, other, 999991, fail); !errors.As(e, &failure) {
		t.Fatal("missing assignment failure", e)
	}
	stored, _, e := ReadTeacherRecovery(ctx, db, a, "")
	if e != nil || stored == nil || stored.Next != 2 || stored.Items[0].Status != "dihapus" || stored.Items[1].Status != "gagal" || stored.Items[1].Error != failure.Message {
		t.Fatal("durable per-row progress", stored, e)
	}
	// A client cannot claim that remaining rows succeeded: their actual
	// operation records determine all statuses on every device.
	forged := batch
	forged.Next = 3
	for i := range forged.Items {
		forged.Items[i].Status = "dihapus"
	}
	if e = ReserveTeacherRecovery(ctx, other, a, forged); e != nil {
		t.Fatal(e)
	}
	stored, _, e = ReadTeacherRecovery(ctx, other, a, "")
	if e != nil || stored.Next != 2 || stored.Items[2].Status != "menunggu" {
		t.Fatal("forged progress trusted", stored, e)
	}
	if e = CloseTeacherRecovery(ctx, other, a, batch.Key); e != nil {
		t.Fatal(e)
	}
	if e = RecordTeacherRecoveryFailure(ctx, db, a, batch.Key, batch.Items[2].Key, "Kelas fiktif tidak valid pada kiriman."); e != nil {
		t.Fatal(e)
	}
	stored, _, e = ReadTeacherRecovery(ctx, other, a, "")
	if e != nil || stored.Next != 3 || stored.Items[2].Error != "Kelas fiktif tidak valid pada kiriman." {
		t.Fatal("closed row reason lost", stored, e)
	}
	if e = FinishTeacherRecovery(ctx, other, a, batch.Key); e != nil {
		t.Fatal(e)
	}
	if _, final, e := ReadTeacherRecovery(ctx, db, a, batch.Key); e != nil || !final {
		t.Fatal("batch final marker", e)
	}
	if e = ReserveTeacherRecovery(ctx, db, a, batch); !errors.Is(e, ErrTeacherRecoveryFinal) {
		t.Fatal("batch reopened", e)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM bagian_pemulihan_guru`).Scan(&count); err != nil || count != 0 {
		t.Fatal("orphan chunks", count, err)
	}
	if err = db.QueryRow(`SELECT COUNT(*) FROM hasil_pemulihan_guru`).Scan(&count); err != nil || count != 0 {
		t.Fatal("orphan failure notes", count, err)
	}
	// Loss of Admin rights masks the payload but still permits cancellation.
	restricted := TeacherRecovery{Key: strings.Repeat("f", 32), Kind: "hapus-terpilih", Args: settingsTestArgs(period), Items: []TeacherRecoveryItem{{ID: 999993, Key: strings.Repeat("1", 32), ClassID: "7A"}}}
	if e = ReserveTeacherRecovery(ctx, db, a, restricted); e != nil {
		t.Fatal(e)
	}
	formerAdminGuru := insert(`INSERT INTO guru(kode_kurikulum,nama) VALUES('992','Mantan Admin Fiktif')`)
	if _, err = db.Exec(`UPDATE akun SET is_admin=FALSE,is_superadmin=FALSE,guru_id=? WHERE id=?`, formerAdminGuru, a); err != nil {
		t.Fatal(err)
	}
	stored, _, e = ReadTeacherRecovery(ctx, other, a, "")
	if e != nil || stored == nil || !stored.Restricted || len(stored.Args) != 0 || len(stored.Items) != 0 {
		t.Fatal("restricted payload exposed", stored, e)
	}
	if e = ReserveTeacherRecovery(ctx, other, a, restricted); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("lost Admin reserved", e)
	}
	if e = CloseTeacherRecovery(ctx, other, a, restricted.Key); e != nil {
		t.Fatal(e)
	}
	if e = FinishTeacherRecovery(ctx, db, a, restricted.Key); e != nil {
		t.Fatal(e)
	}
	if _, err = db.Exec(`UPDATE akun SET aktif=FALSE WHERE id=?`, a); err != nil {
		t.Fatal(err)
	}
	if _, _, e = ReadTeacherRecovery(ctx, other, a, ""); !errors.Is(e, ErrGradeForbidden) {
		t.Fatal("inactive account read", e)
	}
}
