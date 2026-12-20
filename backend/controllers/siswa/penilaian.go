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

func gradeFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, http.StatusConflict, "Identitas proses sudah digunakan untuk permintaan lain.")
		return
	}
	if errors.Is(err, services.ErrGradeForbidden) {
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses ke penilaian ini.")
		return
	}
	studentFailure(w, err)
}

func assignmentID(r *http.Request) (uint64, error) {
	return strconv.ParseUint(r.PathValue("id"), 10, 63)
}

func (c Controller) ReadGradeDraft(w http.ResponseWriter, r *http.Request, a models.Account) {
	id, err := assignmentID(r)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID penugasan tidak valid.")
		return
	}
	tx, err := c.DB.BeginTx(r.Context(), &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer tx.Rollback()
	var teacher uint64
	err = tx.QueryRowContext(r.Context(), "SELECT guru_id FROM penugasan_guru_mapel WHERE id=? AND aktif=TRUE", id).Scan(&teacher)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	if !a.GuruID.Valid || uint64(a.GuruID.Int64) != teacher {
		gradeFailure(w, services.ErrGradeForbidden)
		return
	}
	rows, err := tx.QueryContext(r.Context(), "SELECT siswa_id,sts,uh1,uh2,uh3,uh4,uh5 FROM draft_nilai WHERE penugasan_id=? ORDER BY siswa_id", id)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer rows.Close()
	items := []services.GradeLine{}
	for rows.Next() {
		var item services.GradeLine
		if err = rows.Scan(&item.StudentID, &item.STS, &item.UH1, &item.UH2, &item.UH3, &item.UH4, &item.UH5); err != nil {
			gradeFailure(w, err)
			return
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		gradeFailure(w, err)
		return
	}
	rows.Close()
	var revision uint64
	var submitted sql.NullInt64
	err = tx.QueryRowContext(r.Context(), "SELECT revisi,revisi_terkirim FROM draft_penilaian WHERE penugasan_id=?", id).Scan(&revision, &submitted)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		gradeFailure(w, err)
		return
	}
	var sent *uint64
	if submitted.Valid {
		v := uint64(submitted.Int64)
		sent = &v
	}
	if err = tx.Commit(); err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"nilai": items, "revisi": revision, "revisi_terkirim": sent})
}

func (c Controller) SaveGradeDraft(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	id, err := assignmentID(r)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID penugasan tidak valid.")
		return
	}
	var input struct {
		Rows     []services.GradeLine `json:"nilai"`
		Revision *uint64              `json:"revisi"`
	}
	if !helper.ReadJSON(w, r, 1<<20, &input) {
		return
	}
	if input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "Revisi draft wajib diisi.")
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	var revision uint64
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		revision, err = services.SaveGradeDraftOnce(r.Context(), c.DB, a, id, input.Rows, *input.Revision, key)
	} else {
		revision, err = services.SaveGradeDraft(r.Context(), c.DB, a, id, input.Rows, *input.Revision)
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revisi": revision})
}

func (c Controller) SubmitGradeDraft(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	id, err := assignmentID(r)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID penugasan tidak valid.")
		return
	}
	var input struct {
		Revision *uint64 `json:"revisi"`
	}
	if !helper.ReadJSON(w, r, 1024, &input) {
		return
	}
	if input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "Revisi draft wajib diisi.")
		return
	}
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	var result services.SubmissionResult
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		result, err = services.SubmitGradeDraftOnce(r.Context(), c.DB, a, id, *input.Revision, key)
	} else {
		result, err = services.SubmitGradeDraft(r.Context(), c.DB, a, id, *input.Revision)
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) ReadGradeOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	id, err := assignmentID(r)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID penugasan tidak valid.")
		return
	}
	kind, result, err := services.ReadGradeOperation(r.Context(), c.DB, a, id, r.PathValue("proses"))
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima.")
		return
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"jenis": kind, "status": "selesai", "hasil": result})
}

func (c Controller) CloseGradeOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	id, err := assignmentID(r)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID penugasan tidak valid.")
		return
	}
	result, err := services.CloseGradeOperation(r.Context(), c.DB, a, id, r.PathValue("proses"))
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) ReadSubmissionStatuses(w http.ResponseWriter, r *http.Request, a models.Account) {
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT p.id,CAST(g.id AS CHAR),g.nama,r.kode,p.mapel_kode,COALESCE(d.revisi,0),d.revisi_terkirim,s.id,DATE_FORMAT(s.dikirim_pada,'%Y-%m-%dT%H:%i:%s.%fZ'),(SELECT COUNT(*) FROM detail_setoran_nilai detail WHERE detail.setoran_id=s.id) FROM penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id JOIN rombel r ON r.id=p.rombel_id LEFT JOIN draft_penilaian d ON d.penugasan_id=p.id LEFT JOIN setoran_nilai s ON s.penugasan_id=p.id AND s.revisi=d.revisi_terkirim WHERE p.aktif=TRUE AND p.periode_id=? AND (? OR p.guru_id=? OR EXISTS (SELECT 1 FROM penugasan_wali w WHERE w.periode_id=p.periode_id AND w.rombel_id=p.rombel_id AND w.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=w.periode_id AND w2.guru_id=w.guru_id)=1)) ORDER BY p.id`, period, a.Admin, a.GuruID, a.GuruID)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer rows.Close()
	type item struct {
		ID           uint64  `json:"penugasan_id"`
		Teacher      string  `json:"kode_guru"`
		TeacherName  string  `json:"nama_guru"`
		Class        string  `json:"rombel"`
		Subject      string  `json:"mapel_kode"`
		Revision     uint64  `json:"revisi"`
		SentRevision *uint64 `json:"revisi_terkirim"`
		SubmissionID *uint64 `json:"setoran_id"`
		SubmittedAt  *string `json:"dikirim_pada"`
		StudentCount int     `json:"jumlah_siswa"`
	}
	result := []item{}
	for rows.Next() {
		var row item
		var sent sql.NullInt64
		var submission sql.NullInt64
		var submittedAt sql.NullString
		if err = rows.Scan(&row.ID, &row.Teacher, &row.TeacherName, &row.Class, &row.Subject, &row.Revision, &sent, &submission, &submittedAt, &row.StudentCount); err != nil {
			gradeFailure(w, err)
			return
		}
		if sent.Valid {
			v := uint64(sent.Int64)
			row.SentRevision = &v
		}
		if submission.Valid {
			id := uint64(submission.Int64)
			row.SubmissionID = &id
		}
		if submittedAt.Valid {
			row.SubmittedAt = &submittedAt.String
		}
		result = append(result, row)
	}
	if err = rows.Err(); err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"setoran": result})
}
