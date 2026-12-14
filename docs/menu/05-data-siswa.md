# Data Siswa

**Cakupan:** Daftar siswa dan biodata satu periode STS; Admin mengelola identitas dan keanggotaan, Wali Kelas mengelola biodata rombelnya.

**Sumber data:** Halaman Data Siswa membaca daftar dari Go/MySQL untuk tahun ajaran dan semester yang dipilih pada pengaturan. NIS dan NISN disimpan sebagai teks. Biodata dan identitas yang disimpan di halaman ini dibaca kembali dari database.

Tambah siswa, edit, pengakhiran keanggotaan, dan impor biodata menggunakan ID proses. Jika hasil belum pasti, Data Siswa menyediakan **Periksa hasil proses** dan **Ulangi proses yang sama**; hasil yang belum tersedia tidak membuktikan permintaan berhenti. Data permintaan sementara tersimpan di profil browser per akun sampai hasil pasti, dan dapat diakses pengguna lain yang memakai profil tersebut. Gunakan frontend dan backend yang sama-sama mendukung fitur ini. Impor siswa baru secara massal merupakan proses terpisah yang pemulihannya masih dikerjakan.

Biodata contoh dari penyimpanan browser versi lama dibersihkan ketika aplikasi dibuka dan tidak dipindahkan ke database. Data Siswa dan biodata operasional dibaca dari server; pembersihan browser tersebut tidak menghapus data MySQL.

**Bukti pemulihan perubahan:** Chrome terhubung ke Next.js, Go dan MariaDB sintetis memeriksa respons yang sengaja diputus setelah server menyimpan pada tambah siswa, edit identitas/biodata, impor biodata, pengakhiran keanggotaan Admin serta edit biodata Wali. Setelah muat ulang, **Periksa hasil proses** atau **Ulangi proses yang sama** menyelesaikan pemulihan. Database menyimpan tiga NIS unik, hanya satu riwayat pengakhiran, dan satu catatan hasil per proses. Uji layanan memeriksa pengulangan bersamaan, hak akses, payload berbeda dan perubahan lebih baru; uji terdahulu memeriksa dua tab, pembatalan dan kehilangan penugasan. Pengujian gangguan memakai intersepsi permintaan browser, bukan pemutusan jaringan fisik.

**Status Wali aktif — menunggu uji pemilik.** Pada sesi Admin, kelas yang Walinya terdeteksi aktif diberi badge. Sebelum perubahan siswa, aplikasi memeriksa ulang status kelas dan meminta Admin memilih apakah tetap melanjutkan. Jika status tidak dapat diperiksa, aplikasi menyampaikan bahwa status tidak tersedia. Penanda ini perkiraan aktivitas sesi, bukan bukti Wali sedang mengedit; konflik perubahan tetap diperiksa oleh server. Langkah uji tersedia di [panduan status Wali](../../PANDUAN-UJI-STATUS-WALI.md).

Jika pengulangan ditolak tetapi hasil sebelumnya belum tersedia, pilih **Batalkan proses** dan setujui konfirmasi. Server memeriksa proses yang berjalan: jika sudah tersimpan, perubahan tetap berlaku; jika belum tersimpan, server mencatat pembatalan agar permintaan lama tidak diterapkan kemudian. Jika pemeriksaan gagal, catatan tetap ditahan dan pembatalan dapat dicoba lagi. Jika hak Wali terhadap siswa telah hilang, proses ditutup tanpa menampilkan hasil siswa; hubungi Admin untuk memeriksa apakah perubahan sebelumnya sudah tersimpan. Jika menu Data Siswa tidak dapat diakses lagi, gunakan pemberitahuan **Tutup proses siswa** yang muncul pada aplikasi dengan akun dan profil browser yang sama.

**Batas:** Daftar siswa, nama orang tua, nilai, draft, setoran dan data pendukung siswa dibaca dari server sesuai hak akses. Kunci server melindungi keanggotaan, nilai dan data pendukung pada rombel/periode tersebut; identitas dan biodata tetap dapat diperbaiki oleh pengguna berwenang. Katalog mapel, pengaturan kop dan tanda tangan raport berada di server. Total dan peringkat masih dihitung frontend. Tidak ada sinkronisasi ke SI-MATSAMA.

Jika daftar siswa atau master gagal dimuat, atau periode belum tersedia, ringkasan jumlah menampilkan `—` dan tabel menjelaskan data belum tersedia. Angka nol ditampilkan setelah sumber yang diperlukan berhasil dimuat dan daftar memang kosong. Periksa tahun aktif dan koneksi bila data tidak tersedia.

**Keputusan pemilik:** pertahankan perbedaan antara jumlah yang belum diketahui (`—`) dan jumlah nol setelah sumber berhasil dimuat dan memang kosong.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol | Peran dan perilaku |
| --- | --- |
| Kotak pilih pada baris / kepala tabel | Admin dan Wali memilih siswa satu per satu atau seluruh siswa pada halaman tabel saat ini. Pilihan dapat tetap ada ketika filter atau halaman berubah; periksa jumlah terpilih sebelum bertindak. |
| **Edit Terpilih** | Admin dan Wali membuka tabel isian untuk siswa yang dipilih. Admin dapat mengubah nama, jenis kelamin, keterangan dan biodata; Wali hanya biodata. Klik **Simpan Perubahan** untuk mengirim setiap siswa secara berurutan, termasuk pada kelas yang Legernya terkunci. Baris yang belum berhasil tetap terpilih dan tampil dalam formulir. |
| **Hapus Terpilih** | Admin memilih siswa lalu menyetujui konfirmasi untuk mengakhiri keanggotaan periode aktif satu per satu. Baris terkunci atau ditolak tidak diakhiri. Identitas dan riwayat tidak dihapus. Jika hasil satu permintaan belum pasti, baris berikutnya tidak dikirim. |
| **Unduh Excel** | Admin dan Wali mengunduh siswa terpilih; jika tidak ada yang dipilih, file berisi semua hasil filter, bukan hanya halaman tabel. File berisi identitas dan biodata yang tersedia; pilihan username/password siswa belum tersedia. |
| **Riwayat** | Admin membuka riwayat keanggotaan tidak aktif dan pengaktifan kembali pada periode terpilih. **Tutup** menutup daftar. |
| **Impor Siswa** / **Tambah Siswa** | Admin membuka impor keanggotaan atau formulir penambahan satu siswa. Setelah mengisi formulir pilih **Simpan Siswa**; **Batal** menutup tanpa mengirim. |
| **Impor Biodata Excel** | Admin membuka impor untuk melengkapi siswa yang sudah terdaftar. **Unduh Template Biodata** membuat template; pilih file lalu **Impor Biodata**, atau **Batal**. Rincian perbedaan kedua impor ada di bawah. |
| **Lihat Biodata** / **Cetak Biodata** | Admin dan Wali membuka detail siswa atau jendela cetak biodata. Detail juga menyediakan **Cetak Biodata** dan **Tutup**; pencetakan memerlukan izin pop-up browser. |
| **Edit Siswa** / **Edit Biodata** | Membuka formulir satu siswa sesuai peran. **Simpan** mengirim perubahan; **Batal** atau tombol tutup menutup formulir tanpa mengirim. |
| **Hapus Siswa** | Admin memunculkan tombol konfirmasi pada baris. Konfirmasi mengakhiri keanggotaan periode; tombol batal membatalkan pilihan hapus. |

Pada modal impor siswa, **Unduh Template** membuat template; setelah memilih file, **Impor Siswa** mengirim data. Baris yang gagal ditampilkan untuk diperbaiki dan dikirim ulang, sedangkan **Tutup** menutup modal. Tombol dan alur baru di atas diperiksa terhadap kode; pengujian interaktif browser dan cetak masih diperlukan.

## Tambah siswa

1. Login sebagai Admin dan pastikan tahun ajaran, semester, dan master kelas sudah benar.
2. Pada **Data Siswa**, klik **Tambah Siswa**. Isi NIS, nama, kelas dan, jika ada, NISN dan keterangan. Jenis kelamin dapat dikosongkan sampai diketahui. Simpan.
3. Sistem membuat periode dan rombel yang belum ada untuk tahun ajaran yang dipilih. Siswa dengan NIS yang sudah terdaftar digunakan kembali hanya jika identitas yang dimasukkan cocok; keanggotaan aktif ganda pada periode yang sama ditolak.
4. Lengkapi biodata melalui tombol edit. Jika siswa sebelumnya dikeluarkan dari kelas yang sama pada periode tersebut, penambahan kembali mengaktifkan keanggotaan yang sama.

Contoh: masukkan NIS `00001` sebagai teks agar nol di depan tetap tersimpan.

## Impor data siswa

1. Login sebagai Admin, pastikan tahun ajaran, semester, dan master kelas sudah benar, lalu tekan **Impor Siswa**.
2. Unduh template dan isi kolom NIS, NISN (boleh kosong), Nama Siswa, Jenis Kelamin (`L`, `P`, atau kosong), Kelas, dan Keterangan. Tulis NIS dan NISN sebagai teks untuk mempertahankan nol di depan. File presensi sekolah dengan blok `Kelas / Bag`, kolom `INDUK`, dan `NAMA` juga dapat dipilih langsung. Nomor induk dibaca sebagai NIS, kelas dari tiap blok, dan jenis kelamin dibiarkan kosong; kolom absensi dan lembar wali kelas tidak diimpor.
3. Pilih file Excel, lalu tekan **Impor Siswa**. Aplikasi menampilkan jumlah siswa tanpa memuat tabel pratinjau; file besar dikirim secara bertahap.
4. Server memeriksa lagi NIS, NISN, identitas, kelas, dan keanggotaan dalam periode STS yang dipilih. Baris yang berhasil disimpan; baris yang perlu diperiksa tetap ditampilkan bersama keterangannya. Perbaiki kesalahan pada tabel lalu impor kembali. Jika hasil penyimpanan suatu batch tidak dapat dipastikan karena gangguan koneksi atau respons tidak lengkap, sebagian baris mungkin sudah tersimpan: periksa daftar siswa sebelum mencoba ulang. Batch berikutnya tidak dikirim otomatis setelah gangguan tersebut.
5. Impor siswa berbeda dari **Impor Biodata**, yang memperbarui biodata siswa yang sudah terdaftar dan tetap membatalkan seluruh kiriman jika ada baris salah.

**Pemulihan impor:** aplikasi menyiapkan kelompok maksimal 250 baris, menyimpan daftar pekerjaan sementara di server serta browser per akun, dan menggunakan ID tetap untuk setiap kelompok. Jika terputus, buka kembali modal pada periode yang sama. **Periksa Status** menampilkan jumlah baris yang sudah tersimpan, gagal, atau belum tercatat pada kelompok saat ini; baris yang belum tercatat mungkin masih diproses. **Lanjutkan Impor** mengulang kelompok dengan ID yang sama dan memproses sisanya. Setelah semua kelompok diproses, periksa baris gagal lalu pilih **Selesai** untuk menghapus isi pemulihan sementara dari server serta browser. Browser harus mendukung IndexedDB dan Web Locks. Pemulihan setelah respons hilang, pemuatan ulang, dua tab, pemeriksaan status dan penghentian setelah penolakan telah diuji secara sintetis.

Jika impor tidak dapat dilanjutkan, **Hentikan Impor** menunggu kelompok yang sedang berjalan, mempertahankan siswa yang sudah tersimpan, dan menampilkan baris yang belum diproses untuk diperiksa. Kiriman kelompok lama yang terlambat ditolak. Status serta penghentian sudah diuji melalui browser dengan data sintetis; pemulihan dari profil browser terpisah dengan akun Admin yang sama juga telah diuji. Perangkat baru membaca kelompok dari server dan mengulang dengan ID yang sama; hasil yang sudah tersimpan tidak diterapkan dua kali. Pengujian memakai dua profil Chrome pada satu komputer.

Tahun pelajaran yang tercantum pada file presensi harus sama dengan tahun ajaran aktif. Kelas yang belum ada di master dan siswa tanpa NIS akan muncul dalam daftar baris gagal setelah impor; lengkapi atau perbaiki lalu coba lagi. Admin dapat melengkapi jenis kelamin melalui edit siswa.

## Edit dan impor biodata

**Keputusan pemilik:** selama tambah atau edit siswa disimpan, isian dan penutupan formulir ditahan. Selama impor biodata, pemilihan file dan unduh template ditahan; status proses ditampilkan. Jika server menolak dengan jelas, isian tetap tersedia untuk diperiksa. Modal loading menyeluruh untuk semua menu dicatat sebagai pekerjaan lanjutan.

Saat tambah atau edit siswa sedang disimpan, isian dan penutupan formulir ditahan sampai respons diterima. Saat impor biodata berlangsung, pemilihan file juga ditahan. Jika permintaan ditolak, isian tetap tersedia. Jika respons tambah, edit, pengakhiran, atau impor biodata terputus, 408, atau 5xx, hasilnya belum pasti dan aksi perubahan ditahan. Gunakan pemeriksaan hasil, ulangi proses dengan identitas yang sama, atau pilih **Batalkan proses** sesuai penjelasan di atas. Catatan pemulihan disimpan pada profil browser untuk akun tersebut sampai hasilnya pasti. Tab lain pada profil browser yang sama menerima pembaruan status; jika dukungan antar-tab tidak tersedia, status diperiksa kembali saat tab mendapat fokus.

- Admin dapat mengubah nama, jenis kelamin, keterangan, tempat lahir, tanggal lahir dan nama orang tua. Wali Kelas hanya dapat mengubah biodata siswa pada rombel asuhnya.
- Admin dapat mengunduh template sesuai filter, mengisi biodata, dan mengimpornya. NIS dan rombel harus cocok dengan keanggotaan aktif dalam periode; sel biodata kosong mempertahankan nilai lama. Baris tidak valid dilaporkan sementara baris valid diproses. Biodata identik dilewati. Lihat [pemeriksaan impor](../pemeriksaan-impor.md).
- Sistem memeriksa izin dan keanggotaan kembali saat menyimpan; jika penugasan wali berubah atau keanggotaan berakhir, pembaruan ditolak.
- Jika Leger terkunci, Admin tetap dapat memperbaiki identitas dan biodata, sedangkan Wali yang bertugas dapat memperbaiki biodata; impor biodata oleh Admin juga dapat dijalankan. Salinan identitas terkunci yang ada diperbarui bersama data induk dalam transaksi. Nilai dan data pendukung tetap terkunci; PDF arsip yang sudah diterbitkan tidak diubah. Untuk Leger yang sudah terkunci sebelum migrasi 024, salinan awal mencerminkan data saat migrasi, bukan data historis yang tidak tersedia. Uji browser dua sesi dan database sintetis memeriksa perubahan serta konflik edit.

Saat modal edit dibuka, aplikasi menyimpan data awal yang sedang ditampilkan. Jika orang lain mengubah bagian yang sama sebelum disimpan, server menolak penyimpanan dan meminta petugas menutup modal, memuat ulang, lalu memeriksa perubahan. Edit terpilih memeriksa setiap siswa secara terpisah; baris yang ditolak tetap dalam modal. Klien lama yang belum mengirim data awal harus diperbarui.

**Keputusan pemilik:** Leger mengunci nilai dan data pendukung raport, sedangkan identitas dan biodata siswa boleh diperbaiki oleh pengguna yang berwenang. Keputusan ini menggantikan aturan sebelumnya yang mengunci biodata.

**Keputusan pemilik tentang perpindahan:** saat siswa berpindah rombel dalam periode yang sama, keanggotaan asal diakhiri dan siswa didaftarkan pada tujuan; nilai dan data pendukung asal tetap tersimpan dan tidak otomatis disalin. Biodata tetap dapat diperbaiki sesuai hak pengguna saat Leger terkunci. Salinan saat penguncian bukan arsip raport resmi.

Jika salinan identitas siswa pada Leger terkunci hilang, server menolak pembacaan daftar rombel dan koreksi identitas atau biodata siswa tersebut; perubahan tidak disimpan. Admin perlu memeriksa integritas database dan cadangan; membuka lalu mengunci ulang mengambil identitas terbaru dan tidak memulihkan identitas historis yang hilang.

## Keluarkan siswa dari periode

Admin dapat menekan ikon hapus lalu tombol konfirmasi pada baris siswa. Tindakan ini **mengakhiri keanggotaan pada rombel dan periode yang sedang dipilih**, bukan menghapus identitas siswa dari MySQL. Baris keanggotaan tetap disimpan dalam keadaan tidak aktif. Tombol **Riwayat** menampilkan pengakhiran serta status pengaktifan kembali pada periode tersebut. Waktu pengakhiran data lama yang sudah tidak aktif sebelum fitur riwayat dibuat ditampilkan sebagai tidak tercatat.

Jika riwayat gagal dimuat atau periode STS belum tersedia, modal menampilkan pesan tidak tersedia; keadaan ini tidak berarti riwayat kosong. Tutup dan buka kembali setelah memeriksa periode atau koneksi. Modal ditutup jika akun atau periode berubah, dan permintaan lama dibatalkan.

**Keputusan pemilik:** bedakan riwayat yang berhasil dimuat dan memang kosong dari riwayat yang tidak tersedia karena gagal dimuat atau periode belum tersedia. Jika modal ditutup atau akun/periode berubah, permintaan lama dibatalkan agar hasilnya tidak menggantikan konteks baru.

Untuk perpindahan dalam satu periode, akhiri keanggotaan rombel asal dan tambahkan siswa dengan identitas yang sama ke rombel tujuan. Nilai dan data pendukung tetap terkait rombel asal, tidak disalin otomatis ke rombel tujuan. Pastikan guru dan wali memeriksa serta melengkapi nilai di rombel tujuan. Jika kembali ke rombel asal dalam periode yang sama, keanggotaan lama diaktifkan kembali; data asal yang masih tersimpan dapat terlihat kembali. Prosedur ini belum menerbitkan atau mengarsipkan raport resmi.

Jika raport sudah diterbitkan sebelum perpindahan, versi yang tersimpan tetap terkait rombel dan periode asal. Uji MariaDB sintetis memeriksa bahwa sumber dan PDF versi lama tetap sama setelah perubahan identitas dan perpindahan; akses arsip mengikuti Admin dan wali yang saat ini bertugas pada rombel asal. Penerbitan melalui browser masih memerlukan pemeriksaan isi oleh Admin karena server tidak membuktikan kesesuaian visual PDF dengan sumber. [Aturan arsip](../aturan-penerbitan-dan-arsip-raport.md)

## Bukti implementasi

- [Halaman Data Siswa](../../frontend/src/app/data-siswa/page.jsx) memanggil API daftar, edit, tambah, pengakhiran keanggotaan, impor siswa, dan impor biodata. [Modal impor siswa](../../frontend/src/components/import/ImportStudentsModal.jsx) menampilkan baris yang gagal; [modal biodata](../../frontend/src/components/import/ImportStudentBiodataModal.jsx) menangani berkas biodata.
- [Controller](../../backend/controllers/siswa/manage.go), [layanan siswa](../../backend/services/student_management.go), [layanan biodata](../../backend/services/biodata.go), [status dan riwayat](../../backend/migrations/016_riwayat_keanggotaan.sql), serta [kunci Leger](../../backend/services/leger_lock.go) mengatur penyimpanan dan akses. Guru mapel hanya mendapat daftar dasar untuk kelas yang diajar; NISN dan biodata pribadi dibatasi kepada Admin dan Wali Kelas yang bertugas.
- [Uji MariaDB](../../backend/services/student_management_integration_test.go) menggunakan database uji terpisah untuk NIS dengan nol, pemeriksaan akses, pembatalan impor biodata, impor parsial, nilai dan retensi keanggotaan. Uji ini tidak membuktikan seluruh interaksi browser telah diperiksa.

**Peringatan Wali aktif:** sebelum Admin menyimpan edit siswa atau mengulang proses siswa yang belum pasti, aplikasi memeriksa kelas dan periode yang terdampak. Jika Wali aktif, Batal menghentikan kiriman dan Tetap Lanjutkan mengizinkan perubahan. Pemulihan memeriksa periode proses semula. Jika pemeriksaan status gagal, aplikasi memperingatkan bahwa status tidak tersedia. Uji Chrome terhubung membuktikan edit siswa dan pengulangan ditahan saat peringatan dibatalkan.
