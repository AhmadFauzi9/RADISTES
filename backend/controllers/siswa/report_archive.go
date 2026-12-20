package siswa

import (
	"context"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"time"

	"radister/backend/helper"
	"radister/backend/models"
	"radister/backend/services"
)

const archivePDFLimit = 20 << 20
const archiveTotalPDFLimit = services.MaxReportArchiveTotalPDFBytes
const archiveBodyLimit = archiveTotalPDFLimit + (2 << 20) // Ruang untuk batas dan metadata multipart.
const archiveDocumentLimit = 100

// Limit simultaneous in-memory multipart uploads before reading request bodies.
var archiveUploadSlots = make(chan struct{}, 2)

func archiveFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrGradeForbidden) {
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses ke arsip ini.")
		return
	}
	var broken *services.ReportArchiveIntegrityError
	if errors.As(err, &broken) {
		w.Header().Set("Cache-Control", "no-store")
		helper.Problem(w, http.StatusConflict, broken.Error())
		return
	}
	var invalid services.StudentInputError
	if errors.As(err, &invalid) {
		helper.Problem(w, http.StatusUnprocessableEntity, invalid.Error())
		return
	}
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Arsip, siswa, atau periode tidak ditemukan.")
		return
	}
	helper.InternalError(w, "kelola arsip raport", err)
}

func archiveClassPeriod(r *http.Request) (uint64, uint64, error) {
	class, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || class == 0 {
		return 0, 0, errors.New("invalid class")
	}
	period, err := strconv.ParseUint(r.URL.Query().Get("periode_id"), 10, 63)
	if err != nil || period == 0 {
		return 0, 0, errors.New("invalid period")
	}
	return class, period, nil
}

func (c Controller) PrepareReportArchive(w http.ResponseWriter, r *http.Request, a models.Account) {
	class, period, err := archiveClassPeriod(r)
	if err != nil {
		helper.Problem(w, http.StatusBadRequest, "Rombel atau periode tidak valid.")
		return
	}
	result, err := services.PrepareReportArchive(r.Context(), c.DB, a, period, class)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, result)
}

func (c Controller) ListReportArchives(w http.ResponseWriter, r *http.Request, a models.Account) {
	class, period, err := archiveClassPeriod(r)
	if err != nil {
		helper.Problem(w, http.StatusBadRequest, "Rombel atau periode tidak valid.")
		return
	}
	items, err := services.ListReportArchiveVersions(r.Context(), c.DB, a, period, class)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	templateVersion, templateFingerprint := services.ReportArchiveTemplateIdentity()
	helper.JSON(w, http.StatusOK, map[string]any{"versi": items, "template_versi": templateVersion, "template_sidik": templateFingerprint})
}

func (c Controller) ListReportArchiveStudents(w http.ResponseWriter, r *http.Request, a models.Account) {
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID arsip tidak valid.")
		return
	}
	items, err := services.ListReportArchiveStudents(r.Context(), c.DB, a, id)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"siswa": items})
}

func (c Controller) ReadReportArchivePDF(w http.ResponseWriter, r *http.Request, a models.Account) {
	id, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || id == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID arsip tidak valid.")
		return
	}
	student, err := strconv.ParseUint(r.PathValue("siswa"), 10, 63)
	if err != nil || student == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID siswa tidak valid.")
		return
	}
	file, err := services.ReadReportArchivePDF(r.Context(), c.DB, a, id, student)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="raport-%d-%d.pdf"`, id, student))
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(file.Data)
}

func (c Controller) ReadReportArchiveOperation(w http.ResponseWriter, r *http.Request, a models.Account) {
	result, err := services.ReadReportArchiveOperation(r.Context(), c.DB, a, r.PathValue("id"))
	if errors.Is(err, sql.ErrNoRows) {
		helper.Problem(w, http.StatusNotFound, "Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima.")
		return
	}
	if err != nil {
		archiveFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"status": "selesai", "hasil": result})
}

func (c Controller) DeleteReportArchiveStudent(w http.ResponseWriter, r *http.Request, a models.Account) {
	publication, err := strconv.ParseUint(r.PathValue("id"), 10, 63)
	if err != nil || publication == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID arsip tidak valid.")
		return
	}
	student, err := strconv.ParseUint(r.PathValue("siswa"), 10, 63)
	if err != nil || student == 0 {
		helper.Problem(w, http.StatusBadRequest, "ID siswa tidak valid.")
		return
	}
	mode := r.URL.Query().Get("cakupan")
	if mode != "versi" && mode != "semua" {
		helper.Problem(w, http.StatusBadRequest, "Pilih cakupan penghapusan arsip.")
		return
	}
	count, err := services.DeleteReportArchiveStudent(r.Context(), c.DB, a, publication, student, mode == "semua")
	if err != nil {
		archiveFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusOK, map[string]any{"dihapus": count})
}

// ReadReportArchivePresence checks the classes and periods affected by a
// student's archived PDFs. Presence is advisory and may change immediately.
func (c Controller) ReadReportArchivePresence(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		helper.Problem(w, http.StatusForbidden, "Hanya Admin dapat memeriksa penghapusan arsip.")
		return
	}
	publication, e1 := strconv.ParseUint(r.PathValue("id"), 10, 63)
	student, e2 := strconv.ParseUint(r.PathValue("siswa"), 10, 63)
	if e1 != nil || e2 != nil || publication == 0 || student == 0 {
		helper.Problem(w, http.StatusBadRequest, "Arsip atau siswa tidak valid.")
		return
	}
	mode := r.URL.Query().Get("cakupan")
	if mode != "versi" && mode != "semua" {
		helper.Problem(w, http.StatusBadRequest, "Pilih cakupan penghapusan arsip.")
		return
	}
	var selected bool
	if err := c.DB.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM raport_penerbitan_siswa WHERE penerbitan_id=? AND siswa_id=?)`, publication, student).Scan(&selected); err != nil {
		archiveFailure(w, err)
		return
	}
	if !selected {
		archiveFailure(w, sql.ErrNoRows)
		return
	}
	rows, err := c.DB.QueryContext(r.Context(), `SELECT DISTINCT p.periode_id,r.kode,ta.nama,pp.semester,pp.jenis FROM raport_penerbitan_siswa ps JOIN raport_penerbitan p ON p.id=ps.penerbitan_id JOIN periode_penilaian pp ON pp.id=p.periode_id JOIN tahun_ajaran ta ON ta.id=pp.tahun_ajaran_id JOIN rombel r ON r.id=p.rombel_id JOIN penugasan_wali w ON w.periode_id=p.periode_id AND w.rombel_id=p.rombel_id JOIN akun a ON a.guru_id=w.guru_id AND a.is_admin=FALSE AND a.aktif=TRUE JOIN sesi s ON s.akun_id=a.id AND s.expires_at>UTC_TIMESTAMP() JOIN kehadiran_wali h ON h.token_hash=s.token_hash AND h.diperbarui_pada>UTC_TIMESTAMP(6)-INTERVAL 90 SECOND WHERE ps.siswa_id=? AND (?='semua' OR ps.penerbitan_id=?) ORDER BY p.periode_id,r.kode`, student, mode, publication)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	defer rows.Close()
	type affectedClass struct {
		Period   uint64 `json:"periode_id"`
		Class    string `json:"kelas"`
		Year     string `json:"tahun_ajaran"`
		Semester string `json:"semester"`
		Kind     string `json:"jenis"`
	}
	active := []affectedClass{}
	for rows.Next() {
		var item affectedClass
		if err = rows.Scan(&item.Period, &item.Class, &item.Year, &item.Semester, &item.Kind); err != nil {
			archiveFailure(w, err)
			return
		}
		active = append(active, item)
	}
	if err = rows.Err(); err != nil {
		archiveFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	helper.JSON(w, http.StatusOK, map[string]any{"aktif": active})
}

func (c Controller) PublishReportArchive(w http.ResponseWriter, r *http.Request, a models.Account) {
	class, period, err := archiveClassPeriod(r)
	if err != nil {
		helper.Problem(w, http.StatusBadRequest, "Rombel atau periode tidak valid.")
		return
	}
	authorize := c.authorizeArchive
	if authorize == nil {
		authorize = func(ctx context.Context, actor models.Account, period, class uint64) error {
			return services.AuthorizeReportArchive(ctx, c.DB, actor, period, class)
		}
	}
	if err = authorize(r.Context(), a, period, class); err != nil {
		archiveFailure(w, err)
		return
	}
	typeName, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || typeName != "multipart/form-data" {
		helper.Problem(w, http.StatusUnsupportedMediaType, "Gunakan formulir multipart untuk dokumen Raport.")
		return
	}
	select {
	case archiveUploadSlots <- struct{}{}:
		defer func() { <-archiveUploadSlots }()
	default:
		helper.Problem(w, http.StatusTooManyRequests, "Server sedang memproses arsip lain. Coba lagi.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, archiveBodyLimit)
	_ = http.NewResponseController(w).SetReadDeadline(time.Now().Add(2 * time.Minute))
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(2 * time.Minute))
	reader, err := r.MultipartReader()
	if err != nil {
		helper.Problem(w, http.StatusBadRequest, "Formulir dokumen tidak valid.")
		return
	}
	var hashText, reason, templateVersion, templateFingerprint string
	var hashSeen, reasonSeen, templateSeen, fingerprintSeen bool
	uploads := []services.ReportArchiveUpload{}
	total := 0
	for {
		part, e := reader.NextPart()
		if errors.Is(e, io.EOF) {
			break
		}
		if e != nil {
			helper.Problem(w, http.StatusBadRequest, "Formulir terlalu besar atau tidak lengkap.")
			return
		}
		switch part.FormName() {
		case "sha256", "alasan", "template_versi", "template_sidik":
			if part.FileName() != "" {
				part.Close()
				helper.Problem(w, http.StatusBadRequest, "Metadata arsip tidak valid.")
				return
			}
			value, e := io.ReadAll(io.LimitReader(part, 4097))
			part.Close()
			if e != nil || len(value) > 4096 {
				helper.Problem(w, http.StatusBadRequest, "Metadata arsip terlalu panjang atau tidak lengkap.")
				return
			}
			if part.FormName() == "sha256" {
				if hashSeen {
					helper.Problem(w, http.StatusBadRequest, "Hash arsip ganda.")
					return
				}
				hashSeen = true
				hashText = string(value)
			} else if part.FormName() == "alasan" {
				if reasonSeen {
					helper.Problem(w, http.StatusBadRequest, "Alasan arsip ganda.")
					return
				}
				reasonSeen = true
				reason = string(value)
			} else if part.FormName() == "template_versi" {
				if templateSeen {
					helper.Problem(w, http.StatusBadRequest, "Versi template arsip ganda.")
					return
				}
				templateSeen = true
				templateVersion = string(value)
			} else {
				if fingerprintSeen {
					helper.Problem(w, http.StatusBadRequest, "Sidik template arsip ganda.")
					return
				}
				fingerprintSeen = true
				templateFingerprint = string(value)
			}
		case "dokumen":
			name := part.FileName()
			if !strings.HasSuffix(name, ".pdf") || len(uploads) >= archiveDocumentLimit {
				part.Close()
				helper.Problem(w, http.StatusBadRequest, "Nama dokumen tidak valid atau jumlah PDF melebihi batas 100 siswa per penerbitan.")
				return
			}
			id, e := strconv.ParseUint(strings.TrimSuffix(name, ".pdf"), 10, 63)
			if e != nil || id == 0 {
				part.Close()
				helper.Problem(w, http.StatusBadRequest, "ID siswa pada dokumen tidak valid.")
				return
			}
			data, e := io.ReadAll(io.LimitReader(part, archivePDFLimit+1))
			part.Close()
			total += len(data)
			if e != nil || len(data) > archivePDFLimit || total > archiveTotalPDFLimit {
				helper.Problem(w, http.StatusRequestEntityTooLarge, "Dokumen terlalu besar atau tidak lengkap.")
				return
			}
			uploads = append(uploads, services.ReportArchiveUpload{StudentID: id, PDF: data})
		default:
			part.Close()
			helper.Problem(w, http.StatusBadRequest, "Kolom arsip tidak dikenal.")
			return
		}
	}
	decoded, err := hex.DecodeString(hashText)
	if !hashSeen || err != nil || len(decoded) != 32 {
		helper.Problem(w, http.StatusBadRequest, "Hash sumber Raport tidak valid.")
		return
	}
	if err := services.ValidateReportArchiveTemplate(templateVersion); err != nil {
		archiveFailure(w, err)
		return
	}
	if !fingerprintSeen || templateFingerprint != services.ReportArchiveTemplateFingerprint {
		helper.Problem(w, http.StatusUnprocessableEntity, "Template tidak sinkron. Muat ulang aplikasi atau hubungi Admin sebelum menerbitkan.")
		return
	}
	var hash [32]byte
	copy(hash[:], decoded)
	id, version, err := services.PublishReportArchiveOnce(r.Context(), c.DB, a, period, class, hash, reason, templateVersion, r.Header.Get("Idempotency-Key"), uploads)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusCreated, map[string]any{"id": id, "versi": version})
}
