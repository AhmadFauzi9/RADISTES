package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestProtect(t *testing.T) {
	handler := Protect(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	for _, tc := range []struct {
		name, method, site, origin string
		status                     int
	}{
		{"CLI request", "POST", "", "", 204},
		{"same origin", "POST", "same-origin", "https://radistes.test", 204},
		{"direct browser navigation", "POST", "none", "", 204},
		{"cross-site post", "POST", "cross-site", "https://other.test", 403},
		{"same-site different origin", "POST", "same-site", "https://other.radistes.test", 403},
		{"cross-site read", "GET", "cross-site", "https://other.test", 204},
		{"origin fallback accepted", "POST", "", "https://radistes.test", 204},
		{"origin fallback rejected", "POST", "", "https://radistes.test:8443", 403},
		{"opaque origin", "POST", "", "null", 403},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, "https://radistes.test/api/v1/auth/login", nil)
			req.Header.Set("Sec-Fetch-Site", tc.site)
			req.Header.Set("Origin", tc.origin)
			res := httptest.NewRecorder()
			handler.ServeHTTP(res, req)
			if res.Code != tc.status {
				t.Fatalf("status = %d, want %d", res.Code, tc.status)
			}
			if res.Header().Get("Cache-Control") != "no-store" || res.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Fatal("expected security headers")
			}
		})
	}
}
