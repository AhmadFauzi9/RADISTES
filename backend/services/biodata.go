package services

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
	"unicode/utf8"

	"radister/backend/models"
)

type BiodataRow struct {
	Row     int            `json:"row_number"`
	NIS     string         `json:"nis"`
	Rombel  string         `json:"rombel"`
	Biodata models.Biodata `json:"biodata"`
}

type BiodataRowError struct {
	Row     int
	Message string
}

func (e *BiodataRowError) Error() string {
	return fmt.Sprintf("Baris %d: %s", e.Row, e.Message)
}

func NormalizeBiodata(fields models.Biodata, importing bool) (models.Biodata, error) {
	for _, input := range []struct {
		value **string
		label string
		limit int
	}{
		{&fields.TempatLahir, "Tempat lahir", 100},
		{&fields.NamaOrangTua, "Nama orang tua", 160},
		{&fields.TanggalLahir, "Tanggal lahir", 10},
	} {
		if *input.value == nil {
			continue
		}
		value := strings.TrimSpace(**input.value)
		if importing && value == "" {
			*input.value = nil
			continue
		}
		if utf8.RuneCountInString(value) > input.limit {
			return fields, fmt.Errorf("%s maksimal %d karakter.", input.label, input.limit)
		}
		*input.value = &value
	}
	if fields.TanggalLahir != nil && *fields.TanggalLahir != "" {
		date, err := time.Parse(time.DateOnly, *fields.TanggalLahir)
		if err != nil || date.Year() < 1000 || date.Format(time.DateOnly) != *fields.TanggalLahir {
			return fields, errors.New("Tanggal lahir tidak valid. Gunakan YYYY-MM-DD.")
		}
	}
	return fields, nil
}

func SaveBiodata(ctx context.Context, db *sql.DB, a models.Account, studentID, rombelID, periodeID uint64, fields models.Biodata) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := lockStudentIdentityScopes(ctx, tx, studentID, rombelID); err != nil {
		return err
	}
	if err := models.LockMembership(ctx, tx, a, studentID, rombelID, periodeID); err != nil {
		return err
	}
	if err := ensureLockedIdentityPresent(ctx, tx, studentID); err != nil {
		return err
	}
	if err := models.UpdateBiodata(ctx, tx, studentID, fields); err != nil {
		return err
	}
	if err := syncLockedStudentIdentity(ctx, tx, studentID); err != nil {
		return err
	}
	return tx.Commit()
}

func ImportBiodata(ctx context.Context, db *sql.DB, a models.Account, periodeID uint64, rows []BiodataRow) (int, error) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	count, err := importBiodataTx(ctx, tx, a, periodeID, rows)
	if err != nil {
		return 0, err
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return count, nil
}

func importBiodataTx(ctx context.Context, tx *sql.Tx, a models.Account, periodeID uint64, rows []BiodataRow) (int, error) {

	type update struct {
		studentID, rombelID uint64
		row                 BiodataRow
	}
	updates := make([]update, 0, len(rows))
	seen := make(map[uint64]bool, len(rows))
	for index, row := range rows {
		if row.Row <= 0 {
			row.Row = index + 1
		}
		fields, err := NormalizeBiodata(row.Biodata, true)
		if err != nil {
			return 0, &BiodataRowError{row.Row, err.Error()}
		}
		if fields.Empty() {
			continue
		}

		nis, rombel := strings.TrimSpace(row.NIS), strings.ToUpper(strings.TrimSpace(row.Rombel))
		if nis == "" || rombel == "" {
			return 0, &BiodataRowError{row.Row, "Isi NIS dan rombel siswa."}
		}
		studentID, rombelID, err := models.StudentByNIS(ctx, tx, periodeID, rombel, nis)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, &BiodataRowError{row.Row, "NIS dan rombel tidak cocok dengan Data Siswa."}
		}
		if err != nil {
			return 0, err
		}
		if seen[studentID] {
			return 0, &BiodataRowError{row.Row, "Biodata siswa tercatat lebih dari sekali."}
		}
		seen[studentID] = true
		row.Biodata = fields
		updates = append(updates, update{studentID, rombelID, row})
	}

	// Use a consistent write order when two imports touch the same students.
	sort.Slice(updates, func(i, j int) bool { return updates[i].studentID < updates[j].studentID })
	updated := 0
	for _, u := range updates {
		if err := lockStudentIdentityScopes(ctx, tx, u.studentID, u.rombelID); err != nil {
			var inputErr StudentInputError
			if errors.As(err, &inputErr) {
				return 0, &BiodataRowError{u.row.Row, inputErr.Error()}
			}
			return 0, err
		}
		err := models.LockMembership(ctx, tx, a, u.studentID, u.rombelID, periodeID)
		if errors.Is(err, sql.ErrNoRows) {
			return 0, &BiodataRowError{u.row.Row, "Keanggotaan rombel berubah. Periksa kembali Data Siswa."}
		}
		if err != nil {
			return 0, err
		}
		if err := ensureLockedIdentityPresent(ctx, tx, u.studentID); err != nil {
			var inputErr StudentInputError
			if errors.As(err, &inputErr) {
				return 0, &BiodataRowError{u.row.Row, inputErr.Error()}
			}
			return 0, err
		}
		fields := u.row.Biodata
		var identical bool
		if err := tx.QueryRowContext(ctx, `SELECT (? IS NULL OR BINARY tempat_lahir=BINARY ?) AND (? IS NULL OR COALESCE(DATE_FORMAT(tanggal_lahir,'%Y-%m-%d'),'')=?) AND (? IS NULL OR BINARY nama_orang_tua=BINARY ?) FROM siswa WHERE id=?`, fields.TempatLahir, fields.TempatLahir, fields.TanggalLahir, fields.TanggalLahir, fields.NamaOrangTua, fields.NamaOrangTua, u.studentID).Scan(&identical); err != nil {
			return 0, err
		}
		if identical {
			continue
		}
		if err := models.UpdateBiodata(ctx, tx, u.studentID, u.row.Biodata); err != nil {
			return 0, err
		}
		if err := syncLockedStudentIdentity(ctx, tx, u.studentID); err != nil {
			return 0, err
		}
		updated++
	}

	return updated, nil
}
