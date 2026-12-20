# Wali Kelas

## Pembaruan panel pemulihan antar-tab

Panel memeriksa ulang pemulihan ketika ada pemberitahuan perubahan pada akun, tahun ajaran dan semester yang sama, ketika penyimpanan browser berubah, serta saat jendela kembali aktif. Pembuatan/pembersihan catatan lokal dan pendaftaran/penyelesaian server yang berhasil memberi pemberitahuan. Penyelesaian dari perangkat yang tidak mempunyai salinan lokal juga mengirim pemberitahuan kepada tab browser perangkat tersebut; perangkat lain membaca perubahan server ketika jendelanya kembali aktif. Tidak ditambahkan pemeriksaan berkala atau koneksi realtime lintas perangkat.

Pemberitahuan hanya membawa lingkup proses, tanpa isi data guru. Panel tetap membaca status sebenarnya dari server dan tidak menganggap pemberitahuan sebagai bukti keberhasilan penyimpanan. Pemberitahuan akun atau periode lain diabaikan. Hanya hasil pembacaan terbaru yang boleh memperbarui panel; respons atau galat lama diabaikan. Saat halaman ditutup, akun berganti, atau periode berubah, langganan lama dilepas dan pembacaan tertunda dibuat tidak berlaku. Tanpa BroadcastChannel, perubahan penyimpanan antar-tab dan fokus jendela tetap menjadi pemicu.

Jika pembacaan gagal, perubahan tetap ditahan mengikuti penanganan yang sudah ada. Aturan simpan, impor, idempotensi dan hak akses tidak diubah.

**Bukti, 20 Desember 2026:** [halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx), [pemberitahuan pemulihan](../../frontend/src/lib/waliPendingOperation.mjs), dan [tes pemberitahuan](../../frontend/tests/wali-pending-notifications.test.mjs). Delapan tes baru dan seluruh 341 tes frontend lulus; sintaks JSX diperiksa tanpa build. Pengujian menggunakan EventTarget, kanal dan respons server tiruan, termasuk penyelesaian dari penyimpanan perangkat lain yang kosong. Pengujian interaktif antar-tab/perangkat fisik belum dilakukan untuk perbaikan A6.

**Cakupan:** Penugasan wali dan akun guru oleh Admin.

Untuk wali yang juga mengajar, ikuti [Alur Wali Kelas ke Guru Mapel](07-guru-mapel.md#alur-wali-kelas-ke-guru-mapel) untuk melengkapi kode kurikulum dan membuat penugasan mengajar pertama dengan akun yang sama.

**Keputusan pemilik — butir 32:** modal loading menahan navigasi dan logout aplikasi selama penyimpanan. Penutupan tab/browser mengupayakan pembatalan permintaan yang masih berjalan; dokumen yang ditutup tidak memulai kiriman ulang otomatis. Browser tertutup tidak selalu dapat dideteksi sebelum transaksi selesai; perubahan yang sudah commit tetap tersimpan. Periksa hasil melalui alur pemulihan/idempotensi sebelum mengulang. Pada impor parsial, baris yang sudah berhasil tidak dibatalkan oleh penutupan browser.

**Keputusan pemilik:** perubahan penugasan yang belum disimpan tidak disimpan atau dibawa saat pengguna berpindah menu, halaman, periode, atau sesi. Perbandingan data terbaru berlaku selama modal masih terbuka pada konteks asal. Penyimpanan yang sudah dimulai mengikuti rencana modal loading dan penanganan idempotensi; permintaan yang telah diterima server mungkin tersimpan pada periode asal. Penyesuaian menyeluruh belum diverifikasi.

**Keputusan pemilik:** saat terjadi konflik penugasan antarsesi, sediakan **Lihat Data Terbaru** dan perbandingan dengan pilihan Admin yang belum disimpan. Admin memeriksa dan menentukan kembali sebelum menyimpan. Impor memproses baris valid dan melaporkan baris berkonflik; relasi identik dilewati tanpa ditulis ulang. Simpan biasa tetap menolak keseluruhan kiriman yang berkonflik. Lihat [pemeriksaan impor](../pemeriksaan-impor.md).

**Keputusan pemilik:** satu guru hanya boleh menjadi Wali untuk satu rombel dalam satu periode. Penugasan ganda harus ditolak dan data lama yang ganda diperiksa Admin. Aturan ini belum diterapkan dan diuji secara menyeluruh; saat ini antarmuka masih dapat menggunakan rombel pertama jika server mengembalikan beberapa rombel.

**Batas:** Tahun ajaran mengikuti Master Tahun Ajaran di server; semester mengikuti Pengaturan raport di server. Periode STS dibuat saat penyimpanan berhasil jika belum ada. Penghapusan penugasan mengosongkan penugasan pada periode yang dipilih; kelas tetap ada di master.

**Status.** Simpan melalui formulir dan impor Excel mengirim penugasan ke Go. Akun guru yang cocok digunakan kembali; untuk guru yang belum memiliki akun, server membuat akun dan sandi enam karakter. Penugasan yang tersimpan dibaca kembali saat halaman dimuat.

Portal wali memakai penugasan yang dikembalikan server untuk periode STS aktif. Penugasan pada periode lain dan rombel yang hanya diajar sebagai guru mapel tidak otomatis menjadi rombel wali aktif. Jika tidak ada penugasan wali pada periode aktif, halaman khusus wali menampilkan keterangan; Setor Nilai tetap mengikuti penugasan mengajar. Jika satu akun dikembalikan memiliki beberapa rombel wali pada periode tersebut, antarmuka memakai yang pertama menurut urutan server dan Admin perlu memeriksa penugasan.

**Bukti kode:** [Layanan penugasan](../../backend/services/wali_assignment.go) menyimpan rombel, identitas guru, akun baru, dan penugasan dalam transaksi. [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) mengirim data ke API dan membaca hasil server. Nama serta nomor telepon pada rombel yang belum memiliki penugasan tersimpan ditampilkan kosong; nama bawaan frontend tidak otomatis disimpan.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol                           | Perilaku untuk Admin                                                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kotak pilih baris / kepala tabel              | Memilih rombel satu per satu atau semua baris pada halaman saat ini untuk tindakan terpilih.                                                                                                                  |
| **Tambah Penugasan Wali Kelas** | Membuka formulir rombel kosong, pilihan guru terdaftar dan telepon; **Simpan** mengirim penugasan berdasarkan ID guru yang dipilih dan **Batal** menutup formulir. |
| **Edit Terpilih**                             | Membuka tabel nama dan telepon setiap rombel terpilih. Nama setiap baris wajib diisi. **Simpan Perubahan** mengirim satu batch; **Batal** menutup tanpa mengirim. Gunakan hapus untuk mengosongkan penugasan. |
| **Hapus Terpilih**                            | Menampilkan konfirmasi untuk mengosongkan penugasan rombel yang dipilih. Konfirmasi mengirim perubahan; **Batal** membatalkannya. Akun guru tetap ada.                                                        |
| **Ekspor Excel** | Mengunduh seluruh rombel yang tersedia, termasuk yang tersembunyi filter, beserta nomor telepon, username dan password. Akun dibaca ulang dari server saat ekspor dan dicocokkan melalui ID guru. Sandi yang belum tersedia diberi keterangan untuk reset; kelas tanpa wali memiliki kolom akun kosong. Jika pembacaan akun gagal, ekspor dibatalkan. |
| **Impor Excel Wali Kelas**                    | Membuka modal pemilihan file. **Unduh Template Kelas** membuat template, **Terapkan Penugasan Wali Kelas** menyimpan hasil yang telah diperiksa, dan **Batal** menutup modal.                                 |
| **Ubah Penugasan Guru** / **Hapus Penugasan** | Ikon pada baris membuka formulir edit atau meminta konfirmasi hapus untuk rombel tersebut.                                                                                                                    |
| Ikon mata / kunci pada kolom password         | Mata menampilkan atau menyembunyikan sandi yang tersedia; kunci membuka konfirmasi reset sandi. Sandi lama yang tidak tersedia hanya dapat diganti lewat reset.                                               |

Edit terpilih diperiksa berdasarkan kode dan memakai pemeriksaan perubahan asal yang sama dengan penyimpanan wali lainnya; pengujian interaktif browser untuk tombol baru masih diperlukan.

Daftar menandai kelas dengan **Wali aktif** ketika sesi Wali terdeteksi aktif. Sebelum penugasan disimpan, diimpor, atau kiriman yang belum pasti diulang, Admin diperingatkan jika Wali pada kelas terdampak terdeteksi aktif. Admin dapat membatalkan atau melanjutkan. Jika status tidak tersedia, aplikasi menyampaikan keadaan tersebut. Alur ini menunggu pengujian pemilik sesuai panduan di root proyek.

## Lihat atau ubah penugasan

1. Masuk sebagai Admin, lalu buka **Data Master → Wali Kelas**.
2. Pilih **Kelas** dan **Bagian**, atau cari wali berdasarkan nama, kelas, atau nomor telepon. Gunakan pagination untuk melihat baris berikutnya.
3. Klik ikon edit. Isi nama wali dan nomor telepon, lalu pilih rombel tujuan. Periksa keterangan pertukaran jika rombel tujuan sudah memiliki wali. Klik **Simpan** setelah sesuai.

Nomor telepon boleh dikosongkan untuk menghapus nomor yang tersimpan. Kontak melekat pada identitas guru bersama, sehingga perubahan nomor berlaku juga pada penugasan lain yang memakai guru tersebut. Pada impor, kolom nomor kosong juga dikirim sebagai nomor kosong untuk wali yang diimpor.

**Keputusan pemilik:** nomor telepon yang dikosongkan melalui modal edit atau baris impor disimpan sebagai kosong, bukan mengembalikan nomor lama. Perubahan berlaku pada kontak guru bersama.

Untuk menambahkan satu penugasan, klik tombol **Tambah Penugasan Wali Kelas** di toolbar, pilih kelas dan bagian yang belum memiliki wali, ketik nama atau kode guru lalu pilih guru dari daftar, isi nomor telepon dan klik **Simpan**. Modal **Edit Wali Kelas** menggunakan pilihan guru yang sama. Guru tanpa kode kurikulum tetap bisa dipilih. Jika guru belum ditemukan, tambahkan terlebih dahulu melalui tombol **Tambah Guru** di menu Guru Mapel, lalu buka kembali modal penugasan. Nama bebas yang belum dipilih dari daftar tidak dapat disimpan; sistem mengirim ID dan nama guru terdaftar agar nama sama tidak salah dipasangkan. Formulir tidak meminta username atau password. Daftar guru dimuat ulang ketika modal dibuka; kegagalan memuat ditampilkan dan penyimpanan ditahan. Impor Excel dan Edit Terpilih tetap mengikuti alurnya masing-masing.

Untuk menghapus satu penugasan, gunakan **Hapus Penugasan** pada baris dan konfirmasi. Untuk beberapa baris, pilih baris lalu **Hapus Terpilih** dan konfirmasi. Halaman mengirim nama kosong untuk rombel yang dipilih ke `POST /api/v1/wali/penugasan`; server menghapus hubungan wali dengan rombel pada periode itu. Identitas dan akun guru tidak dihapus, dan kelas tetap tersedia pada master. Perubahan penugasan memengaruhi akses wali yang sebelumnya bertugas.

Satu guru hanya dapat menjadi wali satu rombel dalam satu periode. Jika data lama mengandung penugasan ganda, halaman Admin menampilkan nama dan kelas terkait untuk diperiksa; sistem tidak menghapus atau memilih penugasan secara otomatis. Portal Wali tidak memilih kelas dan hak khusus Wali pada periode tersebut ditahan sampai Admin mengoreksi penugasan. Hak Guru Mapel yang memang ditugaskan tetap berlaku sesuai mapelnya.

Jika hasil penyimpanan dinyatakan belum pasti karena koneksi terputus atau server mengalami kesalahan, perubahan mungkin sudah tersimpan. Halaman menahan perubahan baru dan menyediakan pengulangan dengan identitas proses yang sama. Untuk penyimpanan biasa tersedia juga **Periksa Status**; untuk impor gunakan **Ulangi Proses** agar hasil setiap baris dibaca kembali. Catatan pemulihan tersimpan pada server dan browser, terikat akun serta periode asal. Admin A dapat masuk dari browser atau perangkat lain dengan akun Admin A pada periode yang sama, membuka menu Wali Kelas, lalu memakai kontrol pemulihan yang sama. Admin B tidak memperoleh catatan milik Admin A.

**Keputusan pemilik, 19 Desember 2026 — butir 27, pilihan 2:** simpan pemulihan di server dan browser. Setelah Admin menekan Simpan atau Terapkan Penugasan Wali Kelas dan menyelesaikan konfirmasi yang diperlukan, aplikasi mencatat isi kiriman serta ID proses sebelum mengirim perubahan penugasan. Isian yang belum dikirim bukan draft otomatis dan tidak disimpan oleh alur ini. Catatan memuat nama, nomor telepon, data penugasan asal, serta nomor baris dan kesalahan lokal untuk impor; password tidak disertakan. Jika pendaftaran ke server belum pasti, jangan mengirim perubahan baru; muat ulang atau pulihkan proses yang sama. Catatan lama yang hanya berada di browser dapat didaftarkan ke server sebelum pengulangan, tetapi perangkat lain belum dapat membacanya sebelum pendaftaran berhasil.

Satu akun hanya mempunyai satu catatan aktif untuk satu tahun ajaran dan semester. Catatan berbeda tidak saling menimpa. Pengulangan memakai ID dan isi yang sama, mempertahankan pemeriksaan perubahan penugasan oleh petugas lain. Hasil pasti menghapus isi pemulihan sementara dari server serta salinan browser yang sesuai; bukti hasil/idempotensi tetap disimpan tanpa sandi. Browser asal membersihkan salinan lama ketika memuat pemulihan kembali setelah penyelesaian dari perangkat lain. Manifest impor yang baru terdaftar belum dianggap selesai: ulangi proses yang sama untuk melanjutkan dan membaca keberhasilan/kegagalan tiap baris. Penutupan hasil yang pasti menahan kiriman lama yang belum mulai agar tidak diterapkan belakangan; penugasan yang sudah tersimpan tidak dibatalkan.

Penyimpanan server memakai migrasi `045_pemulihan_wali.sql`, dengan potongan isi 32 KiB. Uji otomatis menggunakan data fiktif dan dua koneksi database serta dua penyimpanan browser simulasi; pengujian dua perangkat fisik dicatat pada TL-27 untuk ditinjau setelah seluruh keputusan selesai. Pembaruan memerlukan backend dijalankan ulang agar migrasi dan endpoint pemulihan tersedia.

Saat satu perubahan wali sedang diproses, modal loading menahan interaksi dan navigasi di dalam aplikasi sampai proses selesai. Jika nama cocok dengan beberapa guru, modal pilihan guru ditampilkan terlebih dahulu agar Admin dapat menentukan identitas. Tab atau perangkat lain tetap dapat mengirim perubahan dan diperiksa server saat penyimpanan; penutupan browser dan putusnya jaringan tidak dapat dicegah oleh modal.

**Keputusan pemilik:** hanya satu penyimpanan penugasan Wali dijalankan pada satu waktu di halaman yang sama, termasuk jika Simpan ditekan hampir bersamaan. Pembatasan ini tidak otomatis mengunci tab atau perangkat lain.

Keputusan modal loading selama penyimpanan juga mencakup penahanan isian dan penutupan modal edit atau impor sampai proses selesai. Penerapan modal loading secara menyeluruh masih tercatat sebagai pekerjaan lanjutan.

Saat menyimpan, server memeriksa identitas, nama wali dan nomor telepon yang sebelumnya dibaca untuk setiap rombel dalam kiriman. Pada simpan biasa, jika salah satunya berubah di sesi lain, seluruh kiriman ditolak. Pada impor, hanya baris yang berkonflik ditolak dan hasilnya ditampilkan; baris lain tetap diproses. Periksa data terbaru sebelum memperbaiki baris gagal. Klien lama yang belum mengirim data asal perlu diperbarui.

Jika periode atau daftar wali berubah ketika formulir edit atau impor masih terbuka, tutup dan buka kembali formulir sebelum menyimpan. Jika periode berubah ketika kiriman sudah berjalan, periksa hasil pada periode asal; respons lama tidak diterapkan ke daftar periode yang sedang dibuka.

Jika respons periode asal terputus, 408, atau 5xx setelah berpindah periode, status belum pasti ditandai untuk periode asal. Kembali ke periode tersebut memakai akun yang sama, pada browser asal atau perangkat lain, lalu gunakan kontrol pemulihan sebelum mengubah penugasan lagi. Pemulihan lintas perangkat memerlukan catatan yang telah diterima server; salinan yang belum berhasil didaftarkan hanya tersedia pada browser asal.

Jika halaman ditutup atau akun berganti ketika penyimpanan berjalan, respons lama tidak diterapkan ke tampilan baru. Permintaan yang sudah diterima server masih dapat tersimpan; periksa periode asal setelah masuk kembali.

**Contoh.** Untuk mengatur wali kelas **7A**, pilih **Kelas 7** dan **Bagian A**, lalu ubah nama dan nomor telepon. Setelah tersimpan, akun baru mendapat username dari nama depan: **Achmad Hadi Makin, S.Pd., Gr.** menjadi `achmad`, dan sandi awal enam karakter. Jika `achmad` telah dipakai, server mencoba satu kata nama berikutnya, yaitu `hadi`; kata ketiga tidak dicoba. Jika nama diawali singkatan seperti **Ah.**, **Moh.**, **Moch.**, atau **Muh.**, sistem memakai kata nama berikutnya: **Ah. Fauzi, S.Pd.** menjadi `fauzi`. Jika kandidat nama sudah dipakai, sistem menambahkan kode kurikulum guru pada kandidat pertama, misalnya `fauzi35`. Jika kode belum tersedia atau gabungannya sudah dipakai, penyimpanan dihentikan dan Admin perlu memeriksa data guru. Kandidat yang kurang dari tiga karakter ditambah `wali` agar memenuhi ketentuan minimal. Akun yang sudah ada tetap menggunakan username sebelumnya; guru dapat mengubahnya melalui Profil. Jika nama cocok dengan beberapa guru, masukkan nomor pilihan pada modal atau batalkan penyimpanan.

## Impor dan ekspor penugasan

Impor memproses penugasan yang valid meskipun ada baris gagal. Daftar kesalahan menunjukkan nomor baris, kelas jika tersedia, dan alasan; perbaiki file lalu unggah kembali. Semua baris untuk kelas yang tercantum ganda ditahan agar Admin memeriksanya.

**Keputusan pemilik, 19 Desember 2026 — butir 26, pilihan 1:** pertahankan impor parsial ketika kelas berulang. Contoh: baris `7A — Pak Budi` dan `7A — Pak Agus` sama-sama gagal, sedangkan `7B — Bu Siti` tetap diproses jika valid. Sistem tidak memilih salah satu wali secara otomatis dan tidak mengubah penugasan 7A yang sudah tersimpan. Laporan perlu memperlihatkan nomor baris, kelas, nama pada baris terkait dan alasan agar kedua baris dapat dibandingkan. Pemeriksaan kelas ganda memakai kode setelah normalisasi, sehingga `VII-A` dan `7A` dihitung sebagai kelas yang sama. Persetujuan ini menetapkan workflow yang dipertahankan, bukan menyatakan adanya pengujian baru.

1. Klik **Impor Excel Wali Kelas**, lalu pilih **Unduh Template Kelas**. Template memuat kelas dari master bersama. Nama dan nomor telepon yang belum tersimpan untuk periode aktif kosong pada template.

Kolom kelas menerima variasi penulisan angka Arab/Romawi: `7-A`, `VII A`, `VII-A`, `VIIA` dan `7A` menjadi `7A`; `VIII-B` menjadi `8B`, dan `IX C` menjadi `9C`. Spasi, huruf kecil serta pemisah titik, garis bawah, garis miring atau tanda hubung dinormalisasi. Kelas hasil normalisasi tetap harus tersedia di Master Kelas. Jika satu file memuat `VII-A` dan `7A`, keduanya ditandai sebagai kelas ganda beserta nomor baris; baris kelas lain tetap dapat diproses. Format ambigu seperti `7A/7B` atau `7AA` ditolak dengan keterangan, bukan ditebak. Baris tanpa nama wali tetap dilewati. 2. Isi kelas, nama wali, dan nomor telepon. Unggah file, lalu periksa pratinjau agar kelas dan nama terbaca di kolom yang tepat.
Baris template tanpa nama wali dilewati dan tidak menghapus penugasan. Jika nama wali terisi tetapi kelas kosong atau tidak ada di master kelas, nomor baris kesalahan ditampilkan; baris valid lainnya tetap dapat diterapkan. 3. Klik **Terapkan Penugasan Wali Kelas**. Go menyimpan setiap baris valid secara terpisah dan membuat akun untuk guru yang belum memilikinya. Kesalahan server, termasuk konflik penugasan, ditampilkan per baris. Jika nama cocok dengan beberapa guru, periksa identitas guru dan gunakan edit penugasan untuk memilihnya. Jika hasil proses belum pasti, gunakan **Ulangi Proses** pada periode yang sama; pengulangan memakai identitas dan isi kiriman yang sama. 4. Gunakan **Ekspor Excel** jika membutuhkan salinan daftar penugasan. File ekspor mengambil seluruh rombel yang tersedia di tabel, termasuk yang tersembunyi oleh filter.

## Bagikan sandi awal

1. Lihat kolom **Username** dan **Password** setelah penyimpanan berhasil. Untuk wali baru, Go menerbitkan sandi awal saat membuat akun; akun guru yang sudah ada tidak dibuat ulang atau direset.
2. Klik ikon mata untuk membaca sandi. Sandi baru dan sandi yang diubah guru melalui Profil tersimpan terenkripsi dan dapat dibaca Admin setelah login kembali. Sandi berlaku sampai diganti atau direset. Reset menerbitkan sandi baru enam karakter dan mencabut sesi guru yang aktif.
3. Password akun lama yang hanya tersimpan sebagai hash tidak dapat dipulihkan. Untuk menampilkannya, gunakan **Reset Sandi** satu kali dan berikan sandi baru kepada guru.
4. Setelah login, guru dapat mengganti username dan password di **Profil**. Jika guru juga mengajar mapel, kedua tabel memakai akun yang sama. [Profil Akun](02-profil-akun.md) · [Guru Mapel](07-guru-mapel.md)

## Letak kode dan cara menguji

- [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) berisi filter, pagination, edit, dan ekspor. [Modal Impor](../../frontend/src/components/wali/ImportWaliKelasModal.jsx) membaca Excel. [AppContext](../../frontend/src/context/AppContext.jsx) mengelola penugasan di tampilan.
- [Kolom akun guru](../../frontend/src/components/auth/TeacherPasswordCell.jsx) membaca `GET /api/v1/akun-guru` dan memakai `POST /api/v1/akun-guru/{kode}/password-sementara` untuk reset. Pembuatan akun wali baru dilakukan oleh API penugasan saat simpan atau impor. [Controller akun guru Go](../../backend/controllers/auth/teacher_accounts.go)
- Sandi tersimpan terenkripsi dengan kunci berkas `.radister-teacher-key` di direktori kerja backend atau lokasi `RADISTER_TEACHER_KEY_FILE`. Cadangkan kunci tersebut secara terpisah dan lindungi aksesnya; jika kunci hilang, sandi terenkripsi tidak dapat dibaca lagi dan harus direset. Admin yang dapat mengakses daftar akun dapat membaca sandi guru.
- Simpan menggunakan `POST /api/v1/wali/penugasan`; impor menggunakan `POST /api/v1/wali/penugasan/impor`. Impor memakai nomor baris dan identitas proses, serta menyimpan keberhasilan per kelas dan hasil gagal tanpa menyimpan sandi dalam catatan proses. Username dan password tidak dimasukkan dalam formulir atau template. Respons akun baru hanya dikirim kepada Admin setelah transaksi berhasil.
- Uji filter, edit, hapus satu dan banyak, serta impor pada rombel contoh. Periksa pratinjau sebelum menerapkan Excel dan periksa kembali hasil dari sesi Admin serta akun wali yang ditugaskan. [Rincian kontrol dan perilaku impor saat ini](../perilaku-frontend-radister.md#data-master-wali-kelas)
