package app

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"time"

	"radistes/backend/config"
	"radistes/backend/migrations"
	"radistes/backend/routes"
	"radistes/backend/seed"
	"radistes/backend/services"
)

func Run(args []string) error {
	const usage = "perintah: serve, migrate, seed-admin, seed-demo, atau reset-admin"
	command := "serve"
	if len(args) > 1 {
		return errors.New(usage)
	}
	if len(args) == 1 {
		command = args[0]
	}
	switch command {
	case "serve", "migrate", "seed-admin", "seed-superuser", "seed-demo", "reset-admin", "reset-superuser":
	default:
		return errors.New(usage)
	}
	if err := config.LoadEnv(); err != nil {
		return err
	}
	db, database, err := config.OpenDatabase()
	if err != nil {
		return err
	}
	defer db.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	if err := db.PingContext(ctx); err != nil {
		return err
	}
	switch command {
	case "migrate":
		if err := migrations.Apply(ctx, db); err != nil {
			return err
		}
		log.Print("Migrasi RADISTES selesai.")
		return nil
	case "seed-admin", "seed-superuser":
		return prepareAdmin(ctx, db, database, true)
	case "reset-admin", "reset-superuser":
		username, valid := services.NormalizeUsername(os.Getenv("RADISTES_RESET_USERNAME"))
		if !valid {
			return errors.New("isi RADISTES_RESET_USERNAME dengan username Admin aktif")
		}
		if err := migrations.Apply(ctx, db); err != nil {
			return err
		}
		if err := services.ResetAdminLocally(ctx, db, username, os.Getenv("RADISTES_RESET_PASSWORD")); err != nil {
			return err
		}
		log.Printf("Password Admin %s di database %s direset. Daftarkan ulang pemulihan akun dari Profil.", username, database)
		return nil
	case "seed-demo":
		if err := seed.Demo(ctx, db, database, os.Getenv("RADISTES_DEMO_PASSWORD")); err != nil {
			return err
		}
		log.Print("Data uji satu rombel berhasil dibuat.")
		return nil
	default:
		if err := migrations.Apply(ctx, db); err != nil {
			return fmt.Errorf("siapkan skema database %s: %w", database, err)
		}
		if err := prepareAdmin(ctx, db, database, false); err != nil {
			return err
		}
		cancel()
		return serve(db)
	}
}

func prepareAdmin(ctx context.Context, db *sql.DB, database string, manual bool) error {
	name := adminEnv("NAME")
	username := adminEnv("USERNAME")
	password := adminEnv("PASSWORD")
	if !manual && name == "" && username == "" && password == "" {
		name, username, password = "jipau", "jipau", "jipau123"
	}

	created, err := seed.Superuser(ctx, db, name, username, password)
	if err != nil {
		return fmt.Errorf("seed Admin: %w", err)
	}
	if created {
		log.Printf("Admin pertama berhasil dibuat di database %s.", database)
	} else {
		log.Printf("Admin sudah tersedia di database %s. Gunakan akun yang ada untuk login.", database)
	}
	return nil
}

func adminEnv(suffix string) string {
	if value := os.Getenv("RADISTES_ADMIN_" + suffix); value != "" {
		return value
	}
	return os.Getenv("RADISTES_SUPERUSER_" + suffix)
}

func serve(db *sql.DB) error {
	addr, secureCookies, err := config.HTTP()
	if err != nil {
		return err
	}
	app := &http.Server{
		Addr: addr, Handler: routes.New(db, secureCookies),
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 15 * time.Second, IdleTimeout: time.Minute,
	}
	stopping, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	done := make(chan error, 1)
	go func() {
		log.Printf("API RADISTES mendengarkan di %s", addr)
		done <- app.ListenAndServe()
	}()
	select {
	case <-stopping.Done():
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		return app.Shutdown(ctx)
	case err := <-done:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	}
}
