package services

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"radister/backend/helper"
)

var mapelKeyPattern = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)
var curriculumCodePattern = regexp.MustCompile(`^[0-9]{1,16}$`)

const maxMapelAssignmentsPerRequest = 1000

func validateMapelAssignmentRequest(year, semester string, count int) error {
	if !waliYearPattern.MatchString(year) {
		return &WaliInputError{Message: "Tahun ajaran tidak valid. Gunakan format seperti 2026/2027."}
	}
	if semester != "GANJIL" && semester != "GENAP" {
		return &WaliInputError{Message: "Semester tidak valid. Pilih GANJIL atau GENAP."}
	}
	if count == 0 {
		return &WaliInputError{Message: "Tidak ada penugasan untuk disimpan."}
	}
	if count > maxMapelAssignmentsPerRequest {
		return &WaliInputError{Message: fmt.Sprintf("Kiriman berisi %d penugasan; maksimal %d penugasan dalam satu kali impor.", count, maxMapelAssignmentsPerRequest)}
	}
	return nil
}

var degreeSuffixPattern = regexp.MustCompile(`(?i)^(?:s\.?\s*pd|m\.?\s*pd|s\.?\s*ag|m\.?\s*ag|s\.?\s*kom|s\.?\s*si|s\.?\s*sos|s\.?\s*e|m\.?\s*si|gr)(?:[.\s,]|$)`)

func teacherNameIdentity(name string) string {
	name = strings.ToLower(strings.Join(strings.Fields(name), " "))
	if comma := strings.IndexByte(name, ','); comma >= 0 && degreeSuffixPattern.MatchString(strings.TrimSpace(name[comma+1:])) {
		name = strings.TrimSpace(name[:comma])
	}
	for i, char := range name {
		if char == ' ' && degreeSuffixPattern.MatchString(strings.TrimSpace(name[i+1:])) {
			name = strings.TrimSpace(name[:i])
			break
		}
	}
	words := strings.Fields(name)
	if len(words) > 1 && (words[0] == "h." || words[0] == "h" || words[0] == "haji") {
		words = words[1:]
	}
	if len(words) > 1 {
		switch strings.TrimSuffix(words[0], ".") {
		case "m", "moh", "muh", "moch", "muhammad", "mohammad", "mohamad":
			words[0] = "muhammad"
		}
	}
	// Word boundaries in school exports may differ, e.g. Nugroheti/Nugro Heti.
	return strings.NewReplacer("'", "", "’", "", "‘", "", "ʼ", "", "`", "").Replace(strings.Join(words, ""))
}

type MapelInput struct {
	Code        string `json:"kode"`
	Name        string `json:"nama"`
	TeacherCode string `json:"kode_guru,omitempty"`
	Class       string `json:"rombel"`
	Subject     string `json:"mapel_kode"`
}

// TeacherIdentityInput carries optional shared identity changes alongside an
// assignment edit. Pointers distinguish an omitted field from an invalid empty
// value.
type TeacherIdentityInput struct {
	Name       *string
	SchoolCode *string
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
	err = tx.QueryRowContext(ctx, "SELECT CAST(id AS CHAR),nama FROM guru WHERE kode_kurikulum=? FOR UPDATE", schoolCode).Scan(&ownerCode, &ownerName)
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
	return SaveMapelAssignmentsCheckedWithIdentity(ctx, db, year, semester, rows, replaceTeacher, replaceSubject, expectedIDs, TeacherIdentityInput{}, operations...)
}

func SaveMapelAssignmentsCheckedWithIdentity(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, replaceTeacher, replaceSubject string, expectedIDs *[]uint64, identity TeacherIdentityInput, operations ...*IdempotentOperation) error {
	if replaceTeacher != "" {
		if id, err := strconv.ParseUint(replaceTeacher, 10, 64); err != nil || id == 0 {
			return &WaliInputError{Message: "Identitas guru berubah; muat ulang halaman sebelum menyimpan."}
		}
	}
	if replaceTeacher != "" || replaceSubject != "" {
		if replaceTeacher == "" || replaceSubject == "" || expectedIDs == nil || (len(*expectedIDs) == 0 && identity.Name == nil && identity.SchoolCode == nil) {
			return &WaliInputError{Message: "Data penugasan asal tidak lengkap; muat ulang sebelum menyimpan."}
		}
	}
	return saveMapelAssignmentsWithIdentity(ctx, db, year, semester, rows, replaceTeacher, replaceSubject, expectedIDs, identity, operations...)
}

func saveMapelAssignments(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, replaceTeacher, replaceSubject string, expectedIDs *[]uint64, operations ...*IdempotentOperation) error {
	return saveMapelAssignmentsWithIdentity(ctx, db, year, semester, rows, replaceTeacher, replaceSubject, expectedIDs, TeacherIdentityInput{}, operations...)
}

func saveMapelAssignmentsWithIdentity(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, replaceTeacher, replaceSubject string, expectedIDs *[]uint64, identity TeacherIdentityInput, operations ...*IdempotentOperation) error {
	year = strings.TrimSpace(year)
	semester = strings.ToUpper(strings.TrimSpace(semester))
	var identityName, identityCode string
	if identity.Name != nil {
		identityName = strings.TrimSpace(*identity.Name)
		if identityName == "" || utf8.RuneCountInString(identityName) > 160 {
			return &WaliInputError{Message: "Nama guru wajib diisi dan maksimal 160 karakter."}
		}
	}
	if identity.SchoolCode != nil {
		identityCode = strings.TrimSpace(*identity.SchoolCode)
		if !curriculumCodePattern.MatchString(identityCode) {
			return &WaliInputError{Message: "Kode kurikulum harus berupa angka 1–16 digit."}
		}
	}
	if (identity.Name != nil || identity.SchoolCode != nil) && replaceTeacher == "" {
		return &WaliInputError{Message: "Identitas guru hanya dapat diubah melalui penugasan guru yang sedang diedit."}
	}
	validationCount := len(rows)
	if validationCount == 0 && (identity.Name != nil || identity.SchoolCode != nil) {
		validationCount = 1
	}
	if err := validateMapelAssignmentRequest(year, semester, validationCount); err != nil {
		return err
	}
	for i := range rows {
		row := &rows[i]
		row.Code = strings.TrimSpace(row.Code)
		row.Name = strings.TrimSpace(row.Name)
		row.TeacherCode = strings.TrimSpace(row.TeacherCode)
		row.Class = strings.ToUpper(strings.TrimSpace(row.Class))
		row.Subject = strings.TrimSpace(row.Subject)
		if (row.Code == "" && row.TeacherCode == "") || len(row.Code) > 64 || row.Name == "" || utf8.RuneCountInString(row.Name) > 160 || !waliClassPattern.MatchString(row.Class) || !mapelKeyPattern.MatchString(row.Subject) {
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
	var identityTeacherID uint64
	if identity.Name != nil || identity.SchoolCode != nil {
		var oldName string
		var oldCode sql.NullString
		if err = tx.QueryRowContext(ctx, "SELECT id,nama,kode_kurikulum FROM guru WHERE id=? FOR UPDATE", replaceTeacher).Scan(&identityTeacherID, &oldName, &oldCode); errors.Is(err, sql.ErrNoRows) {
			return &WaliInputError{Message: "Guru yang sedang diedit tidak ditemukan."}
		} else if err != nil {
			return err
		}
		if identity.SchoolCode != nil && (!oldCode.Valid || oldCode.String != identityCode) {
			var owner uint64
			e := tx.QueryRowContext(ctx, "SELECT id FROM guru WHERE kode_kurikulum=? FOR UPDATE", identityCode).Scan(&owner)
			if e != nil && !errors.Is(e, sql.ErrNoRows) {
				return e
			}
			if e == nil && owner != identityTeacherID {
				return &WaliInputError{Message: "Kode kurikulum sudah digunakan guru lain."}
			}
		}
		if identity.Name != nil && identityName != oldName {
			candidates, e := waliCandidates(ctx, tx, identityName)
			if e != nil {
				return e
			}
			for _, candidate := range candidates {
				if candidate.ID != identityTeacherID {
					return &WaliInputError{Message: "Nama cocok dengan guru lain; periksa identitas sebelum menyimpan."}
				}
			}
		}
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
			current, e := tx.QueryContext(ctx, `SELECT p.id FROM penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id WHERE p.aktif=TRUE AND p.periode_id=? AND CAST(g.id AS CHAR)=? AND p.mapel_kode=? FOR UPDATE`, periodID, replaceTeacher, replaceSubject)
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
		result, deleteErr := tx.ExecContext(ctx, `UPDATE penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id SET p.aktif=FALSE WHERE p.aktif=TRUE AND p.periode_id=? AND CAST(g.id AS CHAR)=? AND p.mapel_kode=?`, periodID, replaceTeacher, replaceSubject)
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
			err = tx.QueryRowContext(ctx, "SELECT CAST(id AS CHAR),nama FROM guru WHERE kode_kurikulum=? FOR UPDATE", row.Code).Scan(&ownerCode, &ownerName)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if err == nil {
				if row.TeacherCode != "" && row.TeacherCode != ownerCode {
					return &WaliInputError{Row: i + 1, Message: "Kode kurikulum milik guru lain."}
				}
				if teacherNameIdentity(row.Name) != teacherNameIdentity(ownerName) {
					return &WaliInputError{Row: i + 1, Message: fmt.Sprintf("Kode kurikulum %s terdaftar atas nama %s, tetapi nama pada kiriman adalah %s. Periksa identitas guru.", row.Code, ownerName, row.Name)}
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
			var existingName string
			if err = tx.QueryRowContext(ctx, "SELECT nama FROM guru WHERE id=?", existingTeacher).Scan(&existingName); err != nil {
				return err
			}
			return &WaliInputError{Row: i + 1, Message: fmt.Sprintf("Kelas %s, mapel %s pada %s semester %s sudah ditugaskan kepada %s (ID %d). Kiriman ini untuk %s, kode kurikulum %s. Periksa penugasan yang sudah tersimpan.", row.Class, row.Subject, year, semester, existingName, existingTeacher, row.Name, row.Code)}
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO penugasan_guru_mapel (periode_id,guru_id,rombel_id,mapel_kode) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE aktif=TRUE`, periodID, teacherID, classID, row.Subject); err != nil {
			return err
		}
	}
	if identityTeacherID != 0 {
		if identity.Name != nil && identity.SchoolCode != nil {
			_, err = tx.ExecContext(ctx, "UPDATE guru SET nama=?,kode_kurikulum=? WHERE id=?", identityName, identityCode, identityTeacherID)
		} else if identity.Name != nil {
			_, err = tx.ExecContext(ctx, "UPDATE guru SET nama=? WHERE id=?", identityName, identityTeacherID)
		} else {
			_, err = tx.ExecContext(ctx, "UPDATE guru SET kode_kurikulum=? WHERE id=?", identityCode, identityTeacherID)
		}
		if err != nil {
			return err
		}
		if identity.Name != nil {
			if _, err = tx.ExecContext(ctx, "UPDATE akun SET nama=? WHERE guru_id=? AND is_admin=FALSE", identityName, identityTeacherID); err != nil {
				return err
			}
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
		if teacherID, err := strconv.ParseUint(row.TeacherCode, 10, 64); err != nil || teacherID == 0 {
			return 0, &WaliInputError{Message: "Identitas guru berubah; muat ulang halaman sebelum menyimpan."}
		}
		err := tx.QueryRowContext(ctx, "SELECT id,CAST(id AS CHAR),nama FROM guru WHERE id=? FOR UPDATE", row.TeacherCode).Scan(&id, &code, &name)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, &WaliInputError{Message: "Guru yang dipilih tidak ditemukan."}
		}
		if err != nil {
			return 0, err
		}
		if name != row.Name {
			if !allowRename && teacherNameIdentity(name) != teacherNameIdentity(row.Name) {
				return 0, &WaliInputError{Message: fmt.Sprintf("Nama kiriman %q tidak cocok dengan guru yang dipilih %q (ID %d). Periksa pemetaan kode kurikulum %s dan identitas guru.", row.Name, name, id, row.Code)}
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
			result, err := tx.ExecContext(ctx, "INSERT INTO guru (nama) VALUES (?)", row.Name)
			if err != nil {
				return 0, err
			}
			newID, err := result.LastInsertId()
			if err != nil {
				return 0, err
			}
			id = uint64(newID)
			code = fmt.Sprint(id)
			name = row.Name
		}
	}
account:
	var deleted bool
	if err := tx.QueryRowContext(ctx, `SELECT akun_dihapus_pada IS NOT NULL FROM guru WHERE id=? FOR UPDATE`, id).Scan(&deleted); err != nil {
		return 0, err
	}
	if deleted {
		return 0, &WaliInputError{Message: "Akun login guru ini sudah dihapus permanen. Identitas disimpan hanya untuk riwayat akademik."}
	}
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
