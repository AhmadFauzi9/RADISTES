package auth

import (
	"net/http"
	"radistes/backend/helper"
	"radistes/backend/models"
)

// Activity exposes only the authenticated administrator's own security events.
func (c *Controller) Activity(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Aktivitas akun hanya tersedia untuk Admin.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT DATE_FORMAT(waktu,'%Y-%m-%dT%H:%i:%s.%fZ'),aktivitas FROM (
		SELECT waktu,aktivitas FROM aktivitas_akun_admin WHERE akun_id=?
		UNION ALL
		SELECT waktu,CONCAT('pemulihan_',metode) AS aktivitas FROM riwayat_pemulihan_akun WHERE akun_id=?
	) events ORDER BY waktu DESC LIMIT 200`, account.ID, account.ID)
	if err != nil {
		helper.InternalError(w, "baca aktivitas akun", err)
		return
	}
	defer rows.Close()
	type activity struct {
		Time  string `json:"waktu"`
		Event string `json:"aktivitas"`
	}
	items := []activity{}
	for rows.Next() {
		var item activity
		if err = rows.Scan(&item.Time, &item.Event); err != nil {
			helper.InternalError(w, "baca aktivitas akun", err)
			return
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca aktivitas akun", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"aktivitas": items})
}
