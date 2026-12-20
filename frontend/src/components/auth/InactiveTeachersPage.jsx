"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ModuleHeading from "@/components/common/ModuleHeading";
import useAppDialog from "@/components/common/useAppDialog";
import { useApp } from "@/context/AppContext";
import { readInactiveTeachers } from "@/lib/authApi";
import { createLatestRequest } from '@/lib/latestRequest';
import { readLatestRecovery } from '@/lib/latestRecoveryRead.mjs';
import { canPermanentlyDeleteTeacher } from "@/lib/roles.mjs";
import { useTeacherAccounts } from "./TeacherPasswordCell";
import { startTeacherOperation, readPendingTeacher, subscribeTeacherOperations, checkPendingTeacher, retryPendingTeacher, closePendingTeacher } from "@/lib/teacherPendingOperation.mjs";

export default function InactiveTeachersPage() {
  const { currentUser, isSuperAdmin, showToast, refreshTeachers } = useApp();
  const { reloadAccounts } = useTeacherAccounts(false);
  const dialog = useAppDialog();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const [pendingError, setPendingError] = useState("");
  const recoveryRequests = useRef(createLatestRequest());
  const recoveryAlive = useRef(false);
  const recoveryAccount = useRef(currentUser.id);
  recoveryAccount.current = currentUser.id;
  const refreshRecovery = useCallback(() => {
    if (!recoveryAlive.current || recoveryAccount.current !== currentUser.id) return Promise.resolve(false);
    return readLatestRecovery(recoveryRequests.current, () => readPendingTeacher(currentUser.id),
      value => { if (recoveryAlive.current && recoveryAccount.current === currentUser.id) { setPending(value); setPendingError(''); } },
      cause => { if (recoveryAlive.current && recoveryAccount.current === currentUser.id) setPendingError(cause.message); });
  }, [currentUser.id]);
  const load = useCallback(async (signal) => {
    setLoading(true); setError("");
    try {
      const result = await readInactiveTeachers(signal);
      if (signal?.aborted) return;
      if (!Array.isArray(result?.guru)) throw new Error("Respons daftar guru nonaktif tidak lengkap.");
      setRows(result.guru.filter(item => item?.aktif === false));
    } catch (cause) {
      if (cause?.name !== "AbortError") setError(cause?.message || "Daftar guru nonaktif belum dapat dimuat.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => { const controller = new AbortController(); load(controller.signal); return () => controller.abort(); }, [load]);
  useEffect(() => {
    recoveryAlive.current = true;
    setPending(null);setPendingError('');
    refreshRecovery();
    const unsubscribe = subscribeTeacherOperations(currentUser.id, refreshRecovery);
    window.addEventListener('focus',refreshRecovery);
    return () => { recoveryAlive.current = false; recoveryRequests.current.invalidate(); unsubscribe(); window.removeEventListener('focus',refreshRecovery); };
  }, [currentUser.id,refreshRecovery]);
  async function reload() { refreshTeachers(); await Promise.all([load(), reloadAccounts()]); }
  async function mutate(row, permanent) {
    if (permanent && !canPermanentlyDeleteTeacher(currentUser)) { showToast("Hapus permanen hanya tersedia untuk Superadmin.", "warning"); return; }
    if (busy || pending || pendingError || loading || error) return;
    const title = permanent ? "Hapus Permanen Akun Guru" : "Aktifkan Kembali Akun Guru";
    const message = permanent
      ? `Hapus permanen akun login ${row.nama} (${row.username})? Akun ini tidak dapat diaktifkan kembali. Identitas guru, nilai, penugasan dan arsip raport tetap disimpan. Tindakan ini tidak dapat dibatalkan.`
      : `Aktifkan akun ${row.nama}? Username tetap ${row.username}. Sistem membuat sandi baru 6 karakter yang dapat dilihat di menu Guru Mapel. Penugasan Guru Mapel yang sudah diakhiri tidak dipulihkan otomatis.`;
    const confirmation = await dialog.open({ title, message, confirmLabel: permanent ? "Hapus Permanen" : "Aktifkan Kembali", ...(permanent && { input: "Catatan penghapusan permanen *", multiline: true, maxLength: 1000 }) });
    if (!confirmation) return;
    setBusy(true);
    try {
      await startTeacherOperation(currentUser.id, permanent ? "hapus-permanen" : "aktifkan", permanent ? [row.id, confirmation] : [row.id]);
      await reload();
      showToast(permanent ? "Akun login dihapus permanen. Riwayat akademik tetap tersimpan." : "Akun aktif kembali. Username tetap dan sandi baru tersedia di Guru Mapel.", "success");
    } catch (cause) { showToast(cause?.message || "Perubahan belum dapat dipastikan. Periksa hasil proses.", "warning"); }
    finally { setBusy(false); }
  }
  async function recover(mode) {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === "check") await checkPendingTeacher(currentUser.id);
      else if (mode === "retry") await retryPendingTeacher(currentUser.id);
      else await closePendingTeacher(currentUser.id);
      await refreshRecovery();
      if (!recoveryAlive.current || recoveryAccount.current !== currentUser.id) return;
      await reload();
      showToast("Hasil proses diperiksa. Daftar guru dimuat ulang.", "success");
    } catch (cause) { showToast(cause.message, "warning"); }
    finally { setBusy(false); }
  }
  const blocked = busy || Boolean(pending || pendingError) || loading || Boolean(error);
  if (!isSuperAdmin) return <p className="module-panel text-sm text-slate-600">Menu Guru Nonaktif tersedia untuk administrator.</p>;
  return <div className="space-y-4">
    <div className="module-panel"><ModuleHeading label="Data Master" title="Guru Nonaktif" compact description="Kelola akun guru nonaktif. Penghapusan akun login tetap mempertahankan riwayat akademik." /></div>
    {(pending || pendingError) && <section role="alert" className="module-panel space-y-3 border-amber-300 bg-amber-50 text-xs">
      <p>{pendingError || "Ada proses guru yang hasilnya belum dipastikan. Periksa sebelum mengaktifkan atau menghapus akun lain."}</p>
      {pending && ["aktifkan", "hapus-permanen"].includes(pending.kind) ? <div className="flex flex-wrap gap-2">
        <button className="module-control" disabled={busy || pending.restricted} onClick={() => recover("check")}>Periksa hasil</button>
        <button className="module-control" disabled={busy || pending.restricted} onClick={() => recover("retry")}>Ulangi proses yang sama</button>
        <button className="module-control" disabled={busy} onClick={() => recover("close")}>Periksa dan batalkan</button>
      </div> : <p>Periksa proses di menu Guru Mapel atau muat ulang halaman.</p>}
    </section>}
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
      <div className="module-table-caption flex items-center justify-between gap-3 py-3"><h2 className="flex items-center gap-2"><i aria-hidden="true" className="fa-solid fa-user-slash text-rose-400" /> Daftar Guru Nonaktif ({rows.length})</h2><button type="button" className="module-control" onClick={() => load()} disabled={busy || loading}>Muat ulang</button></div>
      {loading && <p role="status" className="px-4 py-8 text-center text-sm text-slate-500">Memuat daftar guru nonaktif...</p>}
      {!loading && error && <div role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {!loading && !error && <div className="overflow-x-auto"><table className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
        <thead className="bg-slate-100 text-[11px] font-bold text-slate-700"><tr><th className="w-12 text-center">No</th><th>Kode</th><th>Nama Guru</th><th>Username</th><th>Status Penugasan</th><th>Catatan</th><th className="w-56 text-center">Aksi</th></tr></thead>
        <tbody>{!rows.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">Tidak ada akun guru nonaktif.</td></tr>}{rows.map((row, index) => <tr key={row.id} className="border-b border-slate-200 even:bg-slate-50 hover:bg-slate-50">
          <td className="text-center">{index + 1}</td><td className="font-mono text-brand-700">{row.kode_kurikulum || "–"}</td><th scope="row" className="font-semibold">{row.nama}</th><td className="font-mono">{row.username || "–"}</td>
          <td>{row.pernah_wali ? <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">Pernah wali kelas</span> : <span className="text-slate-500">Penugasan mapel diakhiri</span>}</td>
          <td className="min-w-48 max-w-sm whitespace-pre-wrap break-words text-slate-600">{row.catatan || 'Belum ada catatan'}</td>
          <td><div className="flex items-center justify-center gap-2">
            <button type="button" className="module-control inline-flex items-center gap-2 text-emerald-700" disabled={blocked} onClick={() => mutate(row, false)}><i aria-hidden="true" className="fa-solid fa-user-check" /> Aktifkan Kembali</button>
            {canPermanentlyDeleteTeacher(currentUser) && <button type="button" data-module-action data-action-variant="soft" data-action-tone="danger" data-tooltip="Hapus Permanen" aria-label={`Hapus permanen akun ${row.nama}`} disabled={blocked} onClick={() => mutate(row, true)}><i aria-hidden="true" className="fa-solid fa-trash-can" /></button>}
          </div></td>
        </tr>)}</tbody>
      </table></div>}
    </div>{dialog.modal}
  </div>;
}
