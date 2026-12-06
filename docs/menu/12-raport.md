# Raport

**Cakupan:** Pratinjau dan keluaran raport oleh Admin dan Wali Kelas.

**Batas:** Keluaran mengikuti data frontend dan pengaturan browser yang tersedia. Pratinjau atau tombol cetak belum membuktikan hasil A4 dan cetak massal sesuai pada printer tertentu.

**Status.** Kode frontend menyediakan pratinjau, cetak, dan unduhan dari data frontend. Pengaturan raport dan tanda tangan masih mengikuti data yang tersedia di browser.

**Bukti kode:** Halaman menyiapkan data siswa dan memakai komponen pratinjau, template cetak, serta fungsi unduh PDF. Keberadaan komponen tidak membuktikan tampilan cetak dan hasil massal sesuai pada browser atau printer tertentu.

1. Buka **Raport**. Admin dapat menyaring **Kelas** dan **Bagian**. Wali Kelas melihat rombel asuhnya. Gunakan pencarian untuk menemukan siswa.
2. Klik **Pratinjau Raport** di baris siswa. Periksa kop, biodata, nilai, tanggal, dan tanda tangan. Gunakan panah untuk pindah ke siswa lain dalam rombel yang sama.
3. Admin dapat memilih **Unduh Raport PDF**. Wali dapat memilih **Simpan PDF**, lalu pilih printer atau **Save as PDF** pada dialog cetak.
4. Sebelum cetak atau unduh massal, periksa filter. Aksi massal menyertakan seluruh hasil filter, termasuk halaman tabel lain. Gunakan **Unduh Leger Excel** atau **Cetak Leger (PDF)** untuk rekap.

**Contoh.** Untuk satu siswa, cari NIS-nya, cek nama pada pratinjau, lalu unduh atau cetak. Untuk seluruh `7A`, kosongkan pencarian nama dan pastikan filter menunjukkan `7A` sebelum memilih aksi massal.

Halaman menyiapkan pilihan siswa, lalu komponen raport membentuk dokumen A4. [Halaman Raport](../../frontend/src/app/cetak-raport/page.jsx) · [Pratinjau](../../frontend/src/components/raport/RaportPreviewModal.jsx) · [Template cetak](../../frontend/src/components/raport/PrintableRaport.jsx) · [Unduhan PDF](../../frontend/src/lib/downloadRaportPdf.js)

**Cek hasil.** Periksa satu halaman A4 per siswa. Uji satu raport dan keluaran massal, termasuk catatan panjang serta tanda tangan. [Rincian kontrol](../perilaku-frontend-radistes.md#raport-dan-pratinjau)
