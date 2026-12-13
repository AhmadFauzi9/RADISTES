package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"

	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
)

// Teachers reads identities shared by wali and subject-teacher workflows.
func (c Controller) Teachers(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Daftar guru hanya tersedia untuk Admin.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT g.id, g.kode, g.nama, g.kode_kurikulum,
		EXISTS(SELECT 1 FROM penugasan_wali w WHERE w.guru_id=g.id)
		FROM guru g ORDER BY g.nama,g.id`)
	if err != nil {
		helper.InternalError(w, "baca guru", err)
		return
	}
	defer rows.Close()
	type teacher struct {
		ID         uint64  `json:"id"`
		Code       string  `json:"kode"`
		Name       string  `json:"nama"`
		SchoolCode *string `json:"kode_kurikulum"`
		EverWali   bool    `json:"pernah_wali"`
	}
	items := []teacher{}
	for rows.Next() {
		var item teacher
		var schoolCode sql.NullString
		if err := rows.Scan(&item.ID, &item.Code, &item.Name, &schoolCode, &item.EverWali); err != nil {
			helper.InternalError(w, "baca guru", err)
			return
		}
		if schoolCode.Valid {
			item.SchoolCode = &schoolCode.String
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		helper.InternalError(w, "baca guru", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"guru": items})
}

func (c Controller) AddTeacher(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menambah guru.")
		return
	}
	var input struct {
		SchoolCode  string `json:"kode_kurikulum"`
		Name        string `json:"nama"`
		TeacherCode string `json:"kode_guru"`
	}
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	op, err := teacherOperation(r, account, "guru.tambah", input)
	if err != nil {
		studentFailure(w, err)
		return
	}
	err = services.RegisterMapelTeacher(r.Context(), c.DB, input.SchoolCode, input.Name, input.TeacherCode, op)
	var invalid *services.WaliInputError
	if errors.As(err, &invalid) {
		helper.JSON(w, http.StatusUnprocessableEntity, invalid)
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// EditTeacher updates the teacher and its assignments for one STS period.
func (c Controller) EditTeacher(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengubah guru.")
		return
	}
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID guru tidak valid.")
		return
	}
	var input services.TeacherEditInput
	if !helper.ReadJSON(w, r, 128<<10, &input) {
		return
	}
	op, err := teacherOperation(r, account, "guru.edit", struct {
		ID    uint64
		Input services.TeacherEditInput
	}{id, input})
	if err != nil {
		studentFailure(w, err)
		return
	}
	err = services.EditTeacherWithAssignments(r.Context(), c.DB, id, input, op)
	var invalid *services.WaliInputError
	if errors.As(err, &invalid) {
		helper.JSON(w, http.StatusUnprocessableEntity, invalid)
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// DeleteTeacher removes an unassigned teacher and its account in one transaction.
func (c Controller) DeleteTeacher(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat menghapus guru.")
		return
	}
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID guru tidak valid.")
		return
	}
	op, err := teacherOperation(r, account, "guru.hapus", id)
	if err != nil {
		studentFailure(w, err)
		return
	}
	err = services.DeleteTeacher(r.Context(), c.DB, id, op)
	if errors.Is(err, services.ErrTeacherAssigned) {
		helper.Problem(w, http.StatusConflict, "Guru masih memiliki penugasan aktif pada suatu periode dan tidak dapat dihapus.")
		return
	}
	if errors.Is(err, services.ErrTeacherHistory) {
		helper.Problem(w, http.StatusConflict, "Guru tidak memiliki penugasan aktif, tetapi memiliki riwayat nilai atau pengaturan raport yang harus dipertahankan.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
