package config_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"radister/backend/config"
	"radister/backend/controllers/siswa"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/services"
	"radister/backend/third_party/godotenv"
)

func TestMapelBatch560HTTP(t *testing.T) {
	if os.Getenv("RADISTER_MAPEL_BATCH_TEST") != "1" {
		t.Skip("set RADISTER_MAPEL_BATCH_TEST=1 for an isolated dummy database")
	}
	values, err := godotenv.Read("../.env")
	if err != nil {
		t.Fatal("cannot read test server configuration")
	}
	for key, value := range values {
		t.Setenv(key, value)
	}
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "teacher.key"))
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	name := fmt.Sprintf("radister_mapel_batch_%d_test_dev", time.Now().UnixNano())
	db, err := config.OpenDummyDatabase(ctx, name)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var count int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count); err != nil || count != 0 {
		t.Fatal("test database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	t.Run("legacy arts metadata keeps subject identity", func(t *testing.T) {
		if _, err := db.ExecContext(ctx, "INSERT INTO master_mata_pelajaran(id,nama,kode,aktif,urutan) VALUES ('seni','Seni Budaya / Prakarya','SBP',TRUE,1)"); err != nil {
			t.Fatal(err)
		}
		sqlBytes, err := os.ReadFile("../migrations/035_kode_mapel_sbk.sql")
		if err != nil {
			t.Fatal(err)
		}
		apply := func() {
			for _, query := range strings.Split(string(sqlBytes), ";") {
				if strings.TrimSpace(query) != "" {
					if _, err := db.ExecContext(ctx, query); err != nil {
						t.Fatal(err)
					}
				}
			}
		}
		apply()
		var code, label string
		if err := db.QueryRowContext(ctx, "SELECT kode,nama FROM master_mata_pelajaran WHERE id='seni'").Scan(&code, &label); err != nil || code != "SBK" || label != "Seni Budaya Keterampilan" {
			t.Fatalf("%s %s %v", code, label, err)
		}
		if _, err := db.ExecContext(ctx, "UPDATE master_mata_pelajaran SET nama='Seni Budaya / Prakarya',kode='SBP' WHERE id='seni'"); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, "INSERT INTO master_mata_pelajaran(id,nama,kode,aktif,urutan) VALUES ('lain','Mapel sekolah','SBK',TRUE,2)"); err != nil {
			t.Fatal(err)
		}
		apply()
		if err := db.QueryRowContext(ctx, "SELECT kode FROM master_mata_pelajaran WHERE id='seni'").Scan(&code); err != nil || code != "SBP" {
			t.Fatalf("conflicting school code overwritten: %s %v", code, err)
		}
	})
	if _, err = db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2026/2027')"); err != nil {
		t.Fatal(err)
	}
	teacherName := "Guru Uji Batch " + strings.Repeat("A", 140)
	if _, err = db.ExecContext(ctx, "INSERT INTO guru(kode,nama,kode_kurikulum) VALUES ('uji-guru-batch',?,'99001')", teacherName); err != nil {
		t.Fatal(err)
	}
	subjects := make([]services.SubjectCatalogItem, 10)
	for i := range subjects {
		subjects[i] = services.SubjectCatalogItem{ID: fmt.Sprintf("uji-%d", i), Name: fmt.Sprintf("Mapel Uji %d", i), Code: fmt.Sprintf("U%d", i), Active: true}
	}
	catalog, err := services.ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveSubjectCatalog(ctx, db, subjects, catalog.Revision); err != nil {
		t.Fatal(err)
	}
	rows := []services.MapelInput{}
	for i := 0; i < 56; i++ {
		class := fmt.Sprintf("%d%c", 7+i/26, 'A'+rune(i%26))
		if _, err = db.ExecContext(ctx, "INSERT INTO master_kelas(kode) VALUES (?)", class); err != nil {
			t.Fatal(err)
		}
		for _, subject := range subjects {
			rows = append(rows, services.MapelInput{Code: "99001", Name: teacherName, TeacherCode: "uji-guru-batch", Class: class, Subject: subject.ID})
		}
	}
	payload, err := json.Marshal(map[string]any{"tahun_ajaran": "2026/2027", "semester": "GANJIL", "rows": rows})
	if err != nil {
		t.Fatal(err)
	}
	if len(payload) <= 128<<10 {
		t.Fatal("fixture must cover the previous HTTP size limit")
	}
	request := httptest.NewRequest(http.MethodPost, "/api/v1/guru-mapel", bytes.NewReader(payload)).WithContext(ctx)
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()
	siswa.Controller{DB: db}.SaveSubjectTeacherAssignments(response, request, models.Account{Admin: true})
	if response.Code != http.StatusOK {
		t.Fatalf("status %d: %s", response.Code, response.Body.String())
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE aktif=TRUE").Scan(&count); err != nil || count != 560 {
		t.Fatalf("assignments=%d err=%v", count, err)
	}
	t.Logf("560 synthetic assignments saved through HTTP (%d bytes) in isolated database %s", len(payload), name)
	t.Run("merge preserves assigned teacher and old wali metadata", func(t *testing.T) {
		var targetID uint64
		if err := db.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode='uji-guru-batch'").Scan(&targetID); err != nil {
			t.Fatal(err)
		}
		result, err := db.ExecContext(ctx, "INSERT INTO guru(kode,nama) VALUES ('uji-wali-lama','Guru Wali Lama Uji')")
		if err != nil {
			t.Fatal(err)
		}
		sourceID, _ := result.LastInsertId()
		if _, err = db.ExecContext(ctx, "INSERT INTO akun(guru_id,username,nama,is_admin,aktif,salt,password_hash) VALUES (?,'wali-merge-uji','Guru Wali Lama Uji',FALSE,TRUE,UNHEX(REPEAT('00',16)),UNHEX(REPEAT('00',32)))", sourceID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) SELECT p.id,r.id,? FROM periode_penilaian p JOIN rombel r ON r.tahun_ajaran_id=p.tahun_ajaran_id LIMIT 1", sourceID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "INSERT INTO pengaturan_wali_permanen(guru_id,nipy) VALUES (?,'12345678901234')", sourceID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.ExecContext(ctx, "INSERT INTO pengaturan_wali_permanen_bagian(guru_id,urutan,data_bagian) VALUES (?,0,'ttd-dummy')", sourceID); err != nil {
			t.Fatal(err)
		}
		pair := []services.TeacherMergePair{{SourceID: uint64(sourceID), TargetID: targetID, SourceName: "Guru Wali Lama Uji", TargetName: teacherName, ExpectedAssignments: 560}}
		if err = services.MergeTeacherIdentities(ctx, db, pair, func(map[string][]map[string]any) error { return fmt.Errorf("backup test failure") }); err == nil {
			t.Fatal("failed backup allowed merge")
		}
		if err = services.MergeTeacherIdentities(ctx, db, pair, func(snapshot map[string][]map[string]any) error {
			if len(snapshot["guru"]) != 2 || len(snapshot["akun"]) != 2 {
				return fmt.Errorf("backup incomplete")
			}
			return nil
		}); err != nil {
			t.Fatal(err)
		}
		var merged int
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_wali WHERE guru_id=?", targetID).Scan(&merged); err != nil || merged != 1 {
			t.Fatalf("wali lost: %d %v", merged, err)
		}
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=TRUE", targetID).Scan(&merged); err != nil || merged != 560 {
			t.Fatal("teaching assignments changed")
		}
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM akun WHERE guru_id=? AND aktif=TRUE", sourceID).Scan(&merged); err != nil || merged != 0 {
			t.Fatal("source account still active")
		}
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM pengaturan_wali_permanen_bagian WHERE guru_id=? AND data_bagian='ttd-dummy'", targetID).Scan(&merged); err != nil || merged != 1 {
			t.Fatal("signature lost")
		}
		if _, err = services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Guru Wali Lama Uji"}}); err != nil {
			t.Fatal(err)
		}
		if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_wali WHERE guru_id=?", targetID).Scan(&merged); err != nil || merged != 1 {
			t.Fatal("approved old name did not resolve to retained teacher")
		}
		response := httptest.NewRecorder()
		siswa.Controller{DB: db}.Teachers(response, httptest.NewRequest(http.MethodGet, "/api/v1/guru", nil).WithContext(ctx), models.Account{Admin: true})
		if response.Code != http.StatusOK || strings.Contains(response.Body.String(), "uji-wali-lama") {
			t.Fatal("archived source shown in teacher master")
		}
	})
	t.Run("combined delete is atomic and retains protected history", func(t *testing.T) {
		if _, err := db.ExecContext(ctx, "INSERT INTO master_kelas(kode) VALUES ('9Z')"); err != nil {
			t.Fatal(err)
		}
		if err := services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", []services.MapelInput{{Code: "88801", Name: "Guru Hapus Uji", Class: "9Z", Subject: "uji-0"}}, "", ""); err != nil {
			t.Fatal(err)
		}
		var teacherID, assignmentID uint64
		if err := db.QueryRowContext(ctx, "SELECT g.id,p.id FROM guru g JOIN penugasan_guru_mapel p ON p.guru_id=g.id WHERE g.kode_kurikulum='88801'").Scan(&teacherID, &assignmentID); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, "INSERT INTO draft_penilaian(penugasan_id) VALUES (?)", assignmentID); err != nil {
			t.Fatal(err)
		}
		if err := services.DeleteTeacherAndAssignments(ctx, db, teacherID); err != services.ErrTeacherHistory {
			t.Fatalf("history accepted: %v", err)
		}
		var n int
		if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE id=? AND aktif=TRUE", assignmentID).Scan(&n); err != nil || n != 1 {
			t.Fatal("rejected deletion altered assignments")
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM draft_penilaian WHERE penugasan_id=?", assignmentID); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, "INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) SELECT periode_id,rombel_id,guru_id FROM penugasan_guru_mapel WHERE id=?", assignmentID); err != nil {
			t.Fatal(err)
		}
		response := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodDelete, fmt.Sprintf("/api/v1/guru/%d?beserta_penugasan=1", teacherID), nil).WithContext(ctx)
		request.SetPathValue("id", fmt.Sprint(teacherID))
		siswa.Controller{DB: db}.DeleteTeacher(response, request, models.Account{Admin: true})
		if response.Code != http.StatusOK {
			t.Fatalf("delete status %d: %s", response.Code, response.Body.String())
		}
		for _, table := range []string{"guru", "akun", "penugasan_wali", "penugasan_guru_mapel"} {
			col := "guru_id"
			if table == "guru" {
				col = "id"
			}
			if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+table+" WHERE "+col+"=?", teacherID).Scan(&n); err != nil || n != 0 {
				t.Fatalf("%s not removed: %d %v", table, n, err)
			}
		}
	})
}
