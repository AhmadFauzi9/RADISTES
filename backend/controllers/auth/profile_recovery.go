package auth

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/middleware"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
)

func profileRecoveryOwner(w http.ResponseWriter, r *http.Request, a models.Account) bool {
	if r.Header.Get("X-Radister-Account") != strconv.FormatUint(a.ID, 10) {
		helper.Problem(w, 409, "Akun berubah. Buka kembali Profil memakai akun pemilik proses.")
		return false
	}
	return true
}
func profileRecoveryFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrProfileRecoveryBusy) || errors.Is(err, services.ErrProfileRecoveryUnfinished) || errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if errors.Is(err, services.ErrProfileRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	if errors.Is(err, services.ErrInvalidCredentials) {
		helper.Problem(w, 403, "Sesi Profil sudah tidak berlaku. Masuk kembali untuk memulihkan proses.")
		return
	}
	var input services.StudentInputError
	if errors.As(err, &input) {
		helper.Problem(w, 422, input.Error())
		return
	}
	helper.InternalError(w, "pemulihan profil", err)
}
func (c *Controller) ReadProfileRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !profileRecoveryOwner(w, r, a) {
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	record, final, err := services.ReadProfileRecovery(r.Context(), c.DB, a.ID, session, r.URL.Query().Get("kunci"))
	if err != nil {
		profileRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final})
}
func (c *Controller) ReserveProfileRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !profileRecoveryOwner(w, r, a) {
		return
	}
	var record services.ProfileRecovery
	if !helper.ReadJSON(w, r, (4<<20)+1024, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	if err := services.ReserveProfileRecovery(r.Context(), c.DB, a.ID, session, record); err != nil {
		profileRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
func (c *Controller) FinishProfileRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !profileRecoveryOwner(w, r, a) {
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	if err := services.FinishProfileRecovery(r.Context(), c.DB, a.ID, session, r.PathValue("proses")); err != nil {
		profileRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
