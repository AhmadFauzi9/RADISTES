# Profil Akun

## Pembaruan panel pemulihan

Panel hanya menerima hasil dari pembacaan status yang paling baru dimulai. Aturan ini berlaku untuk pembacaan awal, saat jendela kembali aktif, pemberitahuan antar-tab, serta pembacaan setelah simpan atau tindakan pemulihan. Jawaban kosong atau galat dari permintaan lama tidak boleh menghilangkan proses terbaru, memunculkan kembali proses yang sudah selesai, atau menimpa status kesiapan panel. Saat halaman ditutup, seluruh pembacaan yang masih tertunda dibuat tidak berlaku; membuka Profil dengan akun lain memakai panel akun tersebut.

**Bukti, 20 Desember 2026:** [halaman Profil](../../frontend/src/app/profil/page.jsx), [pembaca respons terbaru](../../frontend/src/lib/latestRecoveryRead.mjs), dan [tes urutan respons](../../frontend/tests/latest-recovery-read.test.mjs). Sembilan tes khusus dan seluruh 333 tes frontend lulus. Sintaks JSX diperiksa tanpa build. Uji memakai Promise dengan urutan penyelesaian yang dikendalikan; interaksi browser operasional belum diuji langsung pada perbaikan A5. Perubahan ini mengatur penerimaan respons panel, bukan transaksi database atau kebijakan pemulihan.

## Pesan validasi proses Profil

Penolakan validasi dari layanan Profil ditampilkan sebagai HTTP 422 dengan alasan yang spesifik. Contohnya, ID proses yang tidak valid pada simpan identitas, periksa hasil, atau tutup proses menghasilkan **“Identitas proses profil tidak valid.”** Permintaan tersebut ditolak sebelum mengakses database; bukan hasil penyimpanan yang belum diketahui. Konflik ID proses tetap HTTP 409, kesalahan kredensial/sesi tetap HTTP 403, dan galat server yang sebenarnya tetap HTTP 500 dengan pesan umum tanpa rincian internal.

**Bukti, 20 Desember 2026:** [pemetaan galat](../../backend/controllers/auth/profile_operation.go) dan [tes regresi Profil](../../backend/controllers/auth/profile_operation_error_test.go). Tes handler tanpa database mereproduksi HTTP 500 sebelum perbaikan dan HTTP 422 setelahnya. Galat validasi langsung maupun yang dibungkus dikenali; pengujian juga memastikan galat server tidak salah dianggap validasi. Tampilan browser tidak diubah pada perbaikan A4.

## Konflik pendaftaran pemulihan antarperangkat

Jika dua perangkat menggunakan akun yang sama dan perangkat lain lebih dahulu mendaftarkan proses, pendaftaran baru dapat ditolak HTTP 409. Calon catatan lokal yang baru ditolak dibersihkan berdasarkan ID-nya; proses perangkat lain di server tidak ditutup atau dihapus. Panel kemudian dapat membaca proses server tersebut. Kiriman perubahan Profil yang ditolak pendaftarannya belum dijalankan.

Jika respons pendaftaran terputus, timeout (408), gagal pada server (5xx), atau tidak memberikan bukti pendaftaran lengkap, ID dan isi pemulihan tetap dipertahankan. Penolakan saat melanjutkan catatan lama juga tidak otomatis menghapusnya, karena catatan tersebut mungkin sudah diterima sebelumnya. Password tetap tidak disimpan dalam catatan pemulihan.

**Bukti, 20 Desember 2026:** [pemulihan Profil](../../frontend/src/lib/profilePendingOperation.mjs) dan [tes konflik pendaftaran](../../frontend/tests/recovery-reservation-conflict.test.mjs). Uji memakai server/IndexedDB tiruan dengan data fiktif; dua perangkat fisik belum diuji langsung pada perubahan ini.

## Fungsi tombol

| Tombol                  | Perilaku                                                                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| **Pilih Foto**          | Membuka pemilih berkas gambar; foto baru masih perlu disimpan.                                                                     |
| **Hapus Foto**          | Menandai foto untuk dihapus ketika perubahan disimpan.                                                                             |
| Ikon mata pada password | Menampilkan atau menyembunyikan isian password pada formulir.                                                                      |
| **Batalkan perubahan**  | Mengembalikan isian profil yang belum disimpan.                                                                                    |
| **Simpan**              | Menyimpan perubahan profil dan, jika diisi serta valid, password. Periksa hasil jika respons terputus seperti dijelaskan di bawah. |

**Cakupan:** Admin, Wali Kelas, dan Guru Mapel.

**Keputusan pemilik:** tambahkan pemeriksaan status dan pengulangan aman untuk perubahan nama, username, dan foto. Perubahan password memerlukan penanganan status khusus tanpa menyimpan atau menampilkan password dalam catatan proses serta tetap mempertahankan verifikasi akun. Fitur ini belum tersedia; sampai dibuat dan diuji, pengguna memeriksa hasil secara manual ketika respons terputus.

**Batas verifikasi:** Skenario perubahan profil dan pencabutan sesi perlu dijalankan dengan akun uji dan sesi terpisah. Tautan tes di bawah menunjukkan lokasi tes, bukan hasil tes terbaru.

**Status.** Admin, Wali Kelas, dan Guru Mapel memakai halaman yang sama. Nama, username, foto, dan password disimpan melalui Go.

**Bukti kode:** Halaman Profil memakai pemanggil API profil, foto, dan password. Penanganan server dan rute terkait tercantum di bagian alur data. Pengujian perubahan sesi di perangkat lain masih harus dibuktikan pada lingkungan yang digunakan.

## Ubah nama, username, atau foto

1. Klik menu akun di kanan atas, lalu pilih **Profil**.
2. Ubah **Nama Lengkap** atau **Username**. Nama wajib diisi, maksimal 160 karakter. Username perlu terdiri dari 3–64 karakter, dimulai dengan huruf Latin atau angka. Karakter berikutnya dapat berupa huruf Latin, angka, titik, garis bawah, atau tanda hubung. Spasi di awal dan akhir dibuang dan huruf besar diubah menjadi huruf kecil sebelum disimpan.
3. Untuk mengganti foto, klik **Pilih Foto**. Gunakan PNG, JPEG, atau WebP hingga 1 MB. Untuk menghapus foto yang ada, klik **Hapus Foto**.
4. Klik **Simpan**. Periksa nama, username, dan foto di menu akun. Setelah foto dihapus, aplikasi menampilkan inisial. Pilih **Batalkan perubahan** jika ingin membuang isian sebelum menyimpan.

Perubahan informasi akun, foto, dan password dikirim sebagai permintaan terpisah. Jika salah satu langkah gagal setelah langkah sebelumnya berhasil, pesan menyebut bagian yang sudah tersimpan dan bagian yang gagal. Periksa hasilnya sebelum mencoba kembali; membatalkan isian tidak membatalkan perubahan yang sudah disimpan server.

Selama seluruh rangkaian **Simpan** berlangsung, modal **Menyimpan perubahan** menahan klik navigasi, pergantian akun dari aplikasi, dan perpindahan fokus melalui keyboard. Modal tetap tampil di antara permintaan informasi akun, foto, dan password. Setelah rangkaian berhasil atau gagal, modal ditutup dan hasil ditampilkan. Jika hasil belum pasti, ikuti pesan pemeriksaan di bawah; modal yang ditutup tidak membuktikan perubahan dibatalkan di server. Penutupan tab/browser berada di luar penahanan navigasi ini.

Jika respons terputus, 408 atau 5xx, langkah yang sedang diproses ditandai **belum pasti**, karena server mungkin sudah menyimpannya. Catatan proses disimpan sementara di server serta IndexedDB per akun. Catatan ini bertahan setelah muat ulang atau masuk kembali; perangkat lain dapat mengambilnya setelah pengguna login memakai akun yang sama. Perubahan baru ditahan sampai hasil dipastikan. Jika penyimpanan browser tidak tersedia atau pendaftaran pemulihan ke server gagal, aplikasi menampilkan pesan dan tidak mengirim perubahan baru. Catatan yang belum diterima server masih hanya tersedia pada browser asal.

**Keputusan pemilik, 20 Desember 2026 — butir 31, pilihan 2:** pemulihan Profil menggunakan server dan browser. Sebelum perubahan dikirim, aplikasi mendaftarkan ID proses dan isinya pada server. Isian yang belum ditekan Simpan bukan draft otomatis. Nama/username dan foto dapat dikirim ulang dengan ID serta isi sama; password tidak dimasukkan ke catatan sementara. Untuk perubahan password, yang dicatat hanya jenis proses dan ID dengan daftar isian kosong. Satu akun memiliki satu catatan Profil aktif, dan catatan berbeda tidak saling menimpa. Akun lain, termasuk Admin lain, tidak dapat membaca catatan ini. Pemeriksaan akun aktif, sesi yang berlaku, dan kepemilikan tetap dilakukan di server.

## Periksa perubahan yang hasilnya belum pasti

1. Buka kembali **Profil** menggunakan akun yang memulai perubahan, pada browser asal atau perangkat lain. Panel menyebut bagian yang perlu diperiksa: nama/username, foto, penghapusan foto, atau password. Jika username telah berubah, login memakai username yang sudah tersimpan.
2. Klik **Periksa Status**. Hasil sukses membuktikan transaksi proses tersebut sudah tersimpan. Aplikasi mengambil profil terbaru; perubahan sesudah proses itu tetap dapat menyebabkan nilai saat ini berbeda dari permintaan lama. Hasil belum ditemukan tidak membuktikan proses gagal: permintaan mungkin masih berjalan atau belum sampai.
3. Untuk nama/username dan foto, **Ulangi Proses** memakai isi dan identitas proses yang sama. Server mengembalikan hasil sebelumnya jika sudah tersimpan, tanpa menerapkan perubahan lama kembali.
4. **Periksa dan Tutup Proses** menunggu pemeriksaan server. Perubahan yang sudah tersimpan tetap berlaku. Jika belum tersimpan, server menandai proses dibatalkan dan menolak kiriman terlambat dengan ID tersebut. Setelah hasil pasti, catatan sementara dihapus.
5. Periksa bagian lain yang belum dikirim, lalu simpan kembali bila diperlukan. Pemeriksaan proses tidak otomatis melanjutkan bagian berikutnya dari rangkaian simpan yang terputus. Jika data akun terbaru gagal dimuat setelah hasil dipastikan, muat ulang Profil sebelum menyimpan lagi.

Password lama dan baru **tidak disimpan dalam catatan pemulihan**, baik di browser maupun hasil proses server. Panel password menyediakan pemeriksaan dan penutupan, tanpa tombol pengiriman ulang otomatis. Jika proses sudah tersimpan, password baru berlaku dan sesi lain telah dicabut. Jika belum tersimpan, tutup proses terlebih dahulu lalu isi kembali password. Setelah masuk kembali menggunakan password yang berlaku, akun yang sama tetap dapat memeriksa hasilnya. Akun lain, termasuk Admin lain, tidak mendapat akses hasil proses ini.

Contoh lintas perangkat: perubahan password di A berhasil tetapi respons hilang. Sesi B yang sudah ada sebelumnya dapat dicabut oleh perubahan tersebut; pengguna perlu login kembali di B dengan password yang berlaku sebelum membuka Profil dan memilih Periksa Status. Pemeriksaan tidak mengubah password atau mencabut sesi lagi. Jika hasil belum tersedia, itu belum membuktikan proses gagal; pengguna dapat memeriksa kembali atau menutup proses sebelum membuat perubahan baru. Penutupan mempertahankan hasil yang sudah tersimpan dan menolak kiriman lama yang belum sempat diterapkan.

Setelah hasil pasti, isi pemulihan sementara di server serta salinan browser yang sesuai dibersihkan, sedangkan bukti idempotensi tetap disimpan. Muat ulang atau fokuskan halaman Profil di A untuk membersihkan salinan lama setelah proses diselesaikan di B. Catatan lama yang masih hanya berada di browser didaftarkan sebelum pengulangan. Foto dibawa dengan tipe media dan byte yang sama; batas PNG/JPEG/WebP maksimal 1 MiB tetap berlaku, dan endpoint penyimpanan foto tetap menjalankan validasi gambarnya. Migrasi `048_pemulihan_profil.sql` menyimpan isi pemulihan dalam potongan 32 KiB. Jalankan ulang backend untuk memuat migrasi dan endpoint.

Uji otomatis memakai akun fiktif Admin, Wali dan Guru Mapel, dua sesi/koneksi database, serta penyimpanan browser simulasi. Uji mencakup nama/username, foto, penanda password tanpa isian, isolasi akun, sesi dicabut, login baru, pembersihan dan penolakan kiriman terlambat. Tampilan operasional serta dua perangkat fisik belum diuji dan dicatat pada TL-31; pengujian ini tidak dinyatakan lulus hanya dari uji otomatis.

**Contoh.** Guru menyimpan username baru dan foto. Username berhasil disimpan, tetapi respons unggah foto terputus. Panel pemulihan menyebut **foto profil**. Periksa status atau ulangi foto; username tidak diganti ulang. Jika password juga hendak diganti tetapi belum dikirim, isian tersebut perlu diperiksa dan disimpan kembali.

Server mencatat hasil dan perubahan dalam transaksi yang sama. Untuk password, sidik permintaan memakai HMAC dengan domain khusus dan kunci server pada `RADISTER_TEACHER_KEY_FILE`, lalu hash sidik disimpan; password tidak masuk ke JSON hasil proses. Cadangkan kunci sesuai panduan operasional yang sudah berlaku. Kunci yang hilang tidak menghapus password akun, tetapi dapat menghalangi pengulangan yang memerlukan sidik lama. Profil, password dan operasi pemulihannya tidak termasuk daftar aktivitas aplikasi yang dibagikan ke Admin lain.

**Contoh.** Guru dengan username lama `guru-latihan` mengganti username menjadi `guru-latihan-7a`. Setelah tersimpan, gunakan username baru saat masuk. Penugasan tetap mengikuti kode guru. Jika muncul pesan **Username sudah tersedia.**, pilih username lain.

## Ganti password

1. Pada bagian **Ganti Password Akun**, isi **Password Saat Ini** dan **Password Baru**. Password baru minimal 8 karakter dan maksimal 1.024 byte dalam UTF-8; beberapa karakter dapat menggunakan lebih dari satu byte.
2. Ulangi isian di **Konfirmasi Password Baru**. Gunakan ikon mata jika perlu memeriksa isian.
3. Klik **Simpan**. Sesi yang digunakan untuk mengganti password tetap masuk. Sesi lain dari akun yang sama dicabut, termasuk sesi pada browser atau perangkat yang sama. Jika hanya mengedit profil, kosongkan semua kolom password.

Jika Admin lupa password, ikuti panduan pemulihan dari layar login. [Keamanan Akun](03-keamanan-akun.md)

## Alur data dan letak kode

| Bagian             | Letak                                                                                                                                                               | Tugas                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Halaman Profil     | [Halaman](../../frontend/src/app/profil/page.jsx), [CSS profil](../../frontend/src/app/profil/profile.module.css)                                                   | Menampilkan profil, isian, dan pesan.                                                               |
| Sesi dan menu akun | [AppContext](../../frontend/src/context/AppContext.jsx), [navbar](../../frontend/src/components/layout/Header.jsx), [API akun](../../frontend/src/lib/authApi.js)   | Memperbarui data yang ditampilkan setelah simpan.                                                   |
| Backend            | [Controller Profil](../../backend/controllers/auth/profile.go), [model Profil](../../backend/models/profile.go), [layanan password](../../backend/services/auth.go) | Memeriksa isian, mendeteksi username ganda, menyimpan atau menghapus foto, serta mengubah password. |

`PATCH /api/v1/me` menyimpan nama dan username. Foto menggunakan `GET`, `PUT`, dan `DELETE` di `/api/v1/me/foto`. Password menggunakan `PUT /api/v1/me/password`. Semua tindakan memakai akun yang sedang login.

**Cek hasil.** Coba username yang sudah dipakai dan pastikan pesan tampil. Simpan username lain dan foto, lalu muat ulang. Setelah mengganti password, coba masuk dengan password baru dari sesi terpisah. Untuk Wali Kelas atau Guru Mapel, periksa penugasan setelah username berubah. [Uji MariaDB](../../backend/cmd/radister/foundation_test.go)
