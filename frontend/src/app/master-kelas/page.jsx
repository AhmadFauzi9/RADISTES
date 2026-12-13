'use client';

import { useEffect, useRef, useState } from 'react';
import ModuleHeading from '@/components/common/ModuleHeading';
import { useApp } from '@/context/AppContext';
import { addMasterClass, deleteMasterClass, addAcademicYear, activateAcademicYear, readAdminOperation, closeMasterOperation } from '@/lib/authApi';
import useAppDialog from '@/components/common/useAppDialog';
import MasterTahunAjaran from '@/components/master/MasterTahunAjaran';
import { createMasterMutationGate } from '@/lib/masterMutationGate';
import { newOperationKey } from '@/lib/retryOperation.mjs';
import { trackMutation } from '@/lib/pendingMutations.mjs';
import { readStoredMasterOperation, reserveMasterOperation, clearStoredMasterOperation, subscribeMasterOperations } from '@/lib/masterPendingOperation.mjs';

export default function MasterKelasPage() {
  const { isSuperAdmin, currentUser, allClasses, schoolSettings, academicYears, academicYearsLoaded, academicYearsError, masterClassError, masterClassesLoaded, refreshMasterClasses, refreshAcademicYears, showToast } = useApp();
  const [level, setLevel] = useState('7');
  const [section, setSection] = useState('A');
  const [busy, setBusy] = useState(false);
  const [mutationUncertain, setMutationUncertain] = useState(false);
  const [pendingOperation, setPendingOperation] = useState(null);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryAccountId, setRecoveryAccountId] = useState(null);
  const recoveryRequest = useRef(0);
  const accountRef = useRef(currentUser?.id);
  accountRef.current = currentUser?.id;
  const mutationGate = useRef(null);
  if (!mutationGate.current) mutationGate.current = createMasterMutationGate();
  const dialog = useAppDialog();
  useEffect(() => {
    if (!currentUser?.id || !isSuperAdmin) return;
    let active = true;
    const accountId = currentUser.id;
    setRecoveryReady(false);
    setRecoveryMessage('');
    const refresh = async () => {
      const version = ++recoveryRequest.current;
      try {
        const saved = await readStoredMasterOperation(accountId);
        if (!active || version !== recoveryRequest.current) return;
        setPendingOperation(saved);
        if (saved) { mutationGate.current.markUncertain(); setMutationUncertain(true); }
        else { mutationGate.current.clearUncertain(); setMutationUncertain(false); }
        setRecoveryMessage('');
      } catch (error) {
        if (!active || version !== recoveryRequest.current) return;
        mutationGate.current.markUncertain(); setMutationUncertain(true);
        setRecoveryMessage(error?.message || 'Catatan proses tidak dapat dibaca. Periksa penyimpanan browser sebelum melanjutkan.');
      }
      if (active && version === recoveryRequest.current) { setRecoveryAccountId(accountId); setRecoveryReady(true); }
    };
    const otherTabChanged = () => { refreshMasterClasses(); refreshAcademicYears(); refresh(); };
    refresh();
    const unsubscribe = subscribeMasterOperations(accountId, otherTabChanged);
    const legacyChanged = event => { if (event.key === `radistes_master_pending_v1:${accountId}`) otherTabChanged(); };
    window.addEventListener('storage', legacyChanged);
    window.addEventListener('focus', otherTabChanged);
    return () => { active = false; unsubscribe(); window.removeEventListener('storage', legacyChanged); window.removeEventListener('focus', otherTabChanged); };
  }, [currentUser?.id, isSuperAdmin]);
  const year = schoolSettings.tahunAjaran;
  const currentYear = useRef(year);
  currentYear.current = year;
  const currentRecoveryReady = recoveryReady && recoveryAccountId === currentUser?.id;
  const classDataReady = Boolean(currentRecoveryReady && year && masterClassesLoaded && !masterClassError && !academicYearsError && !mutationUncertain);
  const classStatus = academicYearsError || masterClassError ? 'Tidak tersedia' : !academicYearsLoaded ? 'Memuat...' : !year ? 'Pilih tahun aktif' : !masterClassesLoaded ? 'Memuat...' : '';
  const activeYearStatus = academicYearsError ? 'Tidak tersedia' : !academicYearsLoaded ? 'Memuat...' : academicYears.find(item => item.aktif)?.nama || 'Belum dipilih';

  if (!isSuperAdmin) return <p className="module-panel text-sm text-slate-600">Master Kelas hanya tersedia untuk Admin.</p>;

  function beginMutation() {
    if (!currentRecoveryReady) return false;
    if (!mutationGate.current.begin()) return false;
    setBusy(true); return true;
  }
  function finishMutation() { mutationGate.current.end(); setBusy(false); }
  function markUncertain() { mutationGate.current.markUncertain(); setMutationUncertain(true); }

  function invokeMasterOperation(operation) {
    const functions = { 'class-add': addMasterClass, 'class-delete': deleteMasterClass, 'year-add': addAcademicYear, 'year-activate': activateAcademicYear };
    return functions[operation.kind](...operation.args, operation.key);
  }

  async function clearResolvedOperation(accountId, operation) {
    ++recoveryRequest.current;
    await clearStoredMasterOperation(accountId, operation.key);
    const remaining = await readStoredMasterOperation(accountId);
    if (accountRef.current === accountId) {
      setPendingOperation(remaining); setMutationUncertain(Boolean(remaining));
      if (remaining) mutationGate.current.markUncertain(); else mutationGate.current.clearUncertain();
    }
  }

  function runMasterOperation(kind,args){return trackMutation(()=>runMasterOperationInternal(kind,args));}
  async function runMasterOperationInternal(kind, args) {
    const accountId = currentUser.id;
    const operation = { key: newOperationKey(), kind, args };
    try { await reserveMasterOperation(accountId, operation); }
    catch (error) {
      if (error.pendingMaster) { markUncertain(); try { const saved = await readStoredMasterOperation(accountId); if (accountRef.current === accountId) setPendingOperation(saved); } catch {} }
      const failure = new Error(error.pendingMaster ? error.message : 'Penyimpanan pemulihan master tidak tersedia atau penuh. Perubahan belum dikirim.');
      failure.status = 412; throw failure;
    }
    if (accountRef.current !== accountId) {
      await clearStoredMasterOperation(accountId, operation.key);
      const error = new Error('Akun berubah sebelum permintaan dikirim.'); error.status = 412; throw error;
    }
    setPendingOperation(operation);
    try {
      const result = await invokeMasterOperation(operation);
      await clearResolvedOperation(accountId, operation);
      return result;
    } catch (error) {
      if (error.status && error.status !== 408 && error.status < 500) {
        try { await clearResolvedOperation(accountId, operation); }
        catch { throw new Error('Hasil proses perlu diperiksa karena penyimpanan browser tidak tersedia.'); }
      }
      throw error;
    }
  }

  async function recoverMasterOperation(mode) {
    if (!currentRecoveryReady || !pendingOperation || busy) return;
    const accountId = currentUser.id;
    const operation = pendingOperation;
    if (mode === 'close' && !await dialog.open({title:'Tutup Proses Master', message:'Server akan memeriksa proses terlebih dahulu. Jika sudah tersimpan, perubahan tetap berlaku. Jika belum tersimpan, proses dibatalkan dan permintaan lama tidak akan diterapkan.', confirmLabel:'Periksa dan Tutup'})) return;
    if (accountRef.current !== accountId) return;
    return trackMutation(async () => {
    setBusy(true); setRecoveryMessage('');
    try {
      let outcome;
      if (mode === 'close') outcome = await closeMasterOperation(operation.key);
      else if (mode) await invokeMasterOperation(operation);
      else {
        const result = await readAdminOperation(operation.key);
        const expected = { 'class-add': 'master_kelas.tambah', 'class-delete': 'master_kelas.hapus', 'year-add': 'tahun_ajaran.tambah', 'year-activate': 'tahun_ajaran.aktif' };
        if (result?.status !== 'selesai' || result.jenis !== expected[operation.kind] || result?.hasil?.ok !== true) throw new Error('Hasil proses tidak cocok dengan catatan browser.');
      }
      if (mode === 'close') {
        const expected = { 'class-add': 'master_kelas.tambah', 'class-delete': 'master_kelas.hapus', 'year-add': 'tahun_ajaran.tambah', 'year-activate': 'tahun_ajaran.aktif' };
        if (outcome?.status !== 'dibatalkan' && !(outcome?.status === 'selesai' && outcome.jenis === expected[operation.kind] && outcome?.hasil?.ok === true)) throw new Error('Hasil proses tidak cocok dengan catatan browser.');
      }
      if (accountRef.current !== accountId) return;
      ++recoveryRequest.current;
      await clearStoredMasterOperation(accountId, operation.key);
      const remaining = await readStoredMasterOperation(accountId);
      if (accountRef.current !== accountId) return;
      setPendingOperation(remaining); setMutationUncertain(Boolean(remaining));
      if (remaining) mutationGate.current.markUncertain(); else mutationGate.current.clearUncertain();
      refreshMasterClasses(); refreshAcademicYears();
      showToast(mode === 'close' && outcome.status === 'dibatalkan' ? 'Proses dibatalkan. Data master dimuat kembali.' : 'Proses selesai. Data master dimuat kembali.', 'success');
    } catch (error) {
      if (accountRef.current !== accountId) return;
      setRecoveryMessage(error.status === 404 ? 'Hasil belum tersedia. Proses mungkin masih berjalan atau belum diterima; Anda dapat memeriksa lagi atau mengulangi proses yang sama.' : (error.message || 'Hasil belum dapat diperiksa.'));
    } finally { setBusy(false); }
    });
  }

  async function add(event) {
    event.preventDefault();
    if (!classDataReady || !beginMutation()) return;
    try {
      await runMasterOperation('class-add', [year, level + section]);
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
      await runMasterOperation('class-delete', [item.dbId]);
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
      {mutationUncertain && <div role="alert" className="module-panel space-y-2 border-amber-300 bg-amber-50 text-xs text-amber-900"><p>Hasil perubahan kelas atau tahun ajaran belum pasti. Periksa status, ulangi, atau tutup proses.</p>{recoveryMessage && <p>{recoveryMessage}</p>}{pendingOperation && <div className="flex flex-wrap gap-2"><button type="button" className="module-control" disabled={busy} onClick={() => recoverMasterOperation(false)}>Periksa Status</button><button type="button" className="module-control" disabled={busy} onClick={() => recoverMasterOperation(true)}>Ulangi Proses</button><button type="button" className="module-control" disabled={busy} onClick={() => recoverMasterOperation('close')}>Tutup Proses</button></div>}</div>}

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
        <MasterTahunAjaran busy={busy} beginMutation={beginMutation} finishMutation={finishMutation} mutationUncertain={mutationUncertain || !currentRecoveryReady} onMutationUncertain={markUncertain} runMasterOperation={runMasterOperation} />
      </section>

      </div>
    </div>
  );
}
