# Keamanan Akun dan Lupa Password Admin

## Fungsi tombol

| Tombol                                                        | Perilaku untuk Admin                                                                                                                                                                          |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Siapkan Google Authenticator** / **Aktifkan Authenticator** | Memulai penyiapan dan mengaktifkannya setelah kode enam digit diverifikasi.                                                                                                                   |
| **Verifikasi Email Pemulihan** / **Ganti Email Pemulihan**    | Membuka formulir pendaftaran atau penggantian email. **Kirim Kode ke Email** meminta kode; **Verifikasi Email** memeriksa kode yang diterima.                                                 |
| **Ganti HP Authenticator**                                    | Membuka pemindahan: **Verifikasi HP Lama** memeriksa bukti lama, lalu **Konfirmasi HP Baru** menyelesaikan pemindahan. **Kembali** kembali ke langkah sebelumnya; **Batal** menutup formulir. |
| **Buat Kode Cadangan Baru**                                   | Setelah verifikasi, mengganti kode cadangan. **Saya Sudah Menyimpan Kode** menutup tampilan kode yang baru dibuat.                                                                            |
| **Kirim kode email / Kirim ulang kode email**                 | Pada halaman lupa password, meminta kode email untuk pemulihan sesuai batas waktu dan jumlah permintaan server.                                                                               |
| **Reset Password**                                            | Mengirim bukti pemulihan dan password baru; setelah berhasil pengguna masuk kembali.                                                                                                          |

**Cakupan:** Pemulihan dan keamanan akun Admin.

**Batas verifikasi:** Konfigurasi SMTP dan penerimaan email nyata bergantung pada lingkungan. Gunakan akun dan alamat email uji; hasil kode atau tes terisolasi tidak membuktikan pengiriman email pada server yang digunakan.

**Status.** Go menangani Google Authenticator, kode cadangan, verifikasi email, penggantian HP, dan reset password Admin. Untuk pengiriman email, server perlu konfigurasi SMTP yang berfungsi.

**Bukti kode:** Layanan pemulihan dan rotasi Authenticator serta rute API terkait tercantum di bagian alur data. Tes yang memakai pengirim tiruan tidak membuktikan email berhasil sampai melalui SMTP nyata.

## Aktifkan Google Authenticator

1. Masuk sebagai Admin. Buka dropdown akun, pilih **Keamanan Akun**, lalu klik **Siapkan Google Authenticator**.
2. Masukkan password RADISTER. Pindai QR dengan Google Authenticator di HP. Jika perlu memasukkan kunci secara manual, pilih kode berbasis waktu.
3. Isi kode 6 digit lalu klik **Aktifkan Authenticator**.
4. Simpan kode cadangan yang muncul di tempat aman yang terpisah dari HP. Sistem menyimpan satu kode cadangan aktif untuk akun tersebut. Kode hanya ditampilkan saat dibuat dan hanya bisa dipakai sekali.

## Daftarkan email pemulihan

1. Pastikan pengirim email RADISTER sudah dikonfigurasi. Jika kartu menampilkan **SMTP belum dikonfigurasi**, periksa alamat server pengirim, email pengirim, username pengirim, dan sandi aplikasinya. [Contoh pengaturan SMTP di `.env`](../../backend/README.md#tambahkan-otp-email)
2. Klik **Verifikasi Email Pemulihan**. Isi alamat email penerima, password RADISTER, dan kode terbaru dari Google Authenticator.
3. Klik **Kirim Kode ke Email**. Buka email penerima, masukkan kode 6 digit, dan klik **Verifikasi Email**. Kartu akan menampilkan alamat yang sudah terverifikasi. Jika perlu mengganti alamat, pilih **Ganti Email Pemulihan**.

## Ganti HP Authenticator

1. Siapkan HP lama dan HP baru. Klik **Ganti HP Authenticator** di kartu Google Authenticator.
2. Isi password RADISTER dan kode dari HP lama. Klik **Verifikasi HP Lama**.
3. Pindai QR di HP baru dan masukkan kode dari HP baru. Klik **Konfirmasi HP Baru** dalam 10 menit.
4. Simpan kode cadangan baru. Kode dari HP lama dan kode cadangan sebelumnya berhenti berlaku setelah konfirmasi berhasil. Email yang telah diverifikasi tetap terdaftar. Jika proses dibatalkan atau kode baru salah, HP lama tetap aktif. Tunggu kode HP lama berganti jika kode sebelumnya sudah dipakai untuk verifikasi.

## Jika lupa password

1. Buka layar login dan pilih **Lupa Password Admin**. Masukkan username Admin.
2. Siapkan dua kode. Kode pertama berasal dari Authenticator. Kode kedua berasal dari email terverifikasi atau kode cadangan.
3. Jika memakai email, klik **Kirim kode email** dan masukkan kode dari pesan RADISTER. Kode email untuk reset berlaku 5 menit. Jika perlu meminta lagi, tunggu satu menit dan gunakan kode terbaru. Server membatasi permintaan menjadi paling banyak lima kode per jam untuk setiap tujuan penggunaan kode; jika batas tercapai, tunggu sampai periode pembatasan berakhir.
4. Masukkan dan konfirmasi password baru, lalu pilih **Reset Password**. Sesi lama dicabut dan Anda bisa masuk kembali dengan password baru.
5. Jika kode cadangan tadi sudah dipakai, buat kode pengganti dari **Keamanan Akun → Buat Kode Cadangan Baru** dengan password akun dan kode Authenticator yang baru berganti. Pembuatan kode baru menggantikan kode cadangan sebelumnya. Jika HP yang menyimpan Authenticator hilang, gunakan prosedur pemulihan darurat melalui pengelola server. [Reset darurat lewat terminal](../../backend/README.md#pemulihan-darurat-lewat-terminal)

**Contoh.** Anda lupa password dan masih memegang HP. Jika email bisa dibuka, ambil kode pertama dari Authenticator dan kode kedua dari email. Jika email tidak bisa dibuka, pakai kode cadangan sebagai kode kedua. Login harian tetap memakai username dan password.

## Alur data dan letak kode

| Bagian                 | Letak                                                                                                                                                                                                                     | Tugas                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Tampilan Admin         | [Keamanan Akun](../../frontend/src/app/keamanan-akun/page.jsx), [kartu pemulihan](../../frontend/src/components/auth/AdminRecoverySettings.jsx), [ganti HP](../../frontend/src/components/auth/AuthenticatorRotation.jsx) | Menampilkan status, QR, form verifikasi, dan kode cadangan saat diterbitkan.                                                       |
| Tampilan sebelum login | [Lupa Password](../../frontend/src/app/lupa-password/page.jsx)                                                                                                                                                            | Meminta kode email dan mengirim data reset.                                                                                        |
| Backend                | [Controller pemulihan](../../backend/controllers/auth/recovery.go), [layanan pemulihan](../../backend/services/recovery.go), [ganti HP](../../backend/services/authenticator_rotation.go)                                 | Memeriksa hak akses Admin, password, dan kode. Saat ganti HP, server menyiapkan QR, pergantian kunci, dan pembaruan kode cadangan. |
| Email dan penyimpanan  | [Pengirim SMTP](../../backend/config/recovery_mail.go), [tabel pemulihan](../../backend/migrations/004_pemulihan_admin.sql)                                                                                               | Mengirim kode dan menyimpan konfigurasi pemulihan.                                                                                 |

API pengaturan dimulai dari `GET /api/v1/me/recovery`. Penyiapan HP memakai `POST /api/v1/me/recovery/authenticator` dan `/authenticator/confirm`. Untuk ganti HP, gunakan `/authenticator/rotate` dan `/authenticator/rotate/confirm` dengan awalan yang sama. Reset dari layar login memakai `POST /api/v1/auth/recovery/reset`, sedangkan permintaan kode email memakai `POST /api/v1/auth/recovery/email`.

**Cek hasil.** Pakai akun uji untuk mencoba kode yang salah, kode yang benar, dan konfirmasi dari sesi berbeda. Sesudah ganti HP, cek bahwa kode dari HP baru bisa dipakai untuk pemulihan, kode lama ditolak, dan email masih terverifikasi. Gunakan email uji saat memeriksa pengiriman SMTP sungguhan. [Uji pemulihan MariaDB](../../backend/cmd/radister/recovery_test.go)
