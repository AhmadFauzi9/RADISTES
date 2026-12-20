package siswa

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) ReadMasterRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if !a.Admin {
		helper.JSON(w, 200, map[string]any{"proses": nil, "local_final": false, "allowed": false})
		return
	}
	record, final, err := services.ReadMasterRecovery(r.Context(), c.DB, a.ID, r.URL.Query().Get("kunci"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final, "allowed": true})
}
func (c Controller) ReserveMasterRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if !a.Admin {
		helper.Problem(w, 403, "Hanya Admin dapat memulihkan master kelas dan tahun ajaran.")
		return
	}
	var record services.MasterRecovery
	if !helper.ReadJSON(w, r, 8192, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	err := services.ReserveMasterRecovery(r.Context(), c.DB, a.ID, record)
	if errors.Is(err, services.ErrMasterRecoveryBusy) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if errors.Is(err, services.ErrMasterRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
func (c Controller) FinishMasterRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	err := services.FinishMasterRecovery(r.Context(), c.DB, a.ID, r.PathValue("proses"))
	if errors.Is(err, services.ErrMasterRecoveryUnfinished) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
