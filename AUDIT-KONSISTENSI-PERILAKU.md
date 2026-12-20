# Audit konsistensi perilaku RADISTER

Tanggal: 20 Desember 2026. Acuan kode: `7b53ee226bcb22c7f7375936b39e47040ee550ae`.

## Kesimpulan dan batas pemeriksaan

Audit awal menemukan tujuh masalah atau celah konsistensi antar-menu. Status perbaikannya dicatat pada pembaruan dan bagian temuan masing-masing. Tidak semua perbedaan merupakan kesalahan: sebagian mengikuti keputusan pemilik tentang impor parsial, pemulihan pada browser asal, dan pelestarian riwayat akademik.

**Pembaruan 20 Desember 2026:** atas instruksi pemilik, A1–A7 telah diperbaiki pada kode dan diuji otomatis. Tidak ada temuan audit ini yang masih menunggu implementasi. Pengujian browser operasional belum menyeluruh; batas masing-masing pengujian tetap dicatat. Uraian temuan dan hasil probe awal dipertahankan sebagai bukti kondisi sebelum perbaikan.

Audit ini memeriksa alur kode frontend, pemanggil API, controller dan layanan yang terkait penyimpanan, impor, pemulihan, pergantian akun, serta penyegaran panel. Pemeriksaan dilakukan pada checkout `E:\xampp\htdocs\radister`. Ini bukan pernyataan bahwa setiap tombol dan seluruh tampilan aplikasi berjalan sudah diuji manual.

Pada audit awal tidak ada perubahan perilaku aplikasi, perubahan database sekolah, atau tambahan centang pada daftar pekerjaan. Perbaikan A1 selanjutnya dilaksanakan setelah instruksi pemilik dan dicatat terpisah di atas. Rekomendasi lain di bawah tetap merupakan hasil audit. Integrasi SI-MATSAMA tetap ditunda.

## Ringkasan temuan

| ID | Prioritas | Kasus | Cakupan | Bukti |
| --- | --- | --- | --- | --- |
| A1 | Tinggi; sudah diperbaiki | Permintaan perubahan belum seluruhnya diikat ke akun asal | Leger, data pendukung, kunci Leger, DKN, draft/setoran | Perbaikan lulus tes otomatis; kejadian dua sesi belum diuji di browser |
| A2 | Tinggi; sudah diperbaiki | Pendaftaran pemulihan ditolak, tetapi salinan lokal menghalangi pembacaan proses server | Pengaturan Raport, Profil, Guru | Perbaikan lulus tes konflik pendaftaran; dua perangkat fisik belum diuji |
| A3 | Sedang; sudah diperbaiki | Penyimpanan langsung belum membedakan gagal pasti dari hasil yang belum diketahui | Koreksi Leger dan data pendukung | Tes frontend pemulihan dan transaksi MariaDB fiktif lulus; browser operasional belum diuji |
| A4 | Sedang; sudah diperbaiki | Validasi proses Profil menjadi HTTP 500 | Backend Profil | Tes regresi handler tanpa database: HTTP 500 sebelum perbaikan, HTTP 422 sesudahnya |
| A5 | Sedang; sudah diperbaiki | Respons pembacaan lama dapat menimpa panel pemulihan yang lebih baru | Profil dan Guru Nonaktif | Sembilan tes urutan respons lulus; browser operasional belum diuji |
| A6 | Sedang; sudah diperbaiki | Panel pemulihan Wali tidak mengikuti pemberitahuan antar-tab/fokus | Wali Kelas | Delapan tes pemberitahuan/pemulihan lulus; browser operasional belum diuji |
| A7 | Rendah; sudah diperbaiki | Kegagalan server diarahkan menjadi masalah izin penyimpanan browser | Guru Mapel | Dua puluh tes pesan dan pembaca lulus; browser operasional belum diuji |

Prioritas tinggi berarti perlu didahulukan karena memengaruhi identitas pelaku perubahan atau menghalangi pemulihan. Tidak berarti telah ditemukan kehilangan data sekolah.

## A1 — Permintaan perubahan belum seluruhnya diikat ke akun asal

**Status: diperbaiki pada kode, 20 Desember 2026.** Enam jalur perubahan sekarang membawa ID akun asal. Koreksi, pendukung, kunci Leger, impor DKN, draft dan setoran mewajibkan kecocokan header `X-Radister-Account` dengan akun sesi sebelum pemrosesan. Pemulihan draft/setoran dan DKN juga meneruskan akun dari catatan asal pada lanjut/periksa/tutup; pembacaan proses DKN memakai pemeriksaan akun yang sudah tersedia pada endpoint status Admin. Akses kelas, periode, revisi dan idempotensi tidak diubah.

**Verifikasi perbaikan:** 274 tes frontend lulus. Tes baru mencakup header pada sepuluh jalur API dan penerusan HTTP 409 tanpa pengulangan otomatis, serta catatan pemulihan nilai yang tetap tersedia setelah sesi lain ditolak. Tes DKN yang ada diperkuat agar memeriksa akun asal saat mulai, lanjut, periksa dan hentikan. Tes handler Go memeriksa sembilan jalur terhadap header kosong, tidak valid atau berbeda, untuk Admin maupun Guru, tanpa database; akun sesuai diteruskan ke validasi ID pada delapan jalur. Pergantian sesi antar-tab di browser operasional belum diuji langsung. Frontend dan backend harus diperbarui bersama; halaman lama perlu dimuat ulang.

### Bukti sebelum perbaikan

**Kondisi.** Modul pemulihan baru memakai `expectedAccountId`, yang dikirim sebagai `X-Radister-Account`. Sebagian jalur penilaian masih memakai sesi cookie saja.

**Bukti.** [Pemanggil API](frontend/src/lib/authApi.js), mulai baris 599, 613, 620, 655, 683 dan 693: kunci Leger, koreksi, impor DKN, pendukung, simpan draft, serta kirim setoran tidak menyertakan akun asal. Probe terhadap enam pemanggil tersebut menghasilkan `accountBound: false` semuanya. Koreksi, pendukung dan kunci juga menghasilkan `idempotency: false`; DKN dan draft/setoran sudah mempunyai kunci idempotensi.

Controller terkait berada pada [Leger](backend/controllers/siswa/leger.go), [kunci](backend/controllers/siswa/leger_lock.go), dan [penilaian](backend/controllers/siswa/penilaian.go). Rute-rutenya memakai autentikasi sesi, tetapi jalur ini tidak melakukan pembandingan akun asal seperti pemulihan Siswa/Profil. Penjagaan `sessionGeneration` di AppContext membantu menahan hasil yang sudah basi pada state lokal; itu tidak mengirim identitas akun asal untuk diperiksa server.

**Contoh.** Admin A membuka kelas 7A. Pada tab lain dalam profil browser yang sama, sesi diganti menjadi Admin B. Sebelum tab pertama menyadari pergantian tersebut, kiriman dari tampilan Admin A dapat memakai cookie Admin B. Jika Admin B juga berwenang atas kelas itu, server tidak mempunyai informasi untuk membedakan kiriman lama tersebut dari tindakan Admin B.

**Batas.** Pemeriksaan hak akses server tetap ada. Ini bukan kesimpulan bahwa guru tanpa akses dapat mengubah kelas lain. Pergantian dua akun pada browser operasional belum diuji dalam audit ini.

**Rekomendasi.** Terapkan pemeriksaan akun asal pada jalur perubahan terkait, termasuk pemeriksaan/penghentian proses yang bersangkutan. Pertahankan pemeriksaan hak kelas, periode dan revisi yang sudah ada.

## A2 — Konflik dua perangkat meninggalkan catatan lokal yang tidak terdaftar

**Status: diperbaiki pada kode, 20 Desember 2026.** Pengaturan, Profil dan Guru kini membedakan pendaftaran permintaan baru dari pengulangan catatan lama. Pendaftaran baru yang pasti ditolak (4xx selain 408) membersihkan calon salinan lokal berdasarkan ID; pembacaan berikutnya dapat mengikuti proses server tanpa menghapus atau menutupnya. Jalur pendaftaran penghapusan penugasan terpilih di mekanisme Guru menggunakan aturan yang sama. Perubahan utama tidak dikirim jika pendaftaran ditolak.

**Verifikasi perbaikan:** 32 skenario regresi lulus pada empat jalur tersebut: konflik yang terjadi setelah pemeriksaan awal, penolakan validasi, koneksi putus sebelum kepastian, respons hilang setelah server menerima pendaftaran, HTTP 408, HTTP 500, respons tidak lengkap, dan penolakan saat melanjutkan catatan lama. Total 306 tes frontend lulus. Tes memastikan proses server tidak ditutup/dihapus dan kiriman utama belum dijalankan. Backend tidak diubah pada perbaikan A2. Data pengujian fiktif memakai server/IndexedDB tiruan; dua perangkat fisik belum diuji langsung.

**Batas pembersihan:** catatan lama yang hasilnya belum pasti tetap dipertahankan. Perubahan ini tidak menebak bahwa dua catatan lama berbeda aman dihapus; hanya calon permintaan baru yang pendaftarannya baru saja ditolak secara pasti yang dibersihkan.

### Bukti sebelum perbaikan

**Urutan kejadian yang direproduksi.**

1. Perangkat A memeriksa server: belum ada proses pemulihan.
2. A menyimpan calon permintaan ke IndexedDB.
3. Perangkat B terlebih dahulu mendaftarkan proses lain untuk akun yang sama.
4. Pendaftaran A mendapat HTTP 409. Perubahan utama A belum dikirim.
5. A tetap mempertahankan calon catatan lokal tersebut.
6. Pembacaan berikutnya menemukan ID lokal A berbeda dari ID server B dan melempar pesan “Ada dua catatan ... berbeda”. Panel tidak dapat langsung mengikuti proses server B.

**Bukti.** [Pengaturan](frontend/src/lib/settingsPendingOperation.mjs), `readPendingSettings` dan `execute`; [Profil](frontend/src/lib/profilePendingOperation.mjs), `readPendingProfile` dan `prepare`; [Guru](frontend/src/lib/teacherPendingOperation.mjs), `readPendingTeacher` dan `prepare`.

Probe terpisah pada tiga modul menghasilkan penolakan awal 409, kemudian masing-masing pesan “Ada dua catatan pengaturan berbeda”, “Ada dua catatan Profil berbeda”, dan “Ada dua catatan guru berbeda”. Pada probe Pengaturan, jumlah kiriman perubahan utama adalah **0**. Ini membuktikan hambatan pemulihan, bukan penyimpanan ganda.

**Perbandingan.** [Siswa](frontend/src/lib/studentPendingOperation.mjs), bagian pendaftaran mulai baris 130, dan [Katalog Mapel](frontend/src/lib/catalogPendingOperation.mjs), mulai baris 126, sudah membedakan penolakan pasti pendaftaran baru dari koneksi terputus dan dapat membersihkan calon catatan lokal yang ditolak.

**Rekomendasi.** Bedakan “server menolak pendaftaran baru secara pasti” dari “respons pendaftaran belum diketahui”. Pada penolakan pasti, rekonsiliasi calon catatan lokal dengan proses server. Jangan menghapus catatan yang mungkin sudah diterima server hanya karena jaringan terputus.

## A3 — Koreksi langsung dan data pendukung belum mempunyai kepastian hasil yang seragam

**Status: diperbaiki pada kode, 20 Desember 2026.** Kedua jalur memakai ID proses tetap dan hasil idempotensi dalam transaksi yang sama dengan perubahan. Catatan IndexedDB di browser asal dipertahankan ketika hasil belum pasti. Panel Leger menyediakan Periksa hasil, Ulangi simpan, serta Tutup proses dengan modal konfirmasi. Penutupan tidak menghapus hasil yang sudah tersimpan dan mencegah kiriman yang baru tiba setelah pembatalan. Pemeriksaan hasil tidak dibatasi pada Admin: Wali dapat memeriksa proses miliknya. Penolakan pasti dan hasil belum pasti kini memakai pesan berbeda.

**Verifikasi:** 18 skenario frontend khusus dan total 324 tes frontend lulus. Tes Go lulus; uji integrasi `TestLedgerDirectRecoveryMariaDB` benar-benar dijalankan dan lulus pada database baru berakhiran `_test_dev` berisi dua siswa fiktif dari seed-demo, bukan data sekolah. Cakupannya replay koreksi/pendukung tanpa revisi ganda, penolakan isi berbeda pada ID sama, isolasi akun dan kelas, pembatalan sebelum kiriman terlambat, hasil yang sudah tersimpan tetap tersedia setelah penutupan, dua kiriman pendukung bersamaan, serta konflik revisi dari proses lain. Sintaks tiga berkas JSX diperiksa tanpa build. Tampilan dan pemutusan koneksi di browser operasional belum diuji langsung. Lihat workflow di [Leger](docs/menu/11-leger.md).

### Bukti sebelum perbaikan

**Kondisi.** DKN dan draft/setoran memakai ID proses untuk memeriksa atau mengulangi hasil. Koreksi langsung dan pendukung Raport masih memakai permintaan biasa dengan revisi.

**Bukti.** [AppContext](frontend/src/context/AppContext.jsx), `updateStudentGrade` mulai baris 745 dan `updateStudentMeta` mulai baris 770. Jalur pendukung pada baris 806 menandai kegagalan dan menampilkan “Data pendukung belum tersimpan” untuk semua jenis galat, termasuk putus respons. [Controller Leger](backend/controllers/siswa/leger.go:133) memanggil `CorrectLedgerBatch`, sedangkan layanan juga menyediakan [CorrectLedgerBatchOnce](backend/services/penilaian.go:429).

**Contoh.** Server sudah menyimpan catatan wali, tetapi koneksi terputus sebelum browser menerima respons. Browser menyebutnya belum tersimpan. Jika pengguna mencoba lagi memakai revisi lama, server dapat mengembalikan konflik karena penyimpanan pertama sebenarnya sudah berhasil.

**Batas.** Pemeriksaan revisi membantu mencegah penimpaan diam-diam. Yang belum seragam adalah kepastian hasil, pesan kepada pengguna dan jalur pemulihannya. Tidak ada klaim bahwa kejadian contoh tersebut telah diuji pada database dalam audit ini.

**Rekomendasi.** Pesan kegagalan jaringan harus menyatakan hasil belum diketahui. Gunakan pemeriksaan hasil atau idempotensi yang sesuai untuk perubahan langsung, tanpa mengubah aturan nilai dan data pendukung.

## A4 — Galat validasi proses Profil berubah menjadi HTTP 500

**Status: diperbaiki pada kode, 20 Desember 2026.** `profileOperationError` kini mencocokkan `services.StudentInputError` sebagai tipe nilai, sesuai yang dikembalikan layanan. Validasi menghasilkan HTTP 422 dengan pesan spesifik. Konflik proses tetap 409, kesalahan kredensial tetap 403, dan galat server yang tidak dikenal tetap melalui penanganan HTTP 500. Tidak ada perubahan frontend, database, atau mekanisme pemulihan lain pada pekerjaan A4.

**Verifikasi:** tiga tes regresi dengan subkasus pada `backend/controllers/auth/profile_operation_error_test.go` lulus. Pemetaan diuji untuk galat validasi langsung dan yang dibungkus, konflik proses, kredensial, galat server, serta hasil tanpa galat. Handler simpan identitas, baca hasil dan tutup proses diuji tanpa database menggunakan ID proses tidak valid; sebelum perbaikan ketiganya menghasilkan 500, sesudahnya 422 dengan pesan **“Identitas proses profil tidak valid.”** Seluruh `go test ./...` lulus. Tidak dilakukan pengujian ulang browser atau data sekolah karena perubahan terbatas pada klasifikasi galat backend.

### Bukti sebelum perbaikan

**Bukti kode.** [StudentInputError](backend/services/student_management.go:24) merupakan tipe nilai. [Pemetaan galat Profil](backend/controllers/auth/profile_operation.go:31) justru mencari `*services.StudentInputError`. Akibatnya `errors.As` tidak mengenali galat nilai yang dikembalikan [profileOperation](backend/services/profile_operation.go:15).

**Reproduksi.** Handler `UpdateProfile` dipanggil langsung menggunakan nama fiktif, akun 42, header akun yang sesuai, dan kunci idempotensi `invalid`. Tidak ada koneksi database. Hasilnya:

```text
status=500
{"error":"Permintaan gagal diproses."}
```

Log handler menyebut `Identitas proses profil tidak valid.`. Jadi penyebabnya validasi permintaan, bukan kegagalan database. Seharusnya respons validasi yang spesifik, bukan HTTP 500 generik.

**Dampak.** Respons 500 tergolong hasil belum pasti pada mekanisme pemulihan, padahal contoh permintaan tersebut ditolak sebelum penyimpanan.

**Rekomendasi.** Samakan pencocokan tipe galat dengan tipe yang benar-benar dikembalikan layanan, lalu uji respons validasi dan galat server secara terpisah. Kunci valid dari alur normal tidak membuktikan bahwa kasus validasi ini aman.

## A5 — Respons pembacaan lama dapat menimpa panel pemulihan terbaru

**Status: diperbaiki pada kode, 20 Desember 2026.** Kedua panel memakai satu penjagaan nomor urut untuk seluruh pembacaan statusnya: pembacaan awal, fokus jendela, pemberitahuan antar-tab dan pembacaan setelah tindakan. Hasil maupun galat lama tidak dapat memperbarui panel. Cleanup halaman membatalkan keberlakuan pembacaan tertunda; Guru Nonaktif juga memeriksa bahwa callback masih milik akun yang aktif. Pergantian akun dan pemasangan ulang effect tidak mengaktifkan kembali respons lama. Backend, data dan kebijakan pemulihan tidak diubah.

**Verifikasi:** sembilan tes baru menggunakan Promise yang penyelesaiannya dikendalikan untuk memeriksa jawaban kosong lama, proses lama setelah hasil selesai, galat lama setelah hasil baru, hasil lama setelah galat baru, pemulihan setelah galat, pembacaan setelah tindakan yang bertumpang tindih dengan fokus, pengabaian hasil/galat setelah invalidate, serta pemasangan ulang effect. Kesembilan tes dan total 333 tes frontend lulus. Sintaks JSX kedua halaman diperiksa tanpa `pnpm build`. Pengujian mekanisme memakai pembaca yang benar-benar digunakan kedua halaman; render React dan interaksi browser operasional belum diuji langsung.

### Bukti sebelum perbaikan

**Bukti.** [Profil](frontend/src/app/profil/page.jsx:57) memakai penanda komponen masih aktif saat `readPendingProfile` selesai. [Guru Nonaktif](frontend/src/components/auth/InactiveTeachersPage.jsx:35) memakai pola serupa. Keduanya dapat memulai pembacaan lagi melalui fokus atau pemberitahuan antar-tab tanpa nomor urut permintaan.

Sebagai pembanding, [Pengaturan](frontend/src/app/pengaturan/page.jsx:19) dan [Guru Mapel](frontend/src/app/guru-mapel/page.jsx:191) sudah memakai `version`/`ticket` untuk menolak respons lama.

**Contoh urutan.** Permintaan pertama membaca keadaan tanpa proses tetapi lambat. Permintaan kedua membaca proses baru dan lebih dahulu selesai. Setelah panel menampilkan proses baru, respons pertama tiba lalu menggantinya menjadi kosong. Kemungkinan sebaliknya adalah proses yang sudah dibersihkan tampak kembali.

**Batas.** Ini risiko urutan respons berdasarkan kode, belum uji browser dengan penundaan jaringan. Pengikatan komponen Profil ke ID akun tidak mengatasi dua pembacaan untuk akun yang sama. Bukti ini tidak menunjukkan database ikut kembali ke keadaan lama.

**Rekomendasi.** Pakai penjagaan respons terbaru seperti pada Pengaturan/Guru Mapel.

## A6 — Panel pemulihan Wali belum mengikuti perubahan dari tab lain

**Status: diperbaiki pada kode, 20 Desember 2026.** Panel Wali berlangganan pemberitahuan yang dibatasi akun/tahun/semester, perubahan localStorage dan fokus jendela. Penulisan/pembersihan lokal serta pendaftaran/penyelesaian server yang sudah pasti memberi pemberitahuan; penyelesaian server tanpa salinan lokal tetap memberitahu tab browser perangkat itu. Fokus membaca ulang server sehingga perubahan dari perangkat lain dapat diketahui saat kembali ke halaman. Pemberitahuan tidak memuat isi data guru. Respons terbaru dilindungi mekanisme A5; cleanup menutup kanal/listener dan membuat pembacaan lama tidak berlaku. Tidak ditambahkan timer atau koneksi realtime lintas perangkat.

**Verifikasi:** delapan tes baru mencakup penyaringan akun/tahun/semester, perubahan storage/fokus, pelepasan langganan, pemberitahuan tulis/hapus tanpa isi guru, fallback tanpa BroadcastChannel, penyimpanan lokal gagal, kepastian pendaftaran server, pembersihan server dari perangkat tanpa salinan lokal, serta kegagalan pembersihan yang mempertahankan catatan. Total 341 tes frontend lulus; tes pemulihan Wali dan penjagaan respons terbaru juga lulus. Sintaks JSX halaman diperiksa tanpa `pnpm build`. Uji memakai kanal/EventTarget dan respons HTTP tiruan, bukan dua browser/perangkat fisik. Backend dan aturan simpan/impor tidak diubah.

### Bukti sebelum perbaikan

**Bukti.** [Wali Kelas](frontend/src/app/wali-kelas/page.jsx:105) membaca `readStoredWaliPending` saat cakupan atau `recoveryRefresh` berubah. Effect tersebut tidak berlangganan perubahan penyimpanan, kanal antar-tab, fokus jendela, atau pemeriksaan berkala. Ini berbeda dari panel pemulihan Pengaturan, Profil dan Guru.

**Contoh.** Tab B menyelesaikan proses Wali untuk akun dan periode yang sama. Tab A yang sudah terbuka dapat tetap menampilkan penahanan lama sampai ada pemuatan ulang atau tindakan lain yang memicu pembacaan.

**Batas.** Temuan menyangkut panel pemulihan, bukan kesimpulan bahwa seluruh tabel Wali tidak pernah diperbarui. Pemeriksaan server saat menyimpan tetap diperlukan dan tidak boleh diganti dengan pemberitahuan browser.

**Rekomendasi.** Segarkan panel pemulihan ketika tab kembali aktif atau mendapat pemberitahuan terkait, dengan penjagaan respons terbaru seperti A5.

## A7 — Pesan kegagalan server mengarahkan pengguna ke izin browser

**Status: diperbaiki pada kode, 20 Desember 2026.** Halaman Guru Mapel memakai penyebab galat dari pembaca pemulihan, bukan pesan izin browser yang sama untuk semua kegagalan. Pesan membedakan koneksi backend, sesi, penolakan akses, konflik, timeout, galat HTTP server, JSON server yang tidak terbaca, respons/catatan tidak valid, dan kegagalan catatan browser. Alasan server tetap ditampilkan pada penolakan HTTP. Petunjuk izin browser khusus untuk galat akses penyimpanan lokal. Penahanan perubahan tetap aktif dan kesiapan pemulihan ditandai belum siap sampai pembacaan berhasil.

**Verifikasi:** 20 tes khusus lulus untuk pemetaan pesan dan pemanggilan pembaca yang sebenarnya dengan fetch/penyimpanan tiruan. Kasusnya termasuk server terputus ketika penyimpanan lokal juga tidak tersedia, HTTP 403 dengan alasan server, JSON server rusak, catatan lokal tidak tersedia saat server tanpa proses, serta catatan server yang tetap dapat dibaca tanpa penyimpanan lokal. Seluruh 361 tes frontend lulus; sintaks JSX halaman Guru Mapel diperiksa tanpa build. Backend tidak diubah. Tampilan pesan di browser operasional belum diuji langsung.

### Bukti sebelum perbaikan

**Bukti.** [Guru Mapel](frontend/src/app/guru-mapel/page.jsx:213) mengabaikan penyebab pada `catch` pembacaan pemulihan dan selalu menampilkan:

> Penyimpanan pemulihan guru tidak tersedia. Perubahan ditahan. Periksa izin penyimpanan browser lalu muat ulang.

Sementara itu, `readPendingTeacher` sekarang juga membaca server melalui `readTeacherRecovery`. Koneksi server terputus, HTTP gagal, atau respons server tidak lengkap dapat masuk ke `catch` yang sama. Mengubah izin browser tidak menyelesaikan penyebab tersebut.

**Rekomendasi.** Bedakan galat penyimpanan lokal, kegagalan jaringan, penolakan hak akses, dan catatan server yang tidak valid. Pertahankan penahanan perubahan ketika status pemulihan belum dapat dipastikan.

## Perbedaan yang memang mempunyai alasan

| Area | Perbedaan | Penilaian audit |
| --- | --- | --- |
| Impor siswa dan biodata | Baris berhasil dapat disimpan, sementara baris gagal ditampilkan | Sesuai keputusan impor parsial; bukan alasan membatalkan seluruh kiriman |
| Wali Kelas | Simpan manual dan impor mempunyai batas transaksi berbeda | Wajar mengikuti operasi; jangan menyeragamkan dengan menghapus hasil impor yang sudah berhasil |
| DKN | Hasil per baris dipertahankan dan sisa dapat dilanjutkan/dihentikan | Sesuai pola penyalinan yang disetujui; lihat TL-06 pada daftar persetujuan |
| Draft/setoran dan DKN | Catatan permintaan masih pada browser asal | Sesuai TL-02/TL-06; data yang sudah tersimpan tetap dapat dibaca sesuai hak akses |
| Arsip Raport | Berkas PDF yang belum terunggah masih membutuhkan browser penyimpannya | Jangan disamakan dengan data JSON pemulihan yang sudah tersimpan di server |
| Password Profil | Pemulihan tidak menyimpan isi password lama/baru | Perbedaan yang diperlukan; pemeriksaan hasil tidak memerlukan penyimpanan ulang isi password |
| Penilaian dan Raport | Isian draft dapat belum lengkap, penerbitan Raport mensyaratkan nilai wajib lengkap | Sesuai tahap pekerjaan; nilai kosong/0 tidak otomatis sah untuk penerbitan |
| Data siswa/guru bersejarah | Pengakhiran keanggotaan atau nonaktif berbeda dari penghapusan permanen | Mempertahankan relasi akademik; kewenangan penghapusan permanen perlu tetap mengikuti peran |

Acuan keputusan: [Daftar persetujuan](DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md), khususnya TL-02, TL-03 dan TL-06, serta panduan menu terkait. Tabel ini tidak menyatakan semua pengujian operasional pada catatan tersebut sudah lulus.

## Peta cakupan penelusuran

| Kelompok | Yang dibandingkan | Hasil utama |
| --- | --- | --- |
| Akun/Profil | Pengikatan akun, validasi proses, simpan dan pemulihan | A2, A4, A5 |
| Data Siswa | Pendaftaran pemulihan, impor parsial, penolakan proses baru | Menjadi pembanding penanganan konflik pada A2 |
| Wali Kelas | Simpan/import, pemulihan per cakupan, penyegaran panel | A6 |
| Guru Mapel/Guru Nonaktif | Identitas dan penugasan, pemulihan, pembacaan panel | A2, A5, A7 |
| Mata Pelajaran | Pendaftaran dan pemulihan katalog | Menjadi pembanding pada A2; fallback server dibedakan dari galat penyimpanan lokal |
| Master Kelas/Tahun Ajaran | Identitas proses, pemulihan dan aktivasi tahun | Pembanding pengikatan akun serta pembacaan catatan saat server gagal |
| Pengaturan Raport | Simpan pengaturan, pemulihan lintas perangkat dan pembaruan panel | A2; penjagaan respons terbaru menjadi pembanding A5 |
| Leger | Koreksi, pendukung, kunci dan DKN | A1, A3 |
| Setor Nilai | Draft, kirim dan pemulihan browser asal | A1; batas pemulihan browser asal merupakan keputusan yang disetujui |
| Raport/arsip | Penyimpanan sementara PDF dan batas pemulihannya | Jangan menyamakan berkas lokal dengan pemulihan yang sudah diregistrasi ke server |
| Dashboard/Nilai Terbaik/Riwayat | Sumber ringkasan dan pembacaan status | Tidak diuji ulang ranking, tampilan atau kelengkapan setiap aktivitas secara manual pada audit ini |

## Pengujian audit awal, sebelum perbaikan A1

1. `node --test tests/*.test.mjs`: **271 lulus, 0 gagal**.
2. `go test ./...`: **lulus**. Tes integrasi yang memerlukan konfigurasi database khusus tidak berarti ikut berjalan; audit ini tidak menyediakan database sekolah atau lingkungan integrasi baru.
3. Probe konflik pendaftaran pemulihan: **masalah A2 direproduksi pada Pengaturan, Profil dan Guru** menggunakan data fiktif, IndexedDB tiruan dan respons HTTP tiruan.
4. Probe handler Go Profil: **masalah A4 direproduksi**, tanpa database.
5. Probe enam pemanggil API penilaian: **semuanya tidak mengirim akun asal**; tiga perubahan langsung juga tidak mengirim kunci idempotensi. Ini memverifikasi bentuk kiriman, bukan menggantikan uji pergantian sesi di browser.

Probe tidak mengubah kode aplikasi. Tidak dijalankan `pnpm build`, server pengujian baru, uji printer, atau pengujian langsung dengan data sekolah. Kelulusan tes yang ada tidak membantah temuan: skenario konflik pendaftaran serentak dan salah pemetaan tipe galat belum tertangkap oleh rangkaian tes tersebut.

## Status penanganan

A1–A7 telah ditangani sesuai instruksi pemilik. Daftar ini tidak menyatakan seluruh aplikasi dan seluruh pengujian operasional selesai: batas pemeriksaan browser/perangkat tetap berlaku sesuai catatan pada masing-masing temuan. Tidak ditambahkan pekerjaan implementasi lain di luar tujuh temuan tersebut.
