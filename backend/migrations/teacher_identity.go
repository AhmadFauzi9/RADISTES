package migrations

import (
	"context"
	"database/sql"
	"fmt"
	"strconv"

	"radister/backend/helper"
)

// migrateTeacherIdentity preserves readable passwords before removing the
// legacy encryption context. The login hash and username are left intact.
// A retry after the credential transaction commits accepts the new context.
func migrateTeacherIdentity(ctx context.Context, conn *sql.Conn) error {
	var present bool
	if err := conn.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='guru' AND column_name='kode')`).Scan(&present); err != nil {
		return err
	}
	if !present {
		return nil
	}
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, `SELECT a.id,g.id,g.kode,a.password_guru_terenkripsi FROM akun a JOIN guru g ON g.id=a.guru_id WHERE a.password_guru_terenkripsi IS NOT NULL FOR UPDATE`)
	if err != nil {
		return err
	}
	type credential struct {
		account uint64
		data    []byte
	}
	var pending []credential
	for rows.Next() {
		var account, teacher uint64
		var oldCode string
		var encrypted []byte
		if err = rows.Scan(&account, &teacher, &oldCode, &encrypted); err != nil {
			rows.Close()
			return err
		}
		newCode := strconv.FormatUint(teacher, 10)
		if _, err = helper.DecryptTeacherPassword(newCode, encrypted); err == nil {
			continue
		}
		password, e := helper.DecryptTeacherPassword(oldCode, encrypted)
		if e != nil {
			rows.Close()
			return fmt.Errorf("migrasi identitas guru %d: sandi tersimpan tidak dapat dibuka, periksa kunci enkripsi: %w", teacher, e)
		}
		data, e := helper.EncryptTeacherPassword(newCode, password)
		if e != nil {
			rows.Close()
			return e
		}
		pending = append(pending, credential{account: account, data: data})
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	for _, item := range pending {
		if _, err = tx.ExecContext(ctx, `UPDATE akun SET password_guru_terenkripsi=? WHERE id=?`, item.data, item.account); err != nil {
			return err
		}
	}
	return tx.Commit()
}
