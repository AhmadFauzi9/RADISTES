"use client";

import { useCallback, useEffect, useState } from "react";
import ModuleHeading from "@/components/common/ModuleHeading";
import useAppDialog from "@/components/common/useAppDialog";
import { useApp } from "@/context/AppContext";
import { readInactiveTeachers } from "@/lib/authApi";
import { startTeacherOperation } from "@/lib/teacherPendingOperation.mjs";

export default function InactiveTeachersPage() {
  const { currentUser, isSuperAdmin, showToast, refreshTeachers } = useApp();
  const dialog = useAppDialog();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activating, setActivating] = useState(null);
  const load = useCallback(async (signal) => {
    setLoading(true); setError("");
    try {
      const result = await readInactiveTeachers(signal);
      const received = Array.isArray(result?.guru) ? result.guru : [];
      // Defensive boundary: this page must never present an active account as
      // inactive, even if an older/proxy response ignores the status filter.
      setRows(received.filter((item) => item?.aktif === false));
    }
    catch (cause) { if (cause?.name !== "AbortError") setError(cause?.message || "Daftar guru nonaktif belum dapat dimuat."); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => { const c = new AbortController(); load(c.signal); return () => c.abort(); }, [load]);
  async function activate(row) {
    if (!await dialog.open({ title: "Aktifkan Kembali Akun Guru", message: `Akun ${row.nama} akan aktif kembali. Penugasan Guru Mapel yang sudah diakhiri tidak dipulihkan otomatis. Setelah aktivasi, buat sandi baru melalui menu Guru Mapel. Lanjutkan?`, confirmLabel: "Aktifkan Kembali" })) return;
    setActivating(row.id);
    try { await startTeacherOperation(currentUser.id, "aktifkan", [row.id]); setRows(items => items.filter(item => item.id !== row.id)); await refreshTeachers?.(); showToast("Akun guru diaktifkan kembali. Buat sandi baru sebelum guru login.", "success"); }
    catch (cause) { showToast(cause?.message || "Akun guru belum dapat diaktifkan.", "warning"); }
    finally { setActivating(null); }
  }
  if (!isSuperAdmin) return <p className="module-panel text-sm text-slate-600">Menu Guru Nonaktif tersedia untuk administrator.</p>;
  return <div className="space-y-4">
    <div className="module-panel"><ModuleHeading label="Data Master" title="Guru Nonaktif" compact description="Daftar akun guru yang dinonaktifkan Admin. Periksa kembali identitas sebelum mengaktifkan akun." /></div>
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
      <div className="module-table-caption flex items-center justify-between gap-3 py-3"><h2 className="flex items-center gap-2"><i aria-hidden="true" className="fa-solid fa-user-slash text-rose-400" /> Daftar Guru Nonaktif ({rows.length})</h2><button type="button" className="module-control" onClick={() => load(new AbortController().signal)} disabled={loading}>Muat ulang</button></div>
      {loading && <p role="status" className="px-4 py-8 text-center text-sm text-slate-500">Memuat daftar guru nonaktif...</p>}
      {!loading && error && <div role="alert" className="m-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
      {!loading && !error && <div className="overflow-x-auto"><table className="module-table-compact w-full border-collapse text-left text-xs text-slate-700"><thead className="bg-slate-100 text-[11px] font-bold text-slate-700"><tr><th className="w-12 text-center">No</th><th>Kode</th><th>Nama Guru</th><th>Username</th><th>Status Penugasan</th><th className="w-48 text-center">Aksi</th></tr></thead><tbody>{!rows.length && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Tidak ada akun guru nonaktif.</td></tr>}{rows.map((row, index) => <tr key={row.id} className="border-b border-slate-200 even:bg-slate-50 hover:bg-slate-50"><td className="text-center">{index + 1}</td><td className="font-mono text-brand-700">{row.kode_kurikulum || row.kode || "–"}</td><th scope="row" className="font-semibold">{row.nama}</th><td className="font-mono">{row.username || "–"}</td><td>{row.pernah_wali ? <span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">Pernah wali kelas</span> : <span className="text-slate-500">Penugasan mapel diakhiri</span>}</td><td className="text-center"><button type="button" className="module-control inline-flex items-center gap-2 text-emerald-700" disabled={activating === row.id} onClick={() => activate(row)}>{activating === row.id ? "Mengaktifkan..." : <><i aria-hidden="true" className="fa-solid fa-user-check" /> Aktifkan Kembali</>}</button></td></tr>)}</tbody></table></div>}
    </div>{dialog.modal}
  </div>;
}
