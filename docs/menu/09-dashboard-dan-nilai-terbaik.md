# Dashboard dan Nilai Terbaik

**Cakupan:** Ringkasan untuk Admin, Wali Kelas, dan Guru Mapel.

**Batas:** Ringkasan mengikuti data frontend yang tersedia pada sesi tersebut. Angka yang tampil tidak membuktikan bahwa setoran sudah tersimpan di server.

**Status.** Ringkasan ditampilkan menurut peran akun. Nilai dan penugasan yang dipakai kartu berasal dari data yang tersedia di frontend.

**Bukti kode:** Dashboard dan halaman Nilai Terbaik memakai data AppContext, nilai dari server, dan aturan penugasan frontend. Notifikasi demo bukan bukti pengiriman; periksa status penugasan dan Leger server.

1. Setelah login, buka **Dashboard**. Admin melihat ringkasan sekolah. Wali Kelas melihat informasi sesuai rombel asuh. Guru Mapel melihat kelas dan mapel yang diampu, progres nilai, dan tenggat.
2. Guru Mapel dapat membuka **Setor Nilai** dari Dashboard. Jika memiliki beberapa penugasan, kartu **3 Nilai Terbaik** berpindah otomatis setiap 6 detik. Gunakan panah untuk berpindah atau tombol jeda untuk menghentikan pergantian sementara.
3. Buka **Nilai Terbaik** dari sidebar untuk melihat daftar nilai terbaik yang tersedia bagi peran tersebut.

**Contoh.** Jika guru mengampu Matematika di `7A` dan `7B`, periksa nama rombel pada kartu sebelum membaca peringkat. Jeda pergantian jika ingin memeriksa satu rombel lebih lama.

Halaman Dashboard dan Nilai Terbaik membaca akun, pilihan penugasan, dan nilai di AppContext. [Dashboard](../../frontend/src/app/page.jsx) · [Nilai Terbaik](../../frontend/src/app/nilai-terbaik/page.jsx) · [AppContext](../../frontend/src/context/AppContext.jsx)

**Cek hasil.** Bandingkan Dashboard Admin, Wali Kelas, dan Guru Mapel. Untuk guru yang mengampu dua rombel, uji perpindahan otomatis, panah, dan jeda. [Rincian kontrol](../perilaku-frontend-radistes.md#dashboard-dan-nilai-terbaik)
