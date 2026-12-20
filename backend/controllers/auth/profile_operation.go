package auth

import (
	"database/sql"
	"errors"
	"net/http"
	"radister/backend/helper"
	"radister/backend/middleware"
	"radister/backend/models"
	"radister/backend/services"
	"strconv"
)

func profileRequestOwner(w http.ResponseWriter, r *http.Request, account models.Account) bool {
	if r.Header.Get("Idempotency-Key") != "" && r.Header.Get("X-Radister-Account") != strconv.FormatUint(account.ID, 10) {
		helper.Problem(w, http.StatusConflict, "Akun berubah. Muat ulang Profil sebelum menyimpan.")
		return false
	}
	return true
}

func profileOperationError(w http.ResponseWriter, err error) bool {
	if errors.Is(err, services.ErrOperationMismatch) {
		helper.Problem(w, http.StatusConflict, "Identitas proses profil sudah digunakan atau ditutup. Periksa status sebelum menyimpan lagi.")
		return true
	}
	if errors.Is(err, services.ErrInvalidCredentials) {
		helper.Problem(w, http.StatusForbidden, "Password saat ini salah atau sesi sudah berubah.")
		return true
	}
	var input *services.StudentInputError
	if errors.As(err, &input) {
		helper.Problem(w, http.StatusUnprocessableEntity, err.Error())
		return true
	}
	return false
}
func (c *Controller) ProfileCapabilities(w http.ResponseWriter, r *http.Request, account models.Account) {
	helper.JSON(w, http.StatusOK, map[string]int{"idempotensi_profil": 1})
}
func (c *Controller) ProfileOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if owner := r.Header.Get("X-Radister-Account"); owner != "" && owner != strconv.FormatUint(account.ID, 10) {
		helper.Problem(w, 409, "Akun berubah. Buka kembali Profil memakai akun pemilik proses.")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	result, err := services.ReadProfileOperation(r.Context(), c.DB, account.ID, r.PathValue("proses"))
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Hasil belum tersedia untuk akun ini. Proses mungkin belum diterima atau masih berjalan.")
		return
	}
	if profileOperationError(w, err) {
		return
	}
	if err != nil {
		helper.InternalError(w, "baca proses profil", err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}
func (c *Controller) CloseProfileOperation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if owner := r.Header.Get("X-Radister-Account"); owner != "" && owner != strconv.FormatUint(account.ID, 10) {
		helper.Problem(w, 409, "Akun berubah. Buka kembali Profil memakai akun pemilik proses.")
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	result, err := services.CloseProfileOperation(r.Context(), c.DB, account.ID, session, r.PathValue("proses"))
	if profileOperationError(w, err) {
		return
	}
	if err != nil {
		helper.InternalError(w, "tutup proses profil", err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}
