package wali

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"time"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

type Controller struct{ DB *sql.DB }

func waliRequestOwner(w http.ResponseWriter, r *http.Request, a models.Account) bool {
	if owner := r.Header.Get("X-Radister-Account"); owner != "" && owner != strconv.FormatUint(a.ID, 10) {
		helper.Problem(w, 409, "Akun sudah berubah. Buka kembali proses dengan akun pemiliknya.")
		return false
	}
	return true
}

// Import saves each non-empty assignment independently under one operation key.
func (c Controller) Import(w http.ResponseWriter, r *http.Request, account models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !waliRequestOwner(w, r, account) {
		return
	}
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin yang dapat mengimpor penugasan wali kelas.")
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	var input struct {
		PeriodID uint64                   `json:"periode_id"`
		Year     string                   `json:"tahun_ajaran"`
		Semester string                   `json:"semester"`
		Rows     []services.WaliImportRow `json:"rows"`
	}
	if !helper.ReadJSON(w, r, 128<<10, &input) {
		return
	}
	for _, row := range input.Rows {
		if row.Row <= 0 || row.Assignment.ExpectedCode == nil || row.Assignment.ExpectedName == nil || row.Assignment.ExpectedPhone == nil {
			helper.Problem(w, http.StatusUnprocessableEntity, "Nomor baris atau data penugasan asal tidak lengkap; muat ulang sebelum mengimpor.")
			return
		}
	}
	results, err := services.ImportWaliAssignmentsOnce(r.Context(), c.DB, account.ID, r.Header.Get("Idempotency-Key"), input.PeriodID, input.Year, input.Semester, input.Rows)
	var invalid *services.WaliInputError
	if errors.As(err, &invalid) {
		helper.JSON(w, http.StatusUnprocessableEntity, invalid)
		return
	}
	if err != nil {
		helper.InternalError(w, "impor penugasan wali", err)
		return
	}
	type item struct {
		Row   int                      `json:"row"`
		Class string                   `json:"kelas"`
		Error *services.WaliInputError `json:"error,omitempty"`
	}
	items := make([]item, 0, len(results))
	created := make([]services.WaliCredential, 0)
	for _, result := range results {
		items = append(items, item{result.Row, result.Class, result.Error})
		created = append(created, result.Credentials...)
	}
	helper.JSON(w, http.StatusOK, map[string]any{"hasil": items, "baru": created})
}

func (c Controller) Save(w http.ResponseWriter, r *http.Request, account models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !waliRequestOwner(w, r, account) {
		return
	}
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
	var created []services.WaliCredential
	var err error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		created, err = services.SaveWaliAssignmentsOnce(r.Context(), c.DB, account.ID, key, input.PeriodID, input.Year, input.Semester, input.Rows)
	} else {
		created, err = services.SaveWaliAssignments(r.Context(), c.DB, input.PeriodID, input.Year, input.Semester, input.Rows)
	}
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
