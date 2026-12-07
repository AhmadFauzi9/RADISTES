# Setor Nilai

**Cakupan:** Pengisian dan pengiriman nilai guru serta pemantauan Admin.

**Batas:** Katalog mapel, penugasan, dan pengaturan raport dibaca dari server. Pengujian lintas sesi memakai data sintetis, bukan data sekolah.

Pada tabel status Admin, kolom **Kode** menampilkan kode kurikulum guru. Jika kode belum ditetapkan, tabel menampilkan `—`; identitas internal tetap dipakai untuk menghubungkan status setoran.

**Status.** Draft, revisi setoran, dan nilai Leger disimpan melalui Go/MySQL. Pengiriman membutuhkan STS untuk seluruh siswa aktif. Pengulangan kirim pada revisi yang sama tidak membuat setoran baru.

**Bukti kode:** Halaman memanggil API draft dan setoran; [layanan penilaian](../../backend/services/penilaian.go) memeriksa penugasan, revisi, siswa aktif, rentang nilai dan kunci dalam transaksi. Penyimpanan draft tidak mengubah Leger sampai kirim berhasil.

Pengiriman ditolak jika terdapat lebih dari satu guru aktif untuk mata pelajaran, rombel, dan periode yang sama. Minta Admin memeriksa dan mengakhiri penugasan yang tidak digunakan; sistem tidak memilih guru atau menghapus riwayat nilai secara otomatis.

## Untuk guru

1. Buka **Setor Nilai**. Pilih **Kelas**, **Bagian**, dan **Mata Pelajaran yang Diampu**.
2. Isi **UH 1–5** dan **Nilai STS**. Untuk mengisi angka yang sama, pilih kolom tujuan isi cepat dan terapkan ke seluruh siswa. Anda juga bisa mengunduh **Template DKN**, mengisinya di Excel, lalu mengimpor ke draft.
3. Periksa **Rata-rata** dan **Ketercapaian**. Klik **Simpan Draft Nilai** jika ingin melanjutkan nanti.
4. Jika isian seluruh rombel sudah valid, pilih **Kirim Nilai ke Wali Kelas**. Periksa status **Sudah dikirim**. Jika ada perubahan setelah kirim, kirim ulang setelah selesai.

**Contoh.** Isi cepat **UH 1** dengan `75` untuk satu rombel. Pindah ke halaman siswa berikutnya dan periksa bahwa UH 1 juga berubah. Isi STS sesuai nilai masing-masing siswa sebelum mengirim.

## Untuk Admin

1. Buka **Setor Nilai** dan gunakan filter rombel, status, atau pencarian.
2. Periksa penugasan yang belum mengirim. Gunakan **Ekspor Excel** untuk mengunduh hasil filter.
3. Untuk koreksi nilai akhir, buka **Leger**. [Panduan Leger](11-leger.md)

## Letak kode dan cara menguji

- [Halaman Setor Nilai](../../frontend/src/app/setor-nilai/page.jsx) dan [tabel Admin](../../frontend/src/components/grades/SubmissionTable.jsx) menampilkan dua alur tersebut.
- [API](../../frontend/src/lib/authApi.js), [aturan DKN](../../frontend/src/lib/dknScores.js), dan [modal impor](../../frontend/src/components/import/ImportDknModal.jsx) menangani data yang diisi atau diunggah. Draft lama di browser tidak otomatis dipindahkan ke server.
- Uji draft setelah muat ulang, kirim dengan isian lengkap, edit setelah kirim, lalu kirim ulang. Coba juga saat Leger terkunci. [Kontrol guru](../perilaku-frontend-radistes.md#setor-nilai-untuk-guru) · [Kontrol Admin](../perilaku-frontend-radistes.md#setor-nilai-untuk-admin) · [Modal Impor DKN](../perilaku-frontend-radistes.md#modal-impor-dkn)
