# Status pengelolaan siswa dan riwayat

Diperbarui: 20 Desember 2026.

Sesuai keputusan terbaru pemilik, tampilan riwayat keanggotaan diganti dengan alur **Naik Kelas & Kelulusan**, halaman **Alumni**, dan keterangan pindahan sederhana pada detail siswa. Catatan keanggotaan tetap disimpan secara internal.

1. [x] Pembersihan salah input dengan pemeriksaan ketergantungan dan idempotensi.
2. [x] Kenaikan kelas 7→8 dan 8→9 ke rombel pilihan pada semester ganjil tahun berikutnya.
3. [x] Penetapan siswa kelas 9 sebagai Alumni dan halaman daftar Alumni.
4. [x] Keterangan **Pindahan dari 7A** pada detail siswa; tidak membuat halaman khusus riwayat rombel.

Alur, batas penerapan, fungsi tombol dan bukti pengujian dipelihara pada [panduan Data Siswa](docs/menu/05-data-siswa.md) dan [panduan Alumni](docs/menu/16-alumni.md). Perilaku akun guru terdapat pada [panduan Guru Mapel](docs/menu/07-guru-mapel.md).

Tidak ada butir implementasi tersisa dalam dokumen ini. Integrasi SI-MATSAMA tidak termasuk dalam pekerjaan ini. Pengujian menggunakan data dummy terpisah.
