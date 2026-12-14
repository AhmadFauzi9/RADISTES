# RADISTER - Raport Digital STS (Sumatif Tengah Semester)

Nama aplikasi dan logo sekarang **RADISTER**. Gunakan logo lokal pada `frontend/public/logo` dan launcher `START_RADISTER.bat`. Launcher lama tetap tersedia untuk kompatibilitas. Identitas teknis instalasi yang sudah ada—nama database, modul Go, variabel `RADISTER_*`, cookie sesi, penyimpanan browser, kunci enkripsi dan alamat repositori—tetap digunakan agar akun/data serta operasi yang belum selesai tidak terputus. Pergantian merek tidak mengubah isi arsip atau data sekolah yang sudah tersimpan. Setelah memperbarui kode, jalankan ulang backend Go dan muat ulang browser agar pesan server serta sidik template terbaru ikut digunakan.

**Cakupan:** gambaran aplikasi dan cara menjalankan lingkungan pengembangan. **Status:** dokumen ini bukan bukti bahwa seluruh alur sudah terhubung atau siap produksi. Periksa [status per menu](docs/menu/README.md) dan [Master Plan](master%20plan.md) sebelum menggunakan daftar fitur sebagai dasar pekerjaan.
**MTs AL AMIRIYYAH - BLOKAGUNG TEGALSARI BANYUWANGI**

Aplikasi pengelolaan Leger Nilai dan Cetak Raport STS. Antarmuka menggunakan **Next.js**, **Tailwind CSS**, dan **Font Awesome**. API Go dan migrasi MariaDB berada di `backend/`.

Mulai dari [Panduan Menu RADISTER](docs/menu/README.md). Berkas di `docs/menu/` diberi nomor sesuai urutan baca, dimulai dari [01 Login dan Setup](docs/menu/01-login-dan-setup.md). Untuk menyiapkan backend, baca [Panduan Backend Go](backend/README.md).

---

## Struktur proyek

| Lokasi                                                                   | Tanggung jawab                                                |
| ------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `frontend/src/app/`                                                      | Halaman dan rute antarmuka.                                   |
| `frontend/src/components/`, `frontend/src/context/`, `frontend/src/lib/` | Komponen, state, pemanggil API, dan pengolahan data frontend. |
| `backend/routes/`, `backend/controllers/`                                | Pendaftaran dan penanganan permintaan API.                    |
| `backend/services/`, `backend/models/`, `backend/migrations/`            | Aturan aplikasi, akses data, dan migrasi database.            |
| `docs/menu/`                                                             | Panduan penggunaan dan catatan integrasi per menu.            |

---

## Menjalankan lingkungan pengembangan

1. Siapkan Go, Node.js, dependensi frontend, dan database sesuai [panduan backend](backend/README.md). Pastikan konfigurasi menunjuk ke database yang memang akan dipakai.
2. Klik ganda file **`START_RADISTER.bat`**, atau buka terminal/CMD lalu jalankan:
   ```bash
   cd c:\xampp\htdocs\RADISTER\frontend
   npm run dev
   ```
3. Buka browser di **`http://localhost:3002`**.
4. Untuk menjalankan API, buka terminal lain di folder `backend` dan jalankan `go run main.go`. Migrasi dan pembuatan Admin pertama berjalan otomatis; jika Admin sudah ada, pembuatan akun dilewati. Lihat kredensial awal dan pengaturan koneksi di [Panduan Backend Go](backend/README.md).

Setiap `pnpm dev` atau `npm run dev` melalui skrip proyek membuat direktori kompilasi `.next-dev-<id>` yang berbeda. Untuk menjalankan server kedua, gunakan port lain, misalnya `pnpm dev --port 13002`. Direktori tersebut tetap ada setelah server dihentikan; periksa proses yang masih aktif sebelum membersihkan cache lama. Build dan server produksi tetap memakai `.next`. Menjalankan `next dev` secara langsung melewati perlindungan ini; gunakan skrip proyek.

---

## Status alur dan penyimpanan

Alur yang dituju adalah penyiapan data, pengisian dan pengiriman nilai, pemeriksaan Leger, lalu pratinjau dan cetak raport. Target awal adalah satu rombel dan satu periode STS; tahap dan kriteria penyelesaiannya ditetapkan dalam [Master Plan](master%20plan.md).

Login dan pengelolaan akun menggunakan Go. Sebagian data akademik masih menggunakan frontend: biodata, pengaturan dan penugasan tertentu tersimpan di browser, sedangkan nilai dan kunci Leger masih di memori aplikasi. Hasil di satu sesi belum membuktikan bahwa data tersebut tersimpan di server atau dapat dilihat dari perangkat lain. Lihat [status per menu](docs/menu/README.md) dan [alur penggunaan](docs/workflow-radister.md).

Kode frontend menyediakan pratinjau dan keluaran raport; kesesuaian keluaran A4, termasuk cetak massal dan tanda tangan, harus diperiksa melalui pengujian aktual. Tidak ada hasil uji cetak yang dicatat dalam README ini.
