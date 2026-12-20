package siswa

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func ledgerIDs(r *http.Request) (uint64, uint64, error) {
	class, e1 := strconv.ParseUint(r.PathValue("id"), 10, 63)
	period, e2 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e1 != nil {
		return 0, 0, e1
	}
	return class, period, e2
}

func (c Controller) ReadLedger(w http.ResponseWriter, r *http.Request, a models.Account) {
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID rombel atau periode tidak valid.")
		return
	}
	tx, err := c.DB.BeginTx(r.Context(), &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer tx.Rollback()
	full := a.Admin
	if !full {
		err = tx.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE guru_id=? AND rombel_id=? AND periode_id=?) AND (SELECT COUNT(*) FROM penugasan_wali WHERE guru_id=? AND periode_id=?)=1", a.GuruID, class, period, a.GuruID, period).Scan(&full)
		if err != nil {
			gradeFailure(w, err)
			return
		}
	}
	if !full {
		var assigned bool
		e := tx.QueryRowContext(r.Context(), "SELECT EXISTS(SELECT 1 FROM penugasan_guru_mapel WHERE aktif=TRUE AND guru_id=? AND rombel_id=? AND periode_id=?)", a.GuruID, class, period).Scan(&assigned)
		if e != nil {
			gradeFailure(w, e)
			return
		}
		if !assigned {
			gradeFailure(w, services.ErrGradeForbidden)
			return
		}
	}
	rows, err := tx.QueryContext(r.Context(), `SELECT n.siswa_id,n.mapel_kode,n.nilai,n.revisi FROM nilai_leger n JOIN keanggotaan_rombel k ON k.periode_id=n.periode_id AND k.rombel_id=n.rombel_id AND k.siswa_id=n.siswa_id WHERE n.periode_id=? AND n.rombel_id=? AND k.aktif=TRUE AND (? OR EXISTS (SELECT 1 FROM penugasan_guru_mapel p WHERE p.aktif=TRUE AND p.periode_id=n.periode_id AND p.rombel_id=n.rombel_id AND p.mapel_kode=n.mapel_kode AND p.guru_id=?))`, period, class, full, a.GuruID)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer rows.Close()
	type grade struct {
		StudentID uint64   `json:"siswa_id"`
		Subject   string   `json:"mapel_kode"`
		Score     *float64 `json:"nilai"`
		Revision  uint64   `json:"revisi"`
	}
	grades := []grade{}
	for rows.Next() {
		var item grade
		if err = rows.Scan(&item.StudentID, &item.Subject, &item.Score, &item.Revision); err != nil {
			gradeFailure(w, err)
			return
		}
		grades = append(grades, item)
	}
	if err = rows.Err(); err != nil {
		gradeFailure(w, err)
		return
	}
	rows.Close()
	type support struct {
		StudentID uint64          `json:"siswa_id"`
		Data      json.RawMessage `json:"data"`
		Revision  uint64          `json:"revisi"`
	}
	items := []support{}
	if full {
		supportRows, e := tx.QueryContext(r.Context(), `SELECT d.siswa_id,d.data_json,d.revisi FROM data_pendukung_raport d JOIN keanggotaan_rombel k ON k.periode_id=d.periode_id AND k.rombel_id=d.rombel_id AND k.siswa_id=d.siswa_id WHERE d.periode_id=? AND d.rombel_id=? AND k.aktif=TRUE`, period, class)
		if e != nil {
			gradeFailure(w, e)
			return
		}
		defer supportRows.Close()
		for supportRows.Next() {
			var item support
			if e = supportRows.Scan(&item.StudentID, &item.Data, &item.Revision); e != nil {
				gradeFailure(w, e)
				return
			}
			items = append(items, item)
		}
		if e = supportRows.Err(); e != nil {
			gradeFailure(w, e)
			return
		}
		supportRows.Close()
	}
	if err = tx.Commit(); err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"nilai": grades, "pendukung": items})
}

func (c Controller) CorrectLedger(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID rombel atau periode tidak valid.")
		return
	}
	var input struct {
		Rows []services.LedgerCorrection `json:"nilai"`
	}
	if !helper.ReadJSON(w, r, 1<<20, &input) {
		return
	}
	for _, row := range input.Rows {
		if row.Revision == nil {
			helper.Problem(w, http.StatusBadRequest, "Revisi setiap nilai wajib diisi.")
			return
		}
	}
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		err = services.CorrectLedgerDirectOnce(r.Context(), c.DB, a, period, class, input.Rows, key)
	} else {
		err = services.CorrectLedgerBatch(r.Context(), c.DB, a, period, class, input.Rows)
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c Controller) ImportDKNOnce(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID rombel atau periode tidak valid.")
		return
	}
	var input struct {
		Rows []services.LedgerCorrection `json:"nilai"`
	}
	if !helper.ReadJSON(w, r, 1<<20, &input) {
		return
	}
	result, err := services.ImportLedgerPartialOnce(r.Context(), c.DB, a, period, class, input.Rows, r.Header.Get("Idempotency-Key"))
	if err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) SaveReportSupport(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	class, period, err := ledgerIDs(r)
	if err != nil || class == 0 || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID rombel atau periode tidak valid.")
		return
	}
	var input struct {
		StudentID uint64          `json:"siswa_id"`
		Data      json.RawMessage `json:"data"`
		Revision  *uint64         `json:"revisi"`
	}
	if !helper.ReadJSON(w, r, 32768, &input) {
		return
	}
	if input.StudentID == 0 || input.Revision == nil {
		helper.Problem(w, http.StatusBadRequest, "ID siswa tidak valid.")
		return
	}
	var revision uint64
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		revision, err = services.SaveReportSupportOnce(r.Context(), c.DB, a, period, class, input.StudentID, input.Data, *input.Revision, key)
	} else {
		revision, err = services.SaveReportSupport(r.Context(), c.DB, a, period, class, input.StudentID, input.Data, *input.Revision)
	}
	if err != nil {
		gradeFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]uint64{"revisi": revision})
}
