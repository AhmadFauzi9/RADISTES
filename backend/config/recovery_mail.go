package config

import (
	"context"
	"crypto/tls"
	"fmt"
	"net"
	"net/smtp"
	"os"
	"time"

	"radistes/backend/services"
)

type recoverySMTP struct {
	address, host, from, username, password string
	implicitTLS                             bool
}

func RecoveryMailer() services.RecoveryMailer {
	address := os.Getenv("RADISTES_SMTP_ADDR")
	host, port, err := net.SplitHostPort(address)
	from, valid := services.RecoveryEmailAddress(os.Getenv("RADISTES_SMTP_FROM"))
	username, password := os.Getenv("RADISTES_SMTP_USERNAME"), os.Getenv("RADISTES_SMTP_PASSWORD")
	if err != nil || host == "" || !valid || (username == "") != (password == "") {
		return nil
	}
	return recoverySMTP{address: address, host: host, from: from, username: username, password: password, implicitTLS: port == "465"}
}

func (m recoverySMTP) SendCode(ctx context.Context, to, subject, code string) error {
	dialer := &net.Dialer{Timeout: 6 * time.Second}
	tlsConfig := &tls.Config{ServerName: m.host, MinVersion: tls.VersionTLS12}
	var connection net.Conn
	var err error
	if m.implicitTLS {
		connection, err = (&tls.Dialer{NetDialer: dialer, Config: tlsConfig}).DialContext(ctx, "tcp", m.address)
	} else {
		connection, err = dialer.DialContext(ctx, "tcp", m.address)
	}
	if err != nil {
		return err
	}
	defer connection.Close()
	deadline := time.Now().Add(10 * time.Second)
	if earlier, ok := ctx.Deadline(); ok && earlier.Before(deadline) {
		deadline = earlier
	}
	if err := connection.SetDeadline(deadline); err != nil {
		return err
	}
	client, err := smtp.NewClient(connection, m.host)
	if err != nil {
		return err
	}
	defer client.Close()
	if !m.implicitTLS {
		if err := client.StartTLS(tlsConfig); err != nil {
			return err
		}
	}
	if m.username != "" {
		if err := client.Auth(smtp.PlainAuth("", m.username, m.password, m.host)); err != nil {
			return err
		}
	}
	if err := client.Mail(m.from); err != nil {
		return err
	}
	if err := client.Rcpt(to); err != nil {
		return err
	}
	writer, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := fmt.Fprintf(writer, "From: RADISTES <%s>\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nKode RADISTES Anda: %s\r\n\r\nKode ini berlaku 5 menit. Abaikan pesan ini jika Anda tidak meminta kode.\r\n", m.from, to, subject, code); err != nil {
		return err
	}
	if err := writer.Close(); err != nil {
		return err
	}
	return client.Quit()
}
