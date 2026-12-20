package services

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"radister/backend/models"
	"strconv"
	"unicode/utf8"
)

var ErrSettingsRecoveryBusy = errors.New("Masih ada proses Pengaturan Raport pada akun ini. Periksa proses tersebut terlebih dahulu.")
var ErrSettingsRecoveryUnfinished = errors.New("Hasil Pengaturan Raport belum pasti. Periksa atau tutup proses terlebih dahulu.")
var ErrSettingsRecoveryFinal = errors.New("Proses Pengaturan Raport sudah selesai atau ditutup. Catatan lama tidak dibuka kembali.")

type SettingsRecovery struct {
	AccountID  string            `json:"accountId"`
	Key        string            `json:"key"`
	Kind       string            `json:"kind"`
	Args       []json.RawMessage `json:"args"`
	Restricted bool              `json:"restricted,omitempty"`
}

func validateSettingsRecovery(r SettingsRecovery) error {
	if !operationKeyPattern.MatchString(r.Key) || r.Restricted {
		return studentInputError("Identitas pemulihan pengaturan tidak valid.")
	}
	invalid := studentInputError("Isi pemulihan pengaturan tidak valid.")
	var revision uint64
	switch r.Kind {
	case "admin":
		if len(r.Args) != 2 || json.Unmarshal(r.Args[1], &revision) != nil {
			return invalid
		}
		var data map[string]string
		if json.Unmarshal(r.Args[0], &data) != nil {
			return invalid
		}
		return validateReportSettings(data)
	case "year":
		if len(r.Args) != 1 {
			return invalid
		}
		_, err := settingsRecoveryID(r.Args[0])
		return err
	case "wali":
		if len(r.Args) < 5 || len(r.Args) > 7 {
			return invalid
		}
		if _, err := settingsRecoveryID(r.Args[0]); err != nil {
			return err
		}
		if _, err := settingsRecoveryID(r.Args[1]); err != nil {
			return err
		}
		var nipy, signature, token string
		var confirm bool
		if json.Unmarshal(r.Args[2], &revision) != nil || json.Unmarshal(r.Args[3], &nipy) != nil || json.Unmarshal(r.Args[4], &signature) != nil || utf8.RuneCountInString(nipy) > 160 {
			return invalid
		}
		if len(r.Args) > 5 && json.Unmarshal(r.Args[5], &confirm) != nil {
			return invalid
		}
		if len(r.Args) > 6 && (json.Unmarshal(r.Args[6], &token) != nil || len(token) > 256) {
			return invalid
		}
		return ValidateReportImage(signature)
	default:
		return invalid
	}
}

func settingsRecoveryID(raw json.RawMessage) (uint64, error) {
	var id uint64
	if json.Unmarshal(raw, &id) != nil {
		var text string
		if json.Unmarshal(raw, &text) != nil {
			return 0, studentInputError("ID pengaturan tidak valid.")
		}
		value, err := strconv.ParseUint(text, 10, 63)
		if err != nil {
			return 0, studentInputError("ID pengaturan tidak valid.")
		}
		id = value
	}
	if id == 0 {
		return 0, studentInputError("ID pengaturan tidak valid.")
	}
	return id, nil
}
func settingsRecoveryAccount(ctx context.Context, tx *sql.Tx, id uint64) (models.Account, error) {
	a := models.Account{ID: id}
	var active bool
	err := tx.QueryRowContext(ctx, `SELECT aktif,is_admin,guru_id FROM akun WHERE id=? FOR UPDATE`, id).Scan(&active, &a.Admin, &a.GuruID)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !active) {
		return a, ErrGradeForbidden
	}
	return a, err
}
func authorizeSettingsRecovery(ctx context.Context, tx *sql.Tx, a models.Account, r SettingsRecovery) error {
	if r.Kind == "admin" || r.Kind == "year" {
		if !a.Admin {
			return ErrGradeForbidden
		}
		return nil
	}
	if a.Admin || !a.GuruID.Valid {
		return ErrGradeForbidden
	}
	class, _ := settingsRecoveryID(r.Args[0])
	period, _ := settingsRecoveryID(r.Args[1])
	var allowed bool
	err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM penugasan_wali w WHERE w.guru_id=? AND w.periode_id=? AND w.rombel_id=? AND (SELECT COUNT(*) FROM penugasan_wali x WHERE x.guru_id=w.guru_id AND x.periode_id=w.periode_id)=1)`, a.GuruID, period, class).Scan(&allowed)
	if err != nil {
		return err
	}
	if !allowed {
		return ErrGradeForbidden
	}
	return nil
}
func finalSettingsRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses pengaturan tidak valid.")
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
	return (kind == "pengaturan_raport.simpan" || kind == "pengaturan_wali.simpan" || kind == "tahun_ajaran.aktif" || kind == "pengaturan.dibatalkan") && json.Valid(raw), nil
}
func ReserveSettingsRecovery(ctx context.Context, db *sql.DB, id uint64, r SettingsRecovery) error {
	if err := validateSettingsRecovery(r); err != nil {
		return err
	}
	r.AccountID = strconv.FormatUint(id, 10)
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if len(raw) > 4<<20 {
		return studentInputError("Isi pemulihan pengaturan melebihi batas 4 MiB.")
	}
	digest := sha256.Sum256(raw)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	a, err := settingsRecoveryAccount(ctx, tx, id)
	if err != nil {
		return err
	}
	if err = authorizeSettingsRecovery(ctx, tx, a, r); err != nil {
		return err
	}
	var key string
	var hash []byte
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_pengaturan WHERE akun_id=? FOR UPDATE`, id).Scan(&key, &hash)
	if err == nil {
		if key != r.Key {
			return ErrSettingsRecoveryBusy
		}
		if !equalOperationHash(hash, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalSettingsRecovery(ctx, tx, id, r.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrSettingsRecoveryFinal
	}
	count := (len(raw) + 32767) / 32768
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_pengaturan(akun_id,kunci,hash_isi,ukuran,jumlah_bagian) VALUES(?,?,?,?,?)`, id, r.Key, digest[:], len(raw), count); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		end := (i + 1) * 32768
		if end > len(raw) {
			end = len(raw)
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO bagian_pemulihan_pengaturan(akun_id,urutan,isi) VALUES(?,?,?)`, id, i, raw[i*32768:end]); err != nil {
			return err
		}
	}
	return tx.Commit()
}
func ReadSettingsRecovery(ctx context.Context, db *sql.DB, id uint64, localKey string) (*SettingsRecovery, bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	a, err := settingsRecoveryAccount(ctx, tx, id)
	if err != nil {
		return nil, false, err
	}
	final, err := finalSettingsRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key string
	var hash []byte
	var size, count int
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi,ukuran,jumlah_bagian FROM pemulihan_pengaturan WHERE akun_id=?`, id).Scan(&key, &hash, &size, &count)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	if size < 1 || size > 4<<20 || count != (size+32767)/32768 {
		return nil, false, errors.New("ukuran pemulihan pengaturan tidak valid")
	}
	parts, err := tx.QueryContext(ctx, `SELECT urutan,isi FROM bagian_pemulihan_pengaturan WHERE akun_id=? ORDER BY urutan`, id)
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
			return nil, false, errors.New("bagian pemulihan pengaturan tidak valid")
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
		return nil, false, errors.New("isi pemulihan pengaturan tidak lengkap")
	}
	var record SettingsRecovery
	if json.Unmarshal(raw, &record) != nil || record.Key != key || record.AccountID != strconv.FormatUint(id, 10) {
		return nil, false, errors.New("catatan pemulihan pengaturan tidak valid")
	}
	if err = validateSettingsRecovery(record); err != nil {
		return nil, false, err
	}
	if err = authorizeSettingsRecovery(ctx, tx, a, record); errors.Is(err, ErrGradeForbidden) {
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
func FinishSettingsRecovery(ctx context.Context, db *sql.DB, id uint64, key string) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err = settingsRecoveryAccount(ctx, tx, id); err != nil {
		return err
	}
	final, err := finalSettingsRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrSettingsRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_pengaturan WHERE akun_id=? AND kunci=?`, id, key); err != nil {
		return err
	}
	return tx.Commit()
}
