# Master Kelas

## Fungsi tombol

| Tombol atau kontrol | Perilaku untuk Admin |
| --- | --- |
| Pilihan **Tingkat** dan **Bagian** | Menentukan kelas baru; pratinjau memperlihatkan gabungan pilihan. |
| **Tambah** pada Master Kelas | Mengirim kelas baru ke server setelah validasi. |
| **Hapus Kelas** | Membuka konfirmasi penghapusan; server menolak kelas yang sudah dipakai. **Batal** membatalkan. |

**Cakupan:** Admin mengatur satu daftar kelas bersama untuk semua tahun ajaran. Penugasan dan data rombel tetap mengikuti tahun ajaran dan periode.

1. Buka **Pengaturan → Kelas & Tahun Ajaran**, lalu lihat bagian **Master Kelas**.
2. Pilih tingkat 7, 8, atau 9 dan bagian A sampai Z, lalu klik **Tambah** pada bagian Master Kelas. Kelas yang sudah ada di master ditolak.
3. Untuk menghapus kelas yang belum digunakan, klik **Hapus** dan konfirmasi. Server menolak penghapusan jika kelas sudah memiliki rombel pada tahun ajaran mana pun.
4. Buka **Data Master → Wali Kelas** untuk menugaskan wali pada kelas yang sudah dibuat.

**Batas:** Daftar kelas bersifat bersama, tetapi rombel dan penugasan disimpan per tahun ajaran dan periode. Misalnya, 7P tetap tersedia dalam daftar pada 2026/2027 walaupun hanya ada data untuk 2025/2026; data tahun sebelumnya tidak disalin. Nilai disimpan per periode dan rombel pada backend.

Menu pengelolaan hanya tampil untuk Admin. API pembacaan master memerlukan sesi dan juga dipakai akun lain oleh aplikasi; API tambah dan hapus memeriksa hak Admin di server. Uji controller dan HTTP dengan database sintetis memeriksa penolakan perubahan untuk akun non-Admin; ini bukan uji seluruh akses melalui browser atau database sekolah. [Hasil uji](../hasil-uji-alur-sintetis.md)

Jika daftar kelas gagal dimuat, jumlah ditandai **Tidak tersedia** dan perubahan kelas ditahan. Jika belum ada tahun aktif, aktifkan tahun terlebih dahulu. Keterangan belum ada kelas hanya ditampilkan setelah daftar berhasil dimuat.

Jika respons tambah atau hapus kelas terputus, 408, atau 5xx, hasilnya belum pasti. Perubahan kelas dan tahun pada halaman ditahan: muat ulang dan periksa data sebelum mencoba lagi. Permintaan sebelumnya mungkin masih diproses, dan penahanan tidak berlaku di tab atau perangkat lain.

Saat perubahan kelas atau tahun pada halaman ini sedang diproses, tombol perubahan pada kedua bagian dinonaktifkan sampai respons diterima.

## Persiapan integrasi SI-MATSAMA

RADISTES mempertahankan ID lokal `master_kelas.id`. Migrasi [008](../../backend/migrations/008_master_kelas_external_identity.sql) menyiapkan tabel pemetaan terpisah berisi ID lokal, nama sistem asal, lingkup instalasi, dan ID eksternal. Kombinasi sistem, lingkup, dan ID eksternal unik; satu kelas lokal hanya dapat memiliki satu ID eksternal untuk sistem dan lingkup yang sama. Penghapusan kelas yang sudah memiliki pemetaan ditolak oleh foreign key. Tabel ini awalnya kosong dan tidak mengubah data kelas atau penugasan.

**Bukti dan batas:** Pada pemeriksaan kode SI-MATSAMA di `/home/jipau/arsip-digital`, catatan `docs/remediation/single-master-kelas/result.md` menyebut ID master permanen dan penugasan wali per tahun. Contoh nama standarnya `7-A`, sedangkan RADISTES menampilkan `7A`. Migrasi SI-MATSAMA `0034_multi_jenjang_class_contract.sql` berstatus disiapkan dan tidak boleh dianggap telah diterapkan hanya karena berkas tersedia. Status runtime dan kontrak API belum diverifikasi.

Belum ada koneksi, sinkronisasi, penulisan pemetaan, atau pencocokan otomatis. Saat tahap integrasi dimulai, verifikasi identitas instalasi dan kelas yang sah di SI-MATSAMA, cocokkan kelas secara eksplisit, lalu uji pemetaan dan data satu rombel serta satu periode. Kode tampilan dan kesamaan nama saja tidak membuktikan identitas yang sama. Hubungan rombel per tahun dan sumber data resminya memerlukan keputusan terpisah; tabel ini hanya memetakan identitas master kelas.
