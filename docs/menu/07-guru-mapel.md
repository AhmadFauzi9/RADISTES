# Guru Mapel

**Cakupan:** Admin mengelola penugasan mengajar per guru, mata pelajaran, rombel, tahun ajaran, dan semester STS.

**Sumber data:** Identitas guru dan akun login menggunakan tabel MySQL yang sama dengan Wali Kelas. Penugasan mapel disimpan di `penugasan_guru_mapel`, terhubung ke guru, rombel, dan periode. Daftar menampilkan guru yang sudah ada, termasuk wali yang belum mempunyai penugasan mapel. Data contoh dan penugasan lama yang tersimpan di browser tidak digunakan atau diimpor otomatis.

**Batas:** Katalog mata pelajaran bersama disimpan di server. Penugasan baru diperiksa terhadap mapel aktif; penugasan dan nilai lama tidak dihapus saat mapel dinonaktifkan. Pengujian lintas sesi menyeluruh masih diperlukan.

Satu mata pelajaran pada rombel dan periode yang sama hanya dapat ditugaskan kepada satu guru aktif. Penugasan pada rombel atau periode lain tetap diperbolehkan. Jika data lama mengandung penugasan ganda, Admin dapat mengakhiri penugasan yang tidak digunakan. Penugasan yang diakhiri tidak lagi memberi akses atau menerima setoran, sementara draft, riwayat setoran, dan nilai Leger tetap tersimpan. Guru pengganti dapat ditugaskan; nilai di Leger tetap ada sampai dikoreksi atau dikirim ulang oleh guru pengganti.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol | Perilaku untuk Admin |
| --- | --- |
| Kotak pilih guru / kepala tabel | Memilih satu guru atau seluruh guru pada halaman saat ini. Pilihan dapat tetap ada saat filter atau halaman berubah. |
| **Tambah Guru** | Membuka formulir kode dan nama; **Simpan Guru** membuat atau mengaitkan identitas dan akun sesuai pemeriksaan server. |
| **Tambah Penugasan Guru** | Membuka pilihan guru, mapel dan rombel. **Simpan Penugasan** mengirim penugasan baru. |
| **Impor Penugasan Excel** | Membuka impor; **Unduh Template Excel** membuat template dan **Impor Penugasan** mengirim baris yang dibaca. |
| **Unduh Excel** | Membuka pilihan ekspor dengan atau tanpa username dan password. Ekspor menggunakan guru terpilih jika ada, atau semua guru sesuai filter jika tidak ada pilihan. Sandi yang tidak dapat dibaca ditulis sebagai tidak tersedia. |
| **Hapus Terpilih** | Meminta konfirmasi penghapusan guru dan akun yang dipilih, lalu mengirim satu guru per permintaan. Guru dengan penugasan aktif atau riwayat yang dilindungi ditolak; yang belum terhapus tetap terpilih. Jika hasil suatu permintaan belum pasti, baris berikutnya tidak dikirim. |
| **Detail Penugasan** | Menampilkan seluruh penugasan guru. Di dalamnya, kotak pilih dan tombol hapus dapat mengakhiri satu atau beberapa penugasan; **Tutup** menutup detail. Penghapusan penugasan berbeda dari penghapusan guru dan akunnya. |
| **Edit Penugasan** | Membuka formulir untuk mengubah penugasan guru pada mapel yang dipilih; **Simpan Perubahan** mengirim perubahan. |
| **Hapus Guru dan Akun** | Meminta konfirmasi dan menghapus satu guru beserta akunnya jika pemeriksaan penugasan dan riwayat mengizinkan. |
| Ikon mata / kunci pada kolom password | Mata menampilkan atau menyembunyikan sandi yang tersedia; kunci meminta konfirmasi untuk membuat sandi baru. |

**Belum tersedia:** tombol **Edit Terpilih** untuk mengubah kode, nama, dan penugasan beberapa guru. Tombol pilihan, hapus terpilih dan ekspor yang baru ditambahkan belum diuji secara interaktif di browser.

## Tambah dan edit penugasan

1. Masuk sebagai Admin, pilih tahun ajaran aktif dan semester, lalu buka **Data Master → Guru Mapel**. Jika guru belum ada atau belum memiliki kode kurikulum, tekan tombol **Tambah Guru Mapel**, isi kode dan nama lengkap, lalu simpan. Guru baru mendapat akun; guru yang namanya cocok secara unik memakai identitas dan akun yang sudah ada. Bila ada beberapa nama yang cocok, pilih guru yang benar saat diminta.
2. Klik **Tambah Penugasan Guru**. Pilih kode atau nama guru yang sudah tercatat; pilihan lain terisi otomatis. Pilih mapel aktif. Rombel yang sudah ditugaskan otomatis tercentang dan tidak dapat dilepas pada formulir tambah; centang rombel baru lalu simpan. Guru yang belum memiliki kode kurikulum belum dapat dipilih pada formulir ini.
3. Tabel menampilkan satu baris per guru. Gunakan tombol **Edit Penugasan** pada baris guru untuk memilih mapel yang sudah ditugaskan dan mengubah rombelnya. Gunakan **Detail Penugasan** untuk melihat seluruh kelas dan mapel, serta menghapus satu atau beberapa penugasan. Penghapusan terpilih diproses satu per satu; jika ada yang gagal, yang gagal tetap terpilih untuk diperiksa.
4. Sistem memakai kembali identitas dan akun guru yang cocok. Nama wali kelas mengikuti data Wali Kelas. Jika beberapa guru memiliki nama yang cocok, pilih guru yang benar saat diminta; periksa identitas sebelum melanjutkan.

Jika kode kurikulum sudah terpasang, kode tersebut menunjuk guru yang terdaftar. Pada impor, perbedaan nama yang bukan sekadar variasi gelar yang dikenali ditampilkan untuk diperiksa Admin; jika dilanjutkan, penugasan memakai nama dan akun guru yang terdaftar. Untuk kode yang belum terpasang, pencocokan nama mengabaikan kapitalisasi dan spasi serta gelar tertentu setelah koma, misalnya `Kumalasari, S.Pd` dan `Kumalasari, S.Pd., Gr.`. Pencocokan nama saja tidak menjamin dua orang bernama sama adalah orang yang sama.

Jika respons penghapusan terpilih terputus, kedaluwarsa, atau server memberi galat 5xx, hasil satu penghapusan dianggap belum pasti dan baris berikutnya tidak dikirim. Tutup detail, muat ulang dan periksa penugasan sebelum mencoba lagi; permintaan lama mungkin masih diproses. Penahanan perubahan hanya berlaku pada halaman saat itu, bukan lintas tab atau perangkat.

Perubahan guru dan penugasan satuan juga menampilkan hasil belum pasti jika respons terputus, kedaluwarsa, atau server memberi galat 5xx. Tutup formulir, muat ulang, dan periksa data sebelum mengulangi; permintaan sebelumnya dapat saja sudah tersimpan atau masih diproses.

Saat penambahan atau penghapusan guru maupun penyimpanan atau penghapusan penugasan sedang diproses, perubahan guru dan penugasan lain pada halaman menunggu sampai operasi selesai. Penahanan ini tidak berlaku untuk reset sandi, tab lain, atau perangkat lain.

Setelah perubahan, daftar guru dan penugasan dimuat ulang. Tombol perubahan ditahan selama pemuatan atau jika daftar gagal dimuat; periksa koneksi dan muat ulang halaman jika muncul pesan gagal. Data yang masih terlihat selama pemuatan mungkin belum terbaru.

Jika daftar guru berubah ketika formulir edit penugasan masih terbuka, penyimpanan formulir tersebut ditahan. Catat pilihan yang diperlukan, tutup formulir, lalu buka kembali edit dari daftar terbaru. Pemeriksaan ini bergantung pada daftar yang telah dimuat di halaman dan bukan penguncian perubahan pada tab atau perangkat lain.

Saat menyimpan edit, server juga membandingkan daftar penugasan asal guru dan mapel dengan yang dibuka Admin. Jika penugasan tersebut berubah pada sesi lain, server menolak penyimpanan agar pilihan lama tidak menimpa perubahan baru. Formulir mempertahankan pilihan untuk dicatat, menahan penyimpanan ulang dan memuat ulang daftar guru; setelah daftar tersedia, tutup formulir lalu buka kembali dan periksa sebelum mengedit. Klien lama yang belum mengirim daftar penugasan asal harus diperbarui.

## Impor dari Excel

1. Buka **Impor Penugasan Excel** dan unduh template.
2. Isi satu baris untuk setiap guru, rombel, dan mapel menggunakan pilihan kelas dan kode mapel yang tersedia.
3. Unggah berkas, periksa hasil baca, lalu klik **Impor Penugasan**. Jika diminta, pilih identitas guru yang sesuai. Kesalahan pada satu baris membatalkan penyimpanan seluruh kiriman; perbaiki berkas dan ulangi.

Impor ini untuk berkas yang dipilih Admin, bukan migrasi otomatis data lama dari browser.

## Akun bersama

Guru yang juga wali kelas memakai satu akun dan sandi yang sama. Jika guru belum memiliki akun, sistem membuat akun saat guru atau penugasan disimpan. Username dicoba dari kata nama yang dapat digunakan, lalu kata berikutnya; singkatan awal seperti **Ah.** dilewati jika ada kata nama berikutnya. Jika semua kandidat nama sudah dipakai, server mencoba kandidat pertama ditambah kode kurikulum, misalnya `fauzi35`. Jika kode tidak tersedia atau gabungannya sudah dipakai, penyimpanan dihentikan agar Admin memeriksa data. Admin dapat melihat sandi yang tersedia atau meresetnya melalui kolom akun. Perubahan sandi berlaku untuk akun yang sama pada kedua menu. [Panduan sandi wali](06-wali-kelas.md#bagikan-sandi-awal) · [Profil Akun](02-profil-akun.md)

## Kode kurikulum dan hapus guru

Kolom Kode menampilkan nomor kurikulum, terpisah dari kode internal akun. Daftar sekolah disediakan melalui migrasi; guru yang sudah ada dicocokkan hanya jika nama lengkapnya sama dan unik. Tanda `—` berarti kode belum terpasang. Gunakan **Tambah Guru Mapel** untuk mengaitkan kode pada guru yang namanya cocok atau membuat guru baru tanpa penugasan. Kode yang sudah dipakai guru lain ditolak. Pencocokan otomatis saat migrasi tidak membuat seluruh guru pada daftar menjadi akun baru.

Untuk menghapus guru dan akunnya, tekan ikon tempat sampah pada baris yang benar dan konfirmasi. Penugasan mapel yang sudah diakhiri dan tidak memiliki draft atau riwayat setoran dibersihkan saat guru dihapus. Sistem menolak penghapusan jika masih ada penugasan aktif atau riwayat nilai maupun pengaturan raport yang perlu dipertahankan, dengan pesan yang membedakan kedua kondisi tersebut. Penghapusan yang berhasil juga menghapus kontak dan sesi akun; periksa nama dan username sebelum mengonfirmasi.

## Bukti implementasi dan pengujian

- [Halaman Guru Mapel](../../frontend/src/app/guru-mapel/page.jsx) dan [AppContext](../../frontend/src/context/AppContext.jsx) membaca guru dan penugasan melalui API.
- [Migrasi tabel penugasan](../../backend/migrations/011_penugasan_guru_mapel.sql), [controller](../../backend/controllers/siswa/guru_mapel.go), dan [service](../../backend/services/guru_mapel.go) mengatur penyimpanan, transaksi, dan pembatasan akses. Admin dapat membaca dan mengubah penugasan; guru hanya dapat membaca penugasannya sendiri.
- [Uji integrasi MariaDB](../../backend/services/guru_mapel_integration_test.go) mencakup penggunaan akun wali, penyimpanan, rollback dan pembatasan akses. Uji tersebut menggunakan database uji terpisah; hasilnya tidak membuktikan semua interaksi browser telah diperiksa.
