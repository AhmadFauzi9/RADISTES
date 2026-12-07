# Data Siswa

**Cakupan:** Daftar siswa dan biodata satu periode STS; Admin mengelola identitas dan keanggotaan, Wali Kelas mengelola biodata rombelnya.

**Sumber data:** Halaman Data Siswa membaca daftar dari Go/MySQL untuk tahun ajaran dan semester yang dipilih pada pengaturan. NIS dan NISN disimpan sebagai teks. Biodata dan identitas yang disimpan di halaman ini dibaca kembali dari database.

**Batas:** Daftar siswa, nama orang tua, nilai, draft, setoran dan data pendukung siswa dibaca dari server sesuai hak akses. Kunci server melindungi perubahan identitas, keanggotaan, nilai dan data pendukung pada rombel/periode tersebut. Katalog mapel, pengaturan kop dan tanda tangan raport berada di server. Total dan peringkat masih dihitung frontend. Tidak ada sinkronisasi ke SI-MATSAMA.

## Tambah siswa

1. Login sebagai Admin dan pastikan tahun ajaran, semester, dan master kelas sudah benar.
2. Pada **Data Siswa**, klik **Tambah Siswa**. Isi NIS, nama, kelas dan, jika ada, NISN dan keterangan. Jenis kelamin dapat dikosongkan sampai diketahui. Simpan.
3. Sistem membuat periode dan rombel yang belum ada untuk tahun ajaran yang dipilih. Siswa dengan NIS yang sudah terdaftar digunakan kembali hanya jika identitas yang dimasukkan cocok; keanggotaan aktif ganda pada periode yang sama ditolak.
4. Lengkapi biodata melalui tombol edit. Jika siswa sebelumnya dikeluarkan dari kelas yang sama pada periode tersebut, penambahan kembali mengaktifkan keanggotaan yang sama.

Contoh: masukkan NIS `00001` sebagai teks agar nol di depan tetap tersimpan.

## Impor data siswa

1. Login sebagai Admin, pastikan tahun ajaran, semester, dan master kelas sudah benar, lalu tekan **Impor Siswa**.
2. Unduh template dan isi kolom NIS, NISN (boleh kosong), Nama Siswa, Jenis Kelamin (`L`, `P`, atau kosong), Kelas, dan Keterangan. Tulis NIS dan NISN sebagai teks untuk mempertahankan nol di depan. File presensi sekolah dengan blok `Kelas / Bag`, kolom `INDUK`, dan `NAMA` juga dapat dipilih langsung. Nomor induk dibaca sebagai NIS, kelas dari tiap blok, dan jenis kelamin dibiarkan kosong; kolom absensi dan lembar wali kelas tidak diimpor.
3. Pilih file Excel, lalu tekan **Impor Siswa**. Aplikasi menampilkan jumlah siswa tanpa memuat tabel pratinjau; file besar dikirim secara bertahap.
4. Server memeriksa lagi NIS, NISN, identitas, kelas, dan keanggotaan dalam periode STS yang dipilih. Baris yang berhasil disimpan; baris yang gagal tetap ditampilkan bersama alasannya. Perbaiki langsung pada tabel lalu impor kembali. Jika hasil penyimpanan suatu baris tidak dapat dipastikan karena gangguan koneksi, periksa daftar siswa sebelum mencoba ulang.
5. Impor siswa berbeda dari **Impor Biodata**, yang memperbarui biodata siswa yang sudah terdaftar dan tetap membatalkan seluruh kiriman jika ada baris salah.

Tahun pelajaran yang tercantum pada file presensi harus sama dengan tahun ajaran aktif. Kelas yang belum ada di master dan siswa tanpa NIS akan muncul dalam daftar baris gagal setelah impor; lengkapi atau perbaiki lalu coba lagi. Admin dapat melengkapi jenis kelamin melalui edit siswa.

## Edit dan impor biodata

- Admin dapat mengubah nama, jenis kelamin, keterangan, tempat lahir, tanggal lahir dan nama orang tua. Wali Kelas hanya dapat mengubah biodata siswa pada rombel asuhnya.
- Admin dapat mengunduh template sesuai filter, mengisi biodata, dan mengimpornya. NIS dan rombel harus cocok dengan keanggotaan aktif dalam periode; sel biodata kosong mempertahankan nilai lama. Jika ada baris yang tidak valid, seluruh impor dibatalkan.
- Sistem memeriksa izin dan keanggotaan kembali saat menyimpan; jika penugasan wali berubah atau keanggotaan berakhir, pembaruan ditolak.

## Keluarkan siswa dari periode

Admin dapat menekan ikon hapus lalu tombol konfirmasi pada baris siswa. Tindakan ini **mengakhiri keanggotaan pada rombel dan periode yang sedang dipilih**, bukan menghapus identitas siswa dari MySQL. Baris keanggotaan tetap disimpan dalam keadaan tidak aktif. Tombol **Riwayat** menampilkan pengakhiran serta status pengaktifan kembali pada periode tersebut. Waktu pengakhiran data lama yang sudah tidak aktif sebelum fitur riwayat dibuat ditampilkan sebagai tidak tercatat.

## Bukti implementasi

- [Halaman Data Siswa](../../frontend/src/app/data-siswa/page.jsx) memanggil API daftar, edit, tambah, pengakhiran keanggotaan, impor siswa, dan impor biodata. [Modal impor siswa](../../frontend/src/components/import/ImportStudentsModal.jsx) menampilkan baris yang gagal; [modal biodata](../../frontend/src/components/import/ImportStudentBiodataModal.jsx) menangani berkas biodata.
- [Controller](../../backend/controllers/siswa/manage.go), [layanan siswa](../../backend/services/student_management.go), [layanan biodata](../../backend/services/biodata.go), [status dan riwayat](../../backend/migrations/016_riwayat_keanggotaan.sql), serta [kunci Leger](../../backend/services/leger_lock.go) mengatur penyimpanan dan akses. Guru mapel hanya mendapat daftar dasar untuk kelas yang diajar; NISN dan biodata pribadi dibatasi kepada Admin dan Wali Kelas yang bertugas.
- [Uji MariaDB](../../backend/services/student_management_integration_test.go) menggunakan database uji terpisah untuk NIS dengan nol, pemeriksaan akses, pembatalan impor biodata, impor parsial, nilai dan retensi keanggotaan. Uji ini tidak membuktikan seluruh interaksi browser telah diperiksa.
