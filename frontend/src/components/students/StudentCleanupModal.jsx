"use client";

import { useState } from "react";

export default function StudentCleanupModal({
  student,
  periodLabel,
  busy,
  blocked,
  onSave,
  onClose,
}) {
  const [scope, setScope] = useState("keanggotaan");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const initials = String(student.nama || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toLocaleUpperCase("id") || "S";
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/80 p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Bersihkan data salah input"
        className="module-panel max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto text-xs"
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          if (blocked) {
            setError(
              "Selesaikan pemulihan atau muat ulang data sebelum membersihkan data.",
            );
            return;
          }
          if (confirmation !== student.nis) {
            setError(
              "Ketik NIS yang sama untuk mengonfirmasi penghapusan permanen.",
            );
            return;
          }
          setError("");
          try {
            await onSave(scope);
          } catch (failure) {
            setError(failure.message);
          }
        }}
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600">
              <i aria-hidden="true" className="fa-solid fa-broom" />
            </span>
            <h2 className="text-sm font-bold text-slate-900 sm:text-base">
              Bersihkan data salah input
            </h2>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            disabled={busy}
            onClick={onClose}
            className="module-control grid !h-8 !w-8 shrink-0 place-items-center !p-0"
          >
            <i aria-hidden="true" className="fa-solid fa-xmark" />
          </button>
        </header>
        <section
          aria-label="Data siswa yang dipilih"
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5"
        >
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-800">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-[13px] font-bold leading-relaxed text-slate-900">
                {student.nama}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Siswa terpilih
              </p>
            </div>
            <div className="shrink-0 border-l border-slate-200 pl-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Kelas</p>
              <p className="mt-1 text-xl font-extrabold leading-none text-indigo-800">{student.studentClassId}</p>
            </div>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-slate-200/80 pt-3">
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                NIS
              </dt>
              <dd className="mt-1 break-all font-mono font-semibold text-slate-800">
                {student.nis}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Periode
              </dt>
              <dd className="mt-1 break-words text-[11px] font-normal leading-relaxed text-slate-500">
                {periodLabel}
              </dd>
            </div>
          </dl>
        </section>
        <label className="block space-y-1.5 font-semibold text-slate-700">
          <span className="block">Pilih yang ingin dihapus</span>
          <select
            className="module-control w-full"
            value={scope}
            disabled={busy}
            onChange={(event) => {
              setScope(event.target.value);
              setConfirmation("");
              setError("");
            }}
          >
            <option value="keanggotaan">1. Hapus dari kelas</option>
            <option value="identitas">2. Hapus data siswa</option>
          </select>
        </label>
        <div
          className={`flex items-start gap-2.5 rounded-xl border p-3 leading-relaxed ${scope === "identitas" ? "border-rose-200 bg-rose-50 text-rose-800" : "border-indigo-100 bg-indigo-50/60 text-indigo-900"}`}
        >
          <i
            aria-hidden="true"
            className={`mt-0.5 shrink-0 fa-solid ${scope === "identitas" ? "fa-triangle-exclamation" : "fa-circle-info"}`}
          />
          <p>
            {scope === "identitas"
              ? "Gunakan pilihan 2 jika data siswa ini memang tidak seharusnya dibuat. Biodata siswa ikut dihapus."
              : "Gunakan pilihan 1 jika siswanya benar, tetapi salah dimasukkan ke kelas. Siswa dihapus dari kelas ini pada periode ini. Biodatanya tetap disimpan."}
          </p>
        </div>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Data yang dihapus tidak bisa dikembalikan. Jika masih dipakai atau
          memiliki data nilai/raport, penghapusan ditolak.
        </p>
        <label className="block space-y-2 text-slate-700">
          <span className="block font-semibold">Konfirmasi penghapusan</span>
          <span className="block text-[11px] text-slate-500">
            Ketik NIS{" "}
            <strong className="font-mono text-slate-800">{student.nis}</strong>{" "}
            untuk melanjutkan.
          </span>
          <input
            autoFocus
            required
            autoComplete="off"
            aria-label="Konfirmasi NIS"
            placeholder={`Ketik ${student.nis}`}
            className="module-control w-full font-mono"
            value={confirmation}
            disabled={busy}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </label>
        {error && (
          <p
            role="alert"
            className="whitespace-pre-line rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800"
          >
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            className="module-control"
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </button>
          <button
            type="submit"
            className="inline-flex h-8 items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
            disabled={busy}
          >
            <i aria-hidden="true" className="fa-solid fa-trash-can" />
            {busy ? "Memproses..." : "Hapus Permanen"}
          </button>
        </div>
      </form>
    </div>
  );
}
