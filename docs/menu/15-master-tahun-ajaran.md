# Master Tahun Ajaran

**Cakupan:** Admin mengelola tahun ajaran dan memilih satu tahun aktif bersama. Tahun aktif dibaca dari backend oleh modul yang menggunakan pengaturan tahun ajaran.

1. Buka **Pengaturan → Kelas & Tahun Ajaran**, lalu lihat bagian **Master Tahun Ajaran**.
2. Isi tahun mulai, misalnya `2026`, lalu klik **Tambah Tahun Ajaran**. Sistem membentuk `2026/2027`; tahun harus berurutan dan tidak boleh duplikat.
3. Klik **Aktifkan** pada tahun yang dipilih dan konfirmasi. Perubahan berlaku untuk seluruh pengguna; halaman yang sudah terbuka memperbarui data saat tab kembali aktif atau halaman dimuat ulang.
4. Tahun ajaran di **Pengaturan Raport** dapat dipilih dari daftar master. Menyimpan pilihan tersebut juga mengaktifkan tahun untuk semua pengguna. Semester dan pengaturan raport lainnya masih mengikuti penyimpanan browser masing-masing; penyimpanan tahun dan pengaturan browser bukan satu transaksi.

**Data dan batas:** Daftar dan tahun aktif disimpan di database. Pergantian tahun tidak menghapus rombel, penugasan, atau data tahun sebelumnya. Pada database yang sudah berisi tahun ajaran, migrasi memilih tahun bernama paling akhir sebagai awal; Admin perlu memeriksanya. Pada database tanpa tahun, Admin harus menambah dan mengaktifkan tahun. API yang memiliki ID periode tetap dapat mengakses periode tersebut sesuai haknya; pemilihan tahun aktif bukan penguncian tahun lama. Data nilai dan siswa yang belum terhubung ke backend tetap memiliki batas prototipe.

**Persiapan SI-MATSAMA:** Migrasi [010](../../backend/migrations/010_master_tahun_ajaran.sql) menyiapkan pemetaan ID tahun lokal, sumber, lingkup instalasi, dan ID eksternal. Tabel pemetaan awalnya kosong. Pemeriksaan kode SI-MATSAMA menemukan rujukan `master_tahun_ajarans.id`; kesamaan label tahun tidak otomatis membuktikan identitas yang sama. Status runtime, kontrak API, pemilik data, dan pencocokan harus diverifikasi pada tahap integrasi. Sinkronisasi belum dijalankan.
