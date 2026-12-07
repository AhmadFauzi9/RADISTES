package services

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"unicode/utf8"
)

// SubjectCatalogItem retains the existing stable frontend ID as the subject key.
type SubjectCatalogItem struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Code     string `json:"code"`
	ParentID string `json:"parentId"`
	Active   bool   `json:"active"`
}

type SubjectCatalog struct {
	Initialized bool                 `json:"initialized"`
	Revision    uint64               `json:"revision"`
	Items       []SubjectCatalogItem `json:"items"`
}

func ReadSubjectCatalog(ctx context.Context, db *sql.DB) (SubjectCatalog, error) {
	result := SubjectCatalog{Items: []SubjectCatalogItem{}}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	if err = tx.QueryRowContext(ctx, `SELECT terinisialisasi,revisi FROM status_master_mata_pelajaran WHERE id=1`).Scan(&result.Initialized, &result.Revision); err != nil {
		return result, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT id,nama,kode,COALESCE(induk_id,''),aktif FROM master_mata_pelajaran WHERE dihapus=FALSE ORDER BY urutan,id`)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var item SubjectCatalogItem
		if err = rows.Scan(&item.ID, &item.Name, &item.Code, &item.ParentID, &item.Active); err != nil {
			rows.Close()
			return result, err
		}
		result.Items = append(result.Items, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	return result, tx.Commit()
}

func SaveSubjectCatalog(ctx context.Context, db *sql.DB, items []SubjectCatalogItem, revision uint64) (uint64, error) {
	if err := ValidateSubjectCatalog(items); err != nil {
		return 0, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	var actual uint64
	if err = tx.QueryRowContext(ctx, `SELECT revisi FROM status_master_mata_pelajaran WHERE id=1 FOR UPDATE`).Scan(&actual); err != nil {
		return 0, err
	}
	if actual != revision {
		return 0, studentInputError("Katalog telah berubah di sesi lain. Muat ulang sebelum menyimpan.")
	}
	if actual == 0 {
		ids := make(map[string]bool, len(items))
		for _, item := range items {
			ids[item.ID] = true
		}
		rows, queryErr := tx.QueryContext(ctx, `SELECT mapel_kode FROM penugasan_guru_mapel UNION SELECT mapel_kode FROM nilai_leger`)
		if queryErr != nil {
			return 0, queryErr
		}
		for rows.Next() {
			var code string
			if queryErr = rows.Scan(&code); queryErr != nil {
				rows.Close()
				return 0, queryErr
			}
			if !ids[code] {
				rows.Close()
				return 0, studentInputError("Katalog browser belum memuat mapel yang telah digunakan (" + code + "). Gunakan browser Admin yang memuat mapel tersebut sebelum menyiapkan master.")
			}
		}
		queryErr = rows.Err()
		rows.Close()
		if queryErr != nil {
			return 0, queryErr
		}
	}
	if _, err = tx.ExecContext(ctx, `UPDATE master_mata_pelajaran SET dihapus=TRUE,induk_id=NULL`); err != nil {
		return 0, err
	}
	for i, item := range items {
		if _, err = tx.ExecContext(ctx, `INSERT INTO master_mata_pelajaran (id,nama,kode,induk_id,aktif,urutan,dihapus) VALUES (?,?,?,NULL,?,?,FALSE) ON DUPLICATE KEY UPDATE nama=VALUES(nama),kode=VALUES(kode),aktif=VALUES(aktif),urutan=VALUES(urutan),dihapus=FALSE`, item.ID, strings.TrimSpace(item.Name), strings.ToUpper(strings.TrimSpace(item.Code)), item.Active, i); err != nil {
			return 0, err
		}
	}
	for _, item := range items {
		if item.ParentID != "" {
			if _, err = tx.ExecContext(ctx, `UPDATE master_mata_pelajaran SET induk_id=? WHERE id=?`, item.ParentID, item.ID); err != nil {
				return 0, err
			}
		}
	}
	actual++
	if _, err = tx.ExecContext(ctx, `UPDATE status_master_mata_pelajaran SET revisi=?,terinisialisasi=TRUE WHERE id=1`, actual); err != nil {
		return 0, err
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return actual, nil
}

func requireActiveSubject(ctx context.Context, tx *sql.Tx, id string) error {
	var initialized bool
	if err := tx.QueryRowContext(ctx, `SELECT terinisialisasi FROM status_master_mata_pelajaran WHERE id=1 FOR UPDATE`).Scan(&initialized); err != nil {
		return err
	}
	if !initialized {
		return studentInputError("Master mata pelajaran belum disiapkan oleh Admin.")
	}
	var active bool
	err := tx.QueryRowContext(ctx, `SELECT aktif AND NOT dihapus FROM master_mata_pelajaran WHERE id=? FOR UPDATE`, id).Scan(&active)
	if err == sql.ErrNoRows || (err == nil && !active) {
		return studentInputError("Mata pelajaran tidak tersedia atau tidak aktif pada master.")
	}
	return err
}

// ValidateSubjectCatalog validates the complete replacement before any write.
func ValidateSubjectCatalog(items []SubjectCatalogItem) error {
	if len(items) > 500 {
		return studentInputError("Jumlah mata pelajaran tidak boleh lebih dari 500.")
	}
	ids := make(map[string]SubjectCatalogItem, len(items))
	codes := make(map[string]bool, len(items))
	for i, item := range items {
		code := strings.ToUpper(strings.TrimSpace(item.Code))
		if !mapelKeyPattern.MatchString(item.ID) || item.ID != strings.TrimSpace(item.ID) || strings.TrimSpace(item.Name) == "" || utf8.RuneCountInString(item.Name) > 160 || code == "" || utf8.RuneCountInString(code) > 32 {
			return studentInputError(fmt.Sprintf("Mata pelajaran baris %d tidak valid.", i+1))
		}
		if _, exists := ids[item.ID]; exists || codes[code] {
			return studentInputError("ID dan kode mata pelajaran tidak boleh duplikat.")
		}
		ids[item.ID], codes[code] = item, true
	}
	for _, item := range items {
		if item.ParentID == "" {
			continue
		}
		parent, exists := ids[item.ParentID]
		if !exists || parent.ID == item.ID || parent.ParentID != "" {
			return studentInputError("Induk mata pelajaran tidak valid.")
		}
		if parent.Active && item.Active {
			return studentInputError("Induk dan submapel tidak dapat aktif bersamaan.")
		}
	}
	return nil
}
