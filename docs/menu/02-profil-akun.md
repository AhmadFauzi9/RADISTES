# Profil Akun

## Fungsi tombol

| Tombol | Perilaku |
| --- | --- |
| **Pilih Foto** | Membuka pemilih berkas gambar; foto baru masih perlu disimpan. |
| **Hapus Foto** | Menandai foto untuk dihapus ketika perubahan disimpan. |
| Ikon mata pada password | Menampilkan atau menyembunyikan isian password pada formulir. |
| **Batalkan perubahan** | Mengembalikan isian profil yang belum disimpan. |
| **Simpan** | Menyimpan perubahan profil dan, jika diisi serta valid, password. Periksa hasil jika respons terputus seperti dijelaskan di bawah. |

**Cakupan:** Admin, Wali Kelas, dan Guru Mapel.

**Batas verifikasi:** Skenario perubahan profil dan pencabutan sesi perlu dijalankan dengan akun uji dan sesi terpisah. Tautan tes di bawah menunjukkan lokasi tes, bukan hasil tes terbaru.

**Status.** Admin, Wali Kelas, dan Guru Mapel memakai halaman yang sama. Nama, username, foto, dan password disimpan melalui Go.

**Bukti kode:** Halaman Profil memakai pemanggil API profil, foto, dan password. Penanganan server dan rute terkait tercantum di bagian alur data. Pengujian perubahan sesi di perangkat lain masih harus dibuktikan pada lingkungan yang digunakan.

## Ubah nama, username, atau foto

1. Klik menu akun di kanan atas, lalu pilih **Profil**.
2. Ubah **Nama Lengkap** atau **Username**. Nama wajib diisi, maksimal 160 karakter. Username perlu terdiri dari 3–64 karakter, dimulai dengan huruf Latin atau angka. Karakter berikutnya dapat berupa huruf Latin, angka, titik, garis bawah, atau tanda hubung. Spasi di awal dan akhir dibuang dan huruf besar diubah menjadi huruf kecil sebelum disimpan.
3. Untuk mengganti foto, klik **Pilih Foto**. Gunakan PNG, JPEG, atau WebP hingga 1 MB. Untuk menghapus foto yang ada, klik **Hapus Foto**.
4. Klik **Simpan**. Periksa nama, username, dan foto di menu akun. Setelah foto dihapus, aplikasi menampilkan inisial. Pilih **Batalkan perubahan** jika ingin membuang isian sebelum menyimpan.

Perubahan informasi akun, foto, dan password dikirim sebagai permintaan terpisah. Jika salah satu langkah gagal setelah langkah sebelumnya berhasil, pesan menyebut bagian yang sudah tersimpan dan bagian yang gagal. Periksa hasilnya sebelum mencoba kembali; membatalkan isian tidak membatalkan perubahan yang sudah disimpan server.

Jika respons terputus, 408 atau 5xx, langkah yang sedang diproses ditandai **belum pasti**, karena server mungkin sudah menyimpannya. Penyimpanan ulang ditahan selama halaman terbuka. Muat ulang dan periksa informasi atau foto; jika mengganti password, password baru mungkin sudah berlaku dan perlu diperiksa saat masuk kembali. Permintaan sebelumnya mungkin masih diproses dan tab lain tidak ikut ditahan.

**Contoh.** Guru dengan username lama `guru-latihan` mengganti username menjadi `guru-latihan-7a`. Setelah tersimpan, gunakan username baru saat masuk. Penugasan tetap mengikuti kode guru. Jika muncul pesan **Username sudah tersedia.**, pilih username lain.

## Ganti password

1. Pada bagian **Ganti Password Akun**, isi **Password Saat Ini** dan **Password Baru**. Password baru minimal 8 karakter dan maksimal 1.024 byte dalam UTF-8; beberapa karakter dapat menggunakan lebih dari satu byte.
2. Ulangi isian di **Konfirmasi Password Baru**. Gunakan ikon mata jika perlu memeriksa isian.
3. Klik **Simpan**. Sesi yang digunakan untuk mengganti password tetap masuk. Sesi lain dari akun yang sama dicabut, termasuk sesi pada browser atau perangkat yang sama. Jika hanya mengedit profil, kosongkan semua kolom password.

Jika Admin lupa password, ikuti panduan pemulihan dari layar login. [Keamanan Akun](03-keamanan-akun.md)

## Alur data dan letak kode

| Bagian | Letak | Tugas |
| --- | --- | --- |
| Halaman Profil | [Halaman](../../frontend/src/app/profil/page.jsx), [CSS profil](../../frontend/src/app/profil/profile.module.css) | Menampilkan profil, isian, dan pesan. |
| Sesi dan menu akun | [AppContext](../../frontend/src/context/AppContext.jsx), [navbar](../../frontend/src/components/layout/Header.jsx), [API akun](../../frontend/src/lib/authApi.js) | Memperbarui data yang ditampilkan setelah simpan. |
| Backend | [Controller Profil](../../backend/controllers/auth/profile.go), [model Profil](../../backend/models/profile.go), [layanan password](../../backend/services/auth.go) | Memeriksa isian, mendeteksi username ganda, menyimpan atau menghapus foto, serta mengubah password. |

`PATCH /api/v1/me` menyimpan nama dan username. Foto menggunakan `GET`, `PUT`, dan `DELETE` di `/api/v1/me/foto`. Password menggunakan `PUT /api/v1/me/password`. Semua tindakan memakai akun yang sedang login.

**Cek hasil.** Coba username yang sudah dipakai dan pastikan pesan tampil. Simpan username lain dan foto, lalu muat ulang. Setelah mengganti password, coba masuk dengan password baru dari sesi terpisah. Untuk Wali Kelas atau Guru Mapel, periksa penugasan setelah username berubah. [Uji MariaDB](../../backend/cmd/radistes/foundation_test.go)
