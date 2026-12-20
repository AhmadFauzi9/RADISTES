package siswa

import (
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
)

func (c Controller) ReadLegerLocks(w http.ResponseWriter, r *http.Request, a models.Account) {
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT r.id,r.kode,k.terkunci FROM kunci_leger k JOIN rombel r ON r.id=k.rombel_id WHERE k.periode_id=? AND (? OR EXISTS (SELECT 1 FROM penugasan_wali w WHERE w.periode_id=k.periode_id AND w.rombel_id=k.rombel_id AND w.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=w.periode_id AND w2.guru_id=w.guru_id)=1) OR EXISTS (SELECT 1 FROM penugasan_guru_mapel m WHERE m.aktif=TRUE AND m.periode_id=k.periode_id AND m.rombel_id=k.rombel_id AND m.guru_id=?))`, period, a.Admin, a.GuruID, a.GuruID)
	if err != nil {
		helper.InternalError(w, "baca kunci leger", err)
		return
	}
	defer rows.Close()
	type item struct {
		ID     uint64 `json:"rombel_id"`
		Code   string `json:"rombel"`
		Locked bool   `json:"terkunci"`
	}
	items := []item{}
	for rows.Next() {
		var i item
		if err = rows.Scan(&i.ID, &i.Code, &i.Locked); err != nil {
			helper.InternalError(w, "baca kunci leger", err)
			return
		}
		items = append(items, i)
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca kunci leger", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"kunci": items})
}

func (c Controller) UpdateLegerLock(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	period, e1 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	class, e2 := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if e1 != nil || e2 != nil || period == 0 || class == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode atau rombel tidak valid.")
		return
	}
	if !a.Admin {
		ok, err := models.HasWaliAssignment(r.Context(), c.DB, a.GuruID, class, period)
		if err != nil {
			helper.InternalError(w, "periksa wali kelas", err)
			return
		}
		if !ok {
			helper.Problem(w, http.StatusForbidden, "Hanya Admin atau Wali Kelas yang bertugas dapat mengubah kunci.")
			return
		}
	}
	var input struct {
		Locked *bool `json:"terkunci"`
	}
	if !helper.ReadJSON(w, r, 1024, &input) {
		return
	}
	if input.Locked == nil {
		helper.Problem(w, http.StatusBadRequest, "Status kunci wajib diisi.")
		return
	}
	if err := services.SetLegerLock(r.Context(), c.DB, a, period, class, *input.Locked); err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"terkunci": *input.Locked})
}
