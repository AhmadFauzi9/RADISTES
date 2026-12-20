# Mata Pelajaran

**Cakupan:** Pengaturan katalog mata pelajaran oleh Admin.

**Keputusan pemilik:** jika katalog yang sudah pernah dimuat menjadi belum pasti, menu terkait tetap menampilkan data terakhir dengan peringatan, menahan tindakan yang membutuhkan katalog terbaru, dan menyediakan pemeriksaan ulang. Tampilan tersebut sudah diterapkan pada Mata Pelajaran, Guru Mapel, Setor Nilai, Leger, Raport dan Nilai Terbaik; pengujian pemulihan katalog lintas akun, tab, dan kegagalan penyimpanan browser masih diperlukan.

**Batas:** Katalog bersama disimpan di Go/MySQL. Uji browser lintas sesi memakai data sintetis; pembandingan seluruh perilaku dengan acuan dan pemeriksaan data sekolah masih diperlukan.

**Status.** Saat Admin pertama kali masuk setelah migrasi, katalog yang ada di browser Admin digunakan untuk mengisi master yang masih kosong. Jika browser tersebut belum memiliki katalog khusus, digunakan katalog bawaan. Setelah terisi, server menjadi sumber katalog untuk semua akun. Server menolak inisialisasi jika katalog browser tidak memuat kode mapel yang sudah digunakan penugasan atau nilai; gunakan browser Admin yang memuat data tersebut dan periksa kembali.

**Default yang disetujui pemilik, 19 Desember 2026:** katalog bawaan mengaktifkan Akidah Akhlak (AA), Al Qur`an Hadis (QH), Fikih (FIK), dan Sejarah Kebudayaan Islam (SKI) sebagai empat submapel terpisah. Induk Pendidikan Agama Islam (PAI) nonaktif agar tidak menambah kolom gabungan di Leger. Perubahan ini berlaku ketika katalog bawaan dipakai sebagai data awal; katalog yang sudah disimpan di MySQL atau katalog lama yang dipilih sebagai sumber migrasi tidak ditimpa otomatis. Admin tetap dapat memilih induk atau submapel melalui kotak aktif sesuai aturan yang ada.

Konfigurasi katalog termasuk cakupan sidik template, sehingga sidik server diselaraskan setelah perubahan bawaan ini. Pemeriksaan perubahan terhadap sumber sidik sebelumnya juga mencakup dua penyesuaian `PrintableRaport.jsx` yang sudah diminta pemilik: status 80 ke atas Terlampaui dan ketercapaian rata kiri; kode pembentuk tersebut tidak diedit pada pekerjaan default katalog ini. Uji katalog memeriksa empat submapel muncul di daftar Leger, induk tidak aktif bersamaan dengan anak, serta pilihan Admin yang sudah tersimpan tetap diikuti. Kecocokan sidik tidak menggantikan pemeriksaan isi raport.

**Bukti kode:** [Layanan master](../../backend/services/subject_catalog.go) menyimpan identitas, urutan, induk dan status dalam transaksi serta menolak revisi yang sudah berubah. [AppContext](../../frontend/src/context/AppContext.jsx) membaca katalog melalui API. Penghapusan dari daftar mempertahankan baris identitas di database agar rujukan nilai lama tidak terhapus.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol                      | Perilaku untuk Admin                                                                                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tambah Mata Pelajaran**                | Membuka formulir mapel baru. Isi kode dan nama, tentukan induk serta status aktif, lalu **Simpan**; **Batal** menutup formulir tanpa mengirim. |
| Kotak aktif di Leger                     | Mengaktifkan atau menonaktifkan mapel untuk Leger, dengan aturan hubungan induk dan submapel.                                                  |
| **Pindah ke atas** / **Pindah ke bawah** | Mengubah urutan mapel; tombol batas atas atau bawah tidak dapat digunakan.                                                                     |
| **Edit mata pelajaran**                  | Membuka formulir kode, nama dan induk. **Simpan** mengirim perubahan; **Batal** menutup formulir.                                              |
| **Hapus mata pelajaran**                 | Membuka konfirmasi; **Hapus** menyembunyikan mapel dari katalog dan **Batal** membatalkan. Identitas untuk rujukan lama dipertahankan.         |

Perubahan warna tombol tambah saat hover telah diperiksa pada kode; tampilan browser masih perlu diperiksa.

1. Buka **Data Master → Mata Pelajaran**. Centang mapel yang perlu tampil di Leger.
2. Gunakan **Pindah ke atas** dan **Pindah ke bawah** untuk menyusun urutan yang juga akan dipakai di Leger.
3. Klik **Edit mata pelajaran** untuk mengubah kode, induk, atau nama. Gunakan kode unik. Klik **Simpan**. Untuk menghapus mapel dari katalog, pilih **Hapus mata pelajaran**, lalu konfirmasi.

Untuk menambah mapel, pilih **Tambah Mata Pelajaran**, isi kode dan nama, lalu pilih induk jika diperlukan. Kode harus unik. Pilih apakah mapel langsung aktif di Leger, lalu simpan; mengaktifkan submapel akan menonaktifkan induknya. Identitas internal dibuat otomatis dan tetap ketika kode diubah. Halaman belum menyediakan tombol untuk memulihkan mapel yang telah dihapus dari daftar. Menonaktifkan mapel mempertahankannya di daftar dan dapat dibatalkan dengan mencentang kembali; penghapusan menyembunyikan mapel dari katalog.

Jika mapel induk dihapus, submapelnya tetap ada tetapi berubah menjadi mapel tanpa induk. Dialog penghapusan menampilkan keterangan ini. Sebuah mapel yang masih memiliki submapel juga tidak dapat dipilihkan induk lain melalui formulir edit; pilihan induknya dinonaktifkan.

**Contoh.** Aktifkan **PAI** jika ingin satu kolom gabungan. Sistem akan menonaktifkan empat submapel agama. Jika ingin kolom terpisah, aktifkan submapel dan cek bahwa PAI menjadi nonaktif. Aturan yang sama berlaku antara **MULOK** dan submapelnya.

Halaman menyimpan katalog melalui API. Server memeriksa mapel aktif saat menyimpan penugasan baru dan koreksi Leger; penugasan dan nilai yang sudah tersimpan tidak dihapus saat mapel dinonaktifkan. [Halaman Mata Pelajaran](../../frontend/src/app/mata-pelajaran/page.jsx) · [Aturan katalog](../../frontend/src/lib/subjectCatalog.js) · [Migrasi](../../backend/migrations/019_master_mata_pelajaran.sql)

Saat penyimpanan berlangsung, kontrol perubahan dinonaktifkan sementara dan pesan **Menyimpan mata pelajaran...** ditampilkan. Jika server menolak dengan jelas, perubahan dapat diperbaiki. Jika respons terputus, 408, atau 5xx, hasil belum pasti dan kontrol perubahan ditahan. Tutup dialog, lalu gunakan **Periksa hasil proses**, **Ulangi proses yang sama**, atau **Tutup proses**. Penutupan menunggu penyimpanan yang berjalan; jika belum tersimpan, permintaan lama tidak akan diterapkan kemudian. Setelah hasil pasti, katalog dimuat ulang dari server sebelum perubahan berikutnya diizinkan. Permintaan sementara disimpan di server dan browser asal sesuai keputusan berikut; sisa pengujian perangkat fisik dicatat pada TL-22.

**Keputusan pemilik, 19 Desember 2026 — butir 22 disetujui dengan pemulihan lintas perangkat:** sebelum perubahan katalog dijalankan, browser menyimpan ID proses, isi katalog, dan revisi awal, lalu mendaftarkannya pada server. Pendaftaran belum mengubah katalog. Satu akun hanya memiliki satu proses katalog aktif; perangkat lain dengan akun yang sama dapat membuka Mata Pelajaran untuk memeriksa hasil, mengulang kiriman semula, atau menutup proses. Pemeriksaan proses dilakukan saat pemuatan dan sekitar 10 detik selama halaman terlihat serta saat memperoleh fokus. Ini bukan pembaruan seketika.

**Konsistensi:** pelanjutan memakai ID, revisi, serta isi yang sama; dua perangkat yang melanjutkan tidak menambah revisi dua kali. Perubahan baru dari Admin lain tetap diperiksa melalui revisi: katalog lama ditolak jika revisinya sudah berbeda. Petugas menutup proses yang ditolak, memuat ulang katalog terbaru, memeriksa perubahan, lalu mengedit kembali bila diperlukan. Menutup proses mempertahankan hasil yang sudah tersimpan dan mencegah kiriman terlambat diterapkan; catatan selesai yang telah dibersihkan tidak dibuka ulang. Permintaan terikat akun asal agar pergantian sesi tidak menerapkan perubahan pada akun pengganti.

**Batas pemulihan:** catatan yang belum diterima server hanya tersedia pada browser asal. Setelah tercatat di server, perangkat baru tidak memerlukan salinan IndexedDB lama untuk melanjutkan. Memulai perubahan baru tetap memerlukan penyimpanan browser asal; catatan dapat diakses pengguna profil browser yang sama. Server hanya memberikan draft kepada Admin pemilik; Admin lain tidak dapat mengambil draft tersebut, sedangkan akun non-Admin tetap membaca katalog bersama yang sudah tersimpan. Catatan sementara dibersihkan setelah hasil pasti; data katalog, hasil operasi, dan bukti pembatalan tidak dihapus. Browser asal memeriksa hasil server untuk membersihkan catatan yang sudah diselesaikan perangkat lain. Kiriman lama tetap dipertahankan di browser jika backend pemulihan belum tersedia, tanpa meneruskan perubahan ke backend yang tidak mendukungnya.

**Implementasi dan batas uji:** migrasi `043_pemulihan_katalog.sql` menyimpan isi sementara dalam potongan 32 KiB dengan verifikasi ukuran dan SHA-256. Pengujian frontend `catalog-server-recovery.test.mjs` menggunakan API tiruan dan penyimpanan browser terpisah untuk pelanjutan, respons hilang sesudah commit, penutupan, konflik revisi, backend lama, serta akun non-Admin. Uji MariaDB pada `catalog_recovery_test.go` memakai database khusus kosong `_test_dev` dan dua koneksi. Pengujian ini bukan bukti dua perangkat fisik; tindak lanjut berada pada TL-22. Mulai ulang backend setelah pembaruan agar migrasi dan endpoint tersedia.

**Hasil uji 19 Desember 2026:** `go test ./services ./controllers/siswa ./routes -count=1 -timeout 120s` lulus dengan `RADISTER_CATALOG_RECOVERY_TEST_DSN` menunjuk database fiktif khusus pekerjaan ini. Uji memeriksa isolasi akun, revisi yang tidak bertambah ganda, penolakan pembersihan sebelum hasil pasti, pencegahan pembukaan ulang proses selesai, konflik Admin lain, dan penolakan potongan hilang. Sebanyak 12 pengujian frontend katalog/pemulihan serta pemeriksaan sintaks JSX AppContext dan halaman Mata Pelajaran lulus. Tidak menjalankan build produksi dan tidak menggunakan data sekolah.

**Keputusan pemilik:** pertahankan penonaktifan sementara kontrol perubahan dan status penyimpanan selama permintaan berlangsung. Jika server menolak dengan jelas, tampilkan pesan dan kembalikan data sebelumnya; hasil yang belum pasti tetap ditangani sebagaimana dijelaskan di atas.

**Keputusan pemilik:** jika hasil perubahan katalog belum pasti karena koneksi terputus, respons 408, atau galat server, tahan perubahan hingga hasil proses diperiksa dan katalog berhasil dimuat ulang.

Pada sesi yang sama, Guru Mapel, Setor Nilai, Leger, Raport dan Nilai Terbaik mempertahankan tampilan terakhir dengan peringatan jika katalog pernah dimuat. Tindakan yang memerlukan katalog terbaru ditahan hingga pemeriksaan selesai. Dashboard menandai sumber tidak tersedia.

Modul tersebut juga menunggu jika katalog belum selesai dimuat. Jika pemuatan gagal atau katalog belum disiapkan, periksa koneksi dan persiapan Admin lalu muat ulang; keadaan ini tidak berarti tidak ada mata pelajaran atau penugasan.

**Cek hasil.** Ubah susunan dua mapel, lalu buka Leger dan periksa urutannya. Aktifkan induk dan submapel secara bergantian. [Rincian kontrol](../perilaku-frontend-radister.md#data-master-mata-pelajaran)
