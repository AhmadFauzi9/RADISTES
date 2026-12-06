package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"database/sql"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"testing"
	"time"

	"radistes/backend/routes"
	"radistes/backend/services"
)

type testEmail struct{ to, code string }
type testRecoveryMailbox chan testEmail

func (m testRecoveryMailbox) SendCode(ctx context.Context, to, _ string, code string) error {
	select {
	case m <- testEmail{to: to, code: code}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func testTOTP(t *testing.T, key string, offset int64) string {
	t.Helper()
	secret, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(key)
	if err != nil {
		t.Fatal("unusable Authenticator key")
	}
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(time.Now().Unix()/30+offset))
	m := hmac.New(sha1.New, secret)
	m.Write(counter[:])
	b := m.Sum(nil)
	return fmt.Sprintf("%06d", (binary.BigEndian.Uint32(b[b[len(b)-1]&15:])&0x7fffffff)%1000000)
}

func testAdminRecovery(t *testing.T, db *sql.DB, password string) {
	const username = "admin-demo"
	const email = "admin@example.test"
	var key [32]byte
	rand.Read(key[:])
	mailbox := make(testRecoveryMailbox, 4)
	api := httptest.NewServer(routes.NewWithRecovery(db, false, services.NewRecovery(db, base64.RawURLEncoding.EncodeToString(key[:]), mailbox)))
	defer api.Close()
	jar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Jar: jar, Timeout: 8 * time.Second}
	anon := &http.Client{Timeout: 8 * time.Second}
	call := func(actor *http.Client, method, path string, input map[string]string, want int) map[string]any {
		t.Helper()
		data, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		request, err := http.NewRequest(method, api.URL+"/api/v1"+path, bytes.NewReader(data))
		if err != nil {
			t.Fatal(err)
		}
		request.Header.Set("Content-Type", "application/json")
		response, err := actor.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		body, err := io.ReadAll(response.Body)
		if err != nil {
			t.Fatal(err)
		}
		if response.StatusCode != want {
			t.Fatalf("%s %s: got %d want %d", method, path, response.StatusCode, want)
		}
		var out map[string]any
		if len(body) > 0 {
			if err := json.Unmarshal(body, &out); err != nil {
				t.Fatal(err)
			}
		}
		return out
	}
	login := func(actor *http.Client, secret string, want int) {
		call(actor, http.MethodPost, "/auth/login", map[string]string{"username": username, "password": secret}, want)
	}
	post := func(actor *http.Client, path string, input map[string]string, want int) map[string]any {
		return call(actor, http.MethodPost, path, input, want)
	}
	readMail := func() string {
		select {
		case message := <-mailbox:
			if message.to != email || len(message.code) != 6 {
				t.Fatal("unexpected email recipient or OTP")
			}
			return message.code
		case <-time.After(5 * time.Second):
			t.Fatal("email code not delivered")
			return ""
		}
	}
	login(client, password, 204)
	setup := post(client, "/me/recovery/authenticator", map[string]string{"password": password}, 200)
	secret, ticket := setup["kunci"].(string), setup["tiket"].(string)
	activationCode := testTOTP(t, secret, -1)
	backup := post(client, "/me/recovery/authenticator/confirm", map[string]string{"tiket": ticket, "kode": activationCode}, 200)["kode_cadangan"].(string)
	for range 4 {
		login(anon, "salah", 401)
	}
	login(anon, "salah", 429)
	newPassword := rand.Text()
	reset := map[string]string{"username": username, "metode": "cadangan", "authenticator": testTOTP(t, secret, 0), "kode": backup, "password_baru": newPassword}
	wrong := reset["kode"]
	reset["kode"] = "salah"
	post(anon, "/auth/recovery/reset", reset, 403)
	reset["kode"] = wrong
	post(anon, "/auth/recovery/reset", reset, 204)
	post(anon, "/auth/recovery/reset", reset, 403)
	call(client, http.MethodGet, "/me", nil, 401)
	login(client, password, 401)
	login(client, newPassword, 204)
	if status := call(client, http.MethodGet, "/me/recovery", nil, 200); status["kode_cadangan_aktif"] != false {
		t.Fatal("backup code was not consumed")
	}

	post(client, "/me/recovery/email", map[string]string{"password": newPassword, "email": email, "kode": testTOTP(t, secret, 1)}, 204)
	post(client, "/me/recovery/email/confirm", map[string]string{"kode": readMail()}, 204)
	post(anon, "/auth/recovery/email", map[string]string{"username": username}, 204)
	resetCode := readMail()
	// Move the last-used counter behind the test clock to exercise the email path without a 30-second wait.
	_, err = db.ExecContext(t.Context(), `UPDATE pemulihan_akun p JOIN akun a ON a.id = p.akun_id SET p.langkah_terakhir = ? WHERE a.username = ?`, time.Now().Unix()/30-2, username)
	if err != nil {
		t.Fatal(err)
	}
	emailReset := map[string]string{"username": username, "metode": "email", "authenticator": testTOTP(t, secret, 0), "kode": resetCode, "password_baru": password}
	post(anon, "/auth/recovery/reset", emailReset, 204)
	post(anon, "/auth/recovery/reset", emailReset, 403)
	call(client, http.MethodGet, "/me", nil, 401)
	login(client, password, 204)

	const rotate = "/me/recovery/authenticator/rotate"
	post(anon, rotate, map[string]string{"password": password, "kode": testTOTP(t, secret, 1)}, 401)
	post(client, rotate, map[string]string{"password": "salah", "kode": testTOTP(t, secret, 1)}, 403)
	post(anon, "/auth/recovery/email", map[string]string{"username": username}, 204)
	_ = readMail()
	var oldSecret, oldBackup []byte
	err = db.QueryRowContext(t.Context(), `SELECT p.totp_terenkripsi, p.hash_kode_cadangan
		FROM pemulihan_akun p JOIN akun a ON a.id = p.akun_id WHERE a.username = ?`, username).Scan(&oldSecret, &oldBackup)
	if err != nil {
		t.Fatal(err)
	}
	rotation := post(client, rotate, map[string]string{"password": password, "kode": testTOTP(t, secret, 1)}, 200)
	newSecret := rotation["kunci"].(string)
	if newSecret == secret {
		t.Fatal("rotation reused the old Authenticator key")
	}
	confirmation := map[string]string{"tiket": rotation["tiket"].(string), "kode": testTOTP(t, newSecret, -1)}
	secondJar, err := cookiejar.New(nil)
	if err != nil {
		t.Fatal(err)
	}
	secondClient := &http.Client{Jar: secondJar, Timeout: 8 * time.Second}
	login(secondClient, password, 204)
	post(secondClient, rotate+"/confirm", confirmation, 403)
	post(client, rotate+"/confirm", map[string]string{"tiket": confirmation["tiket"], "kode": "salah"}, 403)
	var pendingSecret, pendingBackup []byte
	err = db.QueryRowContext(t.Context(), `SELECT p.totp_terenkripsi, p.hash_kode_cadangan
		FROM pemulihan_akun p JOIN akun a ON a.id = p.akun_id WHERE a.username = ?`, username).Scan(&pendingSecret, &pendingBackup)
	if err != nil || !bytes.Equal(oldSecret, pendingSecret) || !bytes.Equal(oldBackup, pendingBackup) {
		t.Fatal("an unconfirmed rotation changed the active recovery methods", err)
	}
	rotationBackup := post(client, rotate+"/confirm", confirmation, 200)["kode_cadangan"].(string)
	post(client, rotate+"/confirm", confirmation, 403)
	if status := call(client, http.MethodGet, "/me/recovery", nil, 200); status["email_terverifikasi"] != email {
		t.Fatal("rotation removed the verified email")
	}
	var outstandingEmailCodes int
	err = db.QueryRowContext(t.Context(), `SELECT COUNT(*) FROM kode_email_pemulihan k JOIN akun a ON a.id = k.akun_id WHERE a.username = ?`, username).Scan(&outstandingEmailCodes)
	if err != nil || outstandingEmailCodes != 0 {
		t.Fatal("rotation left outstanding email codes", err)
	}
	newReset := map[string]string{"username": username, "metode": "cadangan", "authenticator": testTOTP(t, secret, 0), "kode": rotationBackup, "password_baru": password}
	post(anon, "/auth/recovery/reset", newReset, 403)
	newReset["authenticator"] = testTOTP(t, newSecret, 0)
	post(anon, "/auth/recovery/reset", newReset, 204)
	login(client, password, 204)

	if err := services.ResetAdminLocally(t.Context(), db, username, password); err != nil {
		t.Fatal(err)
	}
	call(client, http.MethodGet, "/me", nil, 401)
	login(client, password, 204)
	if status := call(client, http.MethodGet, "/me/recovery", nil, 200); status["authenticator_aktif"] != false {
		t.Fatal("terminal reset did not clear the old Authenticator")
	}
}
