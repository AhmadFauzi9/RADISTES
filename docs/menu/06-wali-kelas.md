# Wali Kelas

**Cakupan:** Penugasan wali dan akun guru oleh Admin.

**Batas:** Tahun ajaran dan semester mengikuti Pengaturan pada browser Admin. Jika belum ada di Go, tahun ajaran dan periode STS dibuat saat penyimpanan berhasil. Penghapusan penugasan melalui tabel masih hanya mengubah daftar frontend; belum menghapus penugasan di server.

**Status.** Simpan melalui formulir dan impor Excel mengirim penugasan ke Go. Akun guru yang cocok digunakan kembali; untuk guru yang belum memiliki akun, server membuat akun dan sandi sementara enam karakter. Penugasan yang tersimpan dibaca kembali saat halaman dimuat.

**Bukti kode:** [Layanan penugasan](../../backend/services/wali_assignment.go) menyimpan rombel, identitas guru, akun baru, dan penugasan dalam transaksi. [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) mengirim data ke API dan membaca hasil server. Nama serta nomor telepon pada rombel yang belum memiliki penugasan tersimpan ditampilkan kosong; nama bawaan frontend tidak otomatis disimpan.

## Lihat atau ubah penugasan

1. Masuk sebagai Admin, lalu buka **Data Master → Wali Kelas**.
2. Pilih **Kelas** dan **Bagian**, atau cari wali berdasarkan nama, kelas, atau nomor telepon. Gunakan pagination untuk melihat baris berikutnya.
3. Klik ikon edit. Isi nama wali dan nomor telepon, lalu pilih rombel tujuan. Periksa keterangan pertukaran jika rombel tujuan sudah memiliki wali. Klik **Simpan** setelah sesuai.

**Contoh.** Untuk mengatur wali kelas **7A**, pilih **Kelas 7** dan **Bagian A**, lalu ubah nama dan nomor telepon. Setelah tersimpan, akun baru mendapat username yang diturunkan dari nama dan sandi sementara enam karakter. Jika username telah dipakai, server menambahkan angka. Jika nama cocok dengan beberapa guru, pilih nomor identitas guru yang benar atau batalkan penyimpanan.

## Impor dan ekspor penugasan

1. Klik **Impor Excel Wali Kelas**, lalu pilih **Unduh Template 49 Kelas**. Nama dan nomor telepon yang belum tersimpan di server kosong pada template.
2. Isi kelas, nama wali, dan nomor telepon. Unggah file, lalu periksa pratinjau agar kelas dan nama terbaca di kolom yang tepat.
3. Klik **Terapkan Penugasan Wali Kelas**. Go menyimpan seluruh baris yang diterima dalam satu transaksi dan membuat akun untuk guru yang belum memilikinya. Jika satu baris tidak valid atau pemilihan guru dibatalkan, perubahan batch tidak diterapkan.
4. Gunakan **Ekspor Excel** jika membutuhkan salinan daftar penugasan. File ekspor mengambil seluruh rombel yang tersedia di tabel, termasuk yang tersembunyi oleh filter.

## Bagikan sandi awal

1. Lihat kolom **Username** dan **Password** setelah penyimpanan berhasil. Untuk wali baru, Go menerbitkan sandi awal saat membuat akun; akun guru yang sudah ada tidak dibuat ulang atau direset.
2. Klik ikon mata untuk membaca sandi awal enam karakter pada tab Admin yang menerimanya. Sandi berlaku 24 jam dan tidak dapat dibaca kembali setelah tab dimuat ulang. Jika hilang atau kedaluwarsa, gunakan **Reset Sandi**; reset guru saat ini menerbitkan sandi sementara delapan karakter dan mencabut sesi aktif.
3. Setelah login, guru dapat mengganti username dan password di **Profil**. Jika guru juga mengajar mapel, kedua tabel memakai akun yang sama. [Profil Akun](02-profil-akun.md) · [Guru Mapel](07-guru-mapel.md)

## Letak kode dan cara menguji

- [Halaman Wali Kelas](../../frontend/src/app/wali-kelas/page.jsx) berisi filter, pagination, edit, dan ekspor. [Modal Impor](../../frontend/src/components/wali/ImportWaliKelasModal.jsx) membaca Excel. [AppContext](../../frontend/src/context/AppContext.jsx) mengelola penugasan di tampilan.
- [Kolom akun guru](../../frontend/src/components/auth/TeacherPasswordCell.jsx) membaca `GET /api/v1/akun-guru` dan memakai `POST /api/v1/akun-guru/{kode}/password-sementara` untuk reset. Pembuatan akun wali baru dilakukan oleh API penugasan saat simpan atau impor. [Controller akun guru Go](../../backend/controllers/auth/teacher_accounts.go)
- Simpan dan impor menggunakan `POST /api/v1/wali/penugasan` dengan periode STS atau tahun ajaran dan semester dari Pengaturan, serta baris rombel, nama, dan telepon. Rombel yang belum ada dibuat dalam transaksi yang sama. Username dan password tidak dimasukkan dalam formulir atau template. Respons akun baru hanya dikirim kepada Admin setelah transaksi berhasil.
- Uji filter, edit, dan impor pada rombel contoh. Periksa pratinjau dengan cermat sebelum menerapkan Excel. Saat backend penugasan dihubungkan, periksa hasil dari sesi Admin dan dari akun wali yang ditugaskan. [Rincian kontrol dan perilaku impor saat ini](../perilaku-frontend-radistes.md#data-master-wali-kelas)
