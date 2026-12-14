package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

type TeacherImportFailure struct {
	Row     int    `json:"row"`
	Message string `json:"message"`
}

type TeacherImportResult struct {
	OK      bool                   `json:"ok"`
	Added   int                    `json:"ditambahkan"`
	Skipped int                    `json:"dilewati"`
	Failed  []TeacherImportFailure `json:"gagal"`
}

// ImportMapelAssignments keeps each accepted row durable and stores a batch
// result for replay. A row key also lets an interrupted batch resume safely.
func ImportMapelAssignments(ctx context.Context, db *sql.DB, year, semester string, rows []MapelInput, op *IdempotentOperation) (TeacherImportResult, error) {
	result := TeacherImportResult{OK: true, Failed: []TeacherImportFailure{}}
	if op == nil {
		return result, &WaliInputError{Message: "Identitas proses impor wajib tersedia."}
	}
	if err := validateMapelAssignmentRequest(year, semester, len(rows)); err != nil {
		return result, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if err = requireActiveAdminRead(ctx, tx, op.AccountID); err != nil {
		return result, err
	}
	previous, replay, err := BeginIdempotentOperation(ctx, tx, *op)
	if err != nil {
		return result, err
	}
	if replay {
		err = json.Unmarshal(previous, &result)
		return result, err
	}
	// Read the existing period once instead of repeating a lookup for every
	// worksheet row. Writes still revalidate ownership inside their transaction.
	saved := map[string]string{}
	assignmentKey := func(row MapelInput) string {
		return strings.TrimSpace(row.Code) + ":" + strings.ToUpper(strings.TrimSpace(row.Class)) + ":" + row.Subject
	}
	existing, err := db.QueryContext(ctx, `SELECT g.kode_kurikulum,r.kode,p.mapel_kode,g.nama FROM penugasan_guru_mapel p JOIN guru g ON g.id=p.guru_id JOIN rombel r ON r.id=p.rombel_id JOIN periode_penilaian per ON per.id=p.periode_id JOIN tahun_ajaran ta ON ta.id=per.tahun_ajaran_id WHERE ta.nama=? AND per.semester=? AND per.jenis='STS' AND p.aktif=TRUE`, year, semester)
	if err != nil {
		return result, err
	}
	for existing.Next() {
		var code sql.NullString
		var class, subject, name string
		if err = existing.Scan(&code, &class, &subject, &name); err != nil {
			existing.Close()
			return result, err
		}
		saved[assignmentKey(MapelInput{Code: code.String, Class: class, Subject: subject})] = teacherNameIdentity(name)
	}
	err = existing.Err()
	existing.Close()
	if err != nil {
		return result, err
	}
	keys := make([]string, len(rows))
	args := []any{op.AccountID}
	placeholders := make([]string, len(rows))
	for index := range rows {
		digest := sha256.Sum256([]byte(fmt.Sprintf("%s:import:%d", op.Key, index)))
		keys[index] = hex.EncodeToString(digest[:])
		args = append(args, keys[index])
		placeholders[index] = "?"
	}
	completed := map[string]bool{}
	priorRows, err := db.QueryContext(ctx, "SELECT kunci FROM operasi_idempoten WHERE akun_id=? AND hasil_json IS NOT NULL AND kunci IN ("+strings.Join(placeholders, ",")+")", args...)
	if err != nil {
		return result, err
	}
	for priorRows.Next() {
		var key string
		if err = priorRows.Scan(&key); err != nil {
			priorRows.Close()
			return result, err
		}
		completed[key] = true
	}
	err = priorRows.Err()
	priorRows.Close()
	if err != nil {
		return result, err
	}
	for index, row := range rows {
		if err = ctx.Err(); err != nil {
			return result, err
		}
		if !curriculumCodePattern.MatchString(strings.TrimSpace(row.Code)) {
			result.Failed = append(result.Failed, TeacherImportFailure{Row: index + 1, Message: "Kode kurikulum wajib berupa angka 1–16 digit."})
			continue
		}
		rowOp, e := NewTeacherOperation(op.AccountID, keys[index], "guru.penugasan", row)
		if e != nil {
			return result, e
		}
		if completed[rowOp.Key] {
			result.Added++
			continue
		}
		// Compare the complete identity and assignment. Code ownership alone
		// cannot justify skipping a row with a different teacher name.
		if savedName, ok := saved[assignmentKey(row)]; ok && savedName == teacherNameIdentity(row.Name) {
			result.Skipped++
			continue
		}
		e = SaveMapelAssignmentsChecked(ctx, db, year, semester, []MapelInput{row}, "", "", nil, rowOp)
		if e != nil {
			var invalid *WaliInputError
			if !errors.As(e, &invalid) {
				return result, e
			}
			result.Failed = append(result.Failed, TeacherImportFailure{Row: index + 1, Message: invalid.Message})
			continue
		}
		result.Added++
		saved[assignmentKey(row)] = teacherNameIdentity(row.Name)
	}
	raw, err := json.Marshal(result)
	if err != nil {
		return result, err
	}
	if err = CompleteIdempotentOperation(ctx, tx, *op, raw); err != nil {
		return result, err
	}
	return result, tx.Commit()
}
