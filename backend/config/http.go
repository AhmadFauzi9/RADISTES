package config

import (
	"fmt"
	"net"
	"os"
	"strconv"
)

func HTTP() (addr string, secureCookies bool, err error) {
	addr = os.Getenv("RADISTES_ADDR")
	if addr == "" {
		addr = "127.0.0.1:8080"
	}
	secureCookies = true
	if value := os.Getenv("RADISTES_SECURE_COOKIE"); value != "" {
		secureCookies, err = strconv.ParseBool(value)
		if err != nil {
			return "", false, fmt.Errorf("RADISTES_SECURE_COOKIE harus true atau false")
		}
	}
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return "", false, err
	}
	if !secureCookies && !net.ParseIP(host).IsLoopback() && host != "localhost" {
		return "", false, fmt.Errorf("cookie HTTP lokal memerlukan alamat loopback")
	}
	return addr, secureCookies, nil
}
