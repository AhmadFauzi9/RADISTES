# Aktivitas Akun Admin

## Kontrol halaman

Halaman menyajikan aktivitas aplikasi bersama dan keamanan akun sendiri. Data dibaca saat halaman dibuka. Tidak ada tombol untuk menghapus atau mengubah catatan; muat ulang halaman untuk meminta daftar kembali.

**Cakupan:** Aktivitas aplikasi Admin bersama dan kejadian keamanan milik Admin yang sedang masuk. Masing-masing daftar menampilkan paling banyak 200 kejadian terbaru.

**Batas:** Aktivitas aplikasi mencatat permintaan pada daftar rute server yang ditentukan, termasuk pembacaan serta perubahan siswa, guru, penugasan, nilai Leger, pengaturan, dan arsip. Hasil dapat berhasil atau gagal. Pemuatan otomatis juga tercatat, sehingga entri baca tidak selalu berarti Admin membuka halaman secara langsung. Permintaan cetak dan unduh Raport atau Leger oleh Admin juga dicatat sebagai aktivitas browser; **Permintaan tercatat** tidak membuktikan printer mencetak atau file tersimpan. Jika pencatatan browser gagal, aplikasi menampilkan pemberitahuan. Catatan memuat tindakan aplikasi yang ditentukan, bukan setiap klik atau perubahan isian yang belum disimpan. Kegagalan menulis log server dilaporkan pada terminal; daftar ini bukan audit yang menjamin pencatatan saat database gagal. Entri tidak menyimpan isi permintaan, nilai, password, token atau kode pemulihan. Pengujian HTTP dengan dua Admin dan MariaDB sintetis memeriksa pemisahan akses.

**Keputusan pemilik, 10 Desember 2026:** Admin dapat melihat aktivitas aplikasi Admin lain; aktivitas keamanan pribadi seperti perubahan password tetap hanya terlihat oleh pemilik akun. Login dan perubahan password yang berhasil dicatat pada riwayat pribadi sejak fitur sebelumnya aktif; pemulihan yang berhasil dibaca dari riwayat pemulihan. Percobaan login gagal dan logout belum dicatat. Daftar kosong bukan bukti tidak ada aktivitas.

Pencatatan aktivitas browser juga mencakup permintaan cetak biodata dan unduh data siswa, guru, wali kelas, serta status setoran. Catatan tidak memuat isi file atau pilihan penyertaan kredensial. Seluruh nama tindakan tersebut diuji melalui HTTP dengan database sintetis; tidak setiap tombol diuji secara interaktif.

Pembukaan menu aplikasi oleh Admin dicatat menggunakan nama menu yang ditentukan server. Halaman Profil dan Keamanan Akun tidak masuk ke daftar aktivitas bersama. Pembukaan 11 menu aplikasi telah diuji di Chrome terhubung; catatan ini tidak mencakup setiap klik di dalam menu.

Permintaan unduh template siswa, biodata, wali, guru, dan contoh DKN juga dicatat tanpa isi dokumen. Pengujian HTTP memeriksa kelima jenis tindakan template; unduh contoh DKN juga diuji pada Chrome terhubung.

1. Masuk sebagai Admin, klik dropdown akun, lalu pilih **Aktivitas Akun**.
2. Periksa waktu, Admin pelaku, aktivitas aplikasi, dan hasil. Bagian keamanan hanya memuat akun sendiri. Waktu disimpan dalam UTC dan ditampilkan mengikuti zona waktu browser; Wali Kelas dan Guru Mapel tidak dapat membaca daftar Admin.
3. Jika daftar gagal dimuat, muat ulang halaman. Login dan perubahan sandi sebelum fitur ini aktif tidak dapat direkonstruksi dari fitur ini.

Jika akun berganti saat daftar sedang dimuat, hasil akun sebelumnya tidak ditampilkan pada akun yang baru. Tunggu daftar akun baru selesai dimuat.

**Keputusan pemilik:** ketika Admin berganti akun, tampilkan hanya hasil yang diminta untuk akun aktif. Kosongkan tampilan keamanan pribadi selama hasil akun baru dimuat dan abaikan respons akun sebelumnya, termasuk jika pembatalan permintaan tidak menghentikan respons.

**Bukti:** [halaman aktivitas](../../frontend/src/app/riwayat-aktivitas/page.jsx) membaca `GET /api/v1/me/aktivitas` dan `GET /api/v1/admin/aktivitas-aplikasi`; [controller](../../backend/controllers/auth/activity.go) membatasi akses dan jumlah hasil. [Pencatat aplikasi](../../backend/middleware/activity.go) memakai daftar rute yang diizinkan dan [migrasi](../../backend/migrations/028_aktivitas_aplikasi_admin.sql) menyediakan tabel terpisah. [Migrasi aktivitas keamanan](../../backend/migrations/025_aktivitas_akun_admin.sql) menyediakan tabel untuk login dan perubahan sandi; [riwayat pemulihan](../../backend/migrations/004_pemulihan_admin.sql) menyimpan pemulihan yang berhasil. Login dan penggantian sandi dicatat dalam transaksi yang sama dengan perubahan terkait; aktivitas aplikasi dicatat setelah respons handler.

**Pengujian:** database sintetis memeriksa login dan perubahan sandi, pembacaan riwayat pemulihan, penolakan anonim/guru, serta pemisahan antar-Admin. Browser sintetis memeriksa baris login Admin dan pesan pembatasan untuk guru. Pengujian ini tidak membuktikan kejadian yang tidak dicatat atau pemulihan SMTP pada lingkungan sekolah.

Pemeriksaan dan penghentian proses impor siswa, pemulihan DKN/master/katalog/siswa, status arsip serta pembacaan pengaturan Wali ikut dicatat tanpa isi permintaan. Tes HTTP memeriksa pencatatan penolakan pada rute pemulihan yang tidak valid. Rute pribadi akun dan pemulihan keamanan tidak dimasukkan ke riwayat aplikasi bersama.
