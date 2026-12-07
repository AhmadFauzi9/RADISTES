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

// TeachingClasses exposes only classes assigned to the authenticated teacher.
func (c Controller) TeachingClasses(w http.ResponseWriter, r *http.Request, a models.Account) {
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	if !a.GuruID.Valid {
		helper.JSON(w, http.StatusOK, map[string]any{"rombel": []any{}})
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT DISTINCT r.id,r.kode FROM penugasan_guru_mapel m JOIN rombel r ON r.id=m.rombel_id WHERE m.aktif=TRUE AND m.periode_id=? AND m.guru_id=? ORDER BY r.kode`, period, a.GuruID)
	if err != nil {
		helper.InternalError(w, "baca rombel mengajar", err)
		return
	}
	defer rows.Close()
	type class struct {
		ID   uint64 `json:"id"`
		Code string `json:"kode"`
	}
	result := []class{}
	for rows.Next() {
		var item class
		if err = rows.Scan(&item.ID, &item.Code); err != nil {
			helper.InternalError(w, "baca rombel mengajar", err)
			return
		}
		result = append(result, item)
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca rombel mengajar", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"rombel": result})
}
