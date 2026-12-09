'use client';

import { useRef, useState } from 'react';
import ModuleHeading from '@/components/common/ModuleHeading';
import { useApp } from '@/context/AppContext';
import { addMasterClass, deleteMasterClass } from '@/lib/authApi';
import useAppDialog from '@/components/common/useAppDialog';
import MasterTahunAjaran from '@/components/master/MasterTahunAjaran';
import { createMasterMutationGate } from '@/lib/masterMutationGate';

export default function MasterKelasPage() {
  const { isSuperAdmin, allClasses, schoolSettings, academicYears, academicYearsLoaded, academicYearsError, masterClassError, masterClassesLoaded, refreshMasterClasses, showToast } = useApp();
  const [level, setLevel] = useState('7');
  const [section, setSection] = useState('A');
  const [busy, setBusy] = useState(false);
  const [mutationUncertain, setMutationUncertain] = useState(false);
  const mutationGate = useRef(null);
  if (!mutationGate.current) mutationGate.current = createMasterMutationGate();
  const dialog = useAppDialog();
  const year = schoolSettings.tahunAjaran;
  const currentYear = useRef(year);
  currentYear.current = year;
  const classDataReady = Boolean(year && masterClassesLoaded && !masterClassError && !academicYearsError && !mutationUncertain);
  const classStatus = academicYearsError || masterClassError ? 'Tidak tersedia' : !academicYearsLoaded ? 'Memuat...' : !year ? 'Pilih tahun aktif' : !masterClassesLoaded ? 'Memuat...' : '';
  const activeYearStatus = academicYearsError ? 'Tidak tersedia' : !academicYearsLoaded ? 'Memuat...' : academicYears.find(item => item.aktif)?.nama || 'Belum dipilih';

  if (!isSuperAdmin) return <p className="module-panel text-sm text-slate-600">Master Kelas hanya tersedia untuk Admin.</p>;

  function beginMutation() {
    if (!mutationGate.current.begin()) return false;
    setBusy(true); return true;
  }
  function finishMutation() { mutationGate.current.end(); setBusy(false); }
  function markUncertain() { mutationGate.current.markUncertain(); setMutationUncertain(true); }

  async function add(event) {
    event.preventDefault();
    if (!classDataReady || !beginMutation()) return;
    try {
      await addMasterClass(year, level + section);
      refreshMasterClasses();
      showToast(`Kelas ${level + section} ditambahkan.`, 'success');
    } catch (error) {
      if (!error.status || error.status === 408 || error.status >= 500) markUncertain();
      else showToast(error.message, 'warning');
    }
    finally { finishMutation(); }
  }

  async function remove(item) {
    if (busy || !classDataReady || !await dialog.open({ title: 'Hapus Kelas', message: `Hapus ${item.id} dari master kelas semua tahun ajaran?`, confirmLabel: 'Hapus' })) return;
    if (currentYear.current !== year || !beginMutation()) return;
    try {
      await deleteMasterClass(item.dbId);
      refreshMasterClasses();
      showToast(`Kelas ${item.id} dihapus.`, 'success');
    } catch (error) {
      if (!error.status || error.status === 408 || error.status >= 500) markUncertain();
      else showToast(error.message, 'warning');
    }
    finally { finishMutation(); }
  }

  return (
    <div className="space-y-4">
      {dialog.modal}
      {mutationUncertain && <p role="alert" className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900">Hasil perubahan kelas atau tahun ajaran belum pasti. Muat ulang halaman dan periksa data sebelum mencoba lagi; permintaan sebelumnya mungkin masih diproses.</p>}

      {/* Header & Ringkasan */}
      <div className="module-panel space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <ModuleHeading
            label="Pengaturan"
            title="Kelas & Tahun Ajaran"
            description="Kelola tahun ajaran aktif dan daftar kelas dari satu halaman."
          />
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200/80 bg-slate-50 p-3 text-xs sm:grid-cols-5">
          <div className="col-span-2 sm:col-span-1">
            <span className="block text-[10px] text-slate-400">Tahun Aktif</span>
            <span className="font-bold text-brand-700">{activeYearStatus}</span>
          </div>
          <div>
            <span className="block text-[10px] text-slate-400">Total Kelas</span>
            <span className="font-bold text-slate-800">{classStatus || `${allClasses.length} Kelas`}</span>
          </div>
          {['7', '8', '9'].map(value => (
            <div key={value}>
              <span className="block text-[10px] text-slate-400">Tingkat {value}</span>
              <span className="font-bold text-slate-800">{classStatus || `${allClasses.filter(item => item.tingkat === value).length} Kelas`}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(330px,2fr)]">
      {/* Bagian 1: Master Kelas */}
      <section id="master-kelas" aria-labelledby="master-kelas-heading" className="module-panel min-w-0 space-y-4 scroll-mt-24">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div>
            <h2 id="master-kelas-heading" className="flex items-center gap-2 text-sm font-black text-slate-800">
              <i aria-hidden="true" className="fa-solid fa-school text-brand-600" />
              <span>Master Kelas</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">Daftar rombel kelas berlaku untuk semua tahun ajaran.</p>
          </div>
          <span className="rounded-xl border border-brand-200 bg-brand-50 px-3 py-1.5 text-[11px] font-bold text-brand-700">
            {classStatus || `Total: ${allClasses.length} Kelas`}
          </span>
        </div>

        {/* Form Tambah Kelas */}
        <form onSubmit={add} className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:flex-row sm:flex-wrap sm:items-end">
          <label className="font-bold text-slate-600 sm:min-w-32">
            Tingkat
            <select className="module-control mt-1 block w-full bg-white" value={level} onChange={e => setLevel(e.target.value)}>
              {['7', '8', '9'].map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <label className="font-bold text-slate-600 sm:min-w-32">
            Bagian
            <select className="module-control mt-1 block w-full bg-white" value={section} onChange={e => setSection(e.target.value)}>
              {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          <div className="flex items-center justify-between gap-3 sm:ml-auto">
            <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500">
              Pratinjau: <strong className="font-mono text-brand-700">{level}{section}</strong>
            </span>
            <button
              type="submit"
              disabled={busy || !classDataReady}
              className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-brand-600 px-4 font-bold text-white shadow-xs transition hover:bg-brand-700 disabled:opacity-50"
            >
              <i aria-hidden="true" className="fa-solid fa-plus" />
              <span>Tambah</span>
            </button>
          </div>
        </form>

        {masterClassError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
            Data kelas gagal dimuat: {masterClassError}
          </p>
        )}

        {/* Tabel Daftar Kelas per Tingkat */}
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
          {['7', '8', '9'].map(grade => {
            const classes = allClasses.filter(item => item.tingkat === grade);
            return (
              <div key={grade} className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
                <div className="module-table-caption flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                  <h3 id={`class-table-heading-${grade}`} className="flex items-center gap-2">
                    <i aria-hidden="true" className="fa-solid fa-layer-group text-brand-400" />
                    <span>Tingkat {grade}</span>
                  </h3>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                    {classStatus || `${classes.length} Kelas`}
                  </span>
                </div>
                <div className="max-h-[480px] overflow-x-auto custom-scrollbar">
                  <table aria-labelledby={`class-table-heading-${grade}`} className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
                    <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700">
                      <tr>
                        <th scope="col" className="w-10 text-center">No</th>
                        <th scope="col">Kelas</th>
                        <th scope="col" className="w-16 text-center">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classes.map((item, index) => (
                        <tr key={item.dbId} className="border-b border-slate-200 bg-white even:bg-slate-50/70 hover:bg-brand-50/40">
                          <td className="text-center font-mono text-slate-500">{index + 1}</td>
                          <th scope="row" className="font-bold text-brand-700">{item.nama}</th>
                          <td className="text-center">
                            <button
                              data-module-action
                              data-action-tone="danger"
                              type="button"
                              disabled={busy || !classDataReady}
                              onClick={() => remove(item)}
                              data-tooltip="Hapus Kelas"
                              aria-label={`Hapus kelas ${item.id}`}
                            >
                              <i aria-hidden="true" className="fa-solid fa-trash" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!classes.length && classDataReady && (
                        <tr>
                          <td colSpan={3} className="py-10 px-4 align-middle text-slate-400">
                            <div className="flex items-center justify-center gap-2">
                              <i aria-hidden="true" className="fa-solid fa-inbox text-lg leading-none" />
                              <span>Belum ada kelas {grade}.</span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>

        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <i aria-hidden="true" className="fa-solid fa-circle-info text-slate-400" />
          <span>Kelas yang pernah digunakan pada tahun ajaran mana pun tidak dapat dihapus.</span>
        </p>
      </section>

      {/* Bagian 2: Master Tahun Ajaran */}
      <section id="tahun-ajaran" className="min-w-0 scroll-mt-24">
        <MasterTahunAjaran busy={busy} beginMutation={beginMutation} finishMutation={finishMutation} mutationUncertain={mutationUncertain} onMutationUncertain={markUncertain} />
      </section>

      </div>
    </div>
  );
}
