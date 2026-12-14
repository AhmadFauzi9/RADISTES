package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radister/backend/models"
)

func TestApplicationActivityRejectsNonAdmin(t *testing.T) {
	controller := &Controller{}
	response := httptest.NewRecorder()
	controller.ApplicationActivity(response, httptest.NewRequest(http.MethodGet, "/", nil), models.Account{})
	if response.Code != http.StatusForbidden {
		t.Fatalf("got %d, want forbidden", response.Code)
	}
}

func TestBrowserActivityRejectsNonAdminAndUnknownAction(t *testing.T) {
	controller := &Controller{}
	for _, item := range []struct {
		account models.Account
		body    string
		want    int
	}{
		{models.Account{}, `{"aksi":"cetak_raport"}`, http.StatusForbidden},
		{models.Account{Admin: true}, `{"aksi":"password-rahasia"}`, http.StatusBadRequest},
		{models.Account{Admin: true}, `{"aksi":"buka_profil"}`, http.StatusBadRequest},
	} {
		request := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(item.body))
		request.Header.Set("Content-Type", "application/json")
		response := httptest.NewRecorder()
		controller.RecordBrowserActivity(response, request, item.account)
		if response.Code != item.want {
			t.Fatalf("got %d, want %d", response.Code, item.want)
		}
	}
}
