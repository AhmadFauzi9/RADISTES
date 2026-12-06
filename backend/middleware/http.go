package middleware

import (
	"net/http"
	"net/url"

	"radistes/backend/helper"
)

func Protect(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		if !allowsRequest(r) {
			helper.Problem(w, http.StatusForbidden, "Permintaan lintas asal ditolak.")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func allowsRequest(r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions {
		return true
	}

	// Preserve the Fetch Metadata policy while the module targets Go 1.24.
	if site := r.Header.Get("Sec-Fetch-Site"); site != "" {
		return site == "same-origin" || site == "none"
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	parsed, err := url.Parse(origin)
	return err == nil && parsed.Host == r.Host
}
