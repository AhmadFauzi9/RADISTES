package siswa

import (
	"database/sql"
	"errors"
	"net/http"
	"strconv"

	"radistes/backend/helper"
	"radistes/backend/models"
)

// Read marks belong to an account and a particular submission, not a draft
// revision or a class. Wali access follows the current assignment to the class.
func (c Controller) ReadSubmissionNotices(w http.ResponseWriter, r *http.Request, a models.Account) {
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT s.id,g.nama,r.kode,p.mapel_kode,DATE_FORMAT(s.dikirim_pada,'%Y-%m-%dT%H:%i:%s.%fZ'),(SELECT COUNT(*) FROM detail_setoran_nilai d WHERE d.setoran_id=s.id) FROM setoran_nilai s JOIN penugasan_guru_mapel p ON p.id=s.penugasan_id JOIN guru g ON g.id=p.guru_id JOIN rombel r ON r.id=p.rombel_id LEFT JOIN notifikasi_setoran_dibaca b ON b.setoran_id=s.id AND b.akun_id=? WHERE p.periode_id=? AND b.setoran_id IS NULL AND (? OR EXISTS (SELECT 1 FROM penugasan_wali w WHERE w.periode_id=p.periode_id AND w.rombel_id=p.rombel_id AND w.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=w.periode_id AND w2.guru_id=w.guru_id)=1)) ORDER BY s.dikirim_pada DESC,s.id DESC`, a.ID, period, a.Admin, a.GuruID)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer rows.Close()
	type item struct {
		ID      uint64 `json:"setoran_id"`
		Name    string `json:"nama_guru"`
		Class   string `json:"rombel"`
		Subject string `json:"mapel_kode"`
		Time    string `json:"dikirim_pada"`
		Count   int    `json:"jumlah_siswa"`
	}
	result := []item{}
	for rows.Next() {
		var row item
		if err = rows.Scan(&row.ID, &row.Name, &row.Class, &row.Subject, &row.Time, &row.Count); err != nil {
			gradeFailure(w, err)
			return
		}
		result = append(result, row)
	}
	if err = rows.Err(); err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"setoran": result})
}

func (c Controller) MarkSubmissionNoticeRead(w http.ResponseWriter, r *http.Request, a models.Account) {
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID setoran tidak valid.")
		return
	}
	tx, err := c.DB.BeginTx(r.Context(), nil)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer tx.Rollback()
	var found uint64
	err = tx.QueryRowContext(r.Context(), `SELECT s.id FROM setoran_nilai s JOIN penugasan_guru_mapel p ON p.id=s.penugasan_id WHERE s.id=? AND (? OR EXISTS (SELECT 1 FROM penugasan_wali w WHERE w.periode_id=p.periode_id AND w.rombel_id=p.rombel_id AND w.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=w.periode_id AND w2.guru_id=w.guru_id)=1)) FOR UPDATE`, id, a.Admin, a.GuruID).Scan(&found)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses ke setoran ini.")
		return
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	if _, err = tx.ExecContext(r.Context(), `INSERT INTO notifikasi_setoran_dibaca(akun_id,setoran_id,dibaca_pada) VALUES (?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE setoran_id=VALUES(setoran_id)`, a.ID, id); err != nil {
		gradeFailure(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"dibaca": true})
}
