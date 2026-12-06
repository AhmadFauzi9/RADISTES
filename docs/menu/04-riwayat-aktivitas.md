# Aktivitas Akun Admin

**Cakupan:** Halaman aktivitas khusus Admin.

**Batas:** Tampilan kosong bukan bukti bahwa tidak ada aktivitas. Catatan reset pada tabel pemulihan tidak sama dengan daftar aktivitas umum pada halaman ini.

**Status.** Halaman dan menu sudah tersedia untuk Admin. Pencatatan aktivitas umum dan daftar riwayat dari Go masih menunggu tahap berikutnya.

**Bukti kode:** Halaman menyediakan tampilan kosong dan navigasi Admin menyediakan tautannya. Tabel pemulihan menyimpan kejadian tertentu; daftar riwayat umum dan kontrak API halaman belum tersedia.

## Buka halaman

1. Masuk sebagai Admin.
2. Klik dropdown akun, lalu pilih **Aktivitas Akun**.
3. Lihat tabel **Waktu**, **Aktivitas**, dan **Hasil**. Saat ini tabel menampilkan **Riwayat belum tersedia**. Wali Kelas dan Guru Mapel tidak melihat tautan ini dan akan melihat pesan pembatasan jika membuka alamat halamannya langsung.

**Contoh hasil setelah terhubung.** Jika Admin mengganti password, riwayat dapat menampilkan baris seperti `29 November 2026, 14.30 | Ganti password | Berhasil`. Ini contoh, bukan aktivitas yang tercatat.

## Letak kode dan kebutuhan integrasi

- [Halaman Riwayat Aktivitas](../../frontend/src/app/riwayat-aktivitas/page.jsx) berisi tabel dan tampilan kosong. [Navbar](../../frontend/src/components/layout/Header.jsx) menampilkan tautan khusus Admin.
- [Tabel `riwayat_pemulihan_akun`](../../backend/migrations/004_pemulihan_admin.sql) sudah menyimpan beberapa kejadian reset. API daftar untuk halaman ini belum tersedia.
- Saat backend dikerjakan, tentukan kejadian yang ditampilkan, izin membaca, serta informasi yang boleh masuk ke catatan. Isi tabel dari Go dan uji bahwa akun guru tidak bisa membuka riwayat Admin.
