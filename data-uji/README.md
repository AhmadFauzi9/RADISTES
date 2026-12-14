# Data dummy RADISTER

Dataset fiktif ini dibuat atas instruksi pemilik pada 13 Desember 2026 sebagai pengganti salinan data sekolah untuk pengujian. Database **`radister_dummy_test_dev`** terpisah dari database aplikasi `radister`.

## Buka aplikasi uji

**http://127.0.0.1:3003**, dengan backend khusus di **http://127.0.0.1:18082**. Kedua proses dijalankan saat dataset disiapkan. Jika sudah berhenti, jalankan kembali menggunakan petunjuk di bawah.

| Username    | Password dummy | Peran                                  |
| ----------- | -------------- | -------------------------------------- |
| `admin-uji` | `AdminUji123!` | Admin                                  |
| `budi`      | `Budi01`       | Wali kelas 7A dan Guru Mapel, kode 901 |
| `siti`      | `Siti02`       | Guru Mapel, kode 902                   |
| `fahri`     | `Fahr03`       | Guru Mapel, kode 903                   |

Semua akun, nomor identitas dan gambar adalah data uji. Password tetap di atas hanya untuk dataset dummy; generator ini tidak mengubah aturan pembuatan akun otomatis pada aplikasi.

## Isi dataset

- Tahun ajaran **2026/2027**, semester **GANJIL**, periode **STS**, kelas **7A**.
- **30 siswa**, NIS `990001`–`990030`, NISN fiktif 10 digit, 15 putra dan 15 putri. Biodata, tempat/tanggal lahir dan nama orang tua tersedia.
- **3 guru**, satu penugasan wali, **15 mapel** dan **15 penugasan guru mapel**; masing-masing guru mengampu lima mapel.
- **450 baris nilai** dengan UH1–UH5, STS dan nilai akhir, serta 15 draft/setoran yang konsisten dengan Leger.
- NIS `990001`: nilai 0. NIS `990002`: nilai 50. NIS `990003`: nilai 70. NIS `990004`: nilai 100. Siswa lainnya memiliki variasi nilai. Siswa `990008` mempunyai nama dan catatan panjang.
- Absensi, pengembangan diri, akhlak dan catatan wali untuk seluruh siswa.
- Identitas madrasah berlabel fiktif, logo, tanda tangan kepala/wali dan NIPY contoh 14 digit.
- Leger awal tidak dikunci agar dapat diedit. Wali dapat memeriksa lalu mengunci Leger sebelum menguji penerbitan arsip. Generator belum menerbitkan arsip raport.

## Berkas pembanding dan cadangan

Backup SQL, kunci dan bukti email operasional disimpan lokal serta tidak diunggah ke GitHub. Generator, manifest dummy dan CSV pembanding tetap tersedia di repository. Tautan ke berkas lokal hanya dapat dibuka pada komputer yang menyimpan hasil pengujian tersebut.

| Berkas                                     | Kegunaan                                                                                                              |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| [radister-dummy.json](radister-dummy.json) | Manifest, akun uji dan 450 hasil nilai yang diharapkan.                                                               |
| [nilai-harapan.csv](nilai-harapan.csv)     | Pembanding nilai per siswa dan mapel; dapat dibuka di Excel. Ini bukan template impor aplikasi.                       |
| [radister-dummy.sql](radister-dummy.sql)   | Backup schema/data dummy yang sudah diuji pemulihannya.                                                               |
| `radister-dummy-teacher.key`               | Kunci khusus kredensial guru dummy. Berkas lokal ini diabaikan Git; simpan bersama cadangan jika memindahkan dataset. |

Database **`radister_dummy_restore_test_dev`** adalah hasil pemulihan backup. Pada pemeriksaan awal, checksum 50 tabelnya sama dengan sumber. Database pemulihan juga dipertahankan; penggunaan aplikasi uji diarahkan ke `radister_dummy_test_dev`. Backup SQL merupakan snapshot awal dan tidak otomatis diperbarui setelah pengguna mengedit data.

## Jalankan kembali setelah proses berhenti

Terminal pertama, dari folder `backend`:

```powershell
Remove-Item Env:RADISTER_DB_DSN -ErrorAction SilentlyContinue
$env:DB_NAME = 'radister_dummy_test_dev'
$env:RADISTER_ADDR = '127.0.0.1:18082'
$env:RADISTER_SECURE_COOKIE = 'false'
$env:RADISTER_TEACHER_KEY_FILE = (Resolve-Path '../data-uji/radister-dummy-teacher.key').Path
go run main.go
```

Terminal kedua, dari folder `frontend`:

```powershell
$env:RADISTER_API_ORIGIN = 'http://127.0.0.1:18082'
pnpm dev --port 3003
```

Pengaturan tersebut berlaku di terminal dan tidak mengubah `.env` aplikasi. Database tetap tersimpan setelah proses berhenti.

## Buat dataset baru yang kosong

Dari folder `backend`, dengan konfigurasi koneksi MySQL yang sudah tersedia:

```powershell
go run ./cmd/seed-dummy
```

Target default adalah `radister_dummy_test_dev`. Jika sudah berisi data, perintah berhenti tanpa menimpanya. Untuk dataset baru, gunakan nama lain berakhiran `_test_dev` dan folder keluaran lain:

```powershell
go run ./cmd/seed-dummy -database radister_dummy_baru_test_dev -out ../data-uji-baru
```

Generator menolak nama database yang sama dengan konfigurasi aplikasi serta database yang sudah memiliki data pokok. Pengisian memakai satu transaksi dan tidak berjalan pada startup normal.

## Hasil pemeriksaan

Login keempat akun dan perbedaan peran lulus. API menampilkan 30 siswa, tiga guru, 15 penugasan dan 450 nilai; seluruh nilai akhir cocok dengan manifest. Chrome memuat halaman Admin Data Siswa, Wali Kelas, Guru Mapel, Leger dan Raport serta Setor Nilai ketiga guru tanpa galat JavaScript. Backup dan pemulihan 50 tabel mempunyai checksum sama. Login keempat akun pada database hasil pemulihan dan pembacaan 450 nilai juga lulus. Password guru pada hasil pemulihan juga dapat didekripsi memakai kunci dummy. Pratinjau NIS 990002 menampilkan 15 nilai 50, jumlah 750, huruf Lima Puluh, logo dan dua tanda tangan. Generator yang dijalankan ulang menolak data yang sudah ada.

Hasil ini membuktikan dataset dummy dan pemulihannya; tidak membuktikan kecocokan data sekolah sebenarnya atau hasil printer fisik. `pnpm build` tidak dijalankan.

## Uji lingkungan dan email dengan data dummy

Database `radister_ops_20261213_b_test_dev` memuat salinan dataset fiktif untuk pemeriksaan layanan. Migrasi dijalankan dua kali dan tetap menghasilkan 30 siswa serta 450 nilai. Pengujian HTTP memakai socket TCP, cookie dan sesi sebenarnya.

Pengujian memakai implementasi SMTP aplikasi melalui server penerima loopback: STARTTLS, verifikasi sertifikat dan AUTH PLAIN. Dua email verifikasi/pemulihan diterima oleh alamat fiktif `admin-uji@radister.test`. Sertifikat tidak dipercaya dan kredensial SMTP salah ditolak. Alur verifikasi email, reset password dengan dua bukti, pencabutan dua sesi dan penolakan penggunaan ulang kode lulus. Password Admin dataset operasional dikembalikan ke `AdminUji123!`. Kepercayaan CA uji hanya berlaku dalam proses tes; trust store Windows dan kode TLS aplikasi tidak diubah.

Bukti tersimpan pada [hasil uji lokal](operasional/hasil-uji.txt), [email verifikasi](operasional/mailbox/01-verifikasi.eml), dan [email pemulihan](operasional/mailbox/02-pemulihan.eml). Kedua email adalah arsip pengujian; kode di dalamnya bukan kode masuk aplikasi yang sedang aktif.

Probe terpisah memakai konfigurasi SMTP dari `.env`: koneksi, TLS/sertifikat dan autentikasi **lulus**. Probe hanya melakukan koneksi, login dan QUIT, tanpa MAIL/RCPT/DATA. Lihat [hasil probe konfigurasi](operasional/smtp-konfigurasi.txt). Pada 14 Desember 2026, pemilik menentukan tujuan `ahmad.uzzi9@gmail.com`. Satu email berjudul **Uji SMTP RADISTER - Data Dummy** dikirim dan diterima server SMTP setelah DATA selesai. Lihat [isi email](operasional/email-uji-20261214.eml) dan [catatan penerimaan SMTP](operasional/email-uji-20261214-receipt.json). Pengiriman tidak diulang otomatis. Pemilik mengutip isi pesan pada 14 Desember 2026, sehingga penerimaan email terkonfirmasi. Folder inbox atau spam tidak disebutkan. Butir layanan operasional sudah dicentang; respons SMTP saja sebelumnya tidak dianggap bukti penerimaan.

Untuk mengulang uji dummy dari folder `backend`, pilih nama database baru:

```powershell
$env:RADISTER_OPERATIONAL_TEST_DB_NAME = 'radister_ops_' + (Get-Date -Format 'yyyyMMdd_HHmmss') + '_test_dev'
try {
    go test -count=1 -run TestOperationalDummySMTP -v ./config
} finally {
    Remove-Item Env:RADISTER_OPERATIONAL_TEST_DB_NAME -ErrorAction SilentlyContinue
}
```

Tes ini membuat dataset baru pada server MySQL yang dikonfigurasi, menolak database berisi tabel, lalu menutup server HTTP/SMTP sementara. Database dan bukti terakhir dipertahankan. Tes tidak otomatis berjalan pada `go test ./...` tanpa variabel tersebut. Probe koneksi SMTP asli juga hanya berjalan jika `RADISTER_SMTP_PROBE=1`; probe tidak mengirim email.
