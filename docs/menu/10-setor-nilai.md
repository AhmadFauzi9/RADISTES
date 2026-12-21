# Setor Nilai

**Kirim saat Leger terkunci:** tombol kirim tetap terlihat. Jika Leger sudah dikunci, klik menampilkan modal **“Nilai tidak terkirim karena Leger kelas ini sudah dikunci. Hubungi Wali Kelas atau Admin untuk membuka kunci.”** Backend juga menolak pengiriman yang bersamaan dengan penguncian, meskipun halaman guru belum menerima status terbaru. Draft atau nilai yang sudah tersimpan sebelumnya tidak dihapus oleh penolakan ini.

**Guru tanpa penugasan:** halaman tetap menampilkan filter kelas, bagian, mata pelajaran, toolbar dan kepala tabel nilai. Tabel menampilkan ikon kotak masuk serta pesan data belum tersedia. Tombol impor, isi cepat, simpan, kirim dan unduh template tetap terlihat; jika diklik tanpa penugasan, modal menjelaskan bahwa penugasan belum tersedia. Tidak ada draft atau nilai baru yang dikirim tanpa penugasan sah. Pemulihan proses sebelumnya tetap ditampilkan jika ada.

## Akun asal saat menyimpan dan memulihkan

Simpan draft, kirim nilai, periksa hasil dan tutup proses mengirim ID akun pemilik tindakan. Backend menolak HTTP 409 jika ID tersebut tidak ada atau berbeda dari sesi login aktif, sebelum memproses perubahan. Pesannya: **“Akun sudah berubah. Buka kembali proses dengan akun pemiliknya.”** Jika tab lain berganti login, halaman lama tidak dapat mengirim nilai atas nama akun yang baru.

Pemulihan tetap memakai ID akun dari catatan permintaan asal. Penolakan akun berbeda saat melanjutkan, memeriksa atau menutup proses tidak menghapus catatan tersebut; masuk kembali menggunakan akun pemilik proses. Pemeriksaan penugasan, revisi dan kunci Leger tetap berlaku. Halaman lama perlu dimuat ulang setelah frontend dan backend diperbarui.

**Bukti dan batas uji, 20 Desember 2026:** [pemanggil API](../../frontend/src/lib/authApi.js), [pemulihan nilai](../../frontend/src/lib/gradePendingOperation.mjs) dan [controller penilaian](../../backend/controllers/siswa/penilaian.go). Pengujian otomatis mencakup penolakan sebelum database, header akun asal, serta penyimpanan catatan pemulihan ketika sesi lain ditolak. Pengujian pergantian login antar-tab pada browser operasional belum dilakukan untuk perubahan ini.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol               | Perilaku                                                                                                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pilihan kelas, bagian dan mapel   | Guru memilih penugasan yang akan diisi; Admin menggunakan filter pada tabel pemantauan.                                                                                                                    |
| **Terapkan nilai ke semua siswa** | Guru memilih kolom dan angka isi cepat, lalu menerapkannya ke semua siswa dalam rombel, termasuk halaman tabel lain.                                                                                       |
| **Unduh Template DKN**            | Mengunduh template untuk kelas dan mapel yang dipilih.                                                                                                                                                     |
| **Impor Nilai DKN**               | Membuka modal unggah. **Unduh Contoh DKN** menyediakan template, **Masukkan ke Draf** memasukkan nilai yang diterima ke draft, dan **Batal** menutup modal. Draft harus disimpan untuk bertahan di server. |
| **Simpan Draft Nilai**            | Menyimpan isian draft; langkah ini belum mengirim nilai ke Leger.                                                                                                                                          |
| **Kirim Nilai ke Wali Kelas**     | Mengirim draft yang memenuhi syarat; server memeriksa kelengkapan, revisi, penugasan dan kunci sebelum memperbarui nilai Leger.                                                                            |
| **Ekspor Excel** pada tabel Admin | Mengunduh data pemantauan sesuai filter.                                                                                                                                                                   |

**Cakupan:** Pengisian dan pengiriman nilai guru serta pemantauan Admin.

**Keputusan pemilik:** sediakan pemeriksaan status dan pengulangan aman dengan idempotensi untuk simpan draft dan kirim nilai setelah gangguan. Mekanisme pemulihan menyeluruh belum tersedia; sampai dibuat dan diuji, guru perlu memeriksa draft, status setoran dan Leger secara manual jika hasil belum pasti.

**Batas:** Katalog mapel, penugasan, dan pengaturan raport dibaca dari server. Pengujian lintas sesi memakai data sintetis, bukan data sekolah.

Impor DKN guru memasukkan nilai ke draft dan tidak langsung mengubah Leger. Baris bernilai kosong atau tidak valid ditampilkan beserta nomor barisnya; baris valid dapat diproses. NIS yang tidak cocok atau ganda menghentikan pemasukan ke draft agar tidak ada nilai yang diam-diam dilewati. Nilai nol diterima. Saat Leger terkunci, draft tidak dapat diubah.

**Keputusan pemilik, 10 Desember 2026:** pertahankan penghentian seluruh pemasukan apabila NIS tidak cocok atau ganda. Modal menampilkan daftar masalah identitas dengan nomor baris pada lembar pertama, NIS, nama pada file dan penyebab; data siswa yang tercantum berulang juga menunjuk baris sebelumnya. Perbaiki file lalu pilih kembali file yang sama. Masalah nilai ditampilkan terpisah; jika identitas tidak bermasalah, baris dengan nilai valid tetap dapat diproses. Daftar ini diperiksa dengan uji unit; pengujian interaktif browser masih diperlukan.

**Keputusan pemilik, 10 Desember 2026:** baris dengan nilai tidak valid dilaporkan bersama alasannya, sementara baris yang valid tetap dapat diproses. Perbaiki dan unggah ulang file untuk memasukkan baris yang gagal.

Baris tanpa nama yang masih berisi nilai UH atau STS juga dilaporkan agar dapat diperbaiki. Nama siswa yang diawali kata “Rata” tidak otomatis dianggap baris rekap; identitasnya tetap diperiksa terhadap daftar siswa.

**Keputusan pemilik:** jika baris memiliki nilai UH atau STS tetapi nama kosong, laporkan sebagai gagal, termasuk jika nilainya nol. Baris tanpa identitas dan tanpa nilai dilewati. Nama yang hanya diawali kata “Rata” tidak otomatis dianggap sebagai rekap.

Jika daftar siswa dan nilai gagal dimuat, halaman menampilkan pesan kegagalan. Periksa koneksi dan muat ulang sebelum mengisi atau mengirim nilai; kegagalan ini tidak berarti rombel tidak memiliki siswa.

Jika hanya status setoran yang gagal dimuat, data siswa dan nilai yang berhasil dimuat tetap dapat ditampilkan. Status ditandai tidak tersedia, bukan belum dikirim. Muat ulang halaman atau data untuk mencoba kembali; lonceng memiliki daftar notifikasi belum dibaca yang terpisah dari status draft.

Saat impor DKN diproses, tunggu sampai respons diterima. Modal menahan pengiriman ulang, penutupan, dan pergantian file atau tujuan; bila server memberikan penolakan yang jelas, data yang telah dibaca tetap tersedia. Untuk impor Admin, jika hasil dinyatakan belum pasti, tutup modal, muat ulang dan periksa Leger sebelum mencoba kembali karena server mungkin sudah menyimpan perubahan.

Pada tabel status Admin, kolom **Kode** menampilkan kode kurikulum guru. Jika kode belum ditetapkan, tabel menampilkan `—`; identitas internal tetap dipakai untuk menghubungkan status setoran.

**Status.** Draft, revisi setoran, dan nilai Leger disimpan melalui Go/MySQL. Pengiriman membutuhkan STS untuk seluruh siswa aktif. Pengulangan kirim pada revisi yang sama tidak membuat setoran baru.

Jika draft belum memiliki STS, kolom STS tetap kosong meskipun Leger sudah mempunyai nilai akhir. Isi atau impor STS asli sebelum mengirim; nilai akhir Leger bisa berupa rata-rata atau koreksi Admin. Draft yang tersimpan pada versi sebelumnya tidak diubah otomatis, sehingga guru perlu memeriksa kesesuaian STS dan UH dengan sumber nilai sebelum mengirim ulang.

**Keputusan pemilik:** pertahankan kolom STS kosong jika draft belum berisi STS; jangan mengisinya otomatis dari nilai akhir Leger. Guru memeriksa draft yang sudah tersimpan dan mengisi atau mengimpor nilai STS asli.

**Bukti kode:** Halaman memanggil API draft dan setoran; [layanan penilaian](../../backend/services/penilaian.go) memeriksa penugasan, revisi, siswa aktif, rentang nilai dan kunci dalam transaksi. Penyimpanan draft tidak mengubah Leger sampai kirim berhasil.

Pengiriman ditolak jika terdapat lebih dari satu guru aktif untuk mata pelajaran, rombel, dan periode yang sama. Minta Admin memeriksa dan mengakhiri penugasan yang tidak digunakan; sistem tidak memilih guru atau menghapus riwayat nilai secara otomatis.

## Untuk guru

1. Buka **Setor Nilai**. Pilih **Kelas**, **Bagian**, dan **Mata Pelajaran yang Diampu**.
2. Isi **UH 1–5** dan **Nilai STS**. Untuk mengisi angka yang sama, pilih kolom tujuan isi cepat dan terapkan ke seluruh siswa. Anda juga bisa mengunduh **Template DKN**, mengisinya di Excel, lalu mengimpor ke draft.

Pada template DKN baru, tempel nilai ke sel input yang tersedia untuk siswa; lembar mengizinkan pemformatan sel untuk mendukung penempelan yang membawa format. Identitas dan rumus tetap terkunci. Bila program spreadsheet menolak penempelan biasa, coba **Tempel Khusus → Nilai**. Pastikan urutan nilai sesuai NIS dan rentang tempel tidak mencakup kolom rumus atau baris di luar daftar siswa.

File dari tombol **Unduh Contoh DKN** berisi data sintetis dan diberi penanda contoh; file tersebut ditolak saat diimpor selama penandanya masih ada. Untuk mengisi nilai, gunakan **Unduh Template DKN** yang memuat daftar siswa kelas dan mapel yang dipilih.

Jika file memiliki kolom **UH 1–5** dan **NILAI STS**, impor mengenalinya berdasarkan judul kolom meskipun nama lembar berubah. Nilai UH yang terisi dan nilai STS dihitung ulang sebagai rata-rata, tanpa bergantung pada hasil rumus lama di file. Impor pada portal Guru memasukkan nilai UH dan STS ke kolom draft masing-masing; simpan draft untuk menyimpannya ke server.

Jika hasil simpan draft atau kirim nilai belum pasti, aplikasi menahan perubahan dan menawarkan **Periksa Status**, **Ulangi Proses** dengan ID dan isi yang sama, atau **Tutup Proses**. Penutupan menunggu proses yang sedang berjalan: jika belum tersimpan, proses dibatalkan dan kiriman terlambat ditolak; jika sudah tersimpan, hasilnya tetap berlaku. Status belum tersedia sendiri tidak berarti proses telah batal. Permintaan sementara tersimpan di profil browser per akun dan pemberitahuan dikirim ke tab lain pada profil yang sama. Setelah proses selesai, muat ulang dan periksa draft serta status setoran. Jika hak penugasan dicabut, penutupan tidak menampilkan hasil yang sudah tersimpan; hubungi Admin untuk memastikannya. Mekanisme ini belum diuji menyeluruh dengan browser terhubung.

**Keputusan pemilik — pemulihan nilai disetujui:** pertahankan pencatatan permintaan draft atau setoran di IndexedDB per akun pada profil browser asal. Catatan ini berisi identitas proses dan isi yang diperlukan untuk pemeriksaan atau pengulangan yang sama; pengguna lain yang mengakses profil browser tersebut dapat mengakses data sementara. Catatan dihapus setelah hasil dipastikan, termasuk penolakan yang jelas. Jika penyimpanan pemulihan browser gagal atau proses sebelumnya belum diselesaikan, permintaan baru tidak dikirim. Draft dan setoran yang berhasil tersimpan tetap berada di MySQL; menghapus catatan pemulihan tidak menghapus nilai tersebut. Pemulihan otomatis ini belum tersedia melalui profil browser atau perangkat lain.

**Contoh:** Guru A menyimpan draft nilai, tetapi koneksi terputus sebelum jawaban diterima. Guru A membuka kembali aplikasi pada profil browser yang sama, memilih **Periksa Status** atau **Ulangi Proses**, lalu memeriksa draft server. Jika penyimpanan sebelumnya sudah berhasil, pengulangan dengan ID yang sama tidak menyimpan perubahan kedua kali. Pada pengiriman nilai, prinsip yang sama mencegah terbentuknya setoran ganda untuk pengiriman yang sama. Setelah hasil pasti, catatan sementara dihapus; nilai tetap tersimpan sesuai status draft atau setoran.

**Batas pengujian:** pengujian database sintetis yang telah dicatat memeriksa replay, konflik isi, setoran bersamaan dan pencabutan penugasan. Uji browser pemulihan belum menyeluruh. Sisa pemeriksaan dicatat sebagai **TL-02** pada [catatan tindak lanjut](../../DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md#catatan-tindak-lanjut--keputusan-sudah-disetujui) untuk dibahas setelah seluruh keputusan ditinjau; persetujuan ini tidak menambahkan klaim pengujian baru.

Jika katalog mata pelajaran yang pernah dimuat menjadi belum pasti, tabel Setor Nilai tetap dapat dilihat dengan peringatan. Guru dapat memilih kelas dan mata pelajaran untuk membaca data, tetapi pengisian, impor, unduh template, simpan draft dan kirim nilai ditahan. Admin dapat melihat dan menyaring status setoran, tetapi ekspor ditahan. Pilih **Coba muat katalog lagi** setelah masalah teratasi. Jika katalog belum pernah berhasil dimuat pada sesi tersebut, tabel tidak ditampilkan dan tersedia pilihan mencoba lagi. 3. Periksa **Rata-rata** dan **Ketercapaian**. Klik **Simpan Draft Nilai** jika ingin melanjutkan nanti. 4. Jika isian seluruh rombel sudah valid, pilih **Kirim Nilai ke Wali Kelas**. Periksa status **Sudah dikirim**. Jika ada perubahan setelah kirim, kirim ulang setelah selesai.

**Contoh.** Isi cepat **UH 1** dengan `75` untuk satu rombel. Pindah ke halaman siswa berikutnya dan periksa bahwa UH 1 juga berubah. Isi STS sesuai nilai masing-masing siswa sebelum mengirim.

### Draft yang tersimpan di browser lama

**Keputusan pemilik, 10 Desember 2026:** nilai draft lama di browser adalah data contoh dan boleh dihapus. Saat aplikasi dibuka, aplikasi mencoba menghapus kunci `radister_grade_draft:` di penyimpanan lokal browser dan alamat aplikasi yang sedang digunakan. Pembersihan berlaku pada masing-masing profil browser setelah aplikasi dibuka; profil lain dibersihkan saat aplikasi dibuka di sana. Jika akses penyimpanan gagal, aplikasi menampilkan peringatan. Draft baru di database tidak dihapus; guru tetap menyimpan draft melalui tombol **Simpan Draft Nilai**.

## Untuk Admin

1. Buka **Setor Nilai** dan gunakan filter rombel, status, atau pencarian.
2. Periksa penugasan yang belum mengirim. Gunakan **Ekspor Excel** untuk mengunduh hasil filter.
3. Untuk koreksi nilai akhir, buka **Leger**. [Panduan Leger](11-leger.md)

## Letak kode dan cara menguji

- [Halaman Setor Nilai](../../frontend/src/app/setor-nilai/page.jsx) dan [tabel Admin](../../frontend/src/components/grades/SubmissionTable.jsx) menampilkan dua alur tersebut.
- [API](../../frontend/src/lib/authApi.js), [aturan DKN](../../frontend/src/lib/dknScores.js), dan [modal impor](../../frontend/src/components/import/ImportDknModal.jsx) menangani data yang diisi atau diunggah. [Pembersihan draft lama](../../frontend/src/lib/gradeDraftStorage.js) hanya menyasar kunci browser dengan awalan tersebut.
- Uji draft setelah muat ulang, kirim dengan isian lengkap, edit setelah kirim, lalu kirim ulang. Coba juga saat Leger terkunci. [Kontrol guru](../perilaku-frontend-radister.md#setor-nilai-untuk-guru) · [Kontrol Admin](../perilaku-frontend-radister.md#setor-nilai-untuk-admin) · [Modal Impor DKN](../perilaku-frontend-radister.md#modal-impor-dkn)

**Pemulihan draft dan kirim nilai:** jika hasil belum pasti, gunakan Periksa Status, Ulangi Proses atau Tutup Proses. Pemeriksaan/pengulangan yang berhasil memuat ulang draft server pada halaman yang sama dan menghapus isian lokal dari proses yang dipulihkan. Proses yang dibatalkan sebelum tersimpan menolak kiriman terlambat; proses yang sudah tersimpan tetap berlaku. Jika penugasan dicabut, hasil tidak ditampilkan tetapi pemilik proses dapat menutupnya. Permintaan sementara tersimpan pada profil browser asal; draft yang sudah di server dapat dibaca dari profil/perangkat lain dengan akun dan penugasan yang sah.

Uji MariaDB sintetis dan Chrome terhubung memeriksa respons hilang setelah simpan/kirim, pemulihan pada halaman sama, dua tab, keluar/masuk akun, konflik revisi dari profil lain, penutupan sebelum pengiriman, dan kehilangan penugasan. Pemeriksaan database membuktikan satu setoran untuk satu revisi serta satu perubahan Leger per siswa meskipun pengiriman diulang. Dua profil diuji pada satu komputer; gangguan memakai intersepsi permintaan browser.
