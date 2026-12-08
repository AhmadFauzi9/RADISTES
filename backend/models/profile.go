package models

import (
	"context"
	"database/sql"
)

func UpdateAccountProfile(ctx context.Context, db *sql.DB, id uint64, name, username *string) error {
	// Keep the original username as the key for assignments and local drafts.
	_, err := db.ExecContext(ctx, `UPDATE akun
		SET username_awal = COALESCE(username_awal, CASE WHEN ? IS NOT NULL THEN username END),
			nama = COALESCE(?, nama), username = COALESCE(?, username)
		WHERE id = ? AND aktif = TRUE`, username, name, username, id)
	return err
}

func HasAccountPhoto(ctx context.Context, db *sql.DB, id uint64) (bool, error) {
	var exists bool
	err := db.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM foto_akun WHERE akun_id = ?)", id).Scan(&exists)
	return exists, err
}

func AccountPhoto(ctx context.Context, db *sql.DB, id uint64) (string, []byte, error) {
	var mediaType string
	var data []byte
	err := db.QueryRowContext(ctx, "SELECT tipe_media, isi FROM foto_akun WHERE akun_id = ?", id).Scan(&mediaType, &data)
	return mediaType, data, err
}

func SaveAccountPhoto(ctx context.Context, db *sql.DB, id uint64, mediaType string, data []byte) error {
	_, err := db.ExecContext(ctx, `INSERT INTO foto_akun (akun_id, tipe_media, isi) VALUES (?, ?, ?)
		ON DUPLICATE KEY UPDATE tipe_media = VALUES(tipe_media), isi = VALUES(isi)`, id, mediaType, data)
	return err
}

func DeleteAccountPhoto(ctx context.Context, db *sql.DB, id uint64) error {
	_, err := db.ExecContext(ctx, "DELETE FROM foto_akun WHERE akun_id = ?", id)
	return err
}

func AccountPassword(ctx context.Context, db *sql.DB, id uint64) (salt, hash []byte, err error) {
	err = db.QueryRowContext(ctx, "SELECT salt, password_hash FROM akun WHERE id = ? AND aktif = TRUE", id).Scan(&salt, &hash)
	return salt, hash, err
}

func UpdateAccountPassword(ctx context.Context, db *sql.DB, id uint64, session [32]byte, oldHash, salt, hash, encrypted []byte) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	result, err := tx.ExecContext(ctx, `UPDATE akun SET salt = ?, password_hash = ?, password_sementara_sampai = NULL, password_guru_terenkripsi = ?
		WHERE id = ? AND aktif = TRUE AND password_hash = ? AND EXISTS (
			SELECT 1 FROM sesi WHERE akun_id = ? AND token_hash = ? AND expires_at > UTC_TIMESTAMP()
		)`, salt, hash, encrypted, id, oldHash, id, session[:])
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		return sql.ErrNoRows
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM sesi WHERE akun_id = ? AND token_hash <> ?", id, session[:]); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO aktivitas_akun_admin (akun_id,aktivitas,waktu) SELECT id,'ubah_sandi',UTC_TIMESTAMP(6) FROM akun WHERE id=? AND is_admin=TRUE`, id); err != nil {
		return err
	}
	return tx.Commit()
}
