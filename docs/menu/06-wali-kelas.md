# Wali Kelas

**Cakupan:** Penugasan wali dan akun guru oleh Admin.

**Batas:** Tahun ajaran mengikuti Master Tahun Ajaran di server; semester mengikuti Pengaturan raport di server. Periode STS dibuat saat penyimpanan berhasil jika belum ada. Penghapusan penugasan mengosongkan penugasan pada periode yang dipilih; kelas tetap ada di master.

**Status.** Simpan melalui formulir dan impor Excel mengirim penugasan ke Go. Akun guru yang cocok digunakan kembali; untuk guru yang belum memiliki akun, server membuat akun dan sandi enam karakter. Penugasan yang tersimpan dibaca kembali saat halaman dimuat.

Portal wali memakai penugasan yang dikembalikan server untuk periode STS aktif. Penugasan pada periode lain dan rombel yang hanya diajar sebagai guru mapel tidak otomatis menjadi rombel wali aktif. Jika tidak ada penugasan wali pada periode aktif, halaman khusus wali menampilkan keterangan; Setor Nilai tetap mengikuti penugasan mengajar. Jika satu akun dikembalikan memiliki beberapa rombel wali pada periode tersebut, antarmuka memakai yang pertama menurut urutan server dan Admin perlu memeriksa penugasan.

**Bukti kode:** [Layanan penugasan](../../backend/services/wali_assignment.go) menyimpan rombel, identitas guru, akun baru, dan penugasan dalam transaksi. [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) mengirim data ke API dan membaca hasil server. Nama serta nomor telepon pada rombel yang belum memiliki penugasan tersimpan ditampilkan kosong; nama bawaan frontend tidak otomatis disimpan.

## Fungsi tombol dan alur kerja

| Tombol atau kontrol | Perilaku untuk Admin |
| --- | --- |
| Kotak pilih baris / kepala tabel | Memilih rombel satu per satu atau semua baris pada halaman saat ini untuk tindakan terpilih. |
| **Tambah Penugasan Wali Kelas** | Membuka formulir rombel kosong, nama dan telepon; **Simpan** mengirim penugasan dan **Batal** menutup formulir. |
| **Edit Terpilih** | Membuka tabel nama dan telepon setiap rombel terpilih. Nama setiap baris wajib diisi. **Simpan Perubahan** mengirim satu batch; **Batal** menutup tanpa mengirim. Gunakan hapus untuk mengosongkan penugasan. |
| **Hapus Terpilih** | Menampilkan konfirmasi untuk mengosongkan penugasan rombel yang dipilih. Konfirmasi mengirim perubahan; **Batal** membatalkannya. Akun guru tetap ada. |
| **Ekspor Excel** | Mengunduh seluruh rombel yang tersedia, termasuk yang tersembunyi filter. |
| **Impor Excel Wali Kelas** | Membuka modal pemilihan file. **Unduh Template Kelas** membuat template, **Terapkan Penugasan Wali Kelas** menyimpan hasil yang telah diperiksa, dan **Batal** menutup modal. |
| **Ubah Penugasan Guru** / **Hapus Penugasan** | Ikon pada baris membuka formulir edit atau meminta konfirmasi hapus untuk rombel tersebut. |
| Ikon mata / kunci pada kolom password | Mata menampilkan atau menyembunyikan sandi yang tersedia; kunci membuka konfirmasi reset sandi. Sandi lama yang tidak tersedia hanya dapat diganti lewat reset. |

Edit terpilih diperiksa berdasarkan kode dan memakai pemeriksaan perubahan asal yang sama dengan penyimpanan wali lainnya; pengujian interaktif browser untuk tombol baru masih diperlukan.

## Lihat atau ubah penugasan

1. Masuk sebagai Admin, lalu buka **Data Master → Wali Kelas**.
2. Pilih **Kelas** dan **Bagian**, atau cari wali berdasarkan nama, kelas, atau nomor telepon. Gunakan pagination untuk melihat baris berikutnya.
3. Klik ikon edit. Isi nama wali dan nomor telepon, lalu pilih rombel tujuan. Periksa keterangan pertukaran jika rombel tujuan sudah memiliki wali. Klik **Simpan** setelah sesuai.

Nomor telepon boleh dikosongkan untuk menghapus nomor yang tersimpan. Kontak melekat pada identitas guru bersama, sehingga perubahan nomor berlaku juga pada penugasan lain yang memakai guru tersebut. Pada impor, kolom nomor kosong juga dikirim sebagai nomor kosong untuk wali yang diimpor.

Untuk menambahkan satu penugasan, klik tombol **Tambah Penugasan Wali Kelas** di toolbar, pilih kelas dan bagian yang belum memiliki wali, lalu isi nama dan nomor telepon dan klik **Simpan**. Formulir tidak meminta username atau password; akun baru dibuat saat penyimpanan jika guru belum memiliki akun.

Untuk menghapus satu penugasan, gunakan **Hapus Penugasan** pada baris dan konfirmasi. Untuk beberapa baris, pilih baris lalu **Hapus Terpilih** dan konfirmasi. Halaman mengirim nama kosong untuk rombel yang dipilih ke `POST /api/v1/wali/penugasan`; server menghapus hubungan wali dengan rombel pada periode itu. Identitas dan akun guru tidak dihapus, dan kelas tetap tersedia pada master. Perubahan penugasan memengaruhi akses wali yang sebelumnya bertugas.

Jika hasil penyimpanan dinyatakan belum pasti karena koneksi terputus atau server mengalami kesalahan, perubahan mungkin sudah tersimpan. Tutup formulir atau modal, muat ulang halaman, lalu periksa penugasan sebelum mencoba lagi. Permintaan yang masih diproses mungkin belum tampak pada pemuatan pertama; jangan langsung menganggap data belum tersimpan. Penahanan kiriman ulang hanya berlaku pada halaman saat itu, bukan lintas tab atau perangkat.

Saat satu perubahan wali sedang diproses, halaman menahan pengiriman perubahan lain hingga proses selesai. Isian dan penutupan formulir edit serta pemilihan file dan penutupan modal impor juga ditahan sampai respons diterima. Tab atau perangkat lain tetap dapat mengirim perubahan dan diperiksa server saat penyimpanan.

Saat menyimpan, server memeriksa identitas, nama wali dan nomor telepon yang sebelumnya dibaca untuk setiap rombel dalam kiriman. Jika salah satunya berubah di sesi lain, seluruh kiriman ditolak; catat isian, tutup formulir, muat ulang halaman, dan periksa data terbaru. Hal ini juga berlaku untuk pemindahan dan impor. Klien lama yang belum mengirim data asal perlu diperbarui.

Jika periode atau daftar wali berubah ketika formulir edit atau impor masih terbuka, tutup dan buka kembali formulir sebelum menyimpan. Jika periode berubah ketika kiriman sudah berjalan, periksa hasil pada periode asal; respons lama tidak diterapkan ke daftar periode yang sedang dibuka.

Jika respons periode asal terputus, 408, atau 5xx setelah berpindah periode, status belum pasti ditandai untuk periode asal selama halaman tetap terbuka. Ketika kembali ke periode tersebut, perubahan ditahan sampai halaman dimuat ulang dan data diperiksa. Penanda ini tidak bertahan setelah halaman ditutup atau dimuat ulang dan tidak berlaku lintas tab.

Jika halaman ditutup atau akun berganti ketika penyimpanan berjalan, respons lama tidak diterapkan ke tampilan baru. Permintaan yang sudah diterima server masih dapat tersimpan; periksa periode asal setelah masuk kembali.

**Contoh.** Untuk mengatur wali kelas **7A**, pilih **Kelas 7** dan **Bagian A**, lalu ubah nama dan nomor telepon. Setelah tersimpan, akun baru mendapat username dari nama depan: **Achmad Hadi Makin, S.Pd., Gr.** menjadi `achmad`, dan sandi awal enam karakter. Jika `achmad` telah dipakai, server mencoba satu kata nama berikutnya, yaitu `hadi`; kata ketiga tidak dicoba. Jika nama diawali singkatan seperti **Ah.**, **Moh.**, **Moch.**, atau **Muh.**, sistem memakai kata nama berikutnya: **Ah. Fauzi, S.Pd.** menjadi `fauzi`. Jika kandidat nama sudah dipakai, sistem menambahkan kode kurikulum guru pada kandidat pertama, misalnya `fauzi35`. Jika kode belum tersedia atau gabungannya sudah dipakai, penyimpanan dihentikan dan Admin perlu memeriksa data guru. Kandidat yang kurang dari tiga karakter ditambah `wali` agar memenuhi ketentuan minimal. Akun yang sudah ada tetap menggunakan username sebelumnya; guru dapat mengubahnya melalui Profil. Jika nama cocok dengan beberapa guru, masukkan nomor pilihan pada modal atau batalkan penyimpanan.

## Impor dan ekspor penugasan

1. Klik **Impor Excel Wali Kelas**, lalu pilih **Unduh Template Kelas**. Template memuat kelas dari master bersama. Nama dan nomor telepon yang belum tersimpan untuk periode aktif kosong pada template.
2. Isi kelas, nama wali, dan nomor telepon. Unggah file, lalu periksa pratinjau agar kelas dan nama terbaca di kolom yang tepat.
   Baris template tanpa nama wali dilewati dan tidak menghapus penugasan. Jika nama wali terisi tetapi kelas kosong atau tidak ada di master kelas, nomor baris kesalahan ditampilkan dan penerapan ditahan sampai file diperbaiki dan diunggah ulang.
3. Klik **Terapkan Penugasan Wali Kelas**. Go menyimpan seluruh baris yang diterima dalam satu transaksi dan membuat akun untuk guru yang belum memilikinya. Jika satu baris tidak valid atau pemilihan guru dibatalkan, perubahan batch tidak diterapkan.
4. Gunakan **Ekspor Excel** jika membutuhkan salinan daftar penugasan. File ekspor mengambil seluruh rombel yang tersedia di tabel, termasuk yang tersembunyi oleh filter.

## Bagikan sandi awal

1. Lihat kolom **Username** dan **Password** setelah penyimpanan berhasil. Untuk wali baru, Go menerbitkan sandi awal saat membuat akun; akun guru yang sudah ada tidak dibuat ulang atau direset.
2. Klik ikon mata untuk membaca sandi. Sandi baru dan sandi yang diubah guru melalui Profil tersimpan terenkripsi dan dapat dibaca Admin setelah login kembali. Sandi berlaku sampai diganti atau direset. Reset menerbitkan sandi baru enam karakter dan mencabut sesi guru yang aktif.
3. Password akun lama yang hanya tersimpan sebagai hash tidak dapat dipulihkan. Untuk menampilkannya, gunakan **Reset Sandi** satu kali dan berikan sandi baru kepada guru.
4. Setelah login, guru dapat mengganti username dan password di **Profil**. Jika guru juga mengajar mapel, kedua tabel memakai akun yang sama. [Profil Akun](02-profil-akun.md) · [Guru Mapel](07-guru-mapel.md)

## Letak kode dan cara menguji

- [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) berisi filter, pagination, edit, dan ekspor. [Modal Impor](../../frontend/src/components/wali/ImportWaliKelasModal.jsx) membaca Excel. [AppContext](../../frontend/src/context/AppContext.jsx) mengelola penugasan di tampilan.
- [Kolom akun guru](../../frontend/src/components/auth/TeacherPasswordCell.jsx) membaca `GET /api/v1/akun-guru` dan memakai `POST /api/v1/akun-guru/{kode}/password-sementara` untuk reset. Pembuatan akun wali baru dilakukan oleh API penugasan saat simpan atau impor. [Controller akun guru Go](../../backend/controllers/auth/teacher_accounts.go)
- Sandi tersimpan terenkripsi dengan kunci berkas `.radistes-teacher-key` di direktori kerja backend atau lokasi `RADISTES_TEACHER_KEY_FILE`. Cadangkan kunci tersebut secara terpisah dan lindungi aksesnya; jika kunci hilang, sandi terenkripsi tidak dapat dibaca lagi dan harus direset. Admin yang dapat mengakses daftar akun dapat membaca sandi guru.
- Simpan dan impor menggunakan `POST /api/v1/wali/penugasan` dengan periode STS atau tahun ajaran dan semester dari Pengaturan, serta baris rombel, nama, dan telepon. Rombel yang belum ada dibuat dalam transaksi yang sama. Username dan password tidak dimasukkan dalam formulir atau template. Respons akun baru hanya dikirim kepada Admin setelah transaksi berhasil.
- Uji filter, edit, hapus satu dan banyak, serta impor pada rombel contoh. Periksa pratinjau sebelum menerapkan Excel dan periksa kembali hasil dari sesi Admin serta akun wali yang ditugaskan. [Rincian kontrol dan perilaku impor saat ini](../perilaku-frontend-radistes.md#data-master-wali-kelas)
