package config

import (
	"database/sql"
	"fmt"
	"net"
	"os"
	"strconv"
	"strings"
	"time"

	"radistes/backend/third_party/mysql"
)

func OpenDatabase() (*sql.DB, string, error) {
	cfg, err := databaseConfig()
	if err != nil {
		return nil, "", err
	}

	cfg.Timeout = 5 * time.Second
	cfg.ReadTimeout = 10 * time.Second
	cfg.WriteTimeout = 10 * time.Second
	connector, err := mysql.NewConnector(cfg)
	if err != nil {
		return nil, "", err
	}
	db := sql.OpenDB(connector)
	db.SetMaxOpenConns(12)
	db.SetMaxIdleConns(4)
	db.SetConnMaxLifetime(3 * time.Minute)
	return db, cfg.DBName, nil
}

func databaseConfig() (*mysql.Config, error) {
	if dsn := os.Getenv("RADISTES_DB_DSN"); dsn != "" {
		cfg, err := mysql.ParseDSN(dsn)
		if err != nil || cfg.DBName == "" {
			return nil, fmt.Errorf("RADISTES_DB_DSN tidak valid atau nama database belum diisi")
		}
		return cfg, nil
	}

	user := strings.TrimSpace(os.Getenv("DB_USER"))
	name := strings.TrimSpace(os.Getenv("DB_NAME"))
	if user == "" || name == "" {
		return nil, fmt.Errorf("isi DB_USER dan DB_NAME di .env atau environment")
	}
	host := strings.TrimSpace(os.Getenv("DB_HOST"))
	if host == "" {
		host = "127.0.0.1"
	}
	port := strings.TrimSpace(os.Getenv("DB_PORT"))
	if port == "" {
		port = "3306"
	}
	if value, err := strconv.ParseUint(port, 10, 16); err != nil || value == 0 {
		return nil, fmt.Errorf("DB_PORT harus berupa angka antara 1 dan 65535")
	}

	cfg := mysql.NewConfig()
	cfg.Net = "tcp"
	cfg.Addr = net.JoinHostPort(host, port)
	cfg.User = user
	cfg.Passwd = os.Getenv("DB_PASSWORD")
	cfg.DBName = name
	return cfg, nil
}
