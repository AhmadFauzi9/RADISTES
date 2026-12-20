package siswa

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func waliRecoveryFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrWaliRecoveryBusy) || errors.Is(err, services.ErrWaliRecoveryUnfinished) || errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if errors.Is(err, services.ErrWaliRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	studentFailure(w, err)
}
func (c Controller) ReadWaliRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if !a.Admin {
		helper.Problem(w, 403, "Hanya Admin dapat memulihkan penugasan Wali.")
		return
	}
	q := r.URL.Query()
	record, final, err := services.ReadWaliRecovery(r.Context(), c.DB, a.ID, q.Get("tahun"), q.Get("semester"), q.Get("kunci"))
	if err != nil {
		waliRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final})
}
func (c Controller) ReserveWaliRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if !a.Admin {
		helper.Problem(w, 403, "Hanya Admin dapat memulihkan penugasan Wali.")
		return
	}
	var record services.WaliRecovery
	if !helper.ReadJSON(w, r, (1<<20)+1024, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	if err := services.ReserveWaliRecovery(r.Context(), c.DB, a.ID, record); err != nil {
		waliRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
func (c Controller) FinishWaliRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	q := r.URL.Query()
	if err := services.FinishWaliRecovery(r.Context(), c.DB, a.ID, q.Get("tahun"), q.Get("semester"), r.PathValue("proses")); err != nil {
		waliRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
