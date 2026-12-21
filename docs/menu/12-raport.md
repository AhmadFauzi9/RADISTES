# Raport

**Pembaruan setelah Leger dikunci ulang:** bila sudah ada versi raport terbit, koreksi nilai di Leger diikuti penguncian ulang akan membuat dan menerbitkan PDF terbaru secara otomatis. Sumber PDF dibaca ulang dari server; pemeriksaan sumber, template, kelengkapan penerbitan, hak akses, batas ukuran, dan idempotensi tetap berlaku. Daftar arsip menempatkan versi koreksi baru sebagai versi terbaru; berkas versi lama tetap menjadi riwayat. Perubahan tidak mengganti salinan PDF yang sudah diunduh di luar aplikasi. Jika pembaruan gagal, pesan menjelaskan bahwa Leger sudah terkunci tetapi PDF belum diperbarui; gunakan **Coba Perbarui PDF** atau pemulihan di Arsip. Penerbitan pertama tetap dilakukan secara eksplisit dari menu ini.

**Wali tanpa penugasan:** filter, toolbar dan tabel Raport tetap tampil, dengan ikon kotak masuk dan pesan data belum tersedia pada tabel. Daftar tidak mengambil siswa kelas lain ketika kelas asuh kosong. Pemeriksaan data dan hak akses sebelum keluaran PDF atau arsip tetap berlaku.

Jika katalog mata pelajaran yang pernah dimuat belum dapat dipastikan terbaru, daftar siswa dan pratinjau Raport tetap dapat dilihat dengan peringatan. Cetak, unduh, dan penerbitan Raport baru ditahan sampai katalog diperiksa dan dimuat ulang. Arsip yang sudah terbit tetap dapat dibuka; pembacaan arsip tidak berarti katalog terbaru sudah tersedia.

## Fungsi tombol dan alur kerja

| Tombol                                          | Perilaku                                                                                                                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Pratinjau Raport**                            | Membuka raport siswa. **Siswa Sebelumnya / Berikutnya** berpindah siswa, ikon cetak membuka dialog cetak/PDF, dan **Tutup Modal** menutup pratinjau.                                                               |
| **Unduh Raport PDF / Simpan PDF**               | Menghasilkan keluaran satu siswa sesuai peran dan alur browser.                                                                                                                                                    |
| **Unduh Semua Raport PDF / Cetak Semua Raport** | Memproses seluruh siswa yang sesuai filter, termasuk halaman tabel lain.                                                                                                                                           |
| **Unduh Leger Excel / Cetak Leger (PDF)**       | Membuat rekap leger untuk data yang dipilih halaman.                                                                                                                                                               |
| **Edit Siswa / Hapus Siswa**                    | Khusus Admin: edit identitas atau konfirmasi pengakhiran keanggotaan periode. Wali mengelola biodata melalui Data Siswa.                                                                                           |
| **Arsip Raport**                                | Membuka daftar versi. **Muat ulang** membaca ulang, **Lihat siswa** membuka daftar siswa versi, dan **Unduh PDF** mengunduh arsip siswa.                                                                           |
| **Hapus arsip**                                 | Khusus Admin: pilih menghapus PDF siswa pada versi tersebut atau semua PDF siswa di seluruh kelas dan periode. Konfirmasi menjelaskan bahwa snapshot bersama tetap tersimpan.                                      |
| **Siapkan penerbitan**                          | Wali yang bertugas atau Admin membuka pemeriksaan pratinjau; **Sebelumnya / Berikutnya** berpindah siswa, **Batal** membatalkan, dan **Terbitkan dan arsipkan** mengirim setelah syarat dan pemeriksaan terpenuhi. |
| **Saya sudah memeriksa daftar**                 | Pada status penerbitan yang belum pasti, menghapus penanda sesi setelah Admin memuat ulang dan memeriksa daftar versi.                                                                                             |

Pada pratinjau dan cetakan baru, jumlah dan rata-rata memakai tanda `-` jika belum ada nilai mapel aktif. Nilai nol yang tersimpan ditampilkan sebagai `0` dengan terbilang “Nol”. Peringkat tidak diisi dengan angka tebakan jika belum ada nilai atau peringkat. Arsip PDF yang sudah diterbitkan tetap mempertahankan isi saat penerbitannya.

Daftar siswa pada halaman Raport juga memakai `–` untuk jumlah, rata-rata dan peringkat jika siswa belum memiliki nilai mapel aktif; nilai nol yang tersimpan ditampilkan sebagai `0`.

Jika data siswa, tahun ajaran, kelas, atau periode belum tersedia, halaman menampilkan pesan dan menahan keluaran cetak serta unduh. Jumlah siswa nol ditampilkan ketika data berhasil dimuat dan hasilnya memang kosong; periksa koneksi dan tahun aktif jika sumber tidak tersedia.

Peringkat dihitung dari siswa yang sudah memiliki setidaknya satu nilai pada mapel aktif. Nilai sebagian tetap disertakan, sehingga peringkat dapat berubah ketika nilai dilengkapi. Jumlah siswa pada raport tetap menunjukkan seluruh siswa pada rombel.

**Cakupan:** Pratinjau dan keluaran raport oleh Admin dan Wali Kelas.

**Keputusan pemilik:** pengujian yang membutuhkan perangkat fisik, termasuk printer sekolah, dilakukan sendiri oleh pemilik. Hasil yang belum diperiksa tidak dianggap selesai.

**Keputusan pemilik:** pembuatan PDF unduhan maupun arsip dihentikan jika pemeriksaan struktur dasar gagal. Pemeriksaan otomatis tidak menggantikan pemeriksaan visual oleh petugas.

Modal Arsip menampilkan status template sinkron, tidak sinkron, atau belum dapat diperiksa, serta versi template yang berbeda dari nomor versi arsip. Status sinkron hanya membandingkan berkas yang ditentukan dan tidak menggantikan pemeriksaan visual oleh petugas.

**Keputusan pemilik, 18 Desember 2026 — butir 9 disetujui:** setujui pembaruan sidik template server yang mengikuti penambahan nilai bawaan pengaturan kelengkapan pada berkas konfigurasi dalam cakupan pemeriksaan template. Pembaruan penanda ini menyelaraskan pengenalan berkas browser dan server untuk perubahan konfigurasi tersebut; opsi ini tidak mengubah tata letak atau isi PDF. Admin tetap memeriksa hasil raport. Persetujuan ini bukan persetujuan otomatis untuk perubahan template lain dan tidak menyatakan pengujian baru telah dilakukan.

**Keputusan pemilik, 18 Desember 2026 — butir 11 disetujui:** pertahankan penghapusan asumsi jumlah 29 siswa ketika jumlah siswa tidak tersedia, beserta pembaruan sidik template server untuk perubahan tersebut. Alur normal memakai jumlah siswa yang dikirim halaman; jumlah yang tidak tersedia tidak dianggap 29. Admin tetap memeriksa jumlah siswa pada hasil raport. Persetujuan ini tidak menyatakan pengujian baru telah dilakukan.

**Keputusan pemilik, 18 Desember 2026 — butir 13 disetujui:** pertahankan penyesuaian sidik template server yang mengikuti penambahan pemeriksaan kesiapan data Wali sebelum unduhan. Pembaruan penanda untuk perubahan tersebut tidak mengubah pembentuk isi maupun tata letak PDF. Admin tetap memeriksa hasil raport; status sinkron tidak menjamin kebenaran seluruh isi dokumen. Persetujuan ini tidak menyatakan pengujian baru telah dilakukan.

**Keputusan pemilik, 19 Desember 2026 — butir 24 disetujui:** setujui penyesuaian sidik template server untuk penambahan pemeriksaan status katalog sebelum unduhan PDF. Pemeriksaan menahan unduhan ketika katalog belum pasti atau tidak dapat diperiksa; penyesuaian yang ditinjau pada butir ini tidak mengubah pembentuk isi maupun tata letak PDF. Petugas tetap memeriksa hasil raport. Persetujuan ini bukan pernyataan bahwa kecocokan sidik membuktikan kebenaran isi dokumen, dan tidak menyatakan pengujian baru telah dilakukan pada tinjauan ini.

**Keputusan pemilik:** pada tabel daftar Raport, siswa tanpa nilai mapel aktif menampilkan `–` pada total, rata-rata, dan peringkat tanpa ikon atau warna peringkat. Nilai nol yang benar-benar tercatat tetap ditampilkan sebagai `0` pada total dan rata-rata.

**Keputusan pemilik:** jika siswa belum memiliki nilai mapel aktif, jumlah dan rata-rata beserta terbilangnya ditampilkan `–` dan peringkat tidak ditebak. Nilai nol yang benar-benar diisi tetap ditampilkan sebagai `0` dan “Nol”. Arsip PDF yang sudah diterbitkan tidak berubah.

**Keputusan pemilik:** jumlah nilai ditulis dalam angka dan terbilang bahasa Indonesia tanpa mengubah perhitungan. Nilai di bawah KKM diminta berwarna merah pada angka nilai, terbilang, dan ketercapaian; penerapan serta pengujiannya belum selesai dan dicatat dalam daftar pekerjaan.

**Keputusan pemilik:** jika sumber siswa, tahun ajaran, master kelas, atau periode belum siap, tampilkan status tidak tersedia dan tahan cetak serta unduh. Jumlah nol hanya ditampilkan ketika sumber berhasil dimuat dan daftar memang kosong.

**Keputusan pemilik:** gunakan teks langsung dalam PDF jika memungkinkan dan upayakan ukuran sekitar 150–500 KB per siswa tanpa mengorbankan keterbacaan. Ukuran tersebut adalah target, bukan batas wajib. Kode saat ini masih memasukkan gambar halaman ke PDF; implementasi dan pengujiannya belum selesai.

**Keputusan pemilik, diperjelas pada persetujuan butir 7 tanggal 17 Desember 2026:** pengaturan ON/OFF menentukan kewajiban pengembangan diri, akhlak, absensi, dan catatan Wali secara terpisah; nilai awal masing-masing tidak wajib. Sebelum cetak, unduh, atau penerbitan, modal menunjukkan siswa dan bagian yang belum lengkap: bagian wajib menahan proses, sedangkan bagian opsional mengizinkan petugas melanjutkan setelah pengingat. Angka nol pada absensi merupakan isian sah; keterangan tambahan pengembangan diri tetap opsional. Nilai mapel tetap wajib lebih dari 0 sampai 100 tanpa bergantung pada pengaturan tersebut. [Rincian Pengaturan](13-pengaturan.md)

**Batas:** Identitas, nilai, data pendukung, pengaturan dan tanda tangan dibaca dari server. KKM pada template adalah angka tetap 70; total dan peringkat dihitung frontend. Pratinjau atau tombol cetak belum membuktikan hasil A4 dan cetak massal sesuai pada printer tertentu.

**Ketercapaian nilai raport:** nilai di bawah 70 ditulis **Tidak Tercapai**, nilai 70 sampai kurang dari 80 **Tercapai**, dan nilai 80–100 **Terlampaui**. Aturan ini digunakan oleh komponen raport bersama untuk pratinjau, cetak dan PDF yang dibuat ulang. Nilai kosong tetap ditampilkan sebagai `-`; arsip PDF yang sudah diterbitkan tidak berubah.

**Keputusan pemilik:** halaman Raport awalnya menampilkan 10 siswa per halaman; pengguna dapat memilih jumlah baris lain. Cetak atau unduh semua tetap menggunakan seluruh hasil filter, termasuk halaman berikutnya.

**Status.** Kode frontend menyediakan pratinjau, cetak, dan unduhan menggunakan data dan pengaturan dari server.

Jika data siswa dan nilai gagal dimuat, halaman menampilkan pesan kegagalan, bukan menyimpulkan bahwa tidak ada siswa. Periksa koneksi dan muat ulang sebelum membuat keluaran.

**Bukti kode:** Halaman menyiapkan data siswa dan memakai komponen pratinjau, template cetak, serta fungsi unduh PDF. Keberadaan komponen tidak membuktikan tampilan cetak dan hasil massal sesuai pada browser atau printer tertentu.

1. Buka **Raport**. Admin dapat menyaring **Kelas** dan **Bagian**. Wali Kelas melihat rombel asuhnya. Gunakan pencarian untuk menemukan siswa.
2. Klik **Pratinjau Raport** di baris siswa. Periksa kop, biodata, nilai, tanggal, dan tanda tangan. Gunakan panah untuk pindah ke siswa lain dalam rombel yang sama.
3. Admin dapat memilih **Unduh Raport PDF**. Wali dapat memilih **Simpan PDF**, lalu pilih printer atau **Save as PDF** pada dialog cetak.
4. Sebelum cetak atau unduh massal, periksa filter. Aksi massal menyertakan seluruh hasil filter, termasuk halaman tabel lain. Gunakan **Unduh Leger Excel** atau **Cetak Leger (PDF)** untuk rekap.

Admin dapat mengubah nama dan jenis kelamin siswa melalui **Edit Siswa**, termasuk ketika Leger terkunci. Jika data yang diedit telah berubah sejak modal dibuka, penyimpanan ditolak; tutup modal, muat ulang dan periksa data terbaru. Tombol **Hapus Siswa** mengakhiri keanggotaan siswa pada rombel dan periode tersebut hanya saat Leger tidak terkunci; nilai dan riwayatnya tetap disimpan. Wali Kelas tidak dapat mengubah identitas atau mengakhiri keanggotaan dari halaman ini; biodata yang menjadi kewenangannya dikelola di Data Siswa.

**Keputusan pemilik:** perubahan identitas dan pengakhiran keanggotaan melalui halaman Raport tetap menjadi wewenang Admin; Wali Kelas mengelola biodata sesuai haknya melalui Data Siswa.

**Contoh.** Untuk satu siswa, cari NIS-nya, cek nama pada pratinjau, lalu unduh atau cetak. Untuk seluruh `7A`, kosongkan pencarian nama dan pastikan filter menunjukkan `7A` sebelum memilih aksi massal.

Halaman menyiapkan pilihan siswa, lalu komponen raport membentuk dokumen A4. [Halaman Raport](../../frontend/src/app/cetak-raport/page.jsx) · [Pratinjau](../../frontend/src/components/raport/RaportPreviewModal.jsx) · [Template cetak](../../frontend/src/components/raport/PrintableRaport.jsx) · [Unduhan PDF](../../frontend/src/lib/downloadRaportPdf.js)

**Periksa data pendukung sebelum cetak.** Modal kelengkapan menunjukkan siswa dan isian yang kosong sebelum cetak, unduh, atau penerbitan. Bagian yang ditetapkan wajib oleh Admin menahan proses; jika bagian yang kosong tidak diwajibkan, petugas dapat melanjutkan. Jika pemeriksaan ke server menemukan aturan atau data pendukung berubah, muat ulang data dan periksa kembali. Angka nol yang tersimpan dihitung terisi dan tetap ditampilkan sebagai nol. Data versi lama mungkin sudah mengandung nol bawaan; sistem tidak dapat memastikan apakah nol tersebut pernah dikonfirmasi, sehingga Wali perlu memeriksanya kembali. Uji terhubung menggunakan data sintetis memeriksa peringatan, pemanggilan cetak, unduh PDF, dan penerbitan; hasil printer fisik belum diuji.

Jika logo atau tanda tangan yang terpasang gagal dimuat, cetak atau unduhan dihentikan dan aplikasi menampilkan pesan. Periksa gambar pada Pengaturan, simpan ulang jika diperlukan, lalu coba lagi. Gambar yang memang belum dipasang tidak dianggap gagal dimuat; periksa kelengkapan dokumen sebelum dibagikan.

**Keputusan pemilik, 18 Desember 2026 — butir 8 disetujui:** sebelum dan sesudah penyiapan cetak atau unduh, browser memeriksa ulang aturan kelengkapan dan data pendukung ke server. Jika keduanya tetap sesuai, proses dapat dilanjutkan. Jika berubah atau pemeriksaan gagal, keluaran ditahan dan petugas diminta memuat ulang serta memeriksa data terbaru. Contoh: Wali A menyiapkan raport sementara Admin B mengubah catatan siswa; bila pemeriksaan menemukan perubahan tersebut, Wali A perlu memuat ulang sebelum mencoba kembali. Pemeriksaan tidak mengunci pekerjaan pengguna lain dan tidak menjamin tidak ada perubahan setelah pemeriksaan terakhir. Persetujuan ini mempertahankan alur tersebut dan tidak menyatakan pengujian baru telah dilakukan.

Jika data NIPY atau tanda tangan Wali lama berbeda antarperiode, pratinjau tetap dapat diperiksa, tetapi cetak, unduh, dan penerbitan baru ditahan sampai Wali memeriksa dan menyimpan pilihan pada Pengaturan. Jika pengaturan Wali gagal dimuat, keluaran baru juga ditahan; muat ulang data terlebih dahulu. Arsip yang sudah diterbitkan tetap dapat dibaca sesuai hak akses dan tidak berubah.

Jika unduhan atau pembuatan PDF arsip gagal karena gambar raport tidak berhasil dibentuk, periksa pratinjau dan coba kembali. Sistem menolak hasil render dengan dimensi nol atau tidak valid; ukuran gambar yang valid saja belum menjamin isi PDF sesuai, sehingga hasilnya tetap perlu diperiksa.

**Arsip Raport.** Pilih satu kelas dan bagian, lalu klik ikon **Arsip Raport** pada toolbar. Wali yang bertugas sebagai pelaksana utama atau Admin memilih **Siapkan penerbitan**, mencentang **Data raport sudah sesuai dan siap diterbitkan** sekali untuk seluruh daftar siswa, lalu memilih **Terbitkan dan arsipkan**. Pratinjau dapat dibuka bila diperlukan; tidak wajib dibuka satu per satu. Leger harus terkunci dan data wajib harus lengkap; konfirmasi tidak melewati pemeriksaan otomatis. Penerbitan versi berikutnya memerlukan alasan. Daftar menandai versi rombel dan status tiap siswa dalam rombel tersebut; arsip di rombel lain tidak otomatis dianggap sebagai pengganti. Wali hanya dapat mengakses rombel dan periode yang sedang ditugaskan. Penerbitan oleh Wali telah diuji pada browser dan database sintetis; penyederhanaan label konfirmasi tanggal 19 Desember 2026 belum diuji ulang dengan petugas pada browser operasional.

Daftar versi arsip menampilkan waktu penerbitan dalam WIB, misalnya **19 Des 2026, 14.05 WIB**, sama bagi seluruh petugas tanpa mengikuti zona waktu perangkat. API/database tetap menyimpan UTC; tanggal pembagian raport dan PDF yang sudah terbit tidak berubah.

**PDF arsip dan koreksi, diperbarui 21 Desember 2026:** unduhan suatu versi memakai PDF yang disimpan saat versi itu diterbitkan. Setelah nilai dikoreksi dan Leger dikunci ulang, aplikasi otomatis menerbitkan versi terbaru dengan alasan koreksi otomatis. Versi sebelumnya tetap disimpan sampai dihapus melalui kewenangan penghapusan arsip. Perubahan pengaturan atau template saja tidak langsung membuat versi arsip baru. Unduhan biasa dari data terbaru pada halaman Raport mengikuti data dan template saat dibuat, sedangkan memilih versi historis di Arsip mengambil PDF versi tersebut.

**Jika PDF arsip yang tersimpan gagal pemeriksaan keutuhan.** Unduhan dihentikan dan modal menampilkan nama siswa, NIS, versi, ID penerbitan serta alasan yang terdeteksi. Contoh: **Arsip raport Siswa Fiktif (NIS UJI001), versi 2, ID penerbitan 17: isi berkas tidak lengkap: terbaca 10 dari 20 byte yang tercatat.** Aplikasi tidak mengunduh PDF sebagian dan tidak menggantinya otomatis dengan PDF dari data terbaru. Hubungi Admin untuk memeriksa atau memulihkan PDF asli melalui prosedur cadangan. Arsip siswa lain dan versi lain tidak diubah oleh penolakan. Pesan ini hanya menyatakan ketidaksesuaian yang terdeteksi; gangguan koneksi/database tidak otomatis disebut arsip rusak. Pemeriksaan pesan pada browser operasional dan pemulihan cadangan sekolah tetap dicatat pada TL-25C.

**Jika PDF ditolak saat penerbitan.** Modal arsip menampilkan nama, NIS dan alasan yang terdeteksi, misalnya **PDF raport Siswa Fiktif (NIS UJI001): terdapat 2 halaman; template raport saat ini memerlukan 1 halaman A4 per siswa.** Server memeriksa struktur berkas, password/enkripsi, jumlah serta ukuran halaman sebelum menyimpan versi baru. Untuk kesalahan berkas, siapkan ulang penerbitan lalu coba kembali. Jika penyebab rinci tidak dapat dipastikan, pesan menyebutkan batas tersebut tanpa menebak bahwa tulisan buram atau nilai salah. Satu PDF yang ditolak membatalkan seluruh transaksi penerbitan tersebut; arsip sebelumnya tidak diubah. Pemeriksaan struktur tidak menggantikan pemeriksaan data dan tampilan oleh petugas.

Logo kop wajib tersedia dan valid sebelum penerbitan. Jika belum ada atau tidak valid, Admin perlu mengunggahnya melalui Pengaturan Raport, lalu petugas menyiapkan kembali pratinjau. Persyaratan ini tidak dengan sendirinya membuktikan hasil visual PDF sudah benar.

**Keputusan pemilik:** hentikan cetak atau unduh jika logo atau tanda tangan yang telah dipasang gagal dimuat, dan tampilkan alasan agar petugas dapat memperbaikinya. Logo wajib untuk penerbitan arsip; tanda tangan yang belum dipasang masih opsional sesuai aturan penerbitan saat ini.

Jika hasil penerbitan belum pasti, pilih **Periksa hasil proses** atau **Ulangi proses yang sama**. Catat ID yang ditampilkan jika perlu memeriksa status dari perangkat lain dengan akun yang sama. PDF yang belum diterima server hanya dapat diulang dari profil browser asal; hasil belum tersedia tidak membuktikan proses berhenti. PDF sementara dapat diakses pengguna profil browser dan dihapus setelah hasil pasti. Jika versi template berubah setelah pratinjau disiapkan, penerbitan ditolak; batalkan pratinjau dan siapkan kembali. Server tidak memverifikasi kesesuaian visual PDF dengan snapshot. Periksa data dan dokumen sebelum dibagikan. [Aturan dan batas arsip](../aturan-penerbitan-dan-arsip-raport.md)

**Cek hasil.** Periksa satu halaman A4 per siswa. Uji satu raport dan keluaran massal, termasuk catatan panjang serta tanda tangan. [Rincian kontrol](../perilaku-frontend-radister.md#raport-dan-pratinjau)

## Ukuran berkas PDF

Pada modal kelengkapan, tanda `*` berada pada daftar bagian yang wajib diisi **di modal tersebut**, bukan penanda kolom pada halaman Leger. Pesan mengarahkan petugas membuka menu Leger untuk melengkapi nilai dan data wajib yang disebutkan pada daftar siswa.

**Nilai mapel wajib lengkap.** Sebelum cetak, unduh PDF, atau penerbitan baru, setiap siswa harus mempunyai nilai raport lebih dari 0 sampai 100 untuk seluruh mapel aktif yang dicetak. Nilai kosong, `-`, 0, atau tidak valid menahan proses, tanpa bergantung pada pengaturan ON/OFF data pendukung. Modal **Nilai raport belum lengkap** menyebutkan nama siswa, NIS, kelas dan mapel, menandainya sebagai wajib, serta tidak menyediakan tombol **Lanjutkan**. Perbaiki nilai di Leger atau melalui alur setor nilai, lalu ulangi. Nilai di bawah KKM yang lebih dari 0 tetap diterima; angka 0 pada ketidakhadiran tetap dianggap terisi. Yang diperiksa adalah nilai akhir pada raport, bukan kewajiban mengisi seluruh komponen UH. Penerbitan arsip juga memeriksa nilai di server; arsip PDF yang sudah terbit tidak diubah.

**Unduh semua raport per kelas (Admin).** Sebelum menekan **Unduh Semua Raport PDF**, pilih filter **Kelas** dan **Bagian**, misalnya 7 dan A. Tanpa pilihan satu kelas yang valid, aplikasi menampilkan modal **Pilih Kelas Terlebih Dahulu** dan tidak memulai unduhan. Memilih tingkat saja belum cukup. Setelah keduanya dipilih, unduhan mencakup seluruh siswa hasil filter/pencarian pada kelas tersebut, termasuk halaman tabel lainnya.

**Loading unduhan PDF (Admin).** Tombol unduh satu siswa maupun seluruh hasil filter membuka modal **Menyiapkan unduhan PDF** sejak pemeriksaan data pendukung sampai PDF diserahkan ke browser. Saat pembuatan PDF berjalan, indikator loading pada tombol tetap tampil. Modal menahan klik halaman, perpindahan fokus dengan Tab dan penutupan dengan Escape selama proses. Jika ditemukan data belum lengkap, loading ditutup agar modal kelengkapan dapat digunakan. Jika proses gagal, loading ditutup dan alasan kegagalan ditampilkan; pengguna dapat mencoba kembali. Selesainya modal berarti berkas telah diserahkan ke browser, bukan konfirmasi bahwa penyimpanan berkas ke disk sudah selesai.

PDF menyimpan teks dan garis tabel secara langsung. Logo serta tanda tangan disesuaikan dengan ukuran tampil sekitar 300 dpi dan dikompresi sebagai PNG; gambar kecil tidak diperbesar dan transparansi tetap dipertahankan. Gambar asli pada pengaturan serta PDF arsip yang sudah terbit tidak diubah. Pengaturan ini berlaku pada unduhan baru dan pembuatan PDF untuk penerbitan baru.

Ukuran sekitar 400 KB adalah sasaran, bukan ukuran tetap. Sampel sintetis bergambar pindai turun menjadi sekitar 428 KiB; sampel gambar kecil sekitar 334 KiB. Hasil dapat berbeda menurut isi, font dan aset yang digunakan. Setelah perubahan kode renderer, jalankan ulang backend Go agar sidik template terbaru dimuat; muat ulang halaman lalu unduh kembali. Arsip tetap menampilkan Template sinkron jika kode frontend dan backend sudah sesuai.

Pemilik menerima tampilan Foxit yang jernih sebagai pengganti syarat pengujian printer untuk butir ukuran PDF pada 14 Desember 2026. Ini adalah keputusan penerimaan, bukan bukti bahwa printer sudah diuji. Pemeriksaan fisik lainnya mengikuti daftar pekerjaan.

Header tabel nilai pada PDF mengikuti sel gabungan dua baris: kolom No., Mata Pelajaran, KKM dan Ketercapaian mempunyai garis vertikal utuh. Garis tengah hanya memisahkan Nilai dari Angka/Huruf. Perbaikan berlaku pada PDF yang dibuat ulang; arsip yang sudah diterbitkan tetap mempertahankan berkas sebelumnya.

## Predikat Akhlak dan Kepribadian

Raport menampilkan predikat sebelum keterangan pada Kelakuan/Ketaatan, Kerajinan/Disiplin dan Kerapian/Kebersihan: **A — Sangat Baik**, **B — Baik**, **C — Cukup**, atau **D — Kurang**. Predikat mengikuti keterangan yang dipilih pada Leger dan disimpan server; perubahan ini tidak mengubah isian atau angka yang sudah tersimpan. Isian kosong tetap ditampilkan sebagai tanda kosong, sedangkan keterangan khusus yang tidak cocok dengan empat pilihan tetap ditampilkan tanpa menebak predikat.

Format yang sama digunakan pada pratinjau, cetak, unduhan PDF dan PDF penerbitan baru. PDF arsip yang sudah diterbitkan tetap utuh. Setelah pembaruan kode, jalankan ulang backend Go untuk memuat sidik template baru, lalu muat ulang halaman Raport.
