# Pengaturan Raport

**Cakupan:** Pengaturan raport oleh Admin dan Wali Kelas.

**Batas:** Penyimpanan browser tidak membagikan pengaturan dan tanda tangan ke akun pada perangkat lain melalui Go. Periksa kembali pratinjau pada browser yang digunakan.

**Status.** Tahun ajaran aktif dibaca dari server. Pengaturan kop, semester, dan tanda tangan raport disimpan di browser. Halaman ini dipakai oleh Admin dan Wali Kelas sesuai perannya.

**Bukti kode:** AppContext menyimpan pengaturan sekolah di localStorage; penyimpanan wali memakai rombel dan nama pemilik. Tanda tangan dari browser lain belum dibuktikan tersedia melalui server.

## Untuk Admin

1. Buka **Pengaturan**. Isi data lembaga dan unggah logo di kartu **Kop Surat Resmi Lembaga**.
2. Pada **Pengaturan Periode & Tanda Tangan**, pilih tahun pelajaran dari Master Tahun Ajaran, lalu isi semester, batas pengiriman, tanggal pembagian, tempat, nama kepala madrasah, dan NIPY. Unggah tanda tangan bila tersedia. Saat disimpan, tahun yang dipilih menjadi tahun aktif untuk semua pengguna.
3. Klik **Simpan Pengaturan Raport**. Buka Dashboard dan pratinjau Raport untuk memeriksa tampilan.

## Untuk Wali Kelas

1. Buka **Pengaturan**. Isi **NIPY Wali Kelas** dan pilih file tanda tangan.
2. Pilih PNG, JPEG, atau WebP hingga 1 MB. Periksa pratinjau gambar sebelum memilih **Simpan Pengaturan Wali Kelas**.
3. Buka pratinjau Raport dari rombel asuh untuk memeriksa nama, NIPY, dan tanda tangan.

**Contoh.** Ubah tanggal pembagian raport pada data contoh, simpan, lalu buka pratinjau `7A`. Periksa tanggal pada lembar raport. Saat memeriksa dari browser lain, ingat bahwa pengaturan ini belum dibagikan melalui Go.

Halaman menyimpan pengaturan sekolah dan wali melalui AppContext. [Halaman Pengaturan](../../frontend/src/app/pengaturan/page.jsx) · [Input gambar](../../frontend/src/components/raport/RaportImageInput.jsx) · [Penyimpanan wali](../../frontend/src/lib/waliReportSettings.js)

**Cek hasil.** Uji simpan, muat ulang, dan pratinjau di browser yang sama. Setelah dihubungkan ke Go, periksa bahwa Admin bisa melihat tanda tangan yang disimpan dari sesi Wali Kelas. [Rincian kontrol](../perilaku-frontend-radistes.md#pengaturan)
