package services

import (
	"context"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"

	"radistes/backend/models"
)

// ReadReportArchiveOperation returns committed results only, and rechecks
// current access; a missing record does not prove a request has stopped.
func ReadReportArchiveOperation(ctx context.Context, db *sql.DB, actor models.Account, key string) (json.RawMessage, error) {
	if actor.ID == 0 || !operationKeyPattern.MatchString(key) {
		return nil, studentInputError("Identitas proses penerbitan tidak valid.")
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis='arsip_raport.terbit'`, actor.ID, key).Scan(&raw); err != nil {
		return nil, err
	}
	var result struct {
		ID      uint64 `json:"id"`
		Version uint32 `json:"versi"`
	}
	if json.Unmarshal(raw, &result) != nil || result.ID == 0 || result.Version == 0 {
		return nil, errors.New("hasil penerbitan tersimpan tidak valid")
	}
	var periodID, classID uint64
	if err = tx.QueryRowContext(ctx, `SELECT periode_id,rombel_id FROM raport_penerbitan WHERE id=?`, result.ID).Scan(&periodID, &classID); err != nil {
		return nil, err
	}
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return json.RawMessage(raw), nil
}

type ReportArchivePreparation struct {
	Source          json.RawMessage `json:"sumber"`
	SHA256          string          `json:"sha256"`
	TemplateVersion string          `json:"template_versi"`
}

// ReportArchiveTemplateFingerprint is the approved digest of the explicitly
// tracked frontend template inputs; it does not authenticate the PDF content.
const ReportArchiveTemplateFingerprint = "54b3f3a21dff89b0ebfa85a9e360f18790fb3aed39212111a8726d418434911d"

func ReportArchiveTemplateIdentity() (string, string) {
	return reportArchiveTemplateVersion, ReportArchiveTemplateFingerprint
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

// PublishReportArchiveOnce ties the archive and its operation result to one
// transaction. A replay still requires the actor's current archive access.
func PublishReportArchiveOnce(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64, hash [32]byte, reason, templateVersion, key string, uploads []ReportArchiveUpload) (uint64, uint32, error) {
	if err := ValidateReportArchiveTemplate(templateVersion); err != nil {
		return 0, 0, err
	}
	items := make([]archiveUpload, 0, len(uploads))
	for _, item := range uploads {
		items = append(items, archiveUpload{StudentID: item.StudentID, PDF: item.PDF})
	}
	payload, err := archiveOperationPayload(periodID, classID, hash, reason, templateVersion+":"+ReportArchiveTemplateFingerprint, items)
	if err != nil {
		return 0, 0, err
	}
	operation := IdempotentOperation{AccountID: actor.ID, Key: key, Kind: "arsip_raport.terbit", Payload: payload}
	if err = operation.validate(); err != nil {
		return 0, 0, studentInputError("Identitas proses penerbitan tidak valid.")
	}
	return publishReportArchiveOnce(ctx, db, actor, periodID, classID, hash, reason, items, &operation)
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
