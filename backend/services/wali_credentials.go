package services

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
)

// WaliUsernameBase derives a valid username from a name without claiming it is unique.
// The caller must resolve collisions in the same transaction that creates the account.
func WaliUsernameBase(name string) string {
	var result strings.Builder
	separator := false
	for _, r := range strings.ToLower(strings.TrimSpace(name)) {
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

// WaliUsernameCandidate retains the name-derived base when a username is taken.
// Number zero uses the unmodified base; later candidates append a numeric suffix.
func WaliUsernameCandidate(base string, number int) string {
	if number <= 0 {
		return base
	}
	suffix := fmt.Sprintf(".%d", number)
	if len(base)+len(suffix) > 64 {
		base = strings.TrimRight(base[:64-len(suffix)], ".")
	}
	return base + suffix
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
