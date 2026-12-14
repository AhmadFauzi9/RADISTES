package services_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"radister/backend/controllers/siswa"
	"radister/backend/helper"
	"radister/backend/middleware"
	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/routes"
	"radister/backend/seed"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

func TestGuruMapelMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_MAPEL_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_MAPEL_TEST_DB_DSN to a fresh _test_dev database")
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
	t.Setenv("RADISTER_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "key"))
	ctx := context.Background()
	var count int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count); err != nil || count != 0 {
		t.Fatalf("database must be empty: %d %v", count, err)
	}
	if err := migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if _, err := services.SaveSubjectCatalog(ctx, db, []services.SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: true}, {ID: "ips", Name: "IPS", Code: "IPS", Active: true}, {ID: "mat", Name: "Matematika", Code: "MAT", Active: true}}, 0); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, "INSERT INTO guru (kode,nama) VALUES ('kode-uji','ACHMAD HADI MAKIN, S.Pd., Gr.')"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `UPDATE guru g JOIN (SELECT MIN(id) AS id, LOWER(TRIM(nama)) AS nama_key FROM guru GROUP BY LOWER(TRIM(nama)) HAVING COUNT(*) = 1) cocok ON cocok.id=g.id JOIN referensi_kode_guru r ON LOWER(TRIM(r.nama))=cocok.nama_key SET g.kode_kurikulum=r.kode WHERE g.kode_kurikulum IS NULL`); err != nil {
		t.Fatal(err)
	}
	var schoolCode string
	if err := db.QueryRowContext(ctx, "SELECT kode_kurikulum FROM guru WHERE kode='kode-uji'").Scan(&schoolCode); err != nil || schoolCode != "70" {
		t.Fatalf("school code match: %q %v", schoolCode, err)
	}
	if _, err := db.ExecContext(ctx, "DELETE FROM guru WHERE kode='kode-uji'"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, "INSERT INTO tahun_ajaran (nama) VALUES ('2026/2027'),('2027/2028')"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, "INSERT INTO master_kelas (kode) VALUES ('7A'),('8A'),('8B')"); err != nil {
		t.Fatal(err)
	}
	t.Run("edit identitas dan penugasan atomik", func(t *testing.T) {
		result, err := db.ExecContext(ctx, "INSERT INTO guru(kode,nama,kode_kurikulum) VALUES ('bulk-edit-test','Guru Uji Bulk','991')")
		if err != nil {
			t.Fatal(err)
		}
		id, err := result.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		ids := []uint64{}
		input := services.TeacherEditInput{Year: "2026/2027", Semester: "GANJIL", Name: "Guru Uji Baru", SchoolCode: "992", OriginalName: "Guru Uji Bulk", OriginalSchoolCode: "991", OriginalAssignmentIDs: &ids, Assignments: []services.TeacherEditAssignment{{Class: "8A", Subject: "ipa"}}}
		if err := services.EditTeacherWithAssignments(ctx, db, uint64(id), input); err != nil {
			t.Fatal(err)
		}
		var name, code string
		var assignment uint64
		if err := db.QueryRowContext(ctx, "SELECT nama,kode_kurikulum FROM guru WHERE id=?", id).Scan(&name, &code); err != nil || name != "Guru Uji Baru" || code != "992" {
			t.Fatalf("identity: %s %s %v", name, code, err)
		}
		if err := db.QueryRowContext(ctx, "SELECT id FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=TRUE", id).Scan(&assignment); err != nil {
			t.Fatal(err)
		}
		if err := services.EditTeacherWithAssignments(ctx, db, uint64(id), input); err == nil {
			t.Fatal("stale identity accepted")
		}
		input.OriginalName, input.OriginalSchoolCode = name, code
		if err := services.EditTeacherWithAssignments(ctx, db, uint64(id), input); err == nil {
			t.Fatal("stale assignments accepted")
		}
		ids = []uint64{assignment}
		input.Assignments = nil
		if err := services.EditTeacherWithAssignments(ctx, db, uint64(id), input); err != nil {
			t.Fatal(err)
		}
		var active bool
		if err := db.QueryRowContext(ctx, "SELECT aktif FROM penugasan_guru_mapel WHERE id=?", assignment).Scan(&active); err != nil || active {
			t.Fatalf("history not retained: %v %v", active, err)
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM penugasan_guru_mapel WHERE guru_id=?", id); err != nil {
			t.Fatal(err)
		}
		if _, err := db.ExecContext(ctx, "DELETE FROM guru WHERE id=?", id); err != nil {
			t.Fatal(err)
		}
	})
	issued, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Guru Bersama, S.Pd."}})
	if err != nil || len(issued) != 1 {
		t.Fatalf("create wali: %v", err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "31", "Guru Bersama, S.Pd.", ""); err != nil {
		t.Fatalf("link wali: %v", err)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru g JOIN akun a ON a.guru_id=g.id WHERE g.kode=? AND g.kode_kurikulum='31'", issued[0].Kode).Scan(&count); err != nil || count != 1 {
		t.Fatalf("existing account not reused: %d %v", count, err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "45", "Pendidik Baru", ""); err != nil {
		t.Fatalf("register teacher: %v", err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "46", "Ah. Fauzi, S.Pd", ""); err != nil {
		t.Fatalf("register abbreviated name: %v", err)
	}
	var abbreviatedUsername string
	if err := db.QueryRowContext(ctx, "SELECT a.username FROM akun a JOIN guru g ON g.id=a.guru_id WHERE g.kode_kurikulum='46'").Scan(&abbreviatedUsername); err != nil || abbreviatedUsername != "fauzi" {
		t.Fatalf("abbreviated username: %q %v", abbreviatedUsername, err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "47", "Moh. Fauzi", ""); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRowContext(ctx, "SELECT a.username FROM akun a JOIN guru g ON g.id=a.guru_id WHERE g.kode_kurikulum='47'").Scan(&abbreviatedUsername); err != nil || abbreviatedUsername != "fauzi47" {
		t.Fatalf("username with curriculum code: %q %v", abbreviatedUsername, err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "77", "Fauzi48", ""); err != nil {
		t.Fatal(err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "48", "Moch. Fauzi", ""); err == nil {
		t.Fatal("occupied name and coded username must stop")
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru g JOIN akun a ON a.guru_id=g.id WHERE g.kode_kurikulum='45' AND NOT EXISTS (SELECT 1 FROM penugasan_guru_mapel p WHERE p.guru_id=g.id)").Scan(&count); err != nil || count != 1 {
		t.Fatalf("teacher without assignment: %d %v", count, err)
	}
	if err := services.RegisterMapelTeacher(ctx, db, "45", "Orang Lain", ""); err == nil {
		t.Fatal("duplicate school code must fail")
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE nama='Orang Lain'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("duplicate code was not rolled back: %d %v", count, err)
	}
	rows := []services.MapelInput{
		{Code: "contoh", Name: "Guru Bersama, S.Pd", TeacherCode: issued[0].Kode, Class: "8A", Subject: "ipa"},
		{Code: "contoh", Name: "Guru Bersama, S.Pd", TeacherCode: issued[0].Kode, Class: "8B", Subject: "ipa"},
	}
	if err := services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", rows, "", ""); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM guru g JOIN akun a ON a.guru_id=g.id WHERE g.kode=?`, issued[0].Kode).Scan(&count); err != nil || count != 1 {
		t.Fatalf("shared account: %d %v", count, err)
	}
	if _, _, err := services.Login(ctx, db, issued[0].Username, issued[0].Password); err != nil {
		t.Fatalf("login: %v", err)
	}
	var guruID int64
	if err := db.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode=?", issued[0].Kode).Scan(&guruID); err != nil {
		t.Fatal(err)
	}
	periods, err := models.ListPeriods(ctx, db, models.Account{GuruID: sql.NullInt64{Int64: guruID, Valid: true}})
	if err != nil || len(periods) != 1 {
		t.Fatalf("periods: %d %v", len(periods), err)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=?", guruID).Scan(&count); err != nil || count != 2 {
		t.Fatalf("assignments: %d %v", count, err)
	}
	other := []services.MapelInput{{Code: "guru-dua", Name: "Guru Kedua", Class: "8A", Subject: "mat"}}
	if err := services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", other, "", ""); err != nil {
		t.Fatalf("create teacher: %v", err)
	}
	var otherUsername string
	var encrypted []byte
	if err := db.QueryRowContext(ctx, `SELECT a.username,a.password_guru_terenkripsi FROM akun a JOIN guru g ON g.id=a.guru_id WHERE g.kode='guru-dua'`).Scan(&otherUsername, &encrypted); err != nil {
		t.Fatal(err)
	}
	if otherUsername != "kedua" {
		t.Fatalf("expected second name after collision, got %q", otherUsername)
	}
	otherPassword, err := helper.DecryptTeacherPassword("guru-dua", encrypted)
	if err != nil || len(otherPassword) != 6 {
		t.Fatal("new password not available")
	}
	if _, _, err := services.Login(ctx, db, otherUsername, otherPassword); err != nil {
		t.Fatalf("mapel login: %v", err)
	}
	var periodID uint64
	if err := db.QueryRowContext(ctx, `SELECT p.id FROM periode_penilaian p JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id WHERE t.nama='2026/2027' AND p.semester='GANJIL' AND p.jenis='STS'`).Scan(&periodID); err != nil {
		t.Fatal(err)
	}
	controller := siswa.Controller{DB: db}
	request := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/guru-mapel?periode_id=%d", periodID), nil)
	response := httptest.NewRecorder()
	controller.SubjectTeacherAssignments(response, request, models.Account{GuruID: sql.NullInt64{Int64: guruID, Valid: true}})
	var payload struct {
		Assignments []struct {
			TeacherID int64 `json:"guru_id"`
		} `json:"penugasan"`
	}
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &payload) != nil || len(payload.Assignments) != 2 {
		t.Fatalf("teacher scope status=%d count=%d", response.Code, len(payload.Assignments))
	}
	for _, item := range payload.Assignments {
		if item.TeacherID != guruID {
			t.Fatal("teacher saw another teacher's assignment")
		}
	}
	if _, err := seed.Superuser(ctx, db, "Admin Uji", "admin-uji", "SandiUji123"); err != nil {
		t.Fatal(err)
	}
	adminToken, _, err := services.Login(ctx, db, "admin-uji", "SandiUji123")
	if err != nil {
		t.Fatal(err)
	}
	teacherToken, _, err := services.Login(ctx, db, otherUsername, otherPassword)
	if err != nil {
		t.Fatal(err)
	}
	handler := routes.New(db, false)
	deleteTeacher := func(id int64, token string) int {
		req := httptest.NewRequest(http.MethodDelete, fmt.Sprintf("/api/v1/guru/%d", id), nil)
		req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		return res.Code
	}
	if got := deleteTeacher(guruID, teacherToken); got != http.StatusForbidden {
		t.Fatalf("teacher delete teacher: %d", got)
	}
	if got := deleteTeacher(guruID, adminToken); got != http.StatusConflict {
		t.Fatalf("assigned teacher delete: %d", got)
	}
	result, err := db.ExecContext(ctx, "INSERT INTO guru (kode,nama) VALUES ('hapus-uji','Hapus Uji')")
	if err != nil {
		t.Fatal(err)
	}
	unusedID, err := result.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO akun (guru_id,username,nama,is_admin,aktif,salt,password_hash) SELECT ?, 'hapus-uji', 'Hapus Uji', FALSE, TRUE, salt, password_hash FROM akun WHERE guru_id=?`, unusedID, guruID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, "INSERT INTO kontak_guru (guru_id,telepon) VALUES (?,'08123')", unusedID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel (periode_id,guru_id,rombel_id,mapel_kode,aktif) SELECT periode_id,?,rombel_id,mapel_kode,FALSE FROM penugasan_guru_mapel WHERE guru_id=? LIMIT 1`, unusedID, guruID); err != nil {
		t.Fatal(err)
	}
	if got := deleteTeacher(unusedID, adminToken); got != http.StatusOK {
		t.Fatalf("teacher with inactive assignment and no history: %d", got)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE id=?", unusedID).Scan(&count); err != nil || count != 0 {
		t.Fatal("unused teacher not deleted")
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM akun WHERE guru_id=?", unusedID).Scan(&count); err != nil || count != 0 {
		t.Fatal("unused account not deleted")
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=?", unusedID).Scan(&count); err != nil || count != 0 {
		t.Fatal("inactive assignment not removed")
	}
	requestBody := []byte(fmt.Sprintf(`{"tahun_ajaran":"2026/2027","semester":"GANJIL","rows":[{"kode":"guru-sama","nama":"Guru Bersama, S.Pd.","kode_guru":%q,"rombel":"7A","mapel_kode":"ips"}]}`, issued[0].Kode))
	callSave := func(token string) int {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/guru-mapel", bytes.NewReader(requestBody))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		return res.Code
	}
	if got := callSave(""); got != http.StatusUnauthorized {
		t.Fatalf("anonymous save: %d", got)
	}
	if got := callSave(teacherToken); got != http.StatusForbidden {
		t.Fatalf("teacher save: %d", got)
	}
	if got := callSave(adminToken); got != http.StatusOK {
		t.Fatalf("admin save: %d", got)
	}
	var assignmentID uint64
	if err := db.QueryRowContext(ctx, "SELECT id FROM penugasan_guru_mapel WHERE guru_id=? AND mapel_kode='ips'", guruID).Scan(&assignmentID); err != nil {
		t.Fatal(err)
	}
	delReq := httptest.NewRequest(http.MethodDelete, fmt.Sprintf("/api/v1/guru-mapel/%d", assignmentID), nil)
	delReq.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: adminToken})
	delResp := httptest.NewRecorder()
	handler.ServeHTTP(delResp, delReq)
	if delResp.Code != http.StatusOK {
		t.Fatalf("admin delete: %d", delResp.Code)
	}
	updated := []services.MapelInput{{Code: issued[0].Kode, TeacherCode: issued[0].Kode, Name: "Guru Bersama, S.Pd.", Class: "8B", Subject: "mat"}}
	idsRows, err := db.QueryContext(ctx, "SELECT id FROM penugasan_guru_mapel WHERE guru_id=? AND mapel_kode='ipa' AND aktif=TRUE ORDER BY id", guruID)
	if err != nil {
		t.Fatal(err)
	}
	var expected []uint64
	for idsRows.Next() {
		var id uint64
		if err = idsRows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		expected = append(expected, id)
	}
	if err = idsRows.Err(); err != nil {
		t.Fatal(err)
	}
	idsRows.Close()
	if len(expected) != 2 {
		t.Fatalf("expected two source assignments: %v", expected)
	}
	// Both editors start with the same snapshot but keep different classes.
	start := make(chan struct{})
	results := make(chan error, 2)
	for _, row := range rows {
		row := row
		go func() {
			<-start
			results <- services.SaveMapelAssignmentsChecked(ctx, db, "2026/2027", "GANJIL", []services.MapelInput{row}, issued[0].Kode, "ipa", &expected)
		}()
	}
	close(start)
	first, second := <-results, <-results
	if (first == nil) == (second == nil) {
		t.Fatalf("two concurrent editors must have one winner: %v / %v", first, second)
	}
	conflict := first
	if conflict == nil {
		conflict = second
	}
	if !strings.Contains(conflict.Error(), "Penugasan telah berubah") {
		t.Fatalf("concurrent editor did not receive a conflict: %v", conflict)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=? AND mapel_kode='ipa' AND aktif=TRUE", guruID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("concurrent edit did not preserve winner: %d %v", count, err)
	}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", rows, "", ""); err != nil {
		t.Fatalf("restore assignments after concurrent test: %v", err)
	}
	if err = services.SaveMapelAssignmentsChecked(ctx, db, "2026/2027", "GANJIL", updated, issued[0].Kode, "ipa", nil); err == nil {
		t.Fatal("edit without source IDs accepted")
	}
	stale := expected[:1]
	if err = services.SaveMapelAssignmentsChecked(ctx, db, "2026/2027", "GANJIL", updated, issued[0].Kode, "ipa", &stale); err == nil {
		t.Fatal("stale edit accepted")
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=? AND mapel_kode='ipa' AND aktif=TRUE", guruID).Scan(&count); err != nil || count != 2 {
		t.Fatalf("stale edit changed assignments: %d %v", count, err)
	}
	makeEditRequest := func(ids string) int {
		t.Helper()
		requestBody = []byte(fmt.Sprintf(`{"tahun_ajaran":"2026/2027","semester":"GANJIL","ganti_guru":%q,"ganti_mapel":"ipa",%s"rows":[{"kode":%q,"kode_guru":%q,"nama":"Guru Bersama, S.Pd.","rombel":"8B","mapel_kode":"mat"}]}`, issued[0].Kode, ids, issued[0].Kode, issued[0].Kode))
		return callSave(adminToken)
	}
	if got := makeEditRequest(""); got != http.StatusUnprocessableEntity {
		t.Fatalf("HTTP edit without IDs: %d", got)
	}
	if got := makeEditRequest(fmt.Sprintf(`"penugasan_asal_ids":[%d],`, expected[0])); got != http.StatusUnprocessableEntity {
		t.Fatalf("HTTP stale edit: %d", got)
	}
	// A second session ends one assignment after the first session loaded both.
	if err = services.EndMapelAssignment(ctx, db, expected[1]); err != nil {
		t.Fatal(err)
	}
	if got := makeEditRequest(fmt.Sprintf(`"penugasan_asal_ids":[%d,%d],`, expected[0], expected[1])); got != http.StatusUnprocessableEntity {
		t.Fatalf("HTTP edit after another session ended an assignment: %d", got)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=? AND mapel_kode='ipa' AND aktif=TRUE", guruID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("stale HTTP edit changed remaining assignment: %d %v", count, err)
	}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", rows, "", ""); err != nil {
		t.Fatalf("restore assignments for current edit: %v", err)
	}
	if got := makeEditRequest(fmt.Sprintf(`"penugasan_asal_ids":[%d,%d],`, expected[0], expected[1])); got != http.StatusOK {
		t.Fatalf("HTTP edit with current IDs: %d", got)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=? AND mapel_kode='mat'", guruID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("edited: %d %v", count, err)
	}
	bad := []services.MapelInput{{Code: "guru-baru", Name: "Guru Baru", Class: "8A", Subject: "ipa"}, {Code: "guru-baru", Name: "Guru Baru", Class: "9Z", Subject: "ipa"}}
	if err := services.SaveMapelAssignments(ctx, db, "2027/2028", "GANJIL", bad, "", ""); err == nil {
		t.Fatal("invalid batch must fail")
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM guru WHERE kode='guru-baru'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("rollback: %d %v", count, err)
	}
	if _, err := db.ExecContext(ctx, "UPDATE guru SET kode_kurikulum='35' WHERE id=?", guruID); err != nil {
		t.Fatal(err)
	}
	byCode := []services.MapelInput{{Code: "35", Name: "Nama Berbeda", Class: "7A", Subject: "ipa"}}
	if err := services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", byCode, "", ""); err != nil {
		t.Fatalf("match by curriculum code: %v", err)
	}
	var name string
	if err := db.QueryRowContext(ctx, "SELECT nama FROM guru WHERE id=?", guruID).Scan(&name); err != nil || name != "Guru Bersama, S.Pd." {
		t.Fatalf("canonical name changed: %q %v", name, err)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE aktif=TRUE AND guru_id=? AND mapel_kode='ipa'", guruID).Scan(&count); err != nil || count != 1 {
		t.Fatalf("code assignment: %d %v", count, err)
	}
	byCode[0].TeacherCode = "guru-dua"
	if err := services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", byCode, "", ""); err == nil {
		t.Fatal("conflicting identity must be rejected")
	}
}
