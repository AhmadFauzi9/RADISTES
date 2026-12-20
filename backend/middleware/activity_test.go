package middleware

import "testing"

func TestSharedAdminActivityExcludesPersonalSecurity(t *testing.T) {
	if !sharedAdminActivityRoutes["POST /api/v1/siswa/{id}/pembersihan"] {
		t.Fatal("student cleanup route must be audited")
	}
	for _, pattern := range []string{"PUT /api/v1/me/password", "POST /api/v1/me/recovery/backup", "GET /api/v1/me/aktivitas", "POST /api/v1/auth/recovery/reset", "POST /api/v1/akun-guru/{kode}/password-sementara"} {
		if sharedAdminActivityRoutes[pattern] {
			t.Errorf("personal security route shared: %s", pattern)
		}
	}
	for _, pattern := range []string{"PUT /api/v1/rombel/{id}/leger", "PUT /api/v1/pengaturan-raport", "POST /api/v1/siswa", "POST /api/v1/wali/penugasan", "POST /api/v1/wali/penugasan/impor", "POST /api/v1/rombel/{id}/impor-dkn", "PUT /api/v1/rombel/{id}/pengaturan-raport", "POST /api/v1/notifikasi-setoran/{id}/dibaca"} {
		if !sharedAdminActivityRoutes[pattern] {
			t.Errorf("application route missing: %s", pattern)
		}
	}
}
