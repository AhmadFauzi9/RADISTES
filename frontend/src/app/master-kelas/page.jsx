"use client";

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import { useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import ModuleHeading from "@/components/common/ModuleHeading";
import { useApp } from "@/context/AppContext";
import {
  addMasterClass,
  deleteMasterClass,
  addAcademicYear,
  activateAcademicYear,
  readAdminOperation,
  closeMasterOperation,
} from "@/lib/authApi";
import useAppDialog from "@/components/common/useAppDialog";
import MasterTahunAjaran from "@/components/master/MasterTahunAjaran";
import { createMasterMutationGate } from "@/lib/masterMutationGate";
import { newOperationKey } from "@/lib/retryOperation.mjs";
import { trackMutation } from "@/lib/pendingMutations.mjs";
import {
  readStoredMasterOperation,
  reserveMasterOperation,
  prepareMasterOperation,
  clearStoredMasterOperation,
  subscribeMasterOperations,
} from "@/lib/masterPendingOperation.mjs";

export default function MasterKelasPage() {
  const {
    isSuperAdmin,
    currentUser,
    allClasses,
    schoolSettings,
    academicYears,
    academicYearsLoaded,
    academicYearsError,
    masterClassError,
    masterClassesLoaded,
    refreshMasterClasses,
    refreshAcademicYears,
    showToast,
  } = useApp();
  const [level, setLevel] = useState("7");
  const [section, setSection] = useState("A");
  const [busy, setBusy] = useState(false);
  const [mutationUncertain, setMutationUncertain] = useState(false);
  const [pendingOperation, setPendingOperation] = useState(null);
  const pendingMasterKey=useRef('');
  pendingMasterKey.current=pendingOperation?.key || '';
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryAccountId, setRecoveryAccountId] = useState(null);
  const [classImportOpen, setClassImportOpen] = useState(false);
  const [classImportRows, setClassImportRows] = useState([]);
  const [classImportErrors, setClassImportErrors] = useState([]);
  const [classImporting, setClassImporting] = useState(false);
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
    setRecoveryMessage("");
    const refresh = async () => {
      const version = ++recoveryRequest.current;
      try {
        const saved = await readStoredMasterOperation(accountId);
        if (!active || version !== recoveryRequest.current) return;
        if(pendingMasterKey.current && !saved){refreshMasterClasses();refreshAcademicYears()}
        setPendingOperation(saved);
        if (saved) {
          mutationGate.current.markUncertain();
          setMutationUncertain(true);
        } else {
          mutationGate.current.clearUncertain();
          setMutationUncertain(false);
        }
        setRecoveryMessage("");
      } catch (error) {
        if (!active || version !== recoveryRequest.current) return;
        mutationGate.current.markUncertain();
        setMutationUncertain(true);
        setRecoveryMessage(
          error?.message ||
            "Catatan proses tidak dapat dibaca. Periksa penyimpanan browser sebelum melanjutkan.",
        );
      }
      if (active && version === recoveryRequest.current) {
        setRecoveryAccountId(accountId);
        setRecoveryReady(true);
      }
    };
    const otherTabChanged = () => {
      refreshMasterClasses();
      refreshAcademicYears();
      refresh();
    };
    refresh();
    const unsubscribe = subscribeMasterOperations(accountId, otherTabChanged);
    const legacyChanged = (event) => {
      if (event.key === `radister_master_pending_v1:${accountId}`)
        otherTabChanged();
    };
    window.addEventListener("storage", legacyChanged);
    window.addEventListener("focus", otherTabChanged);
    const timer=setInterval(()=>{if(document.visibilityState==='visible')refresh()},10000);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("storage", legacyChanged);
      window.removeEventListener("focus", otherTabChanged);
      clearInterval(timer);
    };
  }, [currentUser?.id, isSuperAdmin]);
  const year = schoolSettings.tahunAjaran;
  const activeAcademicYear = academicYears.find((item) => item.aktif);
  const missingActiveYear = academicYearsLoaded && !academicYearsError && !activeAcademicYear;
  const currentYear = useRef(year);
  currentYear.current = year;
  const currentRecoveryReady =
    recoveryReady && recoveryAccountId === currentUser?.id;
  const classDataReady = Boolean(
    currentRecoveryReady &&
    academicYearsLoaded &&
    activeAcademicYear?.nama === year &&
    year &&
    masterClassesLoaded &&
    !masterClassError &&
    !academicYearsError &&
    !mutationUncertain,
  );
  const classStatus =
    academicYearsError || masterClassError
      ? "Tidak tersedia"
      : !academicYearsLoaded
        ? "Memuat..."
        : !activeAcademicYear || !year
          ? "Pilih tahun aktif"
          : !masterClassesLoaded
            ? "Memuat..."
            : "";
  const activeYearStatus = academicYearsError
    ? "Tidak tersedia"
    : !academicYearsLoaded
      ? "Memuat..."
      : academicYears.find((item) => item.aktif)?.nama || "Belum dipilih";

  if (!isSuperAdmin)
    return (
      <p className="module-panel text-sm text-slate-600">
        Master Kelas hanya tersedia untuk Admin.
      </p>
    );

  function beginMutation() {
    if (!currentRecoveryReady) return false;
    if (!mutationGate.current.begin()) return false;
    setBusy(true);
    return true;
  }

  function validateClassYear() {
    if (!academicYearsLoaded || academicYearsError) {
      showToast(academicYearsError ? "Data tahun ajaran gagal dimuat. Muat ulang sebelum mengatur kelas." : "Daftar tahun ajaran masih dimuat. Tunggu sebentar.", "warning");
      return false;
    }
    if (!activeAcademicYear) {
      dialog.open({
        title: "Tahun Ajaran Belum Aktif",
        message: "Tambah dan impor Master Kelas belum dapat dilakukan. Tambahkan tahun ajaran pada bagian Master Tahun Ajaran di halaman ini, lalu tekan Aktifkan pada tahun yang akan digunakan. Setelah tahun ajaran aktif, ulangi tambah atau impor kelas.",
        confirmLabel: "Mengerti",
      });
      return false;
    }
    if (!year || activeAcademicYear.nama !== year) {
      showToast("Tahun ajaran aktif sedang diselaraskan. Tunggu sampai data selesai dimuat, lalu coba lagi.", "warning");
      return false;
    }
    return true;
  }
  function finishMutation() {
    mutationGate.current.end();
    setBusy(false);
  }
  function markUncertain() {
    mutationGate.current.markUncertain();
    setMutationUncertain(true);
  }

  async function invokeMasterOperation(operation,registered=false) {
    const accountId=currentUser.id;
    if(!registered)await prepareMasterOperation(accountId,operation);
    const functions = {
      "class-add":()=>addMasterClass(...operation.args,operation.key,false,accountId),
      "class-delete":()=>deleteMasterClass(...operation.args,operation.key,accountId),
      "year-add":()=>addAcademicYear(...operation.args,operation.key,accountId),
      "year-activate":()=>activateAcademicYear(...operation.args,operation.key,accountId),
    };
    return functions[operation.kind]();
  }

  async function clearResolvedOperation(accountId, operation) {
    ++recoveryRequest.current;
    await clearStoredMasterOperation(accountId, operation.key);
    const remaining = await readStoredMasterOperation(accountId);
    if (accountRef.current === accountId) {
      setPendingOperation(remaining);
      setMutationUncertain(Boolean(remaining));
      if (remaining) mutationGate.current.markUncertain();
      else mutationGate.current.clearUncertain();
    }
  }

  function runMasterOperation(kind, args) {
    return trackMutation(() => runMasterOperationInternal(kind, args));
  }
  async function runMasterOperationInternal(kind, args) {
    const accountId = currentUser.id;
    const operation = { key: newOperationKey(), kind, args };
    try {
      await reserveMasterOperation(accountId, operation);
    } catch (error) {
      if (error.pendingMaster) {
        markUncertain();
        try {
          const saved = await readStoredMasterOperation(accountId);
          if (accountRef.current === accountId) setPendingOperation(saved);
        } catch {}
      }
      const failure = new Error(
        error.pendingMaster
          ? error.message
          : error.message || "Penyimpanan pemulihan master tidak tersedia. Perubahan belum dikirim.",
      );
      failure.status = 412;
      throw failure;
    }
    if (accountRef.current !== accountId) {
      const error = new Error("Akun berubah sebelum permintaan dikirim.");
      error.status = 412;
      error.pendingMaster=true;
      throw error;
    }
    setPendingOperation(operation);
    try {
      const result = await invokeMasterOperation(operation,true);
      await clearResolvedOperation(accountId, operation);
      return result;
    } catch (error) {
      if (error.status && error.status !== 408 && error.status < 500) {
        try {
          await closeMasterOperation(operation.key,accountId);
          await clearResolvedOperation(accountId, operation);
        } catch {
          throw new Error(
            "Hasil proses master belum pasti. Periksa pemulihan server sebelum mencoba lagi.",
          );
        }
      }
      throw error;
    }
  }

  async function recoverMasterOperation(mode) {
    if (!currentRecoveryReady || !pendingOperation || busy) return;
    const accountId = currentUser.id;
    const operation = pendingOperation;
    if (
      mode === "close" &&
      !(await dialog.open({
        title: "Tutup Proses Master",
        message:
          "Server akan memeriksa proses terlebih dahulu. Jika sudah tersimpan, perubahan tetap berlaku. Jika belum tersimpan, proses dibatalkan dan permintaan lama tidak akan diterapkan.",
        confirmLabel: "Periksa dan Tutup",
      }))
    )
      return;
    if (accountRef.current !== accountId) return;
    return trackMutation(async () => {
      setBusy(true);
      setRecoveryMessage("");
      try {
        let outcome;
        if (mode === "close")
          outcome = await closeMasterOperation(operation.key,accountId);
        else if (mode) await invokeMasterOperation(operation);
        else {
          const result = await readAdminOperation(operation.key);
          const expected = {
            "class-add": "master_kelas.tambah",
            "class-delete": "master_kelas.hapus",
            "year-add": "tahun_ajaran.tambah",
            "year-activate": "tahun_ajaran.aktif",
          };
          if (
            result?.status !== "selesai" ||
            result.jenis !== expected[operation.kind] ||
            result?.hasil?.ok !== true
          )
            throw new Error("Hasil proses tidak cocok dengan catatan browser.");
        }
        if (mode === "close") {
          const expected = {
            "class-add": "master_kelas.tambah",
            "class-delete": "master_kelas.hapus",
            "year-add": "tahun_ajaran.tambah",
            "year-activate": "tahun_ajaran.aktif",
          };
          if (
            outcome?.status !== "dibatalkan" &&
            !(
              outcome?.status === "selesai" &&
              outcome.jenis === expected[operation.kind] &&
              outcome?.hasil?.ok === true
            )
          )
            throw new Error("Hasil proses tidak cocok dengan catatan browser.");
        }
        if (accountRef.current !== accountId) return;
        ++recoveryRequest.current;
        await clearStoredMasterOperation(accountId, operation.key);
        const remaining = await readStoredMasterOperation(accountId);
        if (accountRef.current !== accountId) return;
        setPendingOperation(remaining);
        setMutationUncertain(Boolean(remaining));
        if (remaining) mutationGate.current.markUncertain();
        else mutationGate.current.clearUncertain();
        refreshMasterClasses();
        refreshAcademicYears();
        showToast(
          mode === "close" && outcome.status === "dibatalkan"
            ? "Proses dibatalkan. Data master dimuat kembali."
            : "Proses selesai. Data master dimuat kembali.",
          "success",
        );
      } catch (error) {
        if (accountRef.current !== accountId) return;
        setRecoveryMessage(
          error.status === 404
            ? "Hasil belum tersedia. Proses mungkin masih berjalan atau belum diterima; Anda dapat memeriksa lagi atau mengulangi proses yang sama."
            : error.message || "Hasil belum dapat diperiksa.",
        );
      } finally {
        setBusy(false);
      }
    });
  }

  async function add(event) {
    event.preventDefault();
    if (!validateClassYear()) return;
    if (!classDataReady || !beginMutation()) return;
    try {
      await runMasterOperation("class-add", [year, level + section]);
      refreshMasterClasses();
      showToast(`Kelas ${level + section} ditambahkan.`, "success");
    } catch (error) {
      if (!error.status || error.status === 408 || error.status >= 500)
        markUncertain();
      else showToast(error.message, "warning");
    } finally {
      finishMutation();
    }
  }

  async function remove(item) {
    if (
      busy ||
      !classDataReady ||
      !(await dialog.open({
        title: "Hapus Kelas",
        message: `Hapus ${item.id} dari master kelas semua tahun ajaran?`,
        confirmLabel: "Hapus",
      }))
    )
      return;
    if (currentYear.current !== year || !beginMutation()) return;
    try {
      await runMasterOperation("class-delete", [item.dbId]);
      refreshMasterClasses();
      showToast(`Kelas ${item.id} dihapus.`, "success");
    } catch (error) {
      if (!error.status || error.status === 408 || error.status >= 500)
        markUncertain();
      else showToast(error.message, "warning");
    } finally {
      finishMutation();
    }
  }

  function downloadClassTemplate() {
    const rows = [["KELAS 7", "KELAS 8", "KELAS 9"]];
    for (let index = 0; index < 18; index += 1)
      rows.push([
        index < 16 ? `7${String.fromCharCode(65 + index)}` : "",
        index < 16 ? `8${String.fromCharCode(65 + index)}` : "",
        `9${String.fromCharCode(65 + index)}`,
      ]);
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Master Kelas");
    XLSX.writeFile(book, "template-master-kelas.xlsx");
  }

  async function readClassImport(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!validateClassYear()) return;
    try {
      const book = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = book.Sheets[book.SheetNames[0]];
      const seen = new Set();
      const rows = [];
      const errors = [];
      const matrix = XLSX.utils.sheet_to_json(sheet, {
        header: 1,
        defval: "",
        raw: false,
      });
      const wideFormat = matrix[0]?.some((value) =>
        /^KELAS\s*[789]$/i.test(String(value).trim()),
      );
      const candidates = wideFormat
        ? matrix
            .slice(1)
            .flatMap((line, index) =>
              line.map((value, column) => ({ row: index + 2, value, column })),
            )
        : XLSX.utils
            .sheet_to_json(sheet, { defval: "", raw: false })
            .map((item, index) => ({
              row: index + 2,
              value:
                item.Kelas ??
                item.kelas ??
                ((item.Tingkat ?? item.tingkat) && (item.Bagian ?? item.bagian)
                  ? `${item.Tingkat ?? item.tingkat}${item.Bagian ?? item.bagian}`
                  : ""),
            }));
      candidates.forEach(({ row, value }) => {
        const code = String(value ?? "")
          .trim()
          .toUpperCase()
          .replace(/\s+/g, "");
        if (!code) return;
        if (!code || !/^[789][A-Z]$/.test(code)) {
          errors.push(`Baris ${row}: kelas harus berbentuk 7A–9Z.`);
        } else if (seen.has(code)) {
          return;
        } else {
          seen.add(code);
          rows.push({ row, code });
        }
      });
      setClassImportRows(rows);
      setClassImportErrors(errors);
      setClassImportOpen(true);
    } catch (error) {
      showToast(
        `File Master Kelas tidak dapat dibaca: ${error.message}`,
        "warning",
      );
    }
  }

  async function importClasses() {
    if (!validateClassYear()) return;
    if (
      classImporting ||
      !classImportRows.length ||
      !classDataReady ||
      !beginMutation()
    )
      return;
    setClassImporting(true);
    const failed = [...classImportErrors];
    let saved = 0;
    let skipped = 0;
    try {
      for (let index = 0; index < classImportRows.length; index += 6) {
        const batch = classImportRows.slice(index, index + 6);
        const results = await Promise.allSettled(
          batch.map((item) =>
            addMasterClass(year, item.code, newOperationKey(), true),
          ),
        );
        results.forEach((result, offset) => {
          const item = batch[offset];
          if (result.status === "fulfilled") {
            if (result.value?.skipped) skipped += 1;
            else saved += 1;
          }
          else
            failed.push(
              `Baris ${item.row} (${item.code}): ${result.reason?.message || "Penyimpanan gagal."}`,
            );
        });
        if (results.some(result => result.status === "rejected" && (!result.reason?.status || result.reason.status === 408 || result.reason.status >= 500))) {
          classImportRows.slice(index + batch.length).forEach(item => failed.push(`Baris ${item.row} (${item.code}): belum diproses karena hasil kiriman sebelumnya belum pasti. Periksa data lalu unggah ulang.`));
          break;
        }
      }
      refreshMasterClasses();
      setClassImportRows([]);
      setClassImportErrors(failed);
      if (!failed.length) setClassImportOpen(false);
      showToast(
        `${saved} kelas ditambahkan; ${skipped} sudah tersedia; ${failed.length} baris gagal.`,
        failed.length ? "warning" : "success",
      );
    } finally {
      setClassImporting(false);
      finishMutation();
    }
  }

  return (
    <div className="space-y-4">
      {dialog.modal}
      {mutationUncertain && (
        <div
          role="alert"
          className="module-panel space-y-2 border-amber-300 bg-amber-50 text-xs text-amber-900"
        >
          <p>
            Hasil perubahan kelas atau tahun ajaran belum pasti. Periksa status,
            ulangi, atau tutup proses.
          </p>
          {recoveryMessage && <p>{recoveryMessage}</p>}
          {pendingOperation && <p>{pendingOperation.serverBacked ? 'Proses tercatat di server dan dapat dipulihkan dari perangkat lain dengan akun yang sama.' : 'Catatan tersedia di browser asal; penerimaan server belum dipastikan.'}</p>}
          {pendingOperation && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="module-control"
                disabled={busy}
                onClick={() => recoverMasterOperation(false)}
              >
                Periksa Status
              </button>
              <button
                type="button"
                className="module-control"
                disabled={busy}
                onClick={() => recoverMasterOperation(true)}
              >
                Ulangi Proses
              </button>
              <button
                type="button"
                className="module-control"
                disabled={busy}
                onClick={() => recoverMasterOperation("close")}
              >
                Tutup Proses
              </button>
            </div>
          )}
        </div>
      )}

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
            <span className="block text-[10px] text-slate-400">
              Tahun Aktif
            </span>
            <span className="font-bold text-brand-700">{activeYearStatus}</span>
          </div>
          <div>
            <span className="block text-[10px] text-slate-400">
              Total Kelas
            </span>
            <span className="font-bold text-slate-800">
              {classStatus || `${allClasses.length} Kelas`}
            </span>
          </div>
          {["7", "8", "9"].map((value) => (
            <div key={value}>
              <span className="block text-[10px] text-slate-400">
                Tingkat {value}
              </span>
              <span className="font-bold text-slate-800">
                {classStatus ||
                  `${allClasses.filter((item) => item.tingkat === value).length} Kelas`}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(330px,2fr)]">
        {/* Bagian 1: Master Kelas */}
        <section
          id="master-kelas"
          aria-labelledby="master-kelas-heading"
          className="module-panel min-w-0 space-y-4 scroll-mt-24"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h2
                id="master-kelas-heading"
                className="flex items-center gap-2 text-sm font-black text-slate-800"
              >
                <i
                  aria-hidden="true"
                  className="fa-solid fa-school text-brand-600"
                />
                <span>Master Kelas</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Daftar rombel kelas berlaku untuk semua tahun ajaran.
              </p>
            </div>
            <span className="rounded-xl border border-brand-200 bg-brand-50 px-3 py-1.5 text-[11px] font-bold text-brand-700">
              {classStatus || `Total: ${allClasses.length} Kelas`}
            </span>
          </div>

          {/* Form Tambah Kelas */}
          <form
            onSubmit={add}
            className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs sm:flex-row sm:flex-wrap sm:items-end"
          >
            <label className="font-bold text-slate-600 sm:min-w-32">
              Tingkat
              <select
                className="module-control mt-1 block w-full bg-white"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
              >
                {["7", "8", "9"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="font-bold text-slate-600 sm:min-w-32">
              Bagian
              <select
                className="module-control mt-1 block w-full bg-white"
                value={section}
                onChange={(e) => setSection(e.target.value)}
              >
                {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <div className="flex items-center justify-between gap-3 sm:ml-auto">
              <span className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-500">
                Pratinjau:{" "}
                <strong className="font-mono text-brand-700">
                  {level}
                  {section}
                </strong>
              </span>
              <button
                type="submit"
                disabled={busy || (!classDataReady && !missingActiveYear)}
                className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-brand-600 px-4 font-bold text-white shadow-xs transition hover:bg-brand-700 disabled:opacity-50"
              >
                <i aria-hidden="true" className="fa-solid fa-plus" />
                <span>Tambah</span>
              </button>
              <ToolbarAction className="!h-9 !w-9" data-toolbar-action
                data-module-action
                data-action-variant="soft"
                data-action-tone="info"
                type="button"
                disabled={busy} blockedReason={toolbarBlockedReason([[busy, "busy"]])}
                onClick={() => { if (validateClassYear()) setClassImportOpen(true); }}
                data-tooltip="Impor Master Kelas"
                aria-label="Impor Master Kelas"
              >
                <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
              </ToolbarAction>
            </div>
          </form>

          {missingActiveYear && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Tahun ajaran belum aktif.</strong> Tambah dan impor kelas belum dapat dilakukan. Tambahkan tahun ajaran lalu tekan <strong>Aktifkan</strong> pada bagian <a href="#tahun-ajaran" className="font-bold underline">Master Tahun Ajaran</a> di halaman ini.
          </div>}

          {masterClassError && (
            <p
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
            >
              Data kelas gagal dimuat: {masterClassError}
            </p>
          )}

          {/* Tabel Daftar Kelas per Tingkat */}
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-3">
            {["7", "8", "9"].map((grade) => {
              const classes = allClasses.filter(
                (item) => item.tingkat === grade,
              );
              return (
                <div
                  key={grade}
                  className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
                >
                  <div className="module-table-caption flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                    <h3
                      id={`class-table-heading-${grade}`}
                      className="flex items-center gap-2"
                    >
                      <i
                        aria-hidden="true"
                        className="fa-solid fa-layer-group text-brand-400"
                      />
                      <span>Tingkat {grade}</span>
                    </h3>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                      {classStatus || `${classes.length} Kelas`}
                    </span>
                  </div>
                  <div className="max-h-[480px] overflow-x-auto custom-scrollbar">
                    <table
                      aria-labelledby={`class-table-heading-${grade}`}
                      className="module-table-compact w-full border-collapse text-left text-xs text-slate-700"
                    >
                      <thead className="sticky top-0 bg-slate-100 text-[11px] font-bold text-slate-700">
                        <tr>
                          <th scope="col" className="w-10 text-center">
                            No
                          </th>
                          <th scope="col">Kelas</th>
                          <th scope="col" className="w-16 text-center">
                            Aksi
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {classes.map((item, index) => (
                          <tr
                            key={item.dbId}
                            className="border-b border-slate-200 bg-white even:bg-slate-50/70 hover:bg-brand-50/40"
                          >
                            <td className="text-center font-mono text-slate-500">
                              {index + 1}
                            </td>
                            <th
                              scope="row"
                              className="font-bold text-brand-700"
                            >
                              {item.nama}
                            </th>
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
                                <i
                                  aria-hidden="true"
                                  className="fa-solid fa-trash"
                                />
                              </button>
                            </td>
                          </tr>
                        ))}
                        {!classes.length && classDataReady && (
                          <tr>
                            <td
                              colSpan={3}
                              className="py-10 px-4 align-middle text-slate-400"
                            >
                              <div className="flex items-center justify-center gap-2">
                                <i
                                  aria-hidden="true"
                                  className="fa-solid fa-inbox text-lg leading-none"
                                />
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
            <i
              aria-hidden="true"
              className="fa-solid fa-circle-info text-slate-400"
            />
            <span>
              Kelas yang pernah digunakan pada tahun ajaran mana pun tidak dapat
              dihapus.
            </span>
          </p>
        </section>

        {/* Bagian 2: Master Tahun Ajaran */}
        <section id="tahun-ajaran" className="min-w-0 scroll-mt-24">
          <MasterTahunAjaran
            busy={busy}
            beginMutation={beginMutation}
            finishMutation={finishMutation}
            mutationUncertain={mutationUncertain || !currentRecoveryReady}
            onMutationUncertain={markUncertain}
            runMasterOperation={runMasterOperation}
          />
        </section>
      </div>
      {classImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="class-import-title"
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 p-5 pb-3 sm:px-6 sm:pt-6">
              <div>
                <span className="inline-block rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-bold uppercase text-brand-700">
                  Impor Excel
                </span>
                <h2
                  id="class-import-title"
                  className="mt-1 text-base font-black text-slate-800"
                >
                  Impor Master Kelas
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Baris valid akan ditambahkan ke master yang berlaku untuk
                  semua tahun ajaran.
                </p>
              </div>
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                disabled={classImporting}
                onClick={() => setClassImportOpen(false)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark text-lg" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70">
              <div className="module-upload">
                <input
                  type="file"
                  id="master-kelas-file-input"
                  aria-label="Impor Master Kelas"
                  accept=".xlsx,.xls,.csv"
                  disabled={busy || classImporting}
                  onChange={readClassImport}
                  className="sr-only"
                />
                <label
                  htmlFor="master-kelas-file-input"
                  className="block cursor-pointer space-y-2"
                >
                  <div className="module-upload-icon">
                    <i
                      aria-hidden="true"
                      className="fa-solid fa-file-arrow-up"
                    />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      Klik untuk memilih file Excel Master Kelas
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Mendukung format file .xlsx, .xls, atau .csv
                    </p>
                  </div>
                </label>
              </div>

              {(classImportRows.length > 0 || classImportErrors.length > 0) && (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="module-table-caption flex items-center justify-between text-xs">
                    <span>
                      Preview Data Terbaca ({classImportRows.length} Kelas)
                    </span>
                  </div>
                  <div className="max-h-52 overflow-auto">
                    <table className="module-table-compact w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-slate-600">
                        <tr>
                          <th>Baris</th>
                          <th>Kelas</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {classImportRows.map((item) => (
                          <tr key={`${item.row}-${item.code}`}>
                            <td>{item.row}</td>
                            <td className="font-bold text-brand-700">
                              {item.code}
                            </td>
                            <td className="text-emerald-700 font-semibold">
                              Siap diimpor
                            </td>
                          </tr>
                        ))}
                        {classImportErrors.map((error, index) => (
                          <tr key={`error-${index}`}>
                            <td colSpan={3} className="text-rose-700">
                              {error}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 sm:px-6">
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="success"
                type="button"
                disabled={busy || classImporting}
                onClick={downloadClassTemplate}
                className="mr-auto inline-flex items-center justify-center leading-none"
                data-tooltip="Unduh Template"
                aria-label="Unduh Template"
              >
                <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
              </button>
              <button
                type="button"
                disabled={classImporting}
                onClick={() => setClassImportOpen(false)}
                className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                aria-label="Batal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
                <span>Batal</span>
              </button>
              <button
                type="button"
                disabled={classImporting || !classImportRows.length}
                onClick={importClasses}
                className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-brand-600 bg-brand-600 px-3.5 text-xs font-bold text-white transition hover:bg-brand-700 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 cursor-pointer"
                aria-label="Impor Kelas"
              >
                <i aria-hidden="true" className="fa-solid fa-check" />
                <span>{classImporting ? "Mengimpor..." : "Import Kelas"}</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
