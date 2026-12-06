package auth

import (
	"testing"
	"time"
)

func TestLoginLimiter(t *testing.T) {
	var limiter loginLimiter
	now := time.Unix(0, 0)
	for i := 0; i < loginAttempts; i++ {
		bucket, wait := limiter.begin("admin", now)
		if bucket == nil || wait != 0 {
			t.Fatalf("attempt %d rejected too early: %s", i+1, wait)
		}
		wait = limiter.finish("admin", bucket, now, false, true)
		if (wait > 0) != (i == loginAttempts-1) {
			t.Fatalf("unexpected cooldown after attempt %d: %s", i+1, wait)
		}
	}
	if _, wait := limiter.begin("admin", now.Add(time.Minute)); wait != loginWindow-time.Minute {
		t.Fatalf("unexpected wait: %s", wait)
	}
	if _, wait := limiter.begin("wali", now); wait != 0 {
		t.Fatalf("unrelated account blocked: %s", wait)
	}
	bucket, wait := limiter.begin("admin", now.Add(loginWindow))
	if wait != 0 || bucket.failures != 0 {
		t.Fatalf("cooldown did not reset: %s", wait)
	}
	limiter.finish("admin", bucket, now.Add(loginWindow), true, false)
	if _, exists := limiter.buckets["admin"]; exists {
		t.Fatal("successful login left a bucket without any attempts")
	}
}
