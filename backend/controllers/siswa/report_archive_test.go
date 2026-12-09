package siswa

import (
	"bytes"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radistes/backend/models"
)

func TestArchiveHandlersRejectInvalidInput(t *testing.T) {
	controller := Controller{}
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
	for _, version := range []string{"", "raport-sts-v0", "raport-sts-v2"} {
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
	res = httptest.NewRecorder()
	controller.PublishReportArchive(res, makeForm(func(w *multipart.Writer) {
		_ = w.WriteField("template_versi", "raport-sts-v1")
		_ = w.WriteField("template_versi", "raport-sts-v1")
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
