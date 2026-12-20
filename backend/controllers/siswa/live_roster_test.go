package siswa

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestStudentUpdatesValidation(t *testing.T) {
	for _, period := range []string{"", "0", "-1", "abc"} {
		w := httptest.NewRecorder()
		Controller{}.StudentUpdates(w, httptest.NewRequest("GET", "/siswa/pembaruan?periode_id="+period, nil), models.Account{Admin: true})
		if w.Code != 400 {
			t.Fatalf("period %q: %d", period, w.Code)
		}
	}
}

func TestStudentUpdatesMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_STUDENT_LIVE_TEST_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_STUDENT_LIVE_TEST_DSN to a fresh empty _test_dev database")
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
	var count int
	if err = db.QueryRow(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&count); err != nil || count != 0 {
		t.Fatal("database must be empty", err)
	}
	if err = migrations.Apply(context.Background(), db); err != nil {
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
	year := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2093/2094')`)
	period := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	a := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	b := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7B')`, year)
	guru := insert(`INSERT INTO guru(nama) VALUES('Guru Fiktif')`)
	insert(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES(?,?,?)`, period, a, guru)
	s1 := insert(`INSERT INTO siswa(nis,nama,lp,keterangan,tempat_lahir) VALUES('UJI001','Siswa Fiktif A','L','Aktif','Kota A')`)
	s2 := insert(`INSERT INTO siswa(nis,nama,lp,keterangan) VALUES('UJI002','Siswa Fiktif B','P','Aktif')`)
	insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES(?,?,?,1)`, period, a, s1)
	insert(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES(?,?,?,1)`, period, b, s2)
	c := Controller{DB: db}
	type response struct {
		Fingerprint string `json:"sidik"`
		Changed     bool   `json:"berubah"`
		Students    []struct {
			models.Student
			ClassID uint64 `json:"rombel_id"`
		} `json:"siswa"`
	}
	read := func(actor models.Account, key string) (int, response, string) {
		t.Helper()
		w := httptest.NewRecorder()
		c.StudentUpdates(w, httptest.NewRequest("GET", "/siswa/pembaruan?periode_id="+strconv.FormatUint(period, 10)+"&sidik="+key, nil), actor)
		var result response
		if w.Code == 200 {
			if e := json.Unmarshal(w.Body.Bytes(), &result); e != nil {
				t.Fatal(e)
			}
		}
		return w.Code, result, w.Body.String()
	}
	admin := models.Account{ID: 1, Admin: true}
	status, first, _ := read(admin, "")
	if status != 200 || !first.Changed || len(first.Students) != 2 || len(first.Fingerprint) != 64 {
		t.Fatalf("admin: %d %+v", status, first)
	}
	status, same, raw := read(admin, first.Fingerprint)
	if status != 200 || same.Changed || strings.Contains(raw, `"siswa"`) {
		t.Fatalf("unchanged sent data: %s", raw)
	}
	if _, err = db.Exec(`UPDATE siswa SET nama='Nama dari Admin B',tempat_lahir='Kota B' WHERE id=?`, s1); err != nil {
		t.Fatal(err)
	}
	_, changed, _ := read(admin, first.Fingerprint)
	if !changed.Changed || changed.Fingerprint == first.Fingerprint || changed.Students[0].Nama != "Nama dari Admin B" || changed.Students[0].TempatLahir != "Kota B" {
		t.Fatalf("external change not detected: %+v", changed)
	}
	wali := models.Account{ID: 2, GuruID: sql.NullInt64{Int64: int64(guru), Valid: true}}
	status, owned, raw := read(wali, "")
	if status != 200 || len(owned.Students) != 1 || owned.Students[0].ID != s1 || strings.Contains(raw, "UJI002") {
		t.Fatalf("wali scope: %d %s", status, raw)
	}
	if status, _, raw = read(models.Account{ID: 3}, ""); status != 403 || strings.Contains(raw, "UJI001") {
		t.Fatal("teacher without wali accessed biodata", status, raw)
	}
	if _, err = db.Exec(`UPDATE keanggotaan_rombel SET aktif=FALSE WHERE siswa_id=?`, s1); err != nil {
		t.Fatal(err)
	}
	_, removed, _ := read(wali, owned.Fingerprint)
	if !removed.Changed || len(removed.Students) != 0 {
		t.Fatal("removed membership remains", removed)
	}
	if _, err = db.Exec(`DELETE FROM penugasan_wali WHERE guru_id=?`, guru); err != nil {
		t.Fatal(err)
	}
	if status, _, raw = read(wali, owned.Fingerprint); status != 403 || strings.Contains(raw, "UJI001") {
		t.Fatal("revoked assignment retained access", status, raw)
	}
}
