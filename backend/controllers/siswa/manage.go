package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
	"time"
)

func studentFailure(w http.ResponseWriter, err error) {
	var teacherFailure *services.TeacherMutationFailure
	if errors.As(err, &teacherFailure) {
		helper.Problem(w, teacherFailure.Status, teacherFailure.Message)
		return
	}
	if errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, http.StatusConflict, "Identitas proses sudah digunakan untuk permintaan lain.")
		return
	}
	if errors.Is(err, services.ErrGradeForbidden) {
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses untuk perubahan ini.")
		return
	}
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
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menambah siswa.")
		return
	}
	var input services.StudentInput
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	err := services.AddStudentOnce(r.Context(), c.DB, a.ID, key, input)
	if err != nil {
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
	var result services.StudentImportResult
	var err error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		result, err = services.ImportStudentsOnce(r.Context(), c.DB, a.ID, key, input.Year, input.Semester, input.Rows)
	} else {
		result, err = services.ImportStudents(r.Context(), c.DB, input.Year, input.Semester, input.Rows)
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) StudentImportRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat memulihkan impor siswa.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	switch r.Method {
	case http.MethodGet:
		record, err := services.ReadStudentImportRecovery(r.Context(), c.DB, a.ID)
		if err != nil {
			studentFailure(w, err)
			return
		}
		helper.JSON(w, http.StatusOK, map[string]any{"proses": record})
	case http.MethodPost:
		var record services.StudentImportRecovery
		if !helper.ReadJSON(w, r, 8<<20, &record) {
			return
		}
		if err := services.RegisterStudentImportRecovery(r.Context(), c.DB, a.ID, record); err != nil {
			studentFailure(w, err)
			return
		}
		helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
	case http.MethodDelete:
		var input struct {
			Key string `json:"key"`
		}
		if !helper.ReadJSON(w, r, 1024, &input) {
			return
		}
		if err := services.FinishStudentImportRecovery(r.Context(), c.DB, a.ID, input.Key); err != nil {
			studentFailure(w, err)
			return
		}
		helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
	}
}

func (c Controller) InspectStudentImport(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat memeriksa impor siswa.")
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
	result, err := services.InspectStudentImportOnce(r.Context(), c.DB, a.ID, r.Header.Get("Idempotency-Key"), input.Year, input.Semester, input.Rows)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Proses belum ditemukan; permintaan mungkin belum diterima atau masih berjalan.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) CloseStudentImport(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menghentikan impor siswa.")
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
	result, err := services.CloseStudentImportOnce(r.Context(), c.DB, a.ID, r.Header.Get("Idempotency-Key"), input.Year, input.Semester, input.Rows)
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}
func (c Controller) EditStudent(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	id, e1 := strconv.ParseUint(r.PathValue("id"), 10, 63)
	class, e2 := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	period, e3 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e1 != nil || e2 != nil || e3 != nil || id == 0 || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID siswa, rombel, dan periode tidak valid.")
		return
	}
	var input struct {
		Biodata  models.Biodata                   `json:"biodata"`
		Identity *services.StudentInput           `json:"identitas"`
		Expected *services.StudentEditExpectation `json:"data_awal"`
	}
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	if input.Identity != nil && !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Identitas siswa hanya dapat diubah Admin.")
		return
	}
	if input.Expected == nil {
		helper.Problem(w, http.StatusBadRequest, "Data awal penyuntingan diperlukan. Muat ulang data siswa.")
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	editErr := services.EditStudentOnce(r.Context(), c.DB, a.ID, key, id, class, period, input.Biodata, input.Identity, *input.Expected)
	if err := editErr; err != nil {
		if errors.Is(err, services.ErrStudentEditConflict) {
			helper.Problem(w, http.StatusConflict, "Data siswa berubah sejak modal dibuka. Tutup modal, muat ulang, dan periksa perubahan sebelum menyimpan kembali.")
			return
		}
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
	if !studentRequestOwner(w, r, a, false) {
		return
	}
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
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, http.StatusPreconditionRequired, "Identitas proses diperlukan. Perbarui aplikasi sebelum menyimpan.")
		return
	}
	if err := services.EndStudentMembershipOnce(r.Context(), c.DB, a.ID, key, id, class, period); err != nil {
		studentFailure(w, err)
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
