"use client";

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import ModuleHeading from "@/components/common/ModuleHeading";
import {
  downloadStudentImportTemplate,
  readStudentImportRows,
  validateStudentImportRows,
} from "@/lib/studentImportWorkbook";
import { trackMutation } from "@/lib/pendingMutations.mjs";
import { recordBrowserActivity } from "@/lib/authApi";
import { useApp } from "@/context/AppContext";
import {
  readPendingStudentImport,
  reserveStudentImport,
  continueStudentImport,
  inspectPendingStudentImport,
  stopPendingStudentImport,
  clearFinishedStudentImport,
} from "@/lib/studentImportPending.mjs";
import useAppDialog from "@/components/common/useAppDialog";

export default function ImportStudentsModal({
  classes,
  year,
  semester,
  onBeforeImport,
  onImported,
  onClose,
  showToast,
}) {
  const { currentUser } = useApp();
  const dialog = useAppDialog();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [showFailures, setShowFailures] = useState(false);
  const [progress, setProgress] = useState(null);
  const [pending, setPending] = useState(null);
  const [pendingReady, setPendingReady] = useState(false);
  const [statusResult, setStatusResult] = useState(null);
  const checked = useMemo(
    () =>
      validateStudentImportRows(
        rows,
        classes.map((item) => item.id),
        year,
      ),
    [rows, classes, year],
  );
  const flagged = checked.filter(
    (item) => item.error || serverErrors[item.row_number],
  ).length;

  useEffect(() => {
    let active = true;
    readPendingStudentImport(currentUser?.id)
      .then((record) => {
        if (!active) return;
        setPending(record);
        if (record && record.next === record.batches.length) showResult(record);
        setPendingReady(true);
      })
      .catch((failure) => {
        if (active) {
          setError(failure.message);
          setPendingReady(false);
        }
      });
    return () => {
      active = false;
    };
  }, [currentUser?.id]);

  function showResult(record) {
    const failures = Object.fromEntries(
      record.failed.map((item) => [item.row_number, item.error]),
    );
    const ids = new Set(record.failed.map((item) => item.row_number));
    setRows(record.source.filter((row) => ids.has(row.row_number)));
    setServerErrors(failures);
    setShowFailures(true);
    setError(
      `${record.imported - (record.skipped || 0)} siswa ditambahkan, ${record.skipped || 0} sudah tersedia dan dilewati. ${record.failed.length} baris perlu diperiksa.`,
    );
  }

  async function readFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    event.target.value = "";
    setFileName(file.name);
    setRows([]);
    setServerErrors({});
    setShowFailures(false);
    setProgress(null);
    setError("");
    setReading(true);
    try {
      const parsed = readStudentImportRows(XLSX, await file.arrayBuffer());
      setRows(parsed);
      if (!parsed.length) setError("File belum berisi data siswa.");
    } catch (failure) {
      setError(failure.message || "File tidak dapat dibaca.");
    } finally {
      setReading(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (reading || saving || !pendingReady) return;
    setSaving(true);
    setError("");
    try {
      if (pending && pending.next === pending.batches.length) {
        await clearFinishedStudentImport(currentUser.id);
        setPending(null);
        if (!pending.failed.length) onClose();
        return;
      }
      if (pending && (pending.year !== year || pending.semester !== semester)) {
        setError(
          `Pilih kembali periode ${pending.year} · ${pending.semester} sebelum melanjutkan impor.`,
        );
        return;
      }
      const candidates = pending
        ? pending.batches.slice(pending.next).flatMap((batch) => batch.rows)
        : checked.filter((row) => !row.error);
      if (!candidates.length && !pending) {
        setRows(checked);
        setShowFailures(true);
        setError("Semua baris perlu diperiksa sebelum impor.");
        return;
      }
      if (!candidates.length || (!pending && !year)) return;
      if (onBeforeImport && !(await onBeforeImport(candidates))) return;
      const result = await trackMutation(async () => {
        if (!pending) {
          const record = await reserveStudentImport(
            currentUser.id,
            year,
            semester,
            checked,
          );
          setPending(record);
        }
        return continueStudentImport(currentUser.id, setProgress);
      });
      setPending(result);
      showResult(result);
      onImported?.();
    } catch (failure) {
      try {
        setPending(await readPendingStudentImport(currentUser.id));
      } catch {}
      onImported?.();
      setError(
        `${failure.message || "Impor belum selesai."} Periksa koneksi lalu lanjutkan proses yang sama.`,
      );
    } finally {
      setSaving(false);
    }
  }

  async function checkStatus() {
    if (!pending || saving) return;
    setSaving(true);
    setError("");
    setStatusResult(null);
    try {
      setStatusResult(await inspectPendingStudentImport(currentUser.id));
    } catch (failure) {
      setError(
        failure.status === 404
          ? "Kelompok belum ditemukan di server; permintaan mungkin belum diterima atau masih berjalan."
          : failure.message || "Status belum dapat diperiksa.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function stopImport() {
    if (!pending || saving) return;
    if (
      !(await dialog.open({
        title: "Hentikan Impor Siswa",
        message:
          "Server akan menunggu kelompok yang sedang berjalan. Siswa yang sudah tersimpan tetap ada; baris yang belum diproses ditampilkan untuk diperiksa.",
        confirmLabel: "Hentikan Impor",
      }))
    )
      return;
    setSaving(true);
    setError("");
    try {
      const result = await trackMutation(() =>
        stopPendingStudentImport(currentUser.id),
      );
      setPending(result);
      showResult(result);
      onImported?.();
    } catch (failure) {
      setError(
        failure.message || "Penghentian belum dapat dipastikan. Coba lagi.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4">
      {dialog.modal}
      <form
        role="dialog"
        aria-modal="true"
        aria-label="Impor Data Siswa"
        onSubmit={save}
        className="module-panel flex max-h-[90vh] w-full max-w-4xl flex-col gap-4 overflow-hidden text-xs shadow-xl"
      >
        <ModuleHeading
          title="Impor Data Siswa"
          label="Excel"
          description={`Periode: ${year || "belum dipilih"} · ${semester || "belum dipilih"} STS`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-slate-600">
            Terima template Data Siswa atau file presensi kelas. Baris yang
            gagal tetap ditampilkan untuk diperbaiki.
          </p>
          <button
            type="button"
            className="module-control font-bold"
            onClick={async () => {
              if (await downloadStudentImportTemplate(showToast))
                recordBrowserActivity("unduh_template_siswa").catch(() =>
                  showToast(
                    "Unduhan diproses, tetapi aktivitas Admin gagal dicatat.",
                    "warning",
                  ),
                );
            }}
          >
            Unduh Template
          </button>
        </div>
        <div className="module-upload">
          <input
            id="student-import-file"
            type="file"
            className="sr-only"
            accept=".xlsx,.xls"
            disabled={reading || saving || Boolean(pending)}
            onChange={readFile}
          />
          <label
            htmlFor="student-import-file"
            className="block cursor-pointer space-y-2"
          >
            <span className="module-upload-icon mx-auto">
              <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
            </span>
            <span className="block break-all font-bold text-slate-800">
              {fileName || "Pilih file Excel data siswa"}
            </span>
          </label>
        </div>
        {error && (
          <p role="alert" className="text-rose-700">
            {error}
          </p>
        )}
        {!showFailures && checked.length > 0 && (
          <p className="font-bold text-slate-700">
            {checked.length} siswa siap diproses.
          </p>
        )}
        {pending && (
          <p role="status" className="text-slate-600">
            Proses {pending.year} · {pending.semester}: {pending.next} dari{" "}
            {pending.batches.length} kelompok diperiksa pada perangkat ini.
            Proses dapat dilanjutkan dengan akun yang sama di perangkat lain.
          </p>
        )}
        {statusResult && (
          <div
            role="status"
            className="rounded-xl bg-slate-50 p-3 text-slate-700"
          >
            <p>
              Kelompok saat ini: {statusResult.imported} tersimpan,{" "}
              {statusResult.failed.length} gagal, {statusResult.pending.length}{" "}
              belum tercatat.{" "}
              {statusResult.ditutup
                ? "Kelompok sudah dihentikan; baris yang belum tercatat tidak akan diproses."
                : "Baris yang belum tercatat mungkin masih diproses."}
            </p>
            {statusResult.failed.length > 0 && (
              <ul className="mt-2 list-disc pl-4">
                {statusResult.failed.map((item) => (
                  <li key={item.row_number}>
                    Baris {item.row_number}: {item.error}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {saving && progress && (
          <p role="status" className="text-slate-600">
            Memproses {progress.processed} dari {progress.total} kelompok…
          </p>
        )}
        {showFailures && checked.length > 0 && (
          <>
            <p className="font-bold text-slate-700">
              {checked.length} baris perlu diperiksa · {flagged} baris ditandai
            </p>
            <p className="text-slate-500">
              Periksa status setiap baris; jika hasil tidak pasti, cocokkan
              dengan daftar siswa sebelum mengimpor kembali.
            </p>
            <div className="min-h-0 overflow-auto rounded-xl border border-slate-200">
              <table className="module-table-compact w-full text-left">
                <thead className="sticky top-0 bg-slate-100">
                  <tr>
                    <th>Baris</th>
                    <th>NIS</th>
                    <th>NISN</th>
                    <th>Nama</th>
                    <th>L/P</th>
                    <th>Kelas</th>
                    <th>Keterangan</th>
                    <th>Pemeriksaan</th>
                  </tr>
                </thead>
                <tbody>
                  {checked.map((row) => (
                    <tr key={row.row_number}>
                      <td>
                        {row.source_sheet
                          ? `${row.source_sheet}:${row.source_row}`
                          : row.row_number}
                      </td>
                      {[
                        "nis",
                        "nisn",
                        "nama",
                        "lp",
                        "rombel",
                        "keterangan",
                      ].map((field) => (
                        <td key={field}>
                          <input
                            aria-label={`${field} baris ${row.source_row || row.row_number}`}
                            className="module-control min-w-24 w-full"
                            value={row[field]}
                            onChange={(event) => {
                              const value = ["lp", "rombel"].includes(field)
                                ? event.target.value.toUpperCase()
                                : event.target.value;
                              setRows((previous) =>
                                previous.map((item) =>
                                  item.row_number === row.row_number
                                    ? {
                                        ...item,
                                        [field]: value,
                                        ...(field === "nis" || field === "nisn"
                                          ? { parseError: "" }
                                          : {}),
                                      }
                                    : item,
                                ),
                              );
                              setServerErrors((previous) => {
                                const next = { ...previous };
                                delete next[row.row_number];
                                return next;
                              });
                            }}
                          />
                        </td>
                      ))}
                      <td
                        className={
                          row.error || serverErrors[row.row_number]
                            ? "text-rose-700"
                            : "text-emerald-700"
                        }
                      >
                        {row.error ||
                          serverErrors[row.row_number] ||
                          "Siap diimpor kembali"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="module-control"
          >
            Tutup
          </button>
          {pending && pending.next < pending.batches.length && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={checkStatus}
                className="module-control"
              >
                Periksa Status
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={stopImport}
                className="module-control text-rose-700"
              >
                Hentikan Impor
              </button>
            </>
          )}
          <button
            type="submit"
            disabled={
              reading ||
              saving ||
              !pendingReady ||
              (!pending && (!checked.length || !year))
            }
            className="rounded-lg bg-brand-600 px-3 font-bold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {saving
              ? "Memproses..."
              : pending && pending.next === pending.batches.length
                ? "Selesai"
                : pending
                  ? "Lanjutkan Impor"
                  : "Impor Siswa"}
          </button>
        </div>
      </form>
    </div>
  );
}
