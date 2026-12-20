package siswa

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radister/backend/models"
	"radister/backend/services"
)

func TestArchiveFailurePreservesPDFReason(t *testing.T) {
	message := "PDF raport Siswa Fiktif (NIS UJI001): penanda akhir PDF (%%EOF) tidak ditemukan; berkas mungkin terpotong. Siapkan ulang penerbitan."
	res := httptest.NewRecorder()
	archiveFailure(res, services.StudentInputError(message))
	var body struct {
		Error string `json:"error"`
	}
	if err := json.Unmarshal(res.Body.Bytes(), &body); err != nil || res.Code != http.StatusUnprocessableEntity || body.Error != message {
		t.Fatalf("PDF rejection lost details: status=%d body=%s error=%v", res.Code, res.Body.String(), err)
	}
}

func TestArchiveFailurePreservesStoredPDFIntegrityDetails(t *testing.T) {
	broken := &services.ReportArchiveIntegrityError{PublicationID: 17, StudentID: 12, Version: 2, NIS: "UJI001", Name: "Siswa Fiktif", Reason: "isi berkas tidak lengkap: terbaca 10 dari 20 byte yang tercatat"}
	res := httptest.NewRecorder()
	archiveFailure(res, fmt.Errorf("read: %w", broken))
	var body struct {
		Error string `json:"error"`
	}
	if e := json.Unmarshal(res.Body.Bytes(), &body); e != nil || res.Code != http.StatusConflict || body.Error != broken.Error() {
		t.Fatalf("integrity details lost: %d %s %v", res.Code, res.Body.String(), e)
	}
	if res.Header().Get("Cache-Control") != "no-store" || res.Header().Get("Content-Type") == "application/pdf" {
		t.Fatal("invalid PDF response headers", res.Header())
	}
}

func TestArchiveHandlersRejectInvalidInput(t *testing.T) {
	controller := Controller{authorizeArchive: func(_ context.Context, actor models.Account, _, _ uint64) error {
		if !actor.Admin {
			return services.ErrGradeForbidden
		}
		return nil
	}}
	request := func(method, path string) *http.Request {
		r := httptest.NewRequest(method, path, nil)
		r.SetPathValue("id", "7")
		return r
	}
	res := httptest.NewRecorder()
	controller.PrepareReportArchive(res, request(http.MethodGet, "/?periode_id=5"), models.Account{})
	if res.Code != http.StatusForbidden {
		t.Fatalf("non-admin prepare: %d", res.Code)
	}
	res = httptest.NewRecorder()
	controller.PrepareReportArchive(res, request(http.MethodGet, "/?periode_id=x"), models.Account{Admin: true})
	if res.Code != http.StatusBadRequest {
		t.Fatalf("invalid period: %d", res.Code)
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, request(http.MethodPost, "/?periode_id=5"), models.Account{})
	if res.Code != http.StatusForbidden {
		t.Fatalf("non-admin upload: %d", res.Code)
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, request(http.MethodPost, "/?periode_id=5"), models.Account{Admin: true})
	if res.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("bad media type: %d", res.Code)
	}
	makeForm := func(write func(*multipart.Writer)) *http.Request {
		t.Helper()
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		write(writer)
		if err := writer.Close(); err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(http.MethodPost, "/?periode_id=5", &body)
		r.SetPathValue("id", "7")
		r.Header.Set("Content-Type", writer.FormDataContentType())
		return r
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) { _ = w.WriteField("sha256", "bad") }), models.Account{Admin: true})
	if res.Code != http.StatusBadRequest {
		t.Fatalf("bad hash: %d", res.Code)
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) { _ = w.WriteField("sha256", "x"); _ = w.WriteField("sha256", "y") }), models.Account{Admin: true})
	if res.Code != http.StatusBadRequest {
		t.Fatalf("duplicate hash: %d", res.Code)
	}
	for _, version := range []string{"", "raport-sts-v0", "raport-sts-v1", "raport-sts-v2"} {
		res = httptest.NewRecorder()
		controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {
			_ = w.WriteField("sha256", strings.Repeat("a", 64))
			if version != "" {
				_ = w.WriteField("template_versi", version)
			}
		}), models.Account{Admin: true})
		if res.Code != http.StatusUnprocessableEntity {
			t.Fatalf("template %q: %d", version, res.Code)
		}
	}
	for _, fingerprint := range []string{"", strings.Repeat("0", 64)} {
		res = httptest.NewRecorder()
		controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {
			_ = w.WriteField("sha256", strings.Repeat("a", 64))
			_ = w.WriteField("template_versi", "raport-sts-v3")
			if fingerprint != "" {
				_ = w.WriteField("template_sidik", fingerprint)
			}
		}), models.Account{Admin: true})
		if res.Code != http.StatusUnprocessableEntity || !strings.Contains(res.Body.String(), "Template tidak sinkron") {
			t.Fatalf("fingerprint %q: %d %s", fingerprint, res.Code, res.Body.String())
		}
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {
		_ = w.WriteField("template_versi", "raport-sts-v3")
		_ = w.WriteField("template_versi", "raport-sts-v3")
	}), models.Account{Admin: true})
	if res.Code != http.StatusBadRequest {
		t.Fatalf("duplicate template: %d", res.Code)
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {
		f, e := w.CreateFormFile("dokumen", "invalid.pdf")
		if e != nil {
			t.Fatal(e)
		}
		_, _ = f.Write([]byte("%PDF-test"))
	}), models.Account{Admin: true})
	if res.Code != http.StatusBadRequest {
		t.Fatalf("bad student ID: %d", res.Code)
	}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {
		f, e := w.CreateFormFile("dokumen", "1.pdf")
		if e != nil {
			t.Fatal(e)
		}
		_, _ = f.Write(make([]byte, archivePDFLimit+1))
	}), models.Account{Admin: true})
	if res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized PDF: %d", res.Code)
	}
	archiveUploadSlots <- struct{}{}
	archiveUploadSlots <- struct{}{}
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {}), models.Account{Admin: true})
	<-archiveUploadSlots
	<-archiveUploadSlots
	if res.Code != http.StatusTooManyRequests {
		t.Fatalf("upload concurrency: %d", res.Code)
	}
}

func TestArchiveUploadLimits(t *testing.T) {
	c := Controller{authorizeArchive: func(context.Context, models.Account, uint64, uint64) error { return nil }}
	for _, tc := range []struct {
		name              string
		count, size, want int
		message           string
	}{
		{"101 dokumen", 101, 1, http.StatusBadRequest, "jumlah PDF"},
		{"tepat 100 MB melewati pemeriksaan ukuran", 5, 20_000_000, http.StatusBadRequest, "Hash sumber"},
		{"total lebih dari 100 MB", 5, 20_000_001, http.StatusRequestEntityTooLarge, "terlalu besar"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var body bytes.Buffer
			w := multipart.NewWriter(&body)
			data := make([]byte, tc.size)
			for i := 0; i < tc.count; i++ {
				f, err := w.CreateFormFile("dokumen", fmt.Sprintf("%d.pdf", i+1))
				if err != nil {
					t.Fatal(err)
				}
				if _, err := f.Write(data); err != nil {
					t.Fatal(err)
				}
			}
			if err := w.Close(); err != nil {
				t.Fatal(err)
			}
			r := httptest.NewRequest(http.MethodPost, "/?periode_id=5", &body)
			r.SetPathValue("id", "7")
			r.Header.Set("Content-Type", w.FormDataContentType())
			res := httptest.NewRecorder()
			c.PublishReportArchive(res, r, models.Account{Admin: true})
			if res.Code != tc.want {
				t.Fatalf("status %d, ingin %d: %s", res.Code, tc.want, res.Body.String())
			}
			if !strings.Contains(res.Body.String(), tc.message) {
				t.Fatalf("pesan tidak sesuai: %s", res.Body.String())
			}
		})
	}
}
