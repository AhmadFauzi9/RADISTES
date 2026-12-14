package helper

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
)

func JSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func Problem(w http.ResponseWriter, status int, message string) {
	JSON(w, status, map[string]string{"error": message})
}

func InternalError(w http.ResponseWriter, operation string, err error) {
	// A browser navigation, refresh, or AbortController cleanup can cancel a
	// request after the database call has started. It is not an application
	// failure and should not flood the backend log or produce a second response.
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return
	}
	log.Printf("%s: %v", operation, err)
	Problem(w, http.StatusInternalServerError, "Permintaan gagal diproses.")
}
