# Dashboard dan Nilai Terbaik

**Tanpa penugasan:** Dashboard tetap menampilkan kartu ringkasan sesuai peran; ringkasan kelas asuh yang belum tersedia menggunakan tanda `—`. Bagian penugasan dan peringkat menampilkan ikon kotak masuk saat kosong. Pada Nilai Terbaik, Wali tetap melihat filter kelas/bagian yang terkunci sesuai hak akses, bagian tiga peringkat dan tabel 10 besar kosong. Guru Mapel tetap melihat bagian peringkat mapel dengan pesan data belum tersedia. Kelas atau siswa di luar penugasan tidak ditampilkan sebagai pengganti.

## Tombol dashboard dan navigasi bersama

| Tombol atau kontrol                                                        | Perilaku                                                                                                                 |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Perluas sidebar / Ciutkan sidebar**                                      | Mengubah lebar menu samping; nama ikon muncul sebagai petunjuk saat menu diciutkan.                                      |
| Item sidebar                                                               | Membuka halaman yang tersedia untuk peran akun. **Keluar dari Akun** menjalankan logout.                                 |
| **Informasi akun**                                                         | Membuka menu akun untuk menuju profil, keamanan atau aktivitas sesuai peran, serta logout.                               |
| **Notifikasi Setoran Nilai Masuk**                                         | Admin/Wali membuka daftar setoran yang belum dibaca dan dapat menandai setiap kiriman sebagai dibaca untuk akun sendiri. |
| **Pencarian cepat**                                                        | Memfilter data yang telah dimuat untuk akun dan periode; Escape menutup hasil.                                           |
| **Penugasan sebelumnya / berikutnya** dan **Jeda / Lanjutkan**             | Mengendalikan pergantian kartu peringkat penugasan guru.                                                                 |
| **Pratinjau Raport Juara 1**                                               | Membuka pratinjau raport siswa peringkat pertama pada kartu yang menyediakannya.                                         |
| Tautan **Setor Nilai**, **Leger** atau **Cetak Raport PDF** pada dashboard | Membuka halaman tujuan sesuai tautan dan hak akses akun.                                                                 |
| **Coba lagi** pada peringatan data siswa dan nilai                         | Meminta ulang data siswa dan nilai untuk konteks yang aktif. Badge merah **Gagal memuat** menandai kegagalan.            |

Pada ringkasan kelas Wali, siswa yang sudah memiliki nilai nol tetap dihitung dalam rata-rata kelas dan rentang nilai. Siswa yang belum memiliki nilai pada mapel aktif tidak disertakan; jika belum ada nilai, ringkasan menampilkan `—`. Rata-rata tiap siswa tetap menggunakan perhitungan Leger, termasuk pembagi seluruh mapel aktif.

**Cakupan:** Ringkasan untuk Admin, Wali Kelas, dan Guru Mapel.

**Keputusan pemilik:** galat pemuatan dari permintaan lama yang sudah dibatalkan diabaikan ketika akun, periode, atau pemuatan terbaru berubah, agar tidak menimpa konteks baru. Kegagalan permintaan yang masih aktif tetap ditampilkan.

**Keputusan pemilik:** setiap kartu penugasan Dashboard guru menampilkan nama mata pelajaran agar beberapa mapel pada kelas yang sama dapat dibedakan tanpa keterangan tambahan.

**Keputusan pemilik:** ringkasan kelengkapan Dashboard menggunakan nilai akhir Leger yang sudah dimuat, bukan status kesiapan draft. Kesiapan draft dan status pengiriman diperiksa pada menu Setor Nilai.

**Keputusan pemilik:** pada Dashboard guru, hitung setiap rombel dan siswanya satu kali meskipun guru mengajar beberapa mata pelajaran dalam rombel tersebut. Kelengkapan dan progres tetap dihitung untuk setiap penugasan kelas dan mata pelajaran.

**Keputusan pemilik:** nilai rata-rata siswa yang benar-benar nol tetap dihitung dalam ringkasan kelas; siswa tanpa nilai pada seluruh mapel aktif tidak diikutkan. Jika belum ada siswa dengan nilai, tampilkan `—`. Rata-rata siswa yang baru memiliki sebagian nilai tetap menggunakan seluruh mapel aktif sebagai pembagi sesuai aturan Leger saat ini.

Jika data siswa atau nilai gagal dimuat, badge merah dan pesan menandai kegagalan. Dashboard guru tetap menampilkan statistik dan peringkat dari kelas yang berhasil dimuat, disertai keterangan bahwa ringkasan hanya mencakup kelas tersebut. Nilai Terbaik menandai kelas yang gagal secara terpisah. Angka total sekolah tidak ditampilkan sebagai total lengkap jika ada kelas gagal. Gunakan **Coba lagi** untuk memuat ulang.

**Keputusan pemilik:** jika sumber tahun, kelas, guru, mata pelajaran, atau periode belum siap, ringkasan dan peringkat yang bergantung pada sumber tersebut tidak ditampilkan sebagai data pasti. Kartu terkait menunjukkan status tidak tersedia, sementara data lain yang telah berhasil dimuat tetap dapat ditampilkan.

**Batas:** Ringkasan dihitung dari data yang berhasil dimuat frontend pada sesi tersebut. Nilai, penugasan, dan status setoran berasal dari server sesuai hak akses; perhitungan kartu dilakukan di frontend. Jika pemuatan gagal atau data berubah pada sesi lain, periksa kembali halaman sumber dan muat ulang.

**Sinkronisasi Nilai Terbaik.** Saat Guru Mapel atau Wali membuka menu Nilai Terbaik, aplikasi membaca ulang tahun aktif, master kelas, penugasan, siswa dan nilai Leger dari server. Kartu mengikuti peran: kelas asuh bagi Wali, penugasan mengajar bagi Guru Mapel. Nilai berasal dari nilai akhir Leger yang sudah tersimpan, bukan draft Setor Nilai yang belum dikirim. Selama sumber belum siap, halaman menampilkan status pemuatan; kegagalan sumber ditandai badge merah, bukan peringkat lama atau pesan seolah tidak ada penugasan. **Coba lagi** memuat ulang sumber. Perubahan dari sesi lain dibaca saat menu dibuka kembali atau halaman dimuat ulang; halaman ini tidak berlangganan pembaruan seketika.

**Filter Nilai Terbaik Admin:** pilihan rombel dipisahkan menjadi **Kelas** (tingkat 7, 8, atau 9 yang tersedia pada Master Kelas) dan **Bagian** (A, B, dan seterusnya sesuai tingkat). Ketika tingkat berubah, bagian sebelumnya dipertahankan bila tersedia; jika tidak, bagian pertama yang tersedia dipilih. Kedua filter mengatur rombel yang sama untuk kartu tiga terbaik dan tabel sepuluh besar.

**Koreksi dasar peringkat, 14 Desember 2026.** Sesuai koreksi pemilik, menu Nilai Terbaik pada portal **Wali Kelas** menampilkan tiga peringkat kelas asuh berdasarkan jumlah seluruh mapel, memakai nilai `ranking` yang sama dengan Leger dan Raport. Angka kanan menunjukkan rerata, dengan jumlah nilai di bawahnya. Penugasan mengajar Wali di rombel lain tidak dijadikan kartu peringkat kelas asuh. Dashboard Wali memakai pemilihan tiga peringkat yang sama.

Portal **Guru Mapel** tetap menampilkan tiga nilai akhir tertinggi per mapel/rombel yang diampu, dengan judul dan keterangan yang membedakannya dari peringkat kelas. Contoh: siswa dengan Matematika 80 dapat berada di atas siswa dengan Matematika 77 dalam peringkat mapel, meskipun jumlah seluruh mapelnya lebih rendah. Draft yang sudah disimpan ke database tetapi belum dikirim belum menjadi nilai akhir Leger; pesan kosong sekarang menjelaskan langkah kirim melalui Setor Nilai. Admin melihat peringkat kelas pada Leger/Raport dari perhitungan yang sama; perubahan ini tidak membuka seluruh nilai kelas kepada Guru Mapel dan tidak otomatis mengirim draft.

**Status.** Ringkasan ditampilkan menurut peran akun. Nilai dan penugasan yang dipakai kartu berasal dari data yang tersedia di frontend.

Jika pemuatan siswa atau nilai gagal, Dashboard dan Nilai Terbaik menampilkan pesan kegagalan. Ringkasan dan peringkat yang bergantung pada data tersebut tidak dinyatakan sebagai nol atau kosong; pada Dashboard Admin, jumlah siswa ditampilkan sebagai tanda kosong. Periksa koneksi dan muat ulang.

Jika data tahun ajaran, kelas, guru, atau katalog mapel belum tersedia, Dashboard menahan ringkasan yang bergantung pada data tersebut. Saat periode STS belum tersedia atau masih dimuat, jumlah siswa dan status setoran juga tidak disimpulkan nol. Periksa tahun aktif dan koneksi, lalu muat ulang jika diperlukan.

Pada halaman Nilai Terbaik, katalog yang pernah berhasil dimuat tetap digunakan untuk menampilkan peringkat dengan peringatan ketika katalog terbaru belum dapat dipastikan. Gunakan **Coba muat katalog lagi** untuk memeriksa kembali. Jika katalog belum pernah berhasil dimuat pada sesi tersebut, halaman menampilkan status tidak tersedia, bukan daftar penugasan kosong.

**Notifikasi setoran:** lonceng Admin dan Wali menampilkan jumlah kiriman yang belum dibaca pada periode aktif. Buka lonceng untuk memperbarui daftar, lalu pilih **Tandai dibaca** pada kiriman yang telah diperiksa. Status tersimpan per akun: tindakan Admin A tidak mengubah status Admin B atau Wali. Setiap kiriman ulang merupakan notifikasi tersendiri. Wali hanya melihat setoran kelas yang sedang ditugaskan pada periode tersebut; Admin melihat seluruh kelas. Riwayat setoran yang sudah ada ketika fitur diaktifkan juga dianggap belum dibaca sampai ditandai. Daftar diperbarui ketika lonceng dibuka dan sekitar setiap 30 detik selama halaman terlihat; ini bukan pembaruan seketika.

**Keputusan pemilik, 17 Desember 2026 — butir 6 disetujui:** gunakan tombol **Tandai dibaca** untuk setiap kiriman; membuka lonceng tidak otomatis menandai semua kiriman. Tindakan ini hanya mencatat bahwa pemberitahuan sudah dibaca, tanpa menyetujui nilai, mengunci Leger, atau menerbitkan raport. Kiriman pada penugasan guru yang sudah berakhir tetap dapat muncul sesuai periode dan hak akses pembaca; pembatasan Wali tetap mengikuti kelas yang sedang menjadi penugasannya. Persetujuan ini mempertahankan alur di atas dan tidak menyatakan pengujian baru telah dilakukan.

Jika pemuatan gagal, lonceng menampilkan tanda merah dan panel menampilkan alasan; buka kembali untuk mencoba lagi. Jika penyimpanan status baca gagal, kiriman tidak dianggap sudah dibaca sebelum server mengonfirmasinya. Guru Mapel tanpa penugasan Wali tidak memperoleh lonceng ini. Uji MariaDB sintetis dan browser terhubung memeriksa pemisahan dua Admin dan Wali. [Layanan](../../backend/controllers/siswa/submission_notices.go) · [Navbar](../../frontend/src/components/layout/Header.jsx)

1. Setelah login, buka **Dashboard**. Admin melihat ringkasan sekolah. Wali Kelas melihat informasi sesuai rombel asuh. Guru Mapel melihat kelas dan mapel yang diampu, progres nilai, dan tenggat.
2. Guru Mapel dapat membuka **Setor Nilai** dari Dashboard. Jika memiliki beberapa penugasan, kartu **3 Nilai Terbaik** berpindah otomatis setiap 6 detik. Gunakan panah untuk berpindah atau tombol jeda untuk menghentikan pergantian sementara.
3. Wali Kelas membuka **Nilai Terbaik** untuk melihat tiga peringkat kelas asuh dalam kartu bergaya Profil: inisial siswa, nama, NIS, kelas, badge peringkat, jumlah nilai dan rerata. Di bawahnya terdapat **Peringkat 10 Besar Kelas** yang dipindahkan dari Leger; ikon printer membuka pratinjau raport siswa pada kelas tersebut. Admin mengakses menu yang sama dan memilih kelas melalui dropdown **Kelas**. Guru Mapel melihat satu kartu ringkas per kelas/mapel, berisi tiga baris siswa (peringkat, nama, NIS dan nilai akhir). Kartu tersusun satu kolom pada layar kecil, dua kolom pada layar sedang, tiga pada layar lebar dan empat pada layar sangat lebar. Nama panjang dipotong dalam baris dengan petunjuk nama lengkap saat diarahkan; tidak tersedia tabel peringkat seluruh kelas atau tombol cetak raport pada portal Guru Mapel. Jika belum ada nilai atau penugasan, halaman menjelaskannya. Peringkat dan hak baca server tidak berubah.

Pada statistik kelas yang diampu, jumlah kelas dan siswa menghitung satu rombel sekali meskipun guru mengajar beberapa mapel di rombel itu. Setiap kartu menampilkan kelas dan nama mapel agar penugasan pada kelas yang sama dapat dibedakan. Jumlah nilai lengkap dan belum lengkap dihitung per penugasan rombel–mapel. Kelengkapan Leger adalah rata-rata persentase kelengkapan nilai akhir tiap penugasan, bukan persentase siswa unik. Ringkasan ini tidak memeriksa draft dan tidak menyatakan kesiapan atau status pengiriman; periksa keduanya di Setor Nilai.

Kolom **Pencarian cepat** di navbar mencari nama, NIS/NISN, kelas, atau mapel pada data yang sudah dimuat untuk akun dan periode tersebut. Hasil ditampilkan langsung di bawah kolom, paling banyak delapan baris; ketik lebih rinci jika hasil lebih banyak. Tekan Escape untuk menutupnya. Pencarian ini tidak meminta seluruh isi database: hasil kosong dapat berarti data belum dimuat atau tidak tersedia bagi akun tersebut. Guru Mapel hanya melihat rombel yang dimuat dan mapel yang diampunya.

**Keputusan pemilik:** pertahankan pencarian pada data yang sudah dimuat sesuai cakupan akun, dengan paling banyak delapan hasil yang ditampilkan.

**Contoh.** Jika guru mengampu Matematika di `7A` dan `7B`, periksa nama rombel pada kartu sebelum membaca peringkat. Jeda pergantian jika ingin memeriksa satu rombel lebih lama.

Halaman Dashboard dan Nilai Terbaik membaca akun, pilihan penugasan, dan nilai di AppContext. [Dashboard](../../frontend/src/app/page.jsx) · [Nilai Terbaik](../../frontend/src/app/nilai-terbaik/page.jsx) · [AppContext](../../frontend/src/context/AppContext.jsx)

**Cek hasil.** Bandingkan Dashboard Admin, Wali Kelas, dan Guru Mapel. Untuk guru yang mengampu dua rombel, uji perpindahan otomatis, panah, dan jeda. [Rincian kontrol](../perilaku-frontend-radister.md#dashboard-dan-nilai-terbaik)
