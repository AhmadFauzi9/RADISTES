package siswa

import (
	"net/http"
	"net/http/httptest"
	"radister/backend/models"
	"strings"
	"testing"
)

func TestWaliRecoveryRejectsWrongOwnerAndRole(t *testing.T) {
	c := Controller{}
	for _, handler := range []func(http.ResponseWriter, *http.Request, models.Account){c.ReadWaliRecovery, c.ReserveWaliRecovery, c.FinishWaliRecovery} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("X-Radister-Account", "11")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 12, Admin: true})
		if w.Code != 409 {
			t.Fatalf("wrong owner: %d", w.Code)
		}
	}
	for _, handler := range []func(http.ResponseWriter, *http.Request, models.Account){c.ReadWaliRecovery, c.ReserveWaliRecovery} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("X-Radister-Account", "11")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 11})
		if w.Code != 403 {
			t.Fatalf("non-admin: %d", w.Code)
		}
	}
}
func TestWaliRecoveryRejectsSecretFields(t *testing.T) {
	r := httptest.NewRequest("PUT", "/", strings.NewReader(`{"key":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","request":{"year":"2096/2097","semester":"GANJIL","rows":[],"password":"dilarang"}}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Radister-Account", "11")
	r.Header.Set("Idempotency-Key", strings.Repeat("a", 32))
	w := httptest.NewRecorder()
	Controller{}.ReserveWaliRecovery(w, r, models.Account{ID: 11, Admin: true})
	if w.Code != 400 {
		t.Fatalf("secret field: %d", w.Code)
	}
}
