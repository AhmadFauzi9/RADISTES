package models

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"radister/backend/third_party/mysql"
)

type UnregisteredTeacher struct {
	ID   uint64
	Code string
	Name string
}

func UnregisteredTeachers(ctx context.Context, db *sql.DB, limit int) ([]UnregisteredTeacher, error) {
	rows, err := db.QueryContext(ctx, `SELECT g.id, CAST(g.id AS CHAR), g.nama FROM guru g
		WHERE g.akun_dihapus_pada IS NULL AND NOT EXISTS (SELECT 1 FROM akun a WHERE a.guru_id = g.id)
		ORDER BY g.id LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var teachers []UnregisteredTeacher
	for rows.Next() {
		var teacher UnregisteredTeacher
		if err := rows.Scan(&teacher.ID, &teacher.Code, &teacher.Name); err != nil {
			return nil, err
		}
		teachers = append(teachers, teacher)
	}
	return teachers, rows.Err()
}

func CreateTeacherAccount(ctx context.Context, tx *sql.Tx, teacherID uint64, preferredUsername string, salt, hash, encrypted []byte, alternates ...string) (bool, error) {
	var name string
	err := tx.QueryRowContext(ctx, `SELECT nama FROM guru WHERE id = ? AND akun_dihapus_pada IS NULL FOR UPDATE`, teacherID).Scan(&name)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	var existingID uint64
	err = tx.QueryRowContext(ctx, `SELECT id FROM akun WHERE guru_id = ? FOR UPDATE`, teacherID).Scan(&existingID)
	if err == nil {
		return false, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return false, err
	}

	fallback := fmt.Sprintf("guru-%d", teacherID)
	candidates := []string{}
	if preferredUsername != "" {
		candidates = append(candidates, preferredUsername)
	}
	for _, alternate := range alternates {
		if alternate != "" && alternate != preferredUsername {
			candidates = append(candidates, alternate)
		}
	}
	candidates = append(candidates, fallback)
	for suffix := 1; suffix <= 32; suffix++ {
		candidates = append(candidates, fmt.Sprintf("%s-%d", fallback, suffix))
	}
	for _, username := range candidates {
		_, err = tx.ExecContext(ctx, `INSERT INTO akun (guru_id, username, nama, salt, password_hash, password_sementara_sampai, password_guru_terenkripsi)
			VALUES (?, ?, ?, ?, ?, NULL, ?)`, teacherID, username, name, salt, hash, encrypted)
		if err == nil {
			return true, nil
		}
		var dbError *mysql.MySQLError
		if !errors.As(err, &dbError) || dbError.Number != 1062 {
			return false, err
		}
	}
	return false, fmt.Errorf("tidak dapat memilih username awal untuk guru %d: %w", teacherID, err)
}
