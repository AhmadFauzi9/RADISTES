package siswa

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/third_party/mysql"
)

func validAcademicYear(value string) bool {
	if !masterYearPattern.MatchString(value) {
		return false
	}
	a, _ := strconv.Atoi(value[:4])
	b, _ := strconv.Atoi(value[5:])
	return a >= 1900 && b == a+1
}

func (c Controller) AcademicYears(w http.ResponseWriter, r *http.Request, account models.Account) {
	rows, err := c.DB.QueryContext(r.Context(), `SELECT t.id,t.nama,COALESCE(p.tahun_ajaran_id=t.id,FALSE) FROM tahun_ajaran t LEFT JOIN pengaturan_tahun_ajaran p ON p.id=1 ORDER BY t.nama DESC`)
	if err != nil {
		helper.InternalError(w, "baca tahun ajaran", err)
		return
	}
	defer rows.Close()
	type year struct {
		ID    uint64 `json:"id"`
		Nama  string `json:"nama"`
		Aktif bool   `json:"aktif"`
	}
	items := []year{}
	for rows.Next() {
		var item year
		if err := rows.Scan(&item.ID, &item.Nama, &item.Aktif); err != nil {
			helper.InternalError(w, "baca tahun ajaran", err)
			return
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		helper.InternalError(w, "baca tahun ajaran", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"tahun_ajaran": items})
}

func (c Controller) AddAcademicYear(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengatur tahun ajaran.")
		return
	}
	var input struct {
		Nama string `json:"nama"`
	}
	if !helper.ReadJSON(w, r, 4096, &input) {
		return
	}
	input.Nama = strings.TrimSpace(input.Nama)
	if !validAcademicYear(input.Nama) {
		helper.Problem(w, http.StatusUnprocessableEntity, "Gunakan tahun berurutan, misalnya 2026/2027.")
		return
	}
	_, err := c.DB.ExecContext(r.Context(), "INSERT INTO tahun_ajaran (nama) VALUES (?)", input.Nama)
	var duplicate *mysql.MySQLError
	if errors.As(err, &duplicate) && duplicate.Number == 1062 {
		helper.Problem(w, http.StatusConflict, "Tahun ajaran sudah ada.")
		return
	}
	if err != nil {
		helper.InternalError(w, "tambah tahun ajaran", err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (c Controller) ActivateAcademicYear(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat mengatur tahun ajaran.")
		return
	}
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID tahun ajaran tidak valid.")
		return
	}
	result, err := c.DB.ExecContext(r.Context(), `INSERT INTO pengaturan_tahun_ajaran (id,tahun_ajaran_id) SELECT 1,id FROM tahun_ajaran WHERE id=? ON DUPLICATE KEY UPDATE tahun_ajaran_id=VALUES(tahun_ajaran_id)`, id)
	if err != nil {
		helper.InternalError(w, "aktifkan tahun ajaran", err)
		return
	}
	n, err := result.RowsAffected()
	if err != nil {
		helper.InternalError(w, "aktifkan tahun ajaran", err)
		return
	}
	if n == 0 {
		var exists bool
		if err := c.DB.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM tahun_ajaran WHERE id=?)", id).Scan(&exists); err != nil {
			helper.InternalError(w, "baca tahun ajaran", err)
			return
		}
		if !exists {
			helper.Problem(w, http.StatusNotFound, "Tahun ajaran tidak ditemukan.")
			return
		}
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
