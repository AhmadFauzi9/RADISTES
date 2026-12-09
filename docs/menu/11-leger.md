# Leger

## Fungsi tombol dan alur kerja

| Tombol atau kontrol | Perilaku |
| --- | --- |
| **Nilai Mata Pelajaran** / **Ekskul, Akhlak & Absensi** | Mengganti kelompok kolom yang ditampilkan; perubahan pada sel mengikuti aturan simpan dan kunci masing-masing. |
| **Impor DKN Excel** | Admin membuka impor untuk kelas dan mapel. Pilih file lalu **Terapkan ke Leger**; **Unduh Contoh DKN** membuat template dan **Batal** menutup modal. |
| **Kunci leger / Buka kunci leger** | Mengubah status kunci rombel/periode dan membatasi atau membuka kembali perubahan yang dilindungi. |
| **Ekspor leger Excel** | Mengunduh rekap rombel aktif. |
| **Cetak raport PDF** | Membuka halaman Raport; ikon cetak pada baris membuka pratinjau siswa. |
| **Simpan leger** | Meminta penyelesaian perubahan nilai yang masih tertunda untuk rombel aktif; pesan berhasil ditampilkan setelah proses tersebut selesai. Data pendukung mengikuti alur penyimpanannya sendiri sebagaimana diterangkan di bawah. |
| Filter kelas, bagian, pencarian, status dan pagination | Mengatur siswa yang ditampilkan; pilih rombel yang benar sebelum mengubah nilai atau kunci. |

**Cakupan:** Pemeriksaan dan koreksi nilai oleh Admin dan Wali Kelas.

**Batas:** Katalog mapel aktif, pengaturan, dan tanda tangan raport dibaca dari server; perhitungan total, rata-rata, serta peringkat masih menggunakan frontend. Lakukan uji sekolah pada data salinan sebelum pemakaian resmi.

Impor DKN Admin mengubah Leger secara langsung setelah pemeriksaan siswa; berbeda dari impor guru yang masuk ke draft. Baris kosong atau bernilai tidak valid ditampilkan, sementara identitas siswa yang tidak cocok atau ganda menghentikan penyimpanan. Leger terkunci menolak impor.

**Keputusan pemilik, 10 Desember 2026:** baris dengan nilai tidak valid dilaporkan bersama alasannya, sementara baris yang valid tetap dapat diproses. Perbaiki dan unggah ulang file untuk memasukkan baris yang gagal.

Jika daftar siswa dan nilai gagal dimuat, tabel menampilkan pesan kegagalan. Periksa koneksi dan muat ulang; pesan ini bukan bukti bahwa siswa di rombel tersebut kosong.

Jika akun berganti saat penyimpanan masih berjalan, hasil respons sesi lama tidak diterapkan ke tampilan sesi baru. Permintaan yang sudah diterima server mungkin tetap tersimpan; muat dan periksa data server sebelum melanjutkan koreksi.

Jika DKN memuat kolom UH 1–5 dan NILAI STS, nilai raport dihitung ulang dari STS dan UH yang terisi. Impor Admin menyimpan hasil rata-rata di Leger, bukan rincian nilai UH dan STS sebagai draft guru.

Saat impor sedang diproses, tunggu respons sebelum menutup modal atau mengirim ulang. Jika hasil impor dinyatakan belum pasti, tutup modal, muat ulang halaman dan periksa nilai pada Leger sebelum mencoba lagi; server mungkin sudah menyimpan perubahan.

**Status.** Nilai, data pendukung, dan kunci periode/rombel disimpan di Go/MySQL. Koreksi serta impor nilai diperiksa terhadap keanggotaan dan kunci server.

Setiap nilai memiliki revisi. Jika nilai telah diubah dari sesi lain atau diperbarui oleh setoran guru, koreksi dengan revisi lama ditolak; muat ulang data dan periksa kembali sebelum menyimpan. Impor yang memuat nilai dengan revisi lama ditolak seluruhnya agar tidak tersimpan sebagian. Pengujian dua sesi dan database sintetis memeriksa penolakan tersebut.

Simpan dan kunci menunggu perubahan nilai serta data pendukung yang sedang dikirim pada kelas tersebut, termasuk perubahan yang masuk selama proses menunggu. Jika ada perubahan yang gagal, aplikasi tidak menyatakan penyimpanan selesai atau melanjutkan penguncian; periksa pesan dan perbaiki perubahan tersebut.

Jika data pendukung ditolak karena telah diubah dari sesi lain, isian yang gagal masih terlihat pada halaman tersebut tetapi belum tersimpan. Catat atau salin isian yang diperlukan di tempat yang aman sebelum memuat ulang, karena isian lokal hilang saat halaman dimuat ulang. Sesudahnya, periksa data terbaru dan masukkan kembali perubahan yang sesuai; jangan menganggap isian lokal sebagai data server.

**Bukti kode:** [Layanan penilaian](../../backend/services/penilaian.go), [data pendukung](../../backend/services/raport_support.go), dan [kunci](../../backend/services/leger_lock.go) menyimpan perubahan dengan transaksi. AppContext membaca hasilnya dan menghitung statistik di frontend.

1. Buka **Leger**. Admin memilih **Kelas** dan **Bagian**. Wali Kelas melihat rombel asuhnya.
2. Cari siswa atau gunakan **Status Nilai**. Untuk koreksi, ketik angka pada sel mapel, lalu tekan Enter atau pindah fokus. Jika kelas terkunci, pilih **Buka kunci leger** dahulu.
3. Pilih **Ekskul, Akhlak & Absensi** untuk mengisi data pendukung dan catatan. Admin juga dapat memakai **Impor DKN Excel** untuk memasukkan nilai ke Leger.
4. Setelah diperiksa, pilih **Kunci leger**. Gunakan **Ekspor leger Excel** jika membutuhkan rekap seluruh siswa pada rombel aktif. Ikon printer di baris siswa membuka pratinjau raport.

Akhlak yang belum dipilih ditampilkan sebagai **Belum diisi**. Absensi kosong berarti belum diisi; masukkan `0` secara sengaja jika tidak ada hari tidak hadir. Data lama yang telah tersimpan sebagai nol perlu diperiksa karena sistem tidak dapat mengetahui apakah nol tersebut berasal dari isian atau nilai bawaan versi sebelumnya.

Ekspor Leger yang baru mengizinkan pemformatan sel pada lembar yang diproteksi; sel nilai tetap terbuka, sedangkan identitas dan rumus jumlah terkunci. Tempel hanya pada rentang nilai siswa yang tersedia; jika penempelan biasa ditolak oleh program spreadsheet, gunakan **Tempel Khusus → Nilai**.

**Contoh.** Pada Matematika dengan KKM 70, gunakan filter remidi untuk menemukan siswa yang nilainya di bawah KKM. Koreksi nilai pada sel siswa setelah hasilnya disetujui sekolah. Filter tersebut memeriksa KKM tiap mapel, meskipun label pada layar menyebut 70.

Frontend menghitung total, rata-rata, kelengkapan, dan peringkat dari mapel aktif. [Halaman Leger](../../frontend/src/app/leger/page.jsx) · [AppContext](../../frontend/src/context/AppContext.jsx) · [Ekspor Excel](../../frontend/src/lib/legerExcel.js)

Siswa yang belum memiliki nilai pada mapel aktif tidak diberi peringkat dan tidak masuk daftar sepuluh besar; nilai nol yang tercatat tetap dihitung. Siswa dengan nilai sebagian tetap diperingkat menggunakan aturan total dan rata-rata saat ini, sehingga peringkat dapat berubah ketika nilai lain diisi. Jika total dan rata-rata sama, urutannya mengikuti urutan data.

**Cek hasil.** Uji nilai 0, sel kosong, desimal, dan nilai seri. Gunakan Leger terkunci untuk memeriksa bahwa edit dan setoran tertolak. Periksa hasil koreksi dari sesi Wali Kelas setelah Admin menyimpan. [Rincian kontrol](../perilaku-frontend-radistes.md#leger)
