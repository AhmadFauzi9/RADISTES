package services

import (
	"regexp"
	"strings"
	"testing"
)

func TestWaliUsernameBase(t *testing.T) {
	for _, tc := range []struct{ name, want string }{
		{"Siti Nur Aminah", "siti.nur.aminah"},
		{"  Ahmad   Fauzi  ", "ahmad.fauzi"},
		{"A", "awali"},
		{"Nama, S.Pd.", "nama.s.pd"},
	} {
		if got := WaliUsernameBase(tc.name); got != tc.want {
			t.Errorf("username for %q = %q, want %q", tc.name, got, tc.want)
		} else if _, ok := NormalizeUsername(got); !ok {
			t.Errorf("invalid username for %q: %q", tc.name, got)
		}
	}
}

func TestWaliUsernameCandidate(t *testing.T) {
	base := WaliUsernameBase("Siti Nur")
	if got := WaliUsernameCandidate(base, 1); got != "siti.nur.1" {
		t.Fatalf("unexpected collision candidate: %q", got)
	}
	longName := WaliUsernameBase(strings.Repeat("a", 100))
	candidate := WaliUsernameCandidate(longName, 123)
	if len(candidate) > 64 {
		t.Fatalf("username too long: %d", len(candidate))
	}
	if _, ok := NormalizeUsername(candidate); !ok {
		t.Fatalf("collision username invalid: %q", candidate)
	}
}

func TestNewWaliTemporaryPassword(t *testing.T) {
	pattern := regexp.MustCompile(`^[BDFGHJKLMNPRSTWYZ][aeiou][bdfghjklmnprstwyz][aeiou][2-9]{2}$`)
	for i := 0; i < 20; i++ {
		password, err := NewWaliTemporaryPassword()
		if err != nil {
			t.Fatal(err)
		}
		if !pattern.MatchString(password) {
			t.Fatal("generated wali password does not match the six-character format")
		}
	}
}
