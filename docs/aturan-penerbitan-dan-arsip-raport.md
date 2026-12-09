# Aturan kerja penerbitan dan arsip raport

**Status:** Fitur tersedia dalam kode dan telah diuji menggunakan satu rombel sintetis. Aturan berikut merupakan keputusan berdasarkan rekomendasi yang didelegasikan pemilik dan masih perlu ditinjau sebagai kebijakan sekolah. Pratinjau, cetak, atau unduhan biasa tidak otomatis menerbitkan raport. [Daftar keputusan](../DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md) · [Hasil uji dan batasnya](hasil-uji-alur-sintetis.md)

## Syarat dan alur

Admin menerbitkan untuk satu rombel dan periode STS setelah Leger terkunci. Sistem memerlukan sedikitnya satu siswa dan mapel aktif, NIS dan nama setiap siswa, nilai setiap mapel aktif, wali, nama madrasah, judul, tanggal, nama kepala, serta semester yang sesuai. Nilai nol diterima dan fallback PAI mengikuti perhitungan Leger. NISN, jenis kelamin, logo dan gambar tanda tangan belum diwajibkan; Admin tetap perlu memeriksa kelengkapan menurut aturan sekolah.

Admin menyiapkan snapshot dan memeriksa pratinjau tiap siswa. Kotak konfirmasi menyatakan pemeriksaan tersebut, tetapi aplikasi tidak memastikan setiap halaman pratinjau telah dibuka. Browser membuat satu PDF per siswa dan mengirimkannya bersama hash snapshot serta versi template yang disiapkan. Server menolak versi template yang tidak cocok dan mengambil kunci pada sumber terkait untuk menolak penerbitan bila sumber telah berubah. Jika versi berubah, siapkan dan periksa pratinjau kembali. Klien lama yang belum mengirim versi template harus diperbarui. Sumber, identitas dan PDF disimpan dalam satu transaksi sebagai versi baru. Penerbitan setelah versi pertama memerlukan alasan; versi lama tidak ditimpa. Penerbitan ulang tidak otomatis membuka kunci atau mengubah nilai. Untuk koreksi, buka kunci, perbaiki, periksa, kunci kembali, lalu terbitkan versi baru.

Satu modal hanya menjalankan satu proses penerbitan pada satu waktu. Pembatasan ini tidak mengunci tab atau perangkat lain.

Admin aktif dan wali yang saat ini bertugas pada rombel dan periode dapat membaca versi serta mengunduh PDF. Wali sebelumnya kehilangan akses setelah penugasan berubah. Riwayat menyimpan nama pelaku dan identitas siswa pada saat penerbitan. Daftar menandai versi rombel terbaru dan versi rombel lama. Penanda ini berlaku untuk keseluruhan rombel: versi baru tidak selalu memuat siswa yang sama setelah perpindahan.

Waktu penerbitan disimpan dalam UTC dan dikirim dengan penanda `Z`; daftar menampilkan nilai waktu tersebut tanpa konversi zona browser.

Jika hasil penerbitan tidak pasti, periksa daftar versi sebelum mencoba lagi. Penanda pada sesi tab membantu mempertahankan peringatan setelah modal ditutup atau halaman dimuat ulang; penanda tidak berlaku lintas tab atau perangkat, dan daftar yang baru dimuat tidak membuktikan permintaan lain sudah selesai diproses.

## Batas teknis dan bukti

Browser membentuk PDF dari snapshot, tetapi server hanya memeriksa ukuran dan penanda format dasar. **Server tidak membuktikan validitas penuh PDF atau kesesuaian isi visualnya dengan snapshot.** Hash memeriksa integritas berkas, bukan kebenaran isi. Admin perlu memeriksa isi dan tanda tangan; pemeriksaan visual belum menjadi jaminan kriptografis. Kegiatan, akhlak dan absensi yang tidak ada pada sumber ditampilkan kosong pada template arsip, bukan diisi contoh.

PDF yang disimpan pada versi tersebut adalah salinan tampilan saat penerbitan; unduh PDF arsip untuk memeriksa hasil historis. Snapshot menyimpan data sumber, tetapi tidak menyimpan salinan kode pembentuk raport. Sebagai contoh, KKM `70`, aturan status ketercapaian, perhitungan dan tata letak berasal dari kode frontend saat PDF dibuat. Penanda versi template yang disimpan tidak menyediakan mesin template lama secara otomatis; membentuk ulang PDF dari snapshot dengan kode yang kelak berubah tidak dijamin menghasilkan tampilan yang sama.

Unggahan dibatasi 20 MiB per siswa, total PDF 128 MiB dan 1.000 dokumen per kiriman; maksimal dua unggahan diproses bersamaan per proses server. Sumber dan PDF disimpan dalam potongan 32 KiB dengan ukuran serta SHA-256. Pemeriksaan baca menolak bagian hilang, ukuran tidak cocok, atau hash berubah. Pembatasan akses, konsistensi sumber, penolakan data lama, versi bersamaan dan rollback diperiksa pada database sintetis. Uji browser terhubung mencakup penerbitan, unduhan Admin/Wali dan respons hilang setelah penyimpanan. Cadangan tiga versi sintetis telah dipulihkan dan hash sumber serta PDF cocok.

Untuk aturan awal, seluruh versi yang diterbitkan tetap disimpan dan dicadangkan bersama database; aplikasi belum menyediakan penghapusan atau penarikan arsip. Lama retensi dan prosedur penarikan perlu ditetapkan sekolah. Status penggantian per siswa, perangkat cetak, persetujuan sekolah, pemulihan operasional dan kesesuaian dengan data sekolah belum dibuktikan atau disahkan. Simpan dan uji cadangan sesuai aturan akses sekolah sebelum pemakaian resmi.

**Bukti kode:** [snapshot dan pemeriksaan ulang](../backend/services/report_archive_source.go) · [penerbitan](../backend/services/report_archive_publish.go) · [pembacaan dan hak akses](../backend/services/report_archive_read.go) · [handler](../backend/controllers/siswa/report_archive.go) · [antarmuka](../frontend/src/components/raport/ReportArchiveModal.jsx) · [migrasi arsip](../backend/migrations/026_arsip_raport.sql).
