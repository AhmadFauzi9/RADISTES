package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"
	"time"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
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
	rows, err := c.DB.QueryContext(r.Context(), `SELECT p.id,g.id,CAST(g.id AS CHAR),g.nama,r.kode,p.mapel_kode
		FROM penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id
		JOIN rombel r ON r.id=p.rombel_id JOIN periode_penilaian per ON per.id=p.periode_id
		WHERE p.aktif=TRUE AND p.periode_id=? AND r.tahun_ajaran_id=per.tahun_ajaran_id AND (? OR g.id=?)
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
		ExpectedIDs    *[]uint64             `json:"penugasan_asal_ids,omitempty"`
		Name           *string               `json:"nama,omitempty"`
		SchoolCode     *string               `json:"kode_kurikulum,omitempty"`
		Import         bool                  `json:"impor,omitempty"`
	}
	if !helper.ReadJSON(w, r, 1<<20, &input) {
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	op, err := teacherOperation(r, account, "guru.penugasan", input)
	if err != nil {
		studentFailure(w, err)
		return
	}
	if input.Import {
		if input.ReplaceTeacher != "" || input.ReplaceSubject != "" || input.Name != nil || input.SchoolCode != nil {
			helper.Problem(w, http.StatusUnprocessableEntity, "Impor tidak dapat mengganti penugasan atau identitas melalui formulir edit.")
			return
		}
		result, importErr := services.ImportMapelAssignments(r.Context(), c.DB, input.Year, input.Semester, input.Rows, op)
		if importErr != nil {
			studentFailure(w, importErr)
			return
		}
		helper.JSON(w, http.StatusOK, result)
		return
	}
	err = services.SaveMapelAssignmentsCheckedWithIdentity(r.Context(), c.DB, input.Year, input.Semester, input.Rows, input.ReplaceTeacher, input.ReplaceSubject, input.ExpectedIDs, services.TeacherIdentityInput{Name: input.Name, SchoolCode: input.SchoolCode}, op)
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
	op, err := teacherOperation(r, account, "guru.akhiri_penugasan", id)
	if err != nil {
		studentFailure(w, err)
		return
	}
	err = services.EndMapelAssignment(r.Context(), c.DB, id, op)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Penugasan tidak ditemukan.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
