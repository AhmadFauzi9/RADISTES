package services

import (
	"context"
	"database/sql"
	"fmt"
)

// TeacherMergePair is an explicit, owner-reviewed identity correction, never a name guess.
type TeacherMergePair struct {
	SourceID, TargetID     uint64
	SourceName, TargetName string
	ExpectedAssignments    int
}

// MergeTeacherIdentities keeps the target account and all assignment IDs. The
// source account is disabled and its identity archived, retaining historical references.
// A durable backup callback must succeed before the transaction can change data.
func MergeTeacherIdentities(ctx context.Context, db *sql.DB, pairs []TeacherMergePair, backup func(map[string][]map[string]any) error) error {
	if len(pairs) == 0 || backup == nil {
		return fmt.Errorf("pasangan dan cadangan wajib tersedia")
	}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
	if err != nil {
		return err
	}
	defer tx.Rollback()
	type accounts struct{ source, target uint64 }
	accountIDs := make([]accounts, len(pairs))
	snapshot := map[string][]map[string]any{}
	seen := map[uint64]bool{}
	for index, pair := range pairs {
		if pair.SourceID == 0 || pair.TargetID == 0 || seen[pair.SourceID] || seen[pair.TargetID] || pair.SourceID == pair.TargetID {
			return fmt.Errorf("pasangan guru tidak valid")
		}
		seen[pair.SourceID] = true
		seen[pair.TargetID] = true
		for _, item := range []struct {
			id   uint64
			name string
		}{{pair.SourceID, pair.SourceName}, {pair.TargetID, pair.TargetName}} {
			var name string
			if err = tx.QueryRowContext(ctx, "SELECT nama FROM guru WHERE id=? FOR UPDATE", item.id).Scan(&name); err != nil || name != item.name {
				return fmt.Errorf("identitas guru %d berubah: %v", item.id, err)
			}
		}
		var sourceCount, targetCount int
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=?", pair.SourceID).Scan(&sourceCount); err != nil {
			return err
		}
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM penugasan_guru_mapel WHERE guru_id=? AND aktif=TRUE", pair.TargetID).Scan(&targetCount); err != nil {
			return err
		}
		if sourceCount != 0 || targetCount != pair.ExpectedAssignments {
			return fmt.Errorf("jumlah penugasan guru berubah; periksa ulang")
		}
		for _, item := range []struct {
			id      uint64
			account *uint64
		}{{pair.SourceID, &accountIDs[index].source}, {pair.TargetID, &accountIDs[index].target}} {
			var admin, active bool
			if err = tx.QueryRowContext(ctx, "SELECT id,is_admin,aktif FROM akun WHERE guru_id=? FOR UPDATE", item.id).Scan(item.account, &admin, &active); err != nil || admin || !active {
				return fmt.Errorf("akun guru tidak sesuai untuk penggabungan: %v", err)
			}
		}
		for _, table := range []string{"guru", "akun", "kontak_guru", "penugasan_wali", "penugasan_guru_mapel", "pengaturan_raport_wali", "pengaturan_wali_permanen", "pengaturan_wali_permanen_bagian"} {
			column := "guru_id"
			if table == "guru" {
				column = "id"
			}
			if err = captureTeacherMergeRows(ctx, tx, snapshot, table, column, pair.SourceID, pair.TargetID); err != nil {
				return err
			}
		}
		for _, table := range []string{"sesi", "foto_akun"} {
			if err = captureTeacherMergeRows(ctx, tx, snapshot, table, "akun_id", accountIDs[index].source, accountIDs[index].target); err != nil {
				return err
			}
		}
	}
	if err = backup(snapshot); err != nil {
		return fmt.Errorf("cadangan gagal: %w", err)
	}
	for index, pair := range pairs {
		// Metadata with one row per teacher must not silently overwrite target data.
		for _, table := range []string{"kontak_guru", "pengaturan_wali_permanen"} {
			var source, target int
			if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+table+" WHERE guru_id=?", pair.SourceID).Scan(&source); err != nil {
				return err
			}
			if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+table+" WHERE guru_id=?", pair.TargetID).Scan(&target); err != nil {
				return err
			}
			if source > 0 && target > 0 {
				return fmt.Errorf("data %s pada kedua guru perlu diperiksa manual", table)
			}
		}
		// Copy the parent before moving signature chunks; its FK has no cascade.
		if _, err = tx.ExecContext(ctx, "INSERT INTO pengaturan_wali_permanen(guru_id,revisi,nipy) SELECT ?,revisi+1,nipy FROM pengaturan_wali_permanen WHERE guru_id=?", pair.TargetID, pair.SourceID); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "UPDATE pengaturan_wali_permanen_bagian SET guru_id=? WHERE guru_id=?", pair.TargetID, pair.SourceID); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM pengaturan_wali_permanen WHERE guru_id=?", pair.SourceID); err != nil {
			return err
		}
		for _, table := range []string{"kontak_guru", "penugasan_wali", "pengaturan_raport_wali"} {
			if _, err = tx.ExecContext(ctx, "UPDATE "+table+" SET guru_id=? WHERE guru_id=?", pair.TargetID, pair.SourceID); err != nil {
				return err
			}
		}
		var oldPhoto, newPhoto int
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM foto_akun WHERE akun_id=?", accountIDs[index].source).Scan(&oldPhoto); err != nil {
			return err
		}
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM foto_akun WHERE akun_id=?", accountIDs[index].target).Scan(&newPhoto); err != nil {
			return err
		}
		if oldPhoto > 0 && newPhoto == 0 {
			if _, err = tx.ExecContext(ctx, "UPDATE foto_akun SET akun_id=? WHERE akun_id=?", accountIDs[index].target, accountIDs[index].source); err != nil {
				return err
			}
		}
		if _, err = tx.ExecContext(ctx, "DELETE FROM sesi WHERE akun_id=?", accountIDs[index].source); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "UPDATE akun SET aktif=FALSE WHERE id=? AND is_admin=FALSE", accountIDs[index].source); err != nil {
			return err
		}
		if _, err = tx.ExecContext(ctx, "INSERT INTO penggabungan_identitas_guru(guru_asal_id,guru_tujuan_id) VALUES (?,?)", pair.SourceID, pair.TargetID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func captureTeacherMergeRows(ctx context.Context, tx *sql.Tx, snapshot map[string][]map[string]any, table, column string, source, target uint64) error {
	rows, err := tx.QueryContext(ctx, "SELECT * FROM "+table+" WHERE "+column+" IN (?,?) FOR UPDATE", source, target)
	if err != nil {
		return err
	}
	defer rows.Close()
	columns, err := rows.Columns()
	if err != nil {
		return err
	}
	for rows.Next() {
		values := make([]any, len(columns))
		refs := make([]any, len(columns))
		for i := range values {
			refs[i] = &values[i]
		}
		if err = rows.Scan(refs...); err != nil {
			return err
		}
		record := map[string]any{}
		for i, name := range columns {
			record[name] = values[i]
		}
		snapshot[table] = append(snapshot[table], record)
	}
	return rows.Err()
}
