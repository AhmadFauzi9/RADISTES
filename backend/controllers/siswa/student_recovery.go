package siswa

import (
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
)

func studentRequestOwner(w http.ResponseWriter, r *http.Request, a models.Account, required bool) bool {
	owner := r.Header.Get("X-Radister-Account")
	if (required || owner != "") && owner != strconv.FormatUint(a.ID, 10) {
		helper.Problem(w, 409, "Akun sudah berubah. Buka kembali proses dengan akun pemiliknya.")
		return false
	}
	return true
}

func (c Controller) ReadStudentRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	record, final, err := services.ReadStudentRecovery(r.Context(), c.DB, a.ID, r.URL.Query().Get("kunci"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"proses": record, "local_final": final})
}
func (c Controller) ReserveStudentRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	var record services.StudentRecovery
	if !helper.ReadJSON(w, r, 4<<20, &record) {
		return
	}
	if record.Key != r.Header.Get("Idempotency-Key") {
		helper.Problem(w, 400, "Identitas proses tidak sesuai.")
		return
	}
	err := services.ReserveStudentRecovery(r.Context(), c.DB, a.ID, record)
	if errors.Is(err, services.ErrStudentRecoveryFinal) {
		helper.Problem(w, 410, err.Error())
		return
	}
	if errors.Is(err, services.ErrStudentRecoveryBusy) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"ok": true})
}
func (c Controller) FinishStudentRecovery(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, true) {
		return
	}
	err := services.FinishStudentRecovery(r.Context(), c.DB, a.ID, r.PathValue("proses"))
	if errors.Is(err, services.ErrStudentRecoveryUnfinished) {
		helper.Problem(w, 409, err.Error())
		return
	}
	if err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]any{"ok": true})
}
