package services

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"math/big"
	"strings"

	"radistes/backend/third_party/mysql"
)

func usernameFromWord(word string) string {
	var result strings.Builder
	separator := false
	for _, r := range strings.ToLower(word) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			if separator && result.Len() > 0 && result.Len() < 63 {
				result.WriteByte('.')
			}
			separator = false
			if result.Len() < 64 {
				result.WriteRune(r)
			}
		} else if r == ' ' || r == '-' || r == '_' || r == '.' {
			separator = true
		}
	}
	username := strings.Trim(result.String(), ".")
	if len(username) < 3 {
		username += "wali"
	}
	return username
}

// WaliUsernameBases skips common abbreviated given names when a usable name follows.
func WaliUsernameBases(name string) []string {
	fields := strings.Fields(name)
	if len(fields) == 0 {
		return []string{"wali"}
	}
	isAbbreviation := func(word string) bool {
		clean := strings.ToLower(strings.TrimRight(word, "."))
		return clean == "ah" || clean == "m" || clean == "moh" || clean == "moch" || clean == "muh" || clean == "mch" || (strings.HasSuffix(word, ".") && len(clean) <= 2)
	}
	start := 0
	for start+1 < len(fields) && isAbbreviation(fields[start]) && !strings.Contains(fields[start], ",") {
		next := strings.TrimRight(fields[start+1], ",")
		if strings.Contains(next, ".") && !isAbbreviation(next) {
			break
		}
		start++
	}
	bases := []string{usernameFromWord(fields[start])}
	if start+1 < len(fields) && !strings.Contains(fields[start], ",") && !strings.ContainsAny(strings.TrimRight(fields[start+1], ","), ".,") {
		next := usernameFromWord(fields[start+1])
		if next != bases[0] {
			bases = append(bases, next)
		}
	}
	return bases
}

// WaliUsernameBase returns the first candidate; uniqueness is checked by the caller.
func WaliUsernameBase(name string) string { return WaliUsernameBases(name)[0] }

// UsernameWithCurriculumCode appends the school's numeric teacher code.
func UsernameWithCurriculumCode(base, code string) string {
	if !curriculumCodePattern.MatchString(code) {
		return ""
	}
	if len(base)+len(code) > 64 {
		base = strings.TrimRight(base[:64-len(code)], ".")
	}
	return base + code
}

func createNamedTeacherAccount(ctx context.Context, tx *sql.Tx, teacherID uint64, name, schoolCode string, salt, hash, encrypted []byte) (string, error) {
	bases := WaliUsernameBases(name)
	candidates := append([]string{}, bases...)
	if coded := UsernameWithCurriculumCode(bases[0], schoolCode); coded != "" {
		candidates = append(candidates, coded)
	}
	for _, username := range candidates {
		_, err := tx.ExecContext(ctx, `INSERT INTO akun (guru_id,username,nama,salt,password_hash,password_sementara_sampai,password_guru_terenkripsi) VALUES (?,?,?,?,?,NULL,?)`, teacherID, username, name, salt, hash, encrypted)
		if err == nil {
			return username, nil
		}
		var duplicate *mysql.MySQLError
		if !errors.As(err, &duplicate) || duplicate.Number != 1062 {
			return "", err
		}
	}
	if !curriculumCodePattern.MatchString(schoolCode) {
		return "", &WaliInputError{Message: "Username berdasarkan nama sudah digunakan. Isi kode kurikulum guru terlebih dahulu melalui menu Guru Mapel."}
	}
	return "", &WaliInputError{Message: "Username berdasarkan nama dan kode kurikulum sudah digunakan. Periksa data akun guru sebelum melanjutkan."}
}

// NewWaliTemporaryPassword returns a six-character password using crypto/rand.
func NewWaliTemporaryPassword() (string, error) {
	const consonants = "bdfghjklmnprstwyz"
	const vowels = "aeiou"
	const digits = "23456789"
	pattern := [...]string{consonants, vowels, consonants, vowels, digits, digits}
	var password [len(pattern)]byte
	for i, choices := range pattern {
		index, err := rand.Int(rand.Reader, big.NewInt(int64(len(choices))))
		if err != nil {
			return "", err
		}
		password[i] = choices[index.Int64()]
	}
	password[0] -= 'a' - 'A'
	return string(password[:]), nil
}
