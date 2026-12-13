package services_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"radistes/backend/helper"
	"radistes/backend/middleware"
	"radistes/backend/migrations"
	"radistes/backend/models"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
	"radistes/backend/third_party/mysql"
)

func TestStudentManagementMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_STUDENT_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_STUDENT_TEST_DB_DSN to a fresh _test_dev database")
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
	t.Setenv("RADISTES_TEACHER_KEY_FILE", filepath.Join(t.TempDir(), "key"))
	ctx := context.Background()
	var n int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&n); err != nil || n != 0 {
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	idempotentSettings := map[string]string{"namaMadrasah": "Sekolah Sintetis"}
	if _, err = db.ExecContext(ctx, `INSERT INTO akun(id,username,nama,is_admin,salt,password_hash) VALUES (1,'admin-master-uji-1','Admin Uji 1',TRUE,?,?),(2,'admin-master-uji-2','Admin Uji 2',TRUE,?,?)`, make([]byte, 16), make([]byte, 32), make([]byte, 16), make([]byte, 32)); err != nil {
		t.Fatal(err)
	}
	const processKey = "uji_pengaturan_123456"
	savedRevision, err := services.SaveReportSettingsOnce(ctx, db, 1, processKey, idempotentSettings, 0)
	if err != nil || savedRevision != 1 {
		t.Fatalf("first settings save: revision=%d error=%v", savedRevision, err)
	}
	savedRevision, err = services.SaveReportSettingsOnce(ctx, db, 1, processKey, idempotentSettings, 0)
	if err != nil || savedRevision != 1 {
		t.Fatalf("settings replay: revision=%d error=%v", savedRevision, err)
	}
	if _, err = services.SaveReportSettingsOnce(ctx, db, 1, processKey, map[string]string{"namaMadrasah": "Lain"}, 0); err == nil {
		t.Fatal("same process key accepted different settings")
	}
	if _, err = services.SaveReportSettingsOnce(ctx, db, 2, processKey, idempotentSettings, 0); err == nil {
		t.Fatal("different account bypassed revision check")
	}
	var actualSettingsRevision uint64
	if err = db.QueryRowContext(ctx, "SELECT revisi FROM pengaturan_raport WHERE id=1").Scan(&actualSettingsRevision); err != nil || actualSettingsRevision != 1 {
		t.Fatalf("settings mutation repeated: revision=%d error=%v", actualSettingsRevision, err)
	}
	type settingsResult struct {
		revision uint64
		err      error
	}
	results := make(chan settingsResult, 2)
	startConcurrent := make(chan struct{})
	for i := 0; i < 2; i++ {
		go func() {
			<-startConcurrent
			revision, saveErr := services.SaveReportSettingsOnce(ctx, db, 1, "proses_bersamaan_123", idempotentSettings, 1)
			results <- settingsResult{revision, saveErr}
		}()
	}
	close(startConcurrent)
	for i := 0; i < 2; i++ {
		outcome := <-results
		if outcome.err != nil || outcome.revision != 2 {
			t.Fatalf("concurrent settings replay: %+v", outcome)
		}
	}
	if err = db.QueryRowContext(ctx, "SELECT revisi FROM pengaturan_raport WHERE id=1").Scan(&actualSettingsRevision); err != nil || actualSettingsRevision != 2 {
		t.Fatalf("concurrent settings applied twice: revision=%d error=%v", actualSettingsRevision, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM pengaturan_raport_bagian WHERE pengaturan_id=1"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "UPDATE pengaturan_raport SET data_json='{}',revisi=0 WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveSubjectCatalog(ctx, db, []services.SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: true}}, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveSubjectCatalog(ctx, db, []services.SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: true}}, 0); err == nil {
		t.Fatal("stale catalog revision accepted")
	}
	catalog, err := services.ReadSubjectCatalog(ctx, db)
	if err != nil || !catalog.Initialized || catalog.Revision != 1 || len(catalog.Items) != 1 || catalog.Items[0].ID != "ipa" {
		t.Fatalf("catalog round trip: %+v %v", catalog, err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatalf("repeat migrations: %v", err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO tahun_ajaran (nama) VALUES ('2026/2027');"); err != nil {
		t.Fatal(err)
	}
	var firstYear uint64
	if err = db.QueryRowContext(ctx, "SELECT id FROM tahun_ajaran WHERE nama='2026/2027'").Scan(&firstYear); err != nil {
		t.Fatal(err)
	}
	secondYearResult, err := db.ExecContext(ctx, "INSERT INTO tahun_ajaran (nama) VALUES ('2027/2028')")
	if err != nil {
		t.Fatal(err)
	}
	secondYearID, err := secondYearResult.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	if err = services.ActivateAcademicYear(ctx, db, 1, firstYear, "aktif_tahun_pertama_123"); err != nil {
		t.Fatal(err)
	}
	if err = services.ActivateAcademicYear(ctx, db, 2, uint64(secondYearID), "aktif_tahun_kedua_1234"); err != nil {
		t.Fatal(err)
	}
	if err = services.ActivateAcademicYear(ctx, db, 1, firstYear, "aktif_tahun_pertama_123"); err != nil {
		t.Fatal(err)
	}
	var activeYear uint64
	if err = db.QueryRowContext(ctx, "SELECT tahun_ajaran_id FROM pengaturan_tahun_ajaran WHERE id=1").Scan(&activeYear); err != nil || activeYear != uint64(secondYearID) {
		t.Fatalf("replay changed active year: %d %v", activeYear, err)
	}
	if err = services.ActivateAcademicYear(ctx, db, 1, uint64(secondYearID), "aktif_tahun_pertama_123"); err == nil {
		t.Fatal("activation accepted a reused key with different year")
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM pengaturan_tahun_ajaran WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM tahun_ajaran WHERE id=?", secondYearID); err != nil {
		t.Fatal(err)
	}
	if err = services.AddAcademicYearOnce(ctx, db, 1, "tambah_tahun_uji_1234", "2028/2029"); err != nil {
		t.Fatal(err)
	}
	if err = services.AddAcademicYearOnce(ctx, db, 1, "tambah_tahun_uji_1234", "2028/2029"); err != nil {
		t.Fatalf("year replay: %v", err)
	}
	if err = services.AddAcademicYearOnce(ctx, db, 1, "tambah_tahun_uji_1234", "2029/2030"); err == nil {
		t.Fatal("year key accepted different payload")
	}
	if result, e := services.CloseMasterOperation(ctx, db, 1, "tambah_tahun_uji_1234"); e != nil || result["status"] != "selesai" || result["jenis"] != "tahun_ajaran.tambah" {
		t.Fatalf("close committed master: %#v %v", result, e)
	}
	const cancelledMasterKey = "master_dibatalkan_uji_001"
	for i := 0; i < 2; i++ {
		if result, e := services.CloseMasterOperation(ctx, db, 1, cancelledMasterKey); e != nil || result["status"] != "dibatalkan" {
			t.Fatalf("close pending master: %#v %v", result, e)
		}
	}
	if e := services.AddAcademicYearOnce(ctx, db, 1, cancelledMasterKey, "2091/2092"); e == nil {
		t.Fatal("cancelled delayed master accepted")
	}
	const runningMasterKey = "master_berjalan_uji_001"
	tx, e := db.BeginTx(ctx, nil)
	if e != nil {
		t.Fatal(e)
	}
	var lockedAccount uint64
	if e = tx.QueryRowContext(ctx, `SELECT id FROM akun WHERE id=1 FOR UPDATE`).Scan(&lockedAccount); e != nil {
		t.Fatal(e)
	}
	op := services.IdempotentOperation{AccountID: 1, Key: runningMasterKey, Kind: "tahun_ajaran.tambah", Payload: []byte(`"2092/2093"`)}
	if _, _, e = services.BeginIdempotentOperation(ctx, tx, op); e != nil {
		t.Fatal(e)
	}
	if e = services.CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"ok":true}`)); e != nil {
		t.Fatal(e)
	}
	closed := make(chan map[string]any, 1)
	closeErrors := make(chan error, 1)
	go func() {
		result, err := services.CloseMasterOperation(ctx, db, 1, runningMasterKey)
		closed <- result
		closeErrors <- err
	}()
	select {
	case <-closed:
		t.Fatal("master cancellation did not wait for running transaction")
	case <-time.After(150 * time.Millisecond):
	}
	if e = tx.Commit(); e != nil {
		t.Fatal(e)
	}
	if result, e := <-closed, <-closeErrors; e != nil || result["status"] != "selesai" {
		t.Fatalf("close running master: %#v %v", result, e)
	}
	if _, e := services.CloseMasterOperation(ctx, db, 0, cancelledMasterKey); e == nil {
		t.Fatal("invalid account closed master")
	}
	if _, e := db.ExecContext(ctx, `UPDATE akun SET aktif=FALSE WHERE id=2`); e != nil {
		t.Fatal(e)
	}
	if e := services.ActivateAcademicYear(ctx, db, 2, uint64(secondYearID), "aktif_tahun_kedua_1234"); !errors.Is(e, services.ErrGradeForbidden) {
		t.Fatalf("inactive admin replay: %v", e)
	}
	if _, e := db.ExecContext(ctx, `UPDATE akun SET aktif=TRUE WHERE id=2`); e != nil {
		t.Fatal(e)
	}
	if err = services.AddMasterClassOnce(ctx, db, 1, "tambah_kelas_uji_1234", "2026/2027", "9Z"); err != nil {
		t.Fatal(err)
	}
	if err = services.AddMasterClassOnce(ctx, db, 1, "tambah_kelas_uji_1234", "2026/2027", "9Z"); err != nil {
		t.Fatalf("class add replay: %v", err)
	}
	var oldClassID uint64
	if err = db.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode='9Z'").Scan(&oldClassID); err != nil {
		t.Fatal(err)
	}
	if err = services.DeleteMasterClassOnce(ctx, db, 1, "hapus_kelas_uji_12345", fmt.Sprint(oldClassID)); err != nil {
		t.Fatal(err)
	}
	if err = services.AddMasterClassOnce(ctx, db, 1, "tambah_kelas_baru_123", "2026/2027", "9Z"); err != nil {
		t.Fatal(err)
	}
	if err = services.DeleteMasterClassOnce(ctx, db, 1, "hapus_kelas_uji_12345", fmt.Sprint(oldClassID)); err != nil {
		t.Fatalf("class deletion replay: %v", err)
	}
	var classCount int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM master_kelas WHERE kode='9Z'").Scan(&classCount); err != nil || classCount != 1 {
		t.Fatalf("replay affected new class: %d %v", classCount, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM master_kelas WHERE kode='9Z'"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM tahun_ajaran WHERE nama='2028/2029'"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `DELETE FROM akun WHERE id IN (1,2)`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO master_kelas (kode) VALUES ('7A'),('7B'),('7C')"); err != nil {
		t.Fatal(err)
	}
	wali, err := services.SaveWaliAssignments(ctx, db, 0, "2026/2027", "GANJIL", []services.WaliAssignmentInput{{Rombel: "7A", Nama: "Wali Uji"}})
	if err != nil {
		t.Fatal(err)
	}
	input := services.StudentInput{NIS: "00001", NISN: "0000000001", Name: "Siswa Uji", Gender: "L", Class: "7A", Year: "2026/2027", Semester: "GANJIL"}
	if err = services.AddStudent(ctx, db, input); err != nil {
		t.Fatal(err)
	}
	if err = services.AddStudent(ctx, db, input); err == nil {
		t.Fatal("duplicate active membership accepted")
	}
	other := input
	other.Class = "7B"
	if err = services.AddStudent(ctx, db, other); err == nil {
		t.Fatal("student enrolled twice in one period")
	}
	var studentID, classID, periodID, guruID uint64
	if err = db.QueryRowContext(ctx, "SELECT k.siswa_id,k.rombel_id,k.periode_id FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id WHERE s.nis='00001'").Scan(&studentID, &classID, &periodID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode=?", wali[0].Kode).Scan(&guruID); err != nil {
		t.Fatal(err)
	}
	account := models.Account{GuruID: sql.NullInt64{Int64: int64(guruID), Valid: true}}
	otherAccount := models.Account{GuruID: sql.NullInt64{Int64: 999, Valid: true}}
	if err = services.SetLegerLock(ctx, db, otherAccount, periodID, classID, true); err == nil {
		t.Fatal("other teacher locked class")
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	secondPeriodInput := input
	secondPeriodInput.Semester = "GENAP"
	if err = services.AddStudent(ctx, db, secondPeriodInput); err != nil {
		t.Fatal(err)
	}
	var secondPeriod uint64
	if err = db.QueryRowContext(ctx, "SELECT id FROM periode_penilaian WHERE semester='GENAP'").Scan(&secondPeriod); err != nil {
		t.Fatal(err)
	}
	// A teacher's profile can contain assignments from several periods, while
	// the class list used by the portal must be scoped to the requested period.
	newYearResult, err := db.ExecContext(ctx, "INSERT INTO tahun_ajaran(nama) VALUES ('2030/2031')")
	if err != nil {
		t.Fatal(err)
	}
	newYear, err := newYearResult.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	newPeriodResult, err := db.ExecContext(ctx, "INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')", newYear)
	if err != nil {
		t.Fatal(err)
	}
	newPeriod, err := newPeriodResult.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	newClassResult, err := db.ExecContext(ctx, "INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7C')", newYear)
	if err != nil {
		t.Fatal(err)
	}
	newClass, err := newClassResult.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?)", newPeriod, newClass, guruID); err != nil {
		t.Fatal(err)
	}
	allAssignments, err := models.WaliAssignments(ctx, db, int64(guruID))
	if err != nil || len(allAssignments) != 2 || allAssignments[0].Kode != "7C" {
		t.Fatalf("profile assignments did not include newest period first: %+v %v", allAssignments, err)
	}
	oldClasses, err := models.ListClasses(ctx, db, account, periodID)
	if err != nil || len(oldClasses) != 1 || oldClasses[0].Kode != "7A" {
		t.Fatalf("old period wali class: %+v %v", oldClasses, err)
	}
	newClasses, err := models.ListClasses(ctx, db, account, uint64(newPeriod))
	if err != nil || len(newClasses) != 1 || newClasses[0].Kode != "7C" {
		t.Fatalf("new period wali class: %+v %v", newClasses, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM penugasan_wali WHERE periode_id=? AND rombel_id=?", newPeriod, newClass); err != nil {
		t.Fatal(err)
	}
	newClasses, err = models.ListClasses(ctx, db, account, uint64(newPeriod))
	if err != nil || len(newClasses) != 0 {
		t.Fatalf("ended assignment remained accessible: %+v %v", newClasses, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM rombel WHERE id=?", newClass); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM periode_penilaian WHERE id=?", newPeriod); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM tahun_ajaran WHERE id=?", newYear); err != nil {
		t.Fatal(err)
	}
	newParent := "Orang Tua Baru"
	newIdentity := services.StudentInput{Name: "Nama Baru", Gender: "L"}
	if err = services.EditStudent(ctx, db, models.Account{Admin: true}, studentID, classID, secondPeriod, models.Biodata{NamaOrangTua: &newParent}, &newIdentity); err != nil {
		t.Fatal(err)
	}
	oldRoster, err := models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(oldRoster) != 1 || oldRoster[0].Nama != "Nama Baru" || oldRoster[0].NamaOrangTua != newParent {
		t.Fatalf("locked period identity not corrected: %+v %v", oldRoster, err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	oldRoster, err = models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(oldRoster) != 1 || oldRoster[0].Nama != "Nama Baru" {
		t.Fatalf("repeated lock replaced snapshot: %+v %v", oldRoster, err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, false); err != nil {
		t.Fatal(err)
	}
	oldRoster, err = models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(oldRoster) != 1 || oldRoster[0].Nama != "Nama Baru" || oldRoster[0].NamaOrangTua != newParent {
		t.Fatalf("unlocked roster must reflect current identity: %+v %v", oldRoster, err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	oldIdentity := services.StudentInput{Name: input.Name, Gender: input.Gender}
	emptyParent := ""
	if err = services.EditStudent(ctx, db, models.Account{Admin: true}, studentID, classID, secondPeriod, models.Biodata{NamaOrangTua: &emptyParent}, &oldIdentity); err != nil {
		t.Fatal(err)
	}
	oldRoster, err = models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(oldRoster) != 1 || oldRoster[0].Nama != input.Name || oldRoster[0].NamaOrangTua != "" {
		t.Fatalf("locked snapshot did not follow identity correction: %+v %v", oldRoster, err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, false); err != nil {
		t.Fatal(err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM identitas_siswa_terkunci WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID); err != nil {
		t.Fatal(err)
	}
	if roster, e := models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID); e == nil || roster != nil {
		t.Fatalf("missing locked identity returned current identity: %+v %v", roster, e)
	}
	missingCorrection := "Tidak Boleh Disimpan"
	if e := services.EditStudent(ctx, db, models.Account{Admin: true}, studentID, classID, periodID, models.Biodata{TempatLahir: &missingCorrection}, nil); e == nil || !strings.Contains(e.Error(), "Salinan identitas") {
		t.Fatalf("missing locked identity allowed correction: %v", e)
	}
	var currentBirthplace sql.NullString
	if err = db.QueryRowContext(ctx, "SELECT tempat_lahir FROM siswa WHERE id=?", studentID).Scan(&currentBirthplace); err != nil || currentBirthplace.String == missingCorrection {
		t.Fatalf("failed correction changed biodata: %+v %v", currentBirthplace, err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO identitas_siswa_terkunci (periode_id,rombel_id,siswa_id,nis,nisn,nama,lp,keterangan,tempat_lahir,tanggal_lahir,nama_orang_tua)
		SELECT k.periode_id,k.rombel_id,k.siswa_id,s.nis,s.nisn,s.nama,s.lp,s.keterangan,s.tempat_lahir,s.tanggal_lahir,s.nama_orang_tua
		FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id WHERE k.periode_id=? AND k.rombel_id=? AND k.siswa_id=?`, periodID, classID, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM keanggotaan_rombel WHERE periode_id=? AND siswa_id=?", secondPeriod, studentID); err != nil {
		t.Fatal(err)
	}
	lockedStudent := services.StudentInput{NIS: "00111", Name: "Siswa Terkunci", Gender: "L", Class: "7A", Year: "2026/2027", Semester: "GANJIL"}
	if err = services.AddStudent(ctx, db, lockedStudent); err == nil {
		t.Fatal("added student to locked class")
	}
	if ok, err := services.EndStudentMembership(ctx, db, studentID, classID, periodID); err == nil || ok {
		t.Fatal("ended membership in locked class")
	}
	if err = services.EditStudent(ctx, db, models.Account{Admin: true}, studentID, classID, periodID, models.Biodata{}, &services.StudentInput{Name: input.Name, Gender: "L"}); err != nil {
		t.Fatalf("edit identity in locked class: %v", err)
	}
	lockedPlace := "Kota Uji"
	lockedBiodata := models.Biodata{TempatLahir: &lockedPlace}
	if err = services.EditStudent(ctx, db, account, studentID, classID, periodID, lockedBiodata, nil); err != nil {
		t.Fatalf("edit biodata in locked class: %v", err)
	}
	if err = services.SaveBiodata(ctx, db, account, studentID, classID, periodID, lockedBiodata); err != nil {
		t.Fatalf("save biodata in locked class: %v", err)
	}
	if _, err = services.ImportBiodata(ctx, db, models.Account{Admin: true}, periodID, []services.BiodataRow{{NIS: "00001", Rombel: "7A", Biodata: lockedBiodata}}); err != nil {
		t.Fatalf("import biodata in locked class: %v", err)
	}
	// Two open edit dialogs based on the same biodata must not silently overwrite one another.
	editResults := make(chan error, 2)
	for _, value := range []string{"Kota Pertama", "Kota Kedua"} {
		go func(place string) {
			editResults <- services.EditStudentIfUnchanged(ctx, db, account, studentID, classID, periodID, models.Biodata{TempatLahir: &place}, nil, services.StudentEditExpectation{Biodata: models.Biodata{TempatLahir: &lockedPlace}})
		}(value)
	}
	firstEdit, secondEdit := <-editResults, <-editResults
	if !((firstEdit == nil && errors.Is(secondEdit, services.ErrStudentEditConflict)) || (secondEdit == nil && errors.Is(firstEdit, services.ErrStudentEditConflict))) {
		t.Fatalf("concurrent edits: %v / %v", firstEdit, secondEdit)
	}
	var savedPlace, snapshotPlace string
	if err = db.QueryRowContext(ctx, `SELECT s.tempat_lahir,i.tempat_lahir FROM siswa s JOIN identitas_siswa_terkunci i ON i.siswa_id=s.id AND i.periode_id=? AND i.rombel_id=? WHERE s.id=?`, periodID, classID, studentID).Scan(&savedPlace, &snapshotPlace); err != nil || savedPlace != snapshotPlace {
		t.Fatalf("snapshot mismatch: %q %q %v", savedPlace, snapshotPlace, err)
	}
	if err = services.SaveBiodata(ctx, db, account, studentID, classID, periodID, lockedBiodata); err != nil {
		t.Fatal(err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, false); err != nil {
		t.Fatal(err)
	}
	place := "Banyuwangi"
	biodata := models.Biodata{TempatLahir: &place}
	if err = services.EditStudent(ctx, db, otherAccount, studentID, classID, periodID, biodata, nil); err != sql.ErrNoRows {
		t.Fatalf("other wali access: %v", err)
	}
	if err = services.EditStudent(ctx, db, account, studentID, classID, periodID, biodata, nil); err != nil {
		t.Fatal(err)
	}
	rows, err := models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(rows) != 1 || rows[0].NIS != "00001" || rows[0].TempatLahir != place {
		t.Fatalf("roster: %+v %v", rows, err)
	}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", []services.MapelInput{{Code: "mapel-uji", Name: "Guru Mapel Uji", Class: "7A", Subject: "ipa"}}, "", ""); err != nil {
		t.Fatal(err)
	}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", []services.MapelInput{{Code: "mapel-uji", Name: "Guru Mapel Uji", Class: "7A", Subject: "tidak-ada"}}, "", ""); err == nil {
		t.Fatal("unknown catalog subject accepted")
	}
	var mapelID int64
	if err = db.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode='mapel-uji'").Scan(&mapelID); err != nil {
		t.Fatal(err)
	}
	mapelAccount := models.Account{GuruID: sql.NullInt64{Int64: mapelID, Valid: true}}
	mapelRoster, err := models.Roster(ctx, db, mapelAccount, classID, periodID)
	if err != nil || len(mapelRoster) != 1 || mapelRoster[0].NIS != "00001" || mapelRoster[0].TempatLahir != "" || mapelRoster[0].NISN != nil {
		t.Fatalf("teacher roster scope: %+v %v", mapelRoster, err)
	}
	var assignmentID uint64
	if err = db.QueryRowContext(ctx, "SELECT id FROM penugasan_guru_mapel WHERE guru_id=? AND periode_id=? AND rombel_id=? AND mapel_kode='ipa'", mapelID, periodID, classID).Scan(&assignmentID); err != nil {
		t.Fatal(err)
	}
	duplicate := []services.MapelInput{{Code: wali[0].Kode, Name: "Wali Uji", TeacherCode: wali[0].Kode, Class: "7A", Subject: "ipa"}}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", duplicate, "", ""); err == nil {
		t.Fatal("duplicate subject/class/period accepted")
	}
	duplicate[0].Class = "7B"
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", duplicate, "", ""); err != nil {
		t.Fatalf("same subject in another class rejected: %v", err)
	}
	// Simulate duplicate assignments that existed before this validation.
	if _, err = db.ExecContext(ctx, "INSERT INTO penugasan_guru_mapel (periode_id,guru_id,rombel_id,mapel_kode) VALUES (?,?,?,'ipa')", periodID, guruID, classID); err != nil {
		t.Fatal(err)
	}
	if _, err = services.SubmitGradeDraft(ctx, db, mapelAccount, assignmentID); err == nil || !strings.Contains(err.Error(), "penugasan ganda") {
		t.Fatalf("legacy duplicate submission was not rejected: %v", err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM penugasan_guru_mapel WHERE periode_id=? AND rombel_id=? AND guru_id=? AND mapel_kode='ipa'", periodID, classID, guruID); err != nil {
		t.Fatal(err)
	}
	zero, fifty := 0.0, 50.0
	grade := services.GradeLine{StudentID: studentID, STS: &zero, UH1: &fifty}
	if _, err = services.SaveGradeDraft(ctx, db, otherAccount, assignmentID, []services.GradeLine{grade}); !errors.Is(err, services.ErrGradeForbidden) {
		t.Fatalf("other teacher draft: %v", err)
	}
	revision, err := services.SaveGradeDraft(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade})
	if err != nil || revision != 1 {
		t.Fatalf("save draft: %d %v", revision, err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'mapel-nilai-uji','Guru Uji',FALSE,?,?) ON DUPLICATE KEY UPDATE guru_id=VALUES(guru_id)`, mapelID, make([]byte, 16), make([]byte, 32)); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, `SELECT id FROM akun WHERE guru_id=?`, mapelID).Scan(&mapelAccount.ID); err != nil {
		t.Fatal(err)
	}
	const draftKey = "draft-nilai-uji-001"
	if saved, e := services.SaveGradeDraftOnce(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 1, draftKey); e != nil || saved != 1 {
		t.Fatalf("idempotent grade save: %d %v", saved, e)
	}
	if saved, e := services.SaveGradeDraftOnce(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 1, draftKey); e != nil || saved != 1 {
		t.Fatalf("grade save replay: %d %v", saved, e)
	}
	if _, e := services.SaveGradeDraftOnce(ctx, db, mapelAccount, assignmentID, []services.GradeLine{{StudentID: studentID, STS: &fifty}}, 1, draftKey); !errors.Is(e, services.ErrOperationMismatch) {
		t.Fatalf("changed payload accepted: %v", e)
	}
	if kind, _, e := services.ReadGradeOperation(ctx, db, mapelAccount, assignmentID, draftKey); e != nil || kind != "nilai.draft" {
		t.Fatalf("read grade operation: %s %v", kind, e)
	}
	var concurrent sync.WaitGroup
	startGrade := make(chan struct{})
	gradeErrors := make(chan error, 2)
	for i := 0; i < 2; i++ {
		concurrent.Add(1)
		go func() {
			defer concurrent.Done()
			<-startGrade
			_, e := services.SaveGradeDraftOnce(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 1, "draft-bersamaan-001")
			gradeErrors <- e
		}()
	}
	close(startGrade)
	concurrent.Wait()
	close(gradeErrors)
	for e := range gradeErrors {
		if e != nil {
			t.Fatalf("concurrent grade save: %v", e)
		}
	}
	if _, err = db.ExecContext(ctx, `UPDATE penugasan_guru_mapel SET aktif=FALSE WHERE id=?`, assignmentID); err != nil {
		t.Fatal(err)
	}
	if _, _, e := services.ReadGradeOperation(ctx, db, mapelAccount, assignmentID, draftKey); !errors.Is(e, services.ErrGradeForbidden) {
		t.Fatalf("revoked grade status: %v", e)
	}
	if _, e := services.SaveGradeDraftOnce(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 1, draftKey); !errors.Is(e, services.ErrGradeForbidden) {
		t.Fatalf("revoked grade replay: %v", e)
	}
	if closed, e := services.CloseGradeOperation(ctx, db, mapelAccount, assignmentID, draftKey); e != nil || closed["status"] != "ditutup" {
		t.Fatalf("close revoked grade: %+v %v", closed, e)
	}
	if _, err = db.ExecContext(ctx, `UPDATE penugasan_guru_mapel SET aktif=TRUE WHERE id=?`, assignmentID); err != nil {
		t.Fatal(err)
	}
	const canceledGrade = "draft-dibatalkan-001"
	for i := 0; i < 2; i++ {
		if closed, e := services.CloseGradeOperation(ctx, db, mapelAccount, assignmentID, canceledGrade); e != nil || closed["status"] != "dibatalkan" {
			t.Fatalf("close pending grade: %+v %v", closed, e)
		}
	}
	if _, e := services.SaveGradeDraftOnce(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 1, canceledGrade); !errors.Is(e, services.ErrOperationMismatch) {
		t.Fatalf("late grade write accepted: %v", e)
	}
	// Hold an operation row open to verify closing waits for its transaction.
	writing, e := db.BeginTx(ctx, nil)
	if e != nil {
		t.Fatal(e)
	}
	defer writing.Rollback()
	gradeOp := services.IdempotentOperation{AccountID: mapelAccount.ID, Key: "draft-proses-berjalan-001", Kind: "nilai.draft", Payload: []byte(`{"uji":true}`)}
	if _, replay, e := services.BeginIdempotentOperation(ctx, writing, gradeOp); e != nil || replay {
		t.Fatalf("reserve grade operation: %v %v", replay, e)
	}
	type closeOutcome struct {
		result map[string]any
		err    error
	}
	closeResult := make(chan closeOutcome, 1)
	go func() {
		result, err := services.CloseGradeOperation(ctx, db, mapelAccount, assignmentID, gradeOp.Key)
		closeResult <- closeOutcome{result, err}
	}()
	select {
	case result := <-closeResult:
		t.Fatalf("close returned before commit: %+v", result)
	case <-time.After(150 * time.Millisecond):
	}
	raw, e := json.Marshal(map[string]uint64{"penugasan_id": assignmentID, "revisi": 1})
	if e != nil {
		t.Fatal(e)
	}
	if e = services.CompleteIdempotentOperation(ctx, writing, gradeOp, raw); e != nil {
		t.Fatal(e)
	}
	if e = writing.Commit(); e != nil {
		t.Fatal(e)
	}
	select {
	case result := <-closeResult:
		if result.err != nil || result.result["status"] != "selesai" {
			t.Fatalf("close after commit: %+v", result)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("close did not complete after commit")
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM nilai_leger WHERE siswa_id=?", studentID).Scan(&n); err != nil || n != 0 {
		t.Fatal("draft changed ledger")
	}
	type sendOutcome struct {
		result services.SubmissionResult
		err    error
	}
	concurrentSend := make(chan sendOutcome, 2)
	sendStart := make(chan struct{})
	for i := 0; i < 2; i++ {
		go func() {
			<-sendStart
			result, e := services.SubmitGradeDraftOnce(ctx, db, mapelAccount, assignmentID, 1, "kirim-bersamaan-001")
			concurrentSend <- sendOutcome{result, e}
		}()
	}
	close(sendStart)
	sendA, sendB := <-concurrentSend, <-concurrentSend
	if sendA.err != nil || sendB.err != nil || sendA.result.ID == 0 || sendA.result.ID != sendB.result.ID {
		t.Fatalf("concurrent submission: %+v %+v", sendA, sendB)
	}
	submission := sendA.result
	const submitKey = "kirim-nilai-uji-001"
	firstSend, e := services.SubmitGradeDraftOnce(ctx, db, mapelAccount, assignmentID, 1, submitKey)
	if e != nil || firstSend.ID != submission.ID || !firstSend.Existing {
		t.Fatalf("record existing submission: %+v %v", firstSend, e)
	}
	secondSend, e := services.SubmitGradeDraftOnce(ctx, db, mapelAccount, assignmentID, 1, submitKey)
	if e != nil || secondSend.ID != firstSend.ID {
		t.Fatalf("submission replay: %+v %v", secondSend, e)
	}
	var average float64
	if err = db.QueryRowContext(ctx, "SELECT nilai FROM nilai_leger WHERE siswa_id=? AND mapel_kode='ipa'", studentID).Scan(&average); err != nil || average != 25 {
		t.Fatalf("average zero: %v %v", average, err)
	}
	editRows := []services.MapelInput{{Code: "mapel-uji", TeacherCode: "mapel-uji", Name: "Guru Mapel Uji", Class: "7A", Subject: "ipa"}, {Code: "mapel-uji", TeacherCode: "mapel-uji", Name: "Guru Mapel Uji", Class: "7C", Subject: "ipa"}}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", editRows, "mapel-uji", "ipa"); err != nil {
		t.Fatalf("edit assignment with grade history: %v", err)
	}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", editRows[:1], "mapel-uji", "ipa"); err != nil {
		t.Fatalf("remove class preserving grade history: %v", err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM setoran_nilai WHERE penugasan_id=?", assignmentID).Scan(&n); err != nil || n != 1 {
		t.Fatal("editing assignment lost submission history")
	}
	if revision, err = services.SaveGradeDraft(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}); err != nil || revision != 1 {
		t.Fatalf("unchanged draft revision: %d %v", revision, err)
	}
	if _, err = services.SaveGradeDraft(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 0); err == nil {
		t.Fatal("stale revision accepted")
	}
	if _, err = services.SubmitGradeDraft(ctx, db, mapelAccount, assignmentID, 0); err == nil {
		t.Fatal("stale submission accepted")
	}
	invalidScore := 101.0
	if _, err = services.SaveGradeDraft(ctx, db, mapelAccount, assignmentID, []services.GradeLine{{StudentID: studentID, STS: &invalidScore}}, 1); err == nil {
		t.Fatal("out of range grade accepted")
	}
	repeated, err := services.SubmitGradeDraft(ctx, db, mapelAccount, assignmentID)
	if err != nil || !repeated.Existing || repeated.ID != submission.ID {
		t.Fatalf("idempotent submit: %+v %v", repeated, err)
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveGradeDraft(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}); err == nil {
		t.Fatal("locked draft saved")
	}
	if _, err = services.SubmitGradeDraft(ctx, db, mapelAccount, assignmentID); err == nil {
		t.Fatal("locked submission accepted")
	}
	if err = services.CorrectLedger(ctx, db, models.Account{Admin: true}, periodID, classID, services.LedgerCorrection{StudentID: studentID, Subject: "ipa", Score: &fifty}); err == nil {
		t.Fatal("locked correction accepted")
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, false); err != nil {
		t.Fatal(err)
	}
	// A concurrent lock and submission must serialize on the same rombel row.
	var race sync.WaitGroup
	start := make(chan struct{})
	var lockErr, submitErr error
	race.Add(2)
	go func() {
		defer race.Done()
		<-start
		lockErr = services.SetLegerLock(ctx, db, account, periodID, classID, true)
	}()
	go func() {
		defer race.Done()
		<-start
		_, submitErr = services.SubmitGradeDraft(ctx, db, mapelAccount, assignmentID, 1)
	}()
	close(start)
	race.Wait()
	if lockErr != nil {
		t.Fatalf("concurrent lock: %v", lockErr)
	}
	if submitErr != nil && !strings.Contains(submitErr.Error(), "terkunci") {
		t.Fatalf("concurrent submission: %v", submitErr)
	}
	if _, err = services.SubmitGradeDraft(ctx, db, mapelAccount, assignmentID, 1); err == nil {
		t.Fatal("submission accepted after concurrent lock")
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, false); err != nil {
		t.Fatal(err)
	}
	changed := "Tidak boleh tersimpan"
	bad := []services.BiodataRow{{Row: 1, NIS: "00001", Rombel: "7A", Biodata: models.Biodata{TempatLahir: &changed}}, {Row: 2, NIS: "tidak-ada", Rombel: "7A", Biodata: models.Biodata{TempatLahir: &place}}}
	if _, err = services.ImportBiodata(ctx, db, models.Account{Admin: true}, periodID, bad); err == nil {
		t.Fatal("bad batch accepted")
	}
	var actual string
	if err = db.QueryRowContext(ctx, "SELECT tempat_lahir FROM siswa WHERE id=?", studentID).Scan(&actual); err != nil || actual != place {
		t.Fatalf("invalid batch changed biodata: %q %v", actual, err)
	}
	ok, err := services.EndStudentMembership(ctx, db, studentID, classID, periodID)
	if err != nil || !ok {
		t.Fatal("end membership", err)
	}
	rows, err = models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(rows) != 0 {
		t.Fatalf("ended roster: %+v %v", rows, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM keanggotaan_rombel WHERE siswa_id=? AND aktif=FALSE", studentID).Scan(&n); err != nil || n != 1 {
		t.Fatal("membership history lost")
	}
	if err = services.EditStudent(ctx, db, account, studentID, classID, periodID, biodata, nil); err != sql.ErrNoRows {
		t.Fatal("ended member editable")
	}
	if err = services.AddStudent(ctx, db, input); err != nil {
		t.Fatalf("reactivation: %v", err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM riwayat_keanggotaan WHERE siswa_id=? AND diakhiri_pada IS NOT NULL AND diaktifkan_pada IS NOT NULL", studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("history after reactivation: %d %v", n, err)
	}
	if _, err = services.SaveReportSupport(ctx, db, account, periodID, classID, studentID, json.RawMessage(`{"absensi":{"sakit":0,"izin":null,"alpa":2},"catatanWali":"Riwayat Uji"}`), 0); err != nil {
		t.Fatalf("save support before transfer: %v", err)
	}
	var supportJSON string
	if err = db.QueryRowContext(ctx, "SELECT data_json FROM data_pendukung_raport WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID).Scan(&supportJSON); err != nil {
		t.Fatalf("read support: %v", err)
	}
	var support struct {
		Attendance struct {
			Sick       *int `json:"sakit"`
			Permission *int `json:"izin"`
			Absent     *int `json:"alpa"`
		} `json:"absensi"`
	}
	if err = json.Unmarshal([]byte(supportJSON), &support); err != nil || support.Attendance.Sick == nil || *support.Attendance.Sick != 0 || support.Attendance.Permission != nil || support.Attendance.Absent == nil || *support.Attendance.Absent != 2 {
		t.Fatalf("saved support must distinguish null and zero: %s (%v)", supportJSON, err)
	}
	if ok, err = services.EndStudentMembership(ctx, db, studentID, classID, periodID); err != nil || !ok {
		t.Fatalf("end before transfer: %v", err)
	}
	transfer := input
	transfer.Class = "7B"
	if err = services.AddStudent(ctx, db, transfer); err != nil {
		t.Fatalf("transfer to 7B: %v", err)
	}
	var classB uint64
	if err = db.QueryRowContext(ctx, "SELECT rombel_id FROM keanggotaan_rombel WHERE periode_id=? AND siswa_id=? AND aktif=TRUE", periodID, studentID).Scan(&classB); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("transfer lost prior class grades: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classB, studentID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("transfer copied grades without review: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM data_pendukung_raport WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("transfer lost prior class support: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM data_pendukung_raport WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classB, studentID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("transfer copied support without review: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM draft_nilai WHERE penugasan_id=? AND siswa_id=?", assignmentID, studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("transfer lost draft history: %d %v", n, err)
	}
	if _, err = services.SaveGradeDraft(ctx, db, mapelAccount, assignmentID, []services.GradeLine{grade}, 1); err == nil {
		t.Fatal("prior class teacher edited transferred student's draft")
	}
	if ok, err = services.EndStudentMembership(ctx, db, studentID, classB, periodID); err != nil || !ok {
		t.Fatalf("end transfer: %v", err)
	}
	if err = services.AddStudent(ctx, db, input); err != nil {
		t.Fatalf("return to prior class: %v", err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM data_pendukung_raport d JOIN keanggotaan_rombel k ON k.periode_id=d.periode_id AND k.rombel_id=d.rombel_id AND k.siswa_id=d.siswa_id WHERE k.aktif=TRUE AND d.periode_id=? AND d.rombel_id=? AND d.siswa_id=?", periodID, classID, studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("support unavailable after return: %d %v", n, err)
	}
	var returnedSupport string
	if err = db.QueryRowContext(ctx, "SELECT data_json FROM data_pendukung_raport WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID).Scan(&returnedSupport); err != nil || returnedSupport != supportJSON {
		t.Fatalf("support changed after return: %s %v", returnedSupport, err)
	}
	var returnedScore, returnedSTS, returnedUH1 float64
	if err = db.QueryRowContext(ctx, "SELECT nilai FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode='ipa'", periodID, classID, studentID).Scan(&returnedScore); err != nil || returnedScore != 25 {
		t.Fatalf("ledger score changed after return: %v %v", returnedScore, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT sts,uh1 FROM draft_nilai WHERE penugasan_id=? AND siswa_id=?", assignmentID, studentID).Scan(&returnedSTS, &returnedUH1); err != nil || returnedSTS != 0 || returnedUH1 != 50 {
		t.Fatalf("draft changed after return: sts=%v uh1=%v err=%v", returnedSTS, returnedUH1, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM keanggotaan_rombel WHERE periode_id=? AND siswa_id=? AND aktif=TRUE", periodID, studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("return did not leave exactly one active membership: %d %v", n, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM data_pendukung_raport WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err = seed.Superuser(ctx, db, "Admin Uji", "admin-uji", "SandiUji123"); err != nil {
		t.Fatal(err)
	}
	adminToken, _, err := services.Login(ctx, db, "admin-uji", "SandiUji123")
	if err != nil {
		t.Fatal(err)
	}
	waliToken, _, err := services.Login(ctx, db, wali[0].Username, wali[0].Password)
	if err != nil {
		t.Fatal(err)
	}
	var mapelUsername string
	var mapelEncrypted []byte
	if err = db.QueryRowContext(ctx, "SELECT username,password_guru_terenkripsi FROM akun WHERE guru_id=?", mapelID).Scan(&mapelUsername, &mapelEncrypted); err != nil {
		t.Fatal(err)
	}
	mapelPassword, err := helper.DecryptTeacherPassword("mapel-uji", mapelEncrypted)
	if err != nil {
		t.Fatal(err)
	}
	mapelToken, _, err := services.Login(ctx, db, mapelUsername, mapelPassword)
	if err != nil {
		t.Fatal(err)
	}
	handler := routes.New(db, false)
	operationCounter := 0
	call := func(method, path, token, body string) int {
		req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		if strings.HasPrefix(path, "/api/v1/siswa") && !strings.HasPrefix(path, "/api/v1/siswa/impor") && (method == http.MethodPost || method == http.MethodPatch || method == http.MethodDelete) {
			operationCounter++
			req.Header.Set("Idempotency-Key", fmt.Sprintf("student-http-uji-%08d", operationCounter))
		}
		if token != "" {
			req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		return res.Code
	}
	callKey := func(method, path, token, body, key string) int {
		req := httptest.NewRequest(method, path, bytes.NewBufferString(body))
		if body != "" {
			req.Header.Set("Content-Type", "application/json")
		}
		req.Header.Set("Idempotency-Key", key)
		if token != "" {
			req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		return res.Code
	}
	for _, token := range []string{adminToken, waliToken} {
		if got := call(http.MethodGet, "/api/v1/kapabilitas-operasi-siswa", token, ""); got != http.StatusOK {
			t.Fatalf("student capability: %d", got)
		}
	}
	if got := call(http.MethodGet, "/api/v1/kapabilitas-operasi-siswa", "", ""); got != http.StatusUnauthorized {
		t.Fatalf("anonymous student capability: %d", got)
	}
	statusKey := "status_master_uji_12345"
	createMaster := httptest.NewRequest(http.MethodPost, "/api/v1/master-kelas", strings.NewReader(`{"tahun_ajaran":"2026/2027","kode":"9Y"}`))
	createMaster.Header.Set("Content-Type", "application/json")
	createMaster.Header.Set("Idempotency-Key", statusKey)
	createMaster.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: adminToken})
	createMasterResult := httptest.NewRecorder()
	handler.ServeHTTP(createMasterResult, createMaster)
	if createMasterResult.Code != http.StatusOK {
		t.Fatalf("create master for status: %d %s", createMasterResult.Code, createMasterResult.Body.String())
	}
	statusPath := "/api/v1/admin/operasi/" + statusKey
	opStatusRequest := httptest.NewRequest(http.MethodGet, statusPath, nil)
	opStatusRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: adminToken})
	statusResult := httptest.NewRecorder()
	handler.ServeHTTP(statusResult, opStatusRequest)
	if statusResult.Code != http.StatusOK || !strings.Contains(statusResult.Body.String(), `"status":"selesai"`) {
		t.Fatalf("read committed operation: %d %s", statusResult.Code, statusResult.Body.String())
	}
	closeMasterPath := "/api/v1/admin/operasi-master/" + statusKey + "/tutup"
	if got := call(http.MethodPost, closeMasterPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("wali closed master operation: %d", got)
	}
	if got := call(http.MethodPost, closeMasterPath, "", ""); got != http.StatusUnauthorized {
		t.Fatalf("anonymous closed master operation: %d", got)
	}
	if got := call(http.MethodPost, closeMasterPath, adminToken, ""); got != http.StatusOK {
		t.Fatalf("admin closed committed master operation: %d", got)
	}
	if got := call(http.MethodGet, statusPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("wali read admin operation: %d", got)
	}
	if got := call(http.MethodGet, "/api/v1/admin/operasi/proses_tidak_ada_123", adminToken, ""); got != http.StatusNotFound {
		t.Fatalf("unknown operation: %d", got)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM master_kelas WHERE kode='9Y'"); err != nil {
		t.Fatal(err)
	}
	var usedMasterClass uint64
	if err = db.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode='7A'").Scan(&usedMasterClass); err != nil {
		t.Fatal(err)
	}
	masterDeletePath := fmt.Sprintf("/api/v1/master-kelas/%d", usedMasterClass)
	for _, test := range []struct {
		token  string
		status int
	}{{"", http.StatusUnauthorized}, {waliToken, http.StatusForbidden}, {mapelToken, http.StatusForbidden}, {adminToken, http.StatusConflict}} {
		req := httptest.NewRequest(http.MethodDelete, masterDeletePath, nil)
		req.Header.Set("Idempotency-Key", "uji_hapus_terpakai_123")
		if test.token != "" {
			req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: test.token})
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != test.status {
			t.Fatalf("used master class deletion status=%d want=%d", res.Code, test.status)
		}
	}
	for _, test := range []struct{ method, path, body string }{
		{http.MethodPost, "/api/v1/master-kelas", `{"tahun_ajaran":"2026/2027","kode":"9Z"}`},
		{http.MethodPost, "/api/v1/tahun-ajaran", `{"nama":"2040/2041"}`},
		{http.MethodPut, fmt.Sprintf("/api/v1/tahun-ajaran/%d/aktif", firstYear), ""},
	} {
		if got := call(test.method, test.path, adminToken, test.body); got != http.StatusPreconditionRequired {
			t.Fatalf("master requires key %s %s: %d", test.method, test.path, got)
		}
		for _, token := range []string{waliToken, mapelToken} {
			if got := call(test.method, test.path, token, test.body); got != http.StatusForbidden {
				t.Fatalf("master permission %s %s: %d", test.method, test.path, got)
			}
		}
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM identitas_siswa_terkunci WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID); err != nil {
		t.Fatal(err)
	}
	rosterPath := fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", classID, periodID)
	for _, token := range []string{adminToken, waliToken, mapelToken} {
		req := httptest.NewRequest(http.MethodGet, rosterPath, nil)
		req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		if res.Code != http.StatusInternalServerError || strings.Contains(res.Body.String(), "Siswa Uji") {
			t.Fatalf("missing locked identity returned a roster: %d %s", res.Code, res.Body.String())
		}
	}
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, false); err != nil {
		t.Fatal(err)
	}
	activityPath := "/api/v1/me/aktivitas"
	if got := call(http.MethodGet, activityPath, "", ""); got != http.StatusUnauthorized {
		t.Fatalf("anonymous activity: %d", got)
	}
	if got := call(http.MethodGet, activityPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("teacher activity: %d", got)
	}
	if got := call(http.MethodPut, "/api/v1/me/password", adminToken, `{"password_saat_ini":"SandiUji123","password_baru":"SandiBaru123"}`); got != http.StatusNoContent {
		t.Fatalf("admin password change: %d", got)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO riwayat_pemulihan_akun (akun_id,metode,waktu) SELECT id,'terminal',UTC_TIMESTAMP() FROM akun WHERE username='admin-uji'`); err != nil {
		t.Fatal(err)
	}
	activityRequest := httptest.NewRequest(http.MethodGet, activityPath, nil)
	activityRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: adminToken})
	activityResponse := httptest.NewRecorder()
	handler.ServeHTTP(activityResponse, activityRequest)
	if activityResponse.Code != http.StatusOK || !strings.Contains(activityResponse.Body.String(), `"masuk"`) || !strings.Contains(activityResponse.Body.String(), `"ubah_sandi"`) || !strings.Contains(activityResponse.Body.String(), `"pemulihan_terminal"`) || strings.Contains(activityResponse.Body.String(), "SandiBaru123") {
		t.Fatalf("activity contents/status: %d %s", activityResponse.Code, activityResponse.Body.String())
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO akun (username,nama,is_admin,aktif,salt,password_hash) SELECT 'admin-lain','Admin Lain',TRUE,TRUE,salt,password_hash FROM akun WHERE username='admin-uji'`); err != nil {
		t.Fatal(err)
	}
	otherAdminToken, _, err := services.Login(ctx, db, "admin-lain", "SandiBaru123")
	if err != nil {
		t.Fatal(err)
	}
	if got := call(http.MethodGet, statusPath, otherAdminToken, ""); got != http.StatusNotFound {
		t.Fatalf("other admin read operation belonging to another account: %d", got)
	}
	otherActivityRequest := httptest.NewRequest(http.MethodGet, activityPath, nil)
	otherActivityRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: otherAdminToken})
	otherActivity := httptest.NewRecorder()
	handler.ServeHTTP(otherActivity, otherActivityRequest)
	if otherActivity.Code != http.StatusOK || strings.Contains(otherActivity.Body.String(), `"ubah_sandi"`) || strings.Contains(otherActivity.Body.String(), `"pemulihan_terminal"`) {
		t.Fatalf("activity leaked across admins: %d %s", otherActivity.Code, otherActivity.Body.String())
	}
	if _, err = db.ExecContext(ctx, `UPDATE pengaturan_raport SET data_json='{"namaMadrasah":"Data Lama"}' WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	legacy, err := services.ReadReportSettings(ctx, db)
	if err != nil || legacy.Data["namaMadrasah"] != "Data Lama" {
		t.Fatalf("legacy report settings: %+v %v", legacy, err)
	}
	reportBody := `{"revision":0,"data":{"namaMadrasah":"Madrasah Uji","semester":"GANJIL","logoKop":"data:image/png;base64,iVBORw0KGgoAAAAA"}}`
	if got := call(http.MethodPut, "/api/v1/pengaturan-raport", waliToken, reportBody); got != http.StatusForbidden {
		t.Fatalf("wali changed school settings: %d", got)
	}
	if got := call(http.MethodPut, "/api/v1/pengaturan-raport", adminToken, reportBody); got != http.StatusOK {
		t.Fatalf("admin report settings: %d", got)
	}
	sharedPath := "/api/v1/admin/aktivitas-aplikasi"
	if got := call(http.MethodGet, sharedPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("teacher shared activity: %d", got)
	}
	sharedRequest := httptest.NewRequest(http.MethodGet, sharedPath, nil)
	sharedRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: otherAdminToken})
	sharedResponse := httptest.NewRecorder()
	handler.ServeHTTP(sharedResponse, sharedRequest)
	sharedBody := sharedResponse.Body.String()
	if sharedResponse.Code != http.StatusOK || !strings.Contains(sharedBody, "PUT /api/v1/pengaturan-raport") || strings.Contains(sharedBody, "/me/password") || strings.Contains(sharedBody, "SandiBaru123") || strings.Contains(sharedBody, "Madrasah Uji") {
		t.Fatalf("shared activity contents/status: %d %s", sharedResponse.Code, sharedBody)
	}
	if got := call(http.MethodPut, "/api/v1/pengaturan-raport", adminToken, reportBody); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale report settings: %d", got)
	}
	settings, err := services.ReadReportSettings(ctx, db)
	if err != nil || settings.Data["namaMadrasah"] != "Madrasah Uji" || settings.Revision != 1 {
		t.Fatalf("report settings roundtrip: %+v %v", settings, err)
	}
	waliSettingsPath := fmt.Sprintf("/api/v1/rombel/%d/pengaturan-raport?periode_id=%d", classID, periodID)
	waliSettingsBody := `{"revision":0,"nipy":"123","signature":"data:image/png;base64,iVBORw0KGgoAAAAA"}`
	if got := call(http.MethodPut, waliSettingsPath, mapelToken, waliSettingsBody); got != http.StatusForbidden {
		t.Fatalf("other teacher changed wali signature: %d", got)
	}
	if got := call(http.MethodPut, waliSettingsPath, waliToken, waliSettingsBody); got != http.StatusOK {
		t.Fatalf("wali signature: %d", got)
	}
	if got := call(http.MethodPut, waliSettingsPath, waliToken, waliSettingsBody); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale wali signature: %d", got)
	}
	waliSettings, err := services.ReadWaliReportSettings(ctx, db, periodID, true, sql.NullInt64{})
	if err != nil || len(waliSettings) != 1 || waliSettings[0].NIPY != "123" || waliSettings[0].Revision != 1 {
		t.Fatalf("admin reads wali settings: %+v %v", waliSettings, err)
	}
	if _, err = db.ExecContext(ctx, "UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?", mapelID, periodID, classID); err != nil {
		t.Fatal(err)
	}
	changedWali, err := services.ReadWaliReportSettings(ctx, db, periodID, true, sql.NullInt64{})
	if err != nil || len(changedWali) != 1 || changedWali[0].NIPY != "" || changedWali[0].Signature != "" {
		t.Fatalf("signature leaked to replacement wali: %+v %v", changedWali, err)
	}
	if _, err = db.ExecContext(ctx, "UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?", guruID, periodID, classID); err != nil {
		t.Fatal(err)
	}
	imageData := image.NewRGBA(image.Rect(0, 0, 480, 480))
	if _, err = rand.Read(imageData.Pix); err != nil {
		t.Fatal(err)
	}
	var pngBytes bytes.Buffer
	if err = png.Encode(&pngBytes, imageData); err != nil {
		t.Fatal(err)
	}
	if pngBytes.Len() >= 1024*1024 || base64.StdEncoding.EncodedLen(pngBytes.Len()) <= 1024*1024 {
		t.Fatalf("unexpected test image size: %d", pngBytes.Len())
	}
	largeImage := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes.Bytes())
	largeBody, err := json.Marshal(map[string]any{"revision": 1, "data": map[string]string{"namaMadrasah": "Madrasah Uji", "semester": "GANJIL", "logoKop": largeImage, "ttdKepala": largeImage}})
	if err != nil {
		t.Fatal(err)
	}
	if got := call(http.MethodPut, "/api/v1/pengaturan-raport", adminToken, string(largeBody)); got != http.StatusOK {
		t.Fatalf("large report HTTP: %d", got)
	}
	largeSettings, err := services.ReadReportSettings(ctx, db)
	if err != nil || largeSettings.Data["logoKop"] != largeImage || largeSettings.Data["ttdKepala"] != largeImage {
		t.Fatalf("large report round trip: %v", err)
	}
	largeWaliBody, err := json.Marshal(map[string]any{"revision": 1, "nipy": "123", "signature": largeImage})
	if err != nil {
		t.Fatal(err)
	}
	if got := call(http.MethodPut, waliSettingsPath, waliToken, string(largeWaliBody)); got != http.StatusOK {
		t.Fatalf("large wali HTTP: %d", got)
	}
	largeWali, err := services.ReadWaliReportSettings(ctx, db, periodID, true, sql.NullInt64{})
	if err != nil || len(largeWali) != 1 || largeWali[0].Signature != largeImage {
		t.Fatalf("large wali round trip: %v", err)
	}
	const waliProcessKey = "uji_wali_pengaturan_123"
	replayRevision, err := services.SaveWaliReportSettingsOnce(ctx, db, 11, waliProcessKey, periodID, classID, account.GuruID, 2, "456", "")
	if err != nil || replayRevision != 3 {
		t.Fatalf("wali first save: revision=%d error=%v", replayRevision, err)
	}
	replayRevision, err = services.SaveWaliReportSettingsOnce(ctx, db, 11, waliProcessKey, periodID, classID, account.GuruID, 2, "456", "")
	if err != nil || replayRevision != 3 {
		t.Fatalf("wali replay: revision=%d error=%v", replayRevision, err)
	}
	if _, err = services.SaveWaliReportSettingsOnce(ctx, db, 11, waliProcessKey, periodID, classID, account.GuruID, 2, "999", ""); err == nil {
		t.Fatal("wali operation accepted different payload")
	}
	if _, err = db.ExecContext(ctx, "UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?", mapelID, periodID, classID); err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveWaliReportSettingsOnce(ctx, db, 11, waliProcessKey, periodID, classID, account.GuruID, 2, "456", ""); !errors.Is(err, services.ErrGradeForbidden) {
		t.Fatalf("replay after assignment changed: %v", err)
	}
	if _, err = db.ExecContext(ctx, "UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?", guruID, periodID, classID); err != nil {
		t.Fatal(err)
	}
	if got := call(http.MethodGet, fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", classID, periodID), mapelToken, ""); got != http.StatusOK {
		t.Fatalf("assigned teacher roster: %d", got)
	}
	if got := call(http.MethodGet, fmt.Sprintf("/api/v1/rombel-mengajar?periode_id=%d", periodID), mapelToken, ""); got != http.StatusOK {
		t.Fatalf("teaching classes: %d", got)
	}
	draftPath := fmt.Sprintf("/api/v1/penugasan/%d/draft", assignmentID)
	if got := call(http.MethodGet, draftPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("other teacher draft read: %d", got)
	}
	if got := call(http.MethodGet, draftPath, mapelToken, ""); got != http.StatusOK {
		t.Fatalf("draft read: %d", got)
	}
	draftBody := fmt.Sprintf(`{"revisi":1,"nilai":[{"siswa_id":%d,"sts":0,"uh1":50}]}`, studentID)
	if got := call(http.MethodPut, draftPath, mapelToken, draftBody); got != http.StatusOK {
		t.Fatalf("draft save: %d", got)
	}
	staleBody := fmt.Sprintf(`{"revisi":0,"nilai":[{"siswa_id":%d,"sts":1}]}`, studentID)
	if got := call(http.MethodPut, draftPath, mapelToken, staleBody); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale draft: %d", got)
	}
	submitPath := fmt.Sprintf("/api/v1/penugasan/%d/setoran", assignmentID)
	if got := call(http.MethodPost, submitPath, mapelToken, `{"revisi":0}`); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale submit: %d", got)
	}
	if got := call(http.MethodPost, submitPath, mapelToken, `{"revisi":1}`); got != http.StatusOK {
		t.Fatalf("repeat submit: %d", got)
	}
	ledgerPath := fmt.Sprintf("/api/v1/rombel/%d/leger?periode_id=%d", classID, periodID)
	if got := call(http.MethodGet, ledgerPath, waliToken, ""); got != http.StatusOK {
		t.Fatalf("wali ledger: %d", got)
	}
	var ledgerRevision uint64
	if err = db.QueryRowContext(ctx, "SELECT revisi FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode='ipa'", periodID, classID, studentID).Scan(&ledgerRevision); err != nil {
		t.Fatal(err)
	}
	correctBody := fmt.Sprintf(`{"nilai":[{"siswa_id":%d,"mapel_kode":"ipa","nilai":60,"revisi":%d}]}`, studentID, ledgerRevision)
	if got := call(http.MethodPut, ledgerPath, adminToken, correctBody); got != http.StatusNoContent {
		t.Fatalf("first correction: %d", got)
	}
	if got := call(http.MethodPut, ledgerPath, waliToken, correctBody); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale correction must fail: %d", got)
	}
	if err = db.QueryRowContext(ctx, "SELECT nilai FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode='ipa'", periodID, classID, studentID).Scan(&average); err != nil || average != 60 {
		t.Fatalf("stale correction overwrote value: %v %v", average, err)
	}
	secondStudent := services.StudentInput{NIS: "00999", Name: "Siswa Uji Kedua", Class: "7A", Year: "2026/2027", Semester: "GANJIL"}
	if err = services.AddStudent(ctx, db, secondStudent); err != nil {
		t.Fatal(err)
	}
	var secondID uint64
	if err = db.QueryRowContext(ctx, "SELECT id FROM siswa WHERE nis='00999'").Scan(&secondID); err != nil {
		t.Fatal(err)
	}
	ledgerBatch := fmt.Sprintf(`{"nilai":[{"siswa_id":%d,"mapel_kode":"ipa","nilai":75,"revisi":0},{"siswa_id":%d,"mapel_kode":"ipa","nilai":80,"revisi":%d}]}`, secondID, studentID, ledgerRevision)
	if got := call(http.MethodPut, ledgerPath, adminToken, ledgerBatch); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale batch must fail: %d", got)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM nilai_leger WHERE siswa_id=?", secondID).Scan(&n); err != nil || n != 0 {
		t.Fatalf("stale batch partially saved: %d %v", n, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM keanggotaan_rombel WHERE siswa_id=?", secondID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM siswa WHERE id=?", secondID); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT revisi FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode='ipa'", periodID, classID, studentID).Scan(&ledgerRevision); err != nil {
		t.Fatal(err)
	}
	changedDraft := fmt.Sprintf(`{"revisi":1,"nilai":[{"siswa_id":%d,"sts":80,"uh1":50}]}`, studentID)
	if got := call(http.MethodPut, draftPath, mapelToken, changedDraft); got != http.StatusOK {
		t.Fatalf("changed draft: %d", got)
	}
	if got := call(http.MethodPost, submitPath, mapelToken, `{"revisi":2}`); got != http.StatusOK {
		t.Fatalf("changed draft submission: %d", got)
	}
	staleAfterSubmit := fmt.Sprintf(`{"nilai":[{"siswa_id":%d,"mapel_kode":"ipa","nilai":10,"revisi":%d}]}`, studentID, ledgerRevision)
	if got := call(http.MethodPut, ledgerPath, adminToken, staleAfterSubmit); got != http.StatusUnprocessableEntity {
		t.Fatalf("submission must invalidate stale correction: %d", got)
	}
	if err = db.QueryRowContext(ctx, "SELECT nilai FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode='ipa'", periodID, classID, studentID).Scan(&average); err != nil || average != 65 {
		t.Fatalf("stale correction overwrote submission: %v %v", average, err)
	}
	if got := call(http.MethodGet, fmt.Sprintf("/api/v1/setoran?periode_id=%d", periodID), adminToken, ""); got != http.StatusOK {
		t.Fatalf("submission status: %d", got)
	}
	statusRequest := httptest.NewRequest(http.MethodGet, fmt.Sprintf("/api/v1/setoran?periode_id=%d", periodID), nil)
	statusRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: waliToken})
	statusResponse := httptest.NewRecorder()
	handler.ServeHTTP(statusResponse, statusRequest)
	if statusResponse.Code != http.StatusOK || !strings.Contains(statusResponse.Body.String(), `"setoran_id":`) || !strings.Contains(statusResponse.Body.String(), `"dikirim_pada":"`) || !strings.Contains(statusResponse.Body.String(), `"jumlah_siswa":1`) {
		t.Fatalf("submitted metadata: %d %s", statusResponse.Code, statusResponse.Body.String())
	}
	supportPath := fmt.Sprintf("/api/v1/rombel/%d/pendukung-raport?periode_id=%d", classID, periodID)
	supportBody := fmt.Sprintf(`{"siswa_id":%d,"revisi":0,"data":{"pengembanganDiri":{"jenis":"Pramuka","nilai":"A","keterangan":""},"akhlak":{"kelakuan":{"nilai":85,"ket":"Baik"},"kerajinan":{"nilai":85,"ket":"Baik"},"kerapian":{"nilai":85,"ket":"Baik"}},"absensi":{"sakit":0,"izin":1,"alpa":0},"catatanWali":"Baik"}}`, studentID)
	if got := call(http.MethodPut, supportPath, mapelToken, supportBody); got != http.StatusForbidden {
		t.Fatalf("mapel support: %d", got)
	}
	if got := call(http.MethodPut, supportPath, waliToken, supportBody); got != http.StatusOK {
		t.Fatalf("wali support: %d", got)
	}
	if got := call(http.MethodPut, supportPath, waliToken, supportBody); got != http.StatusUnprocessableEntity {
		t.Fatalf("stale support: %d", got)
	}
	if got := call(http.MethodGet, ledgerPath, waliToken, ""); got != http.StatusOK {
		t.Fatalf("read support in ledger: %d", got)
	}
	// A subject teacher may see only assigned subject grades, never wali notes
	// or other subjects in the same class. The row is synthetic legacy data.
	if _, err = db.ExecContext(ctx, "INSERT INTO nilai_leger (periode_id,rombel_id,siswa_id,mapel_kode,nilai) VALUES (?,?,?,'mtk',91)", periodID, classID, studentID); err != nil {
		t.Fatal(err)
	}
	readLedger := func(token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodGet, ledgerPath, nil)
		if token != "" {
			req.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		res := httptest.NewRecorder()
		handler.ServeHTTP(res, req)
		return res
	}
	if res := readLedger(""); res.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous ledger: %d", res.Code)
	}
	if res := readLedger(mapelToken); res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"mapel_kode":"ipa"`) || strings.Contains(res.Body.String(), `"mapel_kode":"mtk"`) || strings.Contains(res.Body.String(), `"catatanWali"`) {
		t.Fatalf("subject teacher ledger scope: %d %s", res.Code, res.Body.String())
	}
	for _, token := range []string{waliToken, adminToken} {
		if res := readLedger(token); res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"mapel_kode":"ipa"`) || !strings.Contains(res.Body.String(), `"mapel_kode":"mtk"`) || !strings.Contains(res.Body.String(), `"catatanWali"`) {
			t.Fatalf("admin/wali ledger scope: %d %s", res.Code, res.Body.String())
		}
	}
	if got := call(http.MethodPut, ledgerPath, mapelToken, correctBody); got != http.StatusForbidden {
		t.Fatalf("subject teacher corrected ledger directly: %d", got)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode='mtk'", periodID, classID, studentID); err != nil {
		t.Fatal(err)
	}
	var inaccessibleClass uint64
	if _, err = db.ExecContext(ctx, "INSERT INTO rombel (tahun_ajaran_id,kode) SELECT id,'7B' FROM tahun_ajaran WHERE nama='2026/2027' ON DUPLICATE KEY UPDATE kode=VALUES(kode)"); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT r.id FROM rombel r JOIN tahun_ajaran y ON y.id=r.tahun_ajaran_id WHERE y.nama='2026/2027' AND r.kode='7B'").Scan(&inaccessibleClass); err != nil {
		t.Fatal(err)
	}
	if got := call(http.MethodGet, fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", inaccessibleClass, periodID), mapelToken, ""); got != http.StatusForbidden {
		t.Fatalf("unassigned teacher roster: %d", got)
	}
	lockPath := fmt.Sprintf("/api/v1/rombel/%d/kunci-leger?periode_id=%d", classID, periodID)
	if got := call(http.MethodPut, lockPath, mapelToken, `{"terkunci":true}`); got != http.StatusForbidden {
		t.Fatalf("mapel lock: %d", got)
	}
	if got := call(http.MethodPut, lockPath, waliToken, `{"terkunci":true}`); got != http.StatusOK {
		t.Fatalf("wali lock: %d", got)
	}
	lockedPath := fmt.Sprintf("/api/v1/siswa/%d?rombel_id=%d&periode_id=%d", studentID, classID, periodID)
	beforeEdit, err := models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil || len(beforeEdit) != 1 {
		t.Fatalf("roster before edit: %v", err)
	}
	identityPayload, err := json.Marshal(map[string]any{"identitas": map[string]any{"nama": "Nama Diperbaiki", "lp": "L"}, "data_awal": map[string]any{"identitas": map[string]any{"nama": beforeEdit[0].Nama, "lp": beforeEdit[0].LP, "keterangan": beforeEdit[0].Keterangan}}})
	if err != nil {
		t.Fatal(err)
	}
	if got := call(http.MethodPatch, lockedPath, adminToken, string(identityPayload)); got != http.StatusNoContent {
		t.Fatalf("locked identity: %d", got)
	}
	if got := call(http.MethodPatch, lockedPath, adminToken, string(identityPayload)); got != http.StatusConflict {
		t.Fatalf("stale identity: %d", got)
	}
	biodataPayload, err := json.Marshal(map[string]any{"biodata": map[string]any{"tempat_lahir": "Kota Uji"}, "data_awal": map[string]any{"biodata": map[string]any{"tempat_lahir": beforeEdit[0].TempatLahir}}})
	if err != nil {
		t.Fatal(err)
	}
	const editOnceKey = "edit-siswa-wali-http-001"
	if got := callKey(http.MethodPatch, lockedPath, waliToken, string(biodataPayload), editOnceKey); got != http.StatusNoContent {
		t.Fatalf("locked biodata: %d", got)
	}
	if got := callKey(http.MethodPatch, lockedPath, waliToken, string(biodataPayload), editOnceKey); got != http.StatusNoContent {
		t.Fatalf("wali edit replay: %d", got)
	}
	if got := call(http.MethodGet, "/api/v1/operasi-edit-siswa/"+editOnceKey, waliToken, ""); got != http.StatusOK {
		t.Fatalf("wali edit status: %d", got)
	}
	if got := call(http.MethodGet, "/api/v1/operasi-edit-siswa/"+editOnceKey, adminToken, ""); got != http.StatusNotFound {
		t.Fatalf("other account edit status: %d", got)
	}
	if beforeEdit[0].TempatLahir != "Kota Uji" {
		if got := call(http.MethodPatch, lockedPath, waliToken, string(biodataPayload)); got != http.StatusConflict {
			t.Fatalf("stale biodata: %d", got)
		}
	}
	directBiodataPath := fmt.Sprintf("/api/v1/siswa/%d/biodata?rombel_id=%d&periode_id=%d", studentID, classID, periodID)
	const directBiodataKey = "biodata-wali-http-uji-001"
	const directBiodataBody = `{"nama_orang_tua":"Orang Tua API"}`
	if got := callKey(http.MethodPatch, directBiodataPath, waliToken, directBiodataBody, directBiodataKey); got != http.StatusNoContent {
		t.Fatalf("direct biodata once: %d", got)
	}
	if got := callKey(http.MethodPatch, directBiodataPath, waliToken, directBiodataBody, directBiodataKey); got != http.StatusNoContent {
		t.Fatalf("direct biodata replay: %d", got)
	}
	if got := call(http.MethodGet, "/api/v1/operasi-edit-siswa/"+directBiodataKey, waliToken, ""); got != http.StatusOK {
		t.Fatalf("direct biodata status: %d", got)
	}
	closeRequest := httptest.NewRequest(http.MethodPost, "/api/v1/operasi-siswa/"+directBiodataKey+"/tutup", nil)
	closeRequest.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: waliToken})
	closeResponse := httptest.NewRecorder()
	handler.ServeHTTP(closeResponse, closeRequest)
	var closePayload map[string]any
	if closeResponse.Code != http.StatusOK || json.Unmarshal(closeResponse.Body.Bytes(), &closePayload) != nil || len(closePayload) != 1 || closePayload["status"] != "ditutup" {
		t.Fatalf("student operation closure exposes data: %d %s", closeResponse.Code, closeResponse.Body.String())
	}
	if got := call(http.MethodPost, "/api/v1/operasi-siswa/"+directBiodataKey+"/tutup", "", ""); got != http.StatusUnauthorized {
		t.Fatalf("anonymous student operation closure: %d", got)
	}
	var lockedName, lockedBirthplace string
	if err = db.QueryRowContext(ctx, `SELECT nama,tempat_lahir FROM identitas_siswa_terkunci WHERE periode_id=? AND rombel_id=? AND siswa_id=?`, periodID, classID, studentID).Scan(&lockedName, &lockedBirthplace); err != nil || lockedName != "Nama Diperbaiki" || lockedBirthplace != "Kota Uji" {
		t.Fatalf("locked identity not updated: %q %q %v", lockedName, lockedBirthplace, err)
	}
	if got := call(http.MethodPut, ledgerPath, adminToken, correctBody); got != http.StatusUnprocessableEntity {
		t.Fatalf("locked grades were editable: %d", got)
	}
	if got := call(http.MethodGet, fmt.Sprintf("/api/v1/kunci-leger?periode_id=%d", periodID), mapelToken, ""); got != http.StatusOK {
		t.Fatalf("read lock: %d", got)
	}
	if got := call(http.MethodPut, lockPath, adminToken, `{"terkunci":false}`); got != http.StatusOK {
		t.Fatalf("admin unlock: %d", got)
	}
	payload := `{"nis":"00002","nama":"Siswa Dua","lp":"P","rombel":"7A","tahun_ajaran":"2026/2027","semester":"GANJIL"}`
	withoutKey := httptest.NewRequest(http.MethodPost, "/api/v1/siswa", strings.NewReader(payload))
	withoutKey.Header.Set("Content-Type", "application/json")
	withoutKey.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: adminToken})
	withoutKeyResult := httptest.NewRecorder()
	handler.ServeHTTP(withoutKeyResult, withoutKey)
	if withoutKeyResult.Code != http.StatusPreconditionRequired {
		t.Fatalf("missing student key: %d", withoutKeyResult.Code)
	}
	if got := call(http.MethodPost, "/api/v1/siswa", "", payload); got != http.StatusUnauthorized {
		t.Fatalf("anonymous add: %d", got)
	}
	if got := call(http.MethodPost, "/api/v1/siswa", waliToken, payload); got != http.StatusForbidden {
		t.Fatalf("wali add: %d", got)
	}
	const addKey = "tambah-siswa-http-uji-001"
	if got := callKey(http.MethodPost, "/api/v1/siswa", adminToken, payload, addKey); got != http.StatusOK {
		t.Fatalf("admin add: %d", got)
	}
	if got := callKey(http.MethodPost, "/api/v1/siswa", adminToken, payload, addKey); got != http.StatusOK {
		t.Fatalf("admin add replay: %d", got)
	}
	if got := call(http.MethodGet, "/api/v1/admin/operasi/"+addKey, adminToken, ""); got != http.StatusOK {
		t.Fatalf("student operation status: %d", got)
	}
	if err = db.QueryRowContext(ctx, "SELECT id FROM siswa WHERE nis='00002'").Scan(&studentID); err != nil {
		t.Fatal(err)
	}
	editPath := fmt.Sprintf("/api/v1/siswa/%d?rombel_id=%d&periode_id=%d", studentID, classID, periodID)
	if got := call(http.MethodPatch, editPath, waliToken, `{"identitas":{"nama":"Tidak Boleh","lp":"L"}}`); got != http.StatusForbidden {
		t.Fatalf("wali identity edit: %d", got)
	}
	if got := call(http.MethodPatch, editPath, waliToken, `{"biodata":{"tempat_lahir":"Kota Uji"},"data_awal":{"biodata":{"tempat_lahir":""}}}`); got != http.StatusNoContent {
		t.Fatalf("wali biodata edit: %d", got)
	}
	if got := call(http.MethodPatch, editPath, adminToken, `{"identitas":{"nama":"Nama Baru","lp":"P","keterangan":"Aktif"},"biodata":{"nama_orang_tua":"Orang Tua"},"data_awal":{"identitas":{"nama":"Siswa Dua","lp":"P","keterangan":""},"biodata":{"nama_orang_tua":""}}}`); got != http.StatusNoContent {
		t.Fatalf("admin edit: %d", got)
	}
	importPath := fmt.Sprintf("/api/v1/siswa/biodata/impor?periode_id=%d", periodID)
	biodataImportBody := `{"rows":[{"row_number":4,"nis":"00002","rombel":"7A","biodata":{"tempat_lahir":"Kota Impor"}}]}`
	const importOnceKey = "impor-biodata-http-uji-001"
	if got := callKey(http.MethodPost, importPath, adminToken, biodataImportBody, importOnceKey); got != http.StatusOK {
		t.Fatalf("import biodata once: %d", got)
	}
	if got := callKey(http.MethodPost, importPath, adminToken, biodataImportBody, importOnceKey); got != http.StatusOK {
		t.Fatalf("import biodata replay: %d", got)
	}
	if got := call(http.MethodGet, "/api/v1/admin/operasi/"+importOnceKey, adminToken, ""); got != http.StatusOK {
		t.Fatalf("import biodata status: %d", got)
	}
	endPath := fmt.Sprintf("/api/v1/siswa/%d/keanggotaan?rombel_id=%d&periode_id=%d", studentID, classID, periodID)
	if got := call(http.MethodDelete, endPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("wali end: %d", got)
	}
	const endKey = "akhiri-siswa-http-uji-001"
	if got := callKey(http.MethodDelete, endPath, adminToken, "", endKey); got != http.StatusNoContent {
		t.Fatalf("admin end: %d", got)
	}
	if got := callKey(http.MethodDelete, endPath, adminToken, "", endKey); got != http.StatusNoContent {
		t.Fatalf("admin end replay: %d", got)
	}
	historyPath := fmt.Sprintf("/api/v1/siswa/riwayat-keanggotaan?periode_id=%d", periodID)
	if got := call(http.MethodGet, historyPath, waliToken, ""); got != http.StatusForbidden {
		t.Fatalf("wali history: %d", got)
	}
	if got := call(http.MethodGet, historyPath, adminToken, ""); got != http.StatusOK {
		t.Fatalf("admin history: %d", got)
	}
	batch := []services.StudentImportRow{
		{RowNumber: 5, StudentInput: services.StudentInput{NIS: "00003", Name: "Siswa Tiga", Gender: "L", Class: "7A"}},
		{RowNumber: 6, StudentInput: services.StudentInput{NIS: "00004", Name: "Siswa Empat", Gender: "P", Class: "9Z"}},
		{RowNumber: 7, StudentInput: services.StudentInput{NIS: "00006", Name: "Siswa Enam", Gender: "L", Class: "7A"}},
	}
	result, err := services.ImportStudents(ctx, db, "2026/2027", "GANJIL", batch)
	if err != nil || result.Imported != 2 || len(result.Failed) != 1 || result.Failed[0].Row != 6 {
		t.Fatalf("partial import: %+v %v", result, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM siswa WHERE nis='00003'").Scan(&n); err != nil || n != 1 {
		t.Fatalf("valid row not saved: %d %v", n, err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM siswa WHERE nis='00004'").Scan(&n); err != nil || n != 0 {
		t.Fatalf("failed row left data: %d %v", n, err)
	}
	batch[1].Class = "7B"
	if result, err := services.ImportStudents(ctx, db, "2026/2027", "GANJIL", batch[1:2]); err != nil || result.Imported != 1 || len(result.Failed) != 0 {
		t.Fatalf("retry import: %+v %v", result, err)
	}
	importBody := `{"tahun_ajaran":"2026/2027","semester":"GANJIL","rows":[{"row_number":4,"nis":"00005","nama":"Siswa Lima","lp":"P","rombel":"7A"}]}`
	if got := call(http.MethodPost, "/api/v1/siswa/impor", "", importBody); got != http.StatusUnauthorized {
		t.Fatalf("anonymous import: %d", got)
	}
	if got := call(http.MethodPost, "/api/v1/siswa/impor", waliToken, importBody); got != http.StatusForbidden {
		t.Fatalf("wali import: %d", got)
	}
	if got := call(http.MethodPost, "/api/v1/siswa/impor", adminToken, importBody); got != http.StatusOK {
		t.Fatalf("admin import: %d", got)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM siswa WHERE nis='00005'").Scan(&n); err != nil || n != 1 {
		t.Fatal("HTTP import did not create student")
	}
	withoutGender := services.StudentInput{NIS: "00007", Name: "Siswa Tanpa L P", Class: "7A", Year: "2026/2027", Semester: "GANJIL"}
	if err = services.AddStudent(ctx, db, withoutGender); err != nil {
		t.Fatalf("empty gender: %v", err)
	}
	var nullableGender sql.NullString
	if err = db.QueryRowContext(ctx, "SELECT id,lp FROM siswa WHERE nis='00007'").Scan(&studentID, &nullableGender); err != nil || nullableGender.Valid {
		t.Fatalf("gender should be NULL: %+v %v", nullableGender, err)
	}
	list, err := models.Roster(ctx, db, models.Account{Admin: true}, classID, periodID)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, student := range list {
		if student.ID == studentID {
			found = true
			if student.LP != "" {
				t.Fatal("empty gender not exposed as empty")
			}
		}
	}
	if !found {
		t.Fatal("student without gender not in roster")
	}
	identity := services.StudentInput{Name: withoutGender.Name, Gender: "P"}
	if err = services.EditStudent(ctx, db, models.Account{Admin: true}, studentID, classID, periodID, models.Biodata{}, &identity); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT lp FROM siswa WHERE id=?", studentID).Scan(&nullableGender); err != nil || nullableGender.String != "P" {
		t.Fatal("gender update failed")
	}
	if got := call(http.MethodDelete, fmt.Sprintf("/api/v1/guru-mapel/%d", assignmentID), adminToken, ""); got != http.StatusOK {
		t.Fatalf("end assignment with grade history: %d", got)
	}
	if got := call(http.MethodGet, draftPath, mapelToken, ""); got == http.StatusOK {
		t.Fatal("ended assignment still permits draft read")
	}
	if got := call(http.MethodPost, submitPath, mapelToken, `{"revisi":1}`); got == http.StatusOK {
		t.Fatal("ended assignment still permits submission")
	}
	if got := call(http.MethodGet, fmt.Sprintf("/api/v1/rombel/%d/siswa?periode_id=%d", classID, periodID), mapelToken, ""); got == http.StatusOK {
		t.Fatal("ended assignment still grants roster access")
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM setoran_nilai WHERE penugasan_id=?", assignmentID).Scan(&n); err != nil || n == 0 {
		t.Fatal("ending assignment lost submission history")
	}
	if got := call(http.MethodDelete, fmt.Sprintf("/api/v1/guru/%d", mapelID), adminToken, ""); got != http.StatusConflict {
		t.Fatalf("deleting teacher with historical grades: %d", got)
	}
	replacement := []services.MapelInput{{Code: wali[0].Kode, TeacherCode: wali[0].Kode, Name: "Wali Uji", Class: "7A", Subject: "ipa"}}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", replacement, "", ""); err != nil {
		t.Fatalf("replacement teacher: %v", err)
	}
	if _, err = services.SaveSubjectCatalog(ctx, db, []services.SubjectCatalogItem{{ID: "ipa", Name: "IPA", Code: "IPA", Active: false}}, 1); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM nilai_leger WHERE mapel_kode='ipa'").Scan(&n); err != nil || n == 0 {
		t.Fatal("deactivating subject lost ledger history")
	}
	if err = services.SaveMapelAssignments(ctx, db, "2026/2027", "GANJIL", []services.MapelInput{{Code: "mapel-uji", Name: "Guru Mapel Uji", Class: "7B", Subject: "ipa"}}, "", ""); err == nil {
		t.Fatal("inactive subject accepted in a new assignment")
	}
	// Recreate only migration 024 in the disposable test database to exercise
	// upgrade of an already locked roster and repeat-safe migration execution.
	if err = services.SetLegerLock(ctx, db, account, periodID, classID, true); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DROP TABLE identitas_siswa_terkunci"); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM schema_migrations WHERE version='024_identitas_terkunci.sql'"); err != nil {
		t.Fatal(err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatalf("upgrade locked roster: %v", err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM identitas_siswa_terkunci WHERE periode_id=? AND rombel_id=? AND siswa_id=?", periodID, classID, studentID).Scan(&n); err != nil || n != 1 {
		t.Fatalf("upgrade did not capture locked identity: %d %v", n, err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM schema_migrations WHERE version='024_identitas_terkunci.sql'"); err != nil {
		t.Fatal(err)
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatalf("repeat interrupted upgrade: %v", err)
	}
}
