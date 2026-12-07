package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
	"strconv"
	"time"
)

func studentFailure(w http.ResponseWriter, err error) {
	var invalid services.StudentInputError
	if errors.As(err, &invalid) {
		helper.Problem(w, http.StatusUnprocessableEntity, invalid.Error())
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Siswa atau keanggotaan tidak ditemukan.")
		return
	}
	helper.InternalError(w, "kelola siswa", err)
}
func (c Controller) AddStudent(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menambah siswa.")
		return
	}
	var input services.StudentInput
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	if err := services.AddStudent(r.Context(), c.DB, input); err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (c Controller) ImportStudents(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengimpor siswa.")
		return
	}
	var input struct {
		Year     string                      `json:"tahun_ajaran"`
		Semester string                      `json:"semester"`
		Rows     []services.StudentImportRow `json:"rows"`
	}
	if !helper.ReadJSON(w, r, 1<<20, &input) {
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(5 * time.Minute))
	result, err := services.ImportStudents(r.Context(), c.DB, input.Year, input.Semester, input.Rows)
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}
func (c Controller) EditStudent(w http.ResponseWriter, r *http.Request, a models.Account) {
	id, e1 := strconv.ParseUint(r.PathValue("id"), 10, 63)
	class, e2 := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	period, e3 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e1 != nil || e2 != nil || e3 != nil || id == 0 || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID siswa, rombel, dan periode tidak valid.")
		return
	}
	var input struct {
		Biodata  models.Biodata         `json:"biodata"`
		Identity *services.StudentInput `json:"identitas"`
	}
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	if input.Identity != nil && !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Identitas siswa hanya dapat diubah Admin.")
		return
	}
	if err := services.EditStudent(r.Context(), c.DB, a, id, class, period, input.Biodata, input.Identity); err != nil {
		if errors.Is(err, sql.ErrNoRows) && !a.Admin {
			helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses ke siswa ini.")
			return
		}
		studentFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
func (c Controller) EndMembership(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengakhiri keanggotaan.")
		return
	}
	id, e1 := strconv.ParseUint(r.PathValue("id"), 10, 63)
	class, e2 := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	period, e3 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e1 != nil || e2 != nil || e3 != nil || id == 0 || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID siswa, rombel, dan periode tidak valid.")
		return
	}
	ok, err := services.EndStudentMembership(r.Context(), c.DB, id, class, period)
	if err != nil {
		studentFailure(w, err)
		return
	}
	if !ok {
		helper.Problem(w, http.StatusNotFound, "Keanggotaan aktif tidak ditemukan.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c Controller) MembershipHistory(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Riwayat keanggotaan hanya tersedia untuk Admin.")
		return
	}
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT h.id,s.nis,s.nama,r.kode,
		DATE_FORMAT(h.diakhiri_pada,'%Y-%m-%dT%H:%i:%sZ'),DATE_FORMAT(h.diaktifkan_pada,'%Y-%m-%dT%H:%i:%sZ')
		FROM riwayat_keanggotaan h JOIN siswa s ON s.id=h.siswa_id JOIN rombel r ON r.id=h.rombel_id
		WHERE h.periode_id=? ORDER BY h.id DESC`, period)
	if err != nil {
		helper.InternalError(w, "baca riwayat keanggotaan", err)
		return
	}
	defer rows.Close()
	type item struct {
		ID       uint64  `json:"id"`
		NIS      string  `json:"nis"`
		Nama     string  `json:"nama"`
		Rombel   string  `json:"rombel"`
		Ended    *string `json:"diakhiri_pada"`
		Restored *string `json:"diaktifkan_pada"`
	}
	items := []item{}
	for rows.Next() {
		var entry item
		if err = rows.Scan(&entry.ID, &entry.NIS, &entry.Nama, &entry.Rombel, &entry.Ended, &entry.Restored); err != nil {
			helper.InternalError(w, "baca riwayat keanggotaan", err)
			return
		}
		items = append(items, entry)
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca riwayat keanggotaan", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"riwayat": items})
}
