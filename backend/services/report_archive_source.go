package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"

	"radistes/backend/models"
)

// Private source format for a single locked STS class. A consistent read is
// not a publication: source must be checked again under write locks at commit.
type reportArchiveSource struct {
	FormatVersion int                    `json:"format_version"`
	PeriodID      uint64                 `json:"periode_id"`
	ClassID       uint64                 `json:"rombel_id"`
	Year          string                 `json:"tahun_ajaran"`
	Semester      string                 `json:"semester"`
	Class         string                 `json:"rombel"`
	Catalog       SubjectCatalog         `json:"katalog"`
	Settings      ReportSettings         `json:"pengaturan"`
	Wali          *archiveSourceWali     `json:"wali"`
	Students      []archiveSourceStudent `json:"siswa"`
	Grades        []archiveSourceGrade   `json:"nilai"`
	Support       []archiveSourceSupport `json:"pendukung"`
}

type archiveSourceWali struct {
	ID        uint64 `json:"guru_id"`
	Name      string `json:"nama"`
	Revision  uint64 `json:"revisi"`
	NIPY      string `json:"nipy"`
	Signature string `json:"tanda_tangan"`
}

type archiveSourceStudent struct {
	ID         uint64  `json:"id"`
	Order      uint64  `json:"urutan"`
	NIS        string  `json:"nis"`
	NISN       *string `json:"nisn"`
	Name       string  `json:"nama"`
	Gender     *string `json:"lp"`
	Note       string  `json:"keterangan"`
	BirthPlace string  `json:"tempat_lahir"`
	BirthDate  *string `json:"tanggal_lahir"`
	ParentName string  `json:"nama_orang_tua"`
}

type archiveSourceGrade struct {
	StudentID uint64   `json:"siswa_id"`
	Subject   string   `json:"mapel_kode"`
	Value     *float64 `json:"nilai"`
	Revision  uint64   `json:"revisi"`
}
type archiveSourceSupport struct {
	StudentID uint64          `json:"siswa_id"`
	Data      json.RawMessage `json:"data"`
	Revision  uint64          `json:"revisi"`
}

func captureReportArchiveSource(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64) ([]byte, [32]byte, error) {
	var hash [32]byte
	if actor.ID == 0 {
		return nil, hash, ErrGradeForbidden
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, hash, err
	}
	defer tx.Rollback()
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return nil, hash, err
	}
	source, err := readReportArchiveSourceTx(ctx, tx, periodID, classID)
	if err != nil {
		return nil, hash, err
	}
	encoded, err := json.Marshal(source)
	if err != nil {
		return nil, hash, err
	}
	if err = tx.Commit(); err != nil {
		return nil, hash, err
	}
	return encoded, sha256.Sum256(encoded), nil
}

// beginVerifiedReportArchive acquires the same parent locks used by the app's
// writers, then reads and verifies the complete current source. The caller
// owns the returned transaction and must commit or roll back promptly. It does
// not verify that a supplied PDF actually represents the returned source.
func beginVerifiedReportArchive(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64, expected [32]byte) (*sql.Tx, []byte, error) {
	tx, encoded, _, err := beginVerifiedReportArchiveOnce(ctx, db, actor, periodID, classID, expected, nil)
	return tx, encoded, err
}

// Replays are checked after current access is authorized but before source
// validation, because the source may legitimately change after a commit.
func beginVerifiedReportArchiveOnce(ctx context.Context, db *sql.DB, actor models.Account, periodID, classID uint64, expected [32]byte, operation *IdempotentOperation) (*sql.Tx, []byte, json.RawMessage, error) {
	if actor.ID == 0 {
		return nil, nil, nil, ErrGradeForbidden
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelReadCommitted})
	if err != nil {
		return nil, nil, nil, err
	}
	fail := func(err error) (*sql.Tx, []byte, json.RawMessage, error) { tx.Rollback(); return nil, nil, nil, err }
	var admin, active bool
	var actorTeacherID sql.NullInt64
	if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif,guru_id FROM akun WHERE id=? FOR UPDATE`, actor.ID).Scan(&admin, &active, &actorTeacherID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return fail(ErrGradeForbidden)
		}
		return fail(err)
	}
	if !active {
		return fail(ErrGradeForbidden)
	}
	if err = lockRombel(ctx, tx, periodID, classID); err != nil {
		return fail(err)
	}
	if err = authorizeReportArchiveRead(ctx, tx, actor, periodID, classID); err != nil {
		return fail(err)
	}
	if operation != nil {
		result, replay, opErr := BeginIdempotentOperation(ctx, tx, *operation)
		if errors.Is(opErr, ErrOperationMismatch) {
			return fail(studentInputError("Identitas proses sudah digunakan untuk permintaan lain."))
		}
		if opErr != nil {
			return fail(opErr)
		}
		if replay {
			if !admin {
				var assigned uint64
				if err = tx.QueryRowContext(ctx, `SELECT guru_id FROM penugasan_wali WHERE periode_id=? AND rombel_id=? FOR UPDATE`, periodID, classID).Scan(&assigned); errors.Is(err, sql.ErrNoRows) {
					return fail(ErrGradeForbidden)
				}
				if err != nil {
					return fail(err)
				}
				if !actorTeacherID.Valid || uint64(actorTeacherID.Int64) != assigned {
					return fail(ErrGradeForbidden)
				}
			}
			return tx, nil, result, nil
		}
	}
	var locked bool
	if err = tx.QueryRowContext(ctx, `SELECT terkunci FROM kunci_leger WHERE periode_id=? AND rombel_id=? FOR UPDATE`, periodID, classID).Scan(&locked); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return fail(studentInputError("Leger harus dikunci sebelum menyiapkan arsip."))
		}
		return fail(err)
	}
	if !locked {
		return fail(studentInputError("Leger harus dikunci sebelum menyiapkan arsip."))
	}
	var revision uint64
	if err = tx.QueryRowContext(ctx, `SELECT revisi FROM status_master_mata_pelajaran WHERE id=1 FOR UPDATE`).Scan(&revision); err != nil {
		return fail(err)
	}
	if err = tx.QueryRowContext(ctx, `SELECT revisi FROM pengaturan_raport WHERE id=1 FOR UPDATE`).Scan(&revision); err != nil {
		return fail(err)
	}
	var teacherID uint64
	err = tx.QueryRowContext(ctx, `SELECT guru_id FROM penugasan_wali WHERE periode_id=? AND rombel_id=? FOR UPDATE`, periodID, classID).Scan(&teacherID)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return fail(err)
	}
	if !admin && (err != nil || !actorTeacherID.Valid || uint64(actorTeacherID.Int64) != teacherID) {
		return fail(ErrGradeForbidden)
	}
	if err == nil {
		var id uint64
		if err = tx.QueryRowContext(ctx, `SELECT id FROM guru WHERE id=? FOR UPDATE`, teacherID).Scan(&id); err != nil {
			return fail(err)
		}
	}
	source, err := readReportArchiveSourceTx(ctx, tx, periodID, classID)
	if err != nil {
		return fail(err)
	}
	encoded, err := json.Marshal(source)
	if err != nil {
		return fail(err)
	}
	current := sha256.Sum256(encoded)
	if !bytes.Equal(current[:], expected[:]) {
		return fail(studentInputError("Data sumber raport telah berubah. Periksa kembali sebelum menerbitkan."))
	}
	return tx, encoded, nil, nil
}

func readReportArchiveSourceTx(ctx context.Context, tx *sql.Tx, periodID, classID uint64) (reportArchiveSource, error) {
	source := reportArchiveSource{FormatVersion: 1, PeriodID: periodID, ClassID: classID, Students: []archiveSourceStudent{}, Grades: []archiveSourceGrade{}, Support: []archiveSourceSupport{}}
	var locked bool
	err := tx.QueryRowContext(ctx, `SELECT t.nama,p.semester,r.kode,COALESCE(k.terkunci,FALSE) FROM periode_penilaian p JOIN tahun_ajaran t ON t.id=p.tahun_ajaran_id JOIN rombel r ON r.tahun_ajaran_id=p.tahun_ajaran_id LEFT JOIN kunci_leger k ON k.periode_id=p.id AND k.rombel_id=r.id WHERE p.id=? AND r.id=? AND p.jenis='STS'`, periodID, classID).Scan(&source.Year, &source.Semester, &source.Class, &locked)
	if err != nil {
		return source, err
	}
	if !locked {
		return source, studentInputError("Leger harus dikunci sebelum menyiapkan sumber arsip.")
	}
	if err = tx.QueryRowContext(ctx, `SELECT terinisialisasi,revisi FROM status_master_mata_pelajaran WHERE id=1`).Scan(&source.Catalog.Initialized, &source.Catalog.Revision); err != nil {
		return source, err
	}
	source.Catalog.Items = []SubjectCatalogItem{}
	rows, err := tx.QueryContext(ctx, `SELECT id,nama,kode,COALESCE(induk_id,''),aktif FROM master_mata_pelajaran WHERE dihapus=FALSE ORDER BY urutan,id`)
	if err != nil {
		return source, err
	}
	for rows.Next() {
		var item SubjectCatalogItem
		if err = rows.Scan(&item.ID, &item.Name, &item.Code, &item.ParentID, &item.Active); err != nil {
			rows.Close()
			return source, err
		}
		source.Catalog.Items = append(source.Catalog.Items, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return source, err
	}
	var legacy sql.NullString
	if err = tx.QueryRowContext(ctx, `SELECT revisi,data_json FROM pengaturan_raport WHERE id=1`).Scan(&source.Settings.Revision, &legacy); err != nil {
		return source, err
	}
	parts, present, err := archiveReadTextParts(ctx, tx, `SELECT urutan,data_bagian FROM pengaturan_raport_bagian WHERE pengaturan_id=1 ORDER BY urutan`)
	if err != nil {
		return source, err
	}
	if !present && legacy.Valid {
		parts = legacy.String
	}
	if parts != "" {
		if err = json.Unmarshal([]byte(parts), &source.Settings.Data); err != nil {
			return source, err
		}
	}
	var wali archiveSourceWali
	err = tx.QueryRowContext(ctx, `SELECT w.guru_id,g.nama FROM penugasan_wali w JOIN guru g ON g.id=w.guru_id WHERE w.periode_id=? AND w.rombel_id=?`, periodID, classID).Scan(&wali.ID, &wali.Name)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return source, err
	}
	if err == nil {
		settings, readErr := readWaliPermanent(ctx, tx, wali.ID, false)
		if readErr != nil {
			return source, readErr
		}
		if settings.Conflict {
			return source, studentInputError("Data NIPY atau tanda tangan wali berbeda antarperiode. Periksa pengaturan wali sebelum menerbitkan raport.")
		}
		wali.Revision, wali.NIPY, wali.Signature = settings.Revision, settings.NIPY, settings.Signature
		source.Wali = &wali
	}
	rows, err = tx.QueryContext(ctx, `SELECT k.siswa_id,k.urutan,i.nis,i.nisn,i.nama,i.lp,i.keterangan,i.tempat_lahir,DATE_FORMAT(i.tanggal_lahir,'%Y-%m-%d'),i.nama_orang_tua FROM keanggotaan_rombel k LEFT JOIN identitas_siswa_terkunci i ON i.periode_id=k.periode_id AND i.rombel_id=k.rombel_id AND i.siswa_id=k.siswa_id WHERE k.periode_id=? AND k.rombel_id=? AND k.aktif=TRUE ORDER BY k.urutan,k.siswa_id`, periodID, classID)
	if err != nil {
		return source, err
	}
	for rows.Next() {
		var item archiveSourceStudent
		var nis, name, note, birthPlace, parent sql.NullString
		var nisn, gender, date sql.NullString
		if err = rows.Scan(&item.ID, &item.Order, &nis, &nisn, &name, &gender, &note, &birthPlace, &date, &parent); err != nil {
			rows.Close()
			return source, err
		}
		if !nis.Valid || !name.Valid || !note.Valid || !birthPlace.Valid || !parent.Valid {
			rows.Close()
			return source, errors.New("locked student identity missing")
		}
		item.NIS, item.Name, item.Note, item.BirthPlace, item.ParentName = nis.String, name.String, note.String, birthPlace.String, parent.String
		if nisn.Valid {
			item.NISN = &nisn.String
		}
		if gender.Valid {
			item.Gender = &gender.String
		}
		if date.Valid {
			item.BirthDate = &date.String
		}
		source.Students = append(source.Students, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return source, err
	}
	rows, err = tx.QueryContext(ctx, `SELECT n.siswa_id,n.mapel_kode,n.nilai,n.revisi FROM nilai_leger n JOIN keanggotaan_rombel k ON k.periode_id=n.periode_id AND k.rombel_id=n.rombel_id AND k.siswa_id=n.siswa_id WHERE n.periode_id=? AND n.rombel_id=? AND k.aktif=TRUE ORDER BY n.siswa_id,n.mapel_kode`, periodID, classID)
	if err != nil {
		return source, err
	}
	for rows.Next() {
		var item archiveSourceGrade
		var score sql.NullFloat64
		if err = rows.Scan(&item.StudentID, &item.Subject, &score, &item.Revision); err != nil {
			rows.Close()
			return source, err
		}
		if score.Valid {
			item.Value = &score.Float64
		}
		source.Grades = append(source.Grades, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return source, err
	}
	rows, err = tx.QueryContext(ctx, `SELECT d.siswa_id,d.data_json,d.revisi FROM data_pendukung_raport d JOIN keanggotaan_rombel k ON k.periode_id=d.periode_id AND k.rombel_id=d.rombel_id AND k.siswa_id=d.siswa_id WHERE d.periode_id=? AND d.rombel_id=? AND k.aktif=TRUE ORDER BY d.siswa_id`, periodID, classID)
	if err != nil {
		return source, err
	}
	for rows.Next() {
		var item archiveSourceSupport
		if err = rows.Scan(&item.StudentID, &item.Data, &item.Revision); err != nil {
			rows.Close()
			return source, err
		}
		if !json.Valid(item.Data) {
			rows.Close()
			return source, errors.New("invalid report support data")
		}
		source.Support = append(source.Support, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return source, err
	}
	return source, nil
}

func archiveReadTextParts(ctx context.Context, tx *sql.Tx, query string, args ...any) (string, bool, error) {
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return "", false, err
	}
	defer rows.Close()
	var value strings.Builder
	var next uint64
	for rows.Next() {
		var index uint64
		var part string
		if err = rows.Scan(&index, &part); err != nil {
			return "", false, err
		}
		if index != next {
			return "", false, errors.New("missing report settings part")
		}
		value.WriteString(part)
		next++
	}
	if err = rows.Err(); err != nil {
		return "", false, err
	}
	return value.String(), next > 0, nil
}
