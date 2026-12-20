package siswa

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) ReadCatalogRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if !a.Admin {
		helper.JSON(w, 200, map[string]any{"proses": nil, "local_final": false, "allowed": false})
		return
	}
	record, final, err := services.ReadCatalogRecovery(r.Context(), c.DB, a.ID, r.URL.Query().Get("kunci"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final, "allowed": true})
}
func (c Controller) ReserveCatalogRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if !a.Admin {
		helper.Problem(w, 403, "Hanya Admin dapat memulihkan katalog mata pelajaran.")
		return
	}
	var record services.CatalogRecovery
	if !helper.ReadJSON(w, r, 1<<20, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	err := services.ReserveCatalogRecovery(r.Context(), c.DB, a.ID, record)
	if errors.Is(err, services.ErrCatalogRecoveryBusy) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if errors.Is(err, services.ErrCatalogRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
func (c Controller) FinishCatalogRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	err := services.FinishCatalogRecovery(r.Context(), c.DB, a.ID, r.PathValue("proses"))
	if errors.Is(err, services.ErrCatalogRecoveryUnfinished) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
