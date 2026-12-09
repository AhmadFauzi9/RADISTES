package auth

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"

	"radistes/backend/models"
)

func TestTeacherCredentialsRejectNonAdmin(t *testing.T) {
	controller := &Controller{}
	endpoints := []struct {
		name   string
		method string
		path   string
		handle func(http.ResponseWriter, *http.Request, models.Account)
	}{
		{"read", http.MethodGet, "/api/v1/akun-guru", controller.TeacherAccounts},
		{"prepare", http.MethodPost, "/api/v1/akun-guru/siapkan", controller.PrepareTeacherAccounts},
		{"reset", http.MethodPost, "/api/v1/akun-guru/guru-uji/password-sementara", controller.CreateTeacherTemporaryPassword},
	}
	for _, endpoint := range endpoints {
		t.Run(endpoint.name, func(t *testing.T) {
			request := httptest.NewRequest(endpoint.method, endpoint.path, nil)
			request.SetPathValue("kode", "guru-uji")
			response := httptest.NewRecorder()
			endpoint.handle(response, request, models.Account{ID: 12, GuruID: sql.NullInt64{Int64: 8, Valid: true}})
			if response.Code != http.StatusForbidden {
				t.Fatalf("status = %d, want %d", response.Code, http.StatusForbidden)
			}
		})
	}
}
