# Dashboard dan Nilai Terbaik

## Tombol dashboard dan navigasi bersama

| Tombol atau kontrol | Perilaku |
| --- | --- |
| **Perluas sidebar / Ciutkan sidebar** | Mengubah lebar menu samping; nama ikon muncul sebagai petunjuk saat menu diciutkan. |
| Item sidebar | Membuka halaman yang tersedia untuk peran akun. **Keluar dari Akun** menjalankan logout. |
| **Informasi akun** | Membuka menu akun untuk menuju profil, keamanan atau aktivitas sesuai peran, serta logout. |
| **Notifikasi Setoran Nilai Masuk** | Admin/Wali membuka dan memuat daftar setoran terakhir; jumlah bukan penanda belum dibaca. |
| **Pencarian cepat** | Memfilter data yang telah dimuat untuk akun dan periode; Escape menutup hasil. |
| **Penugasan sebelumnya / berikutnya** dan **Jeda / Lanjutkan** | Mengendalikan pergantian kartu peringkat penugasan guru. |
| **Pratinjau Raport Juara 1** | Membuka pratinjau raport siswa peringkat pertama pada kartu yang menyediakannya. |
| Tautan **Setor Nilai**, **Leger** atau **Cetak Raport PDF** pada dashboard | Membuka halaman tujuan sesuai tautan dan hak akses akun. |

Pada ringkasan kelas Wali, siswa yang sudah memiliki nilai nol tetap dihitung dalam rata-rata kelas dan rentang nilai. Siswa yang belum memiliki nilai pada mapel aktif tidak disertakan; jika belum ada nilai, ringkasan menampilkan `—`. Rata-rata tiap siswa tetap menggunakan perhitungan Leger, termasuk pembagi seluruh mapel aktif.

**Cakupan:** Ringkasan untuk Admin, Wali Kelas, dan Guru Mapel.

**Batas:** Ringkasan dihitung dari data yang berhasil dimuat frontend pada sesi tersebut. Nilai, penugasan, dan status setoran berasal dari server sesuai hak akses; perhitungan kartu dilakukan di frontend. Jika pemuatan gagal atau data berubah pada sesi lain, periksa kembali halaman sumber dan muat ulang.

**Status.** Ringkasan ditampilkan menurut peran akun. Nilai dan penugasan yang dipakai kartu berasal dari data yang tersedia di frontend.

Jika pemuatan siswa atau nilai gagal, Dashboard dan Nilai Terbaik menampilkan pesan kegagalan. Ringkasan dan peringkat yang bergantung pada data tersebut tidak dinyatakan sebagai nol atau kosong; pada Dashboard Admin, jumlah siswa ditampilkan sebagai tanda kosong. Periksa koneksi dan muat ulang.

Jika data tahun ajaran, kelas, guru, atau katalog mapel belum tersedia, Dashboard menahan ringkasan yang bergantung pada data tersebut. Saat periode STS belum tersedia atau masih dimuat, jumlah siswa dan status setoran juga tidak disimpulkan nol. Periksa tahun aktif dan koneksi, lalu muat ulang jika diperlukan.

**Bukti kode:** Dashboard dan halaman Nilai Terbaik memakai data AppContext, nilai dari server, dan aturan penugasan frontend. Ikon lonceng Admin dan Wali menampilkan setoran terakhir yang tersimpan untuk setiap penugasan aktif pada periode terpilih sesuai hak akses; klik lonceng untuk memuat ulang daftar. Jumlah tersebut bukan jumlah yang belum dibaca. Jika pemuatan gagal, pesan kesalahan dan status **Tidak tersedia** ditampilkan, sementara penanda dan jumlah lama disembunyikan. Guru Mapel tidak mendapat daftar setoran Admin/Wali pada lonceng. [AppContext](../../frontend/src/context/AppContext.jsx) · [Navbar](../../frontend/src/components/layout/Header.jsx)

1. Setelah login, buka **Dashboard**. Admin melihat ringkasan sekolah. Wali Kelas melihat informasi sesuai rombel asuh. Guru Mapel melihat kelas dan mapel yang diampu, progres nilai, dan tenggat.
2. Guru Mapel dapat membuka **Setor Nilai** dari Dashboard. Jika memiliki beberapa penugasan, kartu **3 Nilai Terbaik** berpindah otomatis setiap 6 detik. Gunakan panah untuk berpindah atau tombol jeda untuk menghentikan pergantian sementara.
3. Guru Mapel dan Wali Kelas dapat membuka **Nilai Terbaik** dari sidebar untuk melihat nilai terbaik menurut penugasan mengajar. Jika belum memiliki penugasan mengajar, halaman menampilkan pesan tersebut. Menu ini tidak tampil untuk Admin; jika Admin membuka alamatnya langsung, halaman menyatakan bahwa fitur tersedia untuk guru.

Pada statistik kelas yang diampu, jumlah kelas dan siswa menghitung satu rombel sekali meskipun guru mengajar beberapa mapel di rombel itu. Setiap kartu menampilkan kelas dan nama mapel agar penugasan pada kelas yang sama dapat dibedakan. Jumlah nilai lengkap dan belum lengkap dihitung per penugasan rombel–mapel. Kelengkapan Leger adalah rata-rata persentase kelengkapan nilai akhir tiap penugasan, bukan persentase siswa unik. Ringkasan ini tidak memeriksa draft dan tidak menyatakan kesiapan atau status pengiriman; periksa keduanya di Setor Nilai.

Kolom **Pencarian cepat** di navbar mencari nama, NIS/NISN, kelas, atau mapel pada data yang sudah dimuat untuk akun dan periode tersebut. Hasil ditampilkan langsung di bawah kolom, paling banyak delapan baris; ketik lebih rinci jika hasil lebih banyak. Tekan Escape untuk menutupnya. Pencarian ini tidak meminta seluruh isi database: hasil kosong dapat berarti data belum dimuat atau tidak tersedia bagi akun tersebut. Guru Mapel hanya melihat rombel yang dimuat dan mapel yang diampunya.

**Contoh.** Jika guru mengampu Matematika di `7A` dan `7B`, periksa nama rombel pada kartu sebelum membaca peringkat. Jeda pergantian jika ingin memeriksa satu rombel lebih lama.

Halaman Dashboard dan Nilai Terbaik membaca akun, pilihan penugasan, dan nilai di AppContext. [Dashboard](../../frontend/src/app/page.jsx) · [Nilai Terbaik](../../frontend/src/app/nilai-terbaik/page.jsx) · [AppContext](../../frontend/src/context/AppContext.jsx)

**Cek hasil.** Bandingkan Dashboard Admin, Wali Kelas, dan Guru Mapel. Untuk guru yang mengampu dua rombel, uji perpindahan otomatis, panah, dan jeda. [Rincian kontrol](../perilaku-frontend-radistes.md#dashboard-dan-nilai-terbaik)
