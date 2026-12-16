# Guru Mapel

**Satu tombol Hapus per guru.** Tombol tempat sampah pada baris guru membuka modal dua pilihan. **Hapus penugasan saja** (pilihan awal) mengakhiri penugasan mapel guru pada periode aktif, termasuk yang tersembunyi filter; guru, akun, tugas wali dan riwayat nilai tetap ada. **Nonaktifkan akun dan akhiri penugasannya** mencabut akses login, menghapus sesi aktif dan mengakhiri penugasan mapel aktif, tetapi mempertahankan identitas, kontak, nilai, arsip, pengaturan raport dan relasi penggabungan. Guru tidak lagi muncul pada daftar guru aktif. Pilihan kedua disimpan dalam satu transaksi dan tidak ditolak hanya karena ada riwayat akademik.

Pilih opsi lalu tekan tombol hapus sesuai opsi tersebut; **Batal** menutup tanpa perubahan. Backend lama yang belum mendukung penghapusan gabungan ditolak oleh pemeriksaan kapabilitas; jalankan ulang backend terbaru. Pilihan/cakupan diikat pada identitas operasi idempoten sehingga pengulangan menggunakan tindakan yang sama. Tombol **Hapus Terpilih** pada toolbar membuka modal dua pilihan yang sama untuk guru yang dicentang. Tidak ada tombol hapus penugasan terpisah pada toolbar. Untuk beberapa guru, penghapusan guru/akun dilakukan dalam transaksi per guru: guru yang gagal tetap dipilih, sedangkan yang berhasil tidak dibatalkan oleh kegagalan guru lain. Jika hasil belum pasti, guru berikutnya tidak diproses.

**Hapus melalui toolbar.** Centang satu atau beberapa guru, tekan **Hapus Terpilih**, lalu pilih **Hapus penugasan saja** atau **Nonaktifkan akun dan akhiri penugasannya**. Pilihan awal hanya mengakhiri penugasan mapel pada periode aktif, termasuk yang tersembunyi filter; guru, akun, tugas wali dan riwayat dipertahankan. Pilihan kedua mencabut login dan mengakhiri penugasan mapel aktif, tetapi identitas serta riwayat dipertahankan. Untuk mengakhiri kelas/mapel tertentu saja, gunakan checkbox dan hapus pada **Detail Penugasan**. **Batal** menutup tanpa perubahan.

**Catatan penghapusan akun:** pilihan **Nonaktifkan akun dan akhiri penugasannya** mewajibkan catatan, maksimal 1.000 karakter, pada modal konfirmasi. Catatan kosong atau hanya spasi ditolak oleh frontend dan backend. Untuk beberapa guru terpilih, satu catatan berlaku bagi setiap guru yang berhasil diproses. Catatan disimpan bersama perubahan akun dalam transaksi dan terikat pada identitas proses untuk pengulangan yang aman. **Hapus penugasan saja** tidak meminta catatan akun.

Pada **Guru Nonaktif**, kolom **Catatan** menampilkan alasan terakhir yang tersimpan, termasuk baris baru. Data lama tanpa catatan ditampilkan sebagai **Belum ada catatan**; sistem tidak mengarang alasan. Catatan tetap tersimpan ketika akun diaktifkan kembali; penonaktifan berikutnya menyimpan alasan baru. Superadmin juga wajib mengisi catatan saat **Hapus Permanen** akun login. Setelah akun login dihapus, catatan terakhir tetap disimpan pada identitas guru yang dipertahankan untuk riwayat, sedangkan barisnya tidak lagi tampil dalam Guru Nonaktif. Jika backend belum mendukung catatan, perubahan akun ditahan dengan pesan untuk menjalankan ulang backend terbaru.

Tombol hapus penugasan nonaktif jika tidak ada penugasan pada guru terpilih atau data/proses belum pasti. Status Wali diperiksa dan perubahan daftar/periode selama konfirmasi menahan tindakan. Penghapusan memakai proses idempoten per ID penugasan; hasil gagal/belum pasti tetap dapat diperiksa melalui panel pemulihan. Jika seluruh penghapusan toolbar berhasil pasti, catatan proses ditutup dan pilihan guru dibersihkan. Penugasan pada periode lain tetap tersedia.

**Pemeriksaan sebelum impor penugasan.** Template resmi menggunakan satu sheet bernama **Penugasan**. Modal langsung membaca sheet penugasan utama yang dikenali dari berkas; tidak ada lagi pilihan atau konfirmasi antar-sheet. Sheet pendukung seperti Riwayat Verifikasi dan Referensi tidak dikirim ke backend.

Kelas pada sheet Penugasan dibandingkan dengan Master Kelas. Modal menyebut kelas yang belum terdaftar dan menyediakan tautan **Buka Master Kelas di tab baru**. Kelas tidak dibuat otomatis. Pada lembar yang dipilih, kelas tidak tersedia, mapel tidak aktif/tidak dikenal, kode/nama guru tidak konsisten dan penugasan kelas–mapel yang diberikan ke kode guru berbeda dilaporkan pada baris terkait. Baris valid tetap diproses. Daftar masalah menyebut lembar, baris, kode guru, nama, kelas/mapel dan alasan; tidak menampilkan seluruh baris valid sebagai pratinjau. Setelah master diperbarui dan sumber dimuat ulang, masalah kelas dihitung kembali. Backend tetap memeriksa master aktual di dalam transaksi saat simpan.

Nama guru yang berulang dengan kode kurikulum sama dan identitas nama yang sesuai merupakan **satu guru dengan beberapa penugasan kelas/mapel**. Baris kelas–mapel yang identik pada guru yang sama dihitung sekali; kode sama dengan nama berbeda atau nama sama dengan kode berbeda ditahan untuk diperiksa. Setelah berhasil, pesan menyebut jumlah guru dan penugasan yang diproses, beserta jumlah penugasan yang sudah tersedia dan baris gagal. Kode tetap menjadi identitas utama, bukan sekadar kesamaan nama.

**Identitas guru sesudah impor.** Kode kurikulum didahulukan untuk mencocokkan guru. Perbedaan tanda koma sebelum gelar tidak lagi membentuk identitas nama berbeda. Singkatan nama dan ejaan berbeda tidak digabung otomatis: Admin/pemilik harus memastikan orangnya sama serta memilih akun yang dipertahankan. Penggabungan pemeliharaan yang telah disetujui mempertahankan ID penugasan/akun tujuan, memindahkan hubungan wali, kontak dan pengaturan yang tidak berkonflik, lalu menonaktifkan akun sumber dan mengarsipkan identitasnya. Identitas sumber tidak lagi muncul pada daftar guru aktif; nama lamanya tetap dapat dicocokkan ke identitas tujuan yang telah disetujui. Riwayat yang menunjuk akun sumber tetap tersimpan. Penggabungan ditahan jika sumber memiliki riwayat penugasan mapel, jumlah penugasan berubah, atau metadata bertabrakan; cadangan wajib berhasil sebelum perubahan.

**Kode mapel seragam.** Guru Mapel dan Leger membaca kode dari Master Mata Pelajaran yang sama. Mapel bawaan `seni` diperbaiki dari **SBP — Seni Budaya / Prakarya** menjadi **SBK — Seni Budaya Keterampilan** tanpa mengganti ID, nilai atau penugasannya. Migrasi hanya menyentuh konfigurasi bawaan tersebut, serta tidak menimpa mapel khusus lain yang sudah menggunakan kode SBK. Impor masih menerima SBP dari template lama sebagai alias SBK bila tidak ada kode SBP eksplisit pada master. Kode eksplisit master tetap didahulukan. Template baru mengikuti singkatan master terkini. Jalankan ulang backend dan muat ulang aplikasi setelah pembaruan.

**Batas impor:** satu kiriman menerima maksimal **1.000 penugasan**. Jika hasil pembacaan melebihi batas, tombol impor menampilkan modal yang menyebut jumlah penugasan dan meminta Admin membagi file sebelum mencoba lagi. Backend tetap memeriksa batas yang sama. Ukuran permintaan JSON dibatasi 1 MiB untuk menampung kiriman tersebut. Pemeriksaan master kelas/mapel, identitas guru dan penugasan ganda tetap berlaku; setiap baris valid disimpan melalui transaksi tersendiri dengan identitas proses untuk pengulangan aman. Setelah memperbarui kode backend, jalankan ulang Go sebelum mencoba impor lagi.

Jika katalog mata pelajaran yang pernah dimuat menjadi belum pasti, daftar dan detail guru tetap dapat dilihat dengan peringatan. Perubahan guru atau penugasan, impor, dan ekspor yang memakai katalog ditahan sampai katalog berhasil diperiksa dan dimuat ulang. Jika dialog penugasan sedang terbuka, dialog juga menampilkan peringatan dan menahan penyimpanan.

**Cakupan:** Admin mengelola penugasan mengajar per guru, mata pelajaran, rombel, tahun ajaran, dan semester STS.

**Sumber data:** Identitas guru dan akun login menggunakan tabel MySQL yang sama dengan Wali Kelas. Penugasan mapel disimpan di `penugasan_guru_mapel`, terhubung ke guru, rombel, dan periode. Daftar menampilkan guru yang sudah ada, termasuk wali yang belum mempunyai penugasan mapel. Data contoh dan penugasan lama yang tersimpan di browser tidak digunakan atau diimpor otomatis.

**Batas:** Katalog mata pelajaran bersama disimpan di server. Penugasan baru diperiksa terhadap mapel aktif; penugasan dan nilai lama tidak dihapus saat mapel dinonaktifkan. Pengujian lintas sesi menyeluruh masih diperlukan.

Satu mata pelajaran pada rombel dan periode yang sama hanya dapat ditugaskan kepada satu guru aktif. Penugasan pada rombel atau periode lain tetap diperbolehkan. Jika data lama mengandung penugasan ganda, Admin dapat mengakhiri penugasan yang tidak digunakan. Penugasan yang diakhiri tidak lagi memberi akses atau menerima setoran, sementara draft, riwayat setoran, dan nilai Leger tetap tersimpan. Guru pengganti dapat ditugaskan; nilai di Leger tetap ada sampai dikoreksi atau dikirim ulang oleh guru pengganti.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol | Perilaku untuk Admin |
| --- | --- |
| Kotak pilih guru / kepala tabel | Memilih satu guru atau seluruh guru pada halaman saat ini. Pilihan dapat tetap ada saat filter atau halaman berubah. |
| **Tambah Guru** | Membuka formulir kode dan nama; **Simpan Guru** membuat atau mengaitkan identitas dan akun sesuai pemeriksaan server. |
| **Tambah Penugasan Guru** | Membuka pilihan guru, mapel dan rombel. **Simpan Penugasan** mengirim penugasan baru. |
| **Edit Terpilih** | Membuka tabel kode, nama dan penugasan setiap guru yang dipilih. Ubah kode atau nama, tambah atau hapus pasangan kelas–mapel, lalu pilih **Simpan Perubahan**. **Batal** menutup tanpa mengirim. |
| **Impor Penugasan Excel** | Membuka impor; **Unduh Template Excel** membuat template satu sheet **Penugasan** dan **Impor Penugasan** mengirim hanya baris dari sheet tersebut. Membatalkan atau menutup modal mengosongkan file, ringkasan, dan kesalahan sebelum modal dibuka lagi. |
| **Unduh Excel** | Membuka pilihan ekspor dengan **Sertakan username dan password** tercentang secara bawaan; Admin dapat menghapus centangnya. Ekspor menggunakan guru terpilih jika ada, atau semua guru sesuai filter jika tidak ada pilihan. Kredensial dibaca ulang dari server saat ekspor. Sandi yang tidak tersedia diberi keterangan untuk reset; kegagalan membaca akun membatalkan ekspor yang menyertakan kredensial. |
| **Hapus Terpilih** | Membuka modal dua pilihan untuk guru yang dicentang: akhiri penugasan mapel periode aktif, atau nonaktifkan akses akun dan akhiri penugasan aktif dengan identitas serta riwayat tetap disimpan. Guru yang gagal tetap terpilih; hasil belum pasti menghentikan kiriman berikutnya. |
| **Detail Penugasan** | Menampilkan seluruh penugasan guru. Di dalamnya, kotak pilih dan tombol hapus dapat mengakhiri satu atau beberapa penugasan; **Tutup** menutup detail. Penghapusan penugasan berbeda dari penghapusan guru dan akunnya. |
| **Edit Penugasan** | Membuka formulir untuk mengubah nama, kode kurikulum, dan penugasan guru pada mapel yang dipilih; **Simpan Perubahan** mengirim identitas dan penugasan dalam satu transaksi. Kode yang sudah dipakai guru lain ditolak; nama akun guru/wali yang sama ikut disinkronkan. |
| **Hapus** pada baris guru | Membuka modal dua pilihan yang sama, terbatas pada guru tersebut. |
| **Guru Nonaktif** | Membuka daftar akun guru dengan akses login nonaktif. **Aktifkan Kembali** mempertahankan username dan otomatis membuat sandi baru enam karakter; sandi tersedia melalui ikon mata di Guru Mapel. Penugasan mapel lama tetap berakhir. **Hapus Permanen** meminta konfirmasi untuk menghapus akun login dan sesi, sementara identitas guru serta riwayat akademik tetap tersimpan. |
| Ikon mata / kunci pada kolom password | Mata menampilkan atau menyembunyikan sandi yang tersedia; kunci meminta konfirmasi untuk membuat sandi baru. |

Edit terpilih menyimpan setiap guru dalam transaksi tersendiri pada tahun ajaran dan semester aktif. Identitas guru dipakai bersama Wali Kelas, sehingga perubahan nama atau kode berlaku pada data guru bersama; username dan sandi tidak diubah. Penugasan yang dilepas diakhiri dan riwayat nilainya dipertahankan. Kode ganda, kelas atau mapel tidak valid, dan penugasan mapel yang sudah dipegang guru lain ditolak. Server membandingkan identitas dan daftar penugasan asal dengan data terkini; jika berubah, muat ulang dan buka kembali formulir. Jika sebagian guru berhasil, sisanya tetap terpilih; periksa pesan dan buka kembali formulir dari daftar terbaru. Jika hasil belum pasti, muat ulang dan periksa sebelum mengulang. Tombol baru ini belum diuji secara interaktif di browser.

Detail penugasan menandai kelas dengan **Wali aktif** ketika sesi Wali terdeteksi aktif. Sebelum perubahan penugasan pada kelas terdampak, Admin diperingatkan jika Wali kelas tersebut terdeteksi aktif dan dapat membatalkan atau melanjutkan. Jika status tidak tersedia, aplikasi menyampaikan keadaan tersebut. Alur ini menunggu pengujian pemilik sesuai panduan di root proyek.

## Alur Wali Kelas ke Guru Mapel

Identitas dan akun guru dipakai bersama oleh kedua menu. Penugasan wali menentukan kelas asuh pada periode STS. Penugasan Guru Mapel menentukan mata pelajaran dan rombel yang diajar pada periode tersebut. Satu guru bisa memiliki keduanya dengan akun yang sama.

1. **Impor Wali Kelas.** Pilih periode STS lalu impor penugasan wali. Impor tetap bisa dilakukan tanpa kode kurikulum. Saat identitas baru dibuat dari impor wali, kolom **Kode** di Guru Mapel masih kosong dan jumlah penugasan mapelnya bisa **0**.
2. **Impor kode dan penugasan sekaligus.** Salin daftar kurikulum ke sheet **Penugasan**, satu baris per kelas dan mapel yang diajar. Isi kode kurikulum serta nama guru pada setiap baris. Di **Guru Mapel → Impor Penugasan Excel**, unggah file. Jika satu identitas yang cocok ditemukan, sistem melengkapi kode pada guru tersebut, memakai akun yang sama, dan menyimpan penugasan. Jika beberapa identitas cocok atau nama berbeda, periksa sebelum melanjutkan. Nama yang tidak cocok dapat menghasilkan guru baru. Satu kiriman dibatasi 1.000 penugasan.
3. **Periksa hasilnya.** Cek kode, username, dan **Detail Penugasan** pada Guru Mapel. Cek kelas asuh di Wali Kelas. Rombel mengajar boleh berbeda dari kelas asuh.

**Contoh.** Siti Rahma diimpor sebagai wali 7A tanpa kode. Dalam file penugasan, masukkan dua baris Matematika untuk 7A dan 7B, keduanya memakai kode `35` dan nama Siti Rahma. Setelah impor, periksa satu baris guru dengan kode `35`, dua penugasan mapel, dan kelas asuh 7A.

**Jika daftar hanya berisi nama dan kode.** Untuk guru yang sudah terdaftar, centang baris di Guru Mapel dan buka **Edit Terpilih**. Nama guru sudah terisi. Lengkapi kode di tabel lalu simpan. Untuk koreksi satu guru dengan 0 penugasan, **Edit Penugasan** menampilkan nama dan kode. Simpan memperbarui identitas bersama serta nama akun melalui layanan edit guru. Setelah kode tersimpan, **Tambah Penugasan Guru** tersedia untuk membuat penugasan pertama.

**Pencocokan variasi nama.** Frontend dan backend mengabaikan gelar akademik yang dikenali dan awalan H./H/Haji. Awalan M., Moh., Muh., Moch., Muhammad, Mohammad, dan Mohamad memakai bentuk pembanding yang sama jika diikuti kata nama. Nama asli tetap tersimpan untuk ditampilkan. Dengan aturan ini H. Waras cocok dengan WARAS dan M. Harun Al Rosyid cocok dengan MOH. HARUN AL ROSYID. Kode kurikulum tetap diperiksa lebih dahulu. Jika ada beberapa identitas cocok, Admin memilih guru yang benar. Akun ganda yang sudah terlanjur terbentuk perlu diperiksa sebelum penggabungan.

**Usulan jika daftar kode sering diterima terpisah.** Sediakan impor khusus kode dari Excel dengan kolom **Nama Guru** dan **Kode Kurikulum**. Gunakan identitas yang sudah terdaftar dan tampilkan hanya baris yang perlu diperiksa, seperti nama ganda, nama yang tidak ditemukan, atau kode berbenturan. Impor kode saja belum tersedia.

## Tambah dan edit penugasan

1. Masuk sebagai Admin, pilih tahun ajaran aktif dan semester, lalu buka **Data Master → Guru Mapel**. Jika guru belum ada atau belum memiliki kode kurikulum, tekan tombol **Tambah Guru Mapel**, isi kode dan nama lengkap, lalu simpan. Guru baru mendapat akun; guru yang namanya cocok secara unik memakai identitas dan akun yang sudah ada. Bila ada beberapa nama yang cocok, pilih guru yang benar saat diminta.
2. Klik **Tambah Penugasan Guru**. Pilih kode atau nama guru yang sudah tercatat; pilihan lain terisi otomatis. Pilih mapel aktif. Rombel yang sudah ditugaskan otomatis tercentang dan tidak dapat dilepas pada formulir tambah; centang rombel baru lalu simpan. Guru yang belum memiliki kode kurikulum belum dapat dipilih pada formulir ini.
3. Tabel menampilkan satu baris per guru. Gunakan tombol **Edit Penugasan** pada baris guru untuk memilih mapel yang sudah ditugaskan dan mengubah rombelnya. Gunakan **Detail Penugasan** untuk melihat seluruh kelas dan mapel, serta menghapus satu atau beberapa penugasan. Penghapusan terpilih diproses satu per satu; jika ada yang gagal, yang gagal tetap terpilih untuk diperiksa.

4. Sistem memakai kembali identitas dan akun guru yang cocok. Nama wali kelas mengikuti data Wali Kelas. Jika beberapa guru memiliki nama yang cocok, pilih guru yang benar saat diminta; periksa identitas sebelum melanjutkan.

Jika kode kurikulum sudah terpasang, kode tersebut menunjuk guru yang terdaftar. Pada impor, perbedaan nama yang bukan sekadar variasi gelar yang dikenali ditampilkan untuk diperiksa Admin; jika dilanjutkan, penugasan memakai nama dan akun guru yang terdaftar. Untuk kode yang belum terpasang, pencocokan nama mengabaikan kapitalisasi dan spasi serta gelar tertentu setelah koma, misalnya `Kumalasari, S.Pd` dan `Kumalasari, S.Pd., Gr.`. Pencocokan nama saja tidak menjamin dua orang bernama sama adalah orang yang sama.

Jika respons penghapusan terpilih terputus, kedaluwarsa, atau server memberi galat 5xx, hasil satu penghapusan dianggap belum pasti dan baris berikutnya tidak dikirim. Tutup detail, muat ulang dan periksa penugasan sebelum mencoba lagi; permintaan lama mungkin masih diproses. Penahanan perubahan hanya berlaku pada halaman saat itu, bukan lintas tab atau perangkat.

**Keputusan pemilik:** sediakan status per penugasan dan pengulangan aman agar proses penghapusan terpilih dapat dilanjutkan tanpa mengulang tindakan yang sudah berhasil. Fitur ini belum tersedia; sampai dibuat dan diuji, ikuti pemeriksaan manual di atas.

Perubahan guru dan penugasan satuan juga menampilkan hasil belum pasti jika respons terputus, kedaluwarsa, atau server memberi galat 5xx. Tutup formulir, muat ulang, dan periksa data sebelum mengulangi; permintaan sebelumnya dapat saja sudah tersimpan atau masih diproses.

**Keputusan pemilik:** sediakan pemeriksaan status dan pengulangan aman dengan identitas proses yang sama untuk perubahan guru dan penugasan satuan. Fitur ini belum tersedia; sampai dibuat dan diuji, ikuti pemeriksaan manual di atas.

Saat penambahan atau penghapusan guru maupun penyimpanan atau penghapusan penugasan sedang diproses, perubahan guru dan penugasan lain pada halaman menunggu sampai operasi selesai. Penahanan ini tidak berlaku untuk reset sandi, tab lain, atau perangkat lain.

**Keputusan pemilik:** pertahankan penantian proses perubahan guru atau penugasan sebelumnya sebelum memulai perubahan berikutnya pada halaman yang sama. Modal loading untuk seluruh peran dan menu dicatat terpisah sebagai pekerjaan yang belum selesai.

Setelah perubahan, daftar guru dan penugasan dimuat ulang. Tombol perubahan ditahan selama pemuatan atau jika daftar gagal dimuat; periksa koneksi dan muat ulang halaman jika muncul pesan gagal. Data yang masih terlihat selama pemuatan mungkin belum terbaru.

**Keputusan pemilik:** pertahankan penahanan perubahan guru dan penugasan selama daftar dimuat atau gagal dimuat, termasuk setelah penyimpanan berhasil. Daftar lama dapat tetap terlihat selama pemuatan; reset sandi dan tab lain tidak ikut ditahan.

Jika daftar guru berubah ketika modal edit penugasan masih terbuka, penyimpanan ditahan. Pilih **Lihat Data Terbaru** untuk membandingkan kelas terbaru pada mapel yang diedit dengan kelas pilihan Anda. Pilih **Gunakan Data Terbaru**, periksa kembali pilihan, lalu simpan; pilihan kelas tidak dihapus ketika perbandingan diterima.

**Keputusan pemilik:** server tetap membandingkan penugasan asal yang dibuka Admin dengan penugasan aktif terkini untuk guru, mata pelajaran, dan periode terkait. Jika berbeda atau data asal tidak dikirim, penyimpanan ditolak agar perubahan dari sesi lain tidak tertimpa. Pemeriksaan ini tidak mengunci seluruh aplikasi.

Saat menyimpan edit, server membandingkan daftar penugasan asal guru dan mapel dengan keadaan terkini. Jika penugasan berubah lagi, penyimpanan ditolak dan Admin perlu membandingkan ulang. Jika guru tidak lagi tersedia atau seluruh penugasan mapel asal sudah dihapus, tutup modal dan periksa daftar; gunakan **Tambah Penugasan** jika ingin membuat penugasan baru. Klien lama yang belum mengirim daftar penugasan asal harus diperbarui.

## Impor dari Excel

Pembaruan impor parsial mengikuti pemeriksaan per baris. Kombinasi guru, kelas, mapel, dan periode yang sudah aktif dilewati. Penugasan baru atau yang diaktifkan kembali diproses per baris. Kesalahan validasi pada satu baris dilaporkan beserta lokasi Excel dan proses berlanjut ke baris lain. Modal menampilkan jumlah diproses, sudah tersedia, dan gagal. Respons tidak pasti menghentikan kiriman dan dapat diperiksa atau diulang dengan identitas proses yang sama. Hasil batch yang sudah selesai disimpan untuk pengulangan. Jalankan ulang backend setelah memperbarui kode.

Pembanding nama mengabaikan spasi dan apostrof lurus/melengkung setelah penyesuaian gelar serta singkatan awal yang dikenali. Nama asli tetap dipakai untuk tampilan. Akun ganda yang sudah terbentuk memerlukan pemeriksaan hubungan wali, penugasan, dan riwayat sebelum digabung.

1. Buka **Impor Penugasan Excel** dan unduh template.
2. Isi satu baris untuk setiap guru, rombel, dan mapel menggunakan pilihan kelas dan kode mapel yang tersedia.
3. Unggah berkas, periksa hasil baca, lalu klik **Impor Penugasan**. Jika diminta, pilih identitas guru yang sesuai. Data identik dilewati. Baris yang gagal dilaporkan dan baris lainnya dilanjutkan. Perbaiki baris gagal lalu impor kembali.

Impor ini untuk berkas yang dipilih Admin, bukan migrasi otomatis data lama dari browser.

## Akun bersama

Guru yang juga wali kelas memakai satu akun dan sandi yang sama. Jika guru belum memiliki akun, sistem membuat akun saat guru atau penugasan disimpan. Username dicoba dari kata nama yang dapat digunakan, lalu kata berikutnya; singkatan awal seperti **Ah.** dilewati jika ada kata nama berikutnya. Jika semua kandidat nama sudah dipakai, server mencoba kandidat pertama ditambah kode kurikulum, misalnya `fauzi35`. Jika kode tidak tersedia atau gabungannya sudah dipakai, penyimpanan dihentikan agar Admin memeriksa data. Admin dapat melihat sandi yang tersedia atau meresetnya melalui kolom akun. Perubahan sandi berlaku untuk akun yang sama pada kedua menu. [Panduan sandi wali](06-wali-kelas.md#bagikan-sandi-awal) · [Profil Akun](02-profil-akun.md)

## Kode kurikulum dan hapus guru

Tabel `guru` menggunakan `id`, `nama`, dan `kode_kurikulum`. Migrasi 038 menghapus kolom lama `kode` setelah memindahkan konteks enkripsi sandi tersimpan ke ID guru. Relasi akun, wali kelas, dan penugasan memakai `guru.id`. Kode kurikulum tetap boleh kosong saat guru didaftarkan dari Wali Kelas dan diperiksa unik saat dilengkapi. API lama masih memakai nama field `kode`/`kode_guru` untuk menyampaikan ID guru dalam bentuk string pada hubungan internal. Kolom Kode yang dilihat pengguna membaca `kode_kurikulum`. Sesudah migrasi, muat ulang halaman agar seluruh pilihan guru memakai ID terbaru.

Kolom Kode menampilkan nomor kurikulum, terpisah dari kode internal akun. Daftar sekolah disediakan melalui migrasi; guru yang sudah ada dicocokkan hanya jika nama lengkapnya sama dan unik. Tanda `—` berarti kode belum terpasang. Gunakan **Tambah Guru Mapel** untuk mengaitkan kode pada guru yang namanya cocok atau membuat guru baru tanpa penugasan. Kode yang sudah dipakai guru lain ditolak. Pencocokan otomatis saat migrasi tidak membuat seluruh guru pada daftar menjadi akun baru.

Untuk menonaktifkan akses guru, tekan ikon tempat sampah pada baris yang benar, pilih **Nonaktifkan akun dan akhiri penugasannya**, lalu konfirmasi. Sistem mencabut sesi dan menyimpan identitas, kontak, nilai, arsip serta pengaturan raport. Guru yang dinonaktifkan tidak lagi tampil pada daftar guru aktif. Pilihan **Hapus penugasan saja** hanya mengakhiri penugasan mapel periode aktif dan mempertahankan login; periksa nama dan username sebelum mengonfirmasi.

## Guru Nonaktif

Submenu **Guru Nonaktif** dibuka dari **Data Master → Guru Nonaktif** (tautan ini menampilkan halaman nonaktif pada menu Guru Mapel). Halaman mengambil akun dengan `aktif=FALSE` dari MySQL. Admin dapat memuat ulang daftar dan menekan **Aktifkan Kembali** setelah memeriksa identitas. Konfirmasi menjelaskan bahwa username dipertahankan dan sandi baru enam karakter dibuat otomatis, disimpan sebagai hash serta salinan terenkripsi untuk Admin. Sandi tidak kedaluwarsa saat logout; lihat melalui ikon mata pada Guru Mapel. Pengulangan proses yang sama tidak mengganti sandi lagi. Akun yang sudah aktif dan memiliki sandi tersedia juga tidak direset oleh aktivasi ulang. Akun yang telanjur diaktifkan oleh kode lama tanpa sandi tersimpan diperbaiki saat endpoint aktivasi dipanggil kembali. Penugasan mapel yang diakhiri tidak dipulihkan; periksa relasi wali kelas lama setelah aktivasi.

**Hapus Permanen**, sesuai persetujuan pemilik 15 Desember 2026, menghapus baris akun login beserta sesi. Tindakan hanya tersedia untuk akun guru nonaktif dan tidak dapat dibatalkan. Identitas guru, relasi penugasan, draft, setoran, nilai, pengaturan dan PDF arsip tetap tersimpan. Nama serta identitas guru penerbit tersimpan pada salinan pelaku arsip; relasi akun penerbit menjadi kosong ketika akun dihapus. Identitas ditandai `akun_dihapus_pada`, dikeluarkan dari daftar guru aktif/nonaktif, dan tidak dibuatkan akun ulang oleh penyiapan otomatis atau impor. Impor yang merujuk identitas tersebut ditolak dengan penjelasan. Penghapusan ini berbeda dari menghapus seluruh data akademik guru.

**Hak Superadmin:** hapus permanen akun guru hanya tersedia bagi role Superadmin. Admin biasa tetap dapat menonaktifkan dan mengaktifkan kembali guru. Tombol hapus permanen disembunyikan untuk Admin; endpoint dan layanan memeriksa kembali role aktif dari database. Sebutan Super User merujuk role Superadmin ini. Batas data yang dihapus tetap mengikuti penjelasan fitur di atas.

Aktivasi dan hapus permanen memakai kunci idempotensi. Selama proses berjalan tombol ditahan. Jika hasil belum pasti, panel menyediakan **Periksa hasil**, **Ulangi proses yang sama**, dan **Periksa dan batalkan**; tindakan baru ditahan hingga hasil jelas. Backend terbaru diperlukan; versi lama ditolak sebelum permintaan perubahan dikirim.

**Bukti dan batas:** uji `TestInactiveTeacherLifecycleMariaDB` menggunakan database fiktif terpisah untuk login sesudah aktivasi, replay tanpa rotasi sandi, perbaikan akun aktif tanpa sandi tersimpan, penghapusan login dengan riwayat, keterbacaan arsip, dan pencegahan pembuatan akun ulang. Uji API frontend memeriksa flag penghapusan serta penolakan backend lama. Uji browser operasional tetap perlu dilakukan.

## Bukti implementasi dan pengujian

- [Halaman Guru Mapel](../../frontend/src/app/guru-mapel/page.jsx) dan [AppContext](../../frontend/src/context/AppContext.jsx) membaca guru dan penugasan melalui API.
- [Migrasi tabel penugasan](../../backend/migrations/011_penugasan_guru_mapel.sql), [controller](../../backend/controllers/siswa/guru_mapel.go), dan [service](../../backend/services/guru_mapel.go) mengatur penyimpanan, transaksi, dan pembatasan akses. Admin dapat membaca dan mengubah penugasan; guru hanya dapat membaca penugasannya sendiri.
- Edit terpilih menggunakan `PUT /api/v1/guru/{id}` untuk setiap guru melalui [layanan edit](../../backend/services/guru_bulk_edit.go), dengan pemeriksaan identitas dan ID penugasan asal dalam transaksi.
- [Uji integrasi MariaDB](../../backend/services/guru_mapel_integration_test.go) mencakup penggunaan akun wali, penyimpanan, rollback dan pembatasan akses. Uji tersebut menggunakan database uji terpisah; hasilnya tidak membuktikan semua interaksi browser telah diperiksa.

**Pemulihan perubahan guru:** tambah/edit/hapus guru dan simpan/akhiri penugasan memakai ID proses terikat akun dan isi. Hasil dicatat dalam transaksi yang sama. Jika respons hilang, gunakan Periksa Hasil Guru untuk membaca hasil atau Ulangi Perubahan Guru untuk mengirim isi/ID yang sama. Pemeriksaan aktivitas Wali memakai periode proses semula bila tersedia; proses lama tanpa konteks yang dapat dipastikan perlu diperiksa atau ditutup. Tutup Proses Guru menunggu proses berjalan, mempertahankan hasil tersimpan dan membatalkan kiriman yang belum diterima. Pemilik akun aktif yang kehilangan hak Admin dapat menutup prosesnya tanpa membuka hasil perubahan. Penyimpanan baru ditahan selama proses belum pasti atau penyimpanan pemulihan browser gagal.

**Hapus penugasan terpilih:** setelah konfirmasi, daftar dan ID setiap baris disimpan di IndexedDB per akun sebelum dikirim. Baris berhasil ditandai Dihapus; baris gagal ditampilkan dengan kelas, mapel dan alasan. Respons tidak pasti menghentikan baris berikutnya. Buka kembali halaman untuk memeriksa baris saat ini atau melanjutkan memakai ID yang sama. Penutupan menutup seluruh baris yang tersisa; baris yang sudah berhasil tetap diakhiri, sedangkan yang dibatalkan tidak dihapus. Pilih Selesai Penghapusan setelah meninjau hasil untuk menghapus daftar pemulihan sementara. Hasil setiap operasi tetap tercatat di server; draft dan riwayat nilai tidak dihapus. Web Locks menahan kelanjutan bersamaan di dua tab pada profil yang sama. Profil/perangkat berbeda tidak otomatis menerima daftar sementara ini.

Uji MariaDB sintetis memeriksa tambah/penghapusan bersamaan, pengulangan edit/simpan/akhiri, isi berbeda, akun tidak aktif, perlindungan riwayat, penutupan dan hasil gagal yang diputar ulang. Chrome terhubung menguji respons hilang setelah commit pada tambah, edit, simpan penugasan, pengakhiran dan hapus akun; pemulihan setelah muat ulang, penahanan tab kedua, kelanjutan tiga penghapusan setelah respons kedua hilang, laporan baris gagal, penghentian daftar dan penolakan kiriman terlambat. Pengujian juga memeriksa penguncian dua tab serta penolakan penyimpanan IndexedDB khusus proses guru. Gangguan disimulasikan pada permintaan browser.


**Guru sudah tidak mengajar.** Pilihan **Nonaktifkan akun dan akhiri penugasannya** mencabut akses login, menghapus sesi aktif, dan mengakhiri penugasan mapel aktif. Identitas guru, nilai, arsip, pengaturan raport, dan relasi penggabungan tetap dipertahankan. Guru tidak lagi muncul pada daftar guru aktif. Riwayat akademik tidak menghalangi pencabutan akses; yang dilindungi adalah identitas dan datanya. Pilihan **Hapus penugasan saja** tetap mempertahankan akun dan akses login.
