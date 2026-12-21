package services

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"reflect"

	"radister/backend/models"
)

type GradeLine struct {
	StudentID uint64   `json:"siswa_id"`
	STS       *float64 `json:"sts"`
	UH1       *float64 `json:"uh1"`
	UH2       *float64 `json:"uh2"`
	UH3       *float64 `json:"uh3"`
	UH4       *float64 `json:"uh4"`
	UH5       *float64 `json:"uh5"`
}

var ErrGradeForbidden = errors.New("akses penilaian ditolak")

func (g GradeLine) values() []*float64 { return []*float64{g.STS, g.UH1, g.UH2, g.UH3, g.UH4, g.UH5} }

func validateGrade(g GradeLine) error {
	if g.StudentID == 0 {
		return studentInputError("ID siswa tidak valid.")
	}
	for _, v := range g.values() {
		if v != nil && (math.IsNaN(*v) || math.IsInf(*v, 0) || *v < 0 || *v > 100) {
			return studentInputError("Nilai harus berada pada rentang 0–100.")
		}
	}
	return nil
}

type assignmentRef struct {
	Period, Class, Teacher uint64
	Subject                string
}

func assignmentForUpdate(ctx context.Context, tx *sql.Tx, a models.Account, id uint64) (assignmentRef, error) {
	var ref assignmentRef
	err := tx.QueryRowContext(ctx, "SELECT periode_id,rombel_id,guru_id,mapel_kode FROM penugasan_guru_mapel WHERE id=? AND aktif=TRUE", id).Scan(&ref.Period, &ref.Class, &ref.Teacher, &ref.Subject)
	if err != nil {
		return ref, err
	}
	if !a.GuruID.Valid || uint64(a.GuruID.Int64) != ref.Teacher {
		return ref, ErrGradeForbidden
	}
	if err = ensureRosterUnlocked(ctx, tx, ref.Period, ref.Class); err != nil {
		return ref, err
	}
	err = tx.QueryRowContext(ctx, "SELECT periode_id,rombel_id,guru_id,mapel_kode FROM penugasan_guru_mapel WHERE id=? AND guru_id=? AND aktif=TRUE FOR UPDATE", id, ref.Teacher).Scan(&ref.Period, &ref.Class, &ref.Teacher, &ref.Subject)
	return ref, err
}

func nullFloat(v *float64) sql.NullFloat64 {
	if v == nil {
		return sql.NullFloat64{}
	}
	return sql.NullFloat64{Float64: *v, Valid: true}
}

// SaveGradeDraft stores only explicitly provided rows and advances the
// revision only when their values change.
func SaveGradeDraft(ctx context.Context, db *sql.DB, a models.Account, assignmentID uint64, lines []GradeLine, expected ...uint64) (uint64, error) {
	return saveGradeDraft(ctx, db, a, assignmentID, lines, nil, expected...)
}

func SaveGradeDraftOnce(ctx context.Context, db *sql.DB, a models.Account, assignmentID uint64, lines []GradeLine, revision uint64, key string) (uint64, error) {
	payload, err := json.Marshal(struct {
		Assignment uint64      `json:"penugasan_id"`
		Revision   uint64      `json:"revisi"`
		Lines      []GradeLine `json:"nilai"`
	}{assignmentID, revision, lines})
	if err != nil {
		return 0, err
	}
	op := &IdempotentOperation{AccountID: a.ID, Key: key, Kind: "nilai.draft", Payload: payload}
	if op.validate() != nil {
		return 0, studentInputError("Identitas proses tidak valid.")
	}
	return saveGradeDraft(ctx, db, a, assignmentID, lines, op, revision)
}

func saveGradeDraft(ctx context.Context, db *sql.DB, a models.Account, assignmentID uint64, lines []GradeLine, operation *IdempotentOperation, expected ...uint64) (uint64, error) {
	if len(lines) == 0 || len(lines) > 1000 {
		return 0, studentInputError("Jumlah siswa dalam draft tidak valid.")
	}
	seen := map[uint64]bool{}
	for _, line := range lines {
		if err := validateGrade(line); err != nil {
			return 0, err
		}
		if seen[line.StudentID] {
			return 0, studentInputError("Siswa tercatat dua kali dalam draft.")
		}
		seen[line.StudentID] = true
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if operation != nil {
		if err = authorizeGradeOperation(ctx, tx, a, assignmentID); err != nil {
			return 0, err
		}
		previous, replay, err := BeginIdempotentOperation(ctx, tx, *operation)
		if err != nil {
			return 0, err
		}
		if replay {
			var saved struct {
				Revision   uint64 `json:"revisi"`
				Assignment uint64 `json:"penugasan_id"`
			}
			if err = json.Unmarshal(previous, &saved); err != nil {
				return 0, err
			}
			if saved.Assignment != assignmentID {
				return 0, ErrGradeForbidden
			}
			return saved.Revision, tx.Commit()
		}
	}
	ref, err := assignmentForUpdate(ctx, tx, a, assignmentID)
	if err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO draft_penilaian (penugasan_id) VALUES (?) ON DUPLICATE KEY UPDATE penugasan_id=VALUES(penugasan_id)", assignmentID); err != nil {
		return 0, err
	}
	var revision uint64
	if err = tx.QueryRowContext(ctx, "SELECT revisi FROM draft_penilaian WHERE penugasan_id=? FOR UPDATE", assignmentID).Scan(&revision); err != nil {
		return 0, err
	}
	if len(expected) > 0 && expected[0] != revision {
		return 0, studentInputError("Draft telah berubah di sesi lain. Muat ulang sebelum menyimpan.")
	}
	changed := false
	for _, line := range lines {
		var member uint64
		err = tx.QueryRowContext(ctx, "SELECT siswa_id FROM keanggotaan_rombel WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND aktif=TRUE FOR UPDATE", ref.Period, ref.Class, line.StudentID).Scan(&member)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, studentInputError("Siswa tidak aktif di rombel penugasan.")
		}
		if err != nil {
			return 0, err
		}
		var previous [6]sql.NullFloat64
		err = tx.QueryRowContext(ctx, "SELECT sts,uh1,uh2,uh3,uh4,uh5 FROM draft_nilai WHERE penugasan_id=? AND siswa_id=? FOR UPDATE", assignmentID, line.StudentID).Scan(&previous[0], &previous[1], &previous[2], &previous[3], &previous[4], &previous[5])
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return 0, err
		}
		var current [6]sql.NullFloat64
		for i, v := range line.values() {
			current[i] = nullFloat(v)
		}
		if err == nil && reflect.DeepEqual(previous, current) {
			continue
		}
		values := line.values()
		if _, err = tx.ExecContext(ctx, `INSERT INTO draft_nilai (penugasan_id,siswa_id,sts,uh1,uh2,uh3,uh4,uh5) VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE sts=VALUES(sts),uh1=VALUES(uh1),uh2=VALUES(uh2),uh3=VALUES(uh3),uh4=VALUES(uh4),uh5=VALUES(uh5)`, assignmentID, line.StudentID, values[0], values[1], values[2], values[3], values[4], values[5]); err != nil {
			return 0, err
		}
		changed = true
	}
	if changed {
		revision++
		if _, err = tx.ExecContext(ctx, "UPDATE draft_penilaian SET revisi=? WHERE penugasan_id=?", revision, assignmentID); err != nil {
			return 0, err
		}
	}
	if operation != nil {
		result, e := json.Marshal(map[string]uint64{"revisi": revision, "penugasan_id": assignmentID})
		if e != nil {
			return 0, e
		}
		if err = CompleteIdempotentOperation(ctx, tx, *operation, result); err != nil {
			return 0, err
		}
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return revision, nil
}

type SubmissionResult struct {
	ID       uint64 `json:"id"`
	Revision uint64 `json:"revisi"`
	Existing bool   `json:"sudah_ada"`
}

// SubmitGradeDraft snapshots the complete active roster and updates the ledger
// in the same transaction while holding the class lock.
func SubmitGradeDraft(ctx context.Context, db *sql.DB, a models.Account, assignmentID uint64, expected ...uint64) (SubmissionResult, error) {
	return submitGradeDraft(ctx, db, a, assignmentID, nil, expected...)
}

func SubmitGradeDraftOnce(ctx context.Context, db *sql.DB, a models.Account, assignmentID, revision uint64, key string) (SubmissionResult, error) {
	payload, err := json.Marshal(struct {
		Assignment uint64 `json:"penugasan_id"`
		Revision   uint64 `json:"revisi"`
	}{assignmentID, revision})
	if err != nil {
		return SubmissionResult{}, err
	}
	op := &IdempotentOperation{AccountID: a.ID, Key: key, Kind: "nilai.kirim", Payload: payload}
	if op.validate() != nil {
		return SubmissionResult{}, studentInputError("Identitas proses tidak valid.")
	}
	return submitGradeDraft(ctx, db, a, assignmentID, op, revision)
}

func submitGradeDraft(ctx context.Context, db *sql.DB, a models.Account, assignmentID uint64, operation *IdempotentOperation, expected ...uint64) (SubmissionResult, error) {
	var result SubmissionResult
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if operation != nil {
		if err = authorizeGradeOperation(ctx, tx, a, assignmentID); err != nil {
			return result, err
		}
		previous, replay, err := BeginIdempotentOperation(ctx, tx, *operation)
		if err != nil {
			return result, err
		}
		if replay {
			var saved struct {
				Assignment uint64           `json:"penugasan_id"`
				Result     SubmissionResult `json:"hasil"`
			}
			if err = json.Unmarshal(previous, &saved); err != nil {
				return result, err
			}
			if saved.Assignment != assignmentID {
				return result, ErrGradeForbidden
			}
			return saved.Result, tx.Commit()
		}
	}
	ref, err := assignmentForUpdate(ctx, tx, a, assignmentID)
	if err != nil {
		if errors.Is(err, ErrLegerLocked) {
			return result, studentInputError("Nilai tidak terkirim karena Leger kelas ini sudah dikunci. Hubungi Wali Kelas atau Admin untuk membuka kunci.")
		}
		return result, err
	}
	var other uint64
	err = tx.QueryRowContext(ctx, `SELECT id FROM penugasan_guru_mapel WHERE aktif=TRUE AND periode_id=? AND rombel_id=? AND mapel_kode=? AND id<>? LIMIT 1 FOR UPDATE`, ref.Period, ref.Class, ref.Subject, assignmentID).Scan(&other)
	if err == nil {
		return result, studentInputError("Ada penugasan ganda untuk mata pelajaran, kelas, dan periode ini. Minta Admin memeriksa penugasan sebelum nilai dikirim.")
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return result, err
	}
	var submitted sql.NullInt64
	if err = tx.QueryRowContext(ctx, "SELECT revisi,revisi_terkirim FROM draft_penilaian WHERE penugasan_id=? FOR UPDATE", assignmentID).Scan(&result.Revision, &submitted); errors.Is(err, sql.ErrNoRows) {
		return result, studentInputError("Simpan draft sebelum mengirim nilai.")
	} else if err != nil {
		return result, err
	}
	if len(expected) > 0 && expected[0] != result.Revision {
		return result, studentInputError("Draft telah berubah. Muat ulang dan periksa nilai sebelum mengirim.")
	}
	rows, err := tx.QueryContext(ctx, `SELECT k.siswa_id,d.sts,d.uh1,d.uh2,d.uh3,d.uh4,d.uh5 FROM keanggotaan_rombel k LEFT JOIN draft_nilai d ON d.siswa_id=k.siswa_id AND d.penugasan_id=? WHERE k.periode_id=? AND k.rombel_id=? AND k.aktif=TRUE ORDER BY k.siswa_id FOR UPDATE`, assignmentID, ref.Period, ref.Class)
	if err != nil {
		return result, err
	}
	type row struct {
		id      uint64
		values  [6]sql.NullFloat64
		average float64
	}
	var grades []row
	for rows.Next() {
		var item row
		if err = rows.Scan(&item.id, &item.values[0], &item.values[1], &item.values[2], &item.values[3], &item.values[4], &item.values[5]); err != nil {
			rows.Close()
			return result, err
		}
		if !item.values[0].Valid {
			rows.Close()
			return result, studentInputError("Nilai STS semua siswa aktif harus diisi.")
		}
		total, count := 0.0, 0.0
		for _, v := range item.values {
			if v.Valid {
				if v.Float64 < 0 || v.Float64 > 100 {
					rows.Close()
					return result, studentInputError("Nilai harus berada pada rentang 0–100.")
				}
				total += v.Float64
				count++
			}
		}
		item.average = math.Round(total / count)
		grades = append(grades, item)
	}
	if err = rows.Err(); err != nil {
		rows.Close()
		return result, err
	}
	rows.Close()
	if len(grades) == 0 {
		return result, studentInputError("Rombel belum memiliki siswa aktif.")
	}
	if submitted.Valid && uint64(submitted.Int64) == result.Revision {
		err = tx.QueryRowContext(ctx, "SELECT id FROM setoran_nilai WHERE penugasan_id=? AND revisi=?", assignmentID, result.Revision).Scan(&result.ID)
		if err != nil {
			return result, err
		}
		result.Existing = true
		if err = completeGradeOperation(ctx, tx, operation, assignmentID, result); err != nil {
			return result, err
		}
		return result, tx.Commit()
	}
	insert, err := tx.ExecContext(ctx, "INSERT INTO setoran_nilai (penugasan_id,revisi,dikirim_pada) VALUES (?,?,UTC_TIMESTAMP(6))", assignmentID, result.Revision)
	if err != nil {
		return result, err
	}
	id, err := insert.LastInsertId()
	if err != nil {
		return result, err
	}
	result.ID = uint64(id)
	for _, g := range grades {
		if _, err = tx.ExecContext(ctx, "INSERT INTO detail_setoran_nilai (setoran_id,siswa_id,sts,uh1,uh2,uh3,uh4,uh5,rata_rata) VALUES (?,?,?,?,?,?,?,?,?)", result.ID, g.id, g.values[0], g.values[1], g.values[2], g.values[3], g.values[4], g.values[5], g.average); err != nil {
			return result, err
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO nilai_leger (periode_id,rombel_id,siswa_id,mapel_kode,nilai,setoran_id) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE nilai=VALUES(nilai),setoran_id=VALUES(setoran_id),revisi=revisi+1`, ref.Period, ref.Class, g.id, ref.Subject, g.average, result.ID); err != nil {
			return result, err
		}
	}
	if _, err = tx.ExecContext(ctx, "UPDATE draft_penilaian SET revisi_terkirim=? WHERE penugasan_id=?", result.Revision, assignmentID); err != nil {
		return result, err
	}
	if err = completeGradeOperation(ctx, tx, operation, assignmentID, result); err != nil {
		return result, err
	}
	return result, tx.Commit()
}

func authorizeGradeOperation(ctx context.Context, tx *sql.Tx, a models.Account, assignmentID uint64) error {
	var valid bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM akun a JOIN penugasan_guru_mapel p ON p.guru_id=a.guru_id WHERE a.id=? AND a.aktif=TRUE AND a.is_admin=FALSE AND p.id=? AND p.aktif=TRUE)`, a.ID, assignmentID).Scan(&valid)
	if err != nil {
		return err
	}
	if !valid || !a.GuruID.Valid {
		return ErrGradeForbidden
	}
	return nil
}

func completeGradeOperation(ctx context.Context, tx *sql.Tx, operation *IdempotentOperation, assignmentID uint64, result SubmissionResult) error {
	if operation == nil {
		return nil
	}
	raw, err := json.Marshal(struct {
		Assignment uint64           `json:"penugasan_id"`
		Result     SubmissionResult `json:"hasil"`
	}{assignmentID, result})
	if err != nil {
		return err
	}
	return CompleteIdempotentOperation(ctx, tx, *operation, raw)
}

// ReadGradeOperation discloses only the calling teacher's result for their
// currently active assignment; a missing result does not prove cancellation.
func ReadGradeOperation(ctx context.Context, db *sql.DB, a models.Account, assignmentID uint64, key string) (string, json.RawMessage, error) {
	if assignmentID == 0 || !operationKeyPattern.MatchString(key) {
		return "", nil, studentInputError("Identitas proses tidak valid.")
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return "", nil, err
	}
	defer tx.Rollback()
	if err = authorizeGradeOperation(ctx, tx, a, assignmentID); err != nil {
		return "", nil, err
	}
	var kind string
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis IN ('nilai.draft','nilai.kirim')`, a.ID, key).Scan(&kind, &raw); err != nil {
		return "", nil, err
	}
	var envelope struct {
		Assignment uint64 `json:"penugasan_id"`
	}
	if !json.Valid(raw) || json.Unmarshal(raw, &envelope) != nil {
		return "", nil, errors.New("hasil proses tidak valid")
	}
	if envelope.Assignment != assignmentID {
		return "", nil, ErrGradeForbidden
	}
	if err = tx.Commit(); err != nil {
		return "", nil, err
	}
	return kind, json.RawMessage(raw), nil
}

type LedgerCorrection struct {
	RowNumber int      `json:"row_number,omitempty"`
	StudentID uint64   `json:"siswa_id"`
	Subject   string   `json:"mapel_kode"`
	Score     *float64 `json:"nilai"`
	Revision  *uint64  `json:"revisi"`
}

// CorrectLedger changes one ledger score under the same lock as submissions.
func CorrectLedger(ctx context.Context, db *sql.DB, a models.Account, periodID, classID uint64, change LedgerCorrection) error {
	return CorrectLedgerBatch(ctx, db, a, periodID, classID, []LedgerCorrection{change})
}

func CorrectLedgerBatch(ctx context.Context, db *sql.DB, a models.Account, periodID, classID uint64, changes []LedgerCorrection) error {
	return correctLedgerBatch(ctx, db, a, periodID, classID, changes, nil)
}

// CorrectLedgerBatchOnce commits the correction and its replay record together.
func CorrectLedgerBatchOnce(ctx context.Context, db *sql.DB, a models.Account, periodID, classID uint64, changes []LedgerCorrection, key string) error {
	payload, err := json.Marshal(struct {
		Period  uint64             `json:"periode_id"`
		Class   uint64             `json:"rombel_id"`
		Changes []LedgerCorrection `json:"nilai"`
	}{periodID, classID, changes})
	if err != nil {
		return err
	}
	op := &IdempotentOperation{AccountID: a.ID, Key: key, Kind: "leger.impor_dkn", Payload: payload}
	if err = op.validate(); err != nil {
		return studentInputError("Identitas proses tidak valid.")
	}
	return correctLedgerBatch(ctx, db, a, periodID, classID, changes, op)
}

func correctLedgerBatch(ctx context.Context, db *sql.DB, a models.Account, periodID, classID uint64, changes []LedgerCorrection, operation *IdempotentOperation) error {
	if len(changes) == 0 || len(changes) > 1000 {
		return studentInputError("Jumlah nilai tidak valid.")
	}
	seen := map[string]bool{}
	for _, change := range changes {
		if change.StudentID == 0 || !mapelKeyPattern.MatchString(change.Subject) {
			return studentInputError("Siswa atau kode mata pelajaran tidak valid.")
		}
		if change.Score != nil && (math.IsNaN(*change.Score) || math.IsInf(*change.Score, 0) || *change.Score < 0 || *change.Score > 100) {
			return studentInputError("Nilai harus berada pada rentang 0–100.")
		}
		key := fmt.Sprintf("%d:%s", change.StudentID, change.Subject)
		if seen[key] {
			return studentInputError("Siswa dan mapel tercatat dua kali.")
		}
		seen[key] = true
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if operation != nil {
		var admin, active bool
		if err = tx.QueryRowContext(ctx, `SELECT is_admin,aktif FROM akun WHERE id=? FOR UPDATE`, a.ID).Scan(&admin, &active); errors.Is(err, sql.ErrNoRows) {
			return ErrGradeForbidden
		}
		if err != nil {
			return err
		}
		if !active || (operation.Kind == "leger.impor_dkn" && !admin) {
			return ErrGradeForbidden
		}
		_, replay, opErr := BeginIdempotentOperation(ctx, tx, *operation)
		if errors.Is(opErr, ErrOperationMismatch) {
			return studentInputError("Identitas proses sudah digunakan untuk permintaan lain.")
		}
		if opErr != nil {
			return opErr
		}
		if replay {
			return tx.Commit()
		}
	}
	if err = ensureRosterUnlocked(ctx, tx, periodID, classID); err != nil {
		return err
	}
	for _, change := range changes {
		if err = requireActiveSubject(ctx, tx, change.Subject); err != nil {
			return err
		}
		if err = models.LockMembership(ctx, tx, a, change.StudentID, classID, periodID); err != nil {
			if errors.Is(err, sql.ErrNoRows) && !a.Admin {
				return ErrGradeForbidden
			}
			return err
		}
		if change.Revision != nil {
			var current uint64
			err = tx.QueryRowContext(ctx, `SELECT revisi FROM nilai_leger WHERE periode_id=? AND rombel_id=? AND siswa_id=? AND mapel_kode=? FOR UPDATE`, periodID, classID, change.StudentID, change.Subject).Scan(&current)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if current != *change.Revision {
				return studentInputError("Nilai telah berubah di sesi lain. Muat ulang dan periksa sebelum menyimpan.")
			}
		}
		var score *float64
		if change.Score != nil {
			rounded := math.Round(*change.Score)
			score = &rounded
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO nilai_leger (periode_id,rombel_id,siswa_id,mapel_kode,nilai,setoran_id) VALUES (?,?,?,?,?,NULL) ON DUPLICATE KEY UPDATE nilai=VALUES(nilai),setoran_id=NULL,revisi=revisi+1`, periodID, classID, change.StudentID, change.Subject, score); err != nil {
			return err
		}
	}
	if operation != nil {
		result := json.RawMessage(`{"ok":true}`)
		if operation.Kind == "leger.koreksi" {
			result, _ = json.Marshal(map[string]any{"ok": true, "periode_id": periodID, "rombel_id": classID})
		}
		if err = CompleteIdempotentOperation(ctx, tx, *operation, result); err != nil {
			return err
		}
	}
	return tx.Commit()
}
