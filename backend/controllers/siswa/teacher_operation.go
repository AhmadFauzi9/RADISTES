package siswa

import (
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
)

func (c Controller) CloseTeacherOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !studentRequestOwner(w, r, account, false) {
		return
	}
	result, err := services.CloseTeacherOperation(r.Context(), c.DB, account.ID, r.PathValue("proses"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	if !account.Admin {
		delete(result, "error")
	}
	helper.JSON(w, 200, result)
}

func teacherOperation(r *http.Request, account models.Account, kind string, payload any) (*services.IdempotentOperation, error) {
	if owner := r.Header.Get("X-Radister-Account"); owner != "" && owner != strconv.FormatUint(account.ID, 10) {
		return nil, services.StudentInputError("Akun sudah berubah. Buka kembali proses dengan akun pemiliknya.")
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		return nil, nil
	}
	return services.NewTeacherOperation(account.ID, key, kind, payload)
}
