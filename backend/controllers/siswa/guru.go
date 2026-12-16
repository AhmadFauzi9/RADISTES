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

// Teachers reads identities shared by wali and subject-teacher workflows.
func (c Controller) Teachers(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Daftar guru hanya tersedia untuk Admin.")
		return
	}
	inactive := r.URL.Query().Get("status") == "nonaktif"
	accountPredicate := "(a.id IS NULL OR a.aktif=TRUE)"
	if inactive {
		accountPredicate = "a.id IS NOT NULL AND a.aktif=FALSE"
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT g.id, CAST(g.id AS CHAR), g.nama, g.kode_kurikulum,
		EXISTS(SELECT 1 FROM penugasan_wali w WHERE w.guru_id=g.id), a.username, a.aktif,g.catatan_penghapusan
		FROM guru g LEFT JOIN akun a ON a.guru_id=g.id AND a.is_admin=FALSE
		WHERE `+accountPredicate+` AND g.akun_dihapus_pada IS NULL AND NOT EXISTS (SELECT 1 FROM penggabungan_identitas_guru m WHERE m.guru_asal_id=g.id) ORDER BY g.nama,g.id`)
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
		Username   string  `json:"username"`
		Active     bool    `json:"aktif"`
		Note       string  `json:"catatan"`
	}
	items := []teacher{}
	for rows.Next() {
		var item teacher
		var schoolCode sql.NullString
		var username sql.NullString
		var active sql.NullBool
		if err := rows.Scan(&item.ID, &item.Code, &item.Name, &schoolCode, &item.EverWali, &username, &active, &item.Note); err != nil {
			helper.InternalError(w, "baca guru", err)
			return
		}
		if schoolCode.Valid {
			item.SchoolCode = &schoolCode.String
		}
		if username.Valid {
			item.Username = username.String
		}
		item.Active = !inactive && (!active.Valid || active.Bool)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		helper.InternalError(w, "baca guru", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"guru": items})
}

// ActivateTeacher restores login access for an account previously deactivated
// by Admin. The username is retained and a new password is issued automatically.
func (c Controller) ActivateTeacher(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengaktifkan akun guru.")
		return
	}
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID guru tidak valid.")
		return
	}
	op, err := teacherOperation(r, account, "guru.aktifkan", id)
	if err != nil {
		studentFailure(w, err)
		return
	}
	err = services.ActivateTeacherAccount(r.Context(), c.DB, id, op)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Akun guru nonaktif tidak ditemukan.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"ok": true})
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

// DeleteTeacher removes an unused teacher, or revokes a teacher account while
// preserving the identity and academic history when beserta_penugasan=1.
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
	includeAssignments := r.URL.Query().Get("beserta_penugasan") == "1"
	if !includeAssignments && !account.Superadmin {
		helper.Problem(w, http.StatusForbidden, "Hanya Superadmin dapat menghapus permanen akun guru.")
		return
	}
	permanent := r.URL.Query().Get("permanen") == "1"
	if permanent && !account.Superadmin {
		helper.Problem(w, http.StatusForbidden, "Hanya Superadmin dapat menghapus permanen akun guru.")
		return
	}
	var input struct {
		Note string `json:"catatan"`
	}
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	input.Note, err = services.NormalizeTeacherDeletionNote(input.Note)
	if err != nil {
		studentFailure(w, err)
		return
	}
	if permanent {
		if !account.Superadmin {
			helper.Problem(w, http.StatusForbidden, "Hanya Superadmin dapat menghapus permanen akun guru.")
			return
		}
		op, e := teacherOperation(r, account, "guru.hapus_permanen", struct {
			ID   uint64
			Note string
		}{id, input.Note})
		if e != nil {
			studentFailure(w, e)
			return
		}
		e = services.DeleteInactiveTeacherLoginWithNote(r.Context(), c.DB, id, input.Note, op)
		if errors.Is(e, sql.ErrNoRows) {
			helper.Problem(w, http.StatusNotFound, "Akun guru nonaktif tidak ditemukan.")
			return
		}
		if e != nil {
			studentFailure(w, e)
			return
		}
		helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	var payload any = struct {
		ID   uint64
		Note string
	}{id, input.Note}
	if includeAssignments {
		payload = struct {
			ID                 uint64
			IncludeAssignments bool
			Note               string
		}{id, true, input.Note}
	}
	op, err := teacherOperation(r, account, "guru.hapus", payload)
	if err != nil {
		studentFailure(w, err)
		return
	}
	if includeAssignments {
		err = services.DeactivateTeacherWithNote(r.Context(), c.DB, id, input.Note, op)
	} else {
		err = services.DeleteTeacher(r.Context(), c.DB, id, op)
	}
	if errors.Is(err, services.ErrTeacherAssigned) {
		helper.Problem(w, http.StatusConflict, "Guru masih memiliki penugasan aktif pada suatu periode dan tidak dapat dihapus.")
		return
	}
	if errors.Is(err, services.ErrTeacherHistory) {
		helper.Problem(w, http.StatusConflict, "Identitas guru memiliki rujukan yang tidak dapat diubah.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
