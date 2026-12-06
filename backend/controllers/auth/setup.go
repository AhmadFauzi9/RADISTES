package auth

import (
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"net/http"

	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
)

func (c *Controller) SetupStatus(w http.ResponseWriter, r *http.Request) {
	exists, err := models.AdminExists(r.Context(), c.DB)
	if err != nil {
		helper.InternalError(w, "baca status setup", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"initialized": exists, "available": c.setupEnabled && !exists})
}

func (c *Controller) CreateSuperuser(w http.ResponseWriter, r *http.Request) {
	if !c.setupEnabled {
		helper.Problem(w, http.StatusForbidden, "Setup Admin belum diaktifkan.")
		return
	}

	var input struct {
		Name     string `json:"nama"`
		Username string `json:"username"`
		Password string `json:"password"`
		Token    string `json:"setup_token"`
	}
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	provided := sha256.Sum256([]byte(input.Token))
	if subtle.ConstantTimeCompare(provided[:], c.setupTokenHash[:]) != 1 {
		helper.Problem(w, http.StatusForbidden, "Token setup tidak cocok.")
		return
	}

	admin, err := services.NewFirstAdmin(input.Name, input.Username, input.Password)
	if err != nil {
		helper.Problem(w, http.StatusUnprocessableEntity, err.Error())
		return
	}

	// Reject completed setup before running the expensive password hash.
	exists, err := models.AdminExists(r.Context(), c.DB)
	if err != nil {
		helper.InternalError(w, "baca status setup", err)
		return
	}
	if exists {
		helper.Problem(w, http.StatusConflict, "Admin sudah tersedia. Gunakan halaman login.")
		return
	}
	select {
	case c.loginSlots <- struct{}{}:
		defer func() { <-c.loginSlots }()
	default:
		helper.Problem(w, http.StatusTooManyRequests, "Server sedang memproses permintaan lain. Coba lagi.")
		return
	}

	err = admin.Create(r.Context(), c.DB)
	switch {
	case errors.Is(err, models.ErrAdminExists):
		helper.Problem(w, http.StatusConflict, "Admin sudah tersedia. Gunakan halaman login.")
	case errors.Is(err, services.ErrAdminUsernameTaken):
		helper.Problem(w, http.StatusConflict, err.Error())
	case err != nil:
		helper.InternalError(w, "buat Admin pertama", err)
	default:
		w.WriteHeader(http.StatusCreated)
	}
}
