package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
)

func (c Controller) CloseSettingsOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	result, err := services.CloseSettingsOperation(r.Context(), c.DB, a.ID, r.PathValue("proses"))
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, result)
}

func (c Controller) ReadWaliSettingsOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, 400, "Rombel atau periode tidak valid.")
		return
	}
	result, err := services.ReadWaliSettingsOperation(r.Context(), c.DB, a.ID, period, class, r.PathValue("proses"))
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, 404, "Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima.")
		return
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, map[string]any{"status": "selesai", "jenis": "pengaturan_wali.simpan", "hasil": result})
}

func (c Controller) ReadReportSettings(w http.ResponseWriter, r *http.Request, a models.Account) {
	result, err := services.ReadReportSettings(r.Context(), c.DB)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}
func (c Controller) SaveReportSettings(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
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
	var rev uint64
	var err error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		rev, err = services.SaveReportSettingsOnce(r.Context(), c.DB, a.ID, key, input.Data, *input.Revision)
	} else {
		rev, err = services.SaveReportSettings(r.Context(), c.DB, input.Data, *input.Revision)
	}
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
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "Rombel atau periode tidak valid.")
		return
	}
	var input struct {
		Revision        *uint64 `json:"revision"`
		NIPY            string  `json:"nipy"`
		Signature       string  `json:"signature"`
		ConfirmConflict bool    `json:"konfirmasi_konflik"`
		ConflictToken   string  `json:"konflik_sidik"`
	}
	if !helper.ReadJSON(w, r, 2<<20, &input) {
		return
	}
	if input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "Revisi wajib diisi.")
		return
	}
	var rev uint64
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		rev, err = services.SaveWaliReportSettingsResolvedOnce(r.Context(), c.DB, a.ID, key, period, class, a.GuruID, *input.Revision, input.NIPY, input.Signature, input.ConfirmConflict, input.ConflictToken)
	} else {
		if input.ConfirmConflict {
			helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan untuk mengonfirmasi data lama.")
			return
		}
		rev, err = services.SaveWaliReportSettings(r.Context(), c.DB, period, class, a.GuruID, *input.Revision, input.NIPY, input.Signature)
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revision": rev})
}
