# Rancangan penghapusan akun guru dan pengelolaan riwayat siswa

Tanggal: 14 Desember 2026.

**Status:** rancangan akun guru diterapkan pada backend dan modal Guru Mapel; penanganan riwayat siswa masih berupa usulan. Dokumen ini tidak mengubah data operasional.

## 1. Tujuan dan batas pekerjaan

1. Admin dapat menghapus akses login guru yang tidak lagi mengajar meskipun guru mempunyai riwayat nilai.
2. Nilai, arsip raport, identitas pembuat dan riwayat penugasan tetap dapat dibaca.
3. Riwayat keanggotaan siswa tidak memenuhi daftar siswa aktif atau dimuat seluruhnya sekaligus.
4. Data salah input yang belum digunakan dapat dibersihkan secara terarah.

Tidak mencakup integrasi SI-MATSAMA, penghapusan massal data sekolah, perubahan rumus nilai, atau penghapusan otomatis berdasarkan umur data.

## 2. Kondisi yang sudah ada

### Guru

Layanan penghapusan masih menggabungkan penghapusan identitas guru, akun dan penugasan. Pemeriksaan riwayat dapat menolak seluruh tindakan. Akibatnya akun login tidak dapat dihapus meskipun kebutuhan Admin hanya menghentikan akses guru.

Sumber: [layanan penghapusan guru](backend/services/teacher_delete.go), [controller guru](backend/controllers/siswa/guru.go), dan [halaman Guru Mapel](frontend/src/app/guru-mapel/page.jsx). Implementasi baru memakai status akun `aktif=FALSE`, mencabut sesi, mengosongkan kredensial sandi tersimpan, dan mengakhiri penugasan mapel; baris identitas guru tetap ada.

### Siswa

- Tombol hapus mengubah keanggotaan kelas pada periode terpilih menjadi tidak aktif; identitas siswa tidak dihapus.
- Pengakhiran yang benar-benar mengubah status aktif menjadi tidak aktif menambah satu catatan riwayat.
- Mengulang pengakhiran saat sudah tidak aktif tidak menambah catatan baru.
- Menambahkan kembali siswa ke kelas dan periode yang sama mengaktifkan keanggotaan lama serta menandai riwayat pengaktifan kembali.
- Jika siswa kemudian dikeluarkan lagi, muncul catatan kejadian baru. Ini merupakan perubahan status yang berbeda, bukan salinan biodata siswa.
- API riwayat saat ini membaca seluruh kejadian pada periode terpilih; modal menampilkan kejadian tersebut tanpa pagination server.

Sumber: [layanan siswa](backend/services/student_management.go), [controller riwayat](backend/controllers/siswa/manage.go), [skema riwayat](backend/migrations/016_riwayat_keanggotaan.sql), dan [halaman Data Siswa](frontend/src/app/data-siswa/page.jsx).

## 3. Rancangan akun guru

### 3.1 Pisahkan tiga jenis data

**Kasus yang ditemukan pada daftar saat ini.** Aris Fadhilah, Eko Dewi Nugroheti, Jazilatun Na'imah, Mar'atus Sholehah, Moh. Harun Al Rosyid, Moh. Ngainun Naim, Mutmaina dan Waras adalah identitas tujuan dari penggabungan guru yang sebelumnya disetujui. Backend lama menolak penghapusan gabungan jika guru muncul sebagai sumber atau tujuan pada `penggabungan_identitas_guru`. Perlindungan ini menjaga rujukan riwayat, tetapi pesan yang terlihat oleh Admin tidak menjelaskan penyebabnya. Jumlah penugasan pada tabel juga merupakan penugasan aktif; itu tidak membuktikan bahwa akun pernah login sebagai Wali atau pernah menerbitkan raport.

Dengan rancangan baru, relasi penggabungan tetap dipertahankan sebagai riwayat identitas, tetapi tidak boleh menghalangi pencabutan akses login. Yang ditolak adalah penghapusan fisik identitas/riwayat, bukan penonaktifan akun.

| Data | Perlakuan saat akses login dihapus |
| --- | --- |
| Akses login: username, sandi, sesi dan sarana pemulihan | Tidak dapat dipakai untuk masuk atau memulihkan akses lagi. Sesi dan proses pemulihan yang masih aktif dicabut. |
| Identitas guru: ID, nama, kode kurikulum | Tetap tersimpan untuk menghubungkan riwayat. Guru dikeluarkan dari daftar pilihan guru aktif. |
| Penugasan, nilai dan arsip | Penugasan aktif diakhiri; hubungan historis dan nilai tetap disimpan. Raport yang telah diarsipkan tidak ditulis ulang. |

**Penghapusan akses login tidak harus berarti menghapus baris akun secara fisik.** Jika riwayat penerbitan atau aktivitas masih menunjuk ID akun, pertahankan baris teknis tanpa akses autentikasi. Kredensial yang tersimpan untuk ditampilkan Admin harus dihapus atau dibuat tidak dapat digunakan. Skema teknis perlu diperiksa saat implementasi; jangan menghapus rujukan riwayat dengan paksa.

Akun Admin yang juga terhubung ke identitas guru tidak boleh kehilangan akses Admin melalui tindakan di Guru Mapel. Kasus tersebut ditolak dengan pesan khusus dan diarahkan ke pengelolaan Admin.

### 3.2 Modal Hapus pada baris dan toolbar

Pertahankan satu tombol Hapus dan dua pilihan berikut:

1. **Hapus penugasan saja** — mengakhiri penugasan mapel pada periode yang dipilih; akun login tetap dapat digunakan dan tugas wali tetap ada.
2. **Hapus akses akun dan akhiri penugasan** — mencabut akses login dan seluruh penugasan aktif mapel/wali di semua periode; identitas dan seluruh riwayat tetap ada. Konfirmasi harus menyatakan cakupan seluruh periode secara jelas.

Pilihan kedua menggantikan penghapusan gabungan yang sekarang mencoba menghapus identitas guru. Keberadaan nilai lama saja tidak menjadi alasan penolakan. Penguncian Leger tidak boleh menghalangi pencabutan akses login; perubahan hubungan penugasan tetap harus menjaga kunci dan riwayat akademik. Penugasan wali yang masih disimpan sebagai hubungan historis tidak boleh lagi memberi hak akses atau menghalangi penunjukan wali pengganti.

Guru yang sudah tidak aktif tidak muncul pada tabel aktif atau pilihan tambah penugasan. Statusnya dapat dilihat melalui filter **Tidak aktif**. Guru dengan kode yang sama tidak dibuat menjadi identitas baru saat ditambahkan kembali; Admin diminta memeriksa identitas lama sebelum mengaktifkan akses baru. Aktivasi kembali membuat akses baru secara eksplisit dan tidak memulihkan sandi lama.

### 3.3 Penyimpanan dan kegagalan

- Periksa ulang hak Admin, identitas guru dan perubahan data sejak modal dibuka.
- Simpan pencabutan akses, pengakhiran penugasan dan status guru dalam satu transaksi per guru. Untuk banyak guru, tampilkan hasil masing-masing.
- Gunakan idempotensi: pengulangan tindakan yang sama tidak membuat pengakhiran atau catatan keberhasilan ganda.
- Tahan navigasi melalui modal loading selama proses. Jika hasil belum pasti, periksa status operasi sebelum mencoba lagi.
- Catat siapa yang melakukan dan waktunya, tanpa sandi, token atau isi pemulihan akun.

Contoh pesan berhasil: **“Akses login Ah. Fauzi telah dihapus dan penugasan aktif diakhiri. Identitas, nilai dan arsip tetap tersimpan.”**

### 3.4 Kriteria selesai

1. Guru yang memiliki nilai lama dapat kehilangan akses login tanpa menghapus nilai.
2. Sesi lama, sandi lama dan pemulihan lama tidak dapat digunakan lagi.
3. Guru tidak aktif tidak memperoleh akses dari hubungan mapel/wali lama dan tidak muncul sebagai pilihan guru aktif.
4. Guru pengganti dapat ditugaskan tanpa mengubah atribusi nilai atau arsip terdahulu.
5. Pengulangan, kegagalan transaksi dan perubahan oleh Admin lain diuji dengan data dummy.
6. Penghapusan akses akun Admin melalui halaman ini ditolak dengan jelas.

Kriteria akun guru sudah diterapkan pada layanan `DeactivateTeacherAndAssignments`; pengujian integrasi dengan data dummy tetap diperlukan sebelum menandai butir pekerjaan sebagai selesai.

## 4. Usulan pengelolaan riwayat keanggotaan siswa

### 4.1 Bedakan pengakhiran keanggotaan dan data salah input

| Kondisi | Tindakan yang diusulkan |
| --- | --- |
| Siswa pindah kelas, keluar, atau tidak mengikuti periode tersebut | Akhiri keanggotaan; simpan identitas, kelas/periode lama dan data akademik. |
| Salah memasukkan siswa ke kelas, belum ada data akademik terkait | Izinkan hapus permanen keanggotaan yang salah setelah pemeriksaan server dan konfirmasi. Identitas siswa tetap ada bila dipakai di tempat lain. |
| Identitas siswa sepenuhnya salah input, belum digunakan pada kelas/periode lain dan tidak memiliki data akademik atau rujukan penting | Izinkan hapus permanen identitas beserta data salah input yang diperiksa, melalui konfirmasi terpisah. |
| Ada nilai, draft, setoran, data pendukung raport atau arsip terkait | Jangan hapus permanen melalui pembersihan salah input. Akhiri keanggotaan dan pertahankan riwayat. |

Pemeriksaan harus dilakukan di server dalam transaksi, termasuk data yang mungkin ditambahkan Admin lain setelah modal dibuka. Jika ditolak, sebutkan NIS, kelas/periode dan jenis data penghalang. Jangan hanya menampilkan “data memiliki riwayat”. Jangan menebak siswa duplikat hanya berdasarkan nama.

**Hapus permanen bukan tindakan otomatis untuk setiap siswa yang dikeluarkan.** Penghapusan salah input tetap tercatat sebagai aktivitas Admin seperlunya, tanpa menyalin seluruh biodata ke log. Rincian retensi log mengikuti kebijakan aktivitas yang sudah disetujui, bukan ditetapkan ulang oleh dokumen ini.

### 4.2 Cegah tampilan riwayat menumpuk

1. Daftar utama tetap hanya menampilkan keanggotaan aktif pada periode terpilih.
2. Tampilan Riwayat diringkas menjadi **satu baris per siswa–kelas–periode**, berisi NIS, nama, kelas, status terkini, waktu pengakhiran terakhir dan jumlah kejadian.
3. Admin membuka detail untuk melihat urutan pengakhiran dan pengaktifan kembali; kejadian lama tidak seluruhnya ditampilkan di tabel ringkasan.
4. Gunakan pencarian NIS/nama, filter kelas/status dan pagination server dengan awal 10 baris per halaman. Detail kejadian juga dibatasi per halaman.
5. Simpan keanggotaan sebagai satu hubungan siswa–kelas–periode yang statusnya dapat berubah. Jangan membuat identitas siswa baru setiap pengaktifan kembali.
6. Tambahkan kejadian hanya ketika status benar-benar berubah; pengulangan kiriman yang sama tidak menambah kejadian.

Contoh: NIS `990001` dikeluarkan dari 7A, diaktifkan kembali, lalu dikeluarkan lagi pada periode yang sama. Tabel ringkasan tetap memuat **satu baris**, berstatus tidak aktif. Detail menunjukkan dua pengakhiran serta pengaktifan kembali di antaranya.

### 4.3 Penyimpanan jangka panjang

Riwayat yang sah memang akan bertambah sepanjang tahun ajaran. Itu diperlukan untuk penelusuran; yang perlu dihindari adalah duplikasi dan pemuatan semua riwayat sekaligus. Riwayat keanggotaan berisi hubungan dan waktu kejadian, bukan salinan PDF setiap kali siswa dikeluarkan. Ukuran aktual harus diukur sebelum membuat kebijakan pembersihan berdasarkan kapasitas.

Jangan menjadwalkan penghapusan otomatis riwayat atau arsip raport. Arsip raport tetap disimpan sesuai keputusan pemilik sampai dihapus manual melalui prosedur arsip tersendiri. Penghapusan keanggotaan salah input tidak boleh ikut menghapus arsip raport.

### 4.4 Kriteria selesai jika usulan siswa disetujui

1. Pengulangan hapus pada siswa tidak aktif tidak menambah riwayat.
2. Siklus keluar–aktif kembali–keluar tampil satu baris ringkasan dengan detail yang benar.
3. Pagination/filter dikerjakan server, tanpa mengambil seluruh riwayat dahulu.
4. Data salah input tanpa ketergantungan dapat dihapus permanen sesuai cakupan konfirmasi.
5. Data dengan ketergantungan ditolak secara spesifik, tanpa perubahan sebagian.
6. Penghapusan pada satu kelas/periode tidak menghapus keanggotaan periode lain atau arsip.

## 5. Urutan penerapan setelah rancangan ditetapkan

1. Pisahkan pencabutan akses login guru dari penghapusan identitas, termasuk relasi sesi, pemulihan dan atribusi riwayat.
2. Sesuaikan modal Hapus baris/toolbar serta tampilan guru tidak aktif; uji alur guru dengan riwayat.
3. Setelah usulan siswa disetujui, kerjakan ringkasan dan pagination riwayat terlebih dahulu.
4. Tambahkan pembersihan permanen salah input siswa dengan pemeriksaan ketergantungan.
5. Perbarui dokumentasi perilaku dan catat bukti uji aktual. Jangan mencentang pekerjaan implementasi hanya karena rancangan ini telah ditulis.
