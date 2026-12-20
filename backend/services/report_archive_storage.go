package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

const archivePartSize = 32 * 1024

// Only deterministic integrity failures are classified here. Database or
// transport errors must not be reported as proof that an archive is damaged.
type archivePartsIntegrityError struct {
	code   string
	reason string
}

func (e *archivePartsIntegrityError) Error() string { return e.code }

// These types are deliberately private: callers must establish authorization,
// lock the roster, and validate a consistent source before beginning storage.
type reportArchiveDocument struct {
	StudentID uint64
	NIS       string
	Name      string
	PDF       []byte
}

type reportArchiveDraft struct {
	PeriodID, ClassID, ActorID uint64
	Version                    uint32
	Reason, TemplateVersion    string
	ActorName                  string
	SourceVersion              uint32
	Source                     []byte
	Documents                  []reportArchiveDocument
}

// storeReportArchiveTx never commits: the caller must roll back on any error.
// It does not establish that a PDF matches Source or that the actor is allowed.
func storeReportArchiveTx(ctx context.Context, tx *sql.Tx, draft reportArchiveDraft) (uint64, error) {
	if draft.PeriodID == 0 || draft.ClassID == 0 || draft.ActorID == 0 || draft.Version == 0 || draft.SourceVersion == 0 || len(draft.Source) == 0 || len(draft.Documents) == 0 || draft.TemplateVersion == "" || len(draft.TemplateVersion) > 64 || utf8.RuneCountInString(draft.Reason) > 1000 || strings.TrimSpace(draft.ActorName) == "" || utf8.RuneCountInString(draft.ActorName) > 160 {
		return 0, errors.New("invalid report archive metadata")
	}
	for _, c := range draft.TemplateVersion {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || strings.ContainsRune("._-", c)) {
			return 0, errors.New("invalid report template version")
		}
	}
	seen := make(map[uint64]bool, len(draft.Documents))
	for _, doc := range draft.Documents {
		if doc.StudentID == 0 || seen[doc.StudentID] || strings.TrimSpace(doc.NIS) == "" || utf8.RuneCountInString(doc.NIS) > 32 || strings.TrimSpace(doc.Name) == "" || utf8.RuneCountInString(doc.Name) > 160 || !bytes.HasPrefix(doc.PDF, []byte("%PDF-")) {
			return 0, errors.New("invalid report archive document")
		}
		seen[doc.StudentID] = true
	}
	sourceHash := sha256.Sum256(draft.Source)
	result, err := tx.ExecContext(ctx, `INSERT INTO raport_penerbitan (periode_id,rombel_id,versi,diterbitkan_oleh,diterbitkan_pada,alasan,template_versi,sumber_versi,sumber_sha256,sumber_ukuran) VALUES (?,?,?,?,UTC_TIMESTAMP(6),?,?,?,?,?)`, draft.PeriodID, draft.ClassID, draft.Version, draft.ActorID, draft.Reason, draft.TemplateVersion, draft.SourceVersion, sourceHash[:], len(draft.Source))
	if err != nil {
		return 0, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO raport_penerbitan_pelaku (penerbitan_id,nama,guru_id) SELECT ?,?,guru_id FROM akun WHERE id=?`, id, draft.ActorName, draft.ActorID); err != nil {
		return 0, err
	}
	if err = writeArchiveParts(ctx, tx, `INSERT INTO raport_penerbitan_sumber_bagian (penerbitan_id,urutan,data_bagian) VALUES (?,?,?)`, []any{id}, draft.Source); err != nil {
		return 0, err
	}
	for _, doc := range draft.Documents {
		hash := sha256.Sum256(doc.PDF)
		if _, err = tx.ExecContext(ctx, `INSERT INTO raport_penerbitan_siswa (penerbitan_id,siswa_id,nis,nama,pdf_sha256,pdf_ukuran) VALUES (?,?,?,?,?,?)`, id, doc.StudentID, doc.NIS, doc.Name, hash[:], len(doc.PDF)); err != nil {
			return 0, err
		}
		if err = writeArchiveParts(ctx, tx, `INSERT INTO raport_penerbitan_pdf_bagian (penerbitan_id,siswa_id,urutan,data_bagian) VALUES (?,?,?,?)`, []any{id, doc.StudentID}, doc.PDF); err != nil {
			return 0, err
		}
	}
	return uint64(id), nil
}

func writeArchiveParts(ctx context.Context, tx *sql.Tx, query string, ids []any, data []byte) error {
	for offset, index := 0, 0; offset < len(data); index++ {
		end := min(offset+archivePartSize, len(data))
		args := append(append([]any{}, ids...), index, data[offset:end])
		if _, err := tx.ExecContext(ctx, query, args...); err != nil {
			return err
		}
		offset = end
	}
	return nil
}

// readArchiveParts checks ordering, byte count, and digest before returning data.
func readArchiveParts(rows *sql.Rows, expectedSize uint64, expectedHash []byte) ([]byte, error) {
	defer rows.Close()
	if expectedSize == 0 {
		return nil, &archivePartsIntegrityError{code: "invalid archive metadata", reason: "catatan ukuran berkas kosong atau tidak valid"}
	}
	if len(expectedHash) != sha256.Size {
		return nil, &archivePartsIntegrityError{code: "invalid archive metadata", reason: "catatan pemeriksaan keutuhan berkas tidak lengkap"}
	}
	var result bytes.Buffer
	var next uint64
	for rows.Next() {
		var index uint64
		var part []byte
		if err := rows.Scan(&index, &part); err != nil {
			return nil, err
		}
		if index != next {
			return nil, &archivePartsIntegrityError{code: "invalid archive parts", reason: fmt.Sprintf("bagian berkas tidak berurutan atau hilang: bagian ke-%d yang diperlukan tidak ditemukan pada urutannya", next+1)}
		}
		if len(part) == 0 {
			return nil, &archivePartsIntegrityError{code: "invalid archive parts", reason: fmt.Sprintf("bagian berkas ke-%d kosong", index+1)}
		}
		if len(part) > archivePartSize {
			return nil, &archivePartsIntegrityError{code: "invalid archive parts", reason: fmt.Sprintf("bagian berkas ke-%d melebihi ukuran penyimpanan 32 KiB", index+1)}
		}
		if uint64(result.Len())+uint64(len(part)) > expectedSize {
			return nil, &archivePartsIntegrityError{code: "invalid archive parts", reason: fmt.Sprintf("ukuran isi berkas melebihi catatan arsip %d byte", expectedSize)}
		}
		if _, err := result.Write(part); err != nil {
			return nil, err
		}
		next++
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if uint64(result.Len()) != expectedSize {
		return nil, &archivePartsIntegrityError{code: "incomplete archive", reason: fmt.Sprintf("isi berkas tidak lengkap: terbaca %d dari %d byte yang tercatat", result.Len(), expectedSize)}
	}
	hash := sha256.Sum256(result.Bytes())
	if !bytes.Equal(hash[:], expectedHash) {
		return nil, &archivePartsIntegrityError{code: "archive digest mismatch", reason: "hasil pemeriksaan keutuhan berkas tidak cocok dengan catatan saat penerbitan"}
	}
	return result.Bytes(), nil
}
