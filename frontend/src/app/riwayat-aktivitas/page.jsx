'use client';

import { useApp } from '@/context/AppContext';
import { useEffect, useState } from 'react';
import { readAccountActivity, readApplicationActivity } from '@/lib/authApi';

const labels = { masuk: 'Masuk', ubah_sandi: 'Ganti password', pemulihan_cadangan: 'Pemulihan dengan kode cadangan', pemulihan_email: 'Pemulihan melalui email', pemulihan_terminal: 'Pemulihan melalui terminal' };
function applicationLabel(event) {
  const browserActions = { cetak_raport:'Meminta cetak raport', cetak_leger:'Meminta cetak Leger', unduh_raport:'Meminta unduh raport', unduh_leger:'Meminta unduh Leger', cetak_biodata:'Meminta cetak biodata siswa', unduh_siswa:'Meminta unduh data siswa', unduh_guru:'Meminta unduh data guru', unduh_wali:'Meminta unduh data wali kelas', buka_dashboard:'Membuka Dashboard', buka_data_siswa:'Membuka Data Siswa', buka_wali_kelas:'Membuka Wali Kelas', buka_guru_mapel:'Membuka Guru Mapel', buka_mata_pelajaran:'Membuka Mata Pelajaran', buka_leger:'Membuka Leger', buka_raport:'Membuka Raport', buka_setor_nilai:'Membuka Setor Nilai', buka_pengaturan_raport:'Membuka Pengaturan Raport', buka_master_kelas:'Membuka Kelas & Tahun Ajaran', buka_nilai_terbaik:'Membuka Nilai Terbaik' };
  browserActions.unduh_status_setoran = 'Meminta unduh status setoran';
  Object.assign(browserActions, { unduh_template_siswa:'Meminta unduh template siswa', unduh_template_biodata:'Meminta unduh template biodata', unduh_template_wali:'Meminta unduh template wali', unduh_template_guru:'Meminta unduh template guru', unduh_contoh_dkn:'Meminta unduh contoh DKN' });
  if (event.metode === 'LOCAL') return browserActions[event.rute] || 'Aktivitas browser';
  const path = event.rute || '';
  if (path.includes('/impor-dkn')) return 'Mengimpor nilai DKN';
  if (path.includes('/wali/penugasan/impor')) return 'Mengimpor penugasan wali kelas';
  if (path.includes('/notifikasi-setoran/')) return 'Menandai notifikasi setoran dibaca';
  const module = path.includes('arsip-raport') ? 'arsip raport' : path.includes('pendukung-raport') ? 'data pendukung raport' : path.includes('kunci-leger') ? 'kunci Leger' : path.includes('/leger') ? 'nilai Leger' : path.includes('pengaturan-raport') ? 'pengaturan raport' : path.includes('guru-mapel') ? 'penugasan guru mapel' : path.includes('/guru') ? 'guru' : path.includes('mata-pelajaran') ? 'mata pelajaran' : path.includes('tahun-ajaran') ? 'tahun ajaran' : path.includes('master-kelas') ? 'master kelas' : path.includes('wali/penugasan') ? 'penugasan wali kelas' : path.includes('siswa') ? 'data siswa' : path.includes('setoran') ? 'status setoran nilai' : 'data aplikasi';
  const action = event.metode === 'GET' ? 'Memuat' : event.metode === 'POST' ? 'Menambah atau memproses' : event.metode === 'DELETE' ? 'Menghapus atau mengakhiri' : 'Mengubah';
  return `${action} ${module}`;
}

export default function RiwayatAktivitasPage() {
  const { currentUser, isSuperAdmin } = useApp();
  const [result, setResult] = useState({ accountId: null, items: [], status: 'loading' });
  const [shared, setShared] = useState({ accountId: null, items: [], status: 'loading' });
  useEffect(() => {
    let active = true;
    if (!currentUser || !isSuperAdmin) return;
    const accountId = currentUser.id;
    const controller = new AbortController();
    setResult({ accountId, items: [], status: 'loading' });
    setShared({ accountId, items: [], status: 'loading' });
    readAccountActivity(controller.signal)
      .then(data => { if (active) setResult({ accountId, items: data.aktivitas, status: 'ready' }); })
      .catch(error => { if (active && error.name !== 'AbortError') setResult({ accountId, items: [], status: 'error' }); });
    readApplicationActivity(controller.signal)
      .then(data => { if (active) setShared({ accountId, items: data.aktivitas, status: 'ready' }); })
      .catch(error => { if (active && error.name !== 'AbortError') setShared({ accountId, items: [], status: 'error' }); });
    return () => { active = false; controller.abort(); };
  }, [currentUser?.id, isSuperAdmin]);
  if (!currentUser) return null;
  const { items, status } = result.accountId === currentUser.id && isSuperAdmin
    ? result
    : { items: [], status: 'loading' };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Aktivitas Admin</h1>
      {isSuperAdmin && <section aria-labelledby="aktivitas-aplikasi-heading" className="space-y-4 rounded-[24px] border border-slate-200/80 bg-white p-4 text-xs"><div><h2 id="aktivitas-aplikasi-heading" className="text-base font-bold text-slate-900">Aktivitas Aplikasi</h2><p className="mt-1 text-slate-600">Aktivitas aplikasi Admin yang tercatat dapat dilihat oleh semua Admin. Data keamanan akun pribadi tidak ditampilkan di sini.</p></div><div className="overflow-auto rounded-xl border border-slate-200"><table className="w-full text-left"><thead className="bg-slate-100"><tr><th className="p-3">Waktu</th><th className="p-3">Admin</th><th className="p-3">Aktivitas</th><th className="p-3">Hasil</th></tr></thead><tbody>{shared.accountId === currentUser.id && shared.items.map((item,index) => <tr key={`${item.waktu}-${index}`} className="border-t"><td className="p-3">{new Date(item.waktu).toLocaleString('id-ID')}</td><td className="p-3">{item.pelaku}</td><td className="p-3">{applicationLabel(item)}</td><td className="p-3">{item.metode === 'LOCAL' ? 'Permintaan tercatat' : item.status >= 200 && item.status < 300 ? 'Berhasil' : `Tidak berhasil (${item.status})`}</td></tr>)}{(shared.accountId !== currentUser.id || !shared.items.length) && <tr><td colSpan={4} className="p-6 text-center text-slate-600">{shared.accountId !== currentUser.id || shared.status === 'loading' ? 'Memuat aktivitas...' : shared.status === 'error' ? 'Aktivitas gagal dimuat. Muat ulang halaman.' : 'Belum ada aktivitas aplikasi tercatat.'}</td></tr>}</tbody></table></div></section>}
      {isSuperAdmin ? (
        <section aria-labelledby="aktivitas-akun-heading" className="space-y-4 rounded-[24px] border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.3)] sm:p-5">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700">
              <i className="fa-solid fa-clock-rotate-left" />
            </span>
            <div className="space-y-1">
              <h2 id="aktivitas-akun-heading" className="text-base font-bold tracking-tight text-slate-950">Aktivitas Keamanan Akun Saya</h2>
              <p className="text-xs leading-relaxed text-slate-600">Lihat riwayat masuk, perubahan password, dan pemulihan akun Admin.</p>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table aria-labelledby="aktivitas-akun-heading" className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th scope="col" className="px-3 py-2.5 sm:px-4">Waktu</th>
                  <th scope="col" className="px-3 py-2.5 sm:px-4">Aktivitas</th>
                  <th scope="col" className="px-3 py-2.5 sm:px-4">Hasil</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => <tr key={`${item.waktu}-${item.aktivitas}-${index}`} className="border-t border-slate-200"><td className="px-3 py-2.5 sm:px-4">{new Date(item.waktu).toLocaleString('id-ID')}</td><td className="px-3 py-2.5 sm:px-4">{labels[item.aktivitas] || 'Aktivitas akun'}</td><td className="px-3 py-2.5 sm:px-4">Berhasil</td></tr>)}
                {!items.length && <tr>
                  <td colSpan={3} className="border-t border-slate-200 px-4 py-10 text-center">
                    <i aria-hidden="true" className="fa-solid fa-clock-rotate-left mb-2 text-lg text-slate-400" />
                    <p className="font-semibold text-slate-800">{status === 'loading' ? 'Memuat riwayat...' : status === 'error' ? 'Riwayat gagal dimuat' : 'Belum ada aktivitas tercatat'}</p>
                    <p className="mt-1 text-slate-600">{status === 'error' ? 'Muat ulang halaman untuk mencoba kembali.' : 'Hanya aktivitas yang tercatat pada server ditampilkan.'}</p>
                  </td>
                </tr>}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <p className="text-sm text-slate-600">Aktivitas Akun hanya tersedia untuk Admin.</p>
      )}
    </div>
  );
}
