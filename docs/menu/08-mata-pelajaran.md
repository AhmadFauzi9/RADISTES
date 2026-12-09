# Mata Pelajaran

**Cakupan:** Pengaturan katalog mata pelajaran oleh Admin.

**Batas:** Katalog bersama disimpan di Go/MySQL. Uji browser lintas sesi memakai data sintetis; pembandingan seluruh perilaku dengan acuan dan pemeriksaan data sekolah masih diperlukan.

**Status.** Saat Admin pertama kali masuk setelah migrasi, katalog yang ada di browser Admin digunakan untuk mengisi master yang masih kosong. Jika browser tersebut belum memiliki katalog khusus, digunakan katalog bawaan. Setelah terisi, server menjadi sumber katalog untuk semua akun. Server menolak inisialisasi jika katalog browser tidak memuat kode mapel yang sudah digunakan penugasan atau nilai; gunakan browser Admin yang memuat data tersebut dan periksa kembali.

**Bukti kode:** [Layanan master](../../backend/services/subject_catalog.go) menyimpan identitas, urutan, induk dan status dalam transaksi serta menolak revisi yang sudah berubah. [AppContext](../../frontend/src/context/AppContext.jsx) membaca katalog melalui API. Penghapusan dari daftar mempertahankan baris identitas di database agar rujukan nilai lama tidak terhapus.

1. Buka **Data Master → Mata Pelajaran**. Centang mapel yang perlu tampil di Leger.
2. Gunakan **Pindah ke atas** dan **Pindah ke bawah** untuk menyusun urutan yang juga akan dipakai di Leger.
3. Klik **Edit mata pelajaran** untuk mengubah kode, induk, atau nama. Gunakan kode unik. Klik **Simpan**. Untuk menghapus mapel dari katalog, pilih **Hapus mata pelajaran**, lalu konfirmasi.

Halaman ini belum menyediakan tombol untuk menambahkan mapel baru atau memulihkan mapel yang telah dihapus dari daftar. Menonaktifkan mapel mempertahankannya di daftar dan dapat dibatalkan dengan mencentang kembali; penghapusan menyembunyikannya dari katalog. Periksa pilihan sebelum menghapus.

Jika mapel induk dihapus, submapelnya tetap ada tetapi berubah menjadi mapel tanpa induk. Dialog penghapusan menampilkan keterangan ini. Sebuah mapel yang masih memiliki submapel juga tidak dapat dipilihkan induk lain melalui formulir edit; pilihan induknya dinonaktifkan.

**Contoh.** Aktifkan **PAI** jika ingin satu kolom gabungan. Sistem akan menonaktifkan empat submapel agama. Jika ingin kolom terpisah, aktifkan submapel dan cek bahwa PAI menjadi nonaktif. Aturan yang sama berlaku antara **MULOK** dan submapelnya.

Halaman menyimpan katalog melalui API. Server memeriksa mapel aktif saat menyimpan penugasan baru dan koreksi Leger; penugasan dan nilai yang sudah tersimpan tidak dihapus saat mapel dinonaktifkan. [Halaman Mata Pelajaran](../../frontend/src/app/mata-pelajaran/page.jsx) · [Aturan katalog](../../frontend/src/lib/subjectCatalog.js) · [Migrasi](../../backend/migrations/019_master_mata_pelajaran.sql)

Saat penyimpanan berlangsung, kontrol perubahan dinonaktifkan sementara dan pesan **Menyimpan mata pelajaran...** ditampilkan. Jika server menolak dengan jelas, aplikasi mengembalikan tampilan ke keadaan sebelumnya dan perubahan dapat diperbaiki. Jika respons terputus, 408, atau 5xx, hasil belum pasti: tampilan menunjukkan data sebelum permintaan dan kontrol perubahan ditahan. Tutup dialog, muat ulang dan periksa katalog sebelum mencoba lagi; permintaan sebelumnya mungkin masih diproses. Penahanan tidak berlaku di tab lain.

Pada sesi yang sama, Guru Mapel, Setor Nilai, Leger, Raport dan Nilai Terbaik ditahan saat penyimpanan katalog berlangsung atau hasilnya belum pasti. Dashboard juga menandai sumber tidak tersedia. Setelah memuat ulang, periksa katalog sebelum melanjutkan pekerjaan.

Modul tersebut juga menunggu jika katalog belum selesai dimuat. Jika pemuatan gagal atau katalog belum disiapkan, periksa koneksi dan persiapan Admin lalu muat ulang; keadaan ini tidak berarti tidak ada mata pelajaran atau penugasan.

**Cek hasil.** Ubah susunan dua mapel, lalu buka Leger dan periksa urutannya. Aktifkan induk dan submapel secara bergantian. [Rincian kontrol](../perilaku-frontend-radistes.md#data-master-mata-pelajaran)
