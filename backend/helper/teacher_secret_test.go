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

func TestTeacherKeyBackupRestore(t *testing.T) {
	dir := t.TempDir()
	original := filepath.Join(dir, "original-key")
	backup := filepath.Join(dir, "backup-key")
	restored := filepath.Join(dir, "restored-key")
	t.Setenv("RADISTES_TEACHER_KEY_FILE", original)
	ciphertext, err := EncryptTeacherPassword("guru-uji", "SandiUji")
	if err != nil {
		t.Fatal(err)
	}
	key, err := os.ReadFile(original)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(backup, key, 0600); err != nil {
		t.Fatal(err)
	}
	if err = os.Remove(original); err != nil {
		t.Fatal(err)
	}
	if _, err = DecryptTeacherPassword("guru-uji", ciphertext); !os.IsNotExist(err) {
		t.Fatalf("missing key must not decrypt: %v", err)
	}
	key, err = os.ReadFile(backup)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(restored, key, 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("RADISTES_TEACHER_KEY_FILE", restored)
	value, err := DecryptTeacherPassword("guru-uji", ciphertext)
	if err != nil || value != "SandiUji" {
		t.Fatalf("restored key did not recover synthetic password: %v", err)
	}
	wrongKey := filepath.Join(dir, "wrong-key")
	t.Setenv("RADISTES_TEACHER_KEY_FILE", wrongKey)
	if _, err = EncryptTeacherPassword("guru-uji", "SandiLain"); err != nil {
		t.Fatal(err)
	}
	if _, err = DecryptTeacherPassword("guru-uji", ciphertext); err == nil {
		t.Fatal("different key decrypted the ciphertext")
	}
}
