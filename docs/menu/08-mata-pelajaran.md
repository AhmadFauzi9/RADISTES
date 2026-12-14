# Mata Pelajaran

**Cakupan:** Pengaturan katalog mata pelajaran oleh Admin.

**Keputusan pemilik:** jika katalog yang sudah pernah dimuat menjadi belum pasti, menu terkait tetap menampilkan data terakhir dengan peringatan, menahan tindakan yang membutuhkan katalog terbaru, dan menyediakan pemeriksaan ulang. Tampilan tersebut sudah diterapkan pada Mata Pelajaran, Guru Mapel, Setor Nilai, Leger, Raport dan Nilai Terbaik; pengujian pemulihan katalog lintas akun, tab, dan kegagalan penyimpanan browser masih diperlukan.

**Batas:** Katalog bersama disimpan di Go/MySQL. Uji browser lintas sesi memakai data sintetis; pembandingan seluruh perilaku dengan acuan dan pemeriksaan data sekolah masih diperlukan.

**Status.** Saat Admin pertama kali masuk setelah migrasi, katalog yang ada di browser Admin digunakan untuk mengisi master yang masih kosong. Jika browser tersebut belum memiliki katalog khusus, digunakan katalog bawaan. Setelah terisi, server menjadi sumber katalog untuk semua akun. Server menolak inisialisasi jika katalog browser tidak memuat kode mapel yang sudah digunakan penugasan atau nilai; gunakan browser Admin yang memuat data tersebut dan periksa kembali.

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

Saat penyimpanan berlangsung, kontrol perubahan dinonaktifkan sementara dan pesan **Menyimpan mata pelajaran...** ditampilkan. Jika server menolak dengan jelas, perubahan dapat diperbaiki. Jika respons terputus, 408, atau 5xx, hasil belum pasti dan kontrol perubahan ditahan. Tutup dialog, lalu gunakan **Periksa hasil proses**, **Ulangi proses yang sama**, atau **Tutup proses**. Penutupan menunggu penyimpanan yang berjalan; jika belum tersimpan, permintaan lama tidak akan diterapkan kemudian. Setelah hasil pasti, katalog dimuat ulang dari server sebelum perubahan berikutnya diizinkan. Permintaan sementara disimpan pada profil browser akun tersebut; jika penyimpanan tidak tersedia, perubahan tidak dikirim. Status pemulihan antar-tab masih memerlukan pengujian lebih lanjut.

**Keputusan pemilik:** pertahankan penonaktifan sementara kontrol perubahan dan status penyimpanan selama permintaan berlangsung. Jika server menolak dengan jelas, tampilkan pesan dan kembalikan data sebelumnya; hasil yang belum pasti tetap ditangani sebagaimana dijelaskan di atas.

**Keputusan pemilik:** jika hasil perubahan katalog belum pasti karena koneksi terputus, respons 408, atau galat server, tahan perubahan hingga hasil proses diperiksa dan katalog berhasil dimuat ulang.

Pada sesi yang sama, Guru Mapel, Setor Nilai, Leger, Raport dan Nilai Terbaik mempertahankan tampilan terakhir dengan peringatan jika katalog pernah dimuat. Tindakan yang memerlukan katalog terbaru ditahan hingga pemeriksaan selesai. Dashboard menandai sumber tidak tersedia.

Modul tersebut juga menunggu jika katalog belum selesai dimuat. Jika pemuatan gagal atau katalog belum disiapkan, periksa koneksi dan persiapan Admin lalu muat ulang; keadaan ini tidak berarti tidak ada mata pelajaran atau penugasan.

**Cek hasil.** Ubah susunan dua mapel, lalu buka Leger dan periksa urutannya. Aktifkan induk dan submapel secara bergantian. [Rincian kontrol](../perilaku-frontend-radister.md#data-master-mata-pelajaran)
