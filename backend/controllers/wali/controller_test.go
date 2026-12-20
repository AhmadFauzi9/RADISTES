package wali

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radister/backend/models"
)

func TestSaveRequiresOriginalAssignment(t *testing.T) {
	r := httptest.NewRequest(http.MethodPost, "/api/v1/wali/penugasan", strings.NewReader(`{"rows":[{"rombel":"7A","nama":"Wali Uji"}]}`))
	r.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	Controller{}.Save(w, r, models.Account{Admin: true})
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("status %d", w.Code)
	}
}

func TestSaveRequiresAdmin(t *testing.T) {
	r := httptest.NewRequest(http.MethodPost, "/api/v1/wali/penugasan", strings.NewReader(`{}`))
	w := httptest.NewRecorder()
	Controller{}.Save(w, r, models.Account{ID: 12, Admin: false})
	if w.Code != http.StatusForbidden {
		t.Fatalf("non-admin status %d", w.Code)
	}
}

func TestWaliMutationRejectsChangedAccount(t *testing.T) {
	c := Controller{}
	for _, handler := range []func(http.ResponseWriter, *http.Request, models.Account){c.Save, c.Import} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(`{}`))
		r.Header.Set("X-Radister-Account", "11")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 12, Admin: true})
		if w.Code != 409 {
			t.Fatalf("wrong account: %d", w.Code)
		}
	}
}

func TestImportRequiresAdminAndOriginalAssignment(t *testing.T) {
	request := func(body string) *http.Request {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/wali/penugasan/impor", strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
		return r
	}
	w := httptest.NewRecorder()
	Controller{}.Import(w, request(`{}`), models.Account{})
	if w.Code != http.StatusForbidden {
		t.Fatalf("non-admin status %d", w.Code)
	}
	w = httptest.NewRecorder()
	Controller{}.Import(w, request(`{"rows":[{"row":2,"assignment":{"rombel":"7A","nama":"Guru"}}]}`), models.Account{Admin: true})
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("missing baseline status %d", w.Code)
	}
}
