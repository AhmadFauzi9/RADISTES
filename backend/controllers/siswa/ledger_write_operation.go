package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) LedgerWriteOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, 400, "ID rombel atau periode tidak valid.")
		return
	}
	var result map[string]any
	if r.Method == http.MethodPost {
		result, err = services.CloseLedgerWrite(r.Context(), c.DB, a, period, class, r.PathValue("proses"))
	} else {
		result, err = services.ReadLedgerWrite(r.Context(), c.DB, a, period, class, r.PathValue("proses"))
	}
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, 404, "Hasil penyimpanan belum tersedia. Proses mungkin belum diterima atau masih berjalan; jangan menganggapnya gagal.")
		return
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, result)
}
