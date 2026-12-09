package wali

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radistes/backend/models"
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
