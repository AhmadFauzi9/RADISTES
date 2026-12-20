package siswa

import (
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) ReadSubjectCatalog(w http.ResponseWriter, r *http.Request, a models.Account) {
	result, err := services.ReadSubjectCatalog(r.Context(), c.DB)
	if err != nil {
		helper.InternalError(w, "baca master mata pelajaran", err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) SaveSubjectCatalog(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengubah mata pelajaran.")
		return
	}
	var input struct {
		Revision *uint64                       `json:"revision"`
		Items    []services.SubjectCatalogItem `json:"items"`
	}
	if !helper.ReadJSON(w, r, 1<<20, &input) {
		return
	}
	if input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "Revisi wajib diisi.")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	revision, err := services.SaveSubjectCatalogOnce(r.Context(), c.DB, a.ID, key, input.Items, *input.Revision)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revision": revision})
}

func (c Controller) CloseSubjectCatalogOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	result, err := services.CloseSubjectCatalogOperation(r.Context(), c.DB, a.ID, r.PathValue("id"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}
