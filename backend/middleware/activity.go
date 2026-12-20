package middleware

import (
	"context"
	"database/sql"
	"log"
	"net/http"
	"time"

	"radister/backend/models"
)

type activityResponse struct {
	http.ResponseWriter
	status int
}

func (w *activityResponse) WriteHeader(status int) {
	if w.status != 0 {
		return
	}
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}
func (w *activityResponse) Write(data []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(data)
}
func (w *activityResponse) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// Only known application routes are shared. Account, recovery and credential
// endpoints are deliberately excluded, including reads and failed requests.
var sharedAdminActivityRoutes = map[string]bool{
	"POST /api/v1/siswa/{id}/perkembangan": true, "GET /api/v1/siswa/perkembangan": true, "GET /api/v1/alumni": true, "GET /api/v1/siswa/{id}/perpindahan": true,
	"POST /api/v1/siswa/{id}/pembersihan": true,
	"GET /api/v1/guru":                    true, "POST /api/v1/guru": true, "PUT /api/v1/guru/{id}": true, "PATCH /api/v1/guru/{id}/aktifkan": true, "DELETE /api/v1/guru/{id}": true,
	"GET /api/v1/guru-mapel": true, "POST /api/v1/guru-mapel": true, "DELETE /api/v1/guru-mapel/{id}": true,
	"GET /api/v1/mata-pelajaran": true, "PUT /api/v1/mata-pelajaran": true,
	"GET /api/v1/pengaturan-raport": true, "PUT /api/v1/pengaturan-raport": true,
	"PUT /api/v1/rombel/{id}/pengaturan-raport": true,
	"GET /api/v1/tahun-ajaran":                  true, "POST /api/v1/tahun-ajaran": true, "PUT /api/v1/tahun-ajaran/{id}/aktif": true,
	"GET /api/v1/master-kelas": true, "POST /api/v1/master-kelas": true, "DELETE /api/v1/master-kelas/{id}": true,
	"GET /api/v1/rombel/{id}/siswa": true, "POST /api/v1/siswa": true, "POST /api/v1/siswa/impor": true,
	"PATCH /api/v1/siswa/{id}": true, "PATCH /api/v1/siswa/{id}/biodata": true, "DELETE /api/v1/siswa/{id}/keanggotaan": true, "POST /api/v1/siswa/biodata/impor": true,
	"POST /api/v1/wali/penugasan": true, "POST /api/v1/wali/penugasan/impor": true, "GET /api/v1/rombel/{id}/leger": true, "PUT /api/v1/rombel/{id}/leger": true,
	"POST /api/v1/rombel/{id}/impor-dkn":       true,
	"PUT /api/v1/rombel/{id}/pendukung-raport": true, "PUT /api/v1/rombel/{id}/kunci-leger": true,
	"GET /api/v1/rombel/{id}/arsip-raport/sumber": true, "GET /api/v1/rombel/{id}/arsip-raport": true, "POST /api/v1/rombel/{id}/arsip-raport": true,
	"GET /api/v1/arsip-raport/{id}/siswa": true, "GET /api/v1/arsip-raport/{id}/siswa/{siswa}": true,
	"DELETE /api/v1/arsip-raport/{id}/siswa/{siswa}": true,
	"GET /api/v1/setoran":                            true,
	"POST /api/v1/notifikasi-setoran/{id}/dibaca":    true,
	"GET /api/v1/periode":                            true, "GET /api/v1/rombel": true, "GET /api/v1/rombel-mengajar": true, "GET /api/v1/kunci-leger": true,
	"GET /api/v1/siswa/riwayat-keanggotaan":                      true,
	"GET /api/v1/pengaturan-raport/wali":                         true,
	"GET /api/v1/admin/operasi/{id}":                             true,
	"POST /api/v1/admin/operasi-dkn/{id}/tutup":                  true,
	"POST /api/v1/admin/operasi-master/{id}/tutup":               true,
	"GET /api/v1/operasi-edit-siswa/{id}":                        true,
	"POST /api/v1/operasi-siswa/{id}/batalkan":                   true,
	"POST /api/v1/operasi-siswa/{id}/tutup":                      true,
	"POST /api/v1/mata-pelajaran/operasi/{id}/tutup":             true,
	"GET /api/v1/operasi-arsip-raport/{id}":                      true,
	"GET /api/v1/arsip-raport/{id}/siswa/{siswa}/kehadiran-wali": true,
	"GET /api/v1/notifikasi-setoran":                             true,
	"GET /api/v1/kehadiran-wali":                                 true,
	"GET /api/v1/penugasan/{id}/draft":                           true,
	"PUT /api/v1/penugasan/{id}/draft":                           true,
	"POST /api/v1/penugasan/{id}/setoran":                        true,
	"GET /api/v1/penugasan/{id}/operasi-nilai/{proses}":          true,
	"POST /api/v1/penugasan/{id}/operasi-nilai/{proses}/tutup":   true,
	"POST /api/v1/siswa/impor/status":                            true,
	"POST /api/v1/siswa/impor/tutup":                             true,
	"GET /api/v1/siswa/impor/pemulihan":                          true,
	"POST /api/v1/siswa/impor/pemulihan":                         true,
	"DELETE /api/v1/siswa/impor/pemulihan":                       true,
	"GET /api/v1/rombel/{id}/operasi-pengaturan/{proses}":        true,
	"POST /api/v1/operasi-pengaturan/{proses}/tutup":             true,
	"POST /api/v1/operasi-guru/{proses}/tutup":                   true,
}

// Never record request bodies, cookies, query strings, passwords or response data.
func recordAdminActivity(db *sql.DB, r *http.Request, account models.Account, status int) {
	if !account.Admin || !sharedAdminActivityRoutes[r.Pattern] {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_, err := db.ExecContext(ctx, `INSERT INTO aktivitas_aplikasi_admin (akun_id,nama_pelaku,username_pelaku,metode,rute,status_http,waktu) VALUES (?,?,?,?,?,?,UTC_TIMESTAMP(6))`, account.ID, account.Nama, account.Username, r.Method, r.Pattern, status)
	if err != nil {
		log.Printf("gagal mencatat aktivitas admin: %v", err)
	}
}
