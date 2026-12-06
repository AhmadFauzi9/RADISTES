package services

import (
	"testing"
	"time"
)

func TestAuthenticatorRFC6238(t *testing.T) {
	secret := []byte("12345678901234567890")
	now := time.Unix(59, 0)
	if got := totpCode(secret, 1); got != "287082" {
		t.Fatalf("unexpected TOTP: %s", got)
	}
	if step, ok := matchingStep(secret, "287082", now, 0); !ok || step != 1 {
		t.Fatal("valid TOTP rejected")
	}
	if _, ok := matchingStep(secret, "287082", now, 1); ok {
		t.Fatal("previously used TOTP accepted")
	}
	if _, ok := matchingStep(secret, totpCode(secret, 3), now, 0); ok {
		t.Fatal("TOTP outside the clock window accepted")
	}
}
