package auth

import (
	"bytes"
	"database/sql"
	"encoding/binary"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"mime"
	"net/http"
	"strings"
	"unicode/utf8"

	"radistes/backend/helper"
	"radistes/backend/middleware"
	"radistes/backend/models"
	"radistes/backend/services"
	"radistes/backend/third_party/mysql"
)

const photoLimit = 1 << 20
const photoPath = "/api/v1/me/foto"

func (c *Controller) UpdateProfile(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !profileRequestOwner(w, r, account) {
		return
	}
	var input struct {
		Nama     *string `json:"nama"`
		Username *string `json:"username"`
	}
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	if input.Nama == nil && input.Username == nil {
		helper.Problem(w, http.StatusUnprocessableEntity, "Isi nama lengkap atau username.")
		return
	}
	if input.Nama != nil {
		name := strings.TrimSpace(*input.Nama)
		if name == "" || utf8.RuneCountInString(name) > 160 {
			helper.Problem(w, http.StatusUnprocessableEntity, "Isi nama lengkap dengan maksimal 160 karakter.")
			return
		}
		input.Nama = &name
	}
	if input.Username != nil {
		username, valid := services.NormalizeUsername(*input.Username)
		if !valid {
			helper.Problem(w, http.StatusUnprocessableEntity, "Username harus 3–64 karakter. Gunakan huruf, angka, titik, garis bawah, atau tanda hubung.")
			return
		}
		input.Username = &username
	}
	var err error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		session, _ := middleware.RequestSessionHash(r)
		err = services.SaveProfileIdentityOnce(r.Context(), c.DB, account.ID, session, key, input.Nama, input.Username)
		if profileOperationError(w, err) {
			return
		}
	} else {
		err = models.UpdateAccountProfile(r.Context(), c.DB, account.ID, input.Nama, input.Username)
	}
	var dbError *mysql.MySQLError
	if errors.As(err, &dbError) && dbError.Number == 1062 {
		helper.Problem(w, http.StatusConflict, "Username sudah tersedia.")
		return
	}
	if err != nil {
		helper.InternalError(w, "ubah profil akun", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c *Controller) ProfilePhoto(w http.ResponseWriter, r *http.Request, account models.Account) {
	mediaType, data, err := models.AccountPhoto(r.Context(), c.DB, account.ID)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Foto profil belum tersedia.")
		return
	}
	if err != nil {
		helper.InternalError(w, "baca foto akun", err)
		return
	}
	w.Header().Set("Content-Type", mediaType)
	_, _ = w.Write(data)
}

func (c *Controller) UpdateProfilePhoto(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !profileRequestOwner(w, r, account) {
		return
	}
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || (mediaType != "image/jpeg" && mediaType != "image/png" && mediaType != "image/webp") {
		helper.Problem(w, http.StatusUnsupportedMediaType, "Gunakan foto PNG, JPEG, atau WebP.")
		return
	}
	data, err := io.ReadAll(http.MaxBytesReader(w, r.Body, photoLimit))
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		helper.Problem(w, http.StatusRequestEntityTooLarge, "Ukuran foto maksimal 1 MB.")
		return
	}
	if err != nil || !validPhoto(mediaType, data) {
		helper.Problem(w, http.StatusUnprocessableEntity, "Foto tidak terbaca atau formatnya tidak sesuai.")
		return
	}
	var saveErr error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		session, _ := middleware.RequestSessionHash(r)
		saveErr = services.SaveProfilePhotoOnce(r.Context(), c.DB, account.ID, session, key, mediaType, data)
		if profileOperationError(w, saveErr) {
			return
		}
	} else {
		saveErr = models.SaveAccountPhoto(r.Context(), c.DB, account.ID, mediaType, data)
	}
	if saveErr != nil {
		helper.InternalError(w, "simpan foto akun", saveErr)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func validPhoto(mediaType string, data []byte) bool {
	if http.DetectContentType(data) != mediaType {
		return false
	}
	if mediaType == "image/webp" {
		// The standard library recognizes WebP headers but does not decode WebP.
		return len(data) >= 20 && uint64(binary.LittleEndian.Uint32(data[4:8]))+8 == uint64(len(data))
	}
	_, _, err := image.DecodeConfig(bytes.NewReader(data))
	return err == nil
}

func (c *Controller) RemoveProfilePhoto(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !profileRequestOwner(w, r, account) {
		return
	}
	var err error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		session, _ := middleware.RequestSessionHash(r)
		err = services.DeleteProfilePhotoOnce(r.Context(), c.DB, account.ID, session, key)
		if profileOperationError(w, err) {
			return
		}
	} else {
		err = models.DeleteAccountPhoto(r.Context(), c.DB, account.ID)
	}
	if err != nil {
		helper.InternalError(w, "hapus foto akun", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c *Controller) UpdatePassword(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !profileRequestOwner(w, r, account) {
		return
	}
	var input struct {
		Current string `json:"password_saat_ini"`
		New     string `json:"password_baru"`
	}
	if !helper.ReadJSON(w, r, 16<<10, &input) {
		return
	}
	if input.Current == "" || len(input.Current) > 1024 {
		helper.Problem(w, http.StatusUnprocessableEntity, "Periksa kembali password saat ini.")
		return
	}
	if err := services.ValidateNewPassword(input.New); err != nil {
		helper.Problem(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	session, ok := middleware.RequestSessionHash(r)
	if !ok {
		helper.Problem(w, http.StatusUnauthorized, "Silakan masuk terlebih dahulu.")
		return
	}
	select {
	case c.loginSlots <- struct{}{}:
		defer func() { <-c.loginSlots }()
	default:
		helper.Problem(w, http.StatusTooManyRequests, "Server sedang memproses permintaan lain. Coba lagi.")
		return
	}
	var err error
	if key := r.Header.Get("Idempotency-Key"); key != "" {
		err = services.ChangeProfilePasswordOnce(r.Context(), c.DB, account.ID, session, key, input.Current, input.New)
		if profileOperationError(w, err) {
			return
		}
	} else {
		err = services.ChangePassword(r.Context(), c.DB, account.ID, session, input.Current, input.New, account.GuruCode)
	}
	if errors.Is(err, services.ErrInvalidCredentials) {
		helper.Problem(w, http.StatusForbidden, "Password saat ini salah atau sesi sudah berubah.")
		return
	}
	if err != nil {
		helper.InternalError(w, "ubah password akun", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
