package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"unicode/utf8"

	"radister/backend/models"
)

const reportArchiveTemplateVersion = "raport-sts-v3"
const maxArchivePDFBytes = 20 << 20

// MaxReportArchiveTotalPDFBytes limits the sum of PDF contents, excluding multipart metadata.
const MaxReportArchiveTotalPDFBytes = 100_000_000

type archiveUpload struct {
	StudentID uint64
	PDF       []byte
}

// validateReportArchiveSource defines the minimum for the proposed publication
// workflow; it does not establish school policy or assess optional signatures.
func validateReportArchiveSource(source reportArchiveSource) error {
	if source.FormatVersion != 1 || source.PeriodID == 0 || source.ClassID == 0 || source.Year == "" || source.Class == "" || (source.Semester != "GANJIL" && source.Semester != "GENAP") {
		return studentInputError("Periode atau rombel sumber raport tidak valid.")
	}
	if !source.Catalog.Initialized || source.Settings.Data == nil {
		return studentInputError("Master mata pelajaran dan pengaturan raport harus disiapkan.")
	}
	for _, key := range []string{"namaMadrasah", "judulRaport", "tglRaport", "kepalaMadrasah"} {
		if strings.TrimSpace(source.Settings.Data[key]) == "" {
			return studentInputError("Lengkapi pengaturan raport: " + key + ".")
		}
	}
	if strings.TrimSpace(source.Settings.Data["logoKop"]) == "" {
		return studentInputError("Logo kop wajib diunggah melalui Pengaturan Raport sebelum menerbitkan.")
	}
	if err := ValidateReportImage(source.Settings.Data["logoKop"]); err != nil {
		return studentInputError("Logo kop tidak valid; unggah ulang melalui Pengaturan Raport.")
	}
	if source.Settings.Data["semester"] != source.Semester {
		return studentInputError("Semester pada pengaturan tidak sesuai periode.")
	}
	if source.Wali == nil || source.Wali.ID == 0 || strings.TrimSpace(source.Wali.Name) == "" {
		return studentInputError("Rombel harus memiliki wali kelas.")
	}
	if len(source.Students) == 0 {
		return studentInputError("Rombel belum memiliki siswa aktif.")
	}
	active := make(map[string]bool)
	for _, subject := range source.Catalog.Items {
		if subject.Active {
			active[subject.ID] = true
		}
	}
	if len(active) == 0 {
		return studentInputError("Aktifkan setidaknya satu mata pelajaran.")
	}
	activeIDs := make([]string, 0, len(active))
	for id := range active {
		activeIDs = append(activeIDs, id)
	}
	sort.Strings(activeIDs)
	grades := make(map[uint64]map[string]*float64)
	for _, row := range source.Grades {
		if grades[row.StudentID] == nil {
			grades[row.StudentID] = make(map[string]*float64)
		}
		grades[row.StudentID][row.Subject] = row.Value
	}
	seen := make(map[uint64]bool)
	for _, student := range source.Students {
		if student.ID == 0 || seen[student.ID] || strings.TrimSpace(student.NIS) == "" || strings.TrimSpace(student.Name) == "" {
			return studentInputError("Identitas siswa pada sumber tidak lengkap atau ganda.")
		}
		seen[student.ID] = true
		for _, subject := range activeIDs {
			score := archiveSubjectGrade(grades[student.ID], subject)
			if score == nil || math.IsNaN(*score) || math.IsInf(*score, 0) || *score <= 0 || *score > 100 {
				return studentInputError(fmt.Sprintf("Nilai %s untuk NIS %s belum lengkap atau tidak valid.", subject, student.NIS))
			}
		}
	}
	return validateRequiredReportSupport(source)
}

// Match the existing frontend fallback for historical PAI sub-subject grades.
func archiveSubjectGrade(grades map[string]*float64, subject string) *float64 {
	value, exists := grades[subject]
	if subject != "pai" || exists {
		return value
	}
	total := 0.0
	count := 0
	for _, key := range []string{"qurdist", "aqidah", "fiqih", "ski"} {
		if score := grades[key]; score != nil && !math.IsNaN(*score) && !math.IsInf(*score, 0) && *score >= 0 && *score <= 100 {
			total += *score
			count++
		}
	}
	if count == 0 {
		return nil
	}
	valueRounded := math.Floor(total/float64(count) + 0.5)
	return &valueRounded
}

// publishReportArchive is private until the rendering path and authorization
// surface have been completed. It stores precisely the PDF bytes supplied by
// the caller; it cannot establish that those bytes depict the source snapshot.
func publishReportArchive(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64, expected [32]byte, reason string, uploads []archiveUpload) (uint64, uint32, error) {
	return publishReportArchiveOnce(ctx, db, actor, periodID, classID, expected, reason, uploads, nil)
}

type archiveOperationDocument struct {
	StudentID uint64   `json:"siswa_id"`
	Size      int      `json:"ukuran"`
	SHA256    [32]byte `json:"sha256"`
}

func archiveOperationPayload(periodID, classID uint64, expected [32]byte, reason, templateVersion string, uploads []archiveUpload) ([]byte, error) {
	documents := make([]archiveOperationDocument, 0, len(uploads))
	for _, upload := range uploads {
		documents = append(documents, archiveOperationDocument{StudentID: upload.StudentID, Size: len(upload.PDF), SHA256: sha256.Sum256(upload.PDF)})
	}
	sort.Slice(documents, func(i, j int) bool { return documents[i].StudentID < documents[j].StudentID })
	return json.Marshal(struct {
		PeriodID  uint64                     `json:"periode_id"`
		ClassID   uint64                     `json:"rombel_id"`
		Source    [32]byte                   `json:"sumber_sha256"`
		Reason    string                     `json:"alasan"`
		Template  string                     `json:"template"`
		Documents []archiveOperationDocument `json:"dokumen"`
	}{periodID, classID, expected, strings.TrimSpace(reason), templateVersion, documents})
}

func publishReportArchiveOnce(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64, expected [32]byte, reason string, uploads []archiveUpload, operation *IdempotentOperation) (uint64, uint32, error) {
	reason = strings.TrimSpace(reason)
	if utf8.RuneCountInString(reason) > 1000 {
		return 0, 0, studentInputError("Alasan koreksi terlalu panjang.")
	}
	tx, encoded, replay, err := beginVerifiedReportArchiveOnce(ctx, db, actor, periodID, classID, expected, operation)
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback()
	if replay != nil {
		var result struct {
			ID      uint64 `json:"id"`
			Version uint32 `json:"versi"`
		}
		if err = json.Unmarshal(replay, &result); err != nil || result.ID == 0 || result.Version == 0 {
			return 0, 0, errors.New("hasil penerbitan tersimpan tidak valid")
		}
		if err = tx.Commit(); err != nil {
			return 0, 0, err
		}
		return result.ID, result.Version, nil
	}
	var source reportArchiveSource
	if err = json.Unmarshal(encoded, &source); err != nil {
		return 0, 0, err
	}
	if err = validateReportArchiveSource(source); err != nil {
		return 0, 0, err
	}
	var previous uint32
	if err = tx.QueryRowContext(ctx, `SELECT COALESCE(MAX(versi),0) FROM raport_penerbitan WHERE periode_id=? AND rombel_id=?`, periodID, classID).Scan(&previous); err != nil {
		return 0, 0, err
	}
	if previous == math.MaxUint32 {
		return 0, 0, studentInputError("Nomor versi raport sudah mencapai batas.")
	}
	if previous > 0 && reason == "" {
		return 0, 0, studentInputError("Isi alasan penerbitan ulang.")
	}
	if len(uploads) != len(source.Students) {
		return 0, 0, studentInputError("Dokumen harus tersedia untuk semua siswa aktif.")
	}
	students := make(map[uint64]archiveSourceStudent, len(source.Students))
	for _, student := range source.Students {
		students[student.ID] = student
	}
	documents := make([]reportArchiveDocument, 0, len(uploads))
	seen := make(map[uint64]bool, len(uploads))
	total := 0
	for _, upload := range uploads {
		student, ok := students[upload.StudentID]
		size := len(upload.PDF)
		if !ok {
			return 0, 0, studentInputError(fmt.Sprintf("PDF merujuk ID siswa %d yang tidak ada dalam daftar penerbitan.", upload.StudentID))
		}
		if seen[upload.StudentID] {
			return 0, 0, studentInputError(fmt.Sprintf("PDF raport %s (NIS %s) dikirim lebih dari sekali.", student.Name, student.NIS))
		}
		if err = validateArchiveStudentPDF(ctx, upload.PDF, student); err != nil {
			return 0, 0, err
		}
		seen[upload.StudentID] = true
		total += size
		if total > MaxReportArchiveTotalPDFBytes {
			return 0, 0, studentInputError("Ukuran seluruh dokumen terlalu besar.")
		}
		documents = append(documents, reportArchiveDocument{StudentID: student.ID, NIS: student.NIS, Name: student.Name, PDF: upload.PDF})
	}
	version := previous + 1
	var actorName string
	if err = tx.QueryRowContext(ctx, `SELECT nama FROM akun WHERE id=?`, actor.ID).Scan(&actorName); err != nil {
		return 0, 0, err
	}
	id, err := storeReportArchiveTx(ctx, tx, reportArchiveDraft{PeriodID: periodID, ClassID: classID, ActorID: actor.ID, ActorName: actorName, Version: version, Reason: reason, TemplateVersion: reportArchiveTemplateVersion, SourceVersion: uint32(source.FormatVersion), Source: encoded, Documents: documents})
	if err != nil {
		return 0, 0, err
	}
	if operation != nil {
		result, marshalErr := json.Marshal(struct {
			ID      uint64 `json:"id"`
			Version uint32 `json:"versi"`
		}{id, version})
		if marshalErr != nil {
			return 0, 0, marshalErr
		}
		if err = CompleteIdempotentOperation(ctx, tx, *operation, result); err != nil {
			return 0, 0, err
		}
	}
	if err = tx.Commit(); err != nil {
		return 0, 0, err
	}
	return id, version, nil
}
