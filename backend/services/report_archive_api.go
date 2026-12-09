package services

import (
	"context"
	"database/sql"
	"encoding/hex"
	"encoding/json"

	"radistes/backend/models"
)

type ReportArchivePreparation struct {
	Source          json.RawMessage `json:"sumber"`
	SHA256          string          `json:"sha256"`
	TemplateVersion string          `json:"template_versi"`
}

type ReportArchiveUpload struct {
	StudentID uint64
	PDF       []byte
}

// Require the version used when the source was prepared. This does not prove
// that a client-generated PDF actually depicts that template or source.
func ValidateReportArchiveTemplate(version string) error {
	if version != reportArchiveTemplateVersion {
		return studentInputError("Versi template raport berubah atau tidak didukung. Siapkan ulang penerbitan.")
	}
	return nil
}

func PrepareReportArchive(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64) (ReportArchivePreparation, error) {
	result := ReportArchivePreparation{}
	encoded, hash, err := captureReportArchiveSource(ctx, db, actor, periodID, classID)
	if err != nil {
		return result, err
	}
	var source reportArchiveSource
	if err = json.Unmarshal(encoded, &source); err != nil {
		return result, err
	}
	if err = validateReportArchiveSource(source); err != nil {
		return result, err
	}
	result.Source = encoded
	result.SHA256 = hex.EncodeToString(hash[:])
	result.TemplateVersion = reportArchiveTemplateVersion
	return result, nil
}

func PublishReportArchive(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64, hash [32]byte, reason, templateVersion string, uploads []ReportArchiveUpload) (uint64, uint32, error) {
	if err := ValidateReportArchiveTemplate(templateVersion); err != nil {
		return 0, 0, err
	}
	items := make([]archiveUpload, 0, len(uploads))
	for _, item := range uploads {
		items = append(items, archiveUpload{StudentID: item.StudentID, PDF: item.PDF})
	}
	return publishReportArchive(ctx, db, actor, periodID, classID, hash, reason, items)
}

func ListReportArchiveVersions(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64) ([]reportArchiveVersion, error) {
	return listReportArchiveVersions(ctx, db, actor, periodID, classID)
}
func ListReportArchiveStudents(ctx context.Context, db *sql.DB, actor models.Account, publicationID uint64) ([]reportArchiveStudent, error) {
	return listReportArchiveStudents(ctx, db, actor, publicationID)
}
func ReadReportArchivePDF(ctx context.Context, db *sql.DB, actor models.Account, publicationID, studentID uint64) (reportArchivePDF, error) {
	return readReportArchivePDF(ctx, db, actor, publicationID, studentID)
}
