package auth

import (
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strconv"
	"time"

	"radister/backend/helper"
	"radister/backend/middleware"
	"radister/backend/models"
	"radister/backend/services"
)

type Controller struct {
	DB                *sql.DB
	Recovery          *services.Recovery
	secureCookies     bool
	loginSlots        chan struct{}
	loginAttempts     loginLimiter
	recoveryAttempts  loginLimiter
	recoveryMailSlots chan struct{}
	setupEnabled      bool
	setupTokenHash    [32]byte
}

func New(db *sql.DB, secureCookies bool, setupToken string, recovery *services.Recovery) *Controller {
	return &Controller{
		DB: db, Recovery: recovery, secureCookies: secureCookies, loginSlots: make(chan struct{}, 4), recoveryMailSlots: make(chan struct{}, 4),
		setupEnabled: len(setupToken) >= 32, setupTokenHash: sha256.Sum256([]byte(setupToken)),
	}
}

func (c *Controller) Login(w http.ResponseWriter, r *http.Request) {
	contentType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || contentType != "application/json" {
		helper.Problem(w, http.StatusUnsupportedMediaType, "Gunakan application/json.")
		return
	}

	var input struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || decoder.Decode(new(any)) != io.EOF {
		helper.Problem(w, http.StatusBadRequest, "Data masuk tidak valid.")
		return
	}
	username, validUsername := services.NormalizeUsername(input.Username)
	if !validUsername || input.Password == "" || len(input.Password) > 1024 {
		helper.Problem(w, http.StatusBadRequest, "Isi username dan password yang valid.")
		return
	}

	// Bound simultaneous CPU-intensive password checks for the local API.
	select {
	case c.loginSlots <- struct{}{}:
		defer func() { <-c.loginSlots }()
	default:
		helper.Problem(w, http.StatusTooManyRequests, "Server sedang memproses permintaan masuk. Coba lagi.")
		return
	}
	attempt, wait := c.loginAttempts.begin(username, time.Now())
	if wait > 0 {
		loginWait(w, wait)
		return
	}

	token, expiresAt, err := services.Login(r.Context(), c.DB, username, input.Password)
	invalid := errors.Is(err, services.ErrInvalidCredentials)
	if wait := c.loginAttempts.finish(username, attempt, time.Now(), err == nil, invalid); wait > 0 {
		loginWait(w, wait)
		return
	}
	if invalid {
		helper.Problem(w, http.StatusUnauthorized, "Username atau password salah.")
		return
	}
	if err != nil {
		helper.InternalError(w, "login", err)
		return
	}
	http.SetCookie(w, c.cookie(token, int(services.SessionAge.Seconds()), expiresAt))
	w.WriteHeader(http.StatusNoContent)
}

func loginWait(w http.ResponseWriter, wait time.Duration) {
	seconds := int((wait + time.Second - 1) / time.Second)
	w.Header().Set("Retry-After", strconv.Itoa(seconds))
	if seconds < 60 {
		helper.Problem(w, http.StatusTooManyRequests, "Terlalu banyak percobaan masuk. Tunggu sebentar, lalu coba lagi.")
		return
	}
	minutes := (seconds + 59) / 60
	helper.Problem(w, http.StatusTooManyRequests, fmt.Sprintf("Terlalu banyak percobaan masuk. Coba lagi dalam %d menit.", minutes))
}

func (c *Controller) cookie(value string, maxAge int, expires time.Time) *http.Cookie {
	return &http.Cookie{
		Name: middleware.SessionCookie, Value: value, Path: "/api/v1", MaxAge: maxAge, Expires: expires,
		HttpOnly: true, Secure: c.secureCookies, SameSite: http.SameSiteStrictMode,
	}
}

func (c *Controller) Logout(w http.ResponseWriter, r *http.Request) {
	if hash, ok := middleware.RequestSessionHash(r); ok {
		if err := models.DeleteSession(r.Context(), c.DB, hash); err != nil {
			helper.InternalError(w, "hapus sesi", err)
			return
		}
	}
	http.SetCookie(w, c.cookie("", -1, time.Unix(0, 0).UTC()))
	w.WriteHeader(http.StatusNoContent)
}

func (c *Controller) Me(w http.ResponseWriter, r *http.Request, a models.Account) {
	role := "gurumapel"
	assignments := []models.WaliAssignment{}
	if a.Admin {
		role = "admin"
		if a.Superadmin {
			role = "superadmin"
		}
	} else {
		var err error
		assignments, err = models.WaliAssignments(r.Context(), c.DB, a.GuruID.Int64)
		if err != nil {
			helper.InternalError(w, "baca penugasan wali", err)
			return
		}
		if len(assignments) > 0 {
			role = "walikelas"
		}
	}
	hasPhoto, err := models.HasAccountPhoto(r.Context(), c.DB, a.ID)
	if err != nil {
		helper.InternalError(w, "baca status foto akun", err)
		return
	}
	profile := struct {
		models.Account
		Role     string                  `json:"role"`
		Wali     []models.WaliAssignment `json:"penugasan_wali"`
		PhotoURL string                  `json:"foto_url,omitempty"`
	}{Account: a, Role: role, Wali: assignments}
	if hasPhoto {
		profile.PhotoURL = photoPath
	}
	helper.JSON(w, http.StatusOK, profile)
}
