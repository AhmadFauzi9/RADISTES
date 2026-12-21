# Leger

**Penguncian dan koreksi, 21 Desember 2026:** Wali atau Admin menekan **Kunci Leger** setelah memeriksa kelas. Aplikasi menunggu penyimpanan nilai/data pendukung dan pemulihan yang masih tertunda. Backend kemudian memeriksa nilai akhir seluruh siswa aktif untuk setiap mapel aktif di dalam transaksi penguncian. Nilai kosong, `0`, negatif, atau di atas `100` menolak penguncian; pesan menyebut jumlah nilai bermasalah beserta nama, NIS, dan mapel (maksimal 12 rincian, disertai jumlah sisanya). Kelas tanpa siswa atau tanpa mapel aktif juga ditolak. Nilai di bawah KKM tetap boleh dikunci jika lebih dari `0`. Kolom UH tidak wajib seluruhnya terisi; yang diperiksa adalah nilai akhir di Leger.

Jika kelas sudah mempunyai arsip terbit, penguncian ulang otomatis membuat PDF dari sumber terbaru di server dan menerbitkan **versi koreksi terbaru**. Versi sebelumnya tetap tersedia sebagai riwayat. Penguncian pertama pada kelas tanpa arsip tidak menerbitkan PDF otomatis; penerbitan awal tetap melalui Raport → Arsip. Modal proses menahan navigasi selama penguncian dan pembaruan PDF.

Jika pembuatan/penerbitan PDF gagal, status Leger tetap terkunci, tetapi aplikasi tidak menyatakan PDF sudah diperbarui. Pesan kegagalan dan tombol **Coba Perbarui PDF** ditampilkan. Jika kiriman sudah disiapkan, salinan PDF dan ID proses dipertahankan di penyimpanan browser asal agar pengulangan memakai kiriman yang sama; pemulihan juga tersedia pada Raport → Arsip kelas tersebut. Halaman yang sudah ditutup tidak melanjutkan pembuatan PDF di latar belakang. PDF yang sebelumnya telah diunduh ke perangkat pengguna tidak dapat diubah oleh aplikasi.

**Wali tanpa penugasan:** judul, filter, toolbar dan tabel tetap tampil. Tabel kosong menampilkan ikon kotak masuk dan pesan belum ada penugasan wali kelas. Tombol simpan, kunci dan ekspor menjelaskan prasyarat penugasan melalui modal tanpa menjalankan perubahan. Filter kelas/bagian pada portal Wali hanya menunjukkan kelas asuh dan tidak dapat dipakai untuk memilih kelas lain. Guru Mapel tanpa peran Wali tetap tidak mendapat akses Leger.

## Kepastian penyimpanan langsung dan pemulihan

Koreksi nilai langsung dan data pendukung (pengembangan diri, akhlak, absensi, catatan wali) memakai ID proses tetap. Catatan permintaan disimpan di IndexedDB browser asal sebelum perubahan dikirim, terikat akun, kelas, periode, siswa dan bagian yang diubah. Backend menyimpan perubahan serta hasil idempotensi dalam transaksi yang sama. Pengulangan memakai ID dan isi yang sama mengembalikan hasil pertama tanpa menaikkan revisi lagi. Pemeriksaan akun asal, hak kelas, revisi dan kunci Leger tetap berlaku. Backend lama yang belum mendukung alur ini ditolak sebelum perubahan dikirim.

Jika server menolak secara pasti, pesan menyebut alasan penolakan, misalnya revisi sudah berubah atau kelas terkunci. Jika respons terputus, aplikasi mencoba sekali lagi menggunakan ID yang sama. Pembatalan permintaan browser tidak diulang otomatis. Jika kepastian tetap belum didapat, aplikasi menyebut **hasil penyimpanan belum dapat dipastikan**, mempertahankan catatan asal, dan menampilkan panel pemulihan di halaman Leger. Perubahan baru pada siswa/bagian yang masih memiliki catatan pemulihan tidak menimpa kiriman tersebut. Penyimpanan akhir/kunci Leger menunggu penyelesaian catatan yang belum pasti pada kelas itu.

| Tombol panel | Perilaku |
| --- | --- |
| **Periksa hasil** | Membaca hasil proses untuk akun, kelas dan periode asal. Hasil selesai membersihkan catatan lokal dan memuat ulang Leger. HTTP 404 berarti hasil belum tersedia, bukan bukti penyimpanan gagal; catatan tetap ada. |
| **Ulangi simpan** | Mengirim isi dan ID lama. Tombol mengikuti pembatasan edit halaman, termasuk kunci Leger, kesiapan katalog dan penanda Wali aktif bagi Admin. Jika akses atau revisi ditolak saat pemulihan, catatan lama tetap tersedia untuk pemeriksaan/penutupan. |
| **Tutup proses** | Meminta konfirmasi melalui modal, lalu menyelaraskan penutupan dengan transaksi server. Jika sudah tersimpan, hasil tersebut dipertahankan. Jika belum, penanda pembatalan mencegah kiriman dengan ID itu berjalan belakangan. Catatan lokal dibersihkan setelah hasil penutupan pasti. |

Pemulihan permintaan tersedia di profil browser asal, termasuk setelah halaman dimuat ulang. Perangkat lain tetap dapat membaca data yang sudah tersimpan sesuai haknya; pemindahan catatan permintaan ini lintas perangkat tidak ditambahkan. Modal proses bersama tetap melacak rangkaian penyimpanan dan pemulihan.

**Bukti, 20 Desember 2026:** [pemanggil pemulihan](../../frontend/src/lib/ledgerWritePending.mjs), [panel Leger](../../frontend/src/components/grades/LedgerWriteRecovery.jsx), [layanan hasil/penutupan](../../backend/services/ledger_write_operation.go), [data pendukung](../../backend/services/raport_support.go), dan [tes MariaDB](../../backend/services/ledger_write_operation_integration_test.go). Sebanyak 18 tes khusus frontend dan seluruh 324 tes frontend lulus. Uji MariaDB pada database fiktif terpisah lulus untuk replay, revisi, hasil akun Wali/Admin, penutupan, serta dua pengiriman data pendukung bersamaan. Sintaks JSX diperiksa tanpa `pnpm build`. Gangguan jaringan pada browser operasional dan tampilan panel belum diuji langsung.

## Akun asal saat menyimpan

Koreksi nilai, simpan data pendukung, kunci/buka Leger, dan impor DKN membawa ID akun yang membuka halaman. Backend mencocokkannya dengan akun sesi aktif sebelum memproses perubahan. Header akun yang tidak ada atau berbeda ditolak dengan HTTP 409 dan pesan **“Akun sudah berubah. Buka kembali proses dengan akun pemiliknya.”** Contoh: Admin A membuka Leger, kemudian tab lain berganti login menjadi Admin B; kiriman dari halaman lama Admin A tidak diterima sebagai tindakan Admin B. Buka kembali halaman dengan akun yang benar sebelum menyimpan.

Saat memeriksa, melanjutkan atau menghentikan impor DKN, ID akun tetap diambil dari catatan proses asal, bukan diganti mengikuti sesi baru. Penolakan akun berbeda tidak menghapus catatan pemulihan DKN. Hak kelas/periode, revisi, kunci Leger dan aturan impor parsial tetap diperiksa seperti sebelumnya. Frontend dan backend perlu diperbarui bersamaan; halaman lama yang belum mengirim ID akun harus dimuat ulang.

**Bukti dan batas uji, 20 Desember 2026:** [pemanggil API](../../frontend/src/lib/authApi.js), [controller Leger](../../backend/controllers/siswa/leger.go), [kunci](../../backend/controllers/siswa/leger_lock.go), serta [pemulihan DKN](../../frontend/src/lib/dknPendingOperation.mjs). Uji handler menolak akun berbeda/absen sebelum database; uji frontend memeriksa header dan alur lanjut/periksa/hentikan DKN. Pergantian login antar-tab pada browser operasional belum diuji langsung pada perubahan ini.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol                                     | Perilaku                                                                                                                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Nilai Mata Pelajaran** / **Ekskul, Akhlak & Absensi** | Mengganti kelompok kolom yang ditampilkan; perubahan pada sel mengikuti aturan simpan dan kunci masing-masing.                                                                                                                  |
| **Impor DKN Excel**                                     | Admin membuka impor untuk kelas dan mapel. Pilih file lalu **Terapkan ke Leger**; **Unduh Contoh DKN** membuat template dan **Batal** menutup modal.                                                                            |
| **Kunci leger / Buka kunci leger**                      | Mengubah status kunci rombel/periode dan membatasi atau membuka kembali perubahan yang dilindungi.                                                                                                                              |
| **Ekspor leger Excel**                                  | Mengunduh rekap rombel aktif.                                                                                                                                                                                                   |
| **Cetak raport PDF**                                    | Membuka halaman Raport; ikon cetak pada baris membuka pratinjau siswa.                                                                                                                                                          |
| **Simpan leger**                                        | Meminta penyelesaian perubahan nilai yang masih tertunda untuk rombel aktif; pesan berhasil ditampilkan setelah proses tersebut selesai. Data pendukung mengikuti alur penyimpanannya sendiri sebagaimana diterangkan di bawah. |
| Filter kelas, bagian, pencarian, status dan pagination  | Mengatur siswa yang ditampilkan; pilih rombel yang benar sebelum mengubah nilai atau kunci.                                                                                                                                     |

**Cakupan:** Pemeriksaan dan koreksi nilai oleh Admin dan Wali Kelas.

**Keputusan pemilik:** kunci Leger tetap melindungi nilai dan data pendukung raport; identitas dan biodata siswa dapat diperbaiki sesuai hak akses. Perubahan memperbarui salinan identitas terkunci, sedangkan arsip yang telah diterbitkan tetap tersimpan. Pengujian konflik bersamaan dan browser masih tercatat dalam daftar pekerjaan.

**Keputusan pemilik:** siswa tanpa nilai pada seluruh mapel aktif tidak diberi peringkat; nilai nol yang tercatat tetap dihitung. Siswa yang baru memiliki sebagian nilai tetap diperingkat menggunakan aturan total dan rata-rata Leger saat ini. Urutan siswa dengan hasil seri mengikuti urutan data sebelumnya.

**Pembagian tugas:** Wali Kelas menjadi petugas utama untuk memeriksa dan mengunci Leger rombelnya. Admin tetap dapat membantu membuka dan mengunci kembali jika diperlukan, misalnya saat Wali tidak dapat memperbaiki langsung.

**Keputusan pemilik:** untuk seluruh peran dan menu, tampilkan modal proses dan tahan navigasi serta pergantian akun dari dalam aplikasi selama penyimpanan berlangsung. Fitur menyeluruh ini belum tersedia dan dicatat sebagai pekerjaan lanjutan. Perlindungan dari respons sesi lama tetap diperlukan; menutup browser, koneksi terputus, atau perubahan dari perangkat lain tidak dapat dicegah sepenuhnya oleh modal.

**Keputusan pemilik:** data siswa, nilai, atau status setoran yang gagal dimuat harus ditandai tidak tersedia, bukan dianggap kosong atau belum dikirim. Pemuatan tiap rombel juga perlu dipisahkan agar kegagalan satu rombel tidak menghalangi rombel lain; pemisahan ini belum tersedia dan dicatat dalam daftar pekerjaan.

**Pemulihan impor DKN Admin — pola hasil bertahap:** setiap impor memakai ID proses dan isi kiriman tetap. Server menyimpan setiap baris nilai beserta kemajuannya dalam satu transaksi per baris pada MySQL. Jika terjadi gangguan database atau koneksi permintaan terputus, transaksi baris yang belum selesai dibatalkan; hasil baris yang sudah selesai tetap tersimpan. Kesalahan validasi dicatat per baris dan baris berikutnya tetap diproses. Gangguan infrastruktur menghentikan pemrosesan; tidak dianggap sebagai kesalahan data siswa.

| Tombol pemulihan | Perilaku |
| --- | --- |
| **Periksa hasil** | Membaca kemajuan terakhir yang telah tersimpan: jumlah diperbarui, identik dilewati, gagal, dan belum diproses. Rincian memuat baris Excel, NIS dan nama jika siswa ditemukan, mapel, serta alasan kegagalan. Hasil pemeriksaan merupakan keadaan pada saat dibaca; permintaan semula mungkin masih berjalan. |
| **Lanjutkan impor** | Mengirim isi dan ID semula. Server melanjutkan dari baris yang belum diproses, tanpa menerapkan ulang baris yang sudah selesai, termasuk jika nilai baris tersebut kemudian dikoreksi Admin B. Baris gagal yang sudah diperiksa tidak dicoba lagi dengan ID ini; perbaiki file dan mulai kiriman baru untuk memeriksanya kembali. |
| **Hentikan impor** | Menunggu transaksi baris yang sedang berjalan mencapai hasil pasti, lalu menandai proses berhenti. Nilai dan kegagalan yang sudah tercatat dipertahankan; sisa baris ditampilkan sebagai belum diproses. Kiriman terlambat dengan ID tersebut tidak dapat melanjutkan perubahan. Jika proses sudah selesai sebelum penghentian diterima server, hasil selesai yang dikembalikan. |

Permintaan sementara tersimpan di IndexedDB per akun pada profil browser asal. Tab lain pada profil tersebut ikut menerima pembaruan; setelah keluar lalu masuk lagi dengan akun yang sama, proses dapat dibuka kembali. Data pemulihan tidak tersedia otomatis pada profil/perangkat lain. Catatan sementara tidak dihapus selama masih ada baris menunggu atau hasil belum pasti, termasuk jika hak akses berubah di tengah proses. Impor Guru Mapel tetap masuk ke draft dan mengikuti pemulihan draft pada menu Setor Nilai.

**Keputusan pemilik — pemulihan impor DKN disetujui:** pertahankan alur tersebut. Sebelum mengirim, simpan akun pemilik, kelas, periode, isi nilai dan ID proses pada penyimpanan sementara profil browser asal. Jika penyimpanan sementara gagal, impor tidak dikirim. Pengguna lain yang mengakses profil browser itu dapat mengakses catatan sementara. Setelah hasil pasti, catatan sementara dihapus; nilai dan hasil proses di MySQL tetap berlaku. Penutupan memeriksa hasil dan bukan tindakan mengembalikan nilai ke keadaan sebelum impor.

**Contoh:** Admin A mengimpor 100 baris Matematika 7A. Pemeriksaan setelah gangguan menunjukkan 60 baris tersimpan dan 40 baris belum diproses. **Lanjutkan impor** mengerjakan 40 baris tersebut; **Hentikan impor** mempertahankan 60 baris dan menghentikan sisanya. Aplikasi tidak menganggap baris yang sedang diproses berhasil sebelum ada bukti penyimpanan dari server. Jika server belum dapat dihubungi, hasil tetap belum pasti dan catatan pemulihan dipertahankan. Sisa uji browser operasional serta antar-tab dicatat sebagai **TL-06** pada [catatan tindak lanjut](../../DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md#catatan-tindak-lanjut--keputusan-sudah-disetujui), untuk dibahas setelah seluruh keputusan ditinjau.

**Bukti perubahan 16 Desember 2026:** `backend/services/dkn_progress_integration_test.go` menguji database MariaDB kosong khusus `_test_dev` dengan data fiktif: gangguan database pada baris kedua, progres baris pertama tetap ada, pemeriksaan NIS/nama/baris, lanjut dengan ID sama, perlindungan koreksi Admin lain, kegagalan validasi, penghentian dan kiriman terlambat, dua pelanjutan bersamaan, serta pembatalan konteks permintaan di tengah transaksi baris. `frontend/tests/dkn-progress-recovery.test.mjs` menguji keputusan pemulihan dengan penyimpanan dan API tiruan: pemeriksaan sebagian mempertahankan catatan, pelanjutan memakai kiriman semula, galat hak akses tidak menghapus catatan, serta hasil penghentian membersihkan catatan setelah pasti. Pengujian ini tidak menyatakan tampilan browser atau pemutusan jaringan fisik sudah diuji untuk perubahan baru ini.

**Hasil uji perubahan tersebut:** `go test ./services ./controllers/siswa -count=1 -timeout 120s` lulus dengan `RADISTER_DKN_PROGRESS_TEST_DSN` menunjuk database uji kosong yang dibuat khusus untuk pengujian ini; 19 pengujian frontend terkait DKN/pemulihan/impor parsial lulus. Pemeriksaan sintaks JSX modal menggunakan SWC juga lulus. Data sekolah tidak digunakan; sisa pengujian browser tetap pada TL-06.

Uji MariaDB sintetis dan Chrome terhubung ke Next.js serta Go memeriksa respons hilang setelah commit, muat ulang, pengulangan ID yang sama, sinkronisasi dua tab, gangguan sebelum permintaan diterima, penutupan, impor normal setelah penutupan dan pemeriksaan hasil tersimpan. Pemeriksaan database membuktikan pengulangan tidak menambah revisi lagi. Gangguan browser disimulasikan melalui intersepsi permintaan; pengujian ini tidak mencakup seluruh gangguan jaringan fisik.

**Keputusan pemilik:** data contoh dari frontend tidak digunakan sebagai data siswa. Data pendukung yang belum diisi tetap kosong pada Leger, pratinjau, cetak, dan arsip. Nilai nol yang sudah tersimpan pada server tetap ditampilkan sebagai nol karena asalnya tidak dapat dipastikan.

**Keputusan pemilik:** rencanakan tanda saat Wali Kelas aktif dan peringatan bagi Admin yang akan mengubah data kelasnya. Admin tetap dapat melanjutkan dan pemeriksaan konflik tetap diperlukan. Fitur ini belum tersedia; pelaksanaannya dicatat di daftar pekerjaan. Sementara itu, jika perubahan data pendukung ditolak karena konflik, catat isian sebelum memuat ulang dan periksa data terbaru sebelum memasukkannya kembali.

**Batas:** Katalog mapel aktif, pengaturan, dan tanda tangan raport dibaca dari server; perhitungan total, rata-rata, serta peringkat masih menggunakan frontend. Lakukan uji sekolah pada data salinan sebelum pemakaian resmi.

Impor DKN Admin mengubah Leger secara langsung setelah pemeriksaan siswa; berbeda dari impor guru yang masuk ke draft. Baris bernilai tidak valid atau identitas yang tidak cocok/ganda dilaporkan tanpa menghentikan baris valid lainnya. Leger terkunci menolak perubahan nilai.

**Pembaruan impor, 14 Desember 2026:** mengikuti permintaan penyamaan pemeriksaan impor, DKN Admin memproses baris valid dan melaporkan baris bermasalah dengan nomor baris, NIS dan alasan. Bila NIS kosong, nama yang unik dapat digunakan; nama tidak ditemukan atau ambigu ditolak. Baris siswa/mapel yang sama dengan nilai berbeda ditolak. Perbaiki dan pilih ulang file; nilai identik dilewati. Pemeriksaan identitas draft Guru Mapel tetap berlaku. Lihat [pemeriksaan impor](../pemeriksaan-impor.md).

**Keputusan pemilik, 10 Desember 2026:** baris dengan nilai tidak valid dilaporkan bersama alasannya, sementara baris yang valid tetap dapat diproses. Perbaiki dan unggah ulang file untuk memasukkan baris yang gagal.

Jika daftar siswa dan nilai gagal dimuat, tabel menampilkan pesan kegagalan. Periksa koneksi dan muat ulang; pesan ini bukan bukti bahwa siswa di rombel tersebut kosong.

Jika akun berganti saat penyimpanan masih berjalan, hasil respons sesi lama tidak diterapkan ke tampilan sesi baru. Permintaan yang sudah diterima server mungkin tetap tersimpan; muat dan periksa data server sebelum melanjutkan koreksi.

Jika DKN memuat kolom UH 1–5 dan NILAI STS, nilai raport dihitung ulang dari STS dan UH yang terisi. Impor Admin menyimpan hasil rata-rata di Leger, bukan rincian nilai UH dan STS sebagai draft guru.

Saat impor sedang diproses, tunggu respons sebelum menutup modal atau mengirim ulang. Jika hasil impor dinyatakan belum pasti, tutup modal, muat ulang halaman dan periksa nilai pada Leger sebelum mencoba lagi; server mungkin sudah menyimpan perubahan.

**Status.** Nilai, data pendukung, dan kunci periode/rombel disimpan di Go/MySQL. Koreksi serta impor nilai diperiksa terhadap keanggotaan dan kunci server.

Setiap nilai memiliki revisi. Jika nilai telah diubah dari sesi lain atau diperbarui oleh setoran guru, koreksi dengan revisi lama ditolak; muat ulang data dan periksa kembali sebelum menyimpan. Pada impor, penolakan berlaku pada baris terkait dan dilaporkan; baris valid lainnya diproses. Nilai yang sudah identik dilewati tanpa menaikkan revisi.

**Batas perubahan:** penyamaan impor pada 14 Desember 2026 mengganti penolakan seluruh kiriman impor menjadi hasil per baris. Koreksi manual tetap memeriksa revisi. Pengguna memuat ulang dan memeriksa nilai terbaru sebelum mencoba kembali.

**Keputusan pemilik:** sebelum menyatakan simpan selesai atau mengunci Leger, aplikasi menunggu perubahan rombel yang masih diproses, termasuk perubahan yang masuk selama menunggu. Jika ada penyimpanan gagal, simpan tidak dinyatakan selesai dan penguncian tidak dilanjutkan; periksa serta selesaikan perubahan yang gagal sebelum mencoba lagi.

Simpan dan kunci menunggu perubahan nilai serta data pendukung yang sedang dikirim pada kelas tersebut, termasuk perubahan yang masuk selama proses menunggu. Jika ada perubahan yang gagal, aplikasi tidak menyatakan penyimpanan selesai atau melanjutkan penguncian; periksa pesan dan perbaiki perubahan tersebut.

Jika katalog mata pelajaran yang pernah dimuat belum dapat dipastikan terbaru, Leger tetap dapat dilihat dengan peringatan. Pengubahan nilai dan data pendukung, impor, simpan, penguncian atau pembukaan kunci, dan ekspor ditahan sampai katalog diperiksa dan dimuat ulang. Pratinjau Raport tetap dapat dilihat, tetapi pencetakannya ditahan.

Jika data pendukung ditolak karena telah diubah dari sesi lain, isian yang gagal masih terlihat pada halaman tersebut tetapi belum tersimpan. Catat atau salin isian yang diperlukan di tempat yang aman sebelum memuat ulang, karena isian lokal hilang saat halaman dimuat ulang. Sesudahnya, periksa data terbaru dan masukkan kembali perubahan yang sesuai; jangan menganggap isian lokal sebagai data server.

**Bukti kode:** [Layanan penilaian](../../backend/services/penilaian.go), [data pendukung](../../backend/services/raport_support.go), dan [kunci](../../backend/services/leger_lock.go) menyimpan perubahan dengan transaksi. AppContext membaca hasilnya dan menghitung statistik di frontend.

1. Buka **Leger**. Admin memilih **Kelas** dan **Bagian**. Wali Kelas melihat rombel asuhnya.
2. Cari siswa atau gunakan **Status Nilai**. Untuk koreksi, ketik angka pada sel mapel, lalu tekan Enter atau pindah fokus. Jika kelas terkunci, pilih **Buka kunci leger** dahulu.
3. Pilih **Ekskul, Akhlak & Absensi** untuk mengisi data pendukung dan catatan. Admin juga dapat memakai **Impor DKN Excel** untuk memasukkan nilai ke Leger.
4. Setelah diperiksa, pilih **Kunci leger**. Gunakan **Ekspor leger Excel** jika membutuhkan rekap seluruh siswa pada rombel aktif. Ikon printer di baris siswa membuka pratinjau raport.

Akhlak yang belum dipilih ditampilkan sebagai **Belum diisi**. Absensi kosong berarti belum diisi; masukkan `0` secara sengaja jika tidak ada hari tidak hadir. Data lama yang telah tersimpan sebagai nol perlu diperiksa karena sistem tidak dapat mengetahui apakah nol tersebut berasal dari isian atau nilai bawaan versi sebelumnya.

Ekspor Leger yang baru mengizinkan pemformatan sel pada lembar yang diproteksi; sel nilai tetap terbuka, sedangkan identitas dan rumus jumlah terkunci. Tempel hanya pada rentang nilai siswa yang tersedia; jika penempelan biasa ditolak oleh program spreadsheet, gunakan **Tempel Khusus → Nilai**.

**Contoh.** Pada Matematika dengan KKM 70, gunakan filter remidi untuk menemukan siswa yang nilainya di bawah KKM. Koreksi nilai pada sel siswa setelah hasilnya disetujui sekolah. Filter tersebut memeriksa KKM tiap mapel, meskipun label pada layar menyebut 70.

Frontend menghitung total, rata-rata, kelengkapan, dan peringkat dari mapel aktif. [Halaman Leger](../../frontend/src/app/leger/page.jsx) · [AppContext](../../frontend/src/context/AppContext.jsx) · [Ekspor Excel](../../frontend/src/lib/legerExcel.js)

Siswa yang belum memiliki nilai pada mapel aktif tidak diberi peringkat dan tidak masuk daftar sepuluh besar; nilai nol yang tercatat tetap dihitung. Siswa dengan nilai sebagian tetap diperingkat menggunakan aturan total dan rata-rata saat ini, sehingga peringkat dapat berubah ketika nilai lain diisi. Jika total dan rata-rata sama, urutannya mengikuti urutan data. **Peringkat 10 Besar Kelas** kini berada di menu **Nilai Terbaik**, bersama kartu tiga siswa teratas, bukan di bawah tabel Leger. Petunjuk Wali Kelas tetap berada pada Leger.

**Cek hasil.** Uji nilai 0, sel kosong, desimal, dan nilai seri. Gunakan Leger terkunci untuk memeriksa bahwa edit dan setoran tertolak. Periksa hasil koreksi dari sesi Wali Kelas setelah Admin menyimpan. [Rincian kontrol](../perilaku-frontend-radister.md#leger)

**Wali aktif:** ketika sesi Wali mengirim heartbeat dalam 90 detik terakhir, Leger Admin menjadi hanya baca tanpa tombol untuk melewati penahanan. Edit nilai/data pendukung, impor DKN, simpan dan buka/tutup kunci ditahan selama Wali aktif; ekspor dan pratinjau tetap tersedia. Ketika status belum selesai diperiksa atau gagal dimuat, perubahan juga ditahan. Status diperiksa sekitar setiap 30 detik; setelah Wali logout atau heartbeat kedaluwarsa, perubahan tersedia kembali sesudah pemeriksaan berhasil. Ini penahanan antarmuka berdasarkan status kehadiran, bukan kunci transaksi server dan bukan bukti Wali sedang mengedit. Atas permintaan pemilik 14 Desember 2026, tombol Saya mengerti, lanjutkan dihapus. Uji browser dummy memeriksa aktif, tidak aktif dan kegagalan pemuatan.
