package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"

	"radister/backend/models"
)

var ErrStudentRecoveryBusy = errors.New("Masih ada proses siswa pada akun ini. Periksa proses tersebut terlebih dahulu.")
var ErrStudentRecoveryUnfinished = errors.New("Hasil proses belum pasti. Periksa atau hentikan proses sebelum membersihkan catatan.")
var ErrStudentRecoveryFinal = errors.New("Proses siswa sudah selesai atau dihentikan. Catatan lama tidak dibuka kembali.")

type StudentRecovery struct {
	AccountID  string            `json:"accountId"`
	Key        string            `json:"key"`
	Kind       string            `json:"kind"`
	Args       []json.RawMessage `json:"args"`
	Restricted bool              `json:"restricted,omitempty"`
}

func studentRecoveryKind(kind string) string {
	switch kind {
	case "tambah":
		return "siswa.tambah"
	case "edit":
		return "siswa.edit"
	case "biodata":
		return "siswa.biodata"
	case "akhiri":
		return "siswa.akhiri"
	case "pembersihan":
		return "siswa.pembersihan"
	case "perkembangan":
		return "siswa.perkembangan"
	case "impor-biodata":
		return "siswa.impor_biodata"
	}
	return ""
}

func lockStudentRecoveryAccount(ctx context.Context, tx *sql.Tx, id uint64) (models.Account, error) {
	a := models.Account{ID: id}
	var active bool
	err := tx.QueryRowContext(ctx, `SELECT is_admin,aktif,guru_id FROM akun WHERE id=? FOR UPDATE`, id).Scan(&a.Admin, &active, &a.GuruID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !active) {
		return a, ErrGradeForbidden
	}
	return a, err
}

// Validate the envelope without executing it. Permissions are checked again by
// the original mutation endpoint and when exposing the stored request.
func authorizeStudentRecovery(ctx context.Context, tx *sql.Tx, a models.Account, r StudentRecovery) error {
	if studentRecoveryKind(r.Kind) == "" || !operationKeyPattern.MatchString(r.Key) {
		return studentInputError("Identitas pemulihan siswa tidak valid.")
	}
	length := 4
	switch r.Kind {
	case "tambah":
		length = 1
	case "akhiri":
		length = 3
	case "impor-biodata":
		length = 2
	}
	if len(r.Args) != length {
		return studentInputError("Isi pemulihan siswa tidak lengkap.")
	}
	if r.Kind == "tambah" {
		var input StudentInput
		if json.Unmarshal(r.Args[0], &input) != nil {
			return studentInputError("Data siswa tidak valid.")
		}
		if !a.Admin {
			return ErrGradeForbidden
		}
		return nil
	}
	if r.Kind == "impor-biodata" {
		var p uint64
		var rows []BiodataRow
		if json.Unmarshal(r.Args[0], &p) != nil || p == 0 || json.Unmarshal(r.Args[1], &rows) != nil || len(rows) < 1 || len(rows) > 1000 {
			return studentInputError("Isi impor biodata tidak valid.")
		}
		if !a.Admin {
			return ErrGradeForbidden
		}
		return nil
	}
	var ids [3]uint64
	for i := 0; i < 3; i++ {
		if json.Unmarshal(r.Args[i], &ids[i]) != nil || ids[i] == 0 {
			return studentInputError("ID siswa, kelas, atau periode tidak valid.")
		}
	}
	if r.Kind == "pembersihan" {
		var input StudentCleanupInput
		if json.Unmarshal(r.Args[3], &input) != nil || input.ClassID != ids[1] || input.PeriodID != ids[2] || input.NIS == "" || (input.Scope != "keanggotaan" && input.Scope != "identitas") {
			return studentInputError("Cakupan pembersihan tidak valid.")
		}
		if !a.Admin {
			return ErrGradeForbidden
		}
		return nil
	}
	if r.Kind == "perkembangan" {
		var input StudentProgressionInput
		if json.Unmarshal(r.Args[3], &input) != nil || input.NIS == "" || (input.Mode != "naik" && input.Mode != "lulus") {
			return studentInputError("Isi kenaikan kelas tidak valid.")
		}
		if !a.Admin {
			return ErrGradeForbidden
		}
		return nil
	}
	if r.Kind == "edit" {
		var input struct {
			Identity *json.RawMessage `json:"identitas"`
			Expected *json.RawMessage `json:"data_awal"`
		}
		if json.Unmarshal(r.Args[3], &input) != nil || input.Expected == nil {
			return studentInputError("Data awal penyuntingan diperlukan.")
		}
		if input.Identity != nil && !a.Admin {
			return ErrGradeForbidden
		}
	}
	if r.Kind == "biodata" {
		var input models.Biodata
		if json.Unmarshal(r.Args[3], &input) != nil {
			return studentInputError("Biodata tidak valid.")
		}
	}
	if a.Admin {
		return nil
	}
	if r.Kind == "akhiri" {
		return ErrGradeForbidden
	}
	err := models.LockMembership(ctx, tx, a, ids[0], ids[1], ids[2])
	if errors.Is(err, sql.ErrNoRows) {
		return ErrGradeForbidden
	}
	return err
}

func ReserveStudentRecovery(ctx context.Context, db *sql.DB, id uint64, r StudentRecovery) error {
	r.AccountID = strconv.FormatUint(id, 10)
	r.Restricted = false
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if len(raw) > 4<<20 {
		return studentInputError("Isi pemulihan siswa melebihi batas 4 MiB.")
	}
	digest := sha256.Sum256(raw)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	a, err := lockStudentRecoveryAccount(ctx, tx, id)
	if err != nil {
		return err
	}
	if err = authorizeStudentRecovery(ctx, tx, a, r); err != nil {
		return err
	}
	var key string
	var previous []byte
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_perubahan_siswa WHERE akun_id=? FOR UPDATE`, id).Scan(&key, &previous)
	if err == nil {
		if key != r.Key {
			return ErrStudentRecoveryBusy
		}
		if !equalOperationHash(previous, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalStudentRecovery(ctx, tx, id, r.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrStudentRecoveryFinal
	}
	const chunk = 32768
	count := (len(raw) + chunk - 1) / chunk
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_perubahan_siswa(akun_id,kunci,jenis,hash_isi,ukuran,jumlah_bagian,dibuat_pada) VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(6))`, id, r.Key, r.Kind, digest[:], len(raw), count); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		end := (i + 1) * chunk
		if end > len(raw) {
			end = len(raw)
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO bagian_pemulihan_perubahan_siswa(akun_id,urutan,isi) VALUES(?,?,?)`, id, i, raw[i*chunk:end]); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func finalStudentRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses siswa tidak valid.")
	}
	var kind string
	var raw []byte
	err := tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=?`, id, key).Scan(&kind, &raw)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	valid := kind == "siswa.dibatalkan" || kind == "siswa.tambah" || kind == "siswa.akhiri" || kind == "siswa.pembersihan" || kind == "siswa.perkembangan" || kind == "siswa.edit" || kind == "siswa.biodata" || kind == "siswa.impor_biodata"
	return valid && json.Valid(raw), nil
}

func ReadStudentRecovery(ctx context.Context, db *sql.DB, id uint64, localKey string) (*StudentRecovery, bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	a, err := lockStudentRecoveryAccount(ctx, tx, id)
	if err != nil {
		return nil, false, err
	}
	final, err := finalStudentRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key, kind string
	var hash []byte
	var size, count int
	err = tx.QueryRowContext(ctx, `SELECT kunci,jenis,hash_isi,ukuran,jumlah_bagian FROM pemulihan_perubahan_siswa WHERE akun_id=?`, id).Scan(&key, &kind, &hash, &size, &count)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	if size < 1 || size > 4<<20 || count != (size+32767)/32768 {
		return nil, false, errors.New("ukuran pemulihan siswa tidak valid")
	}
	rows, err := tx.QueryContext(ctx, `SELECT urutan,isi FROM bagian_pemulihan_perubahan_siswa WHERE akun_id=? ORDER BY urutan`, id)
	if err != nil {
		return nil, false, err
	}
	raw := make([]byte, 0, size)
	index := 0
	for rows.Next() {
		var sequence int
		var part []byte
		if err = rows.Scan(&sequence, &part); err != nil {
			rows.Close()
			return nil, false, err
		}
		if sequence != index || len(part) > 32768 || len(raw)+len(part) > size {
			rows.Close()
			return nil, false, errors.New("bagian pemulihan siswa tidak valid")
		}
		raw = append(raw, part...)
		index++
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, false, err
	}
	digest := sha256.Sum256(raw)
	if len(raw) != size || index != count || !equalOperationHash(hash, digest) {
		return nil, false, errors.New("isi pemulihan siswa tidak lengkap")
	}
	var record StudentRecovery
	if json.Unmarshal(raw, &record) != nil || record.Key != key || record.Kind != kind || record.AccountID != strconv.FormatUint(id, 10) {
		return nil, false, errors.New("catatan pemulihan siswa tidak valid")
	}
	if err = authorizeStudentRecovery(ctx, tx, a, record); errors.Is(err, ErrGradeForbidden) {
		record.Args = []json.RawMessage{}
		record.Restricted = true
	} else if err != nil {
		return nil, false, err
	}
	if err = tx.Commit(); err != nil {
		return nil, false, err
	}
	return &record, final, nil
}

// Acknowledgement waits for mutations through the account lock. It removes
// only temporary payloads, retaining committed operation/cancellation evidence.
func FinishStudentRecovery(ctx context.Context, db *sql.DB, id uint64, key string) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = lockStudentRecoveryAccount(ctx, tx, id); err != nil {
		return err
	}
	final, err := finalStudentRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrStudentRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_perubahan_siswa WHERE akun_id=? AND kunci=?`, id, key); err != nil {
		return err
	}
	return tx.Commit()
}
