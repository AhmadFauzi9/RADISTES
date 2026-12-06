# Guru Mapel

**Cakupan:** Admin mengelola penugasan mengajar per guru, mata pelajaran, rombel, tahun ajaran, dan semester STS.

**Sumber data:** Identitas guru dan akun login menggunakan tabel MySQL yang sama dengan Wali Kelas. Penugasan mapel disimpan di `penugasan_guru_mapel`, terhubung ke guru, rombel, dan periode. Daftar menampilkan guru yang sudah ada, termasuk wali yang belum mempunyai penugasan mapel. Data contoh dan penugasan lama yang tersimpan di browser tidak digunakan atau diimpor otomatis.

**Batas:** Katalog mata pelajaran masih menggunakan data frontend/browser; kode mapel dalam penugasan tersimpan di server, tetapi backend belum memvalidasinya terhadap katalog server. Penyimpanan nilai dan pengiriman nilai mengikuti batas masing-masing modul dan tidak otomatis menjadi permanen karena perubahan ini.

## Tambah dan edit penugasan

1. Masuk sebagai Admin, pilih tahun ajaran aktif dan semester, lalu buka **Data Master → Guru Mapel**. Jika guru belum ada atau belum memiliki kode kurikulum, tekan tombol **Tambah Guru Mapel**, isi kode dan nama lengkap, lalu simpan. Guru baru mendapat akun; guru yang namanya cocok secara unik memakai identitas dan akun yang sudah ada. Bila ada beberapa nama yang cocok, pilih guru yang benar saat diminta.
2. Klik **Tambah Penugasan Guru**. Pilih kode atau nama guru yang sudah tercatat; pilihan lain terisi otomatis. Pilih mapel aktif, centang rombel yang diajar, lalu simpan. Guru yang belum memiliki kode kurikulum belum dapat dipilih pada formulir ini.
3. Tabel menampilkan satu baris per guru. Klik **Detail Penugasan** untuk melihat kelas dan mapelnya, kemudian gunakan tombol edit atau hapus pada penugasan yang dipilih.
4. Sistem memakai kembali identitas dan akun guru yang cocok. Nama wali kelas mengikuti data Wali Kelas. Jika beberapa guru memiliki nama yang cocok, pilih guru yang benar saat diminta; periksa identitas sebelum melanjutkan.

Jika kode kurikulum sudah terpasang, kode tersebut menunjuk guru yang terdaftar. Pada impor, perbedaan nama yang bukan sekadar variasi gelar yang dikenali ditampilkan untuk diperiksa Admin; jika dilanjutkan, penugasan memakai nama dan akun guru yang terdaftar. Untuk kode yang belum terpasang, pencocokan nama mengabaikan kapitalisasi dan spasi serta gelar tertentu setelah koma, misalnya `Kumalasari, S.Pd` dan `Kumalasari, S.Pd., Gr.`. Pencocokan nama saja tidak menjamin dua orang bernama sama adalah orang yang sama.

## Impor dari Excel

1. Buka **Impor Penugasan Excel** dan unduh template.
2. Isi satu baris untuk setiap guru, rombel, dan mapel menggunakan pilihan kelas dan kode mapel yang tersedia.
3. Unggah berkas, periksa hasil baca, lalu klik **Impor Penugasan**. Jika diminta, pilih identitas guru yang sesuai. Kesalahan pada satu baris membatalkan penyimpanan seluruh kiriman; perbaiki berkas dan ulangi.

Impor ini untuk berkas yang dipilih Admin, bukan migrasi otomatis data lama dari browser.

## Akun bersama

Guru yang juga wali kelas memakai satu akun dan sandi yang sama. Jika guru belum memiliki akun, sistem membuat akun saat penugasan disimpan; username diupayakan dari kata pertama nama, lalu kata berikutnya jika sudah digunakan. Admin dapat melihat sandi yang tersedia atau meresetnya melalui kolom akun. Perubahan sandi berlaku untuk akun yang sama pada kedua menu. [Panduan sandi wali](06-wali-kelas.md#bagikan-sandi-awal) · [Profil Akun](02-profil-akun.md)

## Kode kurikulum dan hapus guru

Kolom Kode menampilkan nomor kurikulum, terpisah dari kode internal akun. Daftar sekolah disediakan melalui migrasi; guru yang sudah ada dicocokkan hanya jika nama lengkapnya sama dan unik. Tanda `—` berarti kode belum terpasang. Gunakan **Tambah Guru Mapel** untuk mengaitkan kode pada guru yang namanya cocok atau membuat guru baru tanpa penugasan. Kode yang sudah dipakai guru lain ditolak. Pencocokan otomatis saat migrasi tidak membuat seluruh guru pada daftar menjadi akun baru.

Untuk menghapus guru dan akunnya, tekan ikon tempat sampah pada baris yang benar dan konfirmasi. Sistem menolak penghapusan apabila guru masih mempunyai penugasan wali atau mapel pada periode mana pun. Penghapusan yang berhasil juga menghapus kontak dan sesi akun tersebut; periksa nama dan username sebelum mengonfirmasi.

## Bukti implementasi dan pengujian

- [Halaman Guru Mapel](../../frontend/src/app/guru-mapel/page.jsx) dan [AppContext](../../frontend/src/context/AppContext.jsx) membaca guru dan penugasan melalui API.
- [Migrasi tabel penugasan](../../backend/migrations/011_penugasan_guru_mapel.sql), [controller](../../backend/controllers/siswa/guru_mapel.go), dan [service](../../backend/services/guru_mapel.go) mengatur penyimpanan, transaksi, dan pembatasan akses. Admin dapat membaca dan mengubah penugasan; guru hanya dapat membaca penugasannya sendiri.
- [Uji integrasi MariaDB](../../backend/services/guru_mapel_integration_test.go) mencakup penggunaan akun wali, penyimpanan, rollback dan pembatasan akses. Uji tersebut menggunakan database uji terpisah; hasilnya tidak membuktikan semua interaksi browser telah diperiksa.
