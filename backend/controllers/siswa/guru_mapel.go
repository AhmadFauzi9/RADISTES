package siswa

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
)

func (c Controller) SubjectTeacherAssignments(w http.ResponseWriter, r *http.Request, account models.Account) {
	periodID, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 64)
	if err != nil || periodID == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	if !account.Admin {
		// Non-admin users can read only their own teacher's assignments.
		if !account.GuruID.Valid {
			helper.Problem(w, http.StatusForbidden, "Akun guru tidak tersedia.")
			return
		}
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT p.id,g.id,g.kode,g.nama,r.kode,p.mapel_kode
		FROM penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id
		JOIN rombel r ON r.id=p.rombel_id JOIN periode_penilaian per ON per.id=p.periode_id
		WHERE p.periode_id=? AND r.tahun_ajaran_id=per.tahun_ajaran_id AND (? OR g.id=?)
		ORDER BY g.nama,g.id,r.kode,p.mapel_kode`, periodID, account.Admin, account.GuruID)
	if err != nil {
		helper.InternalError(w, "baca penugasan guru mapel", err)
		return
	}
	defer rows.Close()
	type assignment struct {
		ID       uint64 `json:"id"`
		GuruID   uint64 `json:"guru_id"`
		GuruCode string `json:"kode_guru"`
		GuruName string `json:"nama_guru"`
		Class    string `json:"rombel"`
		Subject  string `json:"mapel_kode"`
	}
	items := []assignment{}
	for rows.Next() {
		var item assignment
		if err := rows.Scan(&item.ID, &item.GuruID, &item.GuruCode, &item.GuruName, &item.Class, &item.Subject); err != nil {
			helper.InternalError(w, "baca penugasan guru mapel", err)
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		helper.InternalError(w, "baca penugasan guru mapel", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"penugasan": items})
}

func (c Controller) SaveSubjectTeacherAssignments(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menyimpan penugasan.")
		return
	}
	var input struct {
		Year           string                `json:"tahun_ajaran"`
		Semester       string                `json:"semester"`
		Rows           []services.MapelInput `json:"rows"`
		ReplaceTeacher string                `json:"ganti_guru,omitempty"`
		ReplaceSubject string                `json:"ganti_mapel,omitempty"`
	}
	if !helper.ReadJSON(w, r, 128<<10, &input) {
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	err := services.SaveMapelAssignments(r.Context(), c.DB, input.Year, input.Semester, input.Rows, input.ReplaceTeacher, input.ReplaceSubject)
	var invalid *services.WaliInputError
	if errors.As(err, &invalid) {
		helper.JSON(w, http.StatusUnprocessableEntity, invalid)
		return
	}
	if err != nil {
		helper.InternalError(w, "simpan penugasan guru mapel", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (c Controller) DeleteSubjectTeacherAssignment(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menghapus penugasan.")
		return
	}
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID penugasan tidak valid.")
		return
	}
	result, err := c.DB.ExecContext(r.Context(), "DELETE FROM penugasan_guru_mapel WHERE id=?", id)
	if err != nil {
		helper.InternalError(w, "hapus penugasan guru mapel", err)
		return
	}
	n, err := result.RowsAffected()
	if err != nil {
		helper.InternalError(w, "hapus penugasan guru mapel", err)
		return
	}
	if n == 0 {
		helper.Problem(w, http.StatusNotFound, "Penugasan tidak ditemukan.")
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
