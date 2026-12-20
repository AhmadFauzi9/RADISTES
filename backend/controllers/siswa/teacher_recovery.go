package siswa

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func teacherRecoveryFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrTeacherRecoveryBusy) || errors.Is(err, services.ErrTeacherRecoveryUnfinished) || errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if errors.Is(err, services.ErrTeacherRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	studentFailure(w, err)
}
func (c Controller) ReadTeacherRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	record, final, err := services.ReadTeacherRecovery(r.Context(), c.DB, a.ID, r.URL.Query().Get("kunci"))
	if err != nil {
		teacherRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final})
}
func (c Controller) ReserveTeacherRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	var record services.TeacherRecovery
	if !helper.ReadJSON(w, r, (4<<20)+1024, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	if err := services.ReserveTeacherRecovery(r.Context(), c.DB, a.ID, record); err != nil {
		teacherRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
func (c Controller) FinishTeacherRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if err := services.FinishTeacherRecovery(r.Context(), c.DB, a.ID, r.PathValue("proses")); err != nil {
		teacherRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}

func (c Controller) CloseTeacherRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	if err := services.CloseTeacherRecovery(r.Context(), c.DB, a.ID, r.PathValue("proses")); err != nil {
		teacherRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]string{"status": "ditutup"})
}
func (c Controller) RecordTeacherRecoveryFailure(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	var input struct {
		Key    string `json:"key"`
		RowKey string `json:"rowKey"`
		Error  string `json:"error"`
	}
	if !helper.ReadJSON(w, r, 16384, &input) {
		return
	}
	if err := services.RecordTeacherRecoveryFailure(r.Context(), c.DB, a.ID, input.Key, input.RowKey, input.Error); err != nil {
		teacherRecoveryFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
