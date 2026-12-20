# Panduan Menu RADISTER

**Cakupan:** indeks panduan pengguna dan catatan status integrasi per menu. Periksa status terhadap kode dan pengujian aktual sebelum menyatakan suatu alur selesai.

Pola penulisan dan pembaruan dokumen dijelaskan dalam [Pola Dokumentasi RADISTER](../pola-dokumentasi.md).

Aturan data identik, impor sebagian, rincian kegagalan, dan pengulangan proses dijelaskan dalam [Pemeriksaan Impor](../pemeriksaan-impor.md).

Ruang lingkup dan batas pemeriksaan pembaruan dokumentasi dicatat dalam [Catatan Pembaruan Dokumentasi](../catatan-pembaruan-dokumentasi.md).

Mulai dari berkas **01 Login dan Setup Admin**, lalu gunakan panduan sesuai menu; panduan master kelas dan tahun ajaran tersedia pada nomor 14 dan 15. Untuk pengujian, gunakan satu rombel dan satu periode STS, misalnya **7A, STS Ganjil 2026/2027** dengan data contoh. Pekerjaan yang belum terbukti selesai dicatat di [daftar pekerjaan](../../DAFTAR-PEKERJAAN-BELUM-SELESAI.md).

Setiap panduan memuat bagian fungsi tombol atau kontrol dan alur penggunaannya sesuai kode yang diperiksa. Tombol modal, perbedaan peran dan batas penyimpanan dijelaskan pada panduan terkait; tombol navigasi bersama dijelaskan pada [Dashboard dan Nilai Terbaik](09-dashboard-dan-nilai-terbaik.md). Uraian tersebut merupakan pemeriksaan kode, bukan bukti bahwa setiap interaksi telah diuji di browser.

## Pilih menu

| Menu atau halaman                     | Kondisi di kode saat ini                                                                                                                                                                               | Panduan                                                                               |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| Login dan Setup Admin                 | Terhubung ke Go dan MariaDB.                                                                                                                                                                           | [Login dan Setup](01-login-dan-setup.md)                                              |
| Profil Akun                           | Terhubung ke Go untuk Admin, Wali Kelas, dan Guru Mapel.                                                                                                                                               | [Profil Akun](02-profil-akun.md)                                                      |
| Keamanan Akun dan Lupa Password Admin | Terhubung ke Go. Pengiriman email memakai konfigurasi SMTP.                                                                                                                                            | [Keamanan Akun](03-keamanan-akun.md)                                                  |
| Aktivitas Admin                       | Aktivitas aplikasi pada rute yang dicatat dapat dilihat sesama Admin; aktivitas keamanan pribadi hanya dapat dilihat pemilik. Pencatatan belum mencakup setiap aksi browser dan bukan audit lengkap.   | [Aktivitas Admin](04-riwayat-aktivitas.md)                                            |
| Data Siswa                            | Identitas, biodata, keanggotaan, nilai dan data pendukung siswa terhubung ke Go/MySQL untuk periode STS.                                                                                               | [Data Siswa](05-data-siswa.md)                                                        |
| Data Master → Wali Kelas              | Simpan, impor, dan hapus penugasan menggunakan Go; akun baru dibuat jika diperlukan.                                                                                                                   | [Wali Kelas](06-wali-kelas.md)                                                        |
| Data Master → Guru Mapel              | Identitas, akun, dan penugasan terhubung ke Go/MySQL; mapel baru diperiksa terhadap katalog server.                                                                                                    | [Guru Mapel](07-guru-mapel.md)                                                        |
| Data Master → Mata Pelajaran          | Katalog, urutan, dan status aktif disimpan di server; inisialisasi dan perubahan lintas sesi diuji dengan data sintetis.                                                                               | [Mata Pelajaran](08-mata-pelajaran.md)                                                |
| Dashboard dan Nilai Terbaik           | Ringkasan dihitung di frontend dari data server yang berhasil dimuat; lonceng Admin/Wali menampilkan setoran terakhir, bukan status belum dibaca.                                                      | [Dashboard dan Nilai Terbaik](09-dashboard-dan-nilai-terbaik.md)                      |
| Setor Nilai                           | Draft, status kirim dan nilai Leger disimpan di Go/MySQL.                                                                                                                                              | [Setor Nilai](10-setor-nilai.md)                                                      |
| Leger                                 | Nilai, koreksi, data pendukung dan kunci kelas disimpan di Go/MySQL; statistik dihitung frontend.                                                                                                      | [Leger](11-leger.md)                                                                  |
| Raport                                | Identitas, nilai, data pendukung, pengaturan dan tanda tangan dibaca dari server; pratinjau dan PDF dibuat di frontend. Arsip versi tersedia, dengan batas pemeriksaan kesesuaian PDF terhadap sumber. | [Raport](12-raport.md)                                                                |
| Pengaturan                            | Kop, semester, dan tanda tangan disimpan di server; aktivasi tahun adalah operasi terpisah.                                                                                                            | [Pengaturan Raport](13-pengaturan.md)                                                 |
| Pengaturan → Kelas & Tahun Ajaran     | Master kelas dan tahun ajaran dikelola di server pada satu halaman.                                                                                                                                    | [Master Kelas](14-master-kelas.md) · [Master Tahun Ajaran](15-master-tahun-ajaran.md) |

Data yang tersimpan di browser mengikuti browser yang dipakai. Data di memori aplikasi bisa hilang saat halaman dimuat ulang. Data yang benar-benar disimpan melalui Go menggunakan database dan dapat dibaca lintas perangkat sesuai izin akun; hal ini tidak berlaku otomatis untuk semua menu.

## Dasar pemeriksaan status

**Keputusan pemilik — penanda Wali aktif disetujui:** selama Wali membuka aplikasi, browser mengirim heartbeat sekitar setiap 30 detik, termasuk ketika tab berada di latar belakang. Admin membaca ulang status sekitar setiap 30 detik. Server menganggap Wali aktif bila sesi masih berlaku dan heartbeat terakhir diterima dalam 90 detik; sesudah logout atau heartbeat kedaluwarsa, tampilan Admin mengikuti pemeriksaan berhasil berikutnya. Browser dapat menunda heartbeat tab latar belakang. Penanda menunjukkan perkiraan kehadiran, bukan bukti Wali sedang mengedit atau kunci transaksi. Jika pembacaan gagal, tampilkan status tidak tersedia, bukan tidak aktif. Penahanan atau peringatan tindakan tetap mengikuti aturan menu masing-masing; Leger Admin tetap hanya baca ketika Wali aktif. Sisa pemeriksaan cakupan browser dicatat sebagai **TL-05** pada [catatan tindak lanjut](../../DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md#catatan-tindak-lanjut--keputusan-sudah-disetujui) dan dibahas setelah seluruh keputusan ditinjau.

Pada operasi perubahan server, modal **Menyimpan perubahan** menahan navigasi dan pergantian akun dari aplikasi selama permintaan berlangsung. Pelacakan rangkaian juga mencakup Profil, Pengaturan, master kelas/tahun, katalog mapel, pemulihan siswa/DKN/nilai/guru, serta penerbitan arsip. Impor siswa dan penugasan Wali memakai penjagaan rangkaian masing-masing; penjagaan Wali dilepas saat Admin perlu memilih guru bernama sama. Heartbeat kehadiran, pencatatan aktivitas latar, dan penyiapan akun otomatis tidak memunculkan modal simpan. Hasil tidak pasti tetap memerlukan pemeriksaan pada menu terkait. Modal tidak membatalkan transaksi yang sudah tersimpan dan tidak menahan penutupan browser atau perubahan dari perangkat lain.

**Keputusan pemilik — modal proses bersama disetujui:** pertahankan alur tersebut, termasuk pada penyimpanan otomatis nilai dan data pendukung. Contoh: ketika Wali A mengubah catatan siswa di Leger, modal tampil selama perubahan dikirim dan diproses, lalu ditutup setelah rangkaian permintaan selesai; jika respons terputus dan hasil belum pasti, halaman menggunakan alur pemulihan yang sesuai. Keputusan ini menetapkan perilaku yang diinginkan, bukan bukti bahwa seluruh menu telah diuji di browser operasional. Pemeriksaan cakupan dan kenyamanan yang tersisa dicatat sebagai **TL-03** pada [catatan tindak lanjut](../../DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md#catatan-tindak-lanjut--keputusan-sudah-disetujui), untuk dibahas setelah seluruh keputusan selesai ditinjau.

Logout menunggu antrean simpan sebelum mencabut sesi. Penutupan tab/browser membatalkan transport permintaan dan menahan kiriman berikutnya dari dokumen tersebut. Pembatalan sebelum commit dapat menggulung balik transaksi; perubahan yang sudah commit tetap berlaku. Karena sinyal penutupan dapat terlambat atau tidak sampai, pemeriksaan status pada menu tetap menjadi sumber kebenaran hasil proses. Catatan pemulihan tidak dihapus hanya karena pengguna logout atau menutup browser.

**Keputusan pemilik, 20 Desember 2026 — butir 32, pilihan 1:** pertahankan alur tersebut untuk pengguna Admin, Wali dan Guru Mapel. Saat penyimpanan berjalan, modal proses menahan navigasi dan logout di aplikasi. Penutupan tab/browser mengirim upaya pembatalan melalui `AbortSignal` pada `pagehide` dan dokumen yang ditutup tidak boleh memulai kiriman baru atau pengulangan otomatis. Server memakai konteks permintaan dan transaksi: pembatalan yang diterima sebelum commit menggulung balik transaksi tersebut; hasil yang telah commit tetap disimpan. Untuk impor parsial, baris yang sudah commit tetap berhasil meskipun kiriman baris berikutnya berhenti. Saat login kembali, periksa hasil atau gunakan pengulangan dengan ID proses yang sama sesuai menu. Browser/OS yang berhenti mendadak mungkin tidak menjalankan `pagehide`; menutup browser tidak menjamin semua perubahan batal. Persetujuan mempertahankan workflow ini dan tidak menyatakan adanya pengujian browser atau perangkat baru.

| Kelompok                 | Bukti kode yang dapat diperiksa                                                                                                                                                                                                                                 | Batas kesimpulan                                                                                                  |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Akun dan sesi            | [Pemanggil API akun](../../frontend/src/lib/authApi.js) dan [pendaftaran rute Go](../../backend/routes/routes.go).                                                                                                                                              | Rute yang tersedia belum membuktikan layanan, database, dan SMTP pada lingkungan tertentu berjalan.               |
| Siswa dan biodata        | [Halaman Data Siswa](../../frontend/src/app/data-siswa/page.jsx), [layanan siswa](../../backend/services/student_management.go), dan [rute Go](../../backend/routes/routes.go).                                                                                 | Daftar siswa, nilai dan data pendukung siswa pada raport memakai server.                                          |
| Penugasan dan pengaturan | [AppContext](../../frontend/src/context/AppContext.jsx) membaca penugasan dan pengaturan melalui API; simpan, impor, dan hapus wali memakai [API penugasan](../../backend/controllers/wali/controller.go).                                                      | Pengujian data sekolah masih diperlukan.                                                                          |
| Nilai dan raport         | [Setor Nilai](../../frontend/src/app/setor-nilai/page.jsx), [layanan penilaian](../../backend/services/penilaian.go), [AppContext](../../frontend/src/context/AppContext.jsx), dan [template raport](../../frontend/src/components/raport/PrintableRaport.jsx). | Draft, nilai, katalog dan pengaturan tersimpan di server. Kode template belum membuktikan hasil cetak di printer. |

Tabel ini merangkum pemeriksaan statis terhadap jalur utama, bukan hasil menjalankan seluruh skenario pengguna. Catat hasil aktual dan lingkungan ketika melakukan pengujian.

## Letak kode dan dokumen

```text
docs/menu/                    Panduan penggunaan dan pengembangan per menu
frontend/src/app/             Halaman yang dibuka dari menu
frontend/src/components/      Form, tabel, dialog, dan komponen bersama
frontend/src/context/         Data dan sesi yang dipakai bersama oleh halaman
frontend/src/lib/             Pemanggil API, pembaca Excel, dan fungsi pendukung
backend/routes/               Alamat API dan penghubungnya ke kode Go
backend/controllers/          Menerima permintaan dan mengirim hasil
backend/services/             Menjalankan aturan aplikasi
backend/models/               Membaca dan menyimpan data di database
backend/migrations/           Perubahan struktur tabel database
backend/cmd/radister/         Uji integrasi dengan MariaDB
```

## Saat mengerjakan menu berikutnya

1. Baca langkah penggunaan dan kontrol yang sudah disetujui. Tentukan satu alur yang akan dihubungkan ke Go. [Panduan kontrol frontend](../perilaku-frontend-radister.md)
2. Catat siapa yang boleh melakukan tiap langkah, data yang dibaca atau disimpan, dan contoh hasil yang harus terlihat. Gunakan aturan persetujuan di Master Plan jika perlu mengubah tampilan atau perilaku. [Master Plan](../../master%20plan.md)
3. Setelah kode selesai, perbarui panduan menu di perubahan yang sama. Isi langkah, contoh, folder atau file, alamat API jika ada, cara menguji, dan bagian yang masih menunggu. Perbarui status di tabel halaman ini.
4. Uji alur dari peran yang tepat. Untuk data yang sudah terhubung, periksa hasil setelah muat ulang dan dari akun lain yang berhak melihatnya.

Untuk melihat alur dari penyiapan rombel sampai cetak raport, gunakan [Alur Penggunaan RADISTER](../workflow-radister.md). Untuk menyiapkan server Go dan database lokal, gunakan [Panduan Backend](../../backend/README.md).
