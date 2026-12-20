'use client';

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import { useState } from 'react';
import ModuleHeading from '@/components/common/ModuleHeading';
import useAppDialog from '@/components/common/useAppDialog';
import { useApp } from '@/context/AppContext';
import { isSubjectActive, newSubjectId, readSubjectCatalog, setSubjectActive } from '@/lib/subjectCatalog';

export default function MataPelajaranPage() {
  const { isSuperAdmin, subjectCatalog, subjectCatalogReady, subjectCatalogError, subjectCatalogSaving, subjectCatalogUncertain, subjectCatalogPending, refreshSubjectCatalog, recoverSubjectCatalog, saveSubjectCatalog, showToast } = useApp();
  const changesBlocked = subjectCatalogSaving || subjectCatalogUncertain || Boolean(subjectCatalogError);
  const dialog = useAppDialog();
  const [editing, setEditing] = useState(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(null);

  if (!isSuperAdmin) return <p className="module-panel text-sm text-slate-600">Menu Mata Pelajaran tersedia untuk administrator.</p>;

  const subjects = readSubjectCatalog(subjectCatalog);
  const activeCount = subjects.filter(isSubjectActive).length;
  const parents = new Map(subjects.map(subject => [subject.id, subject.code]));
  const hasChildren = subjects.some(subject => subject.parentId === editing?.id);

  function saveCatalog(subjectCatalog) {
    return saveSubjectCatalog(subjectCatalog);
  }

  function moveSubject(index, direction) {
    const target = index + direction;
    if (target < 0 || target >= subjects.length) return;
    const reordered = [...subjects];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    saveCatalog(reordered);
  }

  function startAdd() {
    try {
      setEditing({ id: newSubjectId(), code: '', name: '', parentId: '', active: true });
      setAdding(true);
    } catch (error) { showToast(error.message, 'warning'); }
  }

  async function saveEdit(event) {
    event.preventDefault();
    const code = editing.code.trim().toUpperCase();
    const name = editing.name.trim();
    if (!code || !name) {
      showToast('Masukkan kode dan nama mata pelajaran.', 'warning');
      return;
    }
    if (subjects.some(subject => subject.id !== editing.id && subject.code.toUpperCase() === code)) {
      showToast('Kode mata pelajaran sudah digunakan.', 'warning');
      return;
    }
    let updated = adding
      ? [...subjects, { ...editing, code, name }]
      : subjects.map(subject => subject.id === editing.id ? { ...subject, ...editing, code, name } : subject);
    if (adding && editing.active) updated = setSubjectActive(updated, editing.id, true);
    if (await saveCatalog(updated)) {
      setEditing(null);
      setAdding(false);
      showToast(adding ? 'Mata pelajaran berhasil ditambahkan.' : 'Mata pelajaran berhasil diperbarui.', 'success');
    }
  }

  async function deleteSubject(id) {
    const updated = subjects.filter(subject => subject.id !== id)
      .map(subject => subject.parentId === id ? { ...subject, parentId: '' } : subject);
    if (await saveCatalog(updated)) {
      setDeleting(null);
      showToast('Mata pelajaran berhasil dihapus dari daftar.', 'success');
    }
  }

  async function closeRecovery() {
    if (!await dialog.open({title:'Tutup Proses Mata Pelajaran', message:'Server akan memeriksa proses terlebih dahulu. Jika sudah tersimpan, perubahan tetap berlaku. Jika belum tersimpan, proses dibatalkan dan permintaan lama tidak akan diterapkan.', confirmLabel:'Periksa dan Tutup'})) return;
    await recoverSubjectCatalog('close');
  }

  if (!subjectCatalogReady) return <><div role={subjectCatalogError ? 'alert' : 'status'} className="module-panel text-sm text-slate-600 space-y-2"><p>{subjectCatalogError ? 'Master mata pelajaran tidak dapat dimuat. Periksa koneksi, lalu coba lagi.' : 'Memuat master mata pelajaran...'}</p>{subjectCatalogError && <button className="module-control" type="button" onClick={refreshSubjectCatalog}>Coba lagi</button>}{subjectCatalogPending && <div className="flex flex-wrap gap-2"><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={() => recoverSubjectCatalog(true)}>Periksa hasil proses</button><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={() => recoverSubjectCatalog(false)}>Ulangi proses yang sama</button><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={closeRecovery}>Tutup proses</button></div>}</div>{dialog.modal}</>;

  return (
    <div className="space-y-4">
      <div className="module-panel">
        <ModuleHeading label="Data Master" title="Mata Pelajaran" compact
          description="Centang induk untuk memakai satu kolom di Leger, atau centang submapel untuk memakai kolom terpisah." />
        {subjectCatalogSaving && <p role="status" className="mt-2 text-xs text-slate-600">Menyimpan mata pelajaran...</p>}
        {subjectCatalogPending && <p className="mt-2 text-xs text-amber-800">{subjectCatalogPending.serverBacked ? 'Proses tercatat di server dan dapat dipulihkan dari perangkat lain dengan akun yang sama.' : 'Catatan masih tersedia di browser asal; penerimaan server belum dipastikan.'}</p>}
        {(subjectCatalogUncertain || subjectCatalogError) && <div role="alert" className="mt-2 space-y-2 text-xs text-amber-800"><p>Katalog yang ditampilkan mungkin belum terbaru. Perubahan ditahan sampai proses diperiksa dan katalog berhasil dimuat ulang.</p><div className="flex flex-wrap gap-2"><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={refreshSubjectCatalog}>Muat ulang katalog</button>{subjectCatalogPending && <><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={() => recoverSubjectCatalog(true)}>Periksa hasil proses</button><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={() => recoverSubjectCatalog(false)}>Ulangi proses yang sama</button><button className="module-control" type="button" disabled={subjectCatalogSaving} onClick={closeRecovery}>Tutup proses</button></>}</div></div>}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="module-table-caption flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
          <h2 id="subject-table-heading" className="flex items-center gap-2">
            <i aria-hidden="true" className="fa-solid fa-book-open text-brand-400" />
            <span>Daftar Mata Pelajaran ({activeCount} aktif dari {subjects.length} mapel)</span>
          </h2>
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary" type="button"
            disabled={changesBlocked} blockedReason={toolbarBlockedReason([[changesBlocked, subjectCatalogSaving ? 'busy' : subjectCatalogUncertain ? 'pending' : 'catalog']])}
            onClick={startAdd}
            data-tooltip="Tambah Mata Pelajaran"
            aria-label="Tambah Mata Pelajaran">
            <i aria-hidden="true" className="fa-solid fa-plus" />
          </ToolbarAction>
        </div>
        <div className="max-h-[560px] overflow-x-auto custom-scrollbar">
          <table aria-labelledby="subject-table-heading" className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
            <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700">
              <tr>
                <th scope="col" className="w-12 text-center">No</th>
                <th scope="col" className="w-24">Kode</th>
                <th scope="col" className="w-28 whitespace-nowrap">Induk Mapel</th>
                <th scope="col">Mata Pelajaran</th>
                <th scope="col" className="w-16 text-center">Urutan</th>
                <th scope="col" className="w-28">Status</th>
                <th scope="col" className="w-44 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {!subjects.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">Belum ada mata pelajaran.</td></tr>}
              {subjects.map((subject, index) => (
                <tr key={subject.id} className="border-b border-slate-200 bg-white even:bg-slate-50 hover:bg-slate-50">
                  <td className="text-center tabular-nums">{index + 1}</td>
                  <td className="font-mono font-bold text-brand-700">{subject.code}</td>
                  <td className="font-mono">{parents.get(subject.parentId) ?? '–'}</td>
                  <th scope="row" className="min-w-[190px] font-semibold">{subject.name}</th>
                  <td className="text-center tabular-nums">{index + 1}</td>
                  <td>
                    <label className="inline-flex items-center gap-2 whitespace-nowrap">
                      <input type="checkbox"
                        disabled={changesBlocked}
                        aria-label={`Aktifkan ${subject.name} di Leger`}
                        checked={isSubjectActive(subject)}
                        onChange={event => saveCatalog(setSubjectActive(subjects, subject.id, event.target.checked))}
                        className="cursor-pointer accent-brand-600" />
                      {isSubjectActive(subject) ? 'Aktif' : 'Nonaktif'}
                    </label>
                  </td>
                  <td>
                    <div className="flex items-center justify-center gap-1.5">
                      <button data-module-action type="button" disabled={changesBlocked || index === 0} onClick={() => moveSubject(index, -1)} data-tooltip="Pindah ke atas" aria-label={`Pindah ${subject.code} ke atas`}>
                        <i aria-hidden="true" className="fa-solid fa-arrow-up" />
                      </button>
                      <button data-module-action type="button" disabled={changesBlocked || index === subjects.length - 1} onClick={() => moveSubject(index, 1)} data-tooltip="Pindah ke bawah" aria-label={`Pindah ${subject.code} ke bawah`}>
                        <i aria-hidden="true" className="fa-solid fa-arrow-down" />
                      </button>
                      <button data-module-action data-action-tone="info" type="button" disabled={changesBlocked} onClick={() => { setAdding(false); setEditing({ ...subject }); }} data-tooltip="Edit mata pelajaran" aria-label={`Edit ${subject.code}`}>
                        <i aria-hidden="true" className="fa-solid fa-pen" />
                      </button>
                      <button data-module-action data-action-tone="danger" type="button" disabled={changesBlocked} onClick={() => setDeleting(subject)} data-tooltip="Hapus mata pelajaran" aria-label={`Hapus ${subject.code}`}>
                        <i aria-hidden="true" className="fa-solid fa-trash" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4">
          <form role="dialog" aria-modal="true" aria-labelledby="edit-subject" onSubmit={saveEdit} className="module-panel w-full max-w-md space-y-4 text-xs">
            <h2 id="edit-subject" className="text-sm font-bold text-slate-900">{adding ? 'Tambah Mata Pelajaran' : 'Edit Mata Pelajaran'}</h2>
            {subjectCatalogUncertain && <p role="alert" className="text-amber-800">Hasil belum pasti. Tutup formulir, muat ulang dan periksa katalog.</p>}
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 font-semibold text-slate-700">
                <span className="block">Kode</span>
                <input required maxLength={32} disabled={subjectCatalogSaving} value={editing.code} onChange={event => setEditing({ ...editing, code: event.target.value })} className="module-control w-full" />
              </label>
              <label className="space-y-1 font-semibold text-slate-700">
                <span className="block">Induk Mapel</span>
                <select disabled={subjectCatalogSaving || hasChildren} value={editing.parentId} onChange={event => setEditing({ ...editing, parentId: event.target.value })} className="module-control w-full">
                  <option value="">Tanpa induk</option>
                  {subjects.filter(subject => subject.id !== editing.id && !subject.parentId).map(subject => (
                    <option key={subject.id} value={subject.id}>{subject.code} · {subject.name}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block space-y-1 font-semibold text-slate-700">
              <span className="block">Mata Pelajaran</span>
              <input required maxLength={160} disabled={subjectCatalogSaving} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} className="module-control w-full" />
            </label>
            {adding && <>
              <label className="flex items-center gap-2 font-semibold text-slate-700">
                <input type="checkbox" disabled={subjectCatalogSaving} checked={editing.active} onChange={event => setEditing({ ...editing, active: event.target.checked })} /> Aktifkan di Leger
              </label>
              {editing.parentId && editing.active && <p className="text-slate-600">Mengaktifkan submapel akan menonaktifkan induknya.</p>}
            </>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button type="button" disabled={subjectCatalogSaving} onClick={() => setEditing(null)} className="module-control">Batal</button>
              <button type="submit" disabled={changesBlocked} className="rounded-lg bg-brand-600 px-3 font-bold text-white hover:bg-brand-700 disabled:opacity-50">Simpan</button>
            </div>
          </form>
        </div>
      )}

      {deleting && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/70 p-4">
          <div role="alertdialog" aria-modal="true" aria-labelledby="delete-subject" className="module-panel w-full max-w-sm space-y-3 text-xs">
            <h2 id="delete-subject" className="text-sm font-bold text-slate-900">Hapus {deleting.name}?</h2>
            {subjectCatalogUncertain && <p role="alert" className="text-amber-800">Hasil belum pasti. Tutup dialog, muat ulang dan periksa katalog.</p>}
            {subjects.some(subject => subject.parentId === deleting.id) && (
              <p className="text-slate-600">Mapel di bawah induk ini akan menjadi mapel tanpa induk.</p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" disabled={subjectCatalogSaving} onClick={() => setDeleting(null)} className="module-control">Batal</button>
              <button type="button" disabled={changesBlocked} onClick={() => deleteSubject(deleting.id)} className="rounded-lg bg-rose-600 px-3 font-bold text-white hover:bg-rose-700 disabled:opacity-50">Hapus</button>
            </div>
          </div>
        </div>
      )}
      {dialog.modal}
    </div>
  );
}
