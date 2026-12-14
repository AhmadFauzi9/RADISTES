package middleware

import (
	"database/sql"
	"errors"
	"net/http"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

const SessionCookie = "radister_session"

func RequestSessionHash(r *http.Request) ([32]byte, bool) {
	cookie, err := r.Cookie(SessionCookie)
	if err != nil {
		return [32]byte{}, false
	}
	return services.SessionHash(cookie.Value)
}

func RequireSession(db *sql.DB, next func(http.ResponseWriter, *http.Request, models.Account)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if hash, ok := RequestSessionHash(r); ok {
			account, err := models.SessionAccount(r.Context(), db, hash)
			if err == nil {
				if account.Admin {
					recorded := &activityResponse{ResponseWriter: w}
					next(recorded, r, account)
					status := recorded.status
					if status == 0 {
						status = http.StatusOK
					}
					recordAdminActivity(db, r, account, status)
				} else {
					next(w, r, account)
				}
				return
			}
			if !errors.Is(err, sql.ErrNoRows) {
				helper.InternalError(w, "baca sesi", err)
				return
			}
		}
		helper.Problem(w, http.StatusUnauthorized, "Silakan masuk terlebih dahulu.")
	}
}
