package config

import (
	"context"
	"crypto/tls"
	"fmt"
	"net"
	"net/smtp"
	"os"
	"path/filepath"
	"testing"
	"time"

	"radister/backend/third_party/godotenv"
)

// This opt-in probe authenticates and quits. It deliberately never issues MAIL,
// RCPT or DATA, so no message can be delivered to an external recipient.
func TestConfiguredSMTPConnection(t *testing.T) {
	if os.Getenv("RADISTER_SMTP_PROBE") != "1" {
		t.Skip("set RADISTER_SMTP_PROBE=1 to check configured SMTP without sending mail")
	}
	values, err := godotenv.Read("../.env")
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"RADISTER_SMTP_ADDR", "RADISTER_SMTP_FROM", "RADISTER_SMTP_USERNAME", "RADISTER_SMTP_PASSWORD"} {
		t.Setenv(key, values[key])
	}
	mailer, ok := RecoveryMailer().(recoverySMTP)
	if !ok {
		t.Fatal("Konfigurasi SMTP belum valid")
	}
	output := filepath.Join("..", "..", "data-uji", "operasional", "smtp-konfigurasi.txt")
	phases := "Probe SMTP konfigurasi; tidak mengirim MAIL/RCPT/DATA.\n"
	failure := func(stage string, err error) {
		t.Helper()
		phases += fmt.Sprintf("%s: gagal (%T).\n", stage, err)
		_ = os.WriteFile(output, []byte(phases), 0600)
		t.Fatalf("%s gagal (%T); tidak ada email yang dikirim", stage, err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	dialer := &net.Dialer{Timeout: 6 * time.Second}
	tlsConfig := &tls.Config{ServerName: mailer.host, MinVersion: tls.VersionTLS12}
	var connection net.Conn
	if mailer.implicitTLS {
		connection, err = (&tls.Dialer{NetDialer: dialer, Config: tlsConfig}).DialContext(ctx, "tcp", mailer.address)
	} else {
		connection, err = dialer.DialContext(ctx, "tcp", mailer.address)
	}
	if err != nil {
		failure("Koneksi TCP/TLS", err)
	}
	defer connection.Close()
	phases += "Koneksi TCP: lulus.\n"
	connection.SetDeadline(time.Now().Add(10 * time.Second))
	client, err := smtp.NewClient(connection, mailer.host)
	if err != nil {
		failure("Salam SMTP", err)
	}
	defer client.Close()
	if !mailer.implicitTLS {
		if err = client.StartTLS(tlsConfig); err != nil {
			failure("STARTTLS/sertifikat", err)
		}
	}
	phases += "TLS dan verifikasi sertifikat: lulus.\n"
	if mailer.username != "" {
		if err = client.Auth(smtp.PlainAuth("", mailer.username, mailer.password, mailer.host)); err != nil {
			failure("Autentikasi SMTP", err)
		}
		phases += "Autentikasi SMTP: lulus.\n"
	} else {
		phases += "SMTP tidak dikonfigurasi memakai autentikasi.\n"
	}
	if err = client.Quit(); err != nil {
		failure("QUIT", err)
	}
	phases += "QUIT: lulus. Tidak ada pesan dikirim; penerimaan email eksternal belum diuji.\n"
	if err = os.WriteFile(output, []byte(phases), 0600); err != nil {
		t.Fatal(err)
	}
	t.Log("Koneksi, TLS dan autentikasi SMTP konfigurasi lulus tanpa mengirim email")
}
