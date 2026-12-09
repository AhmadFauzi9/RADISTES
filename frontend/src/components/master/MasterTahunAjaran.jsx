'use client';

import { useState } from 'react';
import useAppDialog from '@/components/common/useAppDialog';
import { useApp } from '@/context/AppContext';
import { addAcademicYear, activateAcademicYear } from '@/lib/authApi';

export default function MasterTahunAjaranPage({ busy, beginMutation, finishMutation, mutationUncertain, onMutationUncertain }) {
  const { isSuperAdmin, academicYears, academicYearsLoaded, academicYearsError, refreshAcademicYears, showToast } = useApp();
  const [start, setStart] = useState('');
  const dialog = useAppDialog();
  const end = /^\d{4}$/.test(start) ? Number(start) + 1 : '';
  const activeYear = academicYears.find(item => item.aktif);

  if (!isSuperAdmin) return <p className="module-panel text-sm text-slate-600">Master Tahun Ajaran hanya tersedia untuk Admin.</p>;

  async function add(event) {
    event.preventDefault();
    if (busy || mutationUncertain || !academicYearsLoaded || academicYearsError || !end) return;
    if (!beginMutation()) return;
    try { await addAcademicYear(`${start}/${end}`); setStart(''); refreshAcademicYears(); showToast('Tahun ajaran berhasil ditambahkan.', 'success'); }
    catch (error) { if (!error.status || error.status === 408 || error.status >= 500) onMutationUncertain(); else showToast(error.message, 'warning'); }
    finally { finishMutation(); }
  }

  async function activate(item) {
    if (busy || mutationUncertain || !academicYearsLoaded || academicYearsError || item.aktif) return;
    if (!await dialog.open({ title: 'Aktifkan Tahun Ajaran', message: `Gunakan ${item.nama} sebagai tahun ajaran aktif untuk semua pengguna? Data tahun sebelumnya tetap tersimpan.`, confirmLabel: 'Aktifkan' })) return;
    if (!beginMutation()) return;
    try { await activateAcademicYear(item.id); refreshAcademicYears(); showToast(`Tahun ajaran ${item.nama} diaktifkan.`, 'success'); }
    catch (error) { if (!error.status || error.status === 408 || error.status >= 500) onMutationUncertain(); else showToast(error.message, 'warning'); }
    finally { finishMutation(); }
  }

  return (
    <section className="module-panel space-y-4">
      {dialog.modal}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-black text-slate-800">
            <i aria-hidden="true" className="fa-solid fa-calendar-days text-brand-600" />
            <span>Master Tahun Ajaran</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">Daftar tahun ajaran berlaku untuk semua modul.</p>
        </div>
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-bold ${activeYear && academicYearsLoaded && !academicYearsError ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
            <span className={`h-2 w-2 rounded-full ${activeYear && academicYearsLoaded && !academicYearsError ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {academicYearsError ? 'Tidak tersedia' : !academicYearsLoaded ? 'Memuat...' : `Aktif: ${activeYear?.nama || 'Belum dipilih'}`}
          </span>
      </div>

      {academicYearsError && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
          Data tahun ajaran gagal dimuat: {academicYearsError}
        </p>
      )}

      <div className="grid min-w-0 grid-cols-1 items-start gap-4">
        <form onSubmit={add} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs">          
          <div className="flex min-w-0 items-end gap-3">
          <label className="block min-w-0 flex-1 font-bold text-slate-600">
            Tahun Mulai
            <input
              className="module-control mt-1.5 block w-full bg-white"
              inputMode="numeric"
              pattern="[0-9]{4}"
              maxLength={4}
              required
              value={start}
              onChange={event => setStart(event.target.value)}
              placeholder="Contoh: 2026"
            />
          </label>
          <div className="min-w-0 flex-1">
            <span className="block font-bold text-slate-600">Format Tahun Ajaran</span>
            <p className="mt-1.5 flex min-h-9 items-center gap-2 text-sm font-bold text-brand-700"><i aria-hidden="true" className="fa-solid fa-calendar-days text-xs text-brand-400" />{end ? `${start}/${end}` : '2026/2027'}</p>
          </div>
          <button
            type="submit"
            disabled={busy || mutationUncertain || !academicYearsLoaded || Boolean(academicYearsError)}
            aria-label="Tambah Tahun Ajaran"
            className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-600 px-3 font-bold text-white shadow-xs transition hover:bg-brand-700 disabled:opacity-50"
          >
            <i aria-hidden="true" className="fa-solid fa-plus" />
            <span>Tambah</span>
          </button>
          </div>
        </form>

        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
          <div className="module-table-caption flex items-center justify-between py-2.5">
            <h3 id="academic-year-heading" className="flex items-center gap-2">
              <i aria-hidden="true" className="fa-solid fa-list-check text-brand-400" />
              <span>Daftar Tahun Ajaran</span>
            </h3>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
              {academicYearsError ? 'Tidak tersedia' : !academicYearsLoaded ? 'Memuat...' : `${academicYears.length} Data`}
            </span>
          </div>
          <div className="max-h-72 overflow-x-auto custom-scrollbar">
            <table aria-labelledby="academic-year-heading" className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
              <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700">
                <tr>
                  <th scope="col" className="w-12 text-center">No</th>
                  <th scope="col">Tahun Ajaran</th>
                  <th scope="col" className="w-32">Status</th>
                  <th scope="col" className="w-28 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {[...academicYears].sort((a, b) => a.nama.localeCompare(b.nama)).map((item, index) => (
                  <tr key={item.id} className="border-b border-slate-200 bg-white even:bg-slate-50/70 hover:bg-brand-50/30">
                    <td className="text-center font-mono text-slate-500">{index + 1}</td>
                    <th scope="row" className="whitespace-nowrap font-bold text-slate-800">{item.nama}</th>
                    <td className="whitespace-nowrap">
                      {item.aktif ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                          <i aria-hidden="true" className="fa-solid fa-circle-check" /> Aktif
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-500">
                          Tidak aktif
                        </span>
                      )}
                    </td>
                    <td className="text-center">
                      {item.aktif ? (
                        <span className="text-[11px] font-semibold text-slate-400">Sedang aktif</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busy || mutationUncertain || !academicYearsLoaded || Boolean(academicYearsError)}
                          onClick={() => activate(item)}
                          className="inline-flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-[11px] font-bold text-brand-700 transition hover:bg-brand-100 disabled:opacity-50"
                        >
                          Aktifkan
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {academicYearsLoaded && !academicYears.length && !academicYearsError && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      Belum ada tahun ajaran. Tambahkan lalu aktifkan tahun ajaran.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
