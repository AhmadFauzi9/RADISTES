package seed

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"strings"

	"radistes/backend/helper"
	"radistes/backend/services"
)

type DummyAccount struct {
	Username string `json:"username"`
	Password string `json:"password"`
	Role     string `json:"peran"`
	Code     string `json:"kode_guru,omitempty"`
}
type DummyGrade struct {
	NIS                                 string `json:"nis"`
	Name                                string `json:"nama"`
	Subject                             string `json:"mapel"`
	UH1, UH2, UH3, UH4, UH5, STS, Final float64
}
type DummyManifest struct {
	Database    string         `json:"database"`
	Year        string         `json:"tahun_ajaran"`
	Semester    string         `json:"semester"`
	Class       string         `json:"kelas"`
	Students    int            `json:"jumlah_siswa"`
	Subjects    int            `json:"jumlah_mapel"`
	Assignments int            `json:"jumlah_penugasan"`
	Accounts    []DummyAccount `json:"akun_dummy"`
	Grades      []DummyGrade   `json:"nilai_harapan"`
}

var dummySubjects = []struct{ id, name, code string }{
	{"dummy-qh", "Al-Qur'an Hadis", "QH"}, {"dummy-aa", "Akidah Akhlak", "AA"}, {"dummy-fik", "Fikih", "FIK"}, {"dummy-ski", "Sejarah Kebudayaan Islam", "SKI"},
	{"dummy-pkn", "Pendidikan Pancasila", "PKN"}, {"dummy-bid", "Bahasa Indonesia", "BID"}, {"dummy-bar", "Bahasa Arab", "BAR"}, {"dummy-mtk", "Matematika", "MTK"},
	{"dummy-ipa", "Ilmu Pengetahuan Alam", "IPA"}, {"dummy-ips", "Ilmu Pengetahuan Sosial", "IPS"}, {"dummy-big", "Bahasa Inggris", "BIG"},
	{"dummy-sbk", "Seni Budaya", "SBK"}, {"dummy-pjok", "Pendidikan Jasmani, Olahraga dan Kesehatan", "PJOK"}, {"dummy-prk", "Prakarya", "PRK"}, {"dummy-info", "Informatika", "INFO"},
}

// Scenario is explicitly for an otherwise empty test database, never normal startup.
// It writes the whole scenario in one transaction, including drafts and submissions.
func Scenario(ctx context.Context, db *sql.DB, database string) (DummyManifest, error) {
	result := DummyManifest{Database: database, Year: "2026/2027", Semester: "GANJIL", Class: "7A", Students: 30, Subjects: 15, Assignments: 15}
	if !strings.HasSuffix(database, "_test_dev") {
		return result, fmt.Errorf("data dummy hanya boleh disimpan ke database _test_dev")
	}
	var actual string
	if err := db.QueryRowContext(ctx, "SELECT DATABASE()").Scan(&actual); err != nil {
		return result, err
	}
	if actual != database {
		return result, fmt.Errorf("database koneksi berbeda dari target dummy")
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return result, err
	}
	defer tx.Rollback()
	for _, table := range []string{"akun", "guru", "siswa", "tahun_ajaran", "master_kelas", "rombel", "master_mata_pelajaran"} {
		var count int
		if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM "+table).Scan(&count); err != nil {
			return result, err
		}
		if count != 0 {
			return result, fmt.Errorf("database dummy harus kosong; tabel %s sudah berisi data, tidak ada data yang ditimpa", table)
		}
	}
	exec := func(query string, args ...any) error { _, err := tx.ExecContext(ctx, query, args...); return err }
	insert := func(query string, args ...any) (int64, error) {
		r, e := tx.ExecContext(ctx, query, args...)
		if e != nil {
			return 0, e
		}
		return r.LastInsertId()
	}
	year, err := insert(`INSERT INTO tahun_ajaran(nama) VALUES('2026/2027')`)
	if err != nil {
		return result, err
	}
	period, err := insert(`INSERT INTO periode_penilaian(tahun_ajaran_id,semester,jenis) VALUES(?,'GANJIL','STS')`, year)
	if err != nil {
		return result, err
	}
	class, err := insert(`INSERT INTO rombel(tahun_ajaran_id,kode) VALUES(?,'7A')`, year)
	if err != nil {
		return result, err
	}
	if err = exec(`INSERT INTO master_kelas(kode) VALUES('7A')`); err != nil {
		return result, err
	}
	if err = exec(`INSERT INTO pengaturan_tahun_ajaran(id,tahun_ajaran_id) VALUES(1,?)`, year); err != nil {
		return result, err
	}
	result.Accounts = []DummyAccount{{Username: "admin-uji", Password: "AdminUji123!", Role: "Admin"}, {Username: "budi", Password: "Budi01", Role: "Wali Kelas dan Guru Mapel", Code: "901"}, {Username: "siti", Password: "Siti02", Role: "Guru Mapel", Code: "902"}, {Username: "fahri", Password: "Fahr03", Role: "Guru Mapel", Code: "903"}}
	teachers := []struct{ code, name string }{{"901", "Budi Guru Uji, S.Pd."}, {"902", "Siti Guru Uji, S.Pd."}, {"903", "Ah. Fahri Guru Uji, S.Pd."}}
	teacherIDs := make([]int64, 3)
	for i, account := range result.Accounts {
		var teacher any
		var encrypted []byte
		if i > 0 {
			t := teachers[i-1]
			id, e := insert(`INSERT INTO guru(kode,kode_kurikulum,nama) VALUES(?,?,?)`, "dummy-guru-"+t.code, t.code, t.name)
			if e != nil {
				return result, e
			}
			teacherIDs[i-1] = id
			if err = exec(`INSERT INTO kontak_guru(guru_id,telepon) VALUES(?,?)`, id, "08000000"+t.code); err != nil {
				return result, err
			}
			teacher = id
			encrypted, e = helper.EncryptTeacherPassword("dummy-guru-"+t.code, account.Password)
			if e != nil {
				return result, e
			}
		}
		var salt [16]byte
		if _, err = rand.Read(salt[:]); err != nil {
			return result, err
		}
		hash, e := services.PasswordHash(account.Password, salt[:])
		if e != nil {
			return result, e
		}
		name := "Administrator Data Uji"
		if i > 0 {
			name = teachers[i-1].name
		}
		if err = exec(`INSERT INTO akun(guru_id,username,nama,is_admin,salt,password_hash,password_guru_terenkripsi) VALUES(?,?,?,?,?,?,?)`, teacher, account.Username, name, i == 0, salt[:], hash, encrypted); err != nil {
			return result, err
		}
	}
	if err = exec(`INSERT INTO penugasan_wali(periode_id,rombel_id,guru_id) VALUES(?,?,?)`, period, class, teacherIDs[0]); err != nil {
		return result, err
	}
	for i, s := range dummySubjects {
		if err = exec(`INSERT INTO master_mata_pelajaran(id,nama,kode,aktif,urutan) VALUES(?,?,?,TRUE,?)`, s.id, s.name, s.code, i); err != nil {
			return result, err
		}
	}
	if err = exec(`UPDATE status_master_mata_pelajaran SET terinisialisasi=TRUE,revisi=1 WHERE id=1`); err != nil {
		return result, err
	}
	students := make([]struct {
		id        int64
		nis, name string
	}, 30)
	for i := 1; i <= 30; i++ {
		name := fmt.Sprintf("SISWA UJI %02d", i)
		if i == 8 {
			name = "SISWA UJI 08 MUHAMMAD ABDURRAHMAN NAMA PANJANG UNTUK PEMERIKSAAN RAPORT"
		}
		nis := fmt.Sprintf("99%04d", i)
		lp := "L"
		if i%2 == 0 {
			lp = "P"
		}
		id, e := insert(`INSERT INTO siswa(nis,nisn,nama,lp,keterangan,tempat_lahir,tanggal_lahir,nama_orang_tua) VALUES(?,?,?,?,?,'Kota Uji','2013-01-15',?)`, nis, fmt.Sprintf("99%08d", i), name, lp, "Data dummy pengujian", fmt.Sprintf("ORANG TUA UJI %02d", i))
		if e != nil {
			return result, e
		}
		students[i-1] = struct {
			id        int64
			nis, name string
		}{id, nis, name}
		if err = exec(`INSERT INTO keanggotaan_rombel(periode_id,rombel_id,siswa_id,urutan) VALUES(?,?,?,?)`, period, class, id, i); err != nil {
			return result, err
		}
		note := "Data fiktif: pertahankan kedisiplinan dan semangat belajar."
		if i == 8 {
			note = strings.Repeat("Data uji catatan panjang: tingkatkan ketelitian, kerja sama, dan tanggung jawab. ", 3)
		}
		support := map[string]any{"absensi": map[string]int{"sakit": i % 3, "izin": i % 2, "alpa": 0}, "pengembanganDiri": map[string]string{"jenis": "Pramuka", "nilai": "A", "keterangan": "Baik sekali"}, "akhlak": map[string]any{"kelakuan": map[string]string{"ket": "Baik"}, "kerajinan": map[string]string{"ket": "Baik"}, "kerapian": map[string]string{"ket": "Baik"}}, "catatanWali": note}
		raw, e := json.Marshal(support)
		if e != nil {
			return result, e
		}
		if err = exec(`INSERT INTO data_pendukung_raport(periode_id,rombel_id,siswa_id,data_json,revisi) VALUES(?,?,?,?,1)`, period, class, id, string(raw)); err != nil {
			return result, err
		}
	}
	for j, s := range dummySubjects {
		assignment, e := insert(`INSERT INTO penugasan_guru_mapel(periode_id,guru_id,rombel_id,mapel_kode) VALUES(?,?,?,?)`, period, teacherIDs[j%3], class, s.id)
		if e != nil {
			return result, e
		}
		if err = exec(`INSERT INTO draft_penilaian(penugasan_id,revisi,revisi_terkirim) VALUES(?,1,1)`, assignment); err != nil {
			return result, err
		}
		submission, e := insert(`INSERT INTO setoran_nilai(penugasan_id,revisi,dikirim_pada) VALUES(?,1,UTC_TIMESTAMP(6))`, assignment)
		if e != nil {
			return result, e
		}
		for i, student := range students {
			base := float64(65 + (i*7+j*3)%31)
			values := [6]float64{base - 4, base - 2, base, base + 2, base + 4, base}
			if i < 4 {
				base = []float64{0, 50, 70, 100}[i]
				values = [6]float64{base, base, base, base, base, base}
			}
			total := 0.0
			for k, v := range values {
				values[k] = math.Max(0, math.Min(100, v))
				total += values[k]
			}
			final := math.Round(total / 6)
			if err = exec(`INSERT INTO draft_nilai(penugasan_id,siswa_id,uh1,uh2,uh3,uh4,uh5,sts) VALUES(?,?,?,?,?,?,?,?)`, assignment, student.id, values[0], values[1], values[2], values[3], values[4], values[5]); err != nil {
				return result, err
			}
			if err = exec(`INSERT INTO detail_setoran_nilai(setoran_id,siswa_id,uh1,uh2,uh3,uh4,uh5,sts,rata_rata) VALUES(?,?,?,?,?,?,?,?,?)`, submission, student.id, values[0], values[1], values[2], values[3], values[4], values[5], final); err != nil {
				return result, err
			}
			if err = exec(`INSERT INTO nilai_leger(periode_id,rombel_id,siswa_id,mapel_kode,nilai,setoran_id) VALUES(?,?,?,?,?,?)`, period, class, student.id, s.id, final, submission); err != nil {
				return result, err
			}
			result.Grades = append(result.Grades, DummyGrade{student.nis, student.name, s.name, values[0], values[1], values[2], values[3], values[4], values[5], final})
		}
	}
	settings := map[string]string{"namaMadrasah": "MTs DATA UJI RADISTES - FIKTIF", "yayasan": "YAYASAN DATA DUMMY", "nsm": "000000000000", "npsn": "00000000", "alamatKop": "Jalan Data Uji Nomor 1, Kota Fiktif", "alamatLengkap": "Jalan Data Uji Nomor 1, Kota Fiktif", "judulRaport": "LAPORAN HASIL SUMATIF TENGAH SEMESTER", "semester": "GANJIL", "ujian": "STS", "tglRaport": "13 Desember 2026", "titimangsa": "Kota Fiktif", "kepalaMadrasah": "Kepala Madrasah Uji, M.Pd.", "nipyKepala": "00000000000001", "logoKop": dummyImage(false), "ttdKepala": dummyImage(true), "wajibPengembanganDiri": "true", "wajibAkhlak": "true", "wajibAbsensi": "true", "wajibCatatanWali": "true"}
	raw, e := json.Marshal(settings)
	if e != nil {
		return result, e
	}
	if err = exec(`UPDATE pengaturan_raport SET revisi=1 WHERE id=1`); err != nil {
		return result, err
	}
	// Parts remain small enough for installations with a small packet limit.
	for index, start := 0, 0; start < len(raw); index, start = index+1, start+16000 {
		end := start + 16000
		if end > len(raw) {
			end = len(raw)
		}
		if err = exec(`INSERT INTO pengaturan_raport_bagian(pengaturan_id,urutan,data_bagian) VALUES(1,?,?)`, index, string(raw[start:end])); err != nil {
			return result, err
		}
	}
	if err = exec(`INSERT INTO pengaturan_wali_permanen(guru_id,revisi,nipy) VALUES(?,1,'00000000000901')`, teacherIDs[0]); err != nil {
		return result, err
	}
	if err = exec(`INSERT INTO pengaturan_wali_permanen_bagian(guru_id,urutan,data_bagian) VALUES(?,0,?)`, teacherIDs[0], dummyImage(true)); err != nil {
		return result, err
	}
	if err = tx.Commit(); err != nil {
		return result, err
	}
	return result, nil
}

func dummyImage(signature bool) string {
	width, height := 180, 180
	if signature {
		width, height = 600, 160
	}
	canvas := image.NewNRGBA(image.Rect(0, 0, width, height))
	if !signature {
		for y := 12; y < 168; y++ {
			for x := 12; x < 168; x++ {
				if (x-90)*(x-90)+(y-90)*(y-90) < 76*76 {
					canvas.SetNRGBA(x, y, color.NRGBA{R: 33, G: 82, B: 150, A: 255})
				}
			}
		}
		for y := 50; y < 130; y++ {
			for x := 52; x < 128; x++ {
				if x < 62 || y > 117 || x > 116 {
					canvas.SetNRGBA(x, y, color.NRGBA{R: 255, G: 255, B: 255, A: 255})
				}
			}
		}
	} else {
		for x := 30; x < 570; x++ {
			y := 80 + int(35*math.Sin(float64(x)/29))
			for d := -2; d <= 2; d++ {
				canvas.SetNRGBA(x, y+d, color.NRGBA{R: 20, G: 35, B: 70, A: 255})
			}
		}
	}
	var data bytes.Buffer
	_ = png.Encode(&data, canvas)
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(data.Bytes())
}
