"use client";
import { useState } from "react";

export default function BulkTeacherEditModal({
  title = "Edit Guru Terpilih",
  teachers,
  classes,
  subjects,
  catalog,
  busy,
  uncertain,
  catalogBlocked,
  onSave,
  onClose,
}) {
  const [rows, setRows] = useState(() =>
    teachers.map((teacher) => ({
      id: teacher.id,
      nama: teacher.nama,
      kode: teacher.kodeKurikulum || "",
      originalName: teacher.nama,
      originalCode: teacher.kodeKurikulum || "",
      originalIDs: (teacher.assignments || []).map((item) => item.id),
      assignments: (teacher.assignments || []).map((item) => ({
        rombel: item.classId,
        mapel_kode: item.subjectKey,
      })),
    })),
  );
  const change = (id, fn) =>
    setRows((previous) =>
      previous.map((row) => (row.id === id ? fn(row) : row)),
    );
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-guru-terpilih"
        onSubmit={async (event) => {
          event.preventDefault();
          const remaining = await onSave(rows);
          if (remaining)
            setRows((previous) =>
              previous.filter((row) => remaining.includes(row.id)),
            );
        }}
        className="flex max-h-[90vh] w-full max-w-xl flex-col gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-5 text-xs shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 id="edit-guru-terpilih" className="text-base font-black text-slate-800">
            {title}
          </h2>
          <button
            data-module-action
            data-action-variant="soft"
            data-action-tone="neutral"
            type="button"
            disabled={busy}
            onClick={onClose}
            data-tooltip="Tutup Modal"
            aria-label="Tutup Modal"
          >
            <i aria-hidden="true" className="fa-solid fa-xmark" />
          </button>
        </div>
        {uncertain && (
          <p role="alert" className="text-amber-800">
            Hasil belum pasti. Muat ulang dan periksa data sebelum mencoba lagi.
          </p>
        )}
        {catalogBlocked && (
          <p role="alert" className="text-amber-800">
            Katalog mata pelajaran belum pasti. Penyimpanan ditahan sampai
            katalog diperiksa.
          </p>
        )}
        <div className="min-h-0 overflow-auto rounded-xl border border-slate-200 [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70">
          <table className="w-full text-left">
            <thead className="bg-slate-50 text-[11px] font-bold text-slate-600">
              <tr>
                <th className="w-32 p-2.5">Kode Guru</th>
                <th className="p-2.5">Nama Lengkap</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t align-top">
                  <td className="p-2">
                    <input
                      aria-label={`Kode ${row.originalName}`}
                      inputMode="numeric"
                      pattern="[0-9]{1,16}"
                      maxLength={16}
                      className="module-control w-28"
                      value={row.kode}
                      disabled={busy}
                      onChange={(event) =>
                        change(row.id, (item) => ({
                          ...item,
                          kode: event.target.value,
                        }))
                      }
                    />
                  </td>
                  <td className="p-2">
                    <input
                      aria-label={`Nama ${row.originalName}`}
                      required
                      maxLength={160}
                      className="module-control w-full"
                      value={row.nama}
                      disabled={busy}
                      onChange={(event) =>
                        change(row.id, (item) => ({
                          ...item,
                          nama: event.target.value,
                        }))
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex justify-end gap-2 border-t pt-3">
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
            disabled={busy || uncertain || catalogBlocked}
            className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
          >
            {busy ? "Menyimpan..." : "Simpan Perubahan"}
          </button>
        </div>
      </form>
    </div>
  );
}
