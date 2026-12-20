package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) UpdateBiodata(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	studentID, studentErr := strconv.ParseUint(r.PathValue("id"), 10, 63)
	rombelID, rombelErr := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	periodeID, periodErr := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if studentErr != nil || rombelErr != nil || periodErr != nil || studentID == 0 || rombelID == 0 || periodeID == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID siswa, rombel, dan periode harus berupa bilangan positif.")
		return
	}

	var input models.Biodata
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	fields, err := services.NormalizeBiodata(input, false)
	if err != nil {
		helper.Problem(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if fields.Empty() {
		helper.Problem(w, http.StatusBadRequest, "Pilih biodata yang akan diperbarui.")
		return
	}

	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	err = services.SaveBiodataOnce(r.Context(), c.DB, a.ID, key, studentID, rombelID, periodeID, fields)
	var inputErr services.StudentInputError
	switch {
	case errors.As(err, &inputErr):
		helper.Problem(w, http.StatusUnprocessableEntity, inputErr.Error())
	case errors.Is(err, services.ErrGradeForbidden):
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses untuk mengubah biodata siswa ini.")
	case errors.Is(err, sql.ErrNoRows) && !a.Admin:
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses untuk mengubah biodata siswa ini.")
	case errors.Is(err, sql.ErrNoRows):
		helper.Problem(w, http.StatusNotFound, "Siswa tidak ditemukan pada rombel dan periode tersebut.")
	case err != nil:
		helper.InternalError(w, "simpan biodata", err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (c Controller) ImportBiodata(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Impor biodata hanya tersedia untuk Admin.")
		return
	}
	periodeID, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || periodeID == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode harus berupa bilangan positif.")
		return
	}

	var input struct {
		Rows []services.BiodataRow `json:"rows"`
	}
	if !helper.ReadJSON(w, r, 4<<20, &input) {
		return
	}
	if len(input.Rows) == 0 {
		helper.Problem(w, http.StatusBadRequest, "Isi baris biodata sebelum mengimpor.")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	result, err := services.ImportBiodataPartialOnce(r.Context(), c.DB, a.ID, key, periodeID, input.Rows)
	var rowError *services.BiodataRowError
	var inputError services.StudentInputError
	switch {
	case errors.As(err, &rowError):
		helper.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": rowError.Error(), "row_number": rowError.Row})
	case errors.Is(err, services.ErrGradeForbidden):
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses untuk mengimpor biodata.")
	case errors.As(err, &inputError):
		studentFailure(w, err)
	case err != nil:
		helper.InternalError(w, "impor biodata", err)
	default:
		helper.JSON(w, http.StatusOK, result)
	}
}
