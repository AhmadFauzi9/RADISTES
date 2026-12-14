package siswa

import (
	"net/http"
	"strconv"

	"radister/backend/helper"
	"radister/backend/middleware"
	"radister/backend/models"
)

// Presence means a non-admin teacher session has recently sent a heartbeat;
// it does not claim that the teacher is editing the ledger.
func (c Controller) HeartbeatWali(w http.ResponseWriter, r *http.Request, account models.Account) {
	if account.Admin || !account.GuruID.Valid {
		helper.Problem(w, http.StatusForbidden, "Kehadiran hanya untuk akun guru.")
		return
	}
	hash, ok := middleware.RequestSessionHash(r)
	if !ok {
		helper.Problem(w, http.StatusUnauthorized, "Silakan masuk terlebih dahulu.")
		return
	}
	result, err := c.DB.ExecContext(r.Context(), `INSERT INTO kehadiran_wali(token_hash,diperbarui_pada) SELECT s.token_hash,UTC_TIMESTAMP(6) FROM sesi s JOIN akun a ON a.id=s.akun_id WHERE s.token_hash=? AND s.akun_id=? AND s.expires_at>UTC_TIMESTAMP() AND a.aktif=TRUE AND a.is_admin=FALSE ON DUPLICATE KEY UPDATE diperbarui_pada=VALUES(diperbarui_pada)`, hash[:], account.ID)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	if n, e := result.RowsAffected(); e != nil || n == 0 {
		helper.Problem(w, http.StatusUnauthorized, "Sesi tidak tersedia.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (c Controller) ReadWaliPresence(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat melihat status Wali.")
		return
	}
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID periode tidak valid.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT DISTINCT r.kode FROM penugasan_wali w JOIN rombel r ON r.id=w.rombel_id JOIN akun a ON a.guru_id=w.guru_id AND a.is_admin=FALSE AND a.aktif=TRUE JOIN sesi s ON s.akun_id=a.id AND s.expires_at>UTC_TIMESTAMP() JOIN kehadiran_wali h ON h.token_hash=s.token_hash AND h.diperbarui_pada>UTC_TIMESTAMP(6)-INTERVAL 90 SECOND WHERE w.periode_id=? ORDER BY r.kode`, period)
	if err != nil {
		gradeFailure(w, err)
		return
	}
	defer rows.Close()
	classes := []string{}
	for rows.Next() {
		var code string
		if err = rows.Scan(&code); err != nil {
			gradeFailure(w, err)
			return
		}
		classes = append(classes, code)
	}
	if err = rows.Err(); err != nil {
		gradeFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"rombel": classes})
}
