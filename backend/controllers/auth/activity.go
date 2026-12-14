package auth

import (
	"net/http"
	"radister/backend/helper"
	"radister/backend/models"
)

// Browser actions are requests to print or download, not proof that a printer
// or operating system completed the operation. Never accept arbitrary text.
func (c *Controller) RecordBrowserActivity(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Aktivitas aplikasi hanya tersedia untuk Admin.")
		return
	}
	var input struct {
		Action string `json:"aksi"`
	}
	if !helper.ReadJSON(w, r, 1024, &input) {
		return
	}
	allowed := map[string]bool{"cetak_raport": true, "cetak_leger": true, "unduh_raport": true, "unduh_leger": true, "cetak_biodata": true, "unduh_siswa": true, "unduh_guru": true, "unduh_wali": true, "unduh_status_setoran": true}
	for _, action := range []string{"unduh_template_siswa", "unduh_template_biodata", "unduh_template_wali", "unduh_template_guru", "unduh_contoh_dkn"} {
		allowed[action] = true
	}
	for _, action := range []string{"buka_dashboard", "buka_data_siswa", "buka_wali_kelas", "buka_guru_mapel", "buka_mata_pelajaran", "buka_leger", "buka_raport", "buka_setor_nilai", "buka_pengaturan_raport", "buka_master_kelas", "buka_nilai_terbaik"} {
		allowed[action] = true
	}
	if !allowed[input.Action] {
		helper.Problem(w, http.StatusBadRequest, "Jenis aktivitas tidak dikenal.")
		return
	}
	_, err := c.DB.ExecContext(r.Context(), `INSERT INTO aktivitas_aplikasi_admin (akun_id,nama_pelaku,username_pelaku,metode,rute,status_http,waktu) VALUES (?,?,?,'LOCAL',?,200,UTC_TIMESTAMP(6))`, account.ID, account.Nama, account.Username, input.Action)
	if err != nil {
		helper.InternalError(w, "catat aktivitas aplikasi", err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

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

// ApplicationActivity exposes the explicitly shared application activity log to administrators.
func (c *Controller) ApplicationActivity(w http.ResponseWriter, r *http.Request, account models.Account) {
	if !account.Admin {
		helper.Problem(w, http.StatusForbidden, "Aktivitas aplikasi hanya tersedia untuk Admin.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT DATE_FORMAT(waktu,'%Y-%m-%dT%H:%i:%s.%fZ'),nama_pelaku,metode,rute,status_http FROM aktivitas_aplikasi_admin ORDER BY waktu DESC,id DESC LIMIT 200`)
	if err != nil {
		helper.InternalError(w, "baca aktivitas aplikasi", err)
		return
	}
	defer rows.Close()
	type event struct {
		Time   string `json:"waktu"`
		Actor  string `json:"pelaku"`
		Method string `json:"metode"`
		Route  string `json:"rute"`
		Status int    `json:"status"`
	}
	items := []event{}
	for rows.Next() {
		var item event
		if err = rows.Scan(&item.Time, &item.Actor, &item.Method, &item.Route, &item.Status); err != nil {
			helper.InternalError(w, "baca aktivitas aplikasi", err)
			return
		}
		items = append(items, item)
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca aktivitas aplikasi", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"aktivitas": items})
}
