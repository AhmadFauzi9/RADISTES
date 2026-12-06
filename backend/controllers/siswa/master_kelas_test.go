package siswa

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radistes/backend/models"
)

func TestMasterClassValidationAndPermissions(t *testing.T) {
	controller := Controller{}
	for _, tc := range []struct {
		name  string
		body  string
		admin bool
		want  int
	}{
		{"non admin", `{"tahun_ajaran":"2026/2027","kode":"7A"}`, false, http.StatusForbidden},
		{"invalid level", `{"tahun_ajaran":"2026/2027","kode":"6A"}`, true, http.StatusUnprocessableEntity},
		{"invalid section", `{"tahun_ajaran":"2026/2027","kode":"7AA"}`, true, http.StatusUnprocessableEntity},
		{"invalid year", `{"tahun_ajaran":"2026","kode":"7A"}`, true, http.StatusUnprocessableEntity},
	} {
		t.Run(tc.name, func(t *testing.T) {
			request := httptest.NewRequest(http.MethodPost, "/api/v1/master-kelas", strings.NewReader(tc.body))
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			controller.AddMasterClass(response, request, models.Account{Admin: tc.admin})
			if response.Code != tc.want {
				t.Fatalf("status = %d, want %d", response.Code, tc.want)
			}
		})
	}
}
