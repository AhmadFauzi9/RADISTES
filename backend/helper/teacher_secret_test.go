package helper

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTeacherPasswordEncryption(t *testing.T) {
	path := filepath.Join(t.TempDir(), "teacher-key")
	t.Setenv("RADISTES_TEACHER_KEY_FILE", path)
	if _, err := DecryptTeacherPassword("guru-a", []byte("invalid")); !os.IsNotExist(err) {
		t.Fatalf("missing key: %v", err)
	}
	first, err := EncryptTeacherPassword("guru-a", "Rahasia7")
	if err != nil {
		t.Fatal(err)
	}
	second, err := EncryptTeacherPassword("guru-a", "Rahasia7")
	if err != nil {
		t.Fatal(err)
	}
	if string(first) == string(second) || string(first) == "Rahasia7" {
		t.Fatal("ciphertext must use a fresh nonce")
	}
	got, err := DecryptTeacherPassword("guru-a", first)
	if err != nil || got != "Rahasia7" {
		t.Fatalf("decrypt: %q %v", got, err)
	}
	if _, err := DecryptTeacherPassword("guru-b", first); err == nil {
		t.Fatal("ciphertext must be bound to the teacher")
	}
	first[len(first)-1] ^= 1
	if _, err := DecryptTeacherPassword("guru-a", first); err == nil {
		t.Fatal("tampering must fail")
	}
}
