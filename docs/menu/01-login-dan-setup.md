# Login dan Setup Admin

## Fungsi tombol

| Tombol                         | Perilaku                                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Login / Masuk ke Dashboard** | Mengirim username dan password; setelah berhasil aplikasi membuka portal sesuai peran.                                                                          |
| **Lupa Password Admin**        | Membuka alur pemulihan Admin dengan Authenticator dan email atau kode cadangan.                                                                                 |
| **Buat Admin Pertama**         | Mengirim data setup awal dan token sesuai syarat server; formulir hanya tersedia bila status server mengizinkannya. **Kembali ke Login** membuka halaman masuk. |
| **Logout / Keluar dari Akun**  | Mengakhiri sesi dan kembali ke layar masuk.                                                                                                                     |

Langkah, syarat dan batas pengujiannya dijelaskan di bawah; pemeriksaan tombol berdasarkan kode tidak membuktikan lingkungan sekolah sudah diuji.

**Cakupan:** Superadmin, Admin, Wali Kelas, dan Guru Mapel. Superadmin merupakan role tersendiri di atas Admin.

**Batas verifikasi:** Jalur kode dan uji MariaDB dicantumkan di bawah. Pengujian pada database atau browser yang sedang dipakai belum dicatat di dokumen ini. Startup menerapkan migrasi; gunakan database uji yang sudah ditentukan.

**Status.** Setup Admin pertama, login, logout, dan pemeriksaan sesi sudah terhubung ke Go dan MariaDB.

**Bukti kode:** Form memanggil API autentikasi, sedangkan rute setup, login, logout, dan profil sesi terdaftar di backend. Rujukan dan langkah pemeriksaan terdapat pada bagian akhir dokumen; hasil menjalankan uji tidak dicatat di sini.

## Setup Admin pertama

1. Siapkan database dan isi `backend/.env`. [Panduan konfigurasi backend](../../backend/README.md#jalankan-secara-lokal)
2. Isi `RADISTER_SUPERADMIN_NAME`, `RADISTER_SUPERADMIN_USERNAME`, dan `RADISTER_SUPERADMIN_PASSWORD` pada `backend/.env`. Nama dan username bawaan adalah `Superadmin` dan `superadmin`; password awal wajib ditentukan sendiri sesuai kebijakan password aplikasi.
3. Dari folder `backend/`, jalankan `go run .`. Migrasi menambahkan role dan seed membuat satu akun Superadmin terpisah. Admin yang sudah ada tidak dinaikkan perannya atau diganti kredensialnya. Startup selanjutnya melewati seed bila Superadmin sudah tersedia, termasuk setelah username atau password diganti melalui Profil. Password environment tidak mereset akun yang sudah dibuat.
4. Jalankan frontend dengan `pnpm dev`, kemudian login dengan akun Superadmin. Password seed boleh dihapus dari environment setelah akun dibuat. Jika username seed sudah dipakai akun lain, startup memberi pesan untuk memilih `RADISTER_SUPERADMIN_USERNAME` lain; akun tersebut tidak diambil alih. Jika Superadmin belum ada dan password belum diisi, startup berhenti dengan pesan konfigurasi yang diperlukan.

Superadmin mempunyai akses Admin dan hak **Hapus Permanen** akun guru pada halaman Guru Nonaktif. Admin biasa tetap dapat menonaktifkan dan mengaktifkan akun; tombol hapus permanen disembunyikan dan permintaan langsung ditolak backend. Hapus permanen yang tersedia saat ini menghapus akun login sambil mempertahankan identitas dan riwayat akademik, sesuai batas fitur sebelumnya. Rancangan penghapusan seluruh identitas guru belum diterapkan oleh perubahan role ini. Istilah Super User pada permintaan pemilik merujuk role Superadmin ini. Perintah manual `seed-admin` tetap untuk Admin biasa dan tidak membuat Superadmin tambahan.

Halaman `/setup` hanya tersedia ketika layanan berjalan tanpa akun Admin/Superadmin dan token setup valid. Pada startup normal Superadmin sudah dibuat otomatis. [Rincian halaman setup](../../backend/README.md#login-portal-dan-halaman-setup)

Jika setup manual diperlukan, pengelola server dapat mengikuti [langkah membuat token setup](../../backend/README.md#membuat-token-setup-jika-diperlukan). Jika Admin sudah tersedia, token tidak diperlukan; gunakan akun Admin yang ada.

## Masuk dan keluar

1. Buka `/login`. Isi username dan password akun yang terdaftar, lalu pilih **Login**.
2. Periksa nama dan peran di dropdown akun. Go menentukan peran berdasarkan akun dan penugasan yang tercatat. Wali Kelas melihat rombel asuhnya.
3. Pilih **Logout** saat selesai. Jika sesi berakhir, portal meminta Anda masuk kembali. Sesi biasanya berlaku 8 jam dan bisa berakhir lebih awal, misalnya saat akses dicabut.

Jika masih ada penyimpanan berjalan, aplikasi menampilkan **Menunggu penyimpanan selesai** dan mengirim logout setelah antrean selesai. Jika respons simpan terputus, hasilnya tetap perlu diperiksa melalui pemulihan pada menu terkait setelah masuk kembali; logout tidak menghapus catatan proses tersebut.

Saat tab atau browser ditutup, aplikasi membatalkan permintaan aktif dan menolak pengiriman ulang dari dokumen yang sedang ditutup. Jika pembatalan sampai ke Go sebelum transaksi commit, transaksi digulung balik. Jika transaksi sudah commit, data tetap tersimpan. Menutup browser tidak dapat menjamin semua proses batal, misalnya bila koneksi sudah hilang sebelum sinyal pembatalan terkirim. Pada login berikutnya, periksa hasil proses yang belum pasti; jangan menganggap penutupan browser sama dengan pembatalan yang sudah terbukti di server.

**Keputusan pemilik, 20 Desember 2026 — butir 32:** alur ini disetujui. Logout melalui aplikasi menunggu rangkaian penyimpanan selesai sebelum sesi dicabut. Menutup tab/browser tetap mengikuti upaya pembatalan dan pemeriksaan hasil di atas; catatan pemulihan tidak dibuang hanya karena browser ditutup. Pada impor parsial, keberhasilan baris yang telah tersimpan tetap dipertahankan.

**Contoh.** Jika username latihan adalah `admin-latihan`, isi username tersebut dan password yang Anda buat saat setup. Setelah lima percobaan salah untuk username yang sama dalam 15 menit, server memberi waktu tunggu 15 menit. Gunakan akun uji jika ingin menguji pembatasan itu.

**Batas pembatasan:** Hitungan percobaan disimpan dalam memori proses backend, bukan dalam database. Menghidupkan ulang proses mengosongkan hitungan; beberapa proses backend juga tidak berbagi hitungan. Perilaku ini dibaca dari [pembatasan login](../../backend/controllers/auth/login_limit.go) dan [controller](../../backend/controllers/auth/controller.go), bukan bukti bahwa lingkungan sekolah memiliki perlindungan tambahan di luar aplikasi.

## Alur data dan letak kode

| Bagian                      | Letak                                                                                                                                                                                 | Tugas                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Setup dan login             | [Halaman setup](../../frontend/src/app/setup/page.jsx), [form login](../../frontend/src/components/auth/LoginScreen.jsx)                                                              | Menerima isian dan menampilkan hasil.                                                   |
| Data akun aktif di frontend | [AppContext](../../frontend/src/context/AppContext.jsx), [panggilan API akun](../../frontend/src/lib/authApi.js)                                                                      | Membaca akun, menyimpan status sesi di aplikasi, dan kembali ke login saat sesi habis.  |
| Setup dan login di Go       | [Setup](../../backend/controllers/auth/setup.go), [login dan logout](../../backend/controllers/auth/controller.go), [pembatasan login](../../backend/controllers/auth/login_limit.go) | Membuat Admin, memeriksa password, membatasi percobaan salah, dan memberi cookie sesi.  |
| Penyimpanan sesi dan izin   | [Layanan autentikasi](../../backend/services/auth.go), [pemeriksaan sesi](../../backend/middleware/auth.go), [tabel awal](../../backend/migrations/001_foundation.sql)                | Menyimpan hash password dan sesi, lalu memeriksa sesi saat membuka API yang dilindungi. |

Frontend memakai `GET /api/v1/setup` dan `POST /api/v1/setup/superuser` untuk setup. Login memakai `POST /api/v1/auth/login`. Setelah masuk, `GET /api/v1/me` membaca identitas akun. Logout memakai `POST /api/v1/auth/logout`.

**Cek hasil.** Pada database uji kosong, jalankan backend dan periksa Admin dibuat, lalu jalankan ulang dan pastikan akun tidak dibuat lagi. Masuk, muat ulang halaman, lalu keluar. Untuk menguji akun Wali dan Guru, gunakan data uji terpisah. [Cara menyiapkan akun uji](../../backend/README.md) · [Uji MariaDB](../../backend/cmd/radister/foundation_test.go)
