package siswa

import (
	"net/http"
	"net/http/httptest"
	"radister/backend/models"
	"strings"
	"testing"
)

func TestSettingsRecoveryRejectsChangedOwner(t *testing.T) {
	c := Controller{}
	for _, handler := range []func(http.ResponseWriter, *http.Request, models.Account){c.ReadSettingsRecovery, c.ReserveSettingsRecovery, c.FinishSettingsRecovery, c.SaveReportSettings, c.SaveWaliReportSettings, c.ReadWaliSettingsOperation, c.CloseSettingsOperation} {
		r := httptest.NewRequest("PUT", "/", nil)
		r.Header.Set("X-Radister-Account", "11")
		w := httptest.NewRecorder()
		handler(w, r, models.Account{ID: 12, Admin: true})
		if w.Code != 409 {
			t.Fatalf("changed owner: %d", w.Code)
		}
	}
}
func TestSettingsRecoveryRejectsSecretField(t *testing.T) {
	r := httptest.NewRequest("PUT", "/", strings.NewReader(`{"key":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","kind":"admin","args":[],"password":"dilarang"}`))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-Radister-Account", "11")
	r.Header.Set("Idempotency-Key", strings.Repeat("a", 32))
	w := httptest.NewRecorder()
	Controller{}.ReserveSettingsRecovery(w, r, models.Account{ID: 11, Admin: true})
	if w.Code != 400 {
		t.Fatalf("secret field: %d", w.Code)
	}
}
