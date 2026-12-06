package auth

import (
	"sync"
	"time"
)

const (
	loginAttempts = 5
	loginWindow   = 15 * time.Minute
	loginBuckets  = 4096
)

type loginLimiter struct {
	mu          sync.Mutex
	buckets     map[string]*loginBucket
	nextCleanup time.Time
}

type loginBucket struct {
	unavailableUntil time.Time
	failures         int
	inFlight         int
}

func (l *loginLimiter) begin(username string, now time.Time) (*loginBucket, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.buckets == nil {
		l.buckets = make(map[string]*loginBucket)
	}
	if !now.Before(l.nextCleanup) {
		for key, bucket := range l.buckets {
			if bucket.inFlight == 0 && !now.Before(bucket.unavailableUntil) {
				delete(l.buckets, key)
			}
		}
		l.nextCleanup = now.Add(time.Minute)
	}
	bucket := l.buckets[username]
	if bucket != nil && !now.Before(bucket.unavailableUntil) {
		bucket.unavailableUntil = now.Add(loginWindow)
		bucket.failures = 0
	}
	if bucket == nil {
		if len(l.buckets) >= loginBuckets {
			return nil, time.Minute
		}
		bucket = &loginBucket{unavailableUntil: now.Add(loginWindow)}
		l.buckets[username] = bucket
	}
	if bucket.failures >= loginAttempts {
		return nil, bucket.unavailableUntil.Sub(now)
	}
	if bucket.failures+bucket.inFlight >= loginAttempts {
		return nil, time.Second
	}
	bucket.inFlight++
	return bucket, 0
}

func (l *loginLimiter) finish(username string, bucket *loginBucket, now time.Time, success, invalid bool) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	bucket.inFlight--
	if success {
		bucket.failures = 0
		bucket.unavailableUntil = now.Add(loginWindow)
	}
	if invalid {
		if !now.Before(bucket.unavailableUntil) {
			bucket.unavailableUntil = now.Add(loginWindow)
			bucket.failures = 0
		}
		bucket.failures++
		if bucket.failures >= loginAttempts {
			bucket.unavailableUntil = now.Add(loginWindow)
			return loginWindow
		}
	}
	if bucket.inFlight == 0 && bucket.failures == 0 {
		delete(l.buckets, username)
	}
	return 0
}

func (l *loginLimiter) clear(username string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if bucket := l.buckets[username]; bucket != nil {
		if bucket.inFlight == 0 {
			delete(l.buckets, username)
		} else {
			bucket.failures = 0
		}
	}
}
