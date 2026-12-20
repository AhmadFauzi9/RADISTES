package siswa

import (
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"radister/backend/helper"
	"radister/backend/models"
)

// StudentUpdates returns one authorised period roster, without grade/assets
// queries. The fingerprint avoids transferring unchanged student data.
func (c Controller) StudentUpdates(w http.ResponseWriter, r *http.Request, a models.Account) {
	w.Header().Set("Cache-Control", "no-store")
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		helper.Problem(w, 400, "Periode harus berupa bilangan positif.")
		return
	}
	var allowed bool
	err = c.DB.QueryRowContext(r.Context(), `SELECT (? OR (SELECT COUNT(*) FROM penugasan_wali WHERE periode_id=p.id AND guru_id=?)=1) FROM periode_penilaian p WHERE p.id=?`, a.Admin, a.GuruID, period).Scan(&allowed)
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, 404, "Periode tidak ditemukan.")
		return
	}
	if err != nil {
		helper.InternalError(w, "periksa pembaruan siswa", err)
		return
	}
	if !allowed {
		helper.Problem(w, 403, "Anda tidak memiliki akses Data Siswa pada periode ini.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `
	 SELECT s.id,COALESCE(h.nis,s.nis),CASE WHEN h.siswa_id IS NOT NULL THEN h.nisn ELSE s.nisn END,
	 COALESCE(h.nama,s.nama),COALESCE(h.lp,s.lp,''),COALESCE(h.keterangan,s.keterangan),
	 COALESCE(h.tempat_lahir,s.tempat_lahir),DATE_FORMAT(CASE WHEN h.siswa_id IS NOT NULL THEN h.tanggal_lahir ELSE s.tanggal_lahir END,'%Y-%m-%d'),
	 COALESCE(h.nama_orang_tua,s.nama_orang_tua),k.rombel_id,r.kode,
	 COALESCE(l.terkunci,FALSE) AND h.siswa_id IS NULL,COALESCE(j.jenis,''),COALESCE(rt.kode,'')
	 FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id
	 JOIN rombel r ON r.id=k.rombel_id
	 JOIN periode_penilaian p ON p.id=k.periode_id AND p.tahun_ajaran_id=r.tahun_ajaran_id
	 LEFT JOIN perkembangan_siswa j ON j.siswa_id=k.siswa_id AND j.tahun_asal_id=p.tahun_ajaran_id
	 LEFT JOIN rombel rt ON rt.id=j.rombel_tujuan_id
	 LEFT JOIN kunci_leger l ON l.periode_id=k.periode_id AND l.rombel_id=k.rombel_id AND l.terkunci=TRUE
	 LEFT JOIN identitas_siswa_terkunci h ON h.periode_id=k.periode_id AND h.rombel_id=k.rombel_id AND h.siswa_id=k.siswa_id AND l.terkunci=TRUE
	 WHERE k.periode_id=? AND k.aktif=TRUE AND (? OR EXISTS(SELECT 1 FROM penugasan_wali pw WHERE pw.periode_id=k.periode_id AND pw.rombel_id=k.rombel_id AND pw.guru_id=? AND (SELECT COUNT(*) FROM penugasan_wali x WHERE x.periode_id=pw.periode_id AND x.guru_id=pw.guru_id)=1))
	 ORDER BY r.kode,k.urutan,s.id`, period, a.Admin, a.GuruID)
	if err != nil {
		helper.InternalError(w, "baca pembaruan siswa", err)
		return
	}
	defer rows.Close()
	type item struct {
		models.Student
		ClassID     uint64 `json:"rombel_id"`
		Class       string `json:"rombel"`
		Progression string `json:"status_tahun"`
		TargetClass string `json:"kelas_berikut"`
	}
	students := []item{}
	for rows.Next() {
		var s item
		var missing bool
		if err = rows.Scan(&s.ID, &s.NIS, &s.NISN, &s.Nama, &s.LP, &s.Keterangan, &s.TempatLahir, &s.TanggalLahir, &s.NamaOrangTua, &s.ClassID, &s.Class, &missing, &s.Progression, &s.TargetClass); err != nil {
			helper.InternalError(w, "baca pembaruan siswa", err)
			return
		}
		if missing {
			helper.Problem(w, 503, "Salinan identitas siswa pada Leger terkunci belum tersedia.")
			return
		}
		students = append(students, s)
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca pembaruan siswa", err)
		return
	}
	raw, err := json.Marshal(students)
	if err != nil {
		helper.InternalError(w, "siapkan pembaruan siswa", err)
		return
	}
	digest := sha256.Sum256(raw)
	fingerprint := hex.EncodeToString(digest[:])
	result := map[string]any{"sidik": fingerprint, "berubah": fingerprint != r.URL.Query().Get("sidik")}
	if result["berubah"] == true {
		result["siswa"] = students
	}
	helper.JSON(w, http.StatusOK, result)
}
