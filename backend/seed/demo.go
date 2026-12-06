package seed

import (
	"context"
	"crypto/rand"
	"database/sql"
	"fmt"
	"strings"

	"radistes/backend/services"
)

func Demo(ctx context.Context, db *sql.DB, database, password string) error {
	if !strings.HasSuffix(database, "_dev") {
		return fmt.Errorf("seed-demo memerlukan nama database berakhiran _dev")
	}
	if err := services.ValidateNewPassword(password); err != nil {
		return fmt.Errorf("periksa RADISTES_DEMO_PASSWORD: %w", err)
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	insert := func(query string, args ...any) (int64, error) {
		result, err := tx.ExecContext(ctx, query, args...)
		if err != nil {
			return 0, err
		}
		return result.LastInsertId()
	}

	year, err := insert("INSERT INTO tahun_ajaran (nama) VALUES ('2026/2027')")
	if err != nil {
		return err
	}
	period, err := insert("INSERT INTO periode_penilaian (tahun_ajaran_id, semester, jenis) VALUES (?, 'GANJIL', 'STS')", year)
	if err != nil {
		return err
	}
	class, err := insert("INSERT INTO rombel (tahun_ajaran_id, kode) VALUES (?, '7A')", year)
	if err != nil {
		return err
	}

	students := []struct{ nis, name, lp string }{
		{"00001", "Siswa Uji Satu", "L"},
		{"00002", "Siswa Uji Dua", "P"},
	}
	for index, student := range students {
		id, err := insert("INSERT INTO siswa (nis, nama, lp, keterangan) VALUES (?, ?, ?, 'Aktif')", student.nis, student.name, student.lp)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO keanggotaan_rombel (periode_id, rombel_id, siswa_id, urutan) VALUES (?, ?, ?, ?)",
			period, class, id, index+1); err != nil {
			return err
		}
	}

	for _, user := range []struct {
		username, name string
		admin, wali    bool
	}{
		{"admin-demo", "Admin Uji", true, false},
		{"wali-demo", "Wali Kelas Uji", false, true},
		{"guru-demo", "Guru Mapel Uji", false, false},
	} {
		var teacher any
		if !user.admin {
			id, err := insert("INSERT INTO guru (kode, nama) VALUES (?, ?)", user.username, user.name)
			if err != nil {
				return err
			}
			teacher = id
			if user.wali {
				if _, err := tx.ExecContext(ctx, "INSERT INTO penugasan_wali (periode_id, rombel_id, guru_id) VALUES (?, ?, ?)",
					period, class, id); err != nil {
					return err
				}
			}
		}
		var salt [16]byte
		rand.Read(salt[:])
		hash, err := services.PasswordHash(password, salt[:])
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO akun (guru_id, username, nama, is_admin, salt, password_hash)
			VALUES (?, ?, ?, ?, ?, ?)`, teacher, user.username, user.name, user.admin, salt[:], hash); err != nil {
			return err
		}
	}

	if err := tx.Commit(); err != nil {
		return err
	}
	fmt.Printf("Rombel 7A: id=%d, periode_id=%d\n", class, period)
	return nil
}
