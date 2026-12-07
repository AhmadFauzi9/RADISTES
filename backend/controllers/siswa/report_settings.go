package siswa

import (
	"net/http"
	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
	"strconv"
)

func (c Controller) ReadReportSettings(w http.ResponseWriter, r *http.Request, a models.Account) {
	result, err := services.ReadReportSettings(r.Context(), c.DB)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}
func (c Controller) SaveReportSettings(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menyimpan pengaturan raport.")
		return
	}
	var input struct {
		Revision *uint64           `json:"revision"`
		Data     map[string]string `json:"data"`
	}
	if !helper.ReadJSON(w, r, 4<<20, &input) {
		return
	}
	if input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "Revisi wajib diisi.")
		return
	}
	rev, err := services.SaveReportSettings(r.Context(), c.DB, input.Data, *input.Revision)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revision": rev})
}
func (c Controller) ReadWaliReportSettings(w http.ResponseWriter, r *http.Request, a models.Account) {
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "Periode tidak valid.")
		return
	}
	items, err := services.ReadWaliReportSettings(r.Context(), c.DB, period, a.Admin, a.GuruID)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"wali": items})
}
func (c Controller) SaveWaliReportSettings(w http.ResponseWriter, r *http.Request, a models.Account) {
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "Rombel atau periode tidak valid.")
		return
	}
	var input struct {
		Revision  *uint64 `json:"revision"`
		NIPY      string  `json:"nipy"`
		Signature string  `json:"signature"`
	}
	if !helper.ReadJSON(w, r, 2<<20, &input) {
		return
	}
	if input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "Revisi wajib diisi.")
		return
	}
	rev, err := services.SaveWaliReportSettings(r.Context(), c.DB, period, class, a.GuruID, *input.Revision, input.NIPY, input.Signature)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revision": rev})
}
