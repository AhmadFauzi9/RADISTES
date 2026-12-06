package services

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"strings"
	"time"
)

var recoveryBase32 = base32.StdEncoding.WithPadding(base32.NoPadding)

func totpCode(secret []byte, step int64) string {
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(step))
	mac := hmac.New(sha1.New, secret)
	mac.Write(counter[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 15
	value := binary.BigEndian.Uint32(sum[offset:]) & 0x7fffffff
	return fmt.Sprintf("%06d", value%1000000)
}

func matchingStep(secret []byte, code string, now time.Time, lastStep int64) (int64, bool) {
	step := now.Unix() / 30
	for _, shift := range []int64{0, -1, 1} {
		candidate := step + shift
		if candidate > lastStep && subtle.ConstantTimeCompare([]byte(totpCode(secret, candidate)), []byte(code)) == 1 {
			return candidate, true
		}
	}
	return 0, false
}

func recoveryAEAD(key []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}

func (r *Recovery) seal(scope string, secret []byte) ([]byte, error) {
	aead, err := recoveryAEAD(r.key)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, aead.NonceSize())
	rand.Read(nonce)
	return aead.Seal(nonce, nonce, secret, []byte(scope)), nil
}

func (r *Recovery) open(scope string, payload []byte) ([]byte, error) {
	aead, err := recoveryAEAD(r.key)
	if err != nil {
		return nil, err
	}
	if len(payload) < aead.NonceSize() {
		return nil, ErrRecoveryProof
	}
	return aead.Open(nil, payload[:aead.NonceSize()], payload[aead.NonceSize():], []byte(scope))
}

func (r *Recovery) digest(purpose string, id uint64, code string) []byte {
	mac := hmac.New(sha256.New, r.key)
	fmt.Fprintf(mac, "%s:%d:%s", purpose, id, code)
	return mac.Sum(nil)
}

func normalizeBackup(code string) string {
	return strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(code), "-", ""))
}

func backupCode() string {
	var random [16]byte
	rand.Read(random[:])
	// Base32 gives a case-insensitive code that is easy to enter manually.
	code := recoveryBase32.EncodeToString(random[:])
	return strings.Join([]string{code[:5], code[5:10], code[10:15], code[15:20], code[20:]}, "-")
}
