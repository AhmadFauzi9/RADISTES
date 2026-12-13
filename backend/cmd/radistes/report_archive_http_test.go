package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"radistes/backend/middleware"
	"radistes/backend/migrations"
	"radistes/backend/models"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
	"radistes/backend/third_party/mysql"
)

// Exercise the real router with an isolated database and authenticated sessions.
func TestArchiveHTTPMariaDB(t *testing.T) {
	dsn := os.Getenv("RADISTES_ARCHIVE_HTTP_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set RADISTES_ARCHIVE_HTTP_TEST_DB_DSN to a fresh _test_dev database")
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
	var n int
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()").Scan(&n); err != nil || n != 0 {
		t.Fatal("database must be empty")
	}
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	const password = "PasswordUji123!"
	if err = seed.Demo(ctx, db, cfg.DBName, password); err != nil {
		t.Fatal(err)
	}
	if _, err = services.SaveSubjectCatalog(ctx, db, []services.SubjectCatalogItem{{ID: "ipa", Code: "IPA", Name: "Sains Uji", Active: true}}, 0); err != nil {
		t.Fatal(err)
	}
	const testLogo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aL8AAAAASUVORK5CYII="
	if _, err = services.SaveReportSettings(ctx, db, map[string]string{"namaMadrasah": "Sekolah Uji", "judulRaport": "Raport Uji", "tglRaport": "1 Januari", "kepalaMadrasah": "Kepala Uji", "semester": "GANJIL", "logoKop": testLogo}, 0); err != nil {
		t.Fatal(err)
	}
	var period, class uint64
	if err = db.QueryRowContext(ctx, "SELECT p.id,r.id FROM periode_penilaian p JOIN rombel r ON r.tahun_ajaran_id=p.tahun_ajaran_id WHERE r.kode='7A'").Scan(&period, &class); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai) SELECT periode_id,rombel_id,siswa_id,'ipa',80 FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=?", period, class); err != nil {
		t.Fatal(err)
	}
	if err = services.SetLegerLock(ctx, db, models.Account{Admin: true}, period, class, true); err != nil {
		t.Fatal(err)
	}
	login := func(username string) string {
		t.Helper()
		token, _, e := services.Login(ctx, db, username, password)
		if e != nil {
			t.Fatal(e)
		}
		return token
	}
	admin, wali, guru := login("admin-demo"), login("wali-demo"), login("guru-demo")
	mux := routes.NewWithRecovery(db, false, nil)
	operationCounter := 0
	call := func(method, path, token, contentType string, body []byte) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(method, path, bytes.NewReader(body))
		if token != "" {
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		if contentType != "" {
			r.Header.Set("Content-Type", contentType)
		}
		if method == http.MethodPost && strings.Contains(path, "/arsip-raport?") {
			operationCounter++
			r.Header.Set("Idempotency-Key", fmt.Sprintf("archive-http-key-%08d", operationCounter))
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	callOnce := func(path, token, contentType string, body []byte, key string) *httptest.ResponseRecorder {
		t.Helper()
		r := httptest.NewRequest(http.MethodPost, path, bytes.NewReader(body))
		if token != "" {
			r.AddCookie(&http.Cookie{Name: middleware.SessionCookie, Value: token})
		}
		r.Header.Set("Content-Type", contentType)
		r.Header.Set("Idempotency-Key", key)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	// These endpoints expose teacher credentials or mutate shared master data.
	// Verify the real session middleware and handlers with both non-admin roles.
	for _, endpoint := range []struct{ method, path string }{
		{http.MethodGet, "/api/v1/akun-guru"},
		{http.MethodPost, "/api/v1/akun-guru/siapkan"},
		{http.MethodPost, "/api/v1/akun-guru/guru-uji/password-sementara"},
		{http.MethodGet, "/api/v1/guru"},
		{http.MethodPost, "/api/v1/guru"},
		{http.MethodDelete, "/api/v1/guru/1"},
		{http.MethodPost, "/api/v1/guru-mapel"},
		{http.MethodDelete, "/api/v1/guru-mapel/1"},
		{http.MethodPut, "/api/v1/mata-pelajaran"},
		{http.MethodPut, "/api/v1/pengaturan-raport"},
		{http.MethodPost, "/api/v1/siswa"},
		{http.MethodPost, "/api/v1/siswa/impor"},
		{http.MethodGet, "/api/v1/siswa/riwayat-keanggotaan?periode_id=1"},
		{http.MethodDelete, "/api/v1/siswa/1/keanggotaan?periode_id=1&rombel_id=1"},
		{http.MethodPost, "/api/v1/wali/penugasan"},
	} {
		if r := call(endpoint.method, endpoint.path, "", "application/json", []byte(`{}`)); r.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous %s %s: %d", endpoint.method, endpoint.path, r.Code)
		}
		for _, token := range []string{wali, guru} {
			if r := call(endpoint.method, endpoint.path, token, "application/json", []byte(`{}`)); r.Code != http.StatusForbidden {
				t.Fatalf("non-admin %s %s: %d", endpoint.method, endpoint.path, r.Code)
			}
		}
	}
	if r := call(http.MethodGet, "/api/v1/akun-guru", admin, "", nil); r.Code != http.StatusOK {
		t.Fatalf("admin teacher accounts: %d", r.Code)
	}
	// A second synthetic class verifies that teachers cannot read another
	// teacher's assignments, roster, or grades by changing URL identifiers.
	classResult, err := db.ExecContext(ctx, `INSERT INTO rombel(tahun_ajaran_id,kode) SELECT tahun_ajaran_id,'7B' FROM periode_penilaian WHERE id=?`, period)
	if err != nil {
		t.Fatal(err)
	}
	classB, err := classResult.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	for _, row := range []struct {
		username string
		classID  uint64
	}{{"guru-demo", class}, {"wali-demo", uint64(classB)}} {
		if _, err = db.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel(periode_id,guru_id,rombel_id,mapel_kode) SELECT ?,guru_id,?,'ipa' FROM akun WHERE username=?`, period, row.classID, row.username); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai) SELECT periode_id,rombel_id,siswa_id,'mapel-lain',77 FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=?`, period, class); err != nil {
		t.Fatal(err)
	}
	assignmentsPath := fmt.Sprintf("/api/v1/guru-mapel?periode_id=%d", period)
	for _, item := range []struct{ token, own, other string }{{guru, "7A", "7B"}, {wali, "7B", "7A"}} {
		r := call(http.MethodGet, assignmentsPath, item.token, "", nil)
		if r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"rombel":"`+item.own+`"`) || strings.Contains(r.Body.String(), `"rombel":"`+item.other+`"`) {
			t.Fatalf("teacher assignment scope %s: %d %s", item.own, r.Code, r.Body.String())
		}
	}
	for _, suffix := range []string{"siswa", "leger"} {
		own := fmt.Sprintf("/api/v1/rombel/%d/%s?periode_id=%d", class, suffix, period)
		other := fmt.Sprintf("/api/v1/rombel/%d/%s?periode_id=%d", classB, suffix, period)
		if r := call(http.MethodGet, own, guru, "", nil); r.Code != http.StatusOK {
			t.Fatalf("assigned teacher %s: %d", suffix, r.Code)
		}
		if r := call(http.MethodGet, other, guru, "", nil); r.Code != http.StatusForbidden {
			t.Fatalf("unassigned teacher %s: %d", suffix, r.Code)
		}
	}
	ledgerPath := fmt.Sprintf("/api/v1/rombel/%d/leger?periode_id=%d", class, period)
	if r := call(http.MethodGet, ledgerPath, guru, "", nil); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"mapel_kode":"ipa"`) || strings.Contains(r.Body.String(), `"mapel_kode":"mapel-lain"`) {
		t.Fatalf("teacher grade scope: %d %s", r.Code, r.Body.String())
	}
	if r := call(http.MethodGet, ledgerPath, wali, "", nil); r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `"mapel_kode":"mapel-lain"`) {
		t.Fatalf("wali grade scope: %d %s", r.Code, r.Body.String())
	}
	base := fmt.Sprintf("/api/v1/rombel/%d/arsip-raport", class)
	query := fmt.Sprintf("?periode_id=%d", period)
	settings := map[string]string{"namaMadrasah": "Sekolah Uji", "judulRaport": "Raport Uji", "tglRaport": "1 Januari", "kepalaMadrasah": "Kepala Uji", "semester": "GANJIL", "logoKop": testLogo, "wajibAbsensi": "true"}
	if _, err = services.SaveReportSettings(ctx, db, settings, 1); err != nil {
		t.Fatal(err)
	}
	for _, token := range []string{admin, wali} {
		if r := call(http.MethodGet, base+"/sumber"+query, token, "", nil); r.Code != http.StatusUnprocessableEntity || !strings.Contains(r.Body.String(), "NIS") || !strings.Contains(r.Body.String(), "sakit") {
			t.Fatalf("required attendance accepted: %d %s", r.Code, r.Body.String())
		}
	}
	if r := call(http.MethodGet, base+"/sumber"+query, guru, "", nil); r.Code != http.StatusForbidden {
		t.Fatalf("teacher can read source: %d", r.Code)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO data_pendukung_raport(periode_id,rombel_id,siswa_id,data_json,revisi) SELECT periode_id,rombel_id,siswa_id,'{"absensi":{"sakit":0,"izin":0,"alpa":0}}',1 FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=?`, period, class); err != nil {
		t.Fatal(err)
	}
	if r := call(http.MethodGet, base+"/sumber"+query, wali, "", nil); r.Code != http.StatusOK {
		t.Fatalf("zero attendance rejected: %d %s", r.Code, r.Body.String())
	}
	delete(settings, "wajibAbsensi")
	if _, err = services.SaveReportSettings(ctx, db, settings, 2); err != nil {
		t.Fatal(err)
	}
	if r := call(http.MethodGet, base+"/sumber"+query, "", "", nil); r.Code != 401 {
		t.Fatalf("anonymous source: %d", r.Code)
	}
	if r := call(http.MethodGet, base+"/sumber"+query, wali, "", nil); r.Code != http.StatusOK {
		t.Fatalf("assigned wali source: %d %s", r.Code, r.Body.String())
	}
	if r := call(http.MethodGet, base+"/sumber"+query, guru, "", nil); r.Code != http.StatusForbidden {
		t.Fatalf("unassigned teacher source: %d", r.Code)
	}
	prepared := call(http.MethodGet, base+"/sumber"+query, admin, "", nil)
	if prepared.Code != 200 {
		t.Fatalf("prepare: %d %s", prepared.Code, prepared.Body.String())
	}
	var source struct {
		SHA256 string `json:"sha256"`
		Source struct {
			Students []struct {
				ID uint64 `json:"id"`
			} `json:"siswa"`
		} `json:"sumber"`
	}
	if err = json.Unmarshal(prepared.Body.Bytes(), &source); err != nil || len(source.Source.Students) != 2 || len(source.SHA256) != 64 {
		t.Fatalf("source: %+v %v", source, err)
	}
	pdf := []byte("%PDF-1.4\ncontoh sintetis\n%%EOF\n")
	form := func(hash, reason, template string, ids []uint64) ([]byte, string) {
		t.Helper()
		var buf bytes.Buffer
		writer := multipart.NewWriter(&buf)
		if e := writer.WriteField("sha256", hash); e != nil {
			t.Fatal(e)
		}
		if e := writer.WriteField("template_versi", template); e != nil {
			t.Fatal(e)
		}
		if e := writer.WriteField("template_sidik", services.ReportArchiveTemplateFingerprint); e != nil {
			t.Fatal(e)
		}
		if reason != "" {
			if e := writer.WriteField("alasan", reason); e != nil {
				t.Fatal(e)
			}
		}
		for _, id := range ids {
			part, e := writer.CreateFormFile("dokumen", fmt.Sprintf("%d.pdf", id))
			if e != nil {
				t.Fatal(e)
			}
			if _, e = part.Write(pdf); e != nil {
				t.Fatal(e)
			}
		}
		if e := writer.Close(); e != nil {
			t.Fatal(e)
		}
		return buf.Bytes(), writer.FormDataContentType()
	}
	ids := []uint64{source.Source.Students[0].ID, source.Source.Students[1].ID}
	for _, template := range []string{"", "raport-sts-v0", "raport-sts-v1", "raport-sts-v2"} {
		body, ctype := form(source.SHA256, "", template, ids)
		if r := call(http.MethodPost, base+query, admin, ctype, body); r.Code != 422 {
			t.Fatalf("unsupported template %q: %d %s", template, r.Code, r.Body.String())
		}
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM raport_penerbitan").Scan(&n); err != nil || n != 0 {
		t.Fatalf("rejected template created archive: %d %v", n, err)
	}
	body, ctype := form(source.SHA256, "", "raport-sts-v3", ids[:1])
	if r := call(http.MethodPost, base+query, admin, ctype, body); r.Code != 422 {
		t.Fatalf("incomplete upload: %d %s", r.Code, r.Body.String())
	}
	body, ctype = form(source.SHA256, "", "raport-sts-v3", ids)
	if r := call(http.MethodPost, base+query, guru, ctype, body); r.Code != 403 {
		t.Fatalf("non-wali publication: %d", r.Code)
	}
	operationKey := "uji-penerbitan-http-0001"
	result := callOnce(base+query, wali, ctype, body, operationKey)
	if result.Code != 201 {
		t.Fatalf("publish: %d %s", result.Code, result.Body.String())
	}
	var published struct {
		ID      uint64 `json:"id"`
		Version uint32 `json:"versi"`
	}
	if err = json.Unmarshal(result.Body.Bytes(), &published); err != nil || published.ID == 0 || published.Version != 1 {
		t.Fatalf("published: %+v %v", published, err)
	}
	if replay := callOnce(base+query, wali, ctype, body, operationKey); replay.Code != 201 || replay.Body.String() != result.Body.String() {
		t.Fatalf("replay: %d %s", replay.Code, replay.Body.String())
	}
	if status := call(http.MethodGet, "/api/v1/operasi-arsip-raport/"+operationKey, wali, "", nil); status.Code != 200 || !strings.Contains(status.Body.String(), `"versi":1`) {
		t.Fatalf("operation status: %d %s", status.Code, status.Body.String())
	}
	if status := call(http.MethodGet, "/api/v1/operasi-arsip-raport/"+operationKey, guru, "", nil); status.Code != 404 {
		t.Fatalf("operation leaked: %d", status.Code)
	}
	if r := call(http.MethodGet, base+query, wali, "", nil); r.Code != 200 || !strings.Contains(r.Body.String(), `"versi":1`) {
		t.Fatalf("wali list: %d %s", r.Code, r.Body.String())
	}
	archiveList := call(http.MethodGet, base+query, admin, "", nil)
	var listed struct {
		Versions []struct {
			PublishedAt string `json:"diterbitkan_pada"`
		} `json:"versi"`
	}
	if err = json.Unmarshal(archiveList.Body.Bytes(), &listed); err != nil || len(listed.Versions) != 1 {
		t.Fatalf("archive list: %d %s %v", archiveList.Code, archiveList.Body.String(), err)
	}
	publishedAt, err := time.Parse(time.RFC3339Nano, listed.Versions[0].PublishedAt)
	if err != nil {
		t.Fatalf("publication time should be UTC: %q %v", listed.Versions[0].PublishedAt, err)
	}
	if delta := time.Since(publishedAt); delta < -time.Minute || delta > time.Minute {
		t.Fatalf("publication time does not match current UTC time: %q (delta %v)", listed.Versions[0].PublishedAt, delta)
	}
	if r := call(http.MethodGet, base+query, guru, "", nil); r.Code != 403 {
		t.Fatalf("guru list: %d", r.Code)
	}
	studentPath := fmt.Sprintf("/api/v1/arsip-raport/%d/siswa", published.ID)
	for _, path := range []string{base + query, studentPath, fmt.Sprintf("%s/%d", studentPath, ids[0])} {
		if r := call(http.MethodGet, path, "", "", nil); r.Code != http.StatusUnauthorized {
			t.Fatalf("anonymous archive read %s: %d", path, r.Code)
		}
	}
	if r := call(http.MethodGet, studentPath, guru, "", nil); r.Code != http.StatusForbidden {
		t.Fatalf("guru student list: %d", r.Code)
	}
	if r := call(http.MethodGet, studentPath, wali, "", nil); r.Code != 200 || !strings.Contains(r.Body.String(), "Siswa Uji Satu") {
		t.Fatalf("student list: %d %s", r.Code, r.Body.String())
	}
	pdfPath := fmt.Sprintf("%s/%d", studentPath, ids[0])
	got := call(http.MethodGet, pdfPath, wali, "", nil)
	if got.Code != 200 || !bytes.Equal(got.Body.Bytes(), pdf) || got.Header().Get("Content-Type") != "application/pdf" || got.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("PDF: %d %s", got.Code, got.Body.String())
	}
	correctedBirthplace := "Kota Sintetis Baru"
	if err = services.EditStudent(ctx, db, models.Account{Admin: true}, ids[0], class, period, models.Biodata{TempatLahir: &correctedBirthplace}, nil); err != nil {
		t.Fatalf("correct biodata while locked: %v", err)
	}
	updatedSource := call(http.MethodGet, base+"/sumber"+query, admin, "", nil)
	var corrected struct {
		SHA256 string `json:"sha256"`
	}
	if err = json.Unmarshal(updatedSource.Body.Bytes(), &corrected); err != nil || updatedSource.Code != http.StatusOK || corrected.SHA256 == source.SHA256 || !strings.Contains(updatedSource.Body.String(), correctedBirthplace) {
		t.Fatalf("corrected source: %d %s %v", updatedSource.Code, updatedSource.Body.String(), err)
	}
	if archived := call(http.MethodGet, pdfPath, wali, "", nil); archived.Code != http.StatusOK || !bytes.Equal(archived.Body.Bytes(), pdf) {
		t.Fatalf("old archive changed after biodata correction: %d", archived.Code)
	}
	staleBiodataBody, staleBiodataType := form(source.SHA256, "Koreksi biodata", "raport-sts-v3", ids)
	if stale := call(http.MethodPost, base+query, admin, staleBiodataType, staleBiodataBody); stale.Code != http.StatusUnprocessableEntity {
		t.Fatalf("stale source after biodata correction: %d %s", stale.Code, stale.Body.String())
	}
	if r := call(http.MethodGet, pdfPath, guru, "", nil); r.Code != 403 {
		t.Fatalf("guru download: %d", r.Code)
	}
	var originalWali, replacement uint64
	if err = db.QueryRowContext(ctx, "SELECT guru_id FROM penugasan_wali WHERE periode_id=? AND rombel_id=?", period, class).Scan(&originalWali); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRowContext(ctx, "SELECT guru_id FROM akun WHERE username='guru-demo'").Scan(&replacement); err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, "UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?", replacement, period, class); err != nil {
		t.Fatal(err)
	}
	if r := call(http.MethodPost, base+query, wali, ctype, body); r.Code != http.StatusForbidden {
		t.Fatalf("former wali publication after reassignment: %d", r.Code)
	}
	for _, path := range []string{base + query, studentPath} {
		if r := call(http.MethodGet, path, wali, "", nil); r.Code != http.StatusForbidden {
			t.Fatalf("former wali archive read %s: %d", path, r.Code)
		}
		if r := call(http.MethodGet, path, guru, "", nil); r.Code != http.StatusOK {
			t.Fatalf("replacement wali archive read %s: %d", path, r.Code)
		}
	}
	if r := call(http.MethodGet, pdfPath, wali, "", nil); r.Code != 403 {
		t.Fatalf("former wali download after reassignment: %d", r.Code)
	}
	if r := call(http.MethodGet, pdfPath, guru, "", nil); r.Code != 200 || !bytes.Equal(r.Body.Bytes(), pdf) {
		t.Fatalf("replacement wali download: %d", r.Code)
	}
	if _, err = db.ExecContext(ctx, "UPDATE penugasan_wali SET guru_id=? WHERE periode_id=? AND rombel_id=?", originalWali, period, class); err != nil {
		t.Fatal(err)
	}
	if r := call(http.MethodPost, base+query, admin, ctype, body); r.Code != 422 {
		t.Fatalf("missing republication reason: %d", r.Code)
	}
	if _, err = services.SaveReportSettings(ctx, db, map[string]string{"namaMadrasah": "Sekolah Baru", "judulRaport": "Raport Uji", "tglRaport": "1 Januari", "kepalaMadrasah": "Kepala Uji", "semester": "GANJIL", "logoKop": testLogo}, 3); err != nil {
		t.Fatal(err)
	}
	body, ctype = form(source.SHA256, "Koreksi uji", "raport-sts-v3", ids)
	if r := call(http.MethodPost, base+query, admin, ctype, body); r.Code != 422 {
		t.Fatalf("stale source: %d", r.Code)
	}
	if err = db.QueryRowContext(ctx, "SELECT COUNT(*) FROM raport_penerbitan").Scan(&n); err != nil || n != 1 {
		t.Fatalf("partial publication: %d %v", n, err)
	}
	freshPreparation := call(http.MethodGet, base+"/sumber"+query, admin, "", nil)
	var fresh struct {
		SHA256 string `json:"sha256"`
	}
	if err = json.Unmarshal(freshPreparation.Body.Bytes(), &fresh); err != nil || freshPreparation.Code != http.StatusOK || !strings.Contains(freshPreparation.Body.String(), correctedBirthplace) {
		t.Fatalf("prepare after correction: %d %s %v", freshPreparation.Code, freshPreparation.Body.String(), err)
	}
	correctedBody, correctedType := form(fresh.SHA256, "Perbaikan biodata", "raport-sts-v3", ids)
	correctedPublication := call(http.MethodPost, base+query, admin, correctedType, correctedBody)
	var secondPublished struct {
		ID      uint64 `json:"id"`
		Version uint32 `json:"versi"`
	}
	if err = json.Unmarshal(correctedPublication.Body.Bytes(), &secondPublished); err != nil || correctedPublication.Code != http.StatusCreated || secondPublished.ID == 0 || secondPublished.Version != 2 {
		t.Fatalf("publish after correction: %d %s %v", correctedPublication.Code, correctedPublication.Body.String(), err)
	}
	if original := call(http.MethodGet, pdfPath, wali, "", nil); original.Code != http.StatusOK || !bytes.Equal(original.Body.Bytes(), pdf) {
		t.Fatalf("original PDF changed after republication: %d", original.Code)
	}
	if _, err = db.ExecContext(ctx, "UPDATE raport_penerbitan_pdf_bagian SET data_bagian=CONCAT('X',SUBSTRING(data_bagian,2)) WHERE penerbitan_id=? AND siswa_id=? AND urutan=0", published.ID, ids[0]); err != nil {
		t.Fatal(err)
	}
	if r := call(http.MethodGet, pdfPath, wali, "", nil); r.Code != 500 || r.Header().Get("Content-Type") == "application/pdf" {
		t.Fatalf("corrupted download: %d", r.Code)
	}
	// A later version contains only one of the two students; another class
	// must not change either student's status in this class.
	newVersion, err := db.ExecContext(ctx, `INSERT INTO raport_penerbitan(periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,alasan,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) SELECT periode_id,rombel_id,3,diterbitkan_oleh,UTC_TIMESTAMP(6),'Uji','raport-sts-v3',sumber_versi,sumber_sha256,sumber_ukuran FROM raport_penerbitan WHERE id=?`, published.ID)
	if err != nil {
		t.Fatal(err)
	}
	newID, err := newVersion.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO raport_penerbitan_siswa(penerbitan_id,siswa_id,nis,nama,pdf_sha256,pdf_ukuran) SELECT ?,siswa_id,nis,nama,pdf_sha256,pdf_ukuran FROM raport_penerbitan_siswa WHERE penerbitan_id=? AND siswa_id=?`, newID, published.ID, ids[0]); err != nil {
		t.Fatal(err)
	}
	otherClassVersion, err := db.ExecContext(ctx, `INSERT INTO raport_penerbitan(periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,alasan,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) SELECT periode_id,?,3,diterbitkan_oleh,UTC_TIMESTAMP(6),'Uji','raport-sts-v3',sumber_versi,sumber_sha256,sumber_ukuran FROM raport_penerbitan WHERE id=?`, classB, published.ID)
	if err != nil {
		t.Fatal(err)
	}
	otherID, err := otherClassVersion.LastInsertId()
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, `INSERT INTO raport_penerbitan_siswa(penerbitan_id,siswa_id,nis,nama,pdf_sha256,pdf_ukuran) SELECT ?,siswa_id,nis,nama,pdf_sha256,pdf_ukuran FROM raport_penerbitan_siswa WHERE penerbitan_id=? AND siswa_id=?`, otherID, published.ID, ids[1]); err != nil {
		t.Fatal(err)
	}
	studentList := call(http.MethodGet, fmt.Sprintf("/api/v1/arsip-raport/%d/siswa", secondPublished.ID), admin, "", nil)
	var marked struct {
		Students []struct {
			ID     uint64 `json:"siswa_id"`
			Latest bool   `json:"terbaru_siswa"`
		} `json:"siswa"`
	}
	if err = json.Unmarshal(studentList.Body.Bytes(), &marked); err != nil || studentList.Code != http.StatusOK || len(marked.Students) != 2 {
		t.Fatalf("student status list: %d %s %v", studentList.Code, studentList.Body.String(), err)
	}
	latest := map[uint64]bool{}
	for _, student := range marked.Students {
		latest[student.ID] = student.Latest
	}
	if latest[ids[0]] || !latest[ids[1]] {
		t.Fatalf("incorrect per-student statuses: %+v", latest)
	}
}
