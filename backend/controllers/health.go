package controllers

import (
	"database/sql"
	"net/http"

	"radistes/backend/helper"
)

func Health(db *sql.DB) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if err := db.PingContext(r.Context()); err != nil {
			helper.Problem(w, http.StatusServiceUnavailable, "Database tidak tersedia.")
			return
		}
		helper.JSON(w, http.StatusOK, map[string]string{"status": "ok", "database": "ok"})
	}
}
