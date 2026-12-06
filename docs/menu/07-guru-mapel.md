# Guru Mapel

**Cakupan:** Penugasan guru mapel dan akun guru oleh Admin.

**Batas:** Penugasan di browser terpisah dari akun Go. Impor penugasan belum membuat guru di database; cocoknya kode guru diperlukan untuk membaca akun yang ada.

**Status.** Admin memakai tabel ini untuk mengatur penugasan per guru, mapel, dan rombel. Akun login terhubung ke Go. Penugasan dan hasil impor masih disimpan di browser.

**Bukti kode:** Halaman memperbarui daftar guru di AppContext; AppContext menyimpan daftar tersebut di localStorage. Komponen akun memanggil Go secara terpisah. Periksa perubahan dari browser lain setelah integrasi server tersedia.

## Tambah dan edit penugasan

1. Masuk sebagai Admin, lalu buka **Data Master → Guru Mapel**.
2. Gunakan filter **Kelas**, **Bagian**, atau **Semua Mapel**. Kolom pencarian mencari nama atau kode guru.
3. Klik **Tambah Penugasan Guru**, lalu isi kode dan nama guru. Pilih mapel aktif dan centang satu atau beberapa rombel yang diampu.
4. Klik **Simpan Penugasan**. Untuk mengubah penugasan mapel yang sudah ada, klik ikon edit, ubah pilihan rombel atau mapel, lalu klik **Simpan Perubahan**.

**Contoh.** Guru dengan kode `guru-mtk` mengajar Matematika di `7A` dan `7B`. Centang kedua rombel di penugasan Matematika. Tabel menampilkan dua baris penugasan. Jika Guru sudah memiliki akun Go dengan kode yang sama, kolom **Username** di kedua baris membaca satu akun login.

## Impor penugasan dari Excel

1. Klik **Impor Penugasan Excel**, lalu pilih **Unduh Template Excel**.
2. Di lembar **Penugasan**, isi kode guru, nama guru, kelas, bagian, dan kode mapel. Gunakan kode guru yang sama pada setiap baris untuk orang yang sama. Pilihan kode mapel di template mengikuti katalog aktif saat template diunduh.
3. Unggah `.xlsx` dan periksa hasil baca. Klik **Impor Penugasan**. Jika ada kesalahan, cocokkan kembali kode guru, rombel, dan mapel. Impor penugasan saat ini belum membuat guru baru di database.

## Username dan sandi

Username yang ditampilkan berasal dari akun Go yang cocok dengan kode guru. Sistem membuat akun awal untuk guru yang sudah tercatat di database dan belum memiliki akun. Jika diperlukan, Admin dapat menerbitkan sandi baru dengan **Reset Sandi**. Guru dapat mengganti username dan password di **Profil**. Penugasan tetap mengikuti kode guru. [Langkah melihat dan membagikan sandi awal](06-wali-kelas.md#bagikan-sandi-awal) · [Profil Akun](02-profil-akun.md)

## Letak kode dan cara menguji

- [Halaman Guru Mapel](../../frontend/src/app/guru-mapel/page.jsx) berisi filter, tambah, edit, hapus, dan impor. [Pilihan penugasan](../../frontend/src/components/grades/TeacherAssignmentFields.jsx) mengatur mapel dan rombel. [Template Excel](../../frontend/src/lib/teacherAssignmentWorkbook.js) membentuk lembar kerja dan daftar pilihan.
- [AppContext](../../frontend/src/context/AppContext.jsx) menyimpan penugasan di browser. [Kolom akun guru](../../frontend/src/components/auth/TeacherPasswordCell.jsx) dan [controller akun guru Go](../../backend/controllers/auth/teacher_accounts.go) mengelola bagian login.
- Uji satu guru dengan beberapa rombel, edit hanya satu mapel, dan periksa bahwa penugasan mapel lain tetap ada. Jika guru juga wali kelas, cek bahwa kedua tabel membaca username yang sama. [Rincian kontrol Guru Mapel](../perilaku-frontend-radistes.md#data-master-guru-mapel)
