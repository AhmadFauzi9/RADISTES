package auth

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func TestProfileOperationErrorClassification(t *testing.T) {
	for _, tc := range []struct {
		name    string
		err     error
		status  int
		message string
	}{
		{"validation", services.StudentInputError("Identitas proses profil tidak valid."), 422, "Identitas proses profil tidak valid."},
		{"wrapped validation", fmt.Errorf("validasi: %w", services.StudentInputError("Isian tidak valid.")), 422, "validasi: Isian tidak valid."},
		{"operation conflict", services.ErrOperationMismatch, 409, "Identitas proses profil sudah digunakan atau ditutup. Periksa status sebelum menyimpan lagi."},
		{"credentials", services.ErrInvalidCredentials, 403, "Password saat ini salah atau sesi sudah berubah."},
	} {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			if !profileOperationError(w, tc.err) {
				t.Fatal("known error was not classified")
			}
			var result struct {
				Error string `json:"error"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &result); err != nil {
				t.Fatal(err)
			}
			if w.Code != tc.status || result.Error != tc.message {
				t.Fatalf("got %d %s", w.Code, w.Body.String())
			}
		})
	}
}

func TestProfileOperationUnknownErrorStillUsesServerError(t *testing.T) {
	w := httptest.NewRecorder()
	err := errors.New("gangguan penyimpanan fiktif")
	if profileOperationError(w, err) || w.Body.Len() != 0 {
		t.Fatal("server error incorrectly classified as input error")
	}
	helper.InternalError(w, "uji profil", err)
	if w.Code != 500 || !strings.Contains(w.Body.String(), "Permintaan gagal diproses.") || strings.Contains(w.Body.String(), err.Error()) {
		t.Fatalf("got %d %s", w.Code, w.Body.String())
	}
	if profileOperationError(httptest.NewRecorder(), nil) {
		t.Fatal("nil error classified as failure")
	}
}

func TestProfileInvalidOperationKeyReturnsValidationBeforeDatabase(t *testing.T) {
	c := &Controller{} // Rejected input must not need a database.
	for name, handler := range map[string]func(http.ResponseWriter, *http.Request, models.Account){
		"save identity":   c.UpdateProfile,
		"read result":     c.ProfileOperation,
		"close operation": c.CloseProfileOperation,
	} {
		t.Run(name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPatch, "/api/v1/me", strings.NewReader(`{"nama":"Pengguna Fiktif"}`))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set("X-Radister-Account", "42")
			r.Header.Set("Idempotency-Key", "invalid")
			r.SetPathValue("proses", "invalid")
			w := httptest.NewRecorder()
			handler(w, r, models.Account{ID: 42})
			if w.Code != 422 || !strings.Contains(w.Body.String(), "Identitas proses profil tidak valid.") {
				t.Fatalf("got %d %s", w.Code, w.Body.String())
			}
		})
	}
}
