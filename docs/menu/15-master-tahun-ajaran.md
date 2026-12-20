# Master Tahun Ajaran

## Fungsi tombol

| Tombol atau kontrol | Perilaku untuk Admin |
| --- | --- |
| **Tahun Mulai** | Menentukan awal tahun; format pasangan tahun ditampilkan sebagai pratinjau. |
| **Tambah** pada Master Tahun Ajaran | Menambahkan tahun setelah validasi; tahun baru tidak otomatis aktif. |
| **Aktifkan** | Meminta konfirmasi dan mengaktifkan tahun yang dipilih untuk pengguna lain. Tahun yang sudah aktif ditandai dan tidak dapat diaktifkan ulang melalui tombol tersebut. |

**Cakupan:** Admin mengelola tahun ajaran dan memilih satu tahun aktif bersama. Tahun aktif dibaca dari backend oleh modul yang menggunakan pengaturan tahun ajaran.

1. Buka **Pengaturan → Kelas & Tahun Ajaran**, lalu lihat bagian **Master Tahun Ajaran**.
2. Isi tahun mulai, misalnya `2026`, lalu klik **Tambah** pada bagian Master Tahun Ajaran. Sistem membentuk `2026/2027`; pasangan tahun harus berurutan dan tidak boleh duplikat. Server menerima tahun mulai dari `1900` hingga `9998`, karena kedua bagian tahun harus terdiri dari empat digit. Penambahan tidak otomatis mengaktifkan tahun tersebut.
3. Klik **Aktifkan** pada tahun yang dipilih dan konfirmasi. Perubahan berlaku untuk seluruh pengguna; halaman yang sudah terbuka memperbarui data saat tab kembali aktif atau halaman dimuat ulang.
4. Tahun ajaran di **Pengaturan Raport** dapat dipilih dari daftar master. Menyimpan pilihan tersebut juga mengaktifkan tahun untuk semua pengguna. Semester dan pengaturan raport lainnya disimpan di server; aktivasi tahun dan penyimpanan pengaturan adalah dua operasi terpisah.

**Data dan batas:** Daftar dan tahun aktif disimpan di database. Pergantian tahun tidak menghapus rombel, penugasan, atau data tahun sebelumnya. Pada database yang sudah berisi tahun ajaran, migrasi memilih tahun bernama paling akhir sebagai awal; Admin perlu memeriksanya. Pada database tanpa tahun, Admin harus menambah dan mengaktifkan tahun. API yang memiliki ID periode tetap dapat mengakses periode tersebut sesuai haknya; pemilihan tahun aktif bukan penguncian tahun lama. Data siswa dan nilai yang dijelaskan pada panduan terkait menggunakan server; perlindungan seluruh riwayat dan arsip resmi masih memiliki batas yang dijelaskan di [Data Siswa](05-data-siswa.md).

Menu pengelolaan hanya tampil untuk Admin. API pembacaan tahun memerlukan sesi dan digunakan juga oleh akun lain; API tambah dan aktivasi memeriksa hak Admin di server. Uji controller dan HTTP dengan database sintetis memeriksa penolakan kedua perubahan untuk akun non-Admin, tetapi tidak menggantikan pengujian lingkungan sekolah. [Hasil uji](../hasil-uji-alur-sintetis.md)

Jika daftar tahun gagal dimuat, status dan jumlah ditandai **Tidak tersedia** dan perubahan tahun ditahan. Periksa koneksi dan muat ulang. Daftar kosong yang berhasil dimuat tetap memungkinkan Admin menambah tahun pertama.

**Keputusan pemilik, 19 Desember 2026 — butir 23 disetujui:** jika respons tambah atau aktivasi tahun terputus, 408, atau 5xx, hasilnya belum pasti. Halaman menahan perubahan tahun dan kelas sampai proses diperiksa, diulang dengan ID serta isi semula, atau ditutup melalui pemeriksaan server. Catatan proses disimpan pada server dan browser asal; akun yang sama dapat memulihkan catatan yang sudah diterima server dari perangkat lain. Server membatasi satu proses master aktif per akun, mencegah penambahan ganda, dan tidak mengulangi aktivasi yang telah selesai. Catatan sementara dibersihkan setelah hasil pasti tanpa menghapus data tahun. Kiriman yang belum diterima server tetap membutuhkan browser asal. [Rincian alur, migrasi catatan browser, dan batas uji](14-master-kelas.md)

Saat perubahan tahun atau kelas pada halaman ini sedang diproses, tombol perubahan pada kedua bagian dinonaktifkan sampai respons diterima.

**Persiapan SI-MATSAMA:** Migrasi [010](../../backend/migrations/010_master_tahun_ajaran.sql) menyiapkan pemetaan ID tahun lokal, sumber, lingkup instalasi, dan ID eksternal. Tabel pemetaan awalnya kosong. Pemeriksaan kode SI-MATSAMA menemukan rujukan `master_tahun_ajarans.id`; kesamaan label tahun tidak otomatis membuktikan identitas yang sama. Status runtime, kontrak API, pemilik data, dan pencocokan harus diverifikasi pada tahap integrasi. Sinkronisasi belum dijalankan.
