package wali

import (
	"database/sql"
	"errors"
	"net/http"
	"time"

	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
)

type Controller struct{ DB *sql.DB }

func (c Controller) Save(w http.ResponseWriter, r *http.Request, account models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin yang dapat menyimpan penugasan wali kelas.")
		return
	}
	// Bulk imports hash new passwords; a normal 15-second write deadline can
	// expire before the transaction finishes on a slower school server.
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	var input struct {
		PeriodID uint64                         `json:"periode_id"`
		Year     string                         `json:"tahun_ajaran"`
		Semester string                         `json:"semester"`
		Rows     []services.WaliAssignmentInput `json:"rows"`
	}
	if !helper.ReadJSON(w, r, 128<<10, &input) {
		return
	}
	for _, row := range input.Rows {
		if row.ExpectedCode == nil || row.ExpectedName == nil || row.ExpectedPhone == nil {
			helper.Problem(w, http.StatusUnprocessableEntity, "Data penugasan asal tidak lengkap; muat ulang sebelum menyimpan.")
			return
		}
	}
	created, err := services.SaveWaliAssignments(r.Context(), c.DB, input.PeriodID, input.Year, input.Semester, input.Rows)
	var invalid *services.WaliInputError
	if errors.As(err, &invalid) {
		helper.JSON(w, http.StatusUnprocessableEntity, invalid)
		return
	}
	if err != nil {
		helper.InternalError(w, "simpan penugasan wali", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"baru": created, "updated": len(input.Rows)})
}
