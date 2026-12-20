"use client";

import { useState } from "react";

export default function StudentCleanupModal({ student, periodLabel, busy, blocked, onSave, onClose }) {
  const [scope, setScope] = useState("keanggotaan");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  return <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/80 p-4">
    <form role="dialog" aria-modal="true" aria-label="Bersihkan data salah input" className="module-panel w-full max-w-lg space-y-4 text-xs" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      if (blocked) { setError("Selesaikan pemulihan atau muat ulang data sebelum membersihkan data."); return; }
      if (confirmation !== student.nis) { setError("Ketik NIS yang sama untuk mengonfirmasi penghapusan permanen."); return; }
      setError("");
      try { await onSave(scope); } catch (failure) { setError(failure.message); }
    }}>
      <h2 className="text-base font-bold text-slate-900">Bersihkan data salah input</h2>
      <p className="text-slate-600"><strong>{student.nama}</strong> · NIS {student.nis}<br />Kelas {student.studentClassId} · {periodLabel}</p>
      <label className="block space-y-1 font-semibold">Data yang dihapus
        <select className="module-control w-full" value={scope} disabled={busy} onChange={event => { setScope(event.target.value); setConfirmation(""); setError(""); }}>
          <option value="keanggotaan">Keanggotaan kelas/periode ini saja</option>
          <option value="identitas">Identitas siswa dan keanggotaan ini</option>
        </select>
      </label>
      <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 leading-relaxed text-rose-800">
        {scope === "identitas" ? "Identitas siswa akan dihapus dari database. Tindakan ditolak jika masih digunakan pada kelas/periode lain atau mempunyai rujukan akademik." : "Keanggotaan dan catatan keluar/aktif kembali pada kelas/periode ini akan dihapus dari database. Identitas siswa dan data periode lain tetap disimpan."}
        {" "}Penghapusan tidak dapat dibatalkan. Jika ada nilai, draft, setoran, data pendukung, salinan Leger terkunci atau arsip, server menolak penghapusan. Untuk siswa keluar atau pindah, gunakan hapus biasa yang mengakhiri keanggotaan.
      </p>
      <label className="block space-y-1 font-semibold">Ketik NIS {student.nis} untuk konfirmasi
        <input autoFocus required autoComplete="off" className="module-control w-full" value={confirmation} disabled={busy} onChange={event => setConfirmation(event.target.value)} />
      </label>
      {error && <p role="alert" className="whitespace-pre-line rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">{error}</p>}
      <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
        <button type="button" className="module-control" disabled={busy} onClick={onClose}>Batal</button>
        <button type="submit" className="module-control border-rose-200 text-rose-700" disabled={busy}>{busy ? "Memproses..." : "Hapus Permanen"}</button>
      </div>
    </form>
  </div>;
}
