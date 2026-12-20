# Master Kelas

## Fungsi tombol

| Tombol atau kontrol | Perilaku untuk Admin |
| --- | --- |
| Pilihan **Tingkat** dan **Bagian** | Menentukan kelas baru; pratinjau memperlihatkan gabungan pilihan. |
| **Tambah** pada Master Kelas | Mengirim kelas baru ke server setelah validasi. |
| **Unduh Template** | Mengunduh template Excel dengan tiga kolom `KELAS 7`, `KELAS 8`, dan `KELAS 9`, sesuai format daftar kelas sekolah. Kelas 7 dan 8 dapat diisi A–P, sedangkan kelas 9 dapat diisi A–R. |
| **Impor Master Kelas** | Membaca template tiga kolom tersebut maupun format tabel `Tingkat`/`Bagian`/`Kelas`, menormalkan kode kelas seperti `7A`, menolak format tidak valid, dan melewati kelas yang sudah ada serta pengulangan dalam file. Baris valid dikirim dalam kelompok kecil dengan identitas idempoten masing-masing; kegagalan satu baris tidak membatalkan baris lain. Hasil menampilkan jumlah ditambahkan, dilewati, dan rincian gagal. |
| **Hapus Kelas** | Membuka konfirmasi penghapusan; server menolak kelas yang sudah dipakai. **Batal** membatalkan. |

**Cakupan:** Admin mengatur satu daftar kelas bersama untuk semua tahun ajaran. Penugasan dan data rombel tetap mengikuti tahun ajaran dan periode.

**Keputusan pemilik:** perubahan Master Kelas dan Tahun Ajaran menggunakan identitas proses agar hasil dapat diperiksa atau diulang dengan aman jika respons terputus.

**Keputusan pemilik:** bedakan status sedang memuat, gagal dimuat, belum ada tahun aktif, dan daftar kosong. Data yang gagal dimuat tidak dianggap berjumlah nol; perubahan ditahan ketika data yang diperlukan belum tersedia. Penambahan tahun pertama tetap diizinkan jika daftar tahun berhasil dimuat dan memang kosong.

1. Buka **Pengaturan → Kelas & Tahun Ajaran**, lalu lihat bagian **Master Kelas**.
2. Pilih tingkat 7, 8, atau 9 dan bagian A sampai Z, lalu klik **Tambah** pada bagian Master Kelas. Kelas yang sudah ada di master ditolak.
3. Untuk menghapus kelas yang belum digunakan, klik **Hapus** dan konfirmasi. Server menolak penghapusan jika kelas sudah memiliki rombel pada tahun ajaran mana pun.
4. Buka **Data Master → Wali Kelas** untuk menugaskan wali pada kelas yang sudah dibuat.

**Batas:** Daftar kelas bersifat bersama, tetapi rombel dan penugasan disimpan per tahun ajaran dan periode. Misalnya, 7P tetap tersedia dalam daftar pada 2026/2027 walaupun hanya ada data untuk 2025/2026; data tahun sebelumnya tidak disalin. Nilai disimpan per periode dan rombel pada backend.

Menu pengelolaan hanya tampil untuk Admin. API pembacaan master memerlukan sesi dan juga dipakai akun lain oleh aplikasi; API tambah dan hapus memeriksa hak Admin di server. Uji controller dan HTTP dengan database sintetis memeriksa penolakan perubahan untuk akun non-Admin; ini bukan uji seluruh akses melalui browser atau database sekolah. [Hasil uji](../hasil-uji-alur-sintetis.md)

Jika daftar kelas gagal dimuat, jumlah ditandai **Tidak tersedia** dan perubahan kelas ditahan. Jika belum ada tahun aktif, aktifkan tahun terlebih dahulu. Keterangan belum ada kelas hanya ditampilkan setelah daftar berhasil dimuat.

Jika belum ada tahun ajaran aktif, bagian Master Kelas menampilkan pemberitahuan beserta tautan ke Master Tahun Ajaran. Menekan **Tambah** atau **Impor Master Kelas** membuka modal **Tahun Ajaran Belum Aktif**, bukan berhenti tanpa pesan. Tambahkan tahun ajaran bila belum ada, lalu tekan **Aktifkan** dan ulangi tindakan. Pemeriksaan juga dilakukan saat memilih file serta menjalankan impor. Daftar tahun yang masih dimuat atau gagal dibaca dibedakan dari kondisi belum ada tahun aktif.

Jika respons tambah atau hapus kelas maupun tambah atau aktivasi tahun terputus, 408, atau 5xx, perubahan master pada halaman ditahan. Gunakan **Periksa Status**, **Ulangi Proses**, atau **Tutup Proses**. Status yang belum tersedia tidak membuktikan permintaan berhenti. Penutupan menunggu proses yang berjalan: perubahan yang telah tersimpan tetap berlaku, sedangkan permintaan lama yang belum tersimpan dicegah agar tidak diterapkan kemudian. Sesudah hasil pasti, data master dimuat ulang.

**Keputusan pemilik, 19 Desember 2026 — butir 23 disetujui dengan pemulihan lintas perangkat:** catatan tambah/hapus kelas serta tambah/aktivasi tahun pada halaman ini disimpan pada server dan browser asal per akun. Setelah tindakan dikirim, browser menyimpan sementara ID, jenis, dan isi permintaan lalu mendaftarkannya di server sebelum menjalankan perubahan master. Isian yang belum dikirim tidak otomatis disimpan. Perangkat lain dengan akun pemilik yang sama dapat membuka halaman ini untuk **Periksa Status**, **Ulangi Proses**, atau **Tutup Proses**. Halaman memeriksa catatan ketika dibuka, mendapat fokus, serta sekitar setiap 10 detik selama terlihat.

Server mengizinkan satu proses master aktif per akun. Pengulangan memakai ID dan isi semula; penyimpanan idempoten mencegah kelas/tahun ganda dan tidak menerapkan ulang aktivasi yang sudah selesai. Penutupan menunggu hasil transaksi, mempertahankan perubahan yang telah tersimpan, dan mencegah kiriman terlambat diterapkan. Catatan sementara baru dibersihkan setelah ada hasil selesai atau bukti pembatalan; hasil operasi dan data master tetap dipertahankan. Catatan lama yang telah selesai/dihentikan tidak didaftarkan ulang. Catatan browser asal dibersihkan setelah server menunjukkan proses diselesaikan perangkat lain.

Catatan lama pada localStorage tetap dipindahkan ke IndexedDB tanpa menimpa catatan berbeda. Catatan lokal yang belum diterima server hanya dapat dilanjutkan dari browser asal. Setelah tercatat di server, perangkat baru tidak perlu mempunyai salinan IndexedDB lama; memulai perubahan baru tetap membutuhkan penyimpanan browser asal yang tersedia. Admin lain tidak dapat mengambil catatan akun pemilik. Permintaan pendaftaran, perubahan master, penutupan, dan pembersihan terikat akun asal. Pemeriksaan backend lama tetap berlaku; kegagalan pemeriksaan tidak menghapus catatan lama begitu saja. Pemulihan ini tidak menambahkan penyimpanan lintas perangkat untuk seluruh rangkaian baris impor kelas; alur impor yang terpisah tetap mengikuti implementasinya.

**Bukti implementasi dan uji:** migrasi `044_pemulihan_master.sql` menambahkan penyimpanan sementara berukuran kecil dengan verifikasi SHA-256. Uji MariaDB khusus `_test_dev` pada `master_recovery_test.go` memeriksa dua koneksi, isolasi akun, satu proses aktif, keempat perubahan master, pengulangan bersamaan, pembersihan, penghentian, penolakan kiriman terlambat, dan data rusak. Uji frontend memakai penyimpanan terpisah dan API tiruan, termasuk migrasi catatan lama. Uji ini tidak membuktikan dua perangkat fisik; tindak lanjut ada di TL-23. Mulai ulang backend agar migrasi dan endpoint tersedia.

**Hasil pemeriksaan 19 Desember 2026:** `go test ./services ./controllers/siswa ./routes -count=1 -timeout 120s` lulus dengan `RADISTER_MASTER_RECOVERY_TEST_DSN` menunjuk database uji kosong khusus pekerjaan ini. Sebanyak 17 pengujian frontend master/API/pemulihan/pengunci proses dan pemeriksaan sintaks JSX halaman master lulus. Data sekolah tidak digunakan dan build produksi tidak dijalankan. Pengujian dua perangkat fisik tetap belum dinyatakan selesai.

Saat perubahan kelas atau tahun pada halaman ini sedang diproses, tombol perubahan pada kedua bagian dinonaktifkan sampai respons diterima.

**Keputusan pemilik:** pertahankan penahanan tombol perubahan di kedua bagian selama salah satu permintaan masih berjalan pada halaman yang sama. Tab/perangkat lain dengan akun sama menahan proses baru setelah membaca catatan aktif; server juga menolak pendaftaran proses berbeda meskipun halaman lain belum menerima pembaruan. Akun Admin lain tidak dikunci oleh penanda tersebut.

## Persiapan integrasi SI-MATSAMA

RADISTER mempertahankan ID lokal `master_kelas.id`. Migrasi [008](../../backend/migrations/008_master_kelas_external_identity.sql) menyiapkan tabel pemetaan terpisah berisi ID lokal, nama sistem asal, lingkup instalasi, dan ID eksternal. Kombinasi sistem, lingkup, dan ID eksternal unik; satu kelas lokal hanya dapat memiliki satu ID eksternal untuk sistem dan lingkup yang sama. Penghapusan kelas yang sudah memiliki pemetaan ditolak oleh foreign key. Tabel ini awalnya kosong dan tidak mengubah data kelas atau penugasan.

**Bukti dan batas:** Pada pemeriksaan kode SI-MATSAMA di `/home/jipau/arsip-digital`, catatan `docs/remediation/single-master-kelas/result.md` menyebut ID master permanen dan penugasan wali per tahun. Contoh nama standarnya `7-A`, sedangkan RADISTER menampilkan `7A`. Migrasi SI-MATSAMA `0034_multi_jenjang_class_contract.sql` berstatus disiapkan dan tidak boleh dianggap telah diterapkan hanya karena berkas tersedia. Status runtime dan kontrak API belum diverifikasi.

Belum ada koneksi, sinkronisasi, penulisan pemetaan, atau pencocokan otomatis. Saat tahap integrasi dimulai, verifikasi identitas instalasi dan kelas yang sah di SI-MATSAMA, cocokkan kelas secara eksplisit, lalu uji pemetaan dan data satu rombel serta satu periode. Kode tampilan dan kesamaan nama saja tidak membuktikan identitas yang sama. Hubungan rombel per tahun dan sumber data resminya memerlukan keputusan terpisah; tabel ini hanya memetakan identitas master kelas.
