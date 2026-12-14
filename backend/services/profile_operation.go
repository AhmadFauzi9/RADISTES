package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/json"
	"errors"

	"radister/backend/helper"
)

func profileOperation(account uint64, key, kind string, payload any) (IdempotentOperation, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return IdempotentOperation{}, err
	}
	if kind == "profil.password" {
		raw, err = helper.ProfileRequestFingerprint(raw)
		if err != nil {
			return IdempotentOperation{}, err
		}
	}
	op := IdempotentOperation{AccountID: account, Key: key, Kind: kind, Payload: raw}
	if op.validate() != nil {
		return op, studentInputError("Identitas proses profil tidak valid.")
	}
	return op, nil
}

// The account/session and operation row are checked within the same transaction
// as the mutation. Replaying a password change does not repeat session revocation.
func applyProfileOperation(ctx context.Context, db *sql.DB, session [32]byte, op IdempotentOperation, change func(*sql.Tx) error) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var active bool
	if err = tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=? FOR UPDATE`, op.AccountID).Scan(&active); err != nil {
		return err
	}
	var valid bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sesi WHERE akun_id=? AND token_hash=? AND expires_at>UTC_TIMESTAMP())`, op.AccountID, session[:]).Scan(&valid); err != nil {
		return err
	}
	if !active || !valid {
		return ErrInvalidCredentials
	}
	_, replay, err := BeginIdempotentOperation(ctx, tx, op)
	if err != nil {
		return err
	}
	if replay {
		return tx.Commit()
	}
	if err = change(tx); err != nil {
		return err
	}
	if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"ok":true}`)); err != nil {
		return err
	}
	return tx.Commit()
}

func SaveProfileIdentityOnce(ctx context.Context, db *sql.DB, account uint64, session [32]byte, key string, name, username *string) error {
	op, err := profileOperation(account, key, "profil.identitas", []*string{name, username})
	if err != nil {
		return err
	}
	return applyProfileOperation(ctx, db, session, op, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `UPDATE akun SET username_awal=COALESCE(username_awal,CASE WHEN ? IS NOT NULL THEN username END),nama=COALESCE(?,nama),username=COALESCE(?,username) WHERE id=?`, username, name, username, account)
		return err
	})
}
func SaveProfilePhotoOnce(ctx context.Context, db *sql.DB, account uint64, session [32]byte, key, media string, data []byte) error {
	hash := sha256.Sum256(data)
	op, err := profileOperation(account, key, "profil.foto", struct {
		Media string
		Hash  [32]byte
	}{media, hash})
	if err != nil {
		return err
	}
	return applyProfileOperation(ctx, db, session, op, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO foto_akun(akun_id,tipe_media,isi) VALUES(?,?,?) ON DUPLICATE KEY UPDATE tipe_media=VALUES(tipe_media),isi=VALUES(isi)`, account, media, data)
		return err
	})
}
func DeleteProfilePhotoOnce(ctx context.Context, db *sql.DB, account uint64, session [32]byte, key string) error {
	op, err := profileOperation(account, key, "profil.hapus_foto", true)
	if err != nil {
		return err
	}
	return applyProfileOperation(ctx, db, session, op, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `DELETE FROM foto_akun WHERE akun_id=?`, account)
		return err
	})
}
func ChangeProfilePasswordOnce(ctx context.Context, db *sql.DB, account uint64, session [32]byte, key, current, next string) error {
	if current == "" || len(current) > 1024 {
		return ErrInvalidCredentials
	}
	if err := ValidateNewPassword(next); err != nil {
		return err
	}
	// Bind replay to the originating session as well as both entered passwords.
	// Only a keyed fingerprint reaches the generic operation recorder.
	op, err := profileOperation(account, key, "profil.password", struct {
		Session       [32]byte
		Current, Next string
	}{session, current, next})
	if err != nil {
		return err
	}
	return applyProfileOperation(ctx, db, session, op, func(tx *sql.Tx) error {
		var salt, expected []byte
		var code string
		if err := tx.QueryRowContext(ctx, `SELECT a.salt,a.password_hash,COALESCE(CAST(g.id AS CHAR),'') FROM akun a LEFT JOIN guru g ON g.id=a.guru_id WHERE a.id=?`, account).Scan(&salt, &expected, &code); err != nil {
			return err
		}
		actual, err := PasswordHash(current, salt)
		if err != nil {
			return err
		}
		if subtle.ConstantTimeCompare(actual, expected) != 1 {
			return ErrInvalidCredentials
		}
		var newSalt [16]byte
		if _, err = rand.Read(newSalt[:]); err != nil {
			return err
		}
		newHash, err := PasswordHash(next, newSalt[:])
		if err != nil {
			return err
		}
		var encrypted []byte
		if code != "" {
			encrypted, err = helper.EncryptTeacherPassword(code, next)
			if err != nil {
				return err
			}
		}
		if _, err = tx.ExecContext(ctx, `UPDATE akun SET salt=?,password_hash=?,password_sementara_sampai=NULL,password_guru_terenkripsi=? WHERE id=?`, newSalt[:], newHash, encrypted, account); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, `DELETE FROM sesi WHERE akun_id=? AND token_hash<>?`, account, session[:]); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO aktivitas_akun_admin(akun_id,aktivitas,waktu) SELECT id,'ubah_sandi',UTC_TIMESTAMP(6) FROM akun WHERE id=? AND is_admin=TRUE`, account)
		return err
	})
}

func ReadProfileOperation(ctx context.Context, db *sql.DB, account uint64, key string) (map[string]any, error) {
	if !operationKeyPattern.MatchString(key) {
		return nil, studentInputError("Identitas proses profil tidak valid.")
	}
	var kind string
	var raw []byte
	err := db.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? AND jenis IN ('profil.identitas','profil.foto','profil.hapus_foto','profil.password','profil.dibatalkan')`, account, key).Scan(&kind, &raw)
	if err != nil {
		return nil, err
	}
	if !json.Valid(raw) {
		return nil, errors.New("Hasil proses belum tersedia")
	}
	status := "selesai"
	if kind == "profil.dibatalkan" {
		status = "dibatalkan"
	}
	return map[string]any{"status": status, "jenis": kind}, nil
}

func CloseProfileOperation(ctx context.Context, db *sql.DB, account uint64, session [32]byte, key string) (map[string]any, error) {
	op, err := profileOperation(account, key, "profil.dibatalkan", true)
	if err != nil {
		return nil, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	// Same account-first ordering as mutations; never cancel a committed change.
	var active bool
	err = tx.QueryRowContext(ctx, `SELECT aktif FROM akun WHERE id=? FOR UPDATE`, account).Scan(&active)
	if err != nil {
		return nil, err
	}
	var valid bool
	if err = tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sesi WHERE akun_id=? AND token_hash=? AND expires_at>UTC_TIMESTAMP())`, account, session[:]).Scan(&valid); err != nil {
		return nil, err
	}
	if !active || !valid {
		return nil, ErrInvalidCredentials
	}
	hash := sha256.Sum256(op.Payload)
	if _, err = tx.ExecContext(ctx, `INSERT INTO operasi_idempoten(akun_id,kunci,jenis,hash_permintaan,dibuat_pada) VALUES(?,?,?,?,UTC_TIMESTAMP(6)) ON DUPLICATE KEY UPDATE kunci=kunci`, account, key, op.Kind, hash[:]); err != nil {
		return nil, err
	}
	var kind string
	var raw []byte
	if err = tx.QueryRowContext(ctx, `SELECT jenis,hasil_json FROM operasi_idempoten WHERE akun_id=? AND kunci=? FOR UPDATE`, account, key).Scan(&kind, &raw); err != nil {
		return nil, err
	}
	if kind == op.Kind && raw == nil {
		if err = CompleteIdempotentOperation(ctx, tx, op, json.RawMessage(`{"dibatalkan":true}`)); err != nil {
			return nil, err
		}
	} else if kind != "profil.identitas" && kind != "profil.foto" && kind != "profil.hapus_foto" && kind != "profil.password" && kind != op.Kind {
		return nil, ErrOperationMismatch
	}
	if kind != op.Kind && !json.Valid(raw) {
		return nil, errors.New("Hasil proses belum tersedia")
	}
	if err = tx.Commit(); err != nil {
		return nil, err
	}
	return ReadProfileOperation(ctx, db, account, key)
}
