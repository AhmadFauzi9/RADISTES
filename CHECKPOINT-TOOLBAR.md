# Checkpoint pembaruan tampilan toolbar

Tanggal: 20 Desember 2026.

- **Tag checkpoint lokal:** `checkpoint-toolbar-20261220-150631`.
- **Commit sebelum perubahan:** `53c7557f97da4544ce9df104ae390166db33cdb9`.
- Checkpoint dibuat dan diverifikasi sebelum penyuntingan, saat direktori kerja bersih.
- Pembaruan toolbar setelah checkpoint dicatat dalam commit terpisah. Tag checkpoint disertakan dalam push agar acuan rollback juga tersedia di GitHub.

## Tampilan yang diperbarui

Versi tombol besar dengan label terlihat dibatalkan atas koreksi pemilik. Revisi mengikuti bentuk kelompok dari gambar pemilik dengan warna slate-900 yang sama dengan sidebar RADISTER dan ikon putih. Saat hover atau fokus keyboard, tombol berlatar putih dengan ikon slate-900; khusus hapus, ikonnya merah. Latar putih muncul saat hover/fokus, bukan permanen. Tetap tanpa teks tambahan di samping ikon.

Tombol di dalam kelompok berukuran 28 x 28 piksel dengan padding kelompok 4 piksel (tinggi kelompok 36 piksel). Filter dan input tetap mengikuti ukuran sebelumnya. Pada Setor Nilai, hanya tombol tindakan yang masuk kelompok; pilihan kolom dan input nilai tetap di luar. Tooltip, tautan, API dan database tetap mengikuti perilaku sebelumnya. Syarat tindakan tetap diberlakukan melalui penjagaan klik berikut.

Sebanyak 35 tombol toolbar yang sebelumnya memakai native disabled kini tetap dapat diklik. Jika syarat belum terpenuhi, modal menjelaskan alasannya dan hanya menyediakan Tutup. Tidak ada handler atau submit yang dijalankan, dan penutupan modal tidak meneruskan tindakan secara otomatis. Jika syarat terpenuhi, handler atau submit semula tetap digunakan. Modal memakai portal ke body agar tidak membuat form bersarang dan penghentian propagasi mencegah tombol Tutup mengirim formulir induk. Pemeriksaan server dan pembatasan peran tetap berlaku.

Gaya tambahan berada pada frontend/src/app/toolbar.css dan hanya berlaku pada tombol toolbar yang ditandai. CSS global dan sidik template raport tetap sama dengan checkpoint. Checkpoint awal tetap tersedia untuk rollback penuh.

Pada Data Siswa, hanya ada satu tombol ikon **Tambah** pada kelompok toolbar yang sama. Klik membuka dropdown **Tambah Siswa**, **Impor Siswa**, dan **Impor Biodata Siswa**; setiap pilihan membuka modal yang sudah ada. Dropdown menutup setelah memilih, klik di luar, Escape, perubahan akun/periode, atau tindakan menjadi nonaktif. Panah atas/bawah serta Home/End dapat dipakai untuk memilih dengan keyboard. Ketentuan akses Admin dan kondisi nonaktif tetap dipertahankan.

## Urutan tombol lintas menu

Pola kiri ke kanan: **Tambah → Impor → Edit/Isi massal → Simpan → Kirim/Kunci → Unduh/Ekspor → Cetak → Riwayat/Arsip → Hapus**. Tindakan yang tidak tersedia pada menu/peran tersebut dilewati; tidak dibuat tombol tambahan atau posisi kosong.

- Data Siswa: Tambah (dropdown), Edit Terpilih, Unduh Excel, Riwayat, Hapus Terpilih.
- Guru Mapel: Tambah Guru, Tambah Penugasan, Impor, Edit Terpilih, Unduh Excel, Hapus Terpilih.
- Wali Kelas: Tambah Penugasan, Impor, Edit Terpilih, Unduh Excel, Hapus Terpilih.
- Leger: Impor jika diizinkan, Simpan, Kunci/Buka Kunci, Unduh Excel, Cetak Raport.
- Setor Nilai guru: Impor, Isi Massal, Simpan Draft, Kirim Nilai, Unduh Template.
- Raport: Unduh/Cetak Semua Raport sesuai peran, Unduh Leger, Cetak Leger, Arsip Raport.
- Toolbar satu tindakan pada pemantauan setoran, master atau pengaturan tetap mengikuti tindakan yang tersedia.

Pemindahan dilakukan pada urutan elemen JSX, bukan CSS order. Isi tombol, handler, kondisi disabled, tujuan tautan dan syarat peran dibandingkan sebelum/sesudah dan tetap sama. Bentuk, warna, ukuran, tooltip serta isi dropdown tidak diubah dalam penyelarasan urutan ini.

## Berkas dalam batch

- `frontend/src/app/toolbar.css` — berkas baru untuk gaya toolbar.
- `frontend/src/components/students/StudentAddMenu.jsx` — dropdown tambah/impor Data Siswa.
- `frontend/src/components/common/ToolbarAction.jsx` — tombol dengan modal alasan.
- `frontend/src/lib/toolbarActionGuard.mjs` — alasan dan penjagaan tindakan.
- `frontend/tests/toolbar-action-guard.test.mjs` — pengujian penjagaan klik.
- `frontend/src/components/common/useAppDialog.jsx` — opsi modal tanpa tombol Batal, khusus pemberitahuan ini.
- `frontend/src/app/layout.jsx` — memuat CSS toolbar.
- `frontend/src/app/cetak-raport/page.jsx`.
- `frontend/src/app/data-siswa/page.jsx`.
- `frontend/src/app/guru-mapel/page.jsx`.
- `frontend/src/app/leger/page.jsx`.
- `frontend/src/app/master-kelas/page.jsx`.
- `frontend/src/app/mata-pelajaran/page.jsx`.
- `frontend/src/app/pengaturan/page.jsx`.
- `frontend/src/app/setor-nilai/page.jsx`.
- `frontend/src/app/wali-kelas/page.jsx`.
- `frontend/src/components/grades/SubmissionTable.jsx`.
- Dokumen checkpoint ini dan tautannya pada indeks panduan menu.

## Hasil pemeriksaan

1. Seluruh 384 tes frontend lulus, termasuk 23 tes penjagaan klik dan sidik template raport. Fixture React lokal pada Chrome headless memeriksa tombol tetap enabled, penahanan handler/submit saat syarat gagal, Tutup tidak mengirim formulir induk, dan dropdown Tambah tetap mengikuti syarat. Bukan pengujian seluruh sesi sekolah.
2. CSS toolbar ringkas berhasil dikompilasi dengan Tailwind CLI; tidak dijalankan pnpm build.
3. Sebanyak 39 label tambahan telah dihapus. Revisi kelompok ikon mengikuti warna sidebar RADISTER dan diperiksa melalui kompilasi CSS; fungsi tombol tetap mengikuti checkpoint.
4. Syarat tindakan lama tetap ada, tetapi penolakan toolbar kini dijelaskan melalui modal sesuai instruksi pemilik. Fungsi tindakan yang sudah diizinkan, tooltip dan label aksesibilitas tetap dipertahankan. Tampilan sesi operasional perlu ditinjau pemilik setelah halaman diperbarui.

## Rollback bila tampilan tidak cocok

Cukup minta **“rollback toolbar ke checkpoint-toolbar-20261220-150631”**. Pemulihan dibatasi pada batch visual ini; perbaikan A1–A7 sudah berada di commit checkpoint dan tetap dipertahankan.

Untuk rollback manual kondisi batch saat ini, jalankan dari PowerShell di root proyek. Jika sesudah batch ini ada perubahan lain pada berkas yang sama, tinjau diff dahulu agar perubahan lanjutan tersebut tetap terjaga.

```powershell
Set-Location -LiteralPath 'E:\xampp\htdocs\radister'
$toolbarFiles = @(
  'docs/menu/README.md',
  'docs/menu/05-data-siswa.md',
  'frontend/src/components/common/useAppDialog.jsx',
  'frontend/src/app/layout.jsx',
  'frontend/src/app/cetak-raport/page.jsx',
  'frontend/src/app/data-siswa/page.jsx',
  'frontend/src/app/guru-mapel/page.jsx',
  'frontend/src/app/leger/page.jsx',
  'frontend/src/app/master-kelas/page.jsx',
  'frontend/src/app/mata-pelajaran/page.jsx',
  'frontend/src/app/pengaturan/page.jsx',
  'frontend/src/app/setor-nilai/page.jsx',
  'frontend/src/app/wali-kelas/page.jsx',
  'frontend/src/components/grades/SubmissionTable.jsx'
)
git diff checkpoint-toolbar-20261220-150631 -- @toolbarFiles
git restore --source checkpoint-toolbar-20261220-150631 -- @toolbarFiles
if ($LASTEXITCODE -ne 0) { throw 'Rollback terhenti; periksa pesan Git.' }
Remove-Item -LiteralPath '.\frontend\src\app\toolbar.css'
Remove-Item -LiteralPath '.\frontend\src\components\students\StudentAddMenu.jsx'
Remove-Item -LiteralPath '.\frontend\src\components\common\ToolbarAction.jsx'
Remove-Item -LiteralPath '.\frontend\src\lib\toolbarActionGuard.mjs'
Remove-Item -LiteralPath '.\frontend\tests\toolbar-action-guard.test.mjs'
```

Muat ulang halaman setelah rollback. Dokumen checkpoint dan tag dapat tetap disimpan sebagai catatan; tidak perlu `git reset --hard`, mengubah database, atau membatalkan commit perbaikan sebelumnya.
