package auth

import (
	"net/http"
	"net/http/httptest"
	"radister/backend/models"
	"strings"
	"testing"
)

func TestProfileRecoveryRequiresOwner(t *testing.T) {
	c := Controller{}
	for _, handler := range []func(http.ResponseWriter, *http.Request, models.Account){c.ReadProfileRecovery, c.ReserveProfileRecovery, c.FinishProfileRecovery, c.ProfileOperation, c.CloseProfileOperation} {
		r := httptest.NewRequest("PUT", "/", nil)
		r.Header.Set("X-Radister-Account", "11")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 12})
		if w.Code != 409 {
			t.Fatalf("changed account: %d", w.Code)
		}
	}
}
func TestProfileRecoveryRejectsPasswordField(t *testing.T) {
	r := httptest.NewRequest("PUT", "/", strings.NewReader(`{"key":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","kind":"password","args":[],"password":"dilarang"}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Radister-Account", "11")
	r.Header.Set("Idempotency-Key", strings.Repeat("a", 32))
	w := httptest.NewRecorder()
	(&Controller{}).ReserveProfileRecovery(w, r, models.Account{ID: 11})
	if w.Code != 400 {
		t.Fatalf("password field accepted: %d", w.Code)
	}
}
