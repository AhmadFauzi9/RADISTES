package config

import (
	"context"
	"database/sql"
	"fmt"
	"regexp"
	"strings"
	"time"

	"radistes/backend/third_party/mysql"
)

// OpenDummyDatabase creates a separate test database on the configured server.
// It never changes the configured application database or its environment file.
func OpenDummyDatabase(ctx context.Context, name string) (*sql.DB, error) {
	if !regexp.MustCompile(`^[a-z][a-z0-9_]{0,54}_test_dev$`).MatchString(name) {
		return nil, fmt.Errorf("nama database dummy harus berakhiran _test_dev dan hanya berisi huruf kecil, angka, garis bawah")
	}
	cfg, err := databaseConfig()
	if err != nil {
		return nil, err
	}
	if strings.EqualFold(cfg.DBName, name) {
		return nil, fmt.Errorf("database dummy harus berbeda dari database aplikasi yang dikonfigurasi")
	}
	cfg.DBName = ""
	cfg.Timeout = 5 * time.Second
	cfg.ReadTimeout = 15 * time.Second
	cfg.WriteTimeout = 15 * time.Second
	connector, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, err
	}
	server := sql.OpenDB(connector)
	_, err = server.ExecContext(ctx, "CREATE DATABASE IF NOT EXISTS `"+name+"` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
	server.Close()
	if err != nil {
		return nil, err
	}
	cfg.DBName = name
	connector, err = mysql.NewConnector(cfg)
	if err != nil {
		return nil, err
	}
	db := sql.OpenDB(connector)
	db.SetMaxOpenConns(4)
	return db, nil
}
