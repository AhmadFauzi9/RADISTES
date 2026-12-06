# Mata Pelajaran

**Cakupan:** Pengaturan katalog mata pelajaran oleh Admin.

**Batas:** Perubahan katalog mengikuti penyimpanan browser. Dokumen ini tidak membuktikan katalog yang sama tersedia pada perangkat lain atau tersimpan di Go.

**Status.** Admin dapat mengatur daftar mapel di frontend. Perubahan katalog tersimpan pada browser melalui pengaturan sekolah.

**Bukti kode:** AppContext membaca dan menyimpan pengaturan sekolah di localStorage; katalog aktif diturunkan dari pengaturan itu. Uji urutan dan relasi induk–submapel dengan data contoh sebelum menyatakan perilaku sesuai acuan.

1. Buka **Data Master → Mata Pelajaran**. Centang mapel yang perlu tampil di Leger.
2. Gunakan **Pindah ke atas** dan **Pindah ke bawah** untuk menyusun urutan yang juga akan dipakai di Leger.
3. Klik **Edit mata pelajaran** untuk mengubah kode, induk, atau nama. Gunakan kode unik. Klik **Simpan**. Untuk menghapus mapel dari katalog, pilih **Hapus mata pelajaran**, lalu konfirmasi.

**Contoh.** Aktifkan **PAI** jika ingin satu kolom gabungan. Sistem akan menonaktifkan empat submapel agama. Jika ingin kolom terpisah, aktifkan submapel dan cek bahwa PAI menjadi nonaktif. Aturan yang sama berlaku antara **MULOK** dan submapelnya.

Halaman menyimpan katalog melalui AppContext. Fungsi katalog memeriksa induk, anak, urutan, dan status aktif sebelum daftar dipakai pada Leger dan pilihan penugasan. [Halaman Mata Pelajaran](../../frontend/src/app/mata-pelajaran/page.jsx) · [Aturan katalog](../../frontend/src/lib/subjectCatalog.js) · [AppContext](../../frontend/src/context/AppContext.jsx)

**Cek hasil.** Ubah susunan dua mapel, lalu buka Leger dan periksa urutannya. Aktifkan induk dan submapel secara bergantian. [Rincian kontrol](../perilaku-frontend-radistes.md#data-master-mata-pelajaran)
