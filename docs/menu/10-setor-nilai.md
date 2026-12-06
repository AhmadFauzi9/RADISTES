# Setor Nilai

**Cakupan:** Pengisian dan pengiriman nilai guru serta pemantauan Admin.

**Batas:** Simpan draft di browser dan status kirim di memori memiliki ketahanan yang berbeda. Status pada satu sesi tidak membuktikan nilai tersedia di sesi wali atau perangkat lain.

**Status.** Draft tersimpan di browser. Status pengiriman dan hasil Leger masih berada di memori frontend. Pengiriman lintas akun atau perangkat menunggu integrasi Go.

**Bukti kode:** Halaman membaca dan menyimpan draft melalui gradeDraftStorage, lalu meneruskan nilai dan status ke AppContext. Penyimpanan draft yang berhasil tidak sama dengan keberhasilan kirim ke backend.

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
- [Penyimpanan draft](../../frontend/src/lib/gradeDraftStorage.js), [aturan DKN](../../frontend/src/lib/dknScores.js), dan [modal impor](../../frontend/src/components/import/ImportDknModal.jsx) menangani data yang diisi atau diunggah.
- Uji draft setelah muat ulang, kirim dengan isian lengkap, edit setelah kirim, lalu kirim ulang. Coba juga saat Leger terkunci. [Kontrol guru](../perilaku-frontend-radistes.md#setor-nilai-untuk-guru) · [Kontrol Admin](../perilaku-frontend-radistes.md#setor-nilai-untuk-admin) · [Modal Impor DKN](../perilaku-frontend-radistes.md#modal-impor-dkn)
