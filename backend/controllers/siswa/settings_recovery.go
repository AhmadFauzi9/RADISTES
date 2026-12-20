package siswa

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func settingsRecoveryFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrSettingsRecoveryBusy) || errors.Is(err, services.ErrSettingsRecoveryUnfinished) || errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if errors.Is(err, services.ErrSettingsRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	studentFailure(w, err)
}
func (c Controller) ReadSettingsRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	record, final, err := services.ReadSettingsRecovery(r.Context(), c.DB, a.ID, r.URL.Query().Get("kunci"))
	if err != nil {
		settingsRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final})
}
func (c Controller) ReserveSettingsRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	var record services.SettingsRecovery
	if !helper.ReadJSON(w, r, (4<<20)+1024, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	if err := services.ReserveSettingsRecovery(r.Context(), c.DB, a.ID, record); err != nil {
		settingsRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
func (c Controller) FinishSettingsRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if err := services.FinishSettingsRecovery(r.Context(), c.DB, a.ID, r.PathValue("proses")); err != nil {
		settingsRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
