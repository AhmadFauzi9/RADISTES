package config_test

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base32"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"math/big"
	"net"
	"net/http"
	"net/http/cookiejar"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"radistes/backend/config"
	"radistes/backend/migrations"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
	"radistes/backend/third_party/godotenv"
)

type dummyEmail struct {
	Recipient, Data    string
	TLS, Authenticated bool
}

// A real loopback SMTP receiver, not a replacement RecoveryMailer. It accepts
// only the single dummy recipient and performs STARTTLS plus SMTP AUTH.
func startDummySMTP(t *testing.T, certificate tls.Certificate) (string, <-chan dummyEmail, *atomic.Int32) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })
	messages := make(chan dummyEmail, 8)
	authenticated := new(atomic.Int32)
	go func() {
		for {
			connection, err := listener.Accept()
			if err != nil {
				return
			}
			go func(connection net.Conn) {
				defer connection.Close()
				connection.SetDeadline(time.Now().Add(15 * time.Second))
				wire := textproto.NewConn(connection)
				wire.PrintfLine("220 dummy.radistes.test ESMTP")
				secure, loggedIn := false, false
				recipient := ""
				for {
					line, err := wire.ReadLine()
					if err != nil {
						return
					}
					command := strings.ToUpper(strings.SplitN(line, " ", 2)[0])
					switch command {
					case "EHLO":
						wire.PrintfLine("250-dummy.radistes.test")
						if !secure {
							wire.PrintfLine("250-STARTTLS")
						}
						wire.PrintfLine("250 AUTH PLAIN")
					case "STARTTLS":
						wire.PrintfLine("220 Ready for TLS")
						encrypted := tls.Server(connection, &tls.Config{Certificates: []tls.Certificate{certificate}, MinVersion: tls.VersionTLS12})
						if err = encrypted.Handshake(); err != nil {
							return
						}
						connection = encrypted
						wire = textproto.NewConn(connection)
						secure = true
					case "AUTH":
						parts := strings.Fields(line)
						var plain []byte
						if len(parts) == 3 {
							plain, _ = base64.StdEncoding.DecodeString(parts[2])
						}
						if secure && string(plain) == "\x00smtp-dummy\x00SmtpDummy123!" {
							loggedIn = true
							authenticated.Add(1)
							wire.PrintfLine("235 Authenticated")
						} else {
							wire.PrintfLine("535 Authentication failed")
						}
					case "MAIL":
						if !secure || !loggedIn {
							wire.PrintfLine("530 Authentication required")
						} else if line != "MAIL FROM:<noreply@radistes.test>" {
							wire.PrintfLine("550 Dummy sender only")
						} else {
							wire.PrintfLine("250 Sender accepted")
						}
					case "RCPT":
						if !secure || !loggedIn || line != "RCPT TO:<admin-uji@radistes.test>" {
							wire.PrintfLine("550 Dummy recipient only")
						} else {
							recipient = "admin-uji@radistes.test"
							wire.PrintfLine("250 Recipient accepted")
						}
					case "DATA":
						if recipient == "" || !loggedIn {
							wire.PrintfLine("503 Recipient required")
							continue
						}
						wire.PrintfLine("354 End with dot")
						body, err := wire.ReadDotBytes()
						if err != nil {
							return
						}
						messages <- dummyEmail{recipient, string(body), secure, loggedIn}
						wire.PrintfLine("250 Message received")
					case "QUIT":
						wire.PrintfLine("221 Bye")
						return
					case "RSET":
						recipient = ""
						wire.PrintfLine("250 Reset")
					default:
						wire.PrintfLine("502 Unsupported command")
					}
				}
			}(connection)
		}
	}()
	return listener.Addr().String(), messages, authenticated
}

func dummyTLS(t *testing.T) (tls.Certificate, *x509.Certificate) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	template := &x509.Certificate{SerialNumber: big.NewInt(now.UnixNano()), Subject: pkix.Name{CommonName: "RADISTES dummy SMTP"}, NotBefore: now.Add(-time.Minute), NotAfter: now.Add(time.Hour), IsCA: true, BasicConstraintsValid: true, KeyUsage: x509.KeyUsageCertSign | x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}, IPAddresses: []net.IP{net.ParseIP("127.0.0.1")}}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	private, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	certificate, err := tls.X509KeyPair(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: private}))
	if err != nil {
		t.Fatal(err)
	}
	root, err := x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	return certificate, root
}

func dummyTOTP(t *testing.T, secret string, offset int64) string {
	t.Helper()
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(secret)
	if err != nil {
		t.Fatal(err)
	}
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(time.Now().Unix()/30+offset))
	mac := hmac.New(sha1.New, key)
	mac.Write(counter[:])
	sum := mac.Sum(nil)
	index := sum[len(sum)-1] & 15
	value := binary.BigEndian.Uint32(sum[index:index+4]) & 0x7fffffff
	return fmt.Sprintf("%06d", value%1000000)
}

func TestOperationalDummySMTP(t *testing.T) {
	name := os.Getenv("RADISTES_OPERATIONAL_TEST_DB_NAME")
	if name == "" {
		t.Skip("set RADISTES_OPERATIONAL_TEST_DB_NAME to a new, empty _test_dev database")
	}
	values, err := godotenv.Read("../.env")
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME"} {
		t.Setenv(key, values[key])
	}
	t.Setenv("RADISTES_DB_DSN", "")
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := config.OpenDummyDatabase(ctx, name)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var tables int
	if err = db.QueryRowContext(ctx, `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()`).Scan(&tables); err != nil || tables != 0 {
		t.Fatal("operational dummy database must be empty", err)
	}
	output := filepath.Join("..", "..", "data-uji", "operasional")
	if err = os.MkdirAll(filepath.Join(output, "mailbox"), 0700); err != nil {
		t.Fatal(err)
	}
	t.Setenv("RADISTES_TEACHER_KEY_FILE", filepath.Join(output, "teacher.key"))
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	if _, err = seed.Scenario(ctx, db, name); err != nil {
		t.Fatal(err)
	}
	// A second migration pass must preserve the prepared dataset.
	if err = migrations.Apply(ctx, db); err != nil {
		t.Fatal(err)
	}
	var students, grades int
	db.QueryRow(`SELECT COUNT(*) FROM siswa`).Scan(&students)
	db.QueryRow(`SELECT COUNT(*) FROM nilai_leger`).Scan(&grades)
	if students != 30 || grades != 450 {
		t.Fatal("migration changed dummy data")
	}
	certificate, root := dummyTLS(t)
	pool := x509.NewCertPool()
	pool.AddCert(root)
	// Trust applies only to this test process. No Windows certificate store or
	// application TLS verification is disabled or changed.
	t.Setenv("GODEBUG", os.Getenv("GODEBUG")+",x509usefallbackroots=1")
	x509.SetFallbackRoots(pool)
	address, mailbox, authenticated := startDummySMTP(t, certificate)
	t.Setenv("RADISTES_SMTP_ADDR", address)
	t.Setenv("RADISTES_SMTP_FROM", "noreply@radistes.test")
	t.Setenv("RADISTES_SMTP_USERNAME", "smtp-dummy")
	t.Setenv("RADISTES_SMTP_PASSWORD", "SmtpDummy123!")
	mailer := config.RecoveryMailer()
	if mailer == nil {
		t.Fatal("SMTP configuration rejected")
	}
	wrongCertificate, _ := dummyTLS(t)
	wrongAddress, _, _ := startDummySMTP(t, wrongCertificate)
	t.Setenv("RADISTES_SMTP_ADDR", wrongAddress)
	if err = config.RecoveryMailer().SendCode(ctx, "admin-uji@radistes.test", "Uji sertifikat", "000000"); err == nil {
		t.Fatal("untrusted SMTP certificate accepted")
	}
	t.Setenv("RADISTES_SMTP_ADDR", address)
	t.Setenv("RADISTES_SMTP_PASSWORD", "SalahDummy123!")
	if err = config.RecoveryMailer().SendCode(ctx, "admin-uji@radistes.test", "Uji autentikasi", "000000"); err == nil {
		t.Fatal("wrong SMTP credentials accepted")
	}
	t.Setenv("RADISTES_SMTP_PASSWORD", "SmtpDummy123!")
	key := base64.RawURLEncoding.EncodeToString(bytes.Repeat([]byte{9}, 32))
	recovery := services.NewRecovery(db, key, config.RecoveryMailer())
	// Real TCP HTTP and SMTP listeners exercise cookies, authentication and mail.
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	server := &http.Server{Handler: routes.NewWithRecovery(db, false, recovery), ReadHeaderTimeout: 5 * time.Second}
	go server.Serve(listener)
	t.Cleanup(func() { server.Close() })
	base := "http://" + listener.Addr().String() + "/api/v1"
	newClient := func() *http.Client {
		jar, _ := cookiejar.New(nil)
		return &http.Client{Jar: jar, Timeout: 15 * time.Second}
	}
	client, other, anonymous := newClient(), newClient(), newClient()
	call := func(client *http.Client, method, path string, input any, want int) map[string]any {
		t.Helper()
		var body io.Reader
		if input != nil {
			encoded, _ := json.Marshal(input)
			body = bytes.NewReader(encoded)
		}
		request, _ := http.NewRequest(method, base+path, body)
		if input != nil {
			request.Header.Set("Content-Type", "application/json")
		}
		response, err := client.Do(request)
		if err != nil {
			t.Fatal(err)
		}
		defer response.Body.Close()
		raw, _ := io.ReadAll(response.Body)
		if response.StatusCode != want {
			t.Fatalf("%s %s: status %d, want %d: %s", method, path, response.StatusCode, want, raw)
		}
		result := map[string]any{}
		if len(raw) > 0 {
			if err = json.Unmarshal(raw, &result); err != nil {
				t.Fatal(err)
			}
		}
		return result
	}
	login := func(client *http.Client, password string, want int) {
		call(client, "POST", "/auth/login", map[string]string{"username": "admin-uji", "password": password}, want)
	}
	readMail := func(filename string) string {
		t.Helper()
		select {
		case email := <-mailbox:
			if !email.TLS || !email.Authenticated || email.Recipient != "admin-uji@radistes.test" {
				t.Fatal("mail security or recipient mismatch")
			}
			match := regexp.MustCompile(`Kode RADISTES Anda: ([0-9]{6})`).FindStringSubmatch(email.Data)
			if len(match) != 2 {
				t.Fatal("email does not contain a code")
			}
			if err = os.WriteFile(filepath.Join(output, "mailbox", filename), []byte(email.Data), 0600); err != nil {
				t.Fatal(err)
			}
			return match[1]
		case <-time.After(5 * time.Second):
			t.Fatal("SMTP message not received")
			return ""
		}
	}
	login(client, "AdminUji123!", 204)
	login(other, "AdminUji123!", 204)
	status := call(client, "GET", "/me/recovery", nil, 200)
	if status["email_tersedia"] != true {
		t.Fatal("email feature unavailable")
	}
	setup := call(client, "POST", "/me/recovery/authenticator", map[string]string{"password": "AdminUji123!"}, 200)
	secret := setup["kunci"].(string)
	call(client, "POST", "/me/recovery/authenticator/confirm", map[string]string{"tiket": setup["tiket"].(string), "kode": dummyTOTP(t, secret, -1)}, 200)
	call(client, "POST", "/me/recovery/email", map[string]string{"password": "AdminUji123!", "email": "admin-uji@radistes.test", "kode": dummyTOTP(t, secret, 0)}, 204)
	verification := readMail("01-verifikasi.eml")
	call(client, "POST", "/me/recovery/email/confirm", map[string]string{"kode": "salah"}, 403)
	call(client, "POST", "/me/recovery/email/confirm", map[string]string{"kode": verification}, 204)
	status = call(client, "GET", "/me/recovery", nil, 200)
	if status["email_terverifikasi"] != "admin-uji@radistes.test" {
		t.Fatal("email not verified")
	}
	call(anonymous, "POST", "/auth/recovery/email", map[string]string{"username": "admin-uji"}, 204)
	resetCode := readMail("02-pemulihan.eml")
	reset := map[string]string{"username": "admin-uji", "metode": "email", "authenticator": dummyTOTP(t, secret, 1), "kode": resetCode, "password_baru": "AdminOpsUji123!"}
	call(anonymous, "POST", "/auth/recovery/reset", reset, 204)
	call(client, "GET", "/me", nil, 401)
	call(other, "GET", "/me", nil, 401)
	login(client, "AdminUji123!", 401)
	login(client, "AdminOpsUji123!", 204)
	call(anonymous, "POST", "/auth/recovery/reset", reset, 403)
	if authenticated.Load() != 2 {
		t.Fatalf("expected two authenticated SMTP messages, got %d", authenticated.Load())
	}
	// Restore the known dummy login; no operational account is touched.
	var id uint64
	if err = db.QueryRow(`SELECT id FROM akun WHERE username='admin-uji'`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if err = services.ResetAdminLocally(ctx, db, "admin-uji", "AdminUji123!"); err != nil {
		t.Fatal(err)
	}
	login(client, "AdminUji123!", 204)
	report := fmt.Sprintf("Database: %s\nMigrasi dua kali: lulus; 30 siswa dan 450 nilai tetap.\nHTTP: TCP loopback, cookie dan sesi nyata.\nSMTP: TCP loopback, STARTTLS, sertifikat diverifikasi, AUTH PLAIN.\nDua email diterima: verifikasi dan pemulihan.\nSertifikat tidak dipercaya dan kredensial salah ditolak.\nKode salah dan penggunaan ulang ditolak; dua sesi lama dicabut.\nPassword admin dummy dikembalikan ke nilai awal.\nTidak mengirim email eksternal dan tidak mengubah trust store Windows.\n", name)
	if err = os.WriteFile(filepath.Join(output, "hasil-uji.txt"), []byte(report), 0600); err != nil {
		t.Fatal(err)
	}
	t.Log("Migrasi/startup, SMTP STARTTLS/AUTH, penerimaan dua email dan pemulihan akun dummy lulus")
}
