# Leger

## Fungsi tombol dan alur kerja

| Tombol atau kontrol                                     | Perilaku                                                                                                                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Nilai Mata Pelajaran** / **Ekskul, Akhlak & Absensi** | Mengganti kelompok kolom yang ditampilkan; perubahan pada sel mengikuti aturan simpan dan kunci masing-masing.                                                                                                                  |
| **Impor DKN Excel**                                     | Admin membuka impor untuk kelas dan mapel. Pilih file lalu **Terapkan ke Leger**; **Unduh Contoh DKN** membuat template dan **Batal** menutup modal.                                                                            |
| **Kunci leger / Buka kunci leger**                      | Mengubah status kunci rombel/periode dan membatasi atau membuka kembali perubahan yang dilindungi.                                                                                                                              |
| **Ekspor leger Excel**                                  | Mengunduh rekap rombel aktif.                                                                                                                                                                                                   |
| **Cetak raport PDF**                                    | Membuka halaman Raport; ikon cetak pada baris membuka pratinjau siswa.                                                                                                                                                          |
| **Simpan leger**                                        | Meminta penyelesaian perubahan nilai yang masih tertunda untuk rombel aktif; pesan berhasil ditampilkan setelah proses tersebut selesai. Data pendukung mengikuti alur penyimpanannya sendiri sebagaimana diterangkan di bawah. |
| Filter kelas, bagian, pencarian, status dan pagination  | Mengatur siswa yang ditampilkan; pilih rombel yang benar sebelum mengubah nilai atau kunci.                                                                                                                                     |

**Cakupan:** Pemeriksaan dan koreksi nilai oleh Admin dan Wali Kelas.

**Keputusan pemilik:** kunci Leger tetap melindungi nilai dan data pendukung raport; identitas dan biodata siswa dapat diperbaiki sesuai hak akses. Perubahan memperbarui salinan identitas terkunci, sedangkan arsip yang telah diterbitkan tetap tersimpan. Pengujian konflik bersamaan dan browser masih tercatat dalam daftar pekerjaan.

**Keputusan pemilik:** siswa tanpa nilai pada seluruh mapel aktif tidak diberi peringkat; nilai nol yang tercatat tetap dihitung. Siswa yang baru memiliki sebagian nilai tetap diperingkat menggunakan aturan total dan rata-rata Leger saat ini. Urutan siswa dengan hasil seri mengikuti urutan data sebelumnya.

**Pembagian tugas:** Wali Kelas menjadi petugas utama untuk memeriksa dan mengunci Leger rombelnya. Admin tetap dapat membantu membuka dan mengunci kembali jika diperlukan, misalnya saat Wali tidak dapat memperbaiki langsung.

**Keputusan pemilik:** untuk seluruh peran dan menu, tampilkan modal proses dan tahan navigasi serta pergantian akun dari dalam aplikasi selama penyimpanan berlangsung. Fitur menyeluruh ini belum tersedia dan dicatat sebagai pekerjaan lanjutan. Perlindungan dari respons sesi lama tetap diperlukan; menutup browser, koneksi terputus, atau perubahan dari perangkat lain tidak dapat dicegah sepenuhnya oleh modal.

**Keputusan pemilik:** data siswa, nilai, atau status setoran yang gagal dimuat harus ditandai tidak tersedia, bukan dianggap kosong atau belum dikirim. Pemuatan tiap rombel juga perlu dipisahkan agar kegagalan satu rombel tidak menghalangi rombel lain; pemisahan ini belum tersedia dan dicatat dalam daftar pekerjaan.

**Pemulihan impor DKN Admin:** setiap impor memakai ID proses. Jika respons terputus, buka kembali modal untuk memilih **Periksa hasil proses**, **Ulangi proses yang sama**, atau **Tutup proses**. Pengulangan memakai isi dan ID semula sehingga revisi nilai tidak bertambah dua kali. Penutupan memeriksa server: nilai yang sudah tersimpan tetap berlaku; proses yang belum diterima ditandai batal agar kiriman terlambat ditolak. Permintaan sementara tersimpan di IndexedDB per akun pada profil browser asal. Tab lain pada profil tersebut ikut menerima pembaruan; setelah keluar lalu masuk lagi dengan akun yang sama, proses dapat dibuka kembali. Data pemulihan tidak tersedia otomatis pada profil/perangkat lain. Impor Guru Mapel tetap masuk ke draft dan mengikuti pemulihan draft pada menu Setor Nilai.

Uji MariaDB sintetis dan Chrome terhubung ke Next.js serta Go memeriksa respons hilang setelah commit, muat ulang, pengulangan ID yang sama, sinkronisasi dua tab, gangguan sebelum permintaan diterima, penutupan, impor normal setelah penutupan dan pemeriksaan hasil tersimpan. Pemeriksaan database membuktikan pengulangan tidak menambah revisi lagi. Gangguan browser disimulasikan melalui intersepsi permintaan; pengujian ini tidak mencakup seluruh gangguan jaringan fisik.

**Keputusan pemilik:** data contoh dari frontend tidak digunakan sebagai data siswa. Data pendukung yang belum diisi tetap kosong pada Leger, pratinjau, cetak, dan arsip. Nilai nol yang sudah tersimpan pada server tetap ditampilkan sebagai nol karena asalnya tidak dapat dipastikan.

**Keputusan pemilik:** rencanakan tanda saat Wali Kelas aktif dan peringatan bagi Admin yang akan mengubah data kelasnya. Admin tetap dapat melanjutkan dan pemeriksaan konflik tetap diperlukan. Fitur ini belum tersedia; pelaksanaannya dicatat di daftar pekerjaan. Sementara itu, jika perubahan data pendukung ditolak karena konflik, catat isian sebelum memuat ulang dan periksa data terbaru sebelum memasukkannya kembali.

**Batas:** Katalog mapel aktif, pengaturan, dan tanda tangan raport dibaca dari server; perhitungan total, rata-rata, serta peringkat masih menggunakan frontend. Lakukan uji sekolah pada data salinan sebelum pemakaian resmi.

Impor DKN Admin mengubah Leger secara langsung setelah pemeriksaan siswa; berbeda dari impor guru yang masuk ke draft. Baris kosong atau bernilai tidak valid ditampilkan, sementara identitas siswa yang tidak cocok atau ganda menghentikan penyimpanan. Leger terkunci menolak impor.

**Keputusan pemilik, 10 Desember 2026:** pertahankan penghentian seluruh pemasukan apabila identitas tidak cocok atau ganda. Modal memuat daftar nomor baris pada lembar pertama, NIS, nama pada file dan penyebab untuk setiap masalah identitas; siswa yang tercantum berulang menunjuk baris sebelumnya. Bila NIS kosong, impor Admin dapat mencocokkan nama yang unik; nama yang tidak ditemukan atau ambigu dilaporkan. Perbaiki dan pilih ulang file sebelum menerapkan. Masalah nilai tetap ditampilkan terpisah. Daftar ini diperiksa dengan uji unit; pengujian interaktif browser masih diperlukan.

**Keputusan pemilik, 10 Desember 2026:** baris dengan nilai tidak valid dilaporkan bersama alasannya, sementara baris yang valid tetap dapat diproses. Perbaiki dan unggah ulang file untuk memasukkan baris yang gagal.

Jika daftar siswa dan nilai gagal dimuat, tabel menampilkan pesan kegagalan. Periksa koneksi dan muat ulang; pesan ini bukan bukti bahwa siswa di rombel tersebut kosong.

Jika akun berganti saat penyimpanan masih berjalan, hasil respons sesi lama tidak diterapkan ke tampilan sesi baru. Permintaan yang sudah diterima server mungkin tetap tersimpan; muat dan periksa data server sebelum melanjutkan koreksi.

Jika DKN memuat kolom UH 1–5 dan NILAI STS, nilai raport dihitung ulang dari STS dan UH yang terisi. Impor Admin menyimpan hasil rata-rata di Leger, bukan rincian nilai UH dan STS sebagai draft guru.

Saat impor sedang diproses, tunggu respons sebelum menutup modal atau mengirim ulang. Jika hasil impor dinyatakan belum pasti, tutup modal, muat ulang halaman dan periksa nilai pada Leger sebelum mencoba lagi; server mungkin sudah menyimpan perubahan.

**Status.** Nilai, data pendukung, dan kunci periode/rombel disimpan di Go/MySQL. Koreksi serta impor nilai diperiksa terhadap keanggotaan dan kunci server.

Setiap nilai memiliki revisi. Jika nilai telah diubah dari sesi lain atau diperbarui oleh setoran guru, koreksi dengan revisi lama ditolak; muat ulang data dan periksa kembali sebelum menyimpan. Impor yang memuat nilai dengan revisi lama ditolak seluruhnya agar tidak tersimpan sebagian. Pengujian dua sesi dan database sintetis memeriksa penolakan tersebut.

**Keputusan pemilik, 10 Desember 2026:** pertahankan penolakan koreksi atau seluruh kiriman impor ketika revisi nilai sudah berubah. Pengguna memuat ulang dan memeriksa nilai terbaru sebelum mencoba kembali.

**Keputusan pemilik:** sebelum menyatakan simpan selesai atau mengunci Leger, aplikasi menunggu perubahan rombel yang masih diproses, termasuk perubahan yang masuk selama menunggu. Jika ada penyimpanan gagal, simpan tidak dinyatakan selesai dan penguncian tidak dilanjutkan; periksa serta selesaikan perubahan yang gagal sebelum mencoba lagi.

Simpan dan kunci menunggu perubahan nilai serta data pendukung yang sedang dikirim pada kelas tersebut, termasuk perubahan yang masuk selama proses menunggu. Jika ada perubahan yang gagal, aplikasi tidak menyatakan penyimpanan selesai atau melanjutkan penguncian; periksa pesan dan perbaiki perubahan tersebut.

Jika katalog mata pelajaran yang pernah dimuat belum dapat dipastikan terbaru, Leger tetap dapat dilihat dengan peringatan. Pengubahan nilai dan data pendukung, impor, simpan, penguncian atau pembukaan kunci, dan ekspor ditahan sampai katalog diperiksa dan dimuat ulang. Pratinjau Raport tetap dapat dilihat, tetapi pencetakannya ditahan.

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

Siswa yang belum memiliki nilai pada mapel aktif tidak diberi peringkat dan tidak masuk daftar sepuluh besar; nilai nol yang tercatat tetap dihitung. Siswa dengan nilai sebagian tetap diperingkat menggunakan aturan total dan rata-rata saat ini, sehingga peringkat dapat berubah ketika nilai lain diisi. Jika total dan rata-rata sama, urutannya mengikuti urutan data. **Peringkat 10 Besar Kelas** kini berada di menu **Nilai Terbaik**, bersama kartu tiga siswa teratas, bukan di bawah tabel Leger. Petunjuk Wali Kelas tetap berada pada Leger.

**Cek hasil.** Uji nilai 0, sel kosong, desimal, dan nilai seri. Gunakan Leger terkunci untuk memeriksa bahwa edit dan setoran tertolak. Periksa hasil koreksi dari sesi Wali Kelas setelah Admin menyimpan. [Rincian kontrol](../perilaku-frontend-radister.md#leger)

**Wali aktif:** ketika sesi Wali mengirim heartbeat dalam 90 detik terakhir, Leger Admin menjadi hanya baca tanpa tombol untuk melewati penahanan. Edit nilai/data pendukung, impor DKN, simpan dan buka/tutup kunci ditahan selama Wali aktif; ekspor dan pratinjau tetap tersedia. Ketika status belum selesai diperiksa atau gagal dimuat, perubahan juga ditahan. Status diperiksa sekitar setiap 30 detik; setelah Wali logout atau heartbeat kedaluwarsa, perubahan tersedia kembali sesudah pemeriksaan berhasil. Ini penahanan antarmuka berdasarkan status kehadiran, bukan kunci transaksi server dan bukan bukti Wali sedang mengedit. Atas permintaan pemilik 14 Desember 2026, tombol Saya mengerti, lanjutkan dihapus. Uji browser dummy memeriksa aktif, tidak aktif dan kegagalan pemuatan.
