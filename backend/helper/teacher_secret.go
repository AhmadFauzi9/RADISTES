package helper

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"io"
	"os"
	"sync"
)

var teacherKeyMutex sync.Mutex

// ProfileRequestFingerprint authenticates a password request without retaining
// either password. The MAC input has its own domain, separate from teacher data.
func ProfileRequestFingerprint(data []byte) ([]byte, error) {
	key, err := teacherKey(true)
	if err != nil {
		return nil, err
	}
	mac := hmac.New(sha256.New, key)
	mac.Write([]byte("radistes.profile.password.request.v1\x00"))
	mac.Write(data)
	return mac.Sum(nil), nil
}

func teacherKey(create bool) ([]byte, error) {
	teacherKeyMutex.Lock()
	defer teacherKeyMutex.Unlock()
	path := os.Getenv("RADISTES_TEACHER_KEY_FILE")
	if path == "" {
		path = ".radistes-teacher-key"
	}
	key, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) && create {
		key = make([]byte, 32)
		if _, err = io.ReadFull(rand.Reader, key); err != nil {
			return nil, err
		}
		f, createErr := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
		if errors.Is(createErr, os.ErrExist) {
			key, err = os.ReadFile(path)
		} else if createErr != nil {
			return nil, createErr
		} else {
			_, err = f.Write(key)
			if closeErr := f.Close(); err == nil {
				err = closeErr
			}
		}
	}
	if err != nil {
		return nil, err
	}
	if len(key) != 32 {
		return nil, errors.New("kunci password guru tidak valid")
	}
	return key, nil
}

func EncryptTeacherPassword(code, password string) ([]byte, error) {
	key, err := teacherKey(true)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, []byte(password), []byte(code)), nil
}

func DecryptTeacherPassword(code string, data []byte) (string, error) {
	key, err := teacherKey(false)
	if err != nil {
		return "", err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	if len(data) < gcm.NonceSize() {
		return "", errors.New("data password guru tidak valid")
	}
	plain, err := gcm.Open(nil, data[:gcm.NonceSize()], data[gcm.NonceSize():], []byte(code))
	return string(plain), err
}
