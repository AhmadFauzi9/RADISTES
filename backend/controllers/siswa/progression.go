package siswa

import (
	"database/sql"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

func (c Controller) AdvanceStudent(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	if !a.Admin {
		helper.Problem(w, 403, "Hanya Admin dapat memproses kenaikan kelas dan alumni.")
		return
	}
	id, e := strconv.ParseUint(r.PathValue("id"), 10, 63)
	class, e2 := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	period, e3 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e != nil || e2 != nil || e3 != nil || id == 0 || class == 0 || period == 0 {
		helper.Problem(w, 400, "Pilih siswa, kelas asal dan periode yang valid.")
		return
	}
	var input services.StudentProgressionInput
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, 428, "Identitas proses diperlukan sebelum memproses siswa.")
		return
	}
	if err := services.AdvanceStudentOnce(r.Context(), c.DB, a.ID, key, id, class, period, input); err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}

func (c Controller) ProgressionCandidates(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, 403, "Daftar kenaikan kelas hanya tersedia untuk Admin.")
		return
	}
	class, e := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	period, e2 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e != nil || e2 != nil || class == 0 || period == 0 {
		helper.Problem(w, 400, "Pilih kelas asal dan periode.")
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT s.id,s.nis,s.nama,COALESCE(j.jenis,''),COALESCE(rt.kode,''),EXISTS(SELECT 1 FROM perkembangan_siswa x WHERE x.siswa_id=s.id AND x.jenis='lulus') FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id JOIN periode_penilaian p ON p.id=k.periode_id LEFT JOIN perkembangan_siswa j ON j.siswa_id=s.id AND j.tahun_asal_id=p.tahun_ajaran_id LEFT JOIN rombel rt ON rt.id=j.rombel_tujuan_id WHERE k.periode_id=? AND k.rombel_id=? AND k.aktif=TRUE ORDER BY k.urutan,s.id`, period, class)
	if err != nil {
		helper.InternalError(w, "baca calon kenaikan kelas", err)
		return
	}
	defer rows.Close()
	items := []map[string]any{}
	for rows.Next() {
		var id uint64
		var nis, name, mode, target string
		var alumni bool
		if err = rows.Scan(&id, &nis, &name, &mode, &target, &alumni); err != nil {
			helper.InternalError(w, "baca calon kenaikan kelas", err)
			return
		}
		items = append(items, map[string]any{"id": id, "nis": nis, "nama": name, "jenis": mode, "kelas_tujuan": target, "alumni": alumni})
	}
	if err = rows.Err(); err != nil {
		helper.InternalError(w, "baca calon kenaikan kelas", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, map[string]any{"siswa": items})
}

func (c Controller) Alumni(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, 403, "Daftar alumni hanya tersedia untuk Admin.")
		return
	}
	page, size, ok := historyPage(r)
	q := r.URL.Query()
	search := strings.TrimSpace(q.Get("cari"))
	if !ok || utf8.RuneCountInString(search) > 160 {
		helper.Problem(w, 400, "Pencarian atau halaman alumni tidak valid.")
		return
	}
	where := `j.jenis='lulus'`
	args := []any{}
	if value := q.Get("tahun_id"); value != "" {
		id, e := strconv.ParseUint(value, 10, 63)
		if e != nil || id == 0 {
			helper.Problem(w, 400, "Tahun kelulusan tidak valid.")
			return
		}
		where += " AND j.tahun_asal_id=?"
		args = append(args, id)
	}
	if search != "" {
		where += " AND (LOCATE(?,s.nis)>0 OR LOCATE(?,s.nama)>0)"
		args = append(args, search, search)
	}
	from := ` FROM perkembangan_siswa j JOIN siswa s ON s.id=j.siswa_id JOIN tahun_ajaran t ON t.id=j.tahun_asal_id JOIN rombel r ON r.id=j.rombel_asal_id WHERE ` + where
	tx, err := c.DB.BeginTx(r.Context(), &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		helper.InternalError(w, "baca alumni", err)
		return
	}
	defer tx.Rollback()
	var total int
	if err = tx.QueryRowContext(r.Context(), "SELECT COUNT(*)"+from, args...).Scan(&total); err != nil {
		helper.InternalError(w, "hitung alumni", err)
		return
	}
	last := (total + size - 1) / size
	if last < 1 {
		last = 1
	}
	if page > last {
		page = last
	}
	params := append(append([]any{}, args...), size, (page-1)*size)
	rows, err := tx.QueryContext(r.Context(), `SELECT s.id,s.nis,s.nisn,s.nama,COALESCE(s.lp,''),s.keterangan,s.tempat_lahir,DATE_FORMAT(s.tanggal_lahir,'%Y-%m-%d'),s.nama_orang_tua,j.rombel_asal_id,r.kode,j.periode_asal_id,t.nama,DATE_FORMAT(j.diproses_pada,'%Y-%m-%dT%H:%i:%sZ')`+from+` ORDER BY t.nama DESC,s.nama,s.id LIMIT ? OFFSET ?`, params...)
	if err != nil {
		helper.InternalError(w, "baca alumni", err)
		return
	}
	items := []map[string]any{}
	for rows.Next() {
		var s models.Student
		var class, period uint64
		var code, year, date string
		if err = rows.Scan(&s.ID, &s.NIS, &s.NISN, &s.Nama, &s.LP, &s.Keterangan, &s.TempatLahir, &s.TanggalLahir, &s.NamaOrangTua, &class, &code, &period, &year, &date); err != nil {
			rows.Close()
			helper.InternalError(w, "baca alumni", err)
			return
		}
		items = append(items, map[string]any{"id": s.ID, "nis": s.NIS, "nisn": s.NISN, "nama": s.Nama, "lp": s.LP, "keterangan": s.Keterangan, "tempat_lahir": s.TempatLahir, "tanggal_lahir": s.TanggalLahir, "nama_orang_tua": s.NamaOrangTua, "rombel_id": class, "rombel": code, "periode_id": period, "tahun_lulus": year, "ditetapkan_pada": date})
	}
	err = rows.Err()
	rows.Close()
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		helper.InternalError(w, "baca alumni", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, map[string]any{"alumni": items, "total": total, "halaman": page, "batas": size})
}

func (c Controller) StudentTransferNote(w http.ResponseWriter, r *http.Request, a models.Account) {
	id, e := strconv.ParseUint(r.PathValue("id"), 10, 63)
	class, e2 := strconv.ParseUint(r.URL.Query().Get("rombel_id"), 10, 63)
	period, e3 := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if e != nil || e2 != nil || e3 != nil || id == 0 || class == 0 || period == 0 {
		helper.Problem(w, 400, "Konteks siswa tidak valid.")
		return
	}
	var allowed bool
	err := c.DB.QueryRowContext(r.Context(), `SELECT (? OR (SELECT COUNT(*) FROM penugasan_wali w WHERE w.periode_id=k.periode_id AND w.guru_id=?)=1 AND EXISTS(SELECT 1 FROM penugasan_wali w WHERE w.periode_id=k.periode_id AND w.rombel_id=k.rombel_id AND w.guru_id=?)) FROM keanggotaan_rombel k WHERE k.siswa_id=? AND k.rombel_id=? AND k.periode_id=? AND k.aktif=TRUE`, a.Admin, a.GuruID, a.GuruID, id, class, period).Scan(&allowed)
	if err == sql.ErrNoRows || err == nil && !allowed {
		helper.Problem(w, 403, "Anda tidak memiliki akses ke detail siswa ini.")
		return
	}
	if err != nil {
		helper.InternalError(w, "baca status pindahan", err)
		return
	}
	var origin string
	err = c.DB.QueryRowContext(r.Context(), `SELECT r.kode FROM riwayat_keanggotaan h JOIN rombel r ON r.id=h.rombel_id WHERE h.siswa_id=? AND h.periode_id=? AND h.rombel_id<>? AND h.diakhiri_pada IS NOT NULL ORDER BY h.id DESC LIMIT 1`, id, period, class).Scan(&origin)
	if err != nil && err != sql.ErrNoRows {
		helper.InternalError(w, "baca status pindahan", err)
		return
	}
	note := ""
	if origin != "" {
		note = "Pindahan dari " + origin
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, map[string]string{"keterangan": note})
}
