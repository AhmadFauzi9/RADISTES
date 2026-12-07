package siswa

import (
	"net/http"
	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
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
	revision, err := services.SaveSubjectCatalog(r.Context(), c.DB, input.Items, *input.Revision)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revision": revision})
}
