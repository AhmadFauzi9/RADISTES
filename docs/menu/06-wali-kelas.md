# Wali Kelas

**Cakupan:** Penugasan wali dan akun guru oleh Admin.

**Batas:** Tahun ajaran mengikuti Master Tahun Ajaran di server; semester mengikuti Pengaturan raport di server. Periode STS dibuat saat penyimpanan berhasil jika belum ada. Penghapusan penugasan mengosongkan penugasan pada periode yang dipilih; kelas tetap ada di master.

**Status.** Simpan melalui formulir dan impor Excel mengirim penugasan ke Go. Akun guru yang cocok digunakan kembali; untuk guru yang belum memiliki akun, server membuat akun dan sandi enam karakter. Penugasan yang tersimpan dibaca kembali saat halaman dimuat.

**Bukti kode:** [Layanan penugasan](../../backend/services/wali_assignment.go) menyimpan rombel, identitas guru, akun baru, dan penugasan dalam transaksi. [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) mengirim data ke API dan membaca hasil server. Nama serta nomor telepon pada rombel yang belum memiliki penugasan tersimpan ditampilkan kosong; nama bawaan frontend tidak otomatis disimpan.

## Lihat atau ubah penugasan

1. Masuk sebagai Admin, lalu buka **Data Master → Wali Kelas**.
2. Pilih **Kelas** dan **Bagian**, atau cari wali berdasarkan nama, kelas, atau nomor telepon. Gunakan pagination untuk melihat baris berikutnya.
3. Klik ikon edit. Isi nama wali dan nomor telepon, lalu pilih rombel tujuan. Periksa keterangan pertukaran jika rombel tujuan sudah memiliki wali. Klik **Simpan** setelah sesuai.

Untuk menambahkan satu penugasan, klik tombol **Tambah Penugasan Wali Kelas** di toolbar, pilih kelas dan bagian yang belum memiliki wali, lalu isi nama dan nomor telepon dan klik **Simpan**. Formulir tidak meminta username atau password; akun baru dibuat saat penyimpanan jika guru belum memiliki akun.

**Contoh.** Untuk mengatur wali kelas **7A**, pilih **Kelas 7** dan **Bagian A**, lalu ubah nama dan nomor telepon. Setelah tersimpan, akun baru mendapat username dari nama depan: **Achmad Hadi Makin, S.Pd., Gr.** menjadi `achmad`, dan sandi awal enam karakter. Jika `achmad` telah dipakai, server mencoba kata berikutnya, yaitu `hadi`. Jika nama diawali singkatan seperti **Ah.**, **Moh.**, **Moch.**, atau **Muh.**, sistem memakai kata nama berikutnya: **Ah. Fauzi, S.Pd.** menjadi `fauzi`. Jika kandidat nama sudah dipakai, sistem menambahkan kode kurikulum guru pada kandidat pertama, misalnya `fauzi35`. Jika kode belum tersedia atau gabungannya sudah dipakai, penyimpanan dihentikan dan Admin perlu memeriksa data guru. Jika tidak ada kata nama berikutnya, username yang terlalu pendek ditambah `wali` agar memenuhi ketentuan minimal tiga karakter. Akun yang sudah ada tetap menggunakan username sebelumnya; guru dapat mengubahnya melalui Profil. Jika nama cocok dengan beberapa guru, masukkan nomor pilihan pada modal atau batalkan penyimpanan.

## Impor dan ekspor penugasan

1. Klik **Impor Excel Wali Kelas**, lalu pilih **Unduh Template Kelas**. Template memuat kelas dari master bersama. Nama dan nomor telepon yang belum tersimpan untuk periode aktif kosong pada template.
2. Isi kelas, nama wali, dan nomor telepon. Unggah file, lalu periksa pratinjau agar kelas dan nama terbaca di kolom yang tepat.
3. Klik **Terapkan Penugasan Wali Kelas**. Go menyimpan seluruh baris yang diterima dalam satu transaksi dan membuat akun untuk guru yang belum memilikinya. Jika satu baris tidak valid atau pemilihan guru dibatalkan, perubahan batch tidak diterapkan.
4. Gunakan **Ekspor Excel** jika membutuhkan salinan daftar penugasan. File ekspor mengambil seluruh rombel yang tersedia di tabel, termasuk yang tersembunyi oleh filter.

## Bagikan sandi awal

1. Lihat kolom **Username** dan **Password** setelah penyimpanan berhasil. Untuk wali baru, Go menerbitkan sandi awal saat membuat akun; akun guru yang sudah ada tidak dibuat ulang atau direset.
2. Klik ikon mata untuk membaca sandi. Sandi baru dan sandi yang diubah guru melalui Profil tersimpan terenkripsi dan dapat dibaca Admin setelah login kembali. Sandi berlaku sampai diganti atau direset. Reset menerbitkan sandi baru enam karakter dan mencabut sesi guru yang aktif.
3. Password akun lama yang hanya tersimpan sebagai hash tidak dapat dipulihkan. Untuk menampilkannya, gunakan **Reset Sandi** satu kali dan berikan sandi baru kepada guru.
3. Setelah login, guru dapat mengganti username dan password di **Profil**. Jika guru juga mengajar mapel, kedua tabel memakai akun yang sama. [Profil Akun](02-profil-akun.md) · [Guru Mapel](07-guru-mapel.md)

## Letak kode dan cara menguji

- [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) berisi filter, pagination, edit, dan ekspor. [Modal Impor](../../frontend/src/components/wali/ImportWaliKelasModal.jsx) membaca Excel. [AppContext](../../frontend/src/context/AppContext.jsx) mengelola penugasan di tampilan.
- [Kolom akun guru](../../frontend/src/components/auth/TeacherPasswordCell.jsx) membaca `GET /api/v1/akun-guru` dan memakai `POST /api/v1/akun-guru/{kode}/password-sementara` untuk reset. Pembuatan akun wali baru dilakukan oleh API penugasan saat simpan atau impor. [Controller akun guru Go](../../backend/controllers/auth/teacher_accounts.go)
- Sandi tersimpan terenkripsi dengan kunci berkas `.radistes-teacher-key` di direktori kerja backend atau lokasi `RADISTES_TEACHER_KEY_FILE`. Cadangkan kunci tersebut secara terpisah dan lindungi aksesnya; jika kunci hilang, sandi terenkripsi tidak dapat dibaca lagi dan harus direset. Admin yang dapat mengakses daftar akun dapat membaca sandi guru.
- Simpan dan impor menggunakan `POST /api/v1/wali/penugasan` dengan periode STS atau tahun ajaran dan semester dari Pengaturan, serta baris rombel, nama, dan telepon. Rombel yang belum ada dibuat dalam transaksi yang sama. Username dan password tidak dimasukkan dalam formulir atau template. Respons akun baru hanya dikirim kepada Admin setelah transaksi berhasil.
- Uji filter, edit, dan impor pada rombel contoh. Periksa pratinjau dengan cermat sebelum menerapkan Excel. Saat backend penugasan dihubungkan, periksa hasil dari sesi Admin dan dari akun wali yang ditugaskan. [Rincian kontrol dan perilaku impor saat ini](../perilaku-frontend-radistes.md#data-master-wali-kelas)
