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

func historyPage(r *http.Request) (int, int, bool) {
	page, size := 1, 10
	var err error
	if value := r.URL.Query().Get("halaman"); value != "" {
		page, err = strconv.Atoi(value)
		if err != nil || page < 1 || page > 1000000 {
			return 0, 0, false
		}
	}
	if value := r.URL.Query().Get("batas"); value != "" {
		size, err = strconv.Atoi(value)
		if err != nil || (size != 10 && size != 20 && size != 50 && size != 100) {
			return 0, 0, false
		}
	}
	return page, size, true
}

func (c Controller) MembershipHistory(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, 403, "Riwayat keanggotaan hanya tersedia untuk Admin.")
		return
	}
	q := r.URL.Query()
	period, err := strconv.ParseUint(q.Get("periode_id"), 10, 63)
	page, size, valid := historyPage(r)
	if err != nil || period == 0 || !valid {
		helper.Problem(w, 400, "Periode atau halaman riwayat tidak valid.")
		return
	}
	search := strings.TrimSpace(q.Get("cari"))
	status := q.Get("status")
	if utf8.RuneCountInString(search) > 160 || (status != "" && status != "aktif" && status != "nonaktif") {
		helper.Problem(w, 400, "Pencarian atau status riwayat tidak valid.")
		return
	}
	where := "k.periode_id=?"
	args := []any{period}
	if value := q.Get("rombel_id"); value != "" {
		id, e := strconv.ParseUint(value, 10, 63)
		if e != nil || id == 0 {
			helper.Problem(w, 400, "Kelas tidak valid.")
			return
		}
		where += " AND k.rombel_id=?"
		args = append(args, id)
	}
	if search != "" {
		where += " AND (LOCATE(?,s.nis)>0 OR LOCATE(?,s.nama)>0)"
		args = append(args, search, search)
	}
	if status != "" {
		where += " AND k.aktif=?"
		args = append(args, status == "aktif")
	}
	detail := q.Get("siswa_id") != ""
	if detail {
		id, e := strconv.ParseUint(q.Get("siswa_id"), 10, 63)
		if e != nil || id == 0 || q.Get("rombel_id") == "" {
			helper.Problem(w, 400, "Pilih siswa dan kelas untuk detail riwayat.")
			return
		}
		where += " AND k.siswa_id=?"
		args = append(args, id)
	}
	from := ` FROM keanggotaan_rombel k JOIN siswa s ON s.id=k.siswa_id JOIN rombel r ON r.id=k.rombel_id JOIN riwayat_keanggotaan h ON h.periode_id=k.periode_id AND h.rombel_id=k.rombel_id AND h.siswa_id=k.siswa_id WHERE ` + where
	tx, err := c.DB.BeginTx(r.Context(), &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		helper.InternalError(w, "baca riwayat keanggotaan", err)
		return
	}
	defer tx.Rollback()
	count := "SELECT COUNT(*) FROM (SELECT k.siswa_id,k.rombel_id" + from + " GROUP BY k.siswa_id,k.rombel_id) ringkasan"
	if detail {
		count = "SELECT COUNT(*)" + from
	}
	var total int
	if err = tx.QueryRowContext(r.Context(), count, args...).Scan(&total); err != nil {
		helper.InternalError(w, "hitung riwayat keanggotaan", err)
		return
	}
	last := (total + size - 1) / size
	if last < 1 {
		last = 1
	}
	if page > last {
		page = last
	}
	query := `SELECT k.siswa_id,k.rombel_id,s.nis,s.nama,r.kode,k.aktif,COUNT(*),DATE_FORMAT(MAX(h.diakhiri_pada),'%Y-%m-%dT%H:%i:%sZ')` + from + ` GROUP BY k.siswa_id,k.rombel_id,s.nis,s.nama,r.kode,k.aktif ORDER BY MAX(h.id) DESC,k.siswa_id,k.rombel_id LIMIT ? OFFSET ?`
	if detail {
		query = `SELECT h.id,DATE_FORMAT(h.diakhiri_pada,'%Y-%m-%dT%H:%i:%sZ'),DATE_FORMAT(h.diaktifkan_pada,'%Y-%m-%dT%H:%i:%sZ')` + from + ` ORDER BY h.id DESC LIMIT ? OFFSET ?`
	}
	params := append(append([]any{}, args...), size, (page-1)*size)
	rows, err := tx.QueryContext(r.Context(), query, params...)
	if err != nil {
		helper.InternalError(w, "baca riwayat keanggotaan", err)
		return
	}
	items := []map[string]any{}
	for rows.Next() {
		var ended, restored *string
		var id, classID uint64
		var nis, name, class string
		var active bool
		var events int
		if detail {
			err = rows.Scan(&id, &ended, &restored)
		} else {
			err = rows.Scan(&id, &classID, &nis, &name, &class, &active, &events, &ended)
		}
		if err != nil {
			rows.Close()
			helper.InternalError(w, "baca riwayat keanggotaan", err)
			return
		}
		if detail {
			items = append(items, map[string]any{"id": id, "diakhiri_pada": ended, "diaktifkan_pada": restored})
		} else {
			items = append(items, map[string]any{"siswa_id": id, "rombel_id": classID, "nis": nis, "nama": name, "rombel": class, "aktif": active, "jumlah_kejadian": events, "diakhiri_pada": ended})
		}
	}
	err = rows.Err()
	rows.Close()
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		helper.InternalError(w, "baca riwayat keanggotaan", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, 200, map[string]any{"riwayat": items, "total": total, "halaman": page, "batas": size, "detail": detail})
}

func (c Controller) CleanupStudent(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !studentRequestOwner(w, r, a, false) {
		return
	}
	if !a.Admin {
		helper.Problem(w, 403, "Hanya Admin dapat membersihkan data siswa salah input.")
		return
	}
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || id == 0 {
		helper.Problem(w, 400, "ID siswa tidak valid.")
		return
	}
	var input services.StudentCleanupInput
	if !helper.ReadJSON(w, r, 8192, &input) {
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if key == "" {
		helper.Problem(w, 428, "Identitas proses diperlukan. Perbarui aplikasi sebelum membersihkan data.")
		return
	}
	if err = services.CleanupStudentOnce(r.Context(), c.DB, a.ID, key, id, input); err != nil {
		studentFailure(w, err)
		return
	}
	helper.JSON(w, 200, map[string]bool{"ok": true})
}
