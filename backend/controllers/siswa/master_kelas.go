package siswa

import (
	"errors"
	"net/http"
	"regexp"
	"strings"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
	"radister/backend/third_party/mysql"
)

var masterYearPattern = regexp.MustCompile(`^[0-9]{4}/[0-9]{4}$`)
var masterClassPattern = regexp.MustCompile(`^[789][A-Z]$`)

func (c Controller) MasterClasses(w http.ResponseWriter, r *http.Request, account models.Account) {
	year := strings.TrimSpace(r.URL.Query().Get("tahun_ajaran"))
	if !masterYearPattern.MatchString(year) {
		helper.Problem(w, http.StatusUnprocessableEntity, "Tahun ajaran tidak valid.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT m.id,m.kode FROM master_kelas m ORDER BY m.kode`)
	if err != nil {
		helper.InternalError(w, "baca master kelas", err)
		return
	}
	defer rows.Close()
	type class struct {
		ID   uint64 `json:"id"`
		Kode string `json:"kode"`
	}
	items := []class{}
	for rows.Next() {
		var item class
		if err := rows.Scan(&item.ID, &item.Kode); err != nil {
			helper.InternalError(w, "baca master kelas", err)
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		helper.InternalError(w, "baca master kelas", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"rombel": items})
}

func (c Controller) AddMasterClass(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !studentRequestOwner(w, r, account, false) {
		return
	}
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengatur kelas.")
		return
	}
	var input struct {
		Year   string `json:"tahun_ajaran"`
		Code   string `json:"kode"`
		Import bool   `json:"impor,omitempty"`
	}
	if !helper.ReadJSON(w, r, 4096, &input) {
		return
	}
	input.Year = strings.TrimSpace(input.Year)
	input.Code = strings.ToUpper(strings.TrimSpace(input.Code))
	if !masterYearPattern.MatchString(input.Year) || !masterClassPattern.MatchString(input.Code) {
		helper.Problem(w, http.StatusUnprocessableEntity, "Tahun ajaran atau kelas tidak valid.")
		return
	}
	if r.Header.Get("Idempotency-Key") == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	if input.Import {
		result, err := services.ImportMasterClassOnce(r.Context(), c.DB, account.ID, r.Header.Get("Idempotency-Key"), input.Year, input.Code)
		if err != nil {
			studentFailure(w, err)
			return
		}
		helper.JSON(w, http.StatusOK, result)
		return
	}
	err := services.AddMasterClassOnce(r.Context(), c.DB, account.ID, r.Header.Get("Idempotency-Key"), input.Year, input.Code)
	var duplicate *mysql.MySQLError
	if errors.As(err, &duplicate) && duplicate.Number == 1062 {
		helper.Problem(w, http.StatusConflict, "Kelas sudah ada dalam master kelas.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (c Controller) DeleteMasterClass(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !studentRequestOwner(w, r, account, false) {
		return
	}
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengatur kelas.")
		return
	}
	id := r.PathValue("id")
	if r.Header.Get("Idempotency-Key") == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	err := services.DeleteMasterClassOnce(r.Context(), c.DB, account.ID, r.Header.Get("Idempotency-Key"), id)
	if errors.Is(err, services.ErrMasterClassUnavailable) {
		helper.Problem(w, http.StatusConflict, "Kelas tidak ditemukan atau sudah digunakan pada tahun ajaran tertentu.")
		return
	}
	if err != nil {
		var dbErr *mysql.MySQLError
		if errors.As(err, &dbErr) && dbErr.Number == 1451 {
			helper.Problem(w, http.StatusConflict, "Kelas masih digunakan dan tidak dapat dihapus.")
			return
		}
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
