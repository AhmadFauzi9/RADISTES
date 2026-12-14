package services

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"unicode/utf8"

	"radister/backend/helper"
	"radister/backend/third_party/mysql"
)

var waliClassPattern = regexp.MustCompile(`^[789][A-Z]$`)
var waliYearPattern = regexp.MustCompile(`^[0-9]{4}/[0-9]{4}$`)

// WaliAssignmentInput identifies an existing class in an existing STS period.
// GuruID resolves an ambiguous name; zero requests exact-name matching.
type WaliAssignmentInput struct {
	Rombel        string  `json:"rombel"`
	Nama          string  `json:"nama"`
	Telepon       string  `json:"telepon"`
	GuruID        uint64  `json:"guru_id,omitempty"`
	HanyaKosong   bool    `json:"hanya_kosong,omitempty"`
	ExpectedCode  *string `json:"kode_wali_asal,omitempty"`
	ExpectedName  *string `json:"nama_wali_asal,omitempty"`
	ExpectedPhone *string `json:"telepon_asal,omitempty"`
}

type WaliCredential struct {
	Kode     string `json:"kode"`
	Username string `json:"username"`
	Password string `json:"password"`
}

type WaliCandidate struct {
	ID   uint64 `json:"id"`
	Kode string `json:"kode"`
	Nama string `json:"nama"`
}

type WaliInputError struct {
	Row        int             `json:"row"`
	Message    string          `json:"error"`
	Candidates []WaliCandidate `json:"candidates,omitempty"`
}

func (e *WaliInputError) Error() string { return e.Message }

// SaveWaliAssignments changes the supplied classes atomically. Existing
// teacher accounts are never reset, and cleartext credentials are returned
// only after commit for accounts created by this request.
func SaveWaliAssignments(ctx context.Context, db *sql.DB, periodID uint64, year, semester string, rows []WaliAssignmentInput) ([]WaliCredential, error) {
	return saveWaliAssignments(ctx, db, periodID, year, semester, rows, nil)
}

// SaveWaliAssignmentsOnce never stores a password in the operation record.
// On replay the Admin can retrieve current credentials from the existing
// authorized teacher-account endpoint.
func SaveWaliAssignmentsOnce(ctx context.Context, db *sql.DB, accountID uint64, key string, periodID uint64, year, semester string, rows []WaliAssignmentInput) ([]WaliCredential, error) {
	payload, err := json.Marshal(struct {
		Period   uint64                `json:"period"`
		Year     string                `json:"year"`
		Semester string                `json:"semester"`
		Rows     []WaliAssignmentInput `json:"rows"`
	}{periodID, year, semester, rows})
	if err != nil {
		return nil, err
	}
	operation := &IdempotentOperation{AccountID: accountID, Key: key, Kind: "wali.penugasan", Payload: payload}
	if err = operation.validate(); err != nil {
		return nil, &WaliInputError{Message: "Identitas proses tidak valid."}
	}
	return saveWaliAssignments(ctx, db, periodID, year, semester, rows, operation)
}

func saveWaliAssignments(ctx context.Context, db *sql.DB, periodID uint64, year, semester string, rows []WaliAssignmentInput, operation *IdempotentOperation) ([]WaliCredential, error) {
	year = strings.TrimSpace(year)
	semester = strings.ToUpper(strings.TrimSpace(semester))
	if len(rows) == 0 || len(rows) > 100 {
		return nil, &WaliInputError{Message: "Kirim 1–100 penugasan."}
	}
	if periodID == 0 && (!waliYearPattern.MatchString(year) || (semester != "GANJIL" && semester != "GENAP")) {
		return nil, &WaliInputError{Message: "Tahun ajaran atau semester STS tidak valid."}
	}
	seenClass := map[string]bool{}
	for i := range rows {
		if (rows[i].ExpectedCode == nil) != (rows[i].ExpectedPhone == nil) || (rows[i].ExpectedCode == nil) != (rows[i].ExpectedName == nil) {
			return nil, &WaliInputError{Row: i + 1, Message: "Data penugasan asal tidak lengkap; muat ulang sebelum menyimpan."}
		}
		rows[i].Rombel = strings.ToUpper(strings.TrimSpace(rows[i].Rombel))
		rows[i].Nama = strings.TrimSpace(rows[i].Nama)
		rows[i].Telepon = strings.TrimSpace(rows[i].Telepon)
		if !waliClassPattern.MatchString(rows[i].Rombel) || utf8.RuneCountInString(rows[i].Nama) > 160 || utf8.RuneCountInString(rows[i].Telepon) > 64 || (rows[i].Nama == "" && rows[i].GuruID != 0) {
			return nil, &WaliInputError{Row: i + 1, Message: "Rombel, nama wali, atau nomor telepon tidak valid."}
		}
		if seenClass[rows[i].Rombel] {
			return nil, &WaliInputError{Row: i + 1, Message: "Rombel duplikat dalam satu kiriman."}
		}
		seenClass[rows[i].Rombel] = true
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if operation != nil {
		_, replay, beginErr := BeginIdempotentOperation(ctx, tx, *operation)
		if errors.Is(beginErr, ErrOperationMismatch) {
			return nil, &WaliInputError{Message: "Identitas proses sudah digunakan untuk permintaan lain."}
		}
		if beginErr != nil {
			return nil, beginErr
		}
		if replay {
			if err = tx.Commit(); err != nil {
				return nil, err
			}
			return []WaliCredential{}, nil
		}
	}
	if periodID == 0 {
		var yearID uint64
		if err := tx.QueryRowContext(ctx, "SELECT id FROM tahun_ajaran WHERE nama=? FOR UPDATE", year).Scan(&yearID); errors.Is(err, sql.ErrNoRows) {
			return nil, &WaliInputError{Message: "Tahun ajaran belum tersedia di master."}
		} else if err != nil {
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO periode_penilaian (tahun_ajaran_id,semester,jenis) VALUES (?,?,'STS') ON DUPLICATE KEY UPDATE jenis=VALUES(jenis)", yearID, semester); err != nil {
			return nil, err
		}
		if err := tx.QueryRowContext(ctx, "SELECT id FROM periode_penilaian WHERE tahun_ajaran_id=? AND semester=? AND jenis='STS' FOR UPDATE", yearID, semester).Scan(&periodID); err != nil {
			return nil, err
		}
	}
	var yearID uint64
	if err := tx.QueryRowContext(ctx, "SELECT tahun_ajaran_id FROM periode_penilaian WHERE id=? AND jenis='STS' FOR UPDATE", periodID).Scan(&yearID); errors.Is(err, sql.ErrNoRows) {
		return nil, &WaliInputError{Message: "Periode STS tidak ditemukan."}
	} else if err != nil {
		return nil, err
	}

	type resolved struct {
		classID, teacherID uint64
		row                int
		phone              string
	}
	assignments := make([]resolved, 0, len(rows))
	created := []WaliCredential{}
	seenTeacher := map[uint64]bool{}
	for i, input := range rows {
		var masterID uint64
		if err := tx.QueryRowContext(ctx, "SELECT id FROM master_kelas WHERE kode=? FOR UPDATE", input.Rombel).Scan(&masterID); errors.Is(err, sql.ErrNoRows) {
			return nil, &WaliInputError{Row: i + 1, Message: "Kelas tidak tersedia di master kelas."}
		} else if err != nil {
			return nil, err
		}
		var classID uint64
		err = tx.QueryRowContext(ctx, `SELECT r.id FROM rombel r
			JOIN periode_penilaian p ON p.tahun_ajaran_id=r.tahun_ajaran_id
			WHERE p.id=? AND r.kode=? FOR UPDATE`, periodID, input.Rombel).Scan(&classID)
		if errors.Is(err, sql.ErrNoRows) {
			if input.ExpectedCode != nil && (*input.ExpectedCode != "" || *input.ExpectedName != "" || *input.ExpectedPhone != "") {
				return nil, &WaliInputError{Row: i + 1, Message: "Penugasan wali telah berubah; muat ulang sebelum menyimpan."}
			}
			if input.Nama == "" {
				// Moving a newly entered wali from an unsaved source does not
				// require creating an empty class merely to clear it.
				continue
			}
			createdClass, insertErr := tx.ExecContext(ctx, "INSERT INTO rombel (tahun_ajaran_id,kode) VALUES (?,?)", yearID, input.Rombel)
			if insertErr != nil {
				return nil, insertErr
			}
			id, insertErr := createdClass.LastInsertId()
			if insertErr != nil {
				return nil, insertErr
			}
			classID = uint64(id)
			err = nil
		}
		if err != nil {
			return nil, err
		}
		if input.ExpectedCode != nil {
			var code, name, phone string
			err = tx.QueryRowContext(ctx, `SELECT CAST(g.id AS CHAR),g.nama,COALESCE(k.telepon,'') FROM penugasan_wali w JOIN guru g ON g.id=w.guru_id LEFT JOIN kontak_guru k ON k.guru_id=g.id WHERE w.periode_id=? AND w.rombel_id=? FOR UPDATE`, periodID, classID).Scan(&code, &name, &phone)
			if errors.Is(err, sql.ErrNoRows) {
				code, name, phone, err = "", "", "", nil
			}
			if err != nil {
				return nil, err
			}
			if code != *input.ExpectedCode || name != *input.ExpectedName || phone != *input.ExpectedPhone {
				return nil, &WaliInputError{Row: i + 1, Message: "Penugasan wali telah berubah; muat ulang sebelum menyimpan."}
			}
		}
		if input.HanyaKosong {
			var occupied bool
			if err := tx.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE periode_id=? AND rombel_id=?)", periodID, classID).Scan(&occupied); err != nil {
				return nil, err
			}
			if occupied {
				return nil, &WaliInputError{Row: i + 1, Message: "Kelas sudah memiliki wali. Muat ulang data sebelum melanjutkan."}
			}
		}
		if input.Nama == "" {
			assignments = append(assignments, resolved{classID: classID, row: i + 1})
			continue
		}
		candidates, err := waliCandidates(ctx, tx, input.Nama)
		if err != nil {
			return nil, err
		}
		var teacherID uint64
		if input.GuruID != 0 {
			for _, candidate := range candidates {
				if candidate.ID == input.GuruID {
					teacherID = candidate.ID
					break
				}
			}
			if teacherID == 0 {
				return nil, &WaliInputError{Row: i + 1, Message: "Guru yang dipilih tidak sesuai nama."}
			}
		} else if len(candidates) > 1 {
			return nil, &WaliInputError{Row: i + 1, Message: "Nama cocok dengan beberapa guru; pilih guru yang benar.", Candidates: candidates}
		} else if len(candidates) == 1 {
			teacherID = candidates[0].ID
		}
		if teacherID == 0 {
			result, err := tx.ExecContext(ctx, "INSERT INTO guru (nama) VALUES (?)", input.Nama)
			if err != nil {
				return nil, err
			}
			id, err := result.LastInsertId()
			if err != nil {
				return nil, err
			}
			teacherID = uint64(id)
		}
		if seenTeacher[teacherID] {
			return nil, &WaliInputError{Row: i + 1, Message: "Guru yang sama tidak dapat menjadi wali dua rombel pada periode ini."}
		}
		seenTeacher[teacherID] = true
		var code string
		var schoolCode sql.NullString
		var deleted bool
		if err := tx.QueryRowContext(ctx, "SELECT CAST(id AS CHAR),kode_kurikulum,akun_dihapus_pada IS NOT NULL FROM guru WHERE id=? FOR UPDATE", teacherID).Scan(&code, &schoolCode, &deleted); err != nil {
			return nil, err
		}
		if deleted {
			return nil, &WaliInputError{Row: i + 1, Message: "Akun login guru ini sudah dihapus permanen. Identitas disimpan hanya untuk riwayat akademik."}
		}
		var existingID uint64
		var active bool
		err = tx.QueryRowContext(ctx, "SELECT id,aktif FROM akun WHERE guru_id=? FOR UPDATE", teacherID).Scan(&existingID, &active)
		if errors.Is(err, sql.ErrNoRows) {
			password, err := NewWaliTemporaryPassword()
			if err != nil {
				return nil, err
			}
			var salt [16]byte
			if _, err := rand.Read(salt[:]); err != nil {
				return nil, err
			}
			hash, err := PasswordHash(password, salt[:])
			if err != nil {
				return nil, err
			}
			encrypted, err := helper.EncryptTeacherPassword(code, password)
			if err != nil {
				return nil, err
			}
			username, err := createNamedTeacherAccount(ctx, tx, teacherID, input.Nama, schoolCode.String, salt[:], hash, encrypted)
			if err != nil {
				var invalid *WaliInputError
				if errors.As(err, &invalid) {
					invalid.Row = i + 1
				}
				return nil, err
			}
			created = append(created, WaliCredential{Kode: code, Username: username, Password: password})
		} else if err != nil {
			return nil, err
		} else if !active {
			return nil, &WaliInputError{Row: i + 1, Message: "Akun guru yang cocok tidak aktif; periksa akun tersebut sebelum melanjutkan."}
		}
		assignments = append(assignments, resolved{classID: classID, teacherID: teacherID, row: i + 1, phone: input.Telepon})
	}
	// Identical imports retain the existing relationship and contact untouched.
	changed := assignments[:0]
	for _, assignment := range assignments {
		var identical bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_wali w LEFT JOIN kontak_guru k ON k.guru_id=w.guru_id WHERE w.periode_id=? AND w.rombel_id=? AND w.guru_id=? AND COALESCE(k.telepon,'')=?)`, periodID, assignment.classID, assignment.teacherID, assignment.phone).Scan(&identical); err != nil {
			return nil, err
		}
		if !identical {
			changed = append(changed, assignment)
		}
	}
	assignments = changed
	// Remove only assignments for the classes explicitly included, permitting swaps.
	for _, assignment := range assignments {
		if _, err := tx.ExecContext(ctx, "DELETE FROM penugasan_wali WHERE periode_id=? AND rombel_id=?", periodID, assignment.classID); err != nil {
			return nil, err
		}
	}
	for _, assignment := range assignments {
		if assignment.teacherID == 0 {
			continue
		}
		// The period row is locked above, so concurrent saves (including import
		// rows) cannot both pass this check. Keep it even when a legacy database
		// lacks the foundation's unique index, and allow swaps after the selected
		// classes have been cleared within this transaction.
		var alreadyAssigned bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_wali WHERE periode_id=? AND guru_id=?)`, periodID, assignment.teacherID).Scan(&alreadyAssigned); err != nil {
			return nil, err
		}
		if alreadyAssigned {
			return nil, &WaliInputError{Row: assignment.row, Message: "Guru sudah menjadi wali rombel lain pada periode ini."}
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO penugasan_wali (periode_id,guru_id,rombel_id) VALUES (?,?,?)", periodID, assignment.teacherID, assignment.classID)
		if err != nil {
			var duplicate *mysql.MySQLError
			if errors.As(err, &duplicate) && duplicate.Number == 1062 {
				return nil, &WaliInputError{Row: assignment.row, Message: "Guru sudah menjadi wali rombel lain pada periode ini."}
			}
			return nil, err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO kontak_guru (guru_id,telepon) VALUES (?,?)
			ON DUPLICATE KEY UPDATE telepon=VALUES(telepon)`, assignment.teacherID, assignment.phone); err != nil {
			return nil, err
		}
	}
	if operation != nil {
		result, marshalErr := json.Marshal(struct {
			Updated int `json:"updated"`
		}{len(rows)})
		if marshalErr != nil {
			return nil, marshalErr
		}
		if err = CompleteIdempotentOperation(ctx, tx, *operation, result); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return created, nil
}

func waliCandidates(ctx context.Context, tx *sql.Tx, name string) ([]WaliCandidate, error) {
	rows, err := tx.QueryContext(ctx, `SELECT g.id,CAST(g.id AS CHAR),g.nama,COALESCE(lama.nama,g.nama)
		FROM guru g LEFT JOIN penggabungan_identitas_guru m ON m.guru_tujuan_id=g.id
		LEFT JOIN guru lama ON lama.id=m.guru_asal_id
		WHERE NOT EXISTS (SELECT 1 FROM penggabungan_identitas_guru x WHERE x.guru_asal_id=g.id)
		ORDER BY g.id FOR UPDATE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var result []WaliCandidate
	seen := make(map[uint64]bool)
	for rows.Next() {
		var item WaliCandidate
		var alias string
		if err := rows.Scan(&item.ID, &item.Kode, &item.Nama, &alias); err != nil {
			return nil, err
		}
		if !seen[item.ID] && (teacherNameIdentity(item.Nama) == teacherNameIdentity(name) || teacherNameIdentity(alias) == teacherNameIdentity(name)) {
			result = append(result, item)
			seen[item.ID] = true
		}
	}
	return result, rows.Err()
}
