package siswa

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

// The client checks this before any automatic replay, so an older backend
// which ignores Idempotency-Key cannot accidentally receive a second write.
func (c Controller) StudentOperationCapabilities(w http.ResponseWriter, _ *http.Request, _ models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"idempotensi_leger_langsung": 1, "idempotensi_siswa": 1, "pembersihan_siswa": 1, "perkembangan_siswa": 1, "idempotensi_mapel": 1, "idempotensi_master": 1, "idempotensi_dkn": 1, "idempotensi_nilai": 1, "idempotensi_impor_siswa": 1, "idempotensi_pengaturan": 1, "idempotensi_guru": 1, "hapus_guru_dan_penugasan": 1, "impor_guru_parsial": 1, "impor_baris_parsial": 1, "akun_guru_nonaktif_v2": 1, "catatan_hapus_guru": 1})
}

func (c Controller) CancelStudentOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	result, err := services.CancelStudentOperation(r.Context(), c.DB, account.ID, r.PathValue("id"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) CloseStudentOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	result, err := services.CloseStudentOperation(r.Context(), c.DB, account.ID, r.PathValue("id"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) CloseMasterOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !studentRequestOwner(w, r, account, false) {
		return
	}
	result, err := services.CloseMasterOperation(r.Context(), c.DB, account.ID, r.PathValue("id"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) CloseDKNOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !studentRequestOwner(w, r, account, true) {
		return
	}
	result, err := services.CloseDKNOperation(r.Context(), c.DB, account.ID, r.PathValue("id"))
	if err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) ReadAdminOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !studentRequestOwner(w, r, account, false) {
		return
	}
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat memeriksa proses ini.")
		return
	}
	kind, result, err := services.ReadAdminOperation(r.Context(), c.DB, account.ID, r.PathValue("id"))
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Hasil proses belum tersedia. Proses mungkin masih berjalan atau belum diterima.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	status := "selesai"
	if kind == "dkn.dibatalkan" {
		status = "dibatalkan"
	}
	if kind == "leger.impor_dkn" {
		var progress services.ImportBatchResult
		if json.Unmarshal(result, &progress) == nil {
			if progress.Stopped {
				status = "dihentikan"
			} else if len(progress.Pending) > 0 {
				status = "belum_selesai"
			}
		}
	}
	helper.JSON(w, http.StatusOK, map[string]any{"jenis": kind, "status": status, "hasil": result})
}

func (c Controller) ReadStudentEditOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	result, err := services.ReadStudentEditOperation(r.Context(), c.DB, account.ID, r.PathValue("id"))
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Hasil proses belum tersedia. Proses mungkin masih berjalan atau belum diterima.")
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"jenis": "siswa.perubahan", "status": "selesai", "hasil": result})
}
