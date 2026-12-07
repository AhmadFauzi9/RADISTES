package services

import (
	"reflect"
	"regexp"
	"strings"
	"testing"
)

func TestWaliUsernameBase(t *testing.T) {
	for _, tc := range []struct{ name, want string }{
		{"Siti Nur Aminah", "siti"},
		{"  Ahmad   Fauzi  ", "ahmad"},
		{"Achmad Hadi Makin, S.Pd., Gr.", "achmad"},
		{"Ah. Fauzi, S.Pd", "fauzi"},
		{"Moh Fauzi", "fauzi"},
		{"Moch. Fauzi", "fauzi"},
		{"Muh Fauzi", "fauzi"},
		{"Ah. Moh. Fauzi", "fauzi"},
		{"Al Farisi", "alwali"},
		{"A", "awali"},
		{"Nama, S.Pd.", "nama"},
		{"", "wali"},
	} {
		if got := WaliUsernameBase(tc.name); got != tc.want {
			t.Errorf("username for %q = %q, want %q", tc.name, got, tc.want)
		} else if _, ok := NormalizeUsername(got); !ok {
			t.Errorf("invalid username for %q: %q", tc.name, got)
		}
	}
}

func TestWaliUsernameBases(t *testing.T) {
	for _, tc := range []struct {
		name string
		want []string
	}{
		{"Achmad Hadi Makin, S.Pd., Gr.", []string{"achmad", "hadi"}},
		{"Ah. Fauzi", []string{"fauzi"}},
		{"Moh. Fauzi Ahmad", []string{"fauzi", "ahmad"}},
		{"Moch Fauzi, S.Pd", []string{"fauzi"}},
		{"Nama, S.Pd.", []string{"nama"}},
		{"Siti Siti", []string{"siti"}},
		{"A", []string{"awali"}},
	} {
		if got := WaliUsernameBases(tc.name); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("bases for %q = %v, want %v", tc.name, got, tc.want)
		}
	}
}

func TestUsernameWithCurriculumCode(t *testing.T) {
	if got := UsernameWithCurriculumCode("fauzi", "35"); got != "fauzi35" {
		t.Fatal(got)
	}
	if got := UsernameWithCurriculumCode("fauzi", ""); got != "" {
		t.Fatal(got)
	}
	got := UsernameWithCurriculumCode(strings.Repeat("a", 64), "35")
	if len(got) != 64 || !strings.HasSuffix(got, "35") {
		t.Fatal(got)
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
