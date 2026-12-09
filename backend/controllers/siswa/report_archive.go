package siswa

import (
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

	"radistes/backend/helper"
	"radistes/backend/models"
	"radistes/backend/services"
)

const archivePDFLimit = 20 << 20
const archiveBodyLimit = 130 << 20
const archiveDocumentLimit = 1000

// Limit simultaneous in-memory multipart uploads before reading request bodies.
var archiveUploadSlots = make(chan struct{}, 2)

func archiveFailure(w http.ResponseWriter, err error) {
	if errors.Is(err, services.ErrGradeForbidden) {
		helper.Problem(w, http.StatusForbidden, "Anda tidak memiliki akses ke arsip ini.")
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
	if !a.Admin {
		archiveFailure(w, services.ErrGradeForbidden)
		return
	}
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
	helper.JSON(w, http.StatusOK, map[string]any{"versi": items})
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

func (c Controller) PublishReportArchive(w http.ResponseWriter, r *http.Request, a models.Account) {
	if !a.Admin {
		archiveFailure(w, services.ErrGradeForbidden)
		return
	}
	class, period, err := archiveClassPeriod(r)
	if err != nil {
		helper.Problem(w, http.StatusBadRequest, "Rombel atau periode tidak valid.")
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
	var hashText, reason, templateVersion string
	var hashSeen, reasonSeen, templateSeen bool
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
		case "sha256", "alasan", "template_versi":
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
			} else {
				if templateSeen {
					helper.Problem(w, http.StatusBadRequest, "Versi template arsip ganda.")
					return
				}
				templateSeen = true
				templateVersion = string(value)
			}
		case "dokumen":
			name := part.FileName()
			if !strings.HasSuffix(name, ".pdf") || len(uploads) >= archiveDocumentLimit {
				part.Close()
				helper.Problem(w, http.StatusBadRequest, "Nama atau jumlah dokumen tidak valid.")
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
			if e != nil || len(data) > archivePDFLimit || total > 128<<20 {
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
	var hash [32]byte
	copy(hash[:], decoded)
	id, version, err := services.PublishReportArchive(r.Context(), c.DB, a, period, class, hash, reason, templateVersion, uploads)
	if err != nil {
		archiveFailure(w, err)
		return
	}
	helper.JSON(w, http.StatusCreated, map[string]any{"id": id, "versi": version})
}
