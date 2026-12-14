// seed-dummy creates a persistent, separate database for manual RADISTER testing.
package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"radister/backend/config"
	"radister/backend/migrations"
	"radister/backend/seed"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
func run() error {
	database := flag.String("database", "radister_dummy_test_dev", "database baru berakhiran _test_dev")
	output := flag.String("out", "../data-uji", "folder manifest dan nilai harapan")
	flag.Parse()
	if err := config.LoadEnv(); err != nil {
		return err
	}
	keyPath := filepath.Join(*output, "radister-dummy-teacher.key")
	if err := os.MkdirAll(*output, 0700); err != nil {
		return err
	}
	// This key belongs only to the synthetic accounts, never the application's key.
	if err := os.Setenv("RADISTER_TEACHER_KEY_FILE", keyPath); err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	db, err := config.OpenDummyDatabase(ctx, *database)
	if err != nil {
		return err
	}
	defer db.Close()
	if err = migrations.Apply(ctx, db); err != nil {
		return err
	}
	manifest, err := seed.Scenario(ctx, db, *database)
	if err != nil {
		return err
	}
	raw, err := json.MarshalIndent(manifest, "", "  ")
	if err != nil {
		return err
	}
	if err = os.WriteFile(filepath.Join(*output, "radister-dummy.json"), raw, 0600); err != nil {
		return fmt.Errorf("database sudah terisi, tetapi manifest gagal ditulis: %w", err)
	}
	file, err := os.Create(filepath.Join(*output, "nilai-harapan.csv"))
	if err != nil {
		return err
	}
	writer := csv.NewWriter(file)
	writer.Write([]string{"NIS", "Nama", "Kelas", "Mata Pelajaran", "UH1", "UH2", "UH3", "UH4", "UH5", "STS", "Nilai Akhir"})
	for _, g := range manifest.Grades {
		row := []string{g.NIS, g.Name, manifest.Class, g.Subject}
		for _, v := range []float64{g.UH1, g.UH2, g.UH3, g.UH4, g.UH5, g.STS, g.Final} {
			row = append(row, strconv.FormatFloat(v, 'f', 0, 64))
		}
		writer.Write(row)
	}
	writer.Flush()
	err = writer.Error()
	if closeErr := file.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return err
	}
	fmt.Printf("Data dummy tersimpan di %s: 30 siswa, 3 guru, 15 mapel/penugasan, 450 nilai, 15 setoran.\n", *database)
	fmt.Printf("Manifest akun uji dan nilai harapan: %s\n", *output)
	return nil
}
