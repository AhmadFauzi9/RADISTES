package siswa

import (
	"net/http"
	"strconv"

	"radistes/backend/helper"
	"radistes/backend/models"
)

func (c Controller) ListPeriods(w http.ResponseWriter, r *http.Request, a models.Account) {
	periods, err := models.ListPeriods(r.Context(), c.DB, a)
	if err != nil {
		helper.InternalError(w, "baca periode", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string][]models.Period{"periode": periods})
}

func (c Controller) ListClasses(w http.ResponseWriter, r *http.Request, a models.Account) {
	periodeID, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || periodeID == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode harus berupa bilangan positif.")
		return
	}
	classes, err := models.ListClasses(r.Context(), c.DB, a, periodeID)
	if err != nil {
		helper.InternalError(w, "baca rombel", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string][]models.Class{"rombel": classes})
}
