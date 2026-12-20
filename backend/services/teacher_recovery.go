package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"radister/backend/models"
	"strconv"
)

var ErrTeacherRecoveryBusy = errors.New("Masih ada proses guru pada akun ini. Periksa proses tersebut terlebih dahulu.")
var ErrTeacherRecoveryUnfinished = errors.New("Hasil proses guru belum pasti. Periksa atau tutup proses terlebih dahulu.")
var ErrTeacherRecoveryFinal = errors.New("Proses guru sudah selesai atau ditutup. Catatan lama tidak dibuka kembali.")

type TeacherRecoveryContext struct {
	PeriodID uint64   `json:"periodId,omitempty"`
	Classes  []string `json:"classes,omitempty"`
}
type TeacherRecoveryItem struct {
	ID         uint64 `json:"id"`
	ClassID    string `json:"classId,omitempty"`
	SubjectKey string `json:"subjectKey,omitempty"`
	Key        string `json:"key"`
	Status     string `json:"status"`
	Error      string `json:"error"`
}
type TeacherRecovery struct {
	AccountID  string                 `json:"accountId"`
	Key        string                 `json:"key"`
	Kind       string                 `json:"kind"`
	Args       []json.RawMessage      `json:"args"`
	Context    TeacherRecoveryContext `json:"context,omitempty"`
	Items      []TeacherRecoveryItem  `json:"items"`
	Next       int                    `json:"next"`
	Restricted bool                   `json:"restricted,omitempty"`
}

func decodeTeacherRecovery(raw json.RawMessage, target any) error {
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	return d.Decode(target)
}
func validateTeacherRecovery(r TeacherRecovery) error {
	invalid := studentInputError("Isi pemulihan guru tidak valid.")
	if !operationKeyPattern.MatchString(r.Key) || r.Restricted || len(r.Context.Classes) > 1000 {
		return invalid
	}
	for _, code := range r.Context.Classes {
		if !waliClassPattern.MatchString(code) {
			return invalid
		}
	}
	var text string
	switch r.Kind {
	case "tambah":
		if len(r.Args) < 2 || len(r.Args) > 3 {
			return invalid
		}
		for _, arg := range r.Args {
			if json.Unmarshal(arg, &text) != nil || len(text) > 1024 {
				return invalid
			}
		}
	case "edit":
		if len(r.Args) != 2 {
			return invalid
		}
		if _, err := settingsRecoveryID(r.Args[0]); err != nil {
			return err
		}
		var input TeacherEditInput
		if decodeTeacherRecovery(r.Args[1], &input) != nil || len(input.Assignments) > 1000 {
			return invalid
		}
	case "penugasan":
		if len(r.Args) < 3 || len(r.Args) > 9 {
			return invalid
		}
		var rows []MapelInput
		if json.Unmarshal(r.Args[0], &text) != nil || !waliYearPattern.MatchString(text) || json.Unmarshal(r.Args[1], &text) != nil || (text != "GANJIL" && text != "GENAP") || decodeTeacherRecovery(r.Args[2], &rows) != nil || len(rows) > 1000 {
			return invalid
		}
		for _, i := range []int{3, 4, 6, 7} {
			if len(r.Args) > i && string(r.Args[i]) != "null" && json.Unmarshal(r.Args[i], &text) != nil {
				return invalid
			}
		}
		if len(r.Args) > 5 && string(r.Args[5]) != "null" {
			var ids []uint64
			if json.Unmarshal(r.Args[5], &ids) != nil {
				return invalid
			}
		}
		if len(r.Args) > 8 {
			var imported bool
			if json.Unmarshal(r.Args[8], &imported) != nil {
				return invalid
			}
		}
	case "hapus", "hapus-permanen", "aktifkan", "akhiri":
		if len(r.Args) < 1 || len(r.Args) > 3 {
			return invalid
		}
		if _, err := settingsRecoveryID(r.Args[0]); err != nil {
			return err
		}
		if r.Kind == "hapus" {
			if len(r.Args) > 1 {
				var all bool
				if json.Unmarshal(r.Args[1], &all) != nil {
					return invalid
				}
			}
			if len(r.Args) > 2 && json.Unmarshal(r.Args[2], &text) != nil {
				return invalid
			}
		}
		if r.Kind == "hapus-permanen" && len(r.Args) > 1 && json.Unmarshal(r.Args[1], &text) != nil {
			return invalid
		}
	case "hapus-terpilih":
		if len(r.Args) != 1 || len(r.Items) < 1 || len(r.Items) > 1000 {
			return invalid
		}
		if _, err := settingsRecoveryID(r.Args[0]); err != nil {
			return err
		}
		seenKeys := map[string]bool{r.Key: true}
		seenIDs := map[uint64]bool{}
		for _, item := range r.Items {
			if item.ID == 0 || !operationKeyPattern.MatchString(item.Key) || seenKeys[item.Key] || seenIDs[item.ID] || len(item.SubjectKey) > 128 || (item.ClassID != "" && !waliClassPattern.MatchString(item.ClassID)) {
				return invalid
			}
			seenKeys[item.Key] = true
			seenIDs[item.ID] = true
		}
	default:
		return invalid
	}
	return nil
}
func teacherRecoveryAccount(ctx context.Context, tx *sql.Tx, id uint64) (models.Account, error) {
	a := models.Account{ID: id}
	var active bool
	err := tx.QueryRowContext(ctx, `SELECT aktif,is_admin,is_superadmin FROM akun WHERE id=? FOR UPDATE`, id).Scan(&active, &a.Admin, &a.Superadmin)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !active) {
		return a, ErrGradeForbidden
	}
	return a, err
}
func authorizeTeacherRecovery(_ context.Context, _ *sql.Tx, a models.Account, r TeacherRecovery) error {
	if !a.Admin {
		return ErrGradeForbidden
	}
	if r.Kind == "hapus-permanen" && !a.Superadmin {
		return ErrGradeForbidden
	}
	return nil
}
func finalTeacherRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses guru tidak valid.")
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
	return teacherRecoveryOperationKind(kind) && json.Valid(raw), nil
}
func teacherRecoveryOperationKind(kind string) bool {
	switch kind {
	case "guru.tambah", "guru.edit", "guru.hapus", "guru.penugasan", "guru.akhiri_penugasan", "guru.aktifkan", "guru.hapus_permanen", "guru.dibatalkan", "guru.pemulihan.selesai":
		return true
	}
	return false
}
func hydrateTeacherRecovery(ctx context.Context, tx *sql.Tx, id uint64, r *TeacherRecovery) error {
	if r.Kind != "hapus-terpilih" {
		return nil
	}
	r.Next = 0
	for i := range r.Items {
		item := &r.Items[i]
		item.Status = "menunggu"
		item.Error = ""
		var kind string
		var raw []byte
		err := tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=?`, id, item.Key).Scan(&kind, &raw)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if !json.Valid(raw) || (kind != "guru.akhiri_penugasan" && kind != "guru.dibatalkan") {
			continue
		}
		var result struct {
			OK    bool   `json:"ok"`
			Error string `json:"error"`
		}
		if json.Unmarshal(raw, &result) != nil {
			continue
		}
		if kind == "guru.dibatalkan" {
			item.Status = "gagal"
			item.Error = "Belum diproses karena penghapusan dihentikan."
			var note string
			err = tx.QueryRowContext(ctx, `SELECT kesalahan FROM hasil_pemulihan_guru WHERE akun_id=? AND kunci_proses=? AND kunci_baris=?`, id, r.Key, item.Key).Scan(&note)
			if err == nil {
				item.Error = note
			} else if !errors.Is(err, sql.ErrNoRows) {
				return err
			}
		} else if result.Error != "" {
			item.Status = "gagal"
			item.Error = result.Error
		} else if result.OK {
			item.Status = "dihapus"
		}
	}
	for r.Next < len(r.Items) && r.Items[r.Next].Status != "menunggu" {
		r.Next++
	}
	return nil
}
func ReserveTeacherRecovery(ctx context.Context, db *sql.DB, id uint64, r TeacherRecovery) error {
	if err := validateTeacherRecovery(r); err != nil {
		return err
	}
	r.AccountID = strconv.FormatUint(id, 10)
	r.Next = 0
	for i := range r.Items {
		r.Items[i].Status = "menunggu"
		r.Items[i].Error = ""
	}
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if len(raw) > 4<<20 {
		return studentInputError("Isi pemulihan guru melebihi batas 4 MiB.")
	}
	digest := sha256.Sum256(raw)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	a, err := teacherRecoveryAccount(ctx, tx, id)
	if err != nil {
		return err
	}
	if err = authorizeTeacherRecovery(ctx, tx, a, r); err != nil {
		return err
	}
	var key string
	var hash []byte
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_guru WHERE akun_id=? FOR UPDATE`, id).Scan(&key, &hash)
	if err == nil {
		if key != r.Key {
			return ErrTeacherRecoveryBusy
		}
		if !equalOperationHash(hash, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalTeacherRecovery(ctx, tx, id, r.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrTeacherRecoveryFinal
	}
	count := (len(raw) + 32767) / 32768
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_guru(akun_id,kunci,hash_isi,ukuran,jumlah_bagian) VALUES(?,?,?,?,?)`, id, r.Key, digest[:], len(raw), count); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		end := (i + 1) * 32768
		if end > len(raw) {
			end = len(raw)
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO bagian_pemulihan_guru(akun_id,urutan,isi) VALUES(?,?,?)`, id, i, raw[i*32768:end]); err != nil {
			return err
		}
	}
	return tx.Commit()
}
func ReadTeacherRecovery(ctx context.Context, db *sql.DB, id uint64, localKey string) (*TeacherRecovery, bool, error) {
	return readTeacherRecovery(ctx, db, id, localKey, true)
}
func readTeacherRecovery(ctx context.Context, db *sql.DB, id uint64, localKey string, redact bool) (*TeacherRecovery, bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	a, err := teacherRecoveryAccount(ctx, tx, id)
	if err != nil {
		return nil, false, err
	}
	final, err := finalTeacherRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key string
	var hash []byte
	var size, count int
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi,ukuran,jumlah_bagian FROM pemulihan_guru WHERE akun_id=?`, id).Scan(&key, &hash, &size, &count)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	if size < 1 || size > 4<<20 || count != (size+32767)/32768 {
		return nil, false, errors.New("ukuran pemulihan guru tidak valid")
	}
	parts, err := tx.QueryContext(ctx, `SELECT urutan,isi FROM bagian_pemulihan_guru WHERE akun_id=? ORDER BY urutan`, id)
	if err != nil {
		return nil, false, err
	}
	raw := make([]byte, 0, size)
	index := 0
	for parts.Next() {
		var n int
		var data []byte
		if err = parts.Scan(&n, &data); err != nil {
			parts.Close()
			return nil, false, err
		}
		if n != index || len(data) > 32768 || len(raw)+len(data) > size {
			parts.Close()
			return nil, false, errors.New("bagian pemulihan guru tidak valid")
		}
		raw = append(raw, data...)
		index++
	}
	err = parts.Err()
	parts.Close()
	if err != nil {
		return nil, false, err
	}
	digest := sha256.Sum256(raw)
	if len(raw) != size || index != count || !equalOperationHash(hash, digest) {
		return nil, false, errors.New("isi pemulihan guru tidak lengkap")
	}
	var record TeacherRecovery
	if json.Unmarshal(raw, &record) != nil || record.Key != key || record.AccountID != strconv.FormatUint(id, 10) {
		return nil, false, errors.New("catatan pemulihan guru tidak valid")
	}
	if err = validateTeacherRecovery(record); err != nil {
		return nil, false, err
	}
	if err = authorizeTeacherRecovery(ctx, tx, a, record); errors.Is(err, ErrGradeForbidden) && redact {
		record.Args = []json.RawMessage{}
		record.Context = TeacherRecoveryContext{}
		record.Items = []TeacherRecoveryItem{}
		record.Next = 0
		record.Restricted = true
	} else if err != nil && !errors.Is(err, ErrGradeForbidden) {
		return nil, false, err
	}
	if !record.Restricted {
		if err = hydrateTeacherRecovery(ctx, tx, id, &record); err != nil {
			return nil, false, err
		}
	}
	if err = tx.Commit(); err != nil {
		return nil, false, err
	}
	return &record, final, nil
}
func FinishTeacherRecovery(ctx context.Context, db *sql.DB, id uint64, key string) error {
	r, _, err := readTeacherRecovery(ctx, db, id, key, false)
	if err != nil {
		return err
	}
	batch := r != nil && r.Key == key && r.Kind == "hapus-terpilih"
	if batch && r.Next != len(r.Items) {
		return ErrTeacherRecoveryUnfinished
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = teacherRecoveryAccount(ctx, tx, id); err != nil {
		return err
	}
	if batch {
		op := IdempotentOperation{AccountID: id, Key: key, Kind: "guru.pemulihan.selesai", Payload: []byte("teacher.recovery.final.v1")}
		_, replay, e := BeginIdempotentOperation(ctx, tx, op)
		if e != nil {
			return e
		}
		if !replay {
			if e = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"ok":true}`)); e != nil {
				return e
			}
		}
	}
	final, err := finalTeacherRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrTeacherRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_guru WHERE akun_id=? AND kunci=?`, id, key); err != nil {
		return err
	}
	return tx.Commit()
}

func CloseTeacherRecovery(ctx context.Context, db *sql.DB, id uint64, key string) error {
	r, _, err := readTeacherRecovery(ctx, db, id, key, false)
	if err != nil {
		return err
	}
	if r == nil || r.Key != key {
		_, err = CloseTeacherOperation(ctx, db, id, key)
		return err
	}
	if r.Kind != "hapus-terpilih" {
		_, err = CloseTeacherOperation(ctx, db, id, key)
		return err
	}
	for _, item := range r.Items {
		if _, err = CloseTeacherOperation(ctx, db, id, item.Key); err != nil {
			return err
		}
	}
	return nil
}

// Keep a definite pre-mutation validation reason only after its operation is
// durably canceled. Committed mutation results always take precedence.
func RecordTeacherRecoveryFailure(ctx context.Context, db *sql.DB, id uint64, key, rowKey, message string) error {
	if len(message) > 8192 {
		return studentInputError("Pesan kegagalan guru terlalu panjang.")
	}
	r, _, err := readTeacherRecovery(ctx, db, id, key, true)
	if err != nil {
		return err
	}
	if r == nil || r.Key != key || r.Kind != "hapus-terpilih" || r.Restricted {
		return ErrGradeForbidden
	}
	found := false
	for _, item := range r.Items {
		if item.Key == rowKey {
			found = true
			break
		}
	}
	if !found {
		return studentInputError("Baris pemulihan guru tidak dikenal.")
	}
	_, err = db.ExecContext(ctx, `INSERT INTO hasil_pemulihan_guru(akun_id,kunci_proses,kunci_baris,kesalahan) SELECT ?,?,?,? FROM pemulihan_guru p JOIN operasi_idempoten o ON o.akun_id=p.akun_id WHERE p.akun_id=? AND p.kunci=? AND o.kunci=? AND o.jenis='guru.dibatalkan' AND o.hasil_json IS NOT NULL ON DUPLICATE KEY UPDATE kunci_baris=kunci_baris`, id, key, rowKey, message, id, key, rowKey)
	return err
}
