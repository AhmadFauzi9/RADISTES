# Pengaturan Raport

## Fungsi tombol dan kontrol

| Tombol atau kontrol              | Perilaku                                                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Pemilih logo dan tanda tangan    | Membuka pemilih gambar dan menampilkan pratinjau; aset menjadi pengaturan server setelah penyimpanan berhasil.   |
| Ikon informasi tahun pelajaran   | Menampilkan keterangan bahwa pilihan berasal dari Master Tahun Ajaran dan berlaku setelah disimpan.              |
| **Simpan Pengaturan Raport**     | Admin menyimpan pengaturan sekolah; pilihan tahun aktif dan pengaturan raport diproses sebagai operasi terpisah. |
| **Simpan Pengaturan Wali Kelas** | Wali menyimpan NIPY dan tanda tangannya untuk penugasan yang berlaku.                                            |

**Cakupan:** Pengaturan raport oleh Admin dan Wali Kelas.

**Keputusan pemilik:** saat Pengaturan Wali disimpan, tampilkan modal loading dan tahan perpindahan akun, periode, rombel, atau halaman dari dalam aplikasi sampai proses selesai. Tambahkan idempotensi agar hasil setelah gangguan dapat diperiksa dan permintaan yang sama diulang dengan aman. Perubahan ini belum tersedia; penanda hasil belum pasti saat ini hanya status internal sementara. Penutupan browser atau koneksi terputus tetap memerlukan penanganan hasil yang belum pasti.

**Keputusan pemilik:** sediakan pemeriksaan status dan pengulangan aman dengan idempotensi untuk aktivasi tahun serta penyimpanan Pengaturan Admin dan Wali. Aktivasi dan penyimpanan pengaturan tetap diperiksa sebagai operasi terpisah. Fitur belum tersedia dan dicatat sebagai pekerjaan lanjutan.

**Keputusan pemilik:** data permanen yang sudah disimpan, termasuk NIPY serta nama dan username akun, harus tetap tersedia pada semester berikutnya. Nama dan username mengikuti akun; NIPY Wali saat ini masih disimpan menurut guru, rombel dan periode, sehingga perubahan penyimpanannya belum tersedia dan dicatat sebagai pekerjaan lanjutan. Keputusan ini tidak berarti isian yang belum disimpan otomatis tersimpan.

**Tambahan keputusan pemilik:** tanda tangan yang sudah disimpan juga termasuk data permanen yang mengikuti guru ke periode berikutnya. Data relevan lain seperti kontak dan identitas akun perlu diperiksa saat penerapan. NIPY dan tanda tangan masih disimpan per konteks pada kode saat ini; pemindahan ke data permanen belum tersedia.

**Keputusan pemilik:** isian yang belum disimpan bukan data permanen dan tidak otomatis disimpan saat berpindah periode. Ketika NIPY permanen diterapkan, NIPY lama yang berbeda antarperiode perlu diperiksa; raport yang sudah diterbitkan tetap mempertahankan data saat penerbitannya.

**Keputusan pemilik:** respons Pengaturan dari sesi yang sudah berakhir tidak memperbarui tampilan atau revisi sesi baru. Untuk Pengaturan Wali, respons juga tidak diterapkan pada tampilan jika periode atau rombel berubah. Permintaan yang sudah diterima server masih dapat tersimpan pada konteks asal dan hasilnya perlu diperiksa di sana.

**Keputusan pemilik:** hasil penyimpanan kop dan aset tidak boleh mengembalikan tahun ajaran aktif ke nilai lama. Tahun mengikuti Master Tahun Ajaran; aktivasi tahun dan penyimpanan pengaturan tetap merupakan dua operasi terpisah yang hasilnya perlu diperiksa masing-masing.

**Keputusan pemilik:** selama penyimpanan Pengaturan berlangsung, formulir Admin atau Wali ditahan dan status proses ditampilkan. Jika server menolak dengan jelas, isian tetap tersedia untuk diperiksa dan diperbaiki. Modal loading menyeluruh untuk semua menu dicatat sebagai pekerjaan lanjutan.

**Batas:** Pengaturan dan aset dibaca dari Go/MySQL. Pengujian lintas sesi menggunakan data sintetis; hasil cetak pada perangkat sekolah masih perlu diperiksa.

**Status.** Tahun ajaran aktif, kop, semester, dan aset raport disimpan di server. Admin mengatur pengaturan sekolah; Wali mengatur NIPY dan tanda tangannya sendiri. Data Wali yang telah disimpan mengikuti identitas guru dan tersedia lagi pada periode penugasan berikutnya. Nama, username, dan nomor kontak tetap mengikuti data akun atau guru yang sudah ada.

**Data awal:** Pada penggunaan pertama setelah migrasi, Admin masuk dengan browser yang menyimpan pengaturan sekolah lama; data browser tersebut menjadi pengaturan awal server. Wali masuk dengan browser yang menyimpan data lamanya. Data wali dipindahkan hanya jika nama pemilik cocok dan unik; jika tidak, wali mengisi ulang melalui Pengaturan. Data yang sudah tersedia di server tidak ditimpa oleh data browser lama. Jika server belum disiapkan, Admin harus masuk terlebih dahulu.

Jika browser Admin tidak memiliki pengaturan lama, identitas sekolah, alamat, nama kepala, tanggal, dan tahun tidak diisi dari data contoh frontend. Admin perlu memeriksa dan mengisi pengaturan sekolah; tahun aktif dipilih pada Master Tahun Ajaran. Pengaturan server yang hanya berisi sebagian kolom tidak dilengkapi diam-diam menggunakan nilai lama browser.

Admin dapat mengatur kewajiban pengembangan diri, akhlak, absensi, dan catatan Wali secara terpisah. Nilai awal masing-masing tidak wajib. Pengembangan diri memerlukan jenis dan predikat; akhlak memerlukan keterangan kelakuan, kerajinan, dan kerapian; absensi memerlukan sakit, izin, dan tanpa keterangan. Angka nol dihitung terisi. Uji browser terhubung dengan database sintetis memeriksa penyimpanan aturan dan perubahan aturan oleh sesi lain.

**Bukti kode:** [Layanan pengaturan](../../backend/services/report_settings.go) menyimpan data Wali bersama per guru dengan revisi; [layanan data permanen](../../backend/services/wali_permanent.go) memeriksa riwayat lama per periode. [Pengujian integrasi](../../backend/services/wali_permanent_integration_test.go) memeriksa konflik, akses dan pergantian Wali.

Gambar disimpan dan dibaca dalam potongan kecil dalam satu transaksi agar pengaturan dengan logo dan tanda tangan tidak melampaui batas paket MySQL 1 MB. Data yang tersimpan dengan format sebelumnya tetap dapat dibaca; data gambar tidak dikompresi ulang. Setelah memperbarui aplikasi, mulai ulang backend agar migrasi [022](../../backend/migrations/022_potongan_aset_raport.sql) diterapkan.

## Untuk Admin

1. Buka **Pengaturan**. Isi data lembaga dan unggah logo di kartu **Kop Surat Resmi Lembaga**.
2. Pada **Pengaturan Periode & Tanda Tangan**, pilih tahun pelajaran dari Master Tahun Ajaran, lalu isi semester, batas pengiriman, tanggal pembagian, tempat, nama kepala madrasah, dan NIPY. Unggah tanda tangan bila tersedia. Saat disimpan, tahun yang dipilih menjadi tahun aktif untuk semua pengguna.
3. Klik **Simpan Pengaturan Raport**. Buka Dashboard dan pratinjau Raport untuk memeriksa tampilan.

Logo dan tanda tangan kepala menggunakan batas input yang sama dengan tanda tangan wali: PNG, JPEG, atau WebP hingga 1 MiB per file. Aplikasi membaca gambar untuk memeriksa apakah file dapat dibuka, tetapi pemeriksaan ini tidak menjamin ketajamannya pada hasil cetak.

Formulir NIPY kepala dan wali membatasi isian baru hingga 18 karakter; NIPY 14 digit tetap dapat digunakan. Pembatasan ini berlaku pada formulir, bukan validasi panjang baru pada API.

Pengaktifan tahun dan penyimpanan pengaturan dilakukan melalui permintaan terpisah. Jika tahun berhasil diaktifkan tetapi penyimpanan pengaturan gagal, tahun tetap aktif dan halaman menampilkan peringatan. Periksa tahun aktif serta pengaturan yang tersimpan sebelum mencoba lagi.

Ketika penyimpanan Pengaturan Admin atau Wali sedang berlangsung, isian formulir ditahan dan status proses ditampilkan. Setelah penolakan yang jelas, isian tetap tersedia. Jika respons terputus, 408, 5xx, atau revisi respons tidak lengkap, hasilnya belum pasti dan formulir ditahan. Catat isian, muat ulang dan periksa pengaturan sebelum mencoba lagi; permintaan sebelumnya mungkin masih diproses. Jika aktivasi tahun belum pasti, pengaturan lain belum dikirim. Jika aktivasi berhasil tetapi respons pengaturan hilang, tahun mungkin sudah aktif dan pengaturan mungkin sudah tersimpan. Penahanan tidak berlaku lintas tab atau perangkat; penanda Admin hanya selama formulir terbuka, sedangkan penanda Wali mengikuti konteks sebagaimana dijelaskan di bawah.

Isian Wali yang belum tersimpan dipisahkan menurut tahun dan semester selama halaman dan sesi tetap terbuka; isian periode lama tidak otomatis diterapkan pada periode lain. Jika kembali ke periode semula, periksa isian dan data server sebelum menyimpannya, terutama jika permintaan sebelumnya belum pasti.

Jika respons penyimpanan wali lama gagal setelah konteks periode atau rombel berubah, penanda hasil belum pasti dicatat untuk konteks asal selama sesi aplikasi tetap terbuka. Saat kembali ke konteks itu, penyimpanan ditahan sampai halaman dimuat ulang dan data diperiksa. Penanda tidak disimpan lintas tab, perangkat, logout, atau muat ulang.

## Untuk Wali Kelas

1. Buka **Pengaturan**. Isi **NIPY Wali Kelas** dan pilih file tanda tangan.
2. Pilih PNG, JPEG, atau WebP hingga 1 MB. Periksa pratinjau gambar sebelum memilih **Simpan Pengaturan Wali Kelas**.
3. Buka pratinjau Raport dari rombel asuh untuk memeriksa nama, NIPY, dan tanda tangan.

Jika NIPY atau tanda tangan lama berbeda antarperiode, aplikasi menampilkan pilihan berdasarkan periode dan kelas. Wali memeriksa data tersebut, memilih atau memperbaiki isian, kemudian mengonfirmasi penyimpanan. Admin dapat melihat perbedaannya dan meminta Wali melakukan pemeriksaan. Sampai diselesaikan, cetak, unduh, dan penerbitan raport baru ditahan. Jika riwayat berubah sebelum disimpan, muat ulang dan periksa kembali. Riwayat lama tetap disimpan; arsip PDF yang sudah diterbitkan tidak berubah. Jika semua riwayat cocok, nilainya digunakan tanpa memilih secara otomatis di antara nilai yang berbeda, lalu disimpan sebagai data bersama saat Wali menyimpan pengaturan.

**Contoh.** Ubah tanggal pembagian raport pada data contoh, simpan, lalu buka pratinjau `7A`. Periksa tanggal pada lembar raport; muat ulang sesi lain untuk membaca perubahan terbaru.

Halaman menyimpan pengaturan sekolah dan wali melalui API. [Halaman Pengaturan](../../frontend/src/app/pengaturan/page.jsx) · [Input gambar](../../frontend/src/components/raport/RaportImageInput.jsx) · [Migrasi database](../../backend/migrations/021_pengaturan_raport.sql)

**Cek hasil.** Uji simpan, muat ulang, dan pratinjau; periksa bahwa Admin bisa melihat tanda tangan dari sesi wali. Jika wali diganti, tanda tangan wali lama tidak otomatis dipakai untuk wali baru. [Rincian kontrol](../perilaku-frontend-radister.md#pengaturan)

**Pemulihan penyimpanan:** permintaan Admin, Wali dan aktivasi tahun dari Pengaturan disimpan sementara pada IndexedDB per akun. Jika hasil belum pasti, penyimpanan baru ditahan. Periksa Hasil Pengaturan membaca hasil server; Ulangi Pengaturan mengirim isi dan ID semula. Tutup Proses Pengaturan menunggu proses yang sedang berjalan, mempertahankan perubahan yang sudah commit dan menandai kiriman yang belum diterima sebagai batal. Hasil pasti menghapus permintaan sementara dan memuat ulang halaman. Perubahan formulir yang belum dikirim tidak ikut disimpan saat pemulihan.

Aktivasi tahun dan penyimpanan pengaturan adalah dua proses terpisah. Jika aktivasi terputus, pengaturan lainnya belum dikirim. Setelah hasil aktivasi dipastikan, periksa halaman dan simpan kembali pengaturan yang diperlukan. Wali yang kehilangan penugasan tidak dapat membaca atau mengulang hasil, tetapi dapat menutup proses miliknya tanpa melihat data hasil. Permintaan sementara hanya tersedia pada profil browser asal; data tersimpan dapat dibaca dari sesi/perangkat lain sesuai hak akses.

Uji HTTP dan MariaDB sintetis memeriksa pengulangan, revisi lama, hak akses, penolakan kiriman setelah penutupan, pembatasan kelas/periode serta penutupan setelah kehilangan penugasan. Tes integrasi lama yang mencakup permintaan bersamaan juga lulus. Chrome terhubung memeriksa respons simpan Admin/Wali yang hilang setelah commit, pemulihan setelah muat ulang, penutupan sebelum pengiriman, aktivasi tahun yang responsnya hilang dan mantan Wali menutup proses. Gangguan memakai intersepsi permintaan browser; tidak seluruh kondisi jaringan fisik diuji.
