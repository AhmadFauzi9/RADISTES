'use client';

import { useApp } from '@/context/AppContext';

export default function RiwayatAktivitasPage() {
  const { currentUser, isSuperAdmin } = useApp();
  if (!currentUser) return null;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Aktivitas Akun Admin</h1>
      {isSuperAdmin ? (
        <section aria-labelledby="aktivitas-akun-heading" className="space-y-4 rounded-[24px] border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.3)] sm:p-5">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700">
              <i className="fa-solid fa-clock-rotate-left" />
            </span>
            <div className="space-y-1">
              <h2 id="aktivitas-akun-heading" className="text-base font-bold tracking-tight text-slate-950">Aktivitas Keamanan</h2>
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
                <tr>
                  <td colSpan={3} className="border-t border-slate-200 px-4 py-10 text-center">
                    <i aria-hidden="true" className="fa-solid fa-clock-rotate-left mb-2 text-lg text-slate-400" />
                    <p className="font-semibold text-slate-800">Riwayat belum tersedia</p>
                    <p className="mt-1 text-slate-600">Aktivitas akan tampil setelah pencatatan di server diaktifkan.</p>
                  </td>
                </tr>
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
