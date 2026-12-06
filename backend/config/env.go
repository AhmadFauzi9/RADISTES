package config

import (
	"errors"
	"io/fs"

	"radistes/backend/third_party/godotenv"
)

func LoadEnv() error {
	if err := godotenv.Load(".env"); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return errors.New("gagal membaca .env. Periksa izin berkas dan format KEY=VALUE")
	}
	return nil
}
