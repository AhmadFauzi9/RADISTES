package auth

import (
	"context"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"radistes/backend/helper"
	"radistes/backend/middleware"
	"radistes/backend/models"
	"radistes/backend/services"
)

func (c *Controller) RecoveryStatus(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Pemulihan ini tersedia untuk Admin.")
		return
	}
	status, err := c.Recovery.Status(r.Context(), account.ID)
	if err != nil {
		helper.InternalError(w, "baca konfigurasi pemulihan", err)
		return
	}
	helper.JSON(w, http.StatusOK, status)
}

func (c *Controller) recoveryAllowed(w http.ResponseWriter, account models.Account) bool {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Pemulihan ini tersedia untuk Admin.")
		return false
	}
	if !c.Recovery.Available() {
		helper.Problem(w, http.StatusServiceUnavailable, services.ErrRecoveryUnavailable.Error())
		return false
	}
	return true
}

func recoveryError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, services.ErrRecoveryProof):
		helper.Problem(w, http.StatusForbidden, err.Error())
	case errors.Is(err, services.ErrRecoveryEnrolled):
		helper.Problem(w, http.StatusConflict, err.Error())
	case errors.Is(err, services.ErrRecoveryUnavailable):
		helper.Problem(w, http.StatusServiceUnavailable, err.Error())
	case errors.Is(err, services.ErrRecoveryWait), errors.Is(err, services.ErrRecoverySendLimit):
		helper.Problem(w, http.StatusTooManyRequests, err.Error())
	default:
		helper.InternalError(w, "pemulihan akun", err)
	}
}

func (c *Controller) recoveryCheck(w http.ResponseWriter, key string, run func() error) bool {
	select {
	case c.loginSlots <- struct{}{}:
		defer func() { <-c.loginSlots }()
	default:
		helper.Problem(w, http.StatusTooManyRequests, "Server sedang sibuk. Coba lagi sebentar.")
		return false
	}
	attempt, wait := c.recoveryAttempts.begin(key, time.Now())
	if wait > 0 {
		helper.Problem(w, http.StatusTooManyRequests, "Terlalu banyak percobaan pemulihan. Coba lagi nanti.")
		return false
	}
	err := run()
	c.recoveryAttempts.finish(key, attempt, time.Now(), err == nil, errors.Is(err, services.ErrRecoveryProof))
	if err != nil {
		recoveryError(w, err)
		return false
	}
	return true
}

func (c *Controller) StartAuthenticator(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Password string `json:"password"`
	}
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	var setup services.AuthenticatorSetup
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		var err error
		setup, err = c.Recovery.StartAuthenticator(r.Context(), account, session, input.Password)
		return err
	}) {
		helper.JSON(w, http.StatusOK, setup)
	}
}

func (c *Controller) ConfirmAuthenticator(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Ticket string `json:"tiket"`
		Code   string `json:"kode"`
	}
	if !helper.ReadJSON(w, r, 4<<10, &input) {
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	var backup string
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		var err error
		backup, err = c.Recovery.ConfirmAuthenticator(r.Context(), account.ID, session, input.Ticket, strings.TrimSpace(input.Code))
		return err
	}) {
		helper.JSON(w, http.StatusOK, map[string]string{"kode_cadangan": backup})
	}
}

func enrollmentKey(account models.Account) string {
	return "admin:" + strconv.FormatUint(account.ID, 10)
}

func (c *Controller) StartAuthenticatorRotation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Password string `json:"password"`
		Code     string `json:"kode"`
	}
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	var setup services.AuthenticatorSetup
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		var err error
		setup, err = c.Recovery.StartAuthenticatorRotation(r.Context(), account, session, input.Password, strings.TrimSpace(input.Code))
		return err
	}) {
		helper.JSON(w, http.StatusOK, setup)
	}
}

func (c *Controller) ConfirmAuthenticatorRotation(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Ticket string `json:"tiket"`
		Code   string `json:"kode"`
	}
	if !helper.ReadJSON(w, r, 4<<10, &input) {
		return
	}
	session, _ := middleware.RequestSessionHash(r)
	var backup string
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		var err error
		backup, err = c.Recovery.ConfirmAuthenticatorRotation(r.Context(), account.ID, session, input.Ticket, strings.TrimSpace(input.Code))
		return err
	}) {
		helper.JSON(w, http.StatusOK, map[string]string{"kode_cadangan": backup})
	}
}

func (c *Controller) RenewBackup(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Password string `json:"password"`
		Code     string `json:"kode"`
	}
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	var backup string
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		var err error
		backup, err = c.Recovery.RenewBackup(r.Context(), account.ID, input.Password, strings.TrimSpace(input.Code))
		return err
	}) {
		helper.JSON(w, http.StatusOK, map[string]string{"kode_cadangan": backup})
	}
}

func (c *Controller) RecoveryOptions(w http.ResponseWriter, _ *http.Request) {
	helper.JSON(w, http.StatusOK, map[string]bool{"tersedia": c.Recovery.Available(), "email_tersedia": c.Recovery.EmailAvailable()})
}

func (c *Controller) RequestRecoveryEmail(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Username string `json:"username"`
	}
	if !helper.ReadJSON(w, r, 4<<10, &input) {
		return
	}
	if !c.Recovery.EmailAvailable() {
		recoveryError(w, services.ErrRecoveryUnavailable)
		return
	}
	if username, ok := services.NormalizeUsername(input.Username); ok {
		select {
		case c.recoveryMailSlots <- struct{}{}:
			go func() {
				defer func() { <-c.recoveryMailSlots }()
				ctx, cancel := context.WithTimeout(context.Background(), 18*time.Second)
				defer cancel()
				if err := c.Recovery.SendResetEmail(ctx, username); err != nil && !errors.Is(err, services.ErrRecoveryProof) && !errors.Is(err, services.ErrRecoveryWait) && !errors.Is(err, services.ErrRecoverySendLimit) {
					log.Printf("pengiriman kode pemulihan: %v", err)
				}
			}()
		default:
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c *Controller) ResetPassword(w http.ResponseWriter, r *http.Request) {
	if !c.Recovery.Available() {
		recoveryError(w, services.ErrRecoveryUnavailable)
		return
	}
	var input struct {
		Username      string `json:"username"`
		Method        string `json:"metode"`
		Authenticator string `json:"authenticator"`
		Code          string `json:"kode"`
		Password      string `json:"password_baru"`
	}
	if !helper.ReadJSON(w, r, 16<<10, &input) {
		return
	}
	if err := services.ValidateNewPassword(input.Password); err != nil {
		helper.Problem(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	username, valid := services.NormalizeUsername(input.Username)
	if !valid || (input.Method != "cadangan" && input.Method != "email") || len(input.Code) > 64 {
		recoveryError(w, services.ErrRecoveryProof)
		return
	}
	if c.recoveryCheck(w, "reset:"+username, func() error {
		return c.Recovery.Reset(r.Context(), username, input.Method, strings.TrimSpace(input.Authenticator), strings.TrimSpace(input.Code), input.Password)
	}) {
		c.loginAttempts.clear(username)
		http.SetCookie(w, c.cookie("", -1, time.Unix(0, 0).UTC()))
		w.WriteHeader(http.StatusNoContent)
	}
}

func (c *Controller) BeginRecoveryEmail(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Code     string `json:"kode"`
	}
	if !helper.ReadJSON(w, r, 8<<10, &input) {
		return
	}
	address, valid := services.RecoveryEmailAddress(input.Email)
	if !valid {
		helper.Problem(w, http.StatusUnprocessableEntity, "Masukkan alamat email yang valid.")
		return
	}
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		return c.Recovery.BeginEmailVerification(ctx, account.ID, input.Password, strings.TrimSpace(input.Code), address)
	}) {
		w.WriteHeader(http.StatusNoContent)
	}
}

func (c *Controller) ConfirmRecoveryEmail(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !c.recoveryAllowed(w, account) {
		return
	}
	var input struct {
		Code string `json:"kode"`
	}
	if !helper.ReadJSON(w, r, 4<<10, &input) {
		return
	}
	if c.recoveryCheck(w, enrollmentKey(account), func() error {
		return c.Recovery.ConfirmEmail(r.Context(), account.ID, strings.TrimSpace(input.Code))
	}) {
		w.WriteHeader(http.StatusNoContent)
	}
}
