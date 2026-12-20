package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"radister/backend/models"
)

// ReportArchiveIntegrityError is disclosed only after archive authorization.
// It describes a proven storage inconsistency, not a network/database outage.
type ReportArchiveIntegrityError struct {
	PublicationID uint64
	StudentID     uint64
	Version       uint32
	NIS           string
	Name          string
	Reason        string
}

func (e *ReportArchiveIntegrityError) Error() string {
	return fmt.Sprintf("Arsip raport %s (NIS %s), versi %d, ID penerbitan %d: %s. Unduhan dihentikan. Hubungi Admin untuk memeriksa atau memulihkan PDF asli dari cadangan; arsip tidak diganti otomatis.", e.Name, e.NIS, e.Version, e.PublicationID, e.Reason)
}

type reportArchiveVersion struct {
	ID              uint64 `json:"id"`
	Version         uint32 `json:"versi"`
	PublishedAt     string `json:"diterbitkan_pada"`
	Actor           string `json:"diterbitkan_oleh"`
	Reason          string `json:"alasan"`
	TemplateVersion string `json:"template_versi"`
	Students        int    `json:"jumlah_siswa"`
}

type reportArchivePDF struct {
	PublicationID uint64
	StudentID     uint64
	Version       uint32
	NIS           string
	Name          string
	Data          []byte
}

type reportArchiveStudent struct {
	StudentID uint64 `json:"siswa_id"`
	NIS       string `json:"nis"`
	Name      string `json:"nama"`
	Latest    bool   `json:"terbaru_siswa"`
}

// Check the current database account and assignment, not role flags supplied
// by the caller. Previous wali lose access if the assignment changes.
func authorizeReportArchiveRead(ctx context.Context, tx *sql.Tx, actor models.Account, periodID, classID uint64) error {
	if actor.ID == 0 {
		return ErrGradeForbidden
	}
	var allowed bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM akun a JOIN periode_penilaian p ON p.id=? AND p.jenis='STS' JOIN rombel r ON r.id=? AND r.tahun_ajaran_id=p.tahun_ajaran_id WHERE a.id=? AND a.aktif=TRUE AND (a.is_admin=TRUE OR EXISTS (SELECT 1 FROM penugasan_wali w WHERE w.periode_id=p.id AND w.rombel_id=r.id AND w.guru_id=a.guru_id AND (SELECT COUNT(*) FROM penugasan_wali w2 WHERE w2.periode_id=w.periode_id AND w2.guru_id=w.guru_id)=1)))`, periodID, classID, actor.ID).Scan(&allowed)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrGradeForbidden
	}
	return nil
}

// Check before accepting a large publication upload. Publication rechecks the
// account and assignment under locks before committing.
func AuthorizeReportArchive(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64) error {
	if actor.ID == 0 {
		return ErrGradeForbidden
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return err
	}
	return tx.Commit()
}

func listReportArchiveVersions(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64) ([]reportArchiveVersion, error) {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return nil, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT p.id,p.versi,DATE_FORMAT(p.diterbitkan_pada,'%Y-%m-%dT%H:%i:%s.%fZ'),a.nama,p.alasan,p.template_versi,(SELECT COUNT(*) FROM raport_penerbitan_siswa s WHERE s.penerbitan_id=p.id) FROM raport_penerbitan p JOIN raport_penerbitan_pelaku a ON a.penerbitan_id=p.id WHERE p.periode_id=? AND p.rombel_id=? ORDER BY p.versi DESC`, periodID, classID)
	if err != nil {
		return nil, err
	}
	result := []reportArchiveVersion{}
	for rows.Next() {
		var item reportArchiveVersion
		if err = rows.Scan(&item.ID, &item.Version, &item.PublishedAt, &item.Actor, &item.Reason, &item.TemplateVersion, &item.Students); err != nil {
			rows.Close()
			return nil, err
		}
		result = append(result, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return result, nil
}

func listReportArchiveStudents(ctx context.Context, db *sql.DB, actor models.Account, publicationID uint64) ([]reportArchiveStudent, error) {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var periodID, classID uint64
	err = tx.QueryRowContext(ctx, `SELECT periode_id,rombel_id FROM raport_penerbitan WHERE id=?`, publicationID).Scan(&periodID, &classID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrGradeForbidden
	}
	if err != nil {
		return nil, err
	}
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return nil, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT s.siswa_id,s.nis,s.nama,NOT EXISTS (
		SELECT 1 FROM raport_penerbitan p2 JOIN raport_penerbitan_siswa s2 ON s2.penerbitan_id=p2.id
		WHERE p2.periode_id=p.periode_id AND p2.rombel_id=p.rombel_id AND p2.versi>p.versi AND s2.siswa_id=s.siswa_id
	) FROM raport_penerbitan_siswa s JOIN raport_penerbitan p ON p.id=s.penerbitan_id WHERE s.penerbitan_id=? ORDER BY s.nis,s.siswa_id`, publicationID)
	if err != nil {
		return nil, err
	}
	result := []reportArchiveStudent{}
	for rows.Next() {
		var item reportArchiveStudent
		if err = rows.Scan(&item.StudentID, &item.NIS, &item.Name, &item.Latest); err != nil {
			rows.Close()
			return nil, err
		}
		result = append(result, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return result, nil
}

func readReportArchivePDF(ctx context.Context, db *sql.DB, actor models.Account, publicationID, studentID uint64) (reportArchivePDF, error) {
	result := reportArchivePDF{}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	var periodID, classID uint64
	err = tx.QueryRowContext(ctx, `SELECT periode_id,rombel_id FROM raport_penerbitan WHERE id=?`, publicationID).Scan(&periodID, &classID)
	if errors.Is(err, sql.ErrNoRows) {
		return result, ErrGradeForbidden
	}
	if err != nil {
		return result, err
	}
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return result, err
	}
	var size uint64
	var hash []byte
	err = tx.QueryRowContext(ctx, `SELECT p.versi,s.nis,s.nama,s.pdf_ukuran,s.pdf_sha256 FROM raport_penerbitan p JOIN raport_penerbitan_siswa s ON s.penerbitan_id=p.id WHERE p.id=? AND s.siswa_id=?`, publicationID, studentID).Scan(&result.Version, &result.NIS, &result.Name, &size, &hash)
	if err != nil {
		return result, err
	}
	integrityFailure := func(reason string) error {
		return &ReportArchiveIntegrityError{PublicationID: publicationID, StudentID: studentID, Version: result.Version, NIS: result.NIS, Name: result.Name, Reason: reason}
	}
	if size == 0 || size > maxArchivePDFBytes {
		return reportArchivePDF{}, integrityFailure(fmt.Sprintf("catatan ukuran PDF %d byte tidak valid; ukuran harus lebih dari 0 dan maksimal 20 MiB", size))
	}
	rows, err := tx.QueryContext(ctx, `SELECT urutan,data_bagian FROM raport_penerbitan_pdf_bagian WHERE penerbitan_id=? AND siswa_id=? ORDER BY urutan`, publicationID, studentID)
	if err != nil {
		return result, err
	}
	result.Data, err = readArchiveParts(rows, size, hash)
	if err != nil {
		var broken *archivePartsIntegrityError
		if errors.As(err, &broken) {
			return reportArchivePDF{}, integrityFailure(broken.reason)
		}
		return reportArchivePDF{}, err
	}
	if err = tx.Commit(); err != nil {
		return reportArchivePDF{}, err
	}
	result.PublicationID, result.StudentID = publicationID, studentID
	return result, nil
}
