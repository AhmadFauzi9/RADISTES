# Backend Go RADISTER

Dataset manual satu rombel yang lengkap tersedia melalui `go run ./cmd/seed-dummy`. Perintah ini membuat database uji terpisah dan menolak data pokok yang sudah ada; tidak berjalan pada startup normal. Lihat [isi dataset, akun dan cara menjalankan aplikasi dummy](../data-uji/README.md).

**Cakupan:** konfigurasi, operasi, dan pengujian backend pengembangan. Perintah yang ditampilkan adalah petunjuk, bukan catatan bahwa perintah telah dijalankan pada lingkungan saat ini. Startup menjalankan migrasi dan dapat membuat akun awal; periksa database sasaran sebelum menjalankannya.

Backend dibangun mengikuti [Master Plan Backend Go](../master%20plan.md), dengan target awal satu rombel dan satu periode STS. Kode fondasi mencakup sesi server, daftar periode dan rombel, baca siswa, edit biodata, dan impor biodata. Ketersediaan API tidak berarti semua halaman sudah terhubung; lihat [status per menu](../docs/menu/README.md) dan [panduan perilaku frontend](../docs/perilaku-frontend-radister.md).

## Struktur backend

| Lokasi                     | Tanggung jawab                                                               |
| -------------------------- | ---------------------------------------------------------------------------- |
| `main.go`, `internal/app/` | Titik masuk, perintah CLI, dan pengelolaan server.                           |
| `config/`, `routes/`       | Konfigurasi database dan HTTP serta pendaftaran endpoint.                    |
| `controllers/`             | Menerima permintaan, memvalidasi input, dan mengembalikan respons per fitur. |
| `models/`, `services/`     | Model dan query data serta logika autentikasi.                               |
| `middleware/`, `helper/`   | Pemeriksaan sesi, perlindungan permintaan lintas asal, dan respons JSON.     |
| `migrations/`, `seed/`     | Migrasi database dan data sintetis untuk pengujian.                          |

## Dependensi dan aset lokal

Nama modul Go adalah `radister/backend` sesuai `go.mod`. Impor seperti `radister/backend/helper`, `radister/backend/models`, dan `radister/backend/services` menunjuk ke folder `helper/`, `models/`, dan `services/` di dalam `backend/`.

Kode pihak ketiga Go disimpan sebagai paket lokal di `backend/third_party/`. `go run .` dan `go test ./...` membaca paket tersebut langsung dari proyek tanpa mengunduh modul.

| Impor lokal                                 | Sumber dan versi                                                                                              |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `radister/backend/third_party/mysql`        | [Go MySQL Driver v1.9.3](https://github.com/go-sql-driver/mysql/tree/v1.9.3) untuk koneksi MySQL dan MariaDB. |
| `radister/backend/third_party/godotenv`     | [godotenv v1.5.1](https://github.com/joho/godotenv/tree/v1.5.1) untuk membaca `.env`.                         |
| `radister/backend/third_party/edwards25519` | [edwards25519 v1.1.0](https://filippo.io/edwards25519) yang digunakan oleh driver MySQL.                      |

Saat memperbarui paket, salin versi baru ke folder yang sama beserta lisensinya, sesuaikan impor antarpaket ke jalur lokal, lalu jalankan build dan tes dengan `GOPROXY=off`.

Font Awesome dan berkas font-nya dimuat dari `frontend/public/vendor/fontawesome/`. Paket JavaScript dibaca dari `frontend/node_modules/` setelah instalasi.

## Jalankan secara lokal

1. Siapkan Go 1.24.0 atau lebih baru dan database MariaDB yang akan dipakai, misalnya `radister`. MariaDB 10.4.32 dari XAMPP adalah lingkungan uji yang pernah didokumentasikan, bukan hasil pemeriksaan lingkungan saat ini.
2. Salin `.env.example` ke `.env` jika berkas lokal belum ada. Isi `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, dan `DB_NAME` sesuai koneksi MariaDB. Sandi kosong boleh dipakai untuk akun lokal tanpa sandi. Backend membaca `.env` dari folder tempat perintah dijalankan. Variabel yang sudah diatur di terminal tetap diprioritaskan. Konfigurasi lama `RADISTER_DB_DSN` masih dapat digunakan dan, jika terisi, dipakai sebagai koneksi lengkap.
3. Jalankan perintah berikut dari folder `backend/`.

   ```powershell
   go run main.go
   ```

   Backend menerapkan migrasi lalu membuat satu akun Superadmin melalui seed. Isi `RADISTER_SUPERADMIN_PASSWORD` sebelum startup pertama. Admin lama dipertahankan; Superadmin yang sudah ada tidak direset.

`go run main.go`, `go run . serve`, dan `go run ./cmd/radister` menjalankan startup yang sama. Alamat API mengikuti `RADISTER_ADDR`. `.env.example` memakai `127.0.0.1:8081` agar cocok dengan proxy Next.js. Cookie HTTP tanpa atribut Secure hanya diizinkan pada alamat loopback.

## Perintah manual untuk pengembangan

`go run . migrate` menjalankan migrasi saja. Untuk menguji portal dengan data sintetis 7A, jalankan perintah berikut pada database pengembangan kosong berakhiran `_dev`. Seeder demo mencetak ID rombel dan periode.

```powershell
go run . migrate
$radisterDemoPassword = Read-Host -AsSecureString 'Sandi akun uji'
$env:RADISTER_DEMO_PASSWORD = [System.Net.NetworkCredential]::new('', $radisterDemoPassword).Password
go run . seed-demo
Remove-Item Env:RADISTER_DEMO_PASSWORD
```

## Buat Superadmin pertama saat startup

Jalankan `go run .` dari folder `backend/`. Startup membuat satu **Superadmin** dengan username bawaan `superadmin`; password awal wajib diisi melalui `RADISTER_SUPERADMIN_PASSWORD`, tanpa password bawaan. Nama dan username dapat diatur dengan `RADISTER_SUPERADMIN_NAME` dan `RADISTER_SUPERADMIN_USERNAME`. Jika username sudah dipakai akun lain, pilih username seed berbeda. Admin lama tidak dinaikkan perannya. Startup berikutnya mempertahankan akun Superadmin yang sudah dibuat, termasuk kredensial yang telah diganti melalui Profil. Hak hapus permanen akun guru hanya diberikan kepada Superadmin; hak Admin biasa tetap tersedia.

Contoh `backend/.env` untuk startup pertama:

```dotenv
RADISTER_SUPERADMIN_NAME=Superadmin
RADISTER_SUPERADMIN_USERNAME=superadmin
RADISTER_SUPERADMIN_PASSWORD=isi_password_pilihan_anda
```

Ganti nilai contoh password dengan password Anda sebelum menjalankan `go run .`. Setelah akun dibuat, password seed boleh dihapus dari `.env`. Konfigurasi di bawah tetap tersedia untuk perintah manual `seed-admin`, yang membuat Admin biasa jika belum tersedia; tidak membuat Superadmin kedua.

Untuk membuat Admin biasa secara manual pada database yang sudah dimigrasi dan belum memiliki Admin/Superadmin, gunakan blok berikut. Username memakai 3–64 karakter dan password minimal 8 karakter. Perintah ini berbeda dari seed Superadmin saat startup.

```powershell
$env:RADISTER_ADMIN_NAME = Read-Host 'Nama lengkap Admin'
$env:RADISTER_ADMIN_USERNAME = Read-Host 'Username Admin'
$radisterPassword = Read-Host 'Password Admin' -AsSecureString
try {
    $env:RADISTER_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $radisterPassword).Password
    go run . seed-admin
} finally {
    Remove-Item Env:RADISTER_ADMIN_NAME,Env:RADISTER_ADMIN_USERNAME,Env:RADISTER_ADMIN_PASSWORD -ErrorAction SilentlyContinue
    $radisterPassword.Dispose()
}
```

Setelah API berjalan, login dengan username dan password tadi. Ketiga variabel `RADISTER_ADMIN_*` juga bisa diisi di `.env`. Hapus password bootstrap dari `.env` setelah akun dibuat. Untuk membuat Admin tanpa membuka API pada database yang sudah dimigrasi, gunakan `go run . seed-admin` dengan variabel yang sama. Nama lama `RADISTER_SUPERUSER_*`, `seed-superuser`, dan `reset-superuser` tetap didukung untuk kompatibilitas; nilai `RADISTER_ADMIN_*` yang tidak kosong diutamakan per variabel.

## Login portal dan halaman setup

1. Jalankan backend seperti di atas dan frontend Next.js. Next meneruskan `/api/v1` ke `http://127.0.0.1:8081` secara default. Cocokkan `RADISTER_ADDR` atau isi `RADISTER_API_ORIGIN` di environment server Next jika memakai port lain.
2. Buka login portal dan masuk dengan Superadmin hasil seed atau Admin yang sudah tersedia. Password dapat diganti melalui Profil. Akun Wali Kelas dan Guru Mapel dapat login setelah memiliki akun yang valid di database. `seed-demo` tersedia untuk database pengujian terpisah.

Halaman `/setup` dan endpoint setup masih tersedia bila layanan berjalan tanpa Admin dan `RADISTER_SETUP_TOKEN` berisi token acak minimal 32 byte. Pada startup normal, seeder sudah membuat Admin terlebih dahulu sehingga halaman tersebut tidak diperlukan dan tidak dapat membuat Admin pertama lagi.

### Membuat token setup jika diperlukan

Token ini dibuat sendiri oleh pengelola server, bukan diperoleh dari layanan lain. Jika Admin sudah ada, langsung login dengan akun tersebut; token tidak membuat Admin tambahan dan tidak diperlukan untuk login atau pemulihan password.

Jika menjalankan layanan dalam kondisi khusus tanpa Admin dan memerlukan halaman `/setup`:

1. Buka PowerShell dan buat token acak dari 32 byte:

   ```powershell
   $tokenBytes = New-Object byte[] 32
   $tokenGenerator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
   try {
       $tokenGenerator.GetBytes($tokenBytes)
       [Convert]::ToBase64String($tokenBytes)
   } finally {
       $tokenGenerator.Dispose()
   }
   ```

2. Salin hasilnya ke `backend/.env` pada baris `RADISTER_SETUP_TOKEN=`, tanpa spasi sebelum atau sesudah nilai. Jangan gunakan teks contoh sebagai token dan jangan bagikan hasilnya.
3. Mulai ulang backend agar membaca konfigurasi baru. Variabel `RADISTER_SETUP_TOKEN` yang sudah ditetapkan di terminal lebih diutamakan daripada nilai `.env`; pastikan nilainya tidak berbeda.
4. Jika backend berjalan tanpa Admin dan setup tersedia, buka `/setup`, lalu masukkan nilai yang sama pada kolom **Token setup** bersama data Admin pertama. Setelah Admin dibuat, gunakan halaman login.

Simpan token di tempat aman dan jangan memasukkannya ke repository, tangkapan layar, atau pesan bersama. Setelah setup selesai dan token tidak lagi diperlukan, kosongkan nilainya di konfigurasi dan mulai ulang backend.

## Uji endpoint

| Permintaan                                                      | Hasil                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health`                                            | Status API dan koneksi database.                                                                                                                                                                                                                                                                         |
| `GET /api/v1/setup`                                             | Status `initialized` dan `available` tanpa mengirim token atau informasi akun.                                                                                                                                                                                                                           |
| `POST /api/v1/setup/superuser`                                  | Menerima `nama`, `username`, `password`, dan `setup_token`. Membuat Admin pertama dan mengembalikan 201. Setelah ada Admin, permintaan valid berikutnya mendapat 409.                                                                                                                                    |
| `POST /api/v1/auth/login`                                       | Menerima JSON `username` dan `password`. Jika benar, respons 204 menyetel cookie sesi. Lima percobaan salah dalam 15 menit untuk username yang sama memicu jeda 15 menit dan respons 429 dengan `Retry-After`. Hitungan berlaku pada proses API yang sedang berjalan.                                    |
| `GET /api/v1/me`                                                | Mengembalikan identitas akun, peran, penugasan wali beserta periode, dan `sesi_tersisa_ms` untuk pengalihan otomatis saat sesi habis. `kode_guru` menghubungkan akun guru ke penugasannya walaupun username berubah. Properti `foto_url` tersedia jika akun sudah memiliki foto.                         |
| `PATCH /api/v1/me`                                              | Menerima `nama` dan/atau `username` untuk akun yang sedang login. Username berisi 3–64 karakter dan disimpan dalam huruf kecil. Username yang dipakai akun lain mengembalikan 409 dengan pesan **Username sudah tersedia.** Respons berhasil 204.                                                        |
| `PUT /api/v1/me/foto`                                           | Mengganti foto akun yang sedang login. Kirim berkas sebagai isi permintaan dengan `Content-Type` `image/png`, `image/jpeg`, atau `image/webp`. Maksimal 1 MB. Respons berhasil 204.                                                                                                                      |
| `GET /api/v1/me/foto`                                           | Mengembalikan foto akun yang sedang login. Respons 404 jika belum tersedia.                                                                                                                                                                                                                              |
| `DELETE /api/v1/me/foto`                                        | Menghapus foto akun yang sedang login. Respons berhasil 204.                                                                                                                                                                                                                                             |
| `PUT /api/v1/me/password`                                       | Menerima `password_saat_ini` dan `password_baru`. Password baru minimal 8 karakter dan maksimal 1024 byte. Respons 403 jika pemeriksaan password saat ini gagal. Respons 204 mempertahankan sesi ini dan mencabut sesi akun tersebut di perangkat lain.                                                  |
| `POST /api/v1/akun-guru/siapkan`                                | Khusus Admin. Membuat akun untuk data guru yang belum punya akun. `baru` berisi sandi awal bagi akun yang baru dibuat dalam permintaan ini. Jika `masih_ada` benar, frontend melanjutkan penyiapan kelompok berikutnya.                                                                                  |
| `GET /api/v1/akun-guru`                                         | Khusus Admin. Mengembalikan kode, nama guru, username, dan sandi guru yang tersedia untuk didekripsi. Respons bersifat sensitif dan tidak disimpan dalam cache. Jika sandi terenkripsi tidak dapat dibaca, respons menandainya tidak tersedia; sandi lama yang hanya berupa hash tidak dapat dipulihkan. |
| `POST /api/v1/akun-guru/{kode}/password-sementara`              | Khusus Admin. Nama rute mempertahankan istilah lama; operasi mereset sandi guru menjadi sandi baru enam karakter, menyimpannya terenkripsi dan mencabut sesi guru. Sandi baru tidak diberi masa kedaluwarsa otomatis dan berlaku sampai diganti atau direset.                                            |
| `POST /api/v1/wali/penugasan`                                   | Khusus Admin. Menyimpan penugasan satu atau beberapa rombel pada periode STS dalam satu transaksi. Akun guru yang sudah ada dipertahankan; akun baru memakai username turunan nama dan sandi awal enam karakter. Nama yang cocok dengan beberapa guru dikembalikan sebagai pilihan untuk Admin.          |
| `GET /api/v1/periode`                                           | Mengembalikan `periode` yang dapat digunakan di Data Siswa berdasarkan akses Admin atau penugasan wali.                                                                                                                                                                                                  |
| `GET /api/v1/rombel?periode_id=...`                             | Mengembalikan `rombel` pada periode yang dipilih, termasuk kode kelas dan nama wali jika tersedia.                                                                                                                                                                                                       |
| `GET /api/v1/rombel/{id}/siswa?periode_id=...`                  | Mengembalikan daftar sesuai urutan keanggotaan. Admin dapat membaca lintas rombel. Wali hanya dapat membaca rombel yang ditugaskan pada periode tersebut. Guru Mapel tidak memiliki akses ke daftar biodata melalui endpoint ini.                                                                        |
| `PATCH /api/v1/siswa/{id}/biodata?rombel_id=...&periode_id=...` | Admin atau Wali yang bertugas mengubah satu atau lebih kolom biodata. Properti yang tidak dikirim mempertahankan nilai lama. Kirim `""` untuk mengosongkan satu kolom. Respons berhasil 204.                                                                                                             |
| `POST /api/v1/siswa/biodata/impor?periode_id=...`               | Khusus Admin. Menerima JSON baris hasil baca Excel. Mencocokkan NIS sebagai teks dan kode rombel, menjaga isian lama pada sel kosong, lalu menerapkan seluruh batch dalam satu transaksi.                                                                                                                |
| `POST /api/v1/auth/logout`                                      | Mencabut sesi dan menghapus cookie.                                                                                                                                                                                                                                                                      |

Rute pemulihan Authenticator, kode cadangan, dan email tercantum di [pendaftaran rute](routes/routes.go); langkah pengguna dan batas SMTP ada pada [Keamanan Akun](../docs/menu/03-keamanan-akun.md). Tabel ini adalah ringkasan kontrak, bukan hasil pemeriksaan layanan yang sedang berjalan.

Contoh isi impor biodata. Parser Excel menyiapkan tanggal dalam format `YYYY-MM-DD` sebelum mengirim ke API. Jika satu baris salah atau ganda, respons 422 memuat `error` dan `row_number` dan seluruh perubahan dibatalkan. Respons berhasil memuat jumlah baris dalam `updated`.

```json
{
  "rows": [
    {
      "row_number": 5,
      "nis": "00001",
      "rombel": "7A",
      "biodata": {
        "tempat_lahir": "Jember",
        "tanggal_lahir": "2012-08-17",
        "nama_orang_tua": "Orang Tua Uji"
      }
    }
  ]
}
```

Jalankan `go test ./...` dan `go vet ./...`. Uji integrasi MariaDB menggunakan enam variabel terpisah:

| Variabel DSN                        | Cakupan                                |
| ----------------------------------- | -------------------------------------- |
| `RADISTER_TEST_DB_DSN`              | Fondasi dan pemulihan akun             |
| `RADISTER_STUDENT_TEST_DB_DSN`      | Siswa, Leger, dan pengaturan raport    |
| `RADISTER_WALI_TEST_DB_DSN`         | Penugasan wali                         |
| `RADISTER_MAPEL_TEST_DB_DSN`        | Penugasan guru mapel                   |
| `RADISTER_ARCHIVE_TEST_DB_DSN`      | Fondasi penyimpanan arsip Raport       |
| `RADISTER_ARCHIVE_HTTP_TEST_DB_DSN` | Handler HTTP arsip Raport pada mux uji |

Untuk menjalankan semuanya, siapkan **enam database uji kosong yang berbeda**, masing-masing bernama dengan akhiran `_test_dev`, lalu isi setiap variabel dengan DSN untuk database masing-masing dan jalankan `go test -count=1 -v ./...`. Tes menulis data sintetis dan memeriksa bahwa database kosong saat dimulai; jangan arahkan DSN ke database sekolah. Periksa keluaran `SKIP`: variabel yang tidak diisi menyebabkan uji terkait dilewati. Pengujian pemulihan memakai pengirim email tiruan dan tidak membuktikan pengiriman SMTP nyata.

Sesi berlaku delapan jam. Database menyimpan hash sandi bersalt dan hash token sesi. Profil dan pemulihan akun juga menggunakan Go; menu akademik yang belum terintegrasi tetap mengikuti penyimpanan frontend sebagaimana dijelaskan di [panduan menu](../docs/menu/README.md).

## Pemulihan password Admin

Jika masih bisa masuk sebagai Admin, buka menu akun dan pilih **Keamanan Akun**. Di sana Anda bisa menyiapkan Google Authenticator dan email sebelum lupa password. [Panduan langkah demi langkah untuk Admin](../docs/workflow-radister.md#pemulihan-password-admin)

### Siapkan pemulihan pada pemasangan baru

1. Periksa `RADISTER_RECOVERY_KEY` di `backend/.env`. Ini adalah kunci rahasia yang dipakai RADISTER untuk fitur pemulihan. Jika sudah terisi, simpan salinannya di tempat aman. Jika masih kosong, minta pengelola RADISTER mengisinya mengikuti petunjuk di `.env.example`.
2. Dari folder `backend`, jalankan `go run .`. RADISTER akan menyiapkan penyimpanan yang diperlukan saat mulai berjalan.
3. Buka **Keamanan Akun** dan klik **Siapkan Google Authenticator**. Pindai gambar QR dengan Google Authenticator di HP, masukkan 6 angka yang muncul, lalu simpan kode cadangan yang ditampilkan RADISTER.

### Tambahkan OTP email

Jika muncul tulisan **SMTP belum dikonfigurasi**, RADISTER belum bisa mengirim email. Untuk mengaktifkannya, siapkan akun yang akan dipakai RADISTER untuk mengirim kode.

1. Buka `backend/.env` dan isi pengaturan akun pengirim. Contoh di bawah memakai Gmail. Ganti `radister.contoh@gmail.com` dan `abcdefghijklmnop` dengan alamat dan App Password milik Anda.

   ```dotenv
   # Alamat layanan pengirim Gmail
   RADISTER_SMTP_ADDR=smtp.gmail.com:587
   # Alamat email yang tampil sebagai pengirim
   RADISTER_SMTP_FROM=radister.contoh@gmail.com
   # Alamat Gmail yang dipakai RADISTER untuk mengirim
   RADISTER_SMTP_USERNAME=radister.contoh@gmail.com
   # Contoh App Password. Isi dengan App Password dari Google tanpa spasi.
   RADISTER_SMTP_PASSWORD=abcdefghijklmnop
   ```

   App Password adalah sandi khusus untuk aplikasi. Buat sandi tersebut di akun Gmail pengirim jika pilihan itu tersedia. Jika memakai layanan lain, gunakan alamat dan sandi aplikasi dari layanan tersebut. [Cara membuat App Password di Google](https://support.google.com/accounts/answer/185833)

2. Jalankan ulang API Go. Masuk sebagai Admin, buka **Keamanan Akun**, lalu klik **Verifikasi Email Pemulihan**. Isi alamat email yang akan menerima kode, password RADISTER saat ini, dan kode Google Authenticator. Klik **Kirim Kode ke Email**. Setelah email masuk, ketik kodenya dan klik **Verifikasi Email**.
3. Saat lupa password, pilih **Kode email** di halaman **Lupa Password Admin**. Masukkan kode yang dikirim ke email dan kode dari Google Authenticator. Buat password baru, lalu klik **Reset Password**.

### Cara kerja di server

- **Kode dari HP.** Google Authenticator mengganti kode setiap 30 detik. RADISTER memeriksa kode berdasarkan waktu saat ini. Jika kode sudah pernah berhasil dipakai, tunggu sampai muncul kode baru.
- **Kode dari email.** RADISTER mengirim kode ke alamat yang sudah Anda verifikasi di halaman **Keamanan Akun**. Kode berlaku 5 menit dan boleh dicoba sampai lima kali. Tunggu satu menit jika perlu kirim ulang. Setiap permintaan kode baru menggantikan kode email sebelumnya.
- **Saat password diganti.** RADISTER memeriksa dua kode sebelum menyimpan password baru. Setelah berhasil, akun keluar dari semua perangkat dan bisa masuk kembali dengan password baru.

### Pemulihan darurat lewat terminal

Jika HP yang berisi Authenticator hilang, minta bantuan pengelola RADISTER. Pengelola bisa menjalankan perintah berikut di PowerShell dari folder `backend`. Saat diminta, ketik username Admin dan password baru. Password tidak akan terlihat saat diketik.

```powershell
$env:RADISTER_RESET_USERNAME = Read-Host 'Username Admin'
$radisterReset = Read-Host 'Password Admin baru' -AsSecureString
try {
    $env:RADISTER_RESET_PASSWORD = [System.Net.NetworkCredential]::new('', $radisterReset).Password
    go run . reset-admin
} finally {
    Remove-Item Env:RADISTER_RESET_USERNAME,Env:RADISTER_RESET_PASSWORD -ErrorAction SilentlyContinue
    $radisterReset.Dispose()
}
```

Setelah reset selesai, masuk dengan password baru. Siapkan lagi Google Authenticator dan verifikasi ulang email dari **Keamanan Akun** karena pengaturan pemulihan lama sudah dinonaktifkan.
