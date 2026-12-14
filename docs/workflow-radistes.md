# Alur Penggunaan RADISTER

**Cakupan:** urutan penggunaan dan hasil yang diharapkan. Alur ini bukan bukti integrasi menyeluruh; periksa status penyimpanan dan integrasi pada [panduan menu](menu/README.md) sebelum melakukan uji lintas akun atau perangkat.

Ikuti panduan ini dari persiapan satu rombel sampai cetak raport STS. **Rombel** adalah kelompok belajar seperti **8A**. Jika pilihan dipisah, gunakan **Kelas 8** dan **Bagian A**.

| Urutan | Penanggung jawab                          | Hasil yang diperiksa sebelum lanjut                        |
| ------ | ----------------------------------------- | ---------------------------------------------------------- |
| 1      | Admin                                     | Periode, rombel, mapel, dan penugasan sesuai.              |
| 2      | Guru Mapel atau Wali Kelas yang mengajar  | Setoran tiap rombel dan mapel berstatus **Sudah dikirim**. |
| 3      | Wali Kelas, dibantu Admin bila diperlukan | Nilai Leger dan data pendukung sudah diperiksa.            |
| 4      | Admin atau Wali Kelas                     | Pratinjau sesuai dan raport A4 siap dicetak atau diunduh.  |

Commit `5ba399b` tetap menjadi acuan frontend, dengan perubahan yang telah diminta atau didelegasikan pemilik sepanjang pengembangan. Perbedaan dan batas pemeriksaannya dicatat dalam [perbandingan acuan](perbandingan-acuan-satu-rombel.md) dan [daftar persetujuan](../DAFTAR-PERSETUJUAN-UNTUK-DITINJAU.md). Untuk rincian tiap tombol, gunakan [Cara Kerja Frontend dan Panduan Uji](perilaku-frontend-radister.md). Untuk urutan pengembangan backend dan aturan persetujuan perubahan frontend, gunakan [Master Plan Backend Go](../master%20plan.md).

Untuk langkah dan letak kode per menu, buka [Panduan Menu RADISTER](menu/README.md).

**Batas operasional:** draft, setoran, nilai Leger, data pendukung siswa, katalog mapel, pengaturan raport dan tanda tangan disimpan di server. Uji lintas sesi dilakukan dengan data sintetis dan belum menggantikan pemeriksaan sekolah sebelum pemakaian resmi.

## Sebelum penggunaan pertama

1. Siapkan database dan konfigurasi, lalu jalankan backend Go dengan `go run main.go` dari folder `backend/`. Migrasi berjalan otomatis dan Admin dibuat jika belum ada.
2. Jalankan frontend Next.js dan login menggunakan akun yang tersedia. Pada pemasangan baru tanpa kredensial khusus, gunakan username `jipau` dan password `jipau123`, lalu segera ubah password melalui Profil.
3. Peran portal mengikuti akun dan penugasan di server. [Panduan startup dan akun uji](../backend/README.md#login-portal-dan-halaman-setup)

## Berikan sandi kepada guru

1. Masuk sebagai **Admin**. Pada **Data Master → Wali Kelas** atau **Guru Mapel**, simpan atau impor penugasan untuk membuat akun guru yang belum ada. Akun yang sudah ada digunakan kembali; kedua menu memakai akun guru yang sama.
2. Temukan guru dan periksa kolom **Username**. Jika perlu menerbitkan sandi baru untuk akun yang sudah ada, gunakan **Reset Sandi** dan konfirmasi. Sandi lama berhenti berlaku dan guru keluar dari sesi yang sedang aktif.
3. Klik ikon mata untuk melihat sandi. Berikan username dan sandi langsung kepada guru yang bersangkutan. Sandi tersimpan terenkripsi dan dapat dilihat kembali oleh Admin setelah login ulang.
4. Guru dapat mengganti username dan password melalui **Profil**. Password berlaku sampai diubah atau direset. Password lama yang sebelumnya hanya disimpan sebagai hash tidak dapat ditampilkan; Admin perlu memakai **Reset Sandi** sekali untuk menerbitkan password baru.

## Pemulihan password Admin

Siapkan bagian ini saat Anda masih bisa masuk ke RADISTER. Nanti, jika lupa password, Anda perlu memasukkan **dua kode**. Kode pertama selalu diambil dari Google Authenticator di HP. Kode kedua boleh diambil dari email atau dari kode cadangan yang Anda simpan.

| Yang Anda punya                         | Pilihan yang dipakai                                                     |
| --------------------------------------- | ------------------------------------------------------------------------ |
| HP dan kode cadangan yang disimpan      | Pilih **Kode cadangan**. Kode cadangan hanya bisa dipakai sekali.        |
| HP dan email pemulihan yang bisa dibuka | Pilih **Kode email**. Kode yang dikirim ke email berlaku selama 5 menit. |

### 1. Aktifkan Google Authenticator

1. Masuk sebagai **Admin**. Klik nama akun di kanan atas, lalu pilih **Keamanan Akun**. Untuk mengganti password saat masih bisa masuk, pilih **Profil** dan isi bagian **Ganti Password Akun**.
2. Klik **Siapkan Google Authenticator**. Masukkan password yang biasa Anda pakai untuk masuk, lalu klik **Lanjutkan**.
3. Buka Google Authenticator di HP dan pakai aplikasi itu untuk memindai gambar kotak **QR** di layar RADISTER. Jika kamera tidak bisa memindai gambar, salin kunci yang tertulis di bawahnya dan pilih **berbasis waktu** di Google Authenticator.
4. Masukkan 6 angka yang ditampilkan Google Authenticator ke RADISTER, lalu klik **Aktifkan Authenticator**. Kode 6 angka ini akan berganti setiap 30 detik dan tetap muncul meski HP tidak tersambung ke internet.
5. Simpan **kode cadangan** yang muncul di tempat aman dan terpisah dari HP. Kode ini hanya ditampilkan sekali. Setelah menyimpannya, klik **Saya Sudah Menyimpan Kode**.

### 2. Verifikasi email pemulihan

1. Jika tertulis **SMTP belum dikonfigurasi**, pengiriman email RADISTER belum disiapkan. Anda tetap bisa memakai Authenticator dan kode cadangan untuk reset. [Cara menyiapkan pengirim email](../backend/README.md#tambahkan-otp-email)
2. Di halaman **Keamanan Akun**, klik **Verifikasi Email Pemulihan** pada kartu **Email Pemulihan**. Jika email sudah terdaftar dan ingin diganti, klik **Ganti Email Pemulihan**.
3. Di form **Verifikasi Alamat Email Pemulihan**, isi alamat email yang akan menerima kode, password RADISTER saat ini, dan kode Authenticator yang baru muncul. Klik **Kirim Kode ke Email**.
4. Di form **Masukkan Kode dari Email**, ketik 6 angka dari pesan RADISTER, lalu klik **Verifikasi Email**. Jika berhasil, alamat email Anda akan tampil di **Pengaturan Pemulihan Akun Admin**.

### 3. Reset password saat lupa

1. Di layar masuk, klik **Lupa Password Admin**, lalu isi username.
2. Jika memakai email, pilih **Kode email**, klik **Kirim kode email**, lalu masukkan kode dari kotak masuk. Jika memakai kode cadangan, pilih **Kode cadangan** dan masukkan kode yang pernah Anda simpan.
3. Masukkan juga kode 6 angka yang sedang tampil di Google Authenticator. Buat password baru minimal 8 karakter, ketik lagi untuk memastikan keduanya sama, lalu klik **Reset Password**.
4. Setelah berhasil, akun akan keluar dari semua perangkat. Klik **Kembali ke Login** dan masuk dengan password baru.
5. Jika reset tadi memakai kode cadangan, buka **Keamanan Akun** dari menu akun, lalu klik **Buat Kode Cadangan Baru**. Masukkan password yang sekarang dipakai dan kode Authenticator yang baru muncul. Simpan kode cadangan penggantinya.

### Jika kode gagal atau tidak diterima

- **Kode Authenticator ditolak.** Pilih akun RADISTER di aplikasi dan tunggu sampai kodenya berganti. Jika masih gagal, cek apakah waktu otomatis di HP sudah aktif.
- **Kode email belum masuk.** Cek kotak masuk dan spam. Tunggu satu menit sebelum meminta kirim ulang. Pakai kode dari email yang paling baru. Jika email tidak bisa dibuka, pakai Authenticator dan kode cadangan.
- **HP yang berisi Authenticator hilang.** Minta bantuan pengelola RADISTER untuk mengganti password. Setelah bisa masuk, siapkan kembali Authenticator dan email pemulihan. [Cara reset darurat](../backend/README.md#pemulihan-darurat-lewat-terminal)

### Ganti HP Authenticator dan lihat riwayat aktivitas

- Di **Keamanan Akun**, pilih **Ganti HP Authenticator**. Isi password RADISTER dan kode yang sedang tampil di HP lama, lalu pilih **Verifikasi HP Lama**. Pindai QR di HP baru, isi kode dari HP baru, lalu pilih **Konfirmasi HP Baru** dalam 10 menit. Simpan kode cadangan baru yang muncul. Kode HP lama dan kode cadangan lama berhenti berlaku setelah konfirmasi berhasil. Jika HP lama hilang, gunakan jalur reset darurat lewat terminal. [Cara reset darurat](../backend/README.md#pemulihan-darurat-lewat-terminal)
- Di dropdown akun Admin, pilih **Aktivitas Akun**. Daftar menampilkan maksimal 200 kejadian milik Admin yang masuk: login dan perubahan sandi berhasil sejak fitur aktif, serta pemulihan berhasil yang tercatat. Percobaan gagal dan aktivitas lain belum dicatat. [Rincian](menu/04-riwayat-aktivitas.md)

## 1. Admin menyiapkan periode dan data

### A. Isi pengaturan raport

1. Masuk sebagai **Admin**, lalu buka **Pengaturan**. Kartu **Tahun Aktif** di Dashboard juga membuka halaman ini.
2. Pada kartu **Kop Surat Resmi Lembaga**, isi identitas madrasah dan pilih file logo.
3. Pada kartu **Pengaturan Periode & Tanda Tangan**, pilih tahun pelajaran dari Master Tahun Ajaran, lalu isi semester, batas akhir pengiriman nilai, tanggal pembagian raport, dan tempat. Isi nama serta NIPY kepala madrasah, lalu pilih gambar tanda tangan.
4. Klik **Simpan Pengaturan Raport**. Periksa tahun pelajaran, semester, dan tanggal pada halaman terkait. Periksa kop dan tanda tangan dari pratinjau raport pada tahap 4.

[Kontrol Pengaturan](perilaku-frontend-radister.md#pengaturan)

### B. Perbarui biodata siswa

1. Buka **Data Siswa**. Pilih **Kelas** dan **Bagian**, atau ketik nama atau NIS pada **Cari siswa**. Jika daftar panjang, ubah view dari 10 baris atau gunakan panah halaman.
2. Untuk satu siswa, klik **Edit Siswa**. Isi tempat lahir, tanggal lahir, dan nama orang tua, lalu klik **Simpan**. Admin juga dapat mengubah nama, jenis kelamin, dan keterangan saat Leger kelas terbuka.
3. Untuk banyak siswa, klik **Impor Biodata Excel → Unduh Template Biodata**. Template mengambil semua siswa hasil filter, termasuk halaman lain.
4. Isi **Tempat Lahir**, **Tanggal Lahir**, atau **Nama Orang Tua** di Excel. Pakai tanggal seperti `30/12/2012` atau `2012-12-30`. Pertahankan NIS dan rombel agar siswa cocok. Sel biodata kosong mempertahankan isian lama.
5. Unggah file, periksa jumlah baris, lalu klik **Impor Biodata**. Jika muncul pesan nomor baris, perbaiki file dan unggah lagi. Cek kolom **TTL** dan **Nama Orang Tua** pada tabel.

[Kontrol Data Siswa dan impor biodata](perilaku-frontend-radister.md#data-siswa)

### C. Atur mapel dan penugasan

1. Buka **Data Master → Mata Pelajaran**. Centang mapel yang dipakai. Untuk PAI dan MULOK, pilih induk jika ingin memakai satu kolom gabungan, atau aktifkan submapel yang dibutuhkan jika kolomnya terpisah. Gunakan panah naik dan turun untuk mengatur urutan Leger.
2. Buka **Data Master → Wali Kelas**. Rombel tanpa penugasan di server menampilkan nama dan telepon kosong. Cari rombel, klik **Ubah Penugasan Guru**, pilih **Kelas** dan **Bagian** tujuan, isi nama dan nomor telepon, lalu simpan. Jika tujuan sudah memiliki wali, periksa informasi pertukaran sebelum menyimpan.
3. Untuk mengisi banyak penugasan wali, gunakan **Impor Excel Wali Kelas → Unduh Template Kelas**. Template mengikuti daftar master kelas, tidak selalu berisi 49 kelas. Isi file tanpa username atau password, unggah, dan periksa kolom rombel, nama wali, serta telepon sebelum menekan **Terapkan Penugasan Wali Kelas**. Bila beberapa guru memiliki nama yang sama, pilih identitas yang tepat. Tombol **Ekspor Excel** mengambil seluruh daftar rombel.
4. Buka **Data Master → Guru Mapel**. Jika guru belum terdaftar atau belum mempunyai kode kurikulum, gunakan **Tambah Guru Mapel** terlebih dahulu. Pilih **Tambah Penugasan Guru**, lalu pilih kode atau nama guru yang sudah tercatat; pilihan lainnya terisi otomatis. Pilih satu mapel aktif, centang rombel yang diajar, lalu klik **Simpan Penugasan**. Gunakan **Edit Penugasan** untuk memperbarui daftar rombel pada mapel tersebut.
5. Untuk mengisi banyak penugasan guru, buka **Impor Penugasan Excel → Unduh Template Excel**. Isi satu baris untuk setiap guru, rombel, dan mapel. Pilih kelas dan bagian pada kolom terpisah. Unggah, periksa jumlah baris, lalu klik **Impor Penugasan**.
6. Cari guru berdasarkan nama atau kode dan gunakan filter **Kelas**, **Bagian**, serta **Semua Mapel** untuk memeriksa hasil. Pastikan wali kelas dan guru yang mengajar memperoleh rombel yang benar sebelum pengisian nilai dimulai.

[Kontrol Mata Pelajaran](perilaku-frontend-radister.md#data-master-mata-pelajaran) · [Kontrol Wali Kelas](perilaku-frontend-radister.md#data-master-wali-kelas) · [Kontrol Guru Mapel](perilaku-frontend-radister.md#data-master-guru-mapel)

## 2. Guru mengisi dan mengirim nilai

Guru Mapel dan Wali Kelas yang memiliki penugasan mengajar memakai langkah yang sama.

1. Buka **Setor Nilai**. Pilih **Kelas**, **Bagian**, lalu **Mata Pelajaran yang Diampu**. Jika tidak ada pilihan mengajar, minta Admin memeriksa penugasan.
2. Isi **Nilai STS** untuk setiap siswa dan **UH 1–5** jika tersedia. Untuk mengisi angka yang sama, pilih kolom tujuan, ketik angka 0–100 di **Isi Nilai Cepat**, lalu klik **Terapkan … ke Semua Siswa**. Aksi ini berlaku pada kolom pilihan di seluruh rombel.
3. Jika memakai Excel, klik **Unduh Template DKN** dari toolbar. Isi UH dan STS di file. Buka **Impor Nilai DKN**, pilih file, lalu klik **Masukkan ke Draf** setelah data terbaca. Cek nama siswa dan angka pada tabel.
4. Periksa **Rata-rata** dan **Ketercapaian** di semua halaman. Klik **Simpan Draft Nilai** jika pekerjaan akan dilanjutkan nanti. Draft tersimpan di server dan nilai Leger masih mengikuti setoran sebelumnya.
5. Klik **Kirim Nilai ke Wali Kelas** saat STS dan perhitungan sudah valid untuk seluruh siswa. Pastikan status menjadi **Sudah dikirim**. Jika kelas terkunci, hubungi pihak yang mengelola Leger untuk membuka kunci sebelum koreksi dan pengiriman.
6. Jika guru mengubah draft setelah mengirim, status menjadi **Perubahan belum dikirim**. Klik kirim lagi setelah koreksi selesai agar Leger memakai nilai terbaru.

### Periksa setoran sebagai Admin

1. Buka **Setor Nilai** di portal Admin.
2. Gunakan **Kelas**, **Bagian**, atau **Cari setoran** untuk menemukan penugasan. Pilih status **Belum mengirim** untuk melihat penugasan yang masih perlu ditindaklanjuti.
3. Klik **Ekspor Excel** bila perlu menyimpan daftar pemantauan. Berkas mengikuti seluruh hasil pencarian dan filter, termasuk halaman lain.

[Kontrol Setor Nilai Guru](perilaku-frontend-radister.md#setor-nilai-untuk-guru) · [Pemantauan Admin](perilaku-frontend-radister.md#setor-nilai-untuk-admin) · [Modal Impor DKN](perilaku-frontend-radister.md#modal-impor-dkn)

## 3. Wali Kelas memeriksa Leger dan melengkapi raport

1. Buka **Leger**. Wali Kelas langsung melihat rombel asuhnya. Admin menggunakan **Kelas** dan **Bagian** untuk memilih rombel.
2. Gunakan **Cari siswa** atau **Status Nilai** untuk menemukan siswa yang perlu diperiksa. Geser bilah atas atau bawah untuk melihat mapel, jumlah, rata-rata, dan peringkat. Jika perlu koreksi, ketik di sel lalu tekan **Enter** atau pindah fokus. Nilai desimal dibulatkan.
   Admin dapat memilih filter nilai di bawah KKM dan mengoreksi nilai dari akun Admin. Lihat KKM mapel yang akan dikoreksi, lalu ketik nilai yang disetujui sekolah di sel siswa tersebut. Jika Leger terkunci, buka kuncinya terlebih dahulu.
3. Jika Admin perlu mengimpor langsung ke Leger, gunakan **Impor DKN Excel**. Periksa kelas dan mapel tujuan, unggah file, lalu pilih **Terapkan ke Leger**. Untuk memperoleh rekap Excel rombel aktif, klik **Ekspor leger Excel**. Ekspor ini mengambil seluruh siswa di rombel tersebut.
4. Buka **Ekskul, Akhlak & Absensi**. Isi jenis kegiatan dan predikat, kelakuan, kerajinan, kerapian, hari sakit/izin/alpa, serta catatan untuk orang tua.
5. Buka **Data Siswa** dan klik **Edit Biodata** jika perlu memperbaiki tempat lahir, tanggal lahir, atau nama orang tua. Buka **Pengaturan**, isi NIPY, pilih gambar asli tanda tangan, lalu klik **Simpan Pengaturan Wali Kelas**.
6. Periksa kembali kelengkapan nilai dan data pendukung. Jika hasil sudah benar, pilih **Kunci leger**. Setelah kunci aktif, sel tidak dapat diedit dan setoran ke rombel itu ditolak. Pilih **Buka kunci leger** jika masih ada koreksi yang perlu dikerjakan.

[Kontrol Leger](perilaku-frontend-radister.md#leger) · [Pengaturan Wali Kelas](perilaku-frontend-radister.md#pengaturan)

## 4. Admin atau Wali Kelas mencetak raport

1. Buka **Raport**. Admin dapat menyaring dengan **Kelas** dan **Bagian**. Wali Kelas langsung melihat rombelnya. Ketik nama atau NIS jika ingin menemukan satu siswa.
2. Klik **Pratinjau Raport** di baris siswa. Periksa kop, tanggal, nilai, kegiatan, kehadiran, dan catatan. Tanda tangan berurutan dari **Kepala Madrasah**, **Wali Kelas**, sampai **Orang Tua / Wali**. Panah **Siswa Sebelumnya** dan **Siswa Berikutnya** mengikuti seluruh rombel, termasuk siswa di luar filter tabel.
3. Dari pratinjau, klik **Cetak Dokumen atau Simpan sebagai PDF** untuk membuka dialog printer. Tutup modal untuk kembali ke tabel.
4. Untuk satu raport dari tabel, Admin memilih **Unduh Raport PDF**. Wali memilih **Simpan PDF** dan memakai dialog printer atau **Save as PDF**.
5. Untuk banyak raport, atur filter terlebih dahulu, lalu pilih **Unduh Semua Raport PDF** sebagai Admin atau **Cetak Semua Raport (PDF)** sebagai Wali. Periksa bahwa hasil berisi satu halaman A4 per siswa dari seluruh hasil filter.
6. Untuk rekap model RDM, pilih **Unduh Leger Excel**. Untuk mencetak rekap, pilih **Cetak Leger (PDF)**. Kedua aksi di menu Raport mengikuti hasil filter.

[Kontrol Raport dan pratinjau](perilaku-frontend-radister.md#raport-dan-pratinjau)

## Informasi di Dashboard dan menu Nilai Terbaik

- **Admin** melihat ringkasan siswa, rombel, tahun pelajaran, dan guru yang sudah menyelesaikan semua penugasan aktif.
- **Wali Kelas** melihat ringkasan rombel dan kartu **3 Peringkat Terbaik** di samping alur kerja. Kartu menyediakan **Lihat Leger** serta pratinjau raport peringkat pertama jika ada siswa.
- **Guru Mapel** melihat batas akhir pengiriman, ringkasan penugasan, dan tiga nilai akhir terbaik per rombel dan mapel. Jika ada lebih dari satu penugasan, gunakan panah atau tombol jeda untuk mengatur pergantian kartu. **Lihat semua** membuka menu **Nilai Terbaik per Mapel**; draft belum dikirim tidak termasuk. Pada portal **Wali Kelas**, menu **Nilai Terbaik** menampilkan tiga peringkat kelas asuh dari jumlah seluruh mapel, sama dengan Leger/Raport.

[Kontrol Dashboard dan Nilai Terbaik](perilaku-frontend-radister.md#dashboard-dan-nilai-terbaik)

## Penyimpanan pada versi frontend saat ini

Halaman Data Siswa, penugasan guru, draft, setoran, nilai Leger, data pendukung siswa, katalog mapel, pengaturan raport, tanda tangan dan status kunci menggunakan Go/MySQL. Total dan peringkat masih dihitung frontend. Akun serta sesi menggunakan Go. [Batas penyimpanan prototipe dan rencana peralihan](perilaku-frontend-radister.md#5-siapkan-perubahan-saat-pindah-ke-backend-go)
