package services

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"
)

type ReportSettings struct {
	Revision uint64            `json:"revision"`
	Data     map[string]string `json:"data"`
}

var reportSettingFields = map[string]bool{"yayasan": true, "namaMadrasah": true, "nsm": true, "npsn": true, "alamatKop": true, "alamatLengkap": true, "judulRaport": true, "semester": true, "ujian": true, "tglRaport": true, "titimangsa": true, "kepalaMadrasah": true, "nipKepala": true, "nipyKepala": true, "deadlineSetor": true, "logoKop": true, "ttdKepala": true}

func validateReportSettings(data map[string]string) error {
	if data == nil {
		return studentInputError("Pengaturan tidak valid.")
	}
	for key, value := range data {
		if !reportSettingFields[key] {
			return studentInputError("Pengaturan tidak dikenal: " + key)
		}
		if key == "logoKop" || key == "ttdKepala" {
			if err := ValidateReportImage(value); err != nil {
				return err
			}
		} else if utf8.RuneCountInString(value) > 2000 {
			return studentInputError("Teks pengaturan terlalu panjang.")
		}
	}
	if semester := data["semester"]; semester != "" && semester != "GANJIL" && semester != "GENAP" {
		return studentInputError("Semester tidak valid.")
	}
	return nil
}

func ReadReportSettings(ctx context.Context, db *sql.DB) (ReportSettings, error) {
	result := ReportSettings{}
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	var raw sql.NullString
	err = tx.QueryRowContext(ctx, `SELECT revisi,data_json FROM pengaturan_raport WHERE id=1`).Scan(&result.Revision, &raw)
	if err != nil {
		return result, err
	}
	rows, err := tx.QueryContext(ctx, `SELECT data_bagian FROM pengaturan_raport_bagian WHERE pengaturan_id=1 ORDER BY urutan`)
	if err != nil {
		return result, err
	}
	var parts strings.Builder
	found := false
	for rows.Next() {
		var part string
		if err = rows.Scan(&part); err != nil {
			rows.Close()
			return result, err
		}
		found = true
		parts.WriteString(part)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	if found {
		err = json.Unmarshal([]byte(parts.String()), &result.Data)
	} else if raw.Valid {
		err = json.Unmarshal([]byte(raw.String), &result.Data)
	}
	if err != nil {
		return result, err
	}
	return result, tx.Commit()
}

func SaveReportSettings(ctx context.Context, db *sql.DB, data map[string]string, revision uint64) (uint64, error) {
	if err := validateReportSettings(data); err != nil {
		return 0, err
	}
	encoded, err := json.Marshal(data)
	if err != nil {
		return 0, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(ctx, `UPDATE pengaturan_raport SET data_json='{}',revisi=revisi+1 WHERE id=1 AND revisi=?`, revision)
	if err != nil {
		return 0, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return 0, err
	}
	if n == 0 {
		return 0, studentInputError("Pengaturan telah berubah di sesi lain. Muat ulang sebelum menyimpan.")
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pengaturan_raport_bagian WHERE pengaturan_id=1`); err != nil {
		return 0, err
	}
	for i, part := range splitReportText(string(encoded)) {
		if _, err = tx.ExecContext(ctx, `INSERT INTO pengaturan_raport_bagian (pengaturan_id,urutan,data_bagian) VALUES (1,?,?)`, i, part); err != nil {
			return 0, err
		}
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return revision + 1, nil
}

// Keep every database parameter small enough for installations with a 1 MiB
// max_allowed_packet. Chunks split only between UTF-8 code points.
func splitReportText(value string) []string {
	const limit = 32 * 1024
	var parts []string
	for len(value) > limit {
		end := limit
		for end > 0 && !utf8.RuneStart(value[end]) {
			end--
		}
		parts = append(parts, value[:end])
		value = value[end:]
	}
	if value != "" {
		parts = append(parts, value)
	}
	return parts
}

type WaliReportSettings struct {
	ClassID    uint64 `json:"rombel_id"`
	ClassCode  string `json:"rombel"`
	Owner      string `json:"owner"`
	Revision   uint64 `json:"revision"`
	NIPY       string `json:"nipy"`
	Signature  string `json:"signature"`
	LegacySafe bool   `json:"legacy_safe"`
	teacherID  uint64
}

func ReadWaliReportSettings(ctx context.Context, db *sql.DB, period uint64, admin bool, teacher sql.NullInt64) ([]WaliReportSettings, error) {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true, Isolation: sql.LevelRepeatableRead})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	rows, err := tx.QueryContext(ctx, `SELECT w.rombel_id,r.kode,g.nama,COALESCE(s.revisi,0),COALESCE(s.nipy,''),COALESCE(s.tanda_tangan,''),(SELECT COUNT(*) FROM guru other WHERE LOWER(TRIM(other.nama))=LOWER(TRIM(g.nama)))=1,w.guru_id FROM penugasan_wali w JOIN rombel r ON r.id=w.rombel_id JOIN guru g ON g.id=w.guru_id LEFT JOIN pengaturan_raport_wali s ON s.periode_id=w.periode_id AND s.rombel_id=w.rombel_id AND s.guru_id=w.guru_id WHERE w.periode_id=? AND (? OR w.guru_id=?)`, period, admin, teacher)
	if err != nil {
		return nil, err
	}
	items := []WaliReportSettings{}
	for rows.Next() {
		var item WaliReportSettings
		if err = rows.Scan(&item.ClassID, &item.ClassCode, &item.Owner, &item.Revision, &item.NIPY, &item.Signature, &item.LegacySafe, &item.teacherID); err != nil {
			rows.Close()
			return nil, err
		}
		items = append(items, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	for i := range items {
		parts, err := tx.QueryContext(ctx, `SELECT data_bagian FROM pengaturan_raport_wali_bagian WHERE periode_id=? AND rombel_id=? AND guru_id=? ORDER BY urutan`, period, items[i].ClassID, items[i].teacherID)
		if err != nil {
			return nil, err
		}
		var value strings.Builder
		found := false
		for parts.Next() {
			var part string
			if err = parts.Scan(&part); err != nil {
				parts.Close()
				return nil, err
			}
			found = true
			value.WriteString(part)
		}
		err = parts.Err()
		parts.Close()
		if err != nil {
			return nil, err
		}
		if found {
			items[i].Signature = value.String()
		}
	}
	return items, tx.Commit()
}

func SaveWaliReportSettings(ctx context.Context, db *sql.DB, period, class uint64, teacher sql.NullInt64, revision uint64, nipy, signature string) (uint64, error) {
	if !teacher.Valid {
		return 0, ErrGradeForbidden
	}
	if utf8.RuneCountInString(nipy) > 160 {
		return 0, studentInputError("NIPY terlalu panjang.")
	}
	if err := ValidateReportImage(signature); err != nil {
		return 0, err
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	if err = lockRombel(ctx, tx, period, class); err != nil {
		return 0, err
	}
	var teacherID uint64
	err = tx.QueryRowContext(ctx, `SELECT guru_id FROM penugasan_wali WHERE periode_id=? AND rombel_id=? AND guru_id=? FOR UPDATE`, period, class, teacher).Scan(&teacherID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, ErrGradeForbidden
	}
	if err != nil {
		return 0, err
	}
	if _, err = tx.ExecContext(ctx, `INSERT INTO pengaturan_raport_wali(periode_id,rombel_id,guru_id,revisi,nipy,tanda_tangan) VALUES(?,?,?,0,'','') ON DUPLICATE KEY UPDATE guru_id=VALUES(guru_id)`, period, class, teacherID); err != nil {
		return 0, err
	}
	result, err := tx.ExecContext(ctx, `UPDATE pengaturan_raport_wali SET revisi=revisi+1,nipy=?,tanda_tangan='' WHERE periode_id=? AND rombel_id=? AND guru_id=? AND revisi=?`, strings.TrimSpace(nipy), period, class, teacherID, revision)
	if err != nil {
		return 0, err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return 0, err
	}
	if n == 0 {
		return 0, studentInputError("Pengaturan wali telah berubah di sesi lain. Muat ulang sebelum menyimpan.")
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM pengaturan_raport_wali_bagian WHERE periode_id=? AND rombel_id=? AND guru_id=?`, period, class, teacherID); err != nil {
		return 0, err
	}
	for i, part := range splitReportText(signature) {
		if _, err = tx.ExecContext(ctx, `INSERT INTO pengaturan_raport_wali_bagian (periode_id,rombel_id,guru_id,urutan,data_bagian) VALUES (?,?,?,?,?)`, period, class, teacherID, i, part); err != nil {
			return 0, err
		}
	}
	if err = tx.Commit(); err != nil {
		return 0, err
	}
	return revision + 1, nil
}

// ValidateReportImage preserves the original bytes while enforcing the same
// formats and size limit as the report image picker.
func ValidateReportImage(dataURL string) error {
	if dataURL == "" {
		return nil
	}
	header, encoded, ok := strings.Cut(dataURL, ",")
	if !ok || len(encoded) > base64.StdEncoding.EncodedLen(1024*1024) {
		return studentInputError("Gambar harus PNG, JPEG, atau WebP maksimal 1 MB.")
	}
	declared := strings.TrimPrefix(header, "data:")
	if !strings.HasPrefix(header, "data:") || !strings.HasSuffix(declared, ";base64") {
		return studentInputError("Format gambar tidak valid.")
	}
	declared = strings.TrimSuffix(declared, ";base64")
	if declared != "image/png" && declared != "image/jpeg" && declared != "image/webp" {
		return studentInputError("Gambar harus PNG, JPEG, atau WebP maksimal 1 MB.")
	}
	data, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || len(data) == 0 || len(data) > 1024*1024 || http.DetectContentType(data) != declared {
		return studentInputError("Isi gambar tidak sesuai format atau melebihi 1 MB.")
	}
	return nil
}
