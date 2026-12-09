# Aktivitas Akun Admin

## Kontrol halaman

Halaman ini menyajikan riwayat akun Admin yang masuk. Data dibaca saat halaman dibuka; lihat jenis dan waktu kejadian pada daftar. Tidak ada tombol untuk menghapus atau mengubah catatan aktivitas pada halaman ini. Gunakan navigasi akun untuk berpindah halaman dan muat ulang halaman untuk meminta daftar kembali.

**Cakupan:** Kejadian keamanan milik akun Admin yang sedang masuk. Halaman menampilkan paling banyak 200 kejadian terbaru.

**Batas:** Login dan perubahan password yang berhasil dicatat sejak fitur ini aktif. Pemulihan yang berhasil dibaca dari riwayat pemulihan yang sudah ada. Percobaan gagal, logout, dan aktivitas lain belum dicatat; daftar kosong bukan bukti bahwa kejadian tersebut tidak pernah terjadi. Sandi, token, dan kode pemulihan tidak dimasukkan ke riwayat.

1. Masuk sebagai Admin, klik dropdown akun, lalu pilih **Aktivitas Akun**.
2. Periksa waktu, aktivitas, dan hasil. Waktu disimpan dalam UTC dan ditampilkan mengikuti zona waktu browser. Setiap Admin hanya dapat membaca riwayat akunnya sendiri; Wali Kelas dan Guru Mapel tidak dapat membaca API ini.
3. Jika daftar gagal dimuat, muat ulang halaman. Login dan perubahan sandi sebelum fitur ini aktif tidak dapat direkonstruksi dari fitur ini.

Jika akun berganti saat daftar sedang dimuat, hasil akun sebelumnya tidak ditampilkan pada akun yang baru. Tunggu daftar akun baru selesai dimuat.

**Bukti:** [halaman aktivitas](../../frontend/src/app/riwayat-aktivitas/page.jsx) membaca `GET /api/v1/me/aktivitas`; [controller](../../backend/controllers/auth/activity.go) membatasi akses dan jumlah hasil. [Migrasi aktivitas](../../backend/migrations/025_aktivitas_akun_admin.sql) menyediakan tabel untuk login dan perubahan sandi; [riwayat pemulihan](../../backend/migrations/004_pemulihan_admin.sql) menyimpan pemulihan yang berhasil. Pencatatan login dan penggantian sandi dilakukan dalam transaksi yang sama dengan perubahan terkait.

**Pengujian:** database sintetis memeriksa login dan perubahan sandi, pembacaan riwayat pemulihan, penolakan anonim/guru, serta pemisahan antar-Admin. Browser sintetis memeriksa baris login Admin dan pesan pembatasan untuk guru. Pengujian ini tidak membuktikan kejadian yang tidak dicatat atau pemulihan SMTP pada lingkungan sekolah.
