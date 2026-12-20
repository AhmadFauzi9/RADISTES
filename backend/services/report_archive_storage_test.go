package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	"radister/backend/migrations"
	"radister/backend/models"
	"radister/backend/third_party/mysql"
)

func TestArchiveRejectsInvalidBeforeWriting(t *testing.T) {
	bad := reportArchiveDraft{PeriodID: 1, ClassID: 1, ActorID: 1, ActorName: "Admin Uji", Version: 1, TemplateVersion: "v1", SourceVersion: 1, Source: []byte("test"), Documents: []reportArchiveDocument{{StudentID: 1, NIS: "1", Name: "Uji", PDF: []byte("not a pdf")}}}
	if _, err := storeReportArchiveTx(context.Background(), nil, bad); err == nil {
		t.Fatal("invalid PDF accepted")
	}
	bad.Documents[0].PDF = []byte("%PDF-test")
	bad.Documents = append(bad.Documents, bad.Documents[0])
	if _, err := storeReportArchiveTx(context.Background(), nil, bad); err == nil {
		t.Fatal("duplicate student accepted")
	}
}

func TestReportArchiveStorageMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTER_ARCHIVE_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTER_ARCHIVE_TEST_DB_DSN to a fresh _test_dev database")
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
	var count int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&count); err != nil || count != 0 {
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	insert := func(query string, args ...any) uint64 {
		t.Helper()
		res, err := db.ExecContext(ctx, query, args...)
		if err != nil {
			t.Fatal(err)
		}
		id, err := res.LastInsertId()
		if err != nil {
			t.Fatal(err)
		}
		return uint64(id)
	}
	year := insert("INSERT INTO tahun_ajaran(nama) VALUES ('2026/2027')")
	period := insert("INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES (?,'GANJIL','STS')", year)
	class := insert("INSERT INTO rombel(tahun_ajaran_id,kode) VALUES (?,'7A')", year)
	student := insert("INSERT INTO siswa(nis,nama,lp,keterangan) VALUES ('001','Siswa Uji','L','Aktif')")
	actor := insert("INSERT INTO akun(username,nama,is_admin,salt,password_hash) VALUES ('admin-uji','Admin Uji',TRUE,?,?)", make([]byte, 16), make([]byte, 32))
	unassignedTeacher := insert("INSERT INTO guru(kode_kurikulum,nama) VALUES ('901','Guru Tidak Bertugas')")
	unassigned := insert("INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'tanpa-wali','Guru Tidak Bertugas',FALSE,?,?)", unassignedTeacher, make([]byte, 16), make([]byte, 32))
	if _, err = db.ExecContext(ctx, "INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES (?,?,?,1)", period, class, student); err != nil {
		t.Fatal(err)
	}
	teacher := insert("INSERT INTO guru(kode_kurikulum,nama) VALUES ('902','Wali Uji')")
	if _, err = db.ExecContext(ctx, "INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES (?,?,?)", period, class, teacher); err != nil {
		t.Fatal(err)
	}
	catalog, err := ReadSubjectCatalog(ctx, db)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "ipa", Name: "Sains Uji", Code: "IPA", Active: true}}, catalog.Revision); err != nil {
		t.Fatal(err)
	}
	const image = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aL8AAAAASUVORK5CYII="
	if _, err = SaveReportSettings(ctx, db, map[string]string{"namaMadrasah": "Sekolah Uji", "semester": "GANJIL", "logoKop": image, "judulRaport": "Raport Uji", "tglRaport": "1 Januari 2027", "kepalaMadrasah": "Kepala Uji"}, 0); err != nil {
		t.Fatal(err)
	}
	if _, err = SaveWaliReportSettings(ctx, db, period, class, sql.NullInt64{Int64: int64(teacher), Valid: true}, 0, "NIPY-UJI", image); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai) VALUES (?,?,?,'ipa',87)", period, class, student); err != nil {
		t.Fatal(err)
	}
	if _, err = SaveReportSupport(ctx, db, models.Account{Admin: true}, period, class, student, json.RawMessage(`{"catatanWali":"Catatan Uji"}`), 0); err != nil {
		t.Fatal(err)
	}
	if _, _, err = captureReportArchiveSource(ctx, db, models.Account{}, period, class); err == nil {
		t.Fatal("non-admin source capture accepted")
	}
	if _, _, err = captureReportArchiveSource(ctx, db, models.Account{ID: actor, Admin: true}, period, class); err == nil {
		t.Fatal("unlocked source accepted")
	}
	if err = SetLegerLock(ctx, db, models.Account{Admin: true}, period, class, true); err != nil {
		t.Fatal(err)
	}
	missingTx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = missingTx.ExecContext(ctx, "DELETE FROM identitas_siswa_terkunci WHERE periode_id=? AND rombel_id=? AND siswa_id=?", period, class, student); err != nil {
		missingTx.Rollback()
		t.Fatal(err)
	}
	if _, err = readReportArchiveSourceTx(ctx, missingTx, period, class); err == nil {
		missingTx.Rollback()
		t.Fatal("missing locked identity accepted")
	}
	if err = missingTx.Rollback(); err != nil {
		t.Fatal(err)
	}
	snapshotTx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		t.Fatal(err)
	}
	firstSnapshot, err := readReportArchiveSourceTx(ctx, snapshotTx, period, class)
	if err != nil {
		snapshotTx.Rollback()
		t.Fatal(err)
	}
	if len(firstSnapshot.Students) != 1 || firstSnapshot.Students[0].Name != "Siswa Uji" || len(firstSnapshot.Grades) != 1 || *firstSnapshot.Grades[0].Value != 87 || len(firstSnapshot.Support) != 1 || firstSnapshot.Wali == nil || firstSnapshot.Wali.NIPY != "NIPY-UJI" || firstSnapshot.Wali.Signature != image || firstSnapshot.Settings.Data["namaMadrasah"] != "Sekolah Uji" || firstSnapshot.Settings.Data["logoKop"] != image {
		snapshotTx.Rollback()
		t.Fatalf("incomplete source: %+v", firstSnapshot)
	}
	if _, err = SaveReportSettings(ctx, db, map[string]string{"namaMadrasah": "Sekolah Baru Uji", "semester": "GANJIL", "logoKop": image, "judulRaport": "Raport Uji", "tglRaport": "1 Januari 2027", "kepalaMadrasah": "Kepala Uji"}, 1); err != nil {
		snapshotTx.Rollback()
		t.Fatal(err)
	}
	if _, err = SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "ipa", Name: "Sains Baru Uji", Code: "IPA", Active: true}}, catalog.Revision+1); err != nil {
		snapshotTx.Rollback()
		t.Fatal(err)
	}
	if _, err = SaveWaliReportSettings(ctx, db, period, class, sql.NullInt64{Int64: int64(teacher), Valid: true}, 1, "NIPY-BARU-UJI", image); err != nil {
		snapshotTx.Rollback()
		t.Fatal(err)
	}
	secondSnapshot, err := readReportArchiveSourceTx(ctx, snapshotTx, period, class)
	if err != nil {
		snapshotTx.Rollback()
		t.Fatal(err)
	}
	firstJSON, _ := json.Marshal(firstSnapshot)
	secondJSON, _ := json.Marshal(secondSnapshot)
	if !bytes.Equal(firstJSON, secondJSON) {
		snapshotTx.Rollback()
		t.Fatal("repeatable source changed within transaction")
	}
	if err = snapshotTx.Commit(); err != nil {
		t.Fatal(err)
	}
	newSource, newHash, err := captureReportArchiveSource(ctx, db, models.Account{ID: actor, Admin: true}, period, class)
	if err != nil || bytes.Equal(newSource, firstJSON) || !bytes.Contains(newSource, []byte("Sekolah Baru Uji")) || !bytes.Contains(newSource, []byte("Sains Baru Uji")) || !bytes.Contains(newSource, []byte("NIPY-BARU-UJI")) || newHash != sha256.Sum256(newSource) {
		t.Fatalf("new source did not reflect update: %v", err)
	}
	adminAccount := models.Account{ID: actor, Admin: true}
	oldHash := sha256.Sum256(firstJSON)
	if tx, _, err := beginVerifiedReportArchive(ctx, db, adminAccount, period, class, oldHash); err == nil {
		tx.Rollback()
		t.Fatal("stale source accepted")
	}
	if tx, _, err := beginVerifiedReportArchive(ctx, db, models.Account{ID: unassigned}, period, class, newHash); err == nil {
		tx.Rollback()
		t.Fatal("non-admin verified source accepted")
	}
	if _, err = db.ExecContext(ctx, "UPDATE akun SET aktif=FALSE WHERE id=?", actor); err != nil {
		t.Fatal(err)
	}
	if tx, _, err := beginVerifiedReportArchive(ctx, db, adminAccount, period, class, newHash); err == nil {
		tx.Rollback()
		t.Fatal("inactive admin accepted")
	}
	if _, err = db.ExecContext(ctx, "UPDATE akun SET aktif=TRUE WHERE id=?", actor); err != nil {
		t.Fatal(err)
	}
	verifiedTx, verifiedSource, err := beginVerifiedReportArchive(ctx, db, adminAccount, period, class, newHash)
	if err != nil || !bytes.Equal(verifiedSource, newSource) {
		if verifiedTx != nil {
			verifiedTx.Rollback()
		}
		t.Fatalf("valid source rejected: %v", err)
	}
	started := make(chan struct{}, 6)
	completed := make(chan error, 6)
	go func() {
		started <- struct{}{}
		_, e := SaveReportSettings(ctx, db, map[string]string{"namaMadrasah": "Sesudah Uji", "semester": "GANJIL", "logoKop": image, "judulRaport": "Raport Uji", "tglRaport": "1 Januari 2027", "kepalaMadrasah": "Kepala Uji"}, 2)
		completed <- e
	}()
	go func() {
		started <- struct{}{}
		_, e := SaveSubjectCatalog(ctx, db, []SubjectCatalogItem{{ID: "ipa", Name: "Sains Sesudah", Code: "IPA", Active: true}}, catalog.Revision+2)
		completed <- e
	}()
	go func() {
		started <- struct{}{}
		_, e := SaveWaliReportSettings(ctx, db, period, class, sql.NullInt64{Int64: int64(teacher), Valid: true}, 2, "NIPY-SESUDAH", image)
		completed <- e
	}()
	go func() {
		started <- struct{}{}
		_, e := db.ExecContext(ctx, "UPDATE guru SET nama='Wali Sesudah' WHERE id=?", teacher)
		completed <- e
	}()
	go func() {
		started <- struct{}{}
		completed <- SetLegerLock(ctx, db, adminAccount, period, class, false)
	}()
	go func() {
		started <- struct{}{}
		birthplace := "Kota Bersamaan"
		completed <- EditStudent(ctx, db, adminAccount, student, class, period, models.Biodata{TempatLahir: &birthplace}, nil)
	}()
	for i := 0; i < 6; i++ {
		<-started
	}
	select {
	case e := <-completed:
		verifiedTx.Rollback()
		t.Fatalf("source writer completed before release: %v", e)
	case <-time.After(200 * time.Millisecond):
	}
	if err = verifiedTx.Rollback(); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 6; i++ {
		select {
		case e := <-completed:
			if e != nil {
				t.Fatal(e)
			}
		case <-time.After(10 * time.Second):
			t.Fatal("source writer remained blocked")
		}
	}
	if tx, _, err := beginVerifiedReportArchive(ctx, db, adminAccount, period, class, newHash); err == nil {
		tx.Rollback()
		t.Fatal("unlocked source accepted for publication")
	}
	if err = SetLegerLock(ctx, db, adminAccount, period, class, true); err != nil {
		t.Fatal(err)
	}
	publishedSource, publishHash, err := captureReportArchiveSource(ctx, db, adminAccount, period, class)
	if err != nil {
		t.Fatal(err)
	}
	uploads := []archiveUpload{{StudentID: student, PDF: archiveTestPDF(1, 595, 842, "contoh sintetis")}}
	// A malformed PDF must roll back the publication and every archive chunk.
	if _, _, err = publishReportArchive(ctx, db, adminAccount, period, class, publishHash, "", []archiveUpload{{StudentID: student, PDF: []byte("%PDF-1.4\ncontoh palsu\n%%EOF")}}); err == nil || !strings.Contains(err.Error(), "NIS 001") {
		t.Fatalf("malformed PDF accepted or missing student identity: %v", err)
	}
	for _, table := range []string{"raport_penerbitan", "raport_penerbitan_siswa", "raport_penerbitan_pdf_bagian", "raport_penerbitan_sumber_bagian"} {
		var rows int
		if e := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+table).Scan(&rows); e != nil || rows != 0 {
			t.Fatalf("PDF rejection left data in %s: %d %v", table, rows, e)
		}
	}
	if _, _, err = publishReportArchive(ctx, db, adminAccount, period, class, publishHash, "", nil); err == nil {
		t.Fatal("incomplete documents accepted")
	}
	if _, _, err = publishReportArchive(ctx, db, models.Account{ID: unassigned}, period, class, publishHash, "", uploads); err == nil {
		t.Fatal("non-admin publication accepted")
	}
	if _, _, err = publishReportArchive(ctx, db, adminAccount, period, class, oldHash, "", uploads); err == nil {
		t.Fatal("stale publication accepted")
	}
	onceKey := "arsip-penerbitan-uji-001"
	onceUploads := []ReportArchiveUpload{{StudentID: student, PDF: uploads[0].PDF}}
	type onceResult struct {
		id      uint64
		version uint32
		err     error
	}
	onceResults := make(chan onceResult, 2)
	for i := 0; i < 2; i++ {
		go func() {
			id, v, e := PublishReportArchiveOnce(ctx, db, adminAccount, period, class, publishHash, "", reportArchiveTemplateVersion, onceKey, onceUploads)
			onceResults <- onceResult{id, v, e}
		}()
	}
	first, second := <-onceResults, <-onceResults
	if first.err != nil || second.err != nil || first.id == 0 || first.id != second.id || first.version != 1 || second.version != 1 {
		t.Fatalf("concurrent same operation: %+v %+v", first, second)
	}
	publication1, version := first.id, first.version
	for i := 0; i < 2; i++ {
		id, v, e := PublishReportArchiveOnce(ctx, db, adminAccount, period, class, publishHash, "", reportArchiveTemplateVersion, onceKey, onceUploads)
		if e != nil || id != publication1 || v != 1 {
			t.Fatalf("replay: %d %d %v", id, v, e)
		}
	}
	stored, err := ReadReportArchiveOperation(ctx, db, adminAccount, onceKey)
	if err != nil || !bytes.Contains(stored, []byte(`"versi":1`)) {
		t.Fatalf("operation status: %s %v", stored, err)
	}
	if _, err = ReadReportArchiveOperation(ctx, db, models.Account{ID: unassigned}, onceKey); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("operation leaked: %v", err)
	}
	if _, _, err = PublishReportArchiveOnce(ctx, db, adminAccount, period, class, publishHash, "", reportArchiveTemplateVersion, onceKey, []ReportArchiveUpload{{StudentID: student, PDF: []byte("different PDF")}}); err == nil {
		t.Fatal("same operation accepted different PDF")
	}
	if _, _, err = publishReportArchive(ctx, db, adminAccount, period, class, publishHash, "", uploads); err == nil {
		t.Fatal("republication without reason accepted")
	}
	if _, version, err = publishReportArchive(ctx, db, adminAccount, period, class, publishHash, "Koreksi uji", uploads); err != nil || version != 2 {
		t.Fatalf("second publication: %d %v", version, err)
	}
	badUploads := []archiveUpload{{StudentID: student, PDF: []byte("not PDF")}}
	if _, _, err = publishReportArchive(ctx, db, adminAccount, period, class, publishHash, "Koreksi uji", badUploads); err == nil {
		t.Fatal("invalid PDF accepted")
	}
	type publicationResult struct {
		version uint32
		err     error
	}
	concurrent := make(chan publicationResult, 2)
	for i := 0; i < 2; i++ {
		go func() {
			_, v, e := publishReportArchive(ctx, db, adminAccount, period, class, publishHash, "Koreksi bersamaan", uploads)
			concurrent <- publicationResult{v, e}
		}()
	}
	versions := map[uint32]bool{}
	for i := 0; i < 2; i++ {
		select {
		case r := <-concurrent:
			if r.err != nil {
				t.Fatal(r.err)
			}
			versions[r.version] = true
		case <-time.After(10 * time.Second):
			t.Fatal("concurrent publication timed out")
		}
	}
	if !versions[3] || !versions[4] {
		t.Fatalf("concurrent versions: %v", versions)
	}
	waliAccountID := insert("INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'wali-akun-uji','Wali Uji',FALSE,?,?)", teacher, make([]byte, 16), make([]byte, 32))
	otherTeacher := insert("INSERT INTO guru(kode_kurikulum,nama) VALUES ('903','Wali Baru Uji')")
	otherAccountID := insert("INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash) VALUES (?,'wali-baru-akun','Wali Baru Uji',FALSE,?,?)", otherTeacher, make([]byte, 16), make([]byte, 32))
	waliAccount := models.Account{ID: waliAccountID}
	otherAccount := models.Account{ID: otherAccountID, Admin: true} // A forged role flag must not grant access.
	_, waliHash, err := captureReportArchiveSource(ctx, db, waliAccount, period, class)
	if err != nil {
		t.Fatalf("assigned wali prepare: %v", err)
	}
	if _, _, err := captureReportArchiveSource(ctx, db, otherAccount, period, class); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("unassigned teacher prepare: %v", err)
	}
	verified, _, err := beginVerifiedReportArchive(ctx, db, waliAccount, period, class, waliHash)
	if err != nil {
		t.Fatalf("assigned wali publish authorization: %v", err)
	}
	verified.Rollback()
	if _, _, err := beginVerifiedReportArchive(ctx, db, otherAccount, period, class, waliHash); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("unassigned teacher publish: %v", err)
	}
	for _, account := range []models.Account{adminAccount, waliAccount} {
		items, e := listReportArchiveVersions(ctx, db, account, period, class)
		if e != nil || len(items) != 4 || items[0].Version != 4 || items[3].Version != 1 || items[3].Students != 1 || !strings.HasSuffix(items[3].PublishedAt, "Z") {
			t.Fatalf("archive list: %+v %v", items, e)
		}
		file, e := readReportArchivePDF(ctx, db, account, publication1, student)
		if e != nil || file.Version != 1 || file.NIS != "001" || file.Name != "Siswa Uji" || !bytes.Equal(file.Data, uploads[0].PDF) {
			t.Fatalf("archive PDF mismatch: %+v %v", file, e)
		}
		students, e := listReportArchiveStudents(ctx, db, account, publication1)
		if e != nil || len(students) != 1 || students[0].StudentID != student || students[0].Name != "Siswa Uji" {
			t.Fatalf("archive students: %+v %v", students, e)
		}
	}
	if _, err = db.ExecContext(ctx, "UPDATE akun SET nama='Admin Nama Baru' WHERE id=?", actor); err != nil {
		t.Fatal(err)
	}
	versionsAfterRename, e := listReportArchiveVersions(ctx, db, adminAccount, period, class)
	if e != nil || len(versionsAfterRename) != 4 || versionsAfterRename[3].Actor != "Admin Uji" {
		t.Fatalf("archived actor changed: %+v %v", versionsAfterRename, e)
	}
	if _, e := listReportArchiveVersions(ctx, db, otherAccount, period, class); e == nil {
		t.Fatal("unassigned teacher read archive")
	}
	if _, e := readReportArchivePDF(ctx, db, otherAccount, publication1, student); e == nil {
		t.Fatal("unassigned teacher downloaded archive")
	}
	if _, e := listReportArchiveStudents(ctx, db, otherAccount, publication1); e == nil {
		t.Fatal("unassigned teacher listed archive students")
	}
	if _, e := readReportArchivePDF(ctx, db, models.Account{}, publication1, student); e == nil {
		t.Fatal("anonymous archive read accepted")
	}
	if _, e := listReportArchiveVersions(ctx, db, waliAccount, period, class+99999); e == nil {
		t.Fatal("wrong class archive read accepted")
	}
	if _, err = db.ExecContext(ctx, "UPDATE akun SET aktif=FALSE WHERE id=?", waliAccountID); err != nil {
		t.Fatal(err)
	}
	if _, e := readReportArchivePDF(ctx, db, waliAccount, publication1, student); e == nil {
		t.Fatal("inactive account read archive")
	}
	if _, err = db.ExecContext(ctx, "UPDATE akun SET aktif=TRUE WHERE id=?", waliAccountID); err != nil {
		t.Fatal(err)
	}
	if _, e := readReportArchivePDF(ctx, db, adminAccount, publication1, student+99999); !errors.Is(e, sql.ErrNoRows) {
		t.Fatalf("unknown student: %v", e)
	}
	waliOperationKey := "arsip-wali-akses-uji-001"
	// Once Wali's publication has locked and verified the source, a concurrent
	// reassignment must wait for that publication to commit.
	{
		insert("INSERT INTO master_kelas(kode) VALUES ('7A')")
		verifiedTx, verifiedSource, err := beginVerifiedReportArchive(ctx, db, waliAccount, period, class, waliHash)
		if err != nil {
			t.Fatal(err)
		}
		reassignment := make(chan error, 1)
		started := make(chan struct{})
		go func() {
			close(started)
			_, e := SaveWaliAssignments(ctx, db, period, "", "", []WaliAssignmentInput{{Rombel: "7A", Nama: "Wali Baru Uji", GuruID: otherTeacher}})
			reassignment <- e
		}()
		<-started
		select {
		case e := <-reassignment:
			verifiedTx.Rollback()
			t.Fatalf("reassignment completed before publication commit: %v", e)
		case <-time.After(250 * time.Millisecond):
		}
		concurrentPublication, err := storeReportArchiveTx(ctx, verifiedTx, reportArchiveDraft{PeriodID: period, ClassID: class, ActorID: waliAccountID, ActorName: "Wali Uji", Version: 5, Reason: "Uji bersamaan", TemplateVersion: reportArchiveTemplateVersion, SourceVersion: 1, Source: verifiedSource, Documents: []reportArchiveDocument{{StudentID: student, NIS: "001", Name: "Siswa Uji", PDF: uploads[0].PDF}}})
		if err != nil {
			verifiedTx.Rollback()
			t.Fatal(err)
		}
		payload, err := archiveOperationPayload(period, class, waliHash, "Uji bersamaan", reportArchiveTemplateVersion+":"+ReportArchiveTemplateFingerprint, uploads)
		if err != nil {
			verifiedTx.Rollback()
			t.Fatal(err)
		}
		operation := IdempotentOperation{AccountID: waliAccountID, Key: waliOperationKey, Kind: "arsip_raport.terbit", Payload: payload}
		if _, replay, err := BeginIdempotentOperation(ctx, verifiedTx, operation); err != nil || replay {
			verifiedTx.Rollback()
			t.Fatalf("reserve wali: %v", err)
		}
		result, _ := json.Marshal(struct {
			ID      uint64 `json:"id"`
			Version uint32 `json:"versi"`
		}{concurrentPublication, 5})
		if err = CompleteIdempotentOperation(ctx, verifiedTx, operation, result); err != nil {
			verifiedTx.Rollback()
			t.Fatal(err)
		}
		if err = verifiedTx.Commit(); err != nil {
			t.Fatal(err)
		}
		select {
		case e := <-reassignment:
			if e != nil {
				t.Fatalf("reassignment after commit: %v", e)
			}
		case <-time.After(10 * time.Second):
			t.Fatal("reassignment did not finish")
		}
		if _, e := readReportArchivePDF(ctx, db, adminAccount, concurrentPublication, student); e != nil {
			t.Fatalf("publication not preserved: %v", e)
		}
	}
	if _, err := ReadReportArchiveOperation(ctx, db, waliAccount, waliOperationKey); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("former wali saw operation: %v", err)
	}
	if _, _, err := PublishReportArchiveOnce(ctx, db, waliAccount, period, class, waliHash, "Uji bersamaan", reportArchiveTemplateVersion, waliOperationKey, onceUploads); !errors.Is(err, ErrGradeForbidden) {
		t.Fatalf("former wali replayed publication: %v", err)
	}
	if _, _, e := beginVerifiedReportArchive(ctx, db, waliAccount, period, class, waliHash); !errors.Is(e, ErrGradeForbidden) {
		t.Fatalf("former wali retained publication access: %v", e)
	}
	if _, e := readReportArchivePDF(ctx, db, waliAccount, publication1, student); e == nil {
		t.Fatal("former wali retained archive access")
	}
	if _, e := readReportArchivePDF(ctx, db, otherAccount, publication1, student); e != nil {
		t.Fatalf("current wali cannot read archive: %v", e)
	}
	if _, err = db.ExecContext(ctx, "UPDATE siswa SET nama='Nama Baru Uji' WHERE id=?", student); err != nil {
		t.Fatal(err)
	}
	archivedStudents, e := listReportArchiveStudents(ctx, db, adminAccount, publication1)
	if e != nil || len(archivedStudents) != 1 || archivedStudents[0].Name != "Siswa Uji" {
		t.Fatalf("archived identity changed: %+v %v", archivedStudents, e)
	}
	// A student's transfer and later master-data changes must not rewrite a
	// previously published source or PDF for the original class.
	if err = SetLegerLock(ctx, db, adminAccount, period, class, false); err != nil {
		t.Fatal(err)
	}
	correctedScore := 94.0
	if err = CorrectLedger(ctx, db, adminAccount, period, class, LedgerCorrection{StudentID: student, Subject: "ipa", Score: &correctedScore}); err != nil {
		t.Fatalf("correct score after publication: %v", err)
	}
	if err = SetLegerLock(ctx, db, adminAccount, period, class, true); err != nil {
		t.Fatal(err)
	}
	correctedSource, correctedHash, e := captureReportArchiveSource(ctx, db, adminAccount, period, class)
	if e != nil || bytes.Equal(correctedSource, publishedSource) {
		t.Fatalf("corrected source was not updated: %v", e)
	}
	if id, v, replayErr := PublishReportArchiveOnce(ctx, db, adminAccount, period, class, publishHash, "", reportArchiveTemplateVersion, onceKey, onceUploads); replayErr != nil || id != publication1 || v != 1 {
		t.Fatalf("replay after source change: %d %d %v", id, v, replayErr)
	}
	correctedPDF := archiveTestPDF(1, 595, 842, "raport koreksi sintetis")
	publication5, version, e := publishReportArchive(ctx, db, adminAccount, period, class, correctedHash, "Koreksi nilai uji", []archiveUpload{{StudentID: student, PDF: correctedPDF}})
	if e != nil || version != 6 {
		t.Fatalf("publish correction: %d %v", version, e)
	}
	newFile, e := readReportArchivePDF(ctx, db, adminAccount, publication5, student)
	if e != nil || !bytes.Equal(newFile.Data, correctedPDF) || newFile.Name != "Nama Baru Uji" {
		t.Fatalf("corrected version mismatch: %v", e)
	}
	if err = SetLegerLock(ctx, db, adminAccount, period, class, false); err != nil {
		t.Fatal(err)
	}
	if ended, e := EndStudentMembership(ctx, db, student, class, period); e != nil || !ended {
		t.Fatalf("end original membership: %v, %v", ended, e)
	}
	insert("INSERT INTO master_kelas(kode) VALUES ('7B')")
	if err = AddStudent(ctx, db, StudentInput{NIS: "001", Name: "Nama Baru Uji", Gender: "L", Note: "Aktif", Class: "7B", Year: "2026/2027", Semester: "GANJIL"}); err != nil {
		t.Fatalf("transfer student: %v", err)
	}
	var oldSourceSize uint64
	var oldSourceHash []byte
	if err = db.QueryRowContext(ctx, "SELECT sumber_ukuran,sumber_sha256 FROM raport_penerbitan WHERE id=?", publication1).Scan(&oldSourceSize, &oldSourceHash); err != nil {
		t.Fatal(err)
	}
	parts, e := db.QueryContext(ctx, "SELECT urutan,data_bagian FROM raport_penerbitan_sumber_bagian WHERE penerbitan_id=? ORDER BY urutan", publication1)
	if e != nil {
		t.Fatal(e)
	}
	archivedSource, e := readArchiveParts(parts, oldSourceSize, oldSourceHash)
	if e != nil || !bytes.Equal(archivedSource, publishedSource) {
		t.Fatalf("published source changed after transfer: %v", e)
	}
	archivedPDF, e := readReportArchivePDF(ctx, db, adminAccount, publication1, student)
	if e != nil || !bytes.Equal(archivedPDF.Data, uploads[0].PDF) || archivedPDF.Name != "Siswa Uji" {
		t.Fatalf("published PDF changed after transfer: %v", e)
	}
	if _, err = db.ExecContext(ctx, "UPDATE raport_penerbitan_pdf_bagian SET data_bagian=CONCAT('X',SUBSTRING(data_bagian,2)) WHERE penerbitan_id=? AND siswa_id=? AND urutan=0", publication1, student); err != nil {
		t.Fatal(err)
	}
	if _, e := readReportArchivePDF(ctx, db, adminAccount, publication1, student); e == nil {
		t.Fatal("damaged PDF returned")
	}
	if other, e := readReportArchivePDF(ctx, db, adminAccount, publication5, student); e != nil || !bytes.Equal(other.Data, correctedPDF) {
		t.Fatalf("damage to version 1 affected version 5: %v", e)
	}
	if _, err = db.ExecContext(ctx, "UPDATE raport_penerbitan_pdf_bagian SET data_bagian=? WHERE penerbitan_id=? AND siswa_id=? AND urutan=0", uploads[0].PDF, publication1, student); err != nil {
		t.Fatal(err)
	}
	source := bytes.Repeat([]byte("sumber uji"), 110000)
	pdf := append([]byte("%PDF-1.4\n"), bytes.Repeat([]byte("pdf uji"), 160000)...)
	draft := reportArchiveDraft{PeriodID: period, ClassID: class, ActorID: actor, ActorName: "Admin Uji", Version: 100, TemplateVersion: "v1", SourceVersion: 1, Source: source, Documents: []reportArchiveDocument{{StudentID: student, NIS: "001", Name: "Siswa Uji", PDF: pdf}}}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	id, err := storeReportArchiveTx(ctx, tx, draft)
	if err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	var sourceSize, pdfSize uint64
	var sourceHash, pdfHash []byte
	if err = db.QueryRowContext(ctx, "SELECT sumber_ukuran,sumber_sha256 FROM raport_penerbitan WHERE id=?", id).Scan(&sourceSize, &sourceHash); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT pdf_ukuran,pdf_sha256 FROM raport_penerbitan_siswa WHERE penerbitan_id=? AND siswa_id=?", id, student).Scan(&pdfSize, &pdfHash); err != nil {
		t.Fatal(err)
	}
	read := func(query string, size uint64, hash []byte, args ...any) ([]byte, error) {
		rows, err := db.QueryContext(ctx, query, args...)
		if err != nil {
			return nil, err
		}
		return readArchiveParts(rows, size, hash)
	}
	gotSource, err := read("SELECT urutan,data_bagian FROM raport_penerbitan_sumber_bagian WHERE penerbitan_id=? ORDER BY urutan", sourceSize, sourceHash, id)
	if err != nil || !bytes.Equal(gotSource, source) {
		t.Fatalf("source mismatch: %v", err)
	}
	gotPDF, err := read("SELECT urutan,data_bagian FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=? ORDER BY urutan", pdfSize, pdfHash, id, student)
	if err != nil || !bytes.Equal(gotPDF, pdf) {
		t.Fatalf("PDF mismatch: %v", err)
	}
	draft.Version = 101
	tx, err = db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	otherID, err := storeReportArchiveTx(ctx, tx, draft)
	if err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	if err = tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM raport_penerbitan WHERE periode_id=? AND rombel_id=? AND versi IN (100,101)", period, class).Scan(&count); err != nil || count != 2 {
		t.Fatalf("versions not retained: %d %v", count, err)
	}
	if _, err = db.ExecContext(ctx, "UPDATE raport_penerbitan_pdf_bagian SET data_bagian=CONCAT('X',SUBSTRING(data_bagian,2)) WHERE penerbitan_id=? AND siswa_id=? AND urutan=1", id, student); err != nil {
		t.Fatal(err)
	}
	if _, err = read("SELECT urutan,data_bagian FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=? ORDER BY urutan", pdfSize, pdfHash, id, student); err == nil || !strings.Contains(err.Error(), "digest mismatch") {
		t.Fatalf("same-size corruption accepted: %v", err)
	}
	if _, err = db.ExecContext(ctx, "DELETE FROM raport_penerbitan_sumber_bagian WHERE penerbitan_id=? AND urutan=1", id); err != nil {
		t.Fatal(err)
	}
	if _, err = read("SELECT urutan,data_bagian FROM raport_penerbitan_sumber_bagian WHERE penerbitan_id=? ORDER BY urutan", sourceSize, sourceHash, id); err == nil {
		t.Fatal("missing source part accepted")
	}
	otherSource, err := read("SELECT urutan,data_bagian FROM raport_penerbitan_sumber_bagian WHERE penerbitan_id=? ORDER BY urutan", sourceSize, sourceHash, otherID)
	if err != nil || !bytes.Equal(otherSource, source) {
		t.Fatalf("damage to version 100 affected version 101 source: %v", err)
	}
	otherPDF, err := read("SELECT urutan,data_bagian FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=? ORDER BY urutan", pdfSize, pdfHash, otherID, student)
	if err != nil || !bytes.Equal(otherPDF, pdf) {
		t.Fatalf("damage to version 100 affected version 101 PDF: %v", err)
	}
	// A failure after inserting the header and source must be rolled back by the caller.
	draft.Version = 102
	draft.Documents[0].StudentID = student + 99999
	tx, err = db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = storeReportArchiveTx(ctx, tx, draft); err == nil {
		tx.Rollback()
		t.Fatal("unknown student accepted")
	}
	if err = tx.Rollback(); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM raport_penerbitan WHERE versi=102").Scan(&count); err != nil || count != 0 {
		t.Fatalf("partial archive survived rollback: %d %v", count, err)
	}
}
