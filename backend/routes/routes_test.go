package routes

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// Construct the real router: testing controllers alone cannot detect ambiguous
// ServeMux patterns, because the panic occurs during route registration.
func TestRouterBuildsAndSeparatesStudentRecovery(t *testing.T) {
	for _, secure := range []bool{false, true} {
		router := NewWithRecovery(nil, secure, nil)
		for _, route := range []struct{ method, path, pattern string }{
			{"GET", "/api/v1/siswa/pemulihan", "GET /api/v1/siswa/pemulihan"},
			{"PUT", "/api/v1/siswa/pemulihan", "PUT /api/v1/siswa/pemulihan"},
			{"DELETE", "/api/v1/siswa/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/selesai", "DELETE /api/v1/siswa/pemulihan/{proses}/selesai"},
			{"DELETE", "/api/v1/siswa/123/keanggotaan", "DELETE /api/v1/siswa/{id}/keanggotaan"},
			{"DELETE", "/api/v1/mata-pelajaran/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "DELETE /api/v1/mata-pelajaran/pemulihan/{proses}"},
			{"DELETE", "/api/v1/master/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "DELETE /api/v1/master/pemulihan/{proses}"},
			{"GET", "/api/v1/wali/pemulihan", "GET /api/v1/wali/pemulihan"},
			{"GET", "/api/v1/me/pemulihan", "GET /api/v1/me/pemulihan"},
			{"PUT", "/api/v1/me/pemulihan", "PUT /api/v1/me/pemulihan"},
			{"DELETE", "/api/v1/me/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "DELETE /api/v1/me/pemulihan/{proses}"},
			{"GET", "/api/v1/guru/pemulihan", "GET /api/v1/guru/pemulihan"},
			{"PUT", "/api/v1/guru/pemulihan", "PUT /api/v1/guru/pemulihan"},
			{"DELETE", "/api/v1/guru/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "DELETE /api/v1/guru/pemulihan/{proses}"},
			{"POST", "/api/v1/guru/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/tutup", "POST /api/v1/guru/pemulihan/{proses}/tutup"},
			{"POST", "/api/v1/guru/pemulihan/hasil", "POST /api/v1/guru/pemulihan/hasil"},
			{"GET", "/api/v1/pengaturan-raport/pemulihan", "GET /api/v1/pengaturan-raport/pemulihan"},
			{"PUT", "/api/v1/pengaturan-raport/pemulihan", "PUT /api/v1/pengaturan-raport/pemulihan"},
			{"DELETE", "/api/v1/pengaturan-raport/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "DELETE /api/v1/pengaturan-raport/pemulihan/{proses}"},
			{"PUT", "/api/v1/wali/pemulihan", "PUT /api/v1/wali/pemulihan"},
			{"DELETE", "/api/v1/wali/pemulihan/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "DELETE /api/v1/wali/pemulihan/{proses}"},
		} {
			request := httptest.NewRequest(route.method, route.path, nil)
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != http.StatusUnauthorized || request.Pattern != route.pattern {
				t.Fatalf("%s %s: status=%d pattern=%q, want 401 and %q", route.method, route.path, response.Code, request.Pattern, route.pattern)
			}
		}
	}
}
