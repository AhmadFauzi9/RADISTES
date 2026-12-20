# Alumni

Diperbarui: 20 Desember 2026.

**Cakupan:** Admin dan Superadmin melihat siswa kelas 9 yang telah ditetapkan lulus melalui Data Siswa. Daftar dibaca dari MySQL; tahun ajaran aktif tidak menjadi satu-satunya tahun yang dapat dilihat. Halaman ini tidak menyediakan akun login Alumni.

## Menetapkan Alumni

1. Buka **Data Siswa** pada tahun dan semester asal yang benar.
2. Tekan ikon topi wisuda **Naik Kelas & Kelulusan** pada toolbar.
3. Pilih kelas 9 asal. Siswa yang belum diproses dicentang secara bawaan; hapus centang pada siswa yang belum lulus.
4. Tekan **Tetapkan Alumni**, periksa jumlah siswa dan tahun kelulusan pada konfirmasi, lalu lanjutkan. Batal tidak menyimpan perubahan baru.
5. Buka **Data Master → Alumni** untuk memeriksa hasilnya.

Kelulusan tidak membuat keanggotaan pada tahun berikutnya dan tidak mengubah tahun aktif sekolah. Keanggotaan tahun asal, identitas, biodata, nilai dan arsip tetap disimpan. Pada daftar tahun asal siswa diberi badge **Alumni** agar status akhirnya terlihat. Pendaftaran manual atau impor keanggotaan baru pada tahun kelulusan atau sesudahnya ditolak untuk identitas yang sudah alumni; NIS tetap menjadi identitas siswa yang sama.

Server menolak kelulusan selain kelas 9 atau jika siswa sudah mempunyai keanggotaan aktif pada tahun setelah kelulusan. Pemrosesan per siswa menggunakan transaksi dan idempotensi. Hasil tidak pasti diperiksa melalui panel pemulihan Data Siswa dengan akun pemilik yang sama. Rincian ada pada [panduan Data Siswa](05-data-siswa.md#naik-kelas-dan-kelulusan).

## Fungsi kontrol

| Tombol atau kontrol | Perilaku |
| --- | --- |
| **Cari alumni** | Mencari NIS atau nama melalui server; pencarian mengembalikan halaman ke awal. |
| **Tahun kelulusan** | Memilih tahun kelulusan dari Master Tahun Ajaran; pilihan awal menampilkan semua tahun. |
| Ikon **Muat Ulang** | Membaca ulang daftar dan pilihan tahun; detail yang sedang terbuka ditutup. |
| Ukuran halaman dan navigasi | Meminta halaman server dengan awal 10 baris, pilihan 10/20/50/100; tidak mengunduh seluruh daftar dahulu. |
| Ikon mata **Detail Alumni** | Membuka biodata, badge tahun kelulusan dan keterangan pindahan pada periode asal jika tersedia. |
| **Cetak Biodata** pada detail | Memakai templat biodata yang sama dengan Data Siswa. Perintah cetak tidak menerbitkan raport baru. |
| **Tutup** pada detail | Menutup detail tanpa mengubah data. |

Daftar menampilkan NIS, nama, kelas terakhir saat penetapan, tahun kelulusan dan tanggal penetapan. Jika pembacaan gagal, tampilkan galat; kegagalan tidak dinyatakan sebagai daftar Alumni kosong. Respons dari permintaan atau akun sebelumnya diabaikan. Admin biasa dan Superadmin dapat membaca; Wali/Guru Mapel tidak diberi akses daftar Alumni.

## Penyimpanan dan bukti

- [Migrasi 049](../../backend/migrations/049_perkembangan_siswa.sql) menambah `perkembangan_siswa`, dengan rujukan ke identitas siswa, tahun/periode/rombel asal, jenis proses, tujuan untuk kenaikan, waktu dan pelaku. Migrasi tidak menetapkan Alumni otomatis.
- [Layanan](../../backend/services/student_progression.go) memeriksa kembali akun aktif, NIS, keanggotaan dan tujuan sebelum menyimpan. Satu hasil tahunan per siswa mencegah pemrosesan ke tujuan berbeda tanpa pemeriksaan.
- [Controller](../../backend/controllers/siswa/progression.go) menyediakan `GET /api/v1/alumni`, dengan pencarian, filter tahun, hitungan total dan pagination dalam snapshot transaksi. [Halaman Alumni](../../frontend/src/app/alumni/page.jsx) membaca hasil tersebut.
- Rujukan kenaikan atau kelulusan dilindungi dari pembersihan salah input melalui [layanan pembersihan](../../backend/services/student_cleanup.go). Nilai dan PDF lama tidak ditulis ulang oleh layanan perkembangan siswa.
- [Uji MariaDB](../../backend/controllers/siswa/progression_test.go) menggunakan database dummy terpisah dan lulus untuk kelulusan, penolakan masuk kembali, riwayat lama, pagination/filter, peran dan status pindahan. Uji API serta pemulihan frontend juga lulus. Chrome headless menguji halaman dan modal terisolasi menggunakan API tiruan; ini tidak menyatakan seluruh alur browser operasional telah diperiksa. Tidak menggunakan data sekolah atau menjalankan `pnpm build`.

Jalankan ulang backend dengan `go run .` untuk memuat migrasi dan endpoint terbaru.
