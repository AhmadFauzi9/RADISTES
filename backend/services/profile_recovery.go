package services

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"unicode/utf8"
)

var ErrProfileRecoveryBusy = errors.New("Masih ada proses Profil pada akun ini. Periksa proses tersebut terlebih dahulu.")
var ErrProfileRecoveryUnfinished = errors.New("Hasil proses Profil belum pasti. Periksa atau tutup proses terlebih dahulu.")
var ErrProfileRecoveryFinal = errors.New("Proses Profil sudah selesai atau ditutup. Catatan lama tidak dibuka kembali.")

type ProfileRecovery struct {
	AccountID string            `json:"accountId"`
	Key       string            `json:"key"`
	Kind      string            `json:"kind"`
	Args      []json.RawMessage `json:"args"`
}
type profileRecoveryPhoto struct {
	Type string `json:"type"`
	Data []byte `json:"data"`
}

func validateProfileRecovery(r ProfileRecovery) error {
	invalid := studentInputError("Isi pemulihan Profil tidak valid.")
	if !operationKeyPattern.MatchString(r.Key) {
		return invalid
	}
	switch r.Kind {
	case "password", "hapus_foto":
		if len(r.Args) != 0 {
			return invalid
		}
	case "identitas":
		if len(r.Args) != 1 {
			return invalid
		}
		var identity struct {
			Name     *string `json:"nama"`
			Username *string `json:"username"`
		}
		d := json.NewDecoder(bytes.NewReader(r.Args[0]))
		d.DisallowUnknownFields()
		if d.Decode(&identity) != nil || (identity.Name == nil && identity.Username == nil) {
			return invalid
		}
		if identity.Name != nil && (strings.TrimSpace(*identity.Name) == "" || utf8.RuneCountInString(*identity.Name) > 160) {
			return invalid
		}
		if identity.Username != nil {
			if _, valid := NormalizeUsername(*identity.Username); !valid {
				return invalid
			}
		}
	case "foto":
		if len(r.Args) != 1 {
			return invalid
		}
		var photo profileRecoveryPhoto
		d := json.NewDecoder(bytes.NewReader(r.Args[0]))
		d.DisallowUnknownFields()
		if d.Decode(&photo) != nil {
			return invalid
		}
		// Reuse image format/size checks; the photo mutation still performs its
		// existing image-decoding validation before storing the actual account photo.
		var encoded struct {
			Type string `json:"type"`
			Data string `json:"data"`
		}
		if json.Unmarshal(r.Args[0], &encoded) != nil {
			return invalid
		}
		if err := ValidateReportImage("data:" + photo.Type + ";base64," + encoded.Data); err != nil {
			return err
		}
	default:
		return invalid
	}
	return nil
}
func profileRecoveryAccount(ctx context.Context, tx *sql.Tx, id uint64, session [32]byte) error {
	var active, valid bool
	err := tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=? FOR UPDATE`, id).Scan(&active)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrInvalidCredentials
	}
	if err != nil {
		return err
	}
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sesi WHERE akun_id=? AND token_hash=? AND expires_at>UTC_TIMESTAMP())`, id, session[:]).Scan(&valid); err != nil {
		return err
	}
	if !active || !valid {
		return ErrInvalidCredentials
	}
	return nil
}

// A profile recovery belongs only to the authenticated account, independently
// of role. Session validity is checked under the account lock by the caller.
func authorizeProfileRecovery(ctx context.Context, tx *sql.Tx, id uint64, r ProfileRecovery) error {
	if id == 0 || r.AccountID != strconv.FormatUint(id, 10) {
		return ErrInvalidCredentials
	}
	var active bool
	if err := tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=?`, id).Scan(&active); err != nil {
		return err
	}
	if !active {
		return ErrInvalidCredentials
	}
	return nil
}
func finalProfileRecovery(ctx context.Context, tx *sql.Tx, id uint64, key string) (bool, error) {
	if key == "" {
		return false, nil
	}
	if !operationKeyPattern.MatchString(key) {
		return false, studentInputError("Identitas proses Profil tidak valid.")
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
	return (kind == "profil.identitas" || kind == "profil.foto" || kind == "profil.hapus_foto" || kind == "profil.password" || kind == "profil.dibatalkan") && json.Valid(raw), nil
}
func ReserveProfileRecovery(ctx context.Context, db *sql.DB, id uint64, session [32]byte, r ProfileRecovery) error {
	if err := validateProfileRecovery(r); err != nil {
		return err
	}
	r.AccountID = strconv.FormatUint(id, 10)
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if len(raw) > 4<<20 {
		return studentInputError("Isi pemulihan profil melebihi batas 4 MiB.")
	}
	digest := sha256.Sum256(raw)
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	err = profileRecoveryAccount(ctx, tx, id, session)
	if err != nil {
		return err
	}
	if err = authorizeProfileRecovery(ctx, tx, id, r); err != nil {
		return err
	}
	var key string
	var hash []byte
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi FROM pemulihan_profil WHERE akun_id=? FOR UPDATE`, id).Scan(&key, &hash)
	if err == nil {
		if key != r.Key {
			return ErrProfileRecoveryBusy
		}
		if !equalOperationHash(hash, digest) {
			return ErrOperationMismatch
		}
		return tx.Commit()
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	final, err := finalProfileRecovery(ctx, tx, id, r.Key)
	if err != nil {
		return err
	}
	if final {
		return ErrProfileRecoveryFinal
	}
	count := (len(raw) + 32767) / 32768
	if _, err = tx.ExecContext(ctx, `INSERT INTO pemulihan_profil(akun_id,kunci,hash_isi,ukuran,jumlah_bagian) VALUES(?,?,?,?,?)`, id, r.Key, digest[:], len(raw), count); err != nil {
		return err
	}
	for i := 0; i < count; i++ {
		end := (i + 1) * 32768
		if end > len(raw) {
			end = len(raw)
		}
		if _, err = tx.ExecContext(ctx, `INSERT INTO bagian_pemulihan_profil(akun_id,urutan,isi) VALUES(?,?,?)`, id, i, raw[i*32768:end]); err != nil {
			return err
		}
	}
	return tx.Commit()
}
func ReadProfileRecovery(ctx context.Context, db *sql.DB, id uint64, session [32]byte, localKey string) (*ProfileRecovery, bool, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, false, err
	}
	defer tx.Rollback()
	err = profileRecoveryAccount(ctx, tx, id, session)
	if err != nil {
		return nil, false, err
	}
	final, err := finalProfileRecovery(ctx, tx, id, localKey)
	if err != nil {
		return nil, false, err
	}
	var key string
	var hash []byte
	var size, count int
	err = tx.QueryRowContext(ctx, `SELECT kunci,hash_isi,ukuran,jumlah_bagian FROM pemulihan_profil WHERE akun_id=?`, id).Scan(&key, &hash, &size, &count)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, final, tx.Commit()
	}
	if err != nil {
		return nil, false, err
	}
	if size < 1 || size > 4<<20 || count != (size+32767)/32768 {
		return nil, false, errors.New("ukuran pemulihan profil tidak valid")
	}
	parts, err := tx.QueryContext(ctx, `SELECT urutan,isi FROM bagian_pemulihan_profil WHERE akun_id=? ORDER BY urutan`, id)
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
			return nil, false, errors.New("bagian pemulihan profil tidak valid")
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
		return nil, false, errors.New("isi pemulihan profil tidak lengkap")
	}
	var record ProfileRecovery
	if json.Unmarshal(raw, &record) != nil || record.Key != key || record.AccountID != strconv.FormatUint(id, 10) {
		return nil, false, errors.New("catatan pemulihan profil tidak valid")
	}
	if err = validateProfileRecovery(record); err != nil {
		return nil, false, err
	}
	if err = tx.Commit(); err != nil {
		return nil, false, err
	}
	return &record, final, nil
}
func FinishProfileRecovery(ctx context.Context, db *sql.DB, id uint64, session [32]byte, key string) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err = profileRecoveryAccount(ctx, tx, id, session); err != nil {
		return err
	}
	final, err := finalProfileRecovery(ctx, tx, id, key)
	if err != nil {
		return err
	}
	if !final {
		return ErrProfileRecoveryUnfinished
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pemulihan_profil WHERE akun_id=? AND kunci=?`, id, key); err != nil {
		return err
	}
	return tx.Commit()
}
