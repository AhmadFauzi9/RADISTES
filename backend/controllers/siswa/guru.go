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
	err := services.RegisterMapelTeacher(r.Context(), c.DB, input.SchoolCode, input.Name, input.TeacherCode)
	var invalid *services.WaliInputError
	if errors.As(err, &invalid) {
		helper.JSON(w, http.StatusUnprocessableEntity, invalid)
		return
	}
	if err != nil {
		helper.InternalError(w, "tambah guru", err)
		return
	}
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
	tx, err := c.DB.BeginTx(r.Context(), nil)
	if err != nil {
		helper.InternalError(w, "hapus guru", err)
		return
	}
	defer tx.Rollback()
	var existing uint64
	if err = tx.QueryRowContext(r.Context(), "SELECT id FROM guru WHERE id=? FOR UPDATE", id).Scan(&existing); err == sql.ErrNoRows {
		helper.Problem(w, http.StatusNotFound, "Guru tidak ditemukan.")
		return
	} else if err != nil {
		helper.InternalError(w, "hapus guru", err)
		return
	}
	var used bool
	if err = tx.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE guru_id=?) OR EXISTS(SELECT 1 FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=TRUE)", id, id).Scan(&used); err != nil {
		helper.InternalError(w, "periksa penugasan", err)
		return
	}
	if used {
		helper.Problem(w, http.StatusConflict, "Guru masih memiliki penugasan aktif pada suatu periode dan tidak dapat dihapus.")
		return
	}
	var history bool
	if err = tx.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM penugasan_guru_mapel p WHERE p.guru_id=? AND (EXISTS(SELECT 1 FROM draft_penilaian d WHERE d.penugasan_id=p.id) OR EXISTS(SELECT 1 FROM draft_nilai d WHERE d.penugasan_id=p.id) OR EXISTS(SELECT 1 FROM setoran_nilai s WHERE s.penugasan_id=p.id))) OR EXISTS(SELECT 1 FROM pengaturan_raport_wali WHERE guru_id=?)`, id, id).Scan(&history); err != nil {
		helper.InternalError(w, "periksa riwayat guru", err)
		return
	}
	if history {
		helper.Problem(w, http.StatusConflict, "Guru tidak memiliki penugasan aktif, tetapi memiliki riwayat nilai atau pengaturan raport yang harus dipertahankan.")
		return
	}
	if _, err = tx.ExecContext(r.Context(), "DELETE FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=FALSE", id); err != nil {
		helper.InternalError(w, "hapus penugasan nonaktif guru", err)
		return
	}
	for _, query := range []string{"DELETE FROM akun WHERE guru_id=? AND is_admin=FALSE", "DELETE FROM kontak_guru WHERE guru_id=?", "DELETE FROM guru WHERE id=?"} {
		if _, err = tx.ExecContext(r.Context(), query, id); err != nil {
			helper.InternalError(w, "hapus guru", err)
			return
		}
	}
	if err = tx.Commit(); err != nil {
		helper.InternalError(w, "hapus guru", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
