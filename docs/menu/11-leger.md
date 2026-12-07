# Leger

**Cakupan:** Pemeriksaan dan koreksi nilai oleh Admin dan Wali Kelas.

**Batas:** Katalog mapel aktif, pengaturan, dan tanda tangan raport dibaca dari server; perhitungan total, rata-rata, serta peringkat masih menggunakan frontend. Lakukan uji sekolah pada data salinan sebelum pemakaian resmi.

**Status.** Nilai, data pendukung, dan kunci periode/rombel disimpan di Go/MySQL. Koreksi serta impor nilai diperiksa terhadap keanggotaan dan kunci server.

**Bukti kode:** [Layanan penilaian](../../backend/services/penilaian.go), [data pendukung](../../backend/services/raport_support.go), dan [kunci](../../backend/services/leger_lock.go) menyimpan perubahan dengan transaksi. AppContext membaca hasilnya dan menghitung statistik di frontend.

1. Buka **Leger**. Admin memilih **Kelas** dan **Bagian**. Wali Kelas melihat rombel asuhnya.
2. Cari siswa atau gunakan **Status Nilai**. Untuk koreksi, ketik angka pada sel mapel, lalu tekan Enter atau pindah fokus. Jika kelas terkunci, pilih **Buka kunci leger** dahulu.
3. Pilih **Ekskul, Akhlak & Absensi** untuk mengisi data pendukung dan catatan. Admin juga dapat memakai **Impor DKN Excel** untuk memasukkan nilai ke Leger.
4. Setelah diperiksa, pilih **Kunci leger**. Gunakan **Ekspor leger Excel** jika membutuhkan rekap seluruh siswa pada rombel aktif. Ikon printer di baris siswa membuka pratinjau raport.

**Contoh.** Pada Matematika dengan KKM 70, gunakan filter remidi untuk menemukan siswa yang nilainya di bawah KKM. Koreksi nilai pada sel siswa setelah hasilnya disetujui sekolah. Filter tersebut memeriksa KKM tiap mapel, meskipun label pada layar menyebut 70.

Frontend menghitung total, rata-rata, kelengkapan, dan peringkat dari mapel aktif. [Halaman Leger](../../frontend/src/app/leger/page.jsx) · [AppContext](../../frontend/src/context/AppContext.jsx) · [Ekspor Excel](../../frontend/src/lib/legerExcel.js)

**Cek hasil.** Uji nilai 0, sel kosong, desimal, dan nilai seri. Gunakan Leger terkunci untuk memeriksa bahwa edit dan setoran tertolak. Periksa hasil koreksi dari sesi Wali Kelas setelah Admin menyimpan. [Rincian kontrol](../perilaku-frontend-radistes.md#leger)
