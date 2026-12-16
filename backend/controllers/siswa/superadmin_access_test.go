package siswa

import (
	"net/http"
	"net/http/httptest"
	"radister/backend/models"
	"strings"
	"testing"
)

func TestPermanentTeacherDeleteRequiresSuperadmin(t *testing.T) {
	for _, actor := range []models.Account{{ID: 1, Admin: true}, {ID: 2}} {
		for _, query := range []string{"?permanen=1", "?permanen=1&beserta_penugasan=1", ""} {
			request := httptest.NewRequest(http.MethodDelete, "/api/v1/guru/50"+query, nil)
			request.SetPathValue("id", "50")
			response := httptest.NewRecorder()
			Controller{}.DeleteTeacher(response, request, actor)
			if response.Code != http.StatusForbidden {
				t.Fatalf("got %d", response.Code)
			}
		}
	}
}

func TestTeacherDeletionRequiresNote(t *testing.T) {
	for _, query := range []string{"?beserta_penugasan=1", "?permanen=1"} {
		for _, body := range []string{`{}`, `{"catatan":"   "}`, `{"catatan":"` + strings.Repeat("a", 1001) + `"}`} {
			request := httptest.NewRequest(http.MethodDelete, "/api/v1/guru/50"+query, strings.NewReader(body))
			request.Header.Set("Content-Type", "application/json")
			request.SetPathValue("id", "50")
			response := httptest.NewRecorder()
			Controller{}.DeleteTeacher(response, request, models.Account{ID: 1, Admin: true, Superadmin: true})
			if response.Code != http.StatusUnprocessableEntity {
				t.Fatalf("got %d: %s", response.Code, response.Body.String())
			}
		}
	}
}
