package services

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"

	"radistes/backend/helper"
)

var mapelKeyPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)
var curriculumCodePattern = regexp.MustCompile(`^[0-9]{1,16}$`)
var degreeSuffixPattern = regexp.MustCompile(`(?i)^(?:s\.?\s*pd|m\.?\s*pd|s\.?\s*ag|m\.?\s*ag|s\.?\s*kom|s\.?\s*si|s\.?\s*sos|s\.?\s*e|m\.?\s*si|gr)(?:[.\s,]|$)`)

func teacherNameIdentity(name string) string {
	name = strings.ToLower(strings.Join(strings.Fields(name), " "))
	if comma := strings.IndexByte(name, ','); comma >= 0 && degreeSuffixPattern.MatchString(strings.TrimSpace(name[comma+1:])) {
		return strings.TrimSpace(name[:comma])
	}
	return name
}

type MapelInput struct {
	Code        string `json:"kode"`
	Name        string `json:"nama"`
	TeacherCode string `json:"kode_guru,omitempty"`
	Class       string `json:"rombel"`
	Subject     string `json:"mapel_kode"`
}

// RegisterMapelTeacher creates or links the shared teacher and account without an assignment.
func RegisterMapelTeacher(ctx context.Context, db *sql.DB, schoolCode, name, selectedCode string, operations ...*IdempotentOperation) error {
	schoolCode = strings.TrimSpace(schoolCode)
	name = strings.TrimSpace(name)
	selectedCode = strings.TrimSpace(selectedCode)
	if !curriculumCodePattern.MatchString(schoolCode) || name == "" || utf8.RuneCountInString(name) > 160 {
		return &WaliInputError{Message: "Kode guru harus berupa angka dan nama wajib diisi (maksimal 160 karakter)."}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	replay, opErr := beginTeacherMutation(ctx, tx, operations)
	if opErr != nil {
		return opErr
	}
	if replay {
		return tx.Commit()
	}
	var ownerCode, ownerName string
	err = tx.QueryRowContext(ctx, "SELECT kode,nama FROM guru WHERE kode_kurikulum=? FOR UPDATE", schoolCode).Scan(&ownerCode, &ownerName)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if err == nil {
		if (selectedCode != "" && selectedCode != ownerCode) || teacherNameIdentity(name) != teacherNameIdentity(ownerName) {
			return &WaliInputError{Message: "Kode kurikulum sudah digunakan oleh " + ownerName + "."}
		}
		selectedCode = ownerCode
	}
	id, err := resolveMapelTeacher(ctx, tx, MapelInput{Code: schoolCode, Name: name, TeacherCode: selectedCode}, false)
	if err != nil {
		return err
	}
	var oldCode sql.NullString
	if err = tx.QueryRowContext(ctx, "SELECT kode_kurikulum FROM guru WHERE id=? FOR UPDATE", id).Scan(&oldCode); err != nil {
		return err
	}
	if oldCode.Valid && oldCode.String != schoolCode {
		return &WaliInputError{Message: "Guru ini sudah memiliki kode kurikulum " + oldCode.String + "."}
	}
	if _, err = tx.ExecContext(ctx, "UPDATE guru SET kode_kurikulum=? WHERE id=?", schoolCode, id); err != nil {
		return err
	}
	return finishTeacherMutation(ctx, tx, operations)
}

// SaveMapelAssignments validates the whole request and commits identities,
// accounts, classes and assignments in a single transaction.
func SaveMapelAssignments(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, replaceTeacher, replaceSubject string) error {
	return saveMapelAssignments(ctx, db, year, semester, rows, replaceTeacher, replaceSubject, nil)
}

// SaveMapelAssignmentsChecked prevents an editor from replacing assignments
// changed since the form was loaded. The expected IDs must be supplied for edits.
func SaveMapelAssignmentsChecked(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, replaceTeacher, replaceSubject string, expectedIDs *[]uint64, operations ...*IdempotentOperation) error {
	if replaceTeacher != "" || replaceSubject != "" {
		if replaceTeacher == "" || replaceSubject == "" || expectedIDs == nil || len(*expectedIDs) == 0 {
			return &WaliInputError{Message: "Data penugasan asal tidak lengkap; muat ulang sebelum menyimpan."}
		}
	}
	return saveMapelAssignments(ctx, db, year, semester, rows, replaceTeacher, replaceSubject, expectedIDs, operations...)
}

func saveMapelAssignments(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, replaceTeacher, replaceSubject string, expectedIDs *[]uint64, operations ...*IdempotentOperation) error {
	year = strings.TrimSpace(year)
	semester = strings.ToUpper(strings.TrimSpace(semester))
	if !waliYearPattern.MatchString(year) || (semester != "GANJIL" && semester != "GENAP") || len(rows) == 0 || len(rows) > 100 {
		return &WaliInputError{Message: "Tahun, semester, atau jumlah penugasan tidak valid."}
	}
	for i := range rows {
		row := &rows[i]
		row.Code = strings.TrimSpace(row.Code)
		row.Name = strings.TrimSpace(row.Name)
		row.TeacherCode = strings.TrimSpace(row.TeacherCode)
		row.Class = strings.ToUpper(strings.TrimSpace(row.Class))
		row.Subject = strings.TrimSpace(row.Subject)
		if row.Code == "" || len(row.Code) > 64 || row.Name == "" || utf8.RuneCountInString(row.Name) > 160 || !waliClassPattern.MatchString(row.Class) || !mapelKeyPattern.MatchString(row.Subject) {
			return &WaliInputError{Row: i + 1, Message: "Kode guru, nama, kelas, atau mapel tidak valid."}
		}
		if replaceTeacher != "" && row.TeacherCode != replaceTeacher {
			return &WaliInputError{Row: i + 1, Message: "Guru tidak sesuai dengan penugasan yang diedit."}
		}
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	replay, opErr := beginTeacherMutation(ctx, tx, operations)
	if opErr != nil {
		return opErr
	}
	if replay {
		return tx.Commit()
	}
	var yearID uint64
	if err := tx.QueryRowContext(ctx, "SELECT id FROM tahun_ajaran WHERE nama=? FOR UPDATE", year).Scan(&yearID); errors.Is(err, sql.ErrNoRows) {
		return &WaliInputError{Message: "Tahun ajaran belum tersedia di master."}
	} else if err != nil {
		return err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO periode_penilaian (tahun_ajaran_id,semester,jenis) VALUES (?,?,'STS') ON DUPLICATE KEY UPDATE jenis=VALUES(jenis)", yearID, semester); err != nil {
		return err
	}
	var periodID uint64
	if err = tx.QueryRowContext(ctx, "SELECT id FROM periode_penilaian WHERE tahun_ajaran_id=? AND semester=? AND jenis='STS' FOR UPDATE", yearID, semester).Scan(&periodID); err != nil {
		return err
	}
	if replaceTeacher != "" && replaceSubject != "" {
		if !mapelKeyPattern.MatchString(replaceSubject) {
			return &WaliInputError{Message: "Mapel asal tidak valid."}
		}
		if expectedIDs != nil {
			expected := make(map[uint64]bool, len(*expectedIDs))
			for _, id := range *expectedIDs {
				if id == 0 || expected[id] {
					return &WaliInputError{Message: "Data penugasan asal tidak valid; muat ulang sebelum menyimpan."}
				}
				expected[id] = true
			}
			current, e := tx.QueryContext(ctx, `SELECT p.id FROM penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id WHERE p.aktif=TRUE AND p.periode_id=? AND g.kode=? AND p.mapel_kode=? FOR UPDATE`, periodID, replaceTeacher, replaceSubject)
			if e != nil {
				return e
			}
			count := 0
			for current.Next() {
				var id uint64
				if e = current.Scan(&id); e != nil {
					current.Close()
					return e
				}
				if !expected[id] {
					current.Close()
					return &WaliInputError{Message: "Penugasan telah berubah; muat ulang sebelum menyimpan."}
				}
				count++
			}
			e = current.Err()
			current.Close()
			if e != nil {
				return e
			}
			if count != len(expected) {
				return &WaliInputError{Message: "Penugasan telah berubah; muat ulang sebelum menyimpan."}
			}
		}
		result, deleteErr := tx.ExecContext(ctx, `UPDATE penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id SET p.aktif=FALSE WHERE p.aktif=TRUE AND p.periode_id=? AND g.kode=? AND p.mapel_kode=?`, periodID, replaceTeacher, replaceSubject)
		if deleteErr != nil {
			return deleteErr
		}
		n, countErr := result.RowsAffected()
		if countErr != nil {
			return countErr
		}
		if n == 0 {
			return &WaliInputError{Message: "Penugasan telah berubah; muat ulang sebelum menyimpan."}
		}
	}
	resolved := map[string]uint64{}
	resolvedNames := map[string]string{}
	for i, row := range rows {
		// The school code identifies an existing teacher before any name matching.
		// An input name never overwrites the canonical teacher name on this path.
		if curriculumCodePattern.MatchString(row.Code) {
			var ownerCode, ownerName string
			err = tx.QueryRowContext(ctx, "SELECT kode,nama FROM guru WHERE kode_kurikulum=? FOR UPDATE", row.Code).Scan(&ownerCode, &ownerName)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if err == nil {
				if row.TeacherCode != "" && row.TeacherCode != ownerCode {
					return &WaliInputError{Row: i + 1, Message: "Kode kurikulum milik guru lain."}
				}
				row.TeacherCode, row.Name = ownerCode, ownerName
			}
		}
		var teacherID uint64
		identityKey := row.Code + "\x00" + row.TeacherCode
		if id, ok := resolved[identityKey]; ok {
			if resolvedNames[identityKey] != teacherNameIdentity(row.Name) {
				return &WaliInputError{Row: i + 1, Message: "Kode guru memiliki lebih dari satu nama."}
			}
			teacherID = id
		} else {
			teacherID, err = resolveMapelTeacher(ctx, tx, row, replaceTeacher != "")
			if err != nil {
				var inputErr *WaliInputError
				if errors.As(err, &inputErr) {
					inputErr.Row = i + 1
				}
				return err
			}
			resolved[identityKey] = teacherID
			resolvedNames[identityKey] = teacherNameIdentity(row.Name)
		}
		if curriculumCodePattern.MatchString(row.Code) {
			var assigned sql.NullString
			if err = tx.QueryRowContext(ctx, "SELECT kode_kurikulum FROM guru WHERE id=? FOR UPDATE", teacherID).Scan(&assigned); err != nil {
				return err
			}
			if assigned.Valid && assigned.String != row.Code {
				return &WaliInputError{Row: i + 1, Message: "Guru sudah memiliki kode kurikulum lain."}
			}
			var owner uint64
			err = tx.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode_kurikulum=? FOR UPDATE", row.Code).Scan(&owner)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if err == nil && owner != teacherID {
				return &WaliInputError{Row: i + 1, Message: "Kode kurikulum sudah dipakai guru lain."}
			}
			if _, err = tx.ExecContext(ctx, "UPDATE guru SET kode_kurikulum=? WHERE id=?", row.Code, teacherID); err != nil {
				return err
			}
		}
		var masterID uint64
		if err = tx.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode=? FOR UPDATE", row.Class).Scan(&masterID); errors.Is(err, sql.ErrNoRows) {
			return &WaliInputError{Row: i + 1, Message: "Kelas tidak tersedia di master kelas."}
		} else if err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO rombel (tahun_ajaran_id,kode) VALUES (?,?) ON DUPLICATE KEY UPDATE kode=VALUES(kode)", yearID, row.Class); err != nil {
			return err
		}
		var classID uint64
		if err = tx.QueryRowContext(ctx, "SELECT id FROM rombel WHERE tahun_ajaran_id=? AND kode=? FOR UPDATE", yearID, row.Class).Scan(&classID); err != nil {
			return err
		}
		if err = requireActiveSubject(ctx, tx, row.Subject); err != nil {
			var invalid StudentInputError
			if errors.As(err, &invalid) {
				return &WaliInputError{Row: i + 1, Message: invalid.Error()}
			}
			return err
		}
		var existingTeacher uint64
		err = tx.QueryRowContext(ctx, `SELECT guru_id FROM penugasan_guru_mapel WHERE aktif=TRUE AND periode_id=? AND rombel_id=? AND mapel_kode=? AND guru_id<>? LIMIT 1 FOR UPDATE`, periodID, classID, row.Subject, teacherID).Scan(&existingTeacher)
		if err == nil {
			return &WaliInputError{Row: i + 1, Message: "Mata pelajaran ini sudah ditugaskan kepada guru lain di kelas dan periode tersebut."}
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel (periode_id,guru_id,rombel_id,mapel_kode) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE aktif=TRUE`, periodID, teacherID, classID, row.Subject); err != nil {
			return err
		}
	}
	return finishTeacherMutation(ctx, tx, operations)
}

// EndMapelAssignment retains the assignment identity, draft and submission history.
func EndMapelAssignment(ctx context.Context, db *sql.DB, id uint64, operations ...*IdempotentOperation) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	replay, opErr := beginTeacherMutation(ctx, tx, operations)
	if opErr != nil {
		return opErr
	}
	if replay {
		return tx.Commit()
	}
	var period, class uint64
	if err = tx.QueryRowContext(ctx, `SELECT periode_id,rombel_id FROM penugasan_guru_mapel WHERE id=? AND aktif=TRUE`, id).Scan(&period, &class); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return recordTeacherFailure(ctx, tx, operations, err, 404, "Penugasan tidak ditemukan atau sudah diakhiri.")
		}
		return err
	}
	if err = lockRombel(ctx, tx, period, class); err != nil {
		return err
	}
	result, err := tx.ExecContext(ctx, `UPDATE penugasan_guru_mapel SET aktif=FALSE WHERE id=? AND aktif=TRUE`, id)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return sql.ErrNoRows
	}
	return finishTeacherMutation(ctx, tx, operations)
}

func resolveMapelTeacher(ctx context.Context, tx *sql.Tx, row MapelInput, allowRename bool) (uint64, error) {
	var id uint64
	var code, name string
	if row.TeacherCode != "" {
		err := tx.QueryRowContext(ctx, "SELECT id,kode,nama FROM guru WHERE kode=? FOR UPDATE", row.TeacherCode).Scan(&id, &code, &name)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, &WaliInputError{Message: "Guru yang dipilih tidak ditemukan."}
		}
		if err != nil {
			return 0, err
		}
		if name != row.Name {
			if !allowRename && teacherNameIdentity(name) != teacherNameIdentity(row.Name) {
				return 0, &WaliInputError{Message: "Nama tidak sesuai dengan guru yang dipilih."}
			}
			if !allowRename {
				goto account
			}
			var isWali bool
			if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE guru_id=?)", id).Scan(&isWali); err != nil {
				return 0, err
			}
			if isWali && teacherNameIdentity(name) != teacherNameIdentity(row.Name) {
				return 0, &WaliInputError{Message: "Nama guru yang menjadi wali mengikuti data wali kelas."}
			}
			if isWali {
				goto account
			}
			candidates, err := waliCandidates(ctx, tx, row.Name)
			if err != nil {
				return 0, err
			}
			for _, candidate := range candidates {
				if candidate.ID != id {
					return 0, &WaliInputError{Message: "Nama sudah dipakai oleh guru lain; periksa sebelum mengubah."}
				}
			}
			if _, err := tx.ExecContext(ctx, "UPDATE guru SET nama=? WHERE id=?", row.Name, id); err != nil {
				return 0, err
			}
			name = row.Name
		}
	} else {
		candidates, err := waliCandidates(ctx, tx, row.Name)
		if err != nil {
			return 0, err
		}
		if len(candidates) > 1 {
			return 0, &WaliInputError{Message: "Nama cocok dengan beberapa guru; pilih guru yang benar.", Candidates: candidates}
		}
		if len(candidates) == 1 {
			id = candidates[0].ID
			code = candidates[0].Kode
			name = candidates[0].Nama
		} else {
			var existingName string
			err = tx.QueryRowContext(ctx, "SELECT nama FROM guru WHERE kode=? FOR UPDATE", row.Code).Scan(&existingName)
			if err == nil {
				return 0, &WaliInputError{Message: "Kode guru sudah digunakan oleh guru lain."}
			}
			if !errors.Is(err, sql.ErrNoRows) {
				return 0, err
			}
			result, err := tx.ExecContext(ctx, "INSERT INTO guru (kode,nama) VALUES (?,?)", row.Code, row.Name)
			if err != nil {
				return 0, err
			}
			newID, err := result.LastInsertId()
			if err != nil {
				return 0, err
			}
			id = uint64(newID)
			code = row.Code
			name = row.Name
		}
	}
account:
	var accountID uint64
	var active bool
	err := tx.QueryRowContext(ctx, "SELECT id,aktif FROM akun WHERE guru_id=? FOR UPDATE", id).Scan(&accountID, &active)
	if err == nil && !active {
		return 0, &WaliInputError{Message: "Akun guru tidak aktif."}
	}
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, err
	}
	password, err := NewWaliTemporaryPassword()
	if err != nil {
		return 0, err
	}
	var salt [16]byte
	if _, err = rand.Read(salt[:]); err != nil {
		return 0, err
	}
	hash, err := PasswordHash(password, salt[:])
	if err != nil {
		return 0, err
	}
	encrypted, err := helper.EncryptTeacherPassword(code, password)
	if err != nil {
		return 0, err
	}
	var schoolCode sql.NullString
	if err = tx.QueryRowContext(ctx, "SELECT kode_kurikulum FROM guru WHERE id=? FOR UPDATE", id).Scan(&schoolCode); err != nil {
		return 0, err
	}
	if curriculumCodePattern.MatchString(row.Code) {
		schoolCode.String = row.Code
	}
	if _, err = createNamedTeacherAccount(ctx, tx, id, name, schoolCode.String, salt[:], hash, encrypted); err != nil {
		return 0, err
	}
	return id, nil
}
