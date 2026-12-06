package siswa

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radistes/backend/models"
)

func TestAcademicYearValidation(t *testing.T) {
	for _, tc := range []struct {
		value string
		valid bool
	}{
		{"2026/2027", true}, {"2026/2028", false}, {"2026-2027", false}, {"1899/1900", false}, {"2026/2026", false},
	} {
		if got := validAcademicYear(tc.value); got != tc.valid {
			t.Errorf("%q: got %v", tc.value, got)
		}
	}
}

func TestAcademicYearRequiresAdmin(t *testing.T) {
	c := Controller{}
	r := httptest.NewRequest(http.MethodPost, "/api/v1/tahun-ajaran", strings.NewReader(`{"nama":"2026/2027"}`))
	w := httptest.NewRecorder()
	c.AddAcademicYear(w, r, models.Account{})
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d", w.Code)
	}
}
