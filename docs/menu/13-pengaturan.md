# Pengaturan Raport

## Fungsi tombol dan kontrol

| Tombol atau kontrol | Perilaku |
| --- | --- |
| Pemilih logo dan tanda tangan | Membuka pemilih gambar dan menampilkan pratinjau; aset menjadi pengaturan server setelah penyimpanan berhasil. |
| Ikon informasi tahun pelajaran | Menampilkan keterangan bahwa pilihan berasal dari Master Tahun Ajaran dan berlaku setelah disimpan. |
| **Simpan Pengaturan Raport** | Admin menyimpan pengaturan sekolah; pilihan tahun aktif dan pengaturan raport diproses sebagai operasi terpisah. |
| **Simpan Pengaturan Wali Kelas** | Wali menyimpan NIPY dan tanda tangannya untuk penugasan yang berlaku. |

**Cakupan:** Pengaturan raport oleh Admin dan Wali Kelas.

**Batas:** Pengaturan dan aset dibaca dari Go/MySQL. Pengujian lintas sesi menggunakan data sintetis; hasil cetak pada perangkat sekolah masih perlu diperiksa.

**Status.** Tahun ajaran aktif, kop, semester, dan aset raport disimpan di server. Admin mengatur pengaturan sekolah; wali mengatur NIPY dan tanda tangannya sendiri untuk penugasan rombel dan periode yang aktif.

**Data awal:** Pada penggunaan pertama setelah migrasi, Admin masuk dengan browser yang menyimpan pengaturan sekolah lama; data browser tersebut menjadi pengaturan awal server. Wali masuk dengan browser yang menyimpan data lamanya. Data wali dipindahkan hanya jika nama pemilik cocok dan unik; jika tidak, wali mengisi ulang melalui Pengaturan. Data yang sudah tersedia di server tidak ditimpa oleh data browser lama. Jika server belum disiapkan, Admin harus masuk terlebih dahulu.

**Bukti kode:** [Layanan pengaturan](../../backend/services/report_settings.go) menyimpan pengaturan dan aset dengan revisi, serta mengikat data wali pada identitas guru, rombel, dan periode. [Pengujian integrasi](../../backend/services/student_management_integration_test.go) memeriksa akses, konflik revisi dan pergantian wali.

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

**Contoh.** Ubah tanggal pembagian raport pada data contoh, simpan, lalu buka pratinjau `7A`. Periksa tanggal pada lembar raport; muat ulang sesi lain untuk membaca perubahan terbaru.

Halaman menyimpan pengaturan sekolah dan wali melalui API. [Halaman Pengaturan](../../frontend/src/app/pengaturan/page.jsx) · [Input gambar](../../frontend/src/components/raport/RaportImageInput.jsx) · [Migrasi database](../../backend/migrations/021_pengaturan_raport.sql)

**Cek hasil.** Uji simpan, muat ulang, dan pratinjau; periksa bahwa Admin bisa melihat tanda tangan dari sesi wali. Jika wali diganti, tanda tangan wali lama tidak otomatis dipakai untuk wali baru. [Rincian kontrol](../perilaku-frontend-radistes.md#pengaturan)
