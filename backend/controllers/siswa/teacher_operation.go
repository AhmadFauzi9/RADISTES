package siswa

import (
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) CloseTeacherOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	result, err := services.CloseTeacherOperation(r.Context(), c.DB, account.ID, r.PathValue("proses"))
	if err != nil {
		studentFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, result)
}

func teacherOperation(r *http.Request, account models.Account, kind string, payload any) (*services.IdempotentOperation, error) {
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		return nil, nil
	}
	return services.NewTeacherOperation(account.ID, key, kind, payload)
}
