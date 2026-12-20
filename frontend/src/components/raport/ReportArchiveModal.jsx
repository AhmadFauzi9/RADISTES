"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { trackMutation } from "@/lib/pendingMutations.mjs";
import PrintableRaport from "./PrintableRaport";
import ReportCompletenessModal from "./ReportCompletenessModal";
import { reportSupportMissing } from "@/lib/reportCompleteness.mjs";
import { archiveReportView } from "@/lib/archiveReportView";
import { formatArchivePublicationTime } from "@/lib/archivePublicationTime.mjs";
import {
  ArchiveUncertainError,
  deleteReportArchiveStudent,
  listReportArchives,
  listReportArchiveStudents,
  prepareReportArchive,
  publishReportArchive,
  readReportArchivePdf,
  readReportArchiveOperation,
} from "@/lib/reportArchiveApi";
import { createLatestRequest } from "@/lib/latestRequest";
import { createExclusiveAction } from "@/lib/exclusiveAction";
import { reportTemplateFingerprint } from "@/lib/reportTemplateFingerprint";
import { reportTemplateStatus } from "@/lib/reportTemplateStatus.mjs";
import { newOperationKey } from "@/lib/retryOperation.mjs";
import {
  clearPendingArchive,
  readPendingArchive,
  writePendingArchive,
} from "@/lib/reportArchivePending.mjs";

export default function ReportArchiveModal({
  target,
  accountId,
  canPublish,
  canDelete,
  catalogBlocked = false,
  waliConflict = false,
  waliUnavailable = false,
  supportStudents = [],
  supportSettings = {},
  supportSubjects = [],
  confirmWaliPresence,
  confirmArchiveDeletionPresence,
  onClose,
}) {
  const publicationBlocked = catalogBlocked || waliConflict || waliUnavailable;
  const catalogBlockedRef = useRef(publicationBlocked);
  catalogBlockedRef.current = publicationBlocked;
  const blockReasonRef = useRef("");
  blockReasonRef.current = catalogBlocked
    ? "Katalog mata pelajaran belum pasti. Penerbitan ditahan."
    : waliUnavailable
      ? "Pengaturan wali belum tersedia. Penerbitan ditahan."
      : "Data NIPY atau tanda tangan wali perlu diperiksa. Penerbitan ditahan.";
  const [versions, setVersions] = useState(null);
  const [template, setTemplate] = useState(null);
  const [selected, setSelected] = useState(null);
  const [students, setStudents] = useState([]);
  const [source, setSource] = useState(null);
  const [view, setView] = useState(null);
  const [index, setIndex] = useState(0);
  const [renderIndex, setRenderIndex] = useState(null);
  const [reason, setReason] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [operationKey, setOperationKey] = useState("");
  const [pendingArchive, setPendingArchive] = useState(null);
  const [loadingPending, setLoadingPending] = useState(true);
  const [externalOperationKey, setExternalOperationKey] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [deleting, setDeleting] = useState(null);
  const [completeness, setCompleteness] = useState(null);
  const renderRef = useRef(null);
  const mounted = useRef(true);
  const versionRequests = useRef(createLatestRequest());
  const publishExclusive = useRef(null);
  if (!publishExclusive.current) {
    const exclusive = createExclusiveAction();
    publishExclusive.current = (action) =>
      exclusive(() => trackMutation(action));
  }
  const deleteExclusive = useRef(createExclusiveAction());
  const pendingKey = `radister:archive-pending:${accountId}:${target.periodId}:${target.classId}`;
  const legacyPendingKey = `radister:archive-pending:${target.periodId}:${target.classId}`;

  useEffect(() => {
    const controller = new AbortController();
    mounted.current = true;
    let alive = true;
    setTemplate(null);
    setVersions(null);
    setLoadingPending(true);
    setPendingArchive(null);
    setOperationKey("");
    setUncertain(false);
    (async () => {
      try {
        if (!accountId) throw new Error("Identitas akun tidak tersedia");
        const record = await readPendingArchive(pendingKey);
        let pending = localStorage.getItem(pendingKey);
        const legacy = sessionStorage.getItem(legacyPendingKey);
        if (!pending && legacy) {
          localStorage.setItem(pendingKey, legacy);
          pending = legacy;
          sessionStorage.removeItem(legacyPendingKey);
        }
        if (
          record &&
          (record.accountId !== accountId ||
            record.periodId !== target.periodId ||
            record.classId !== target.classId ||
            !/^[a-f0-9]{32}$/.test(record.key || "") ||
            !Array.isArray(record.documents) ||
            !record.documents.length ||
            record.documents.some((item) => !(item.pdf instanceof Blob)) ||
            (pending && pending !== record.key))
        )
          throw new Error("Catatan pemulihan arsip tidak valid.");
        if (!alive) return;
        if (record || pending) {
          const key = record?.key || pending;
          setOperationKey(/^[a-f0-9]{32}$/.test(key || "") ? key : "");
          setPendingArchive(record || null);
          setUncertain(true);
          setMessage(
            "Penerbitan sebelumnya belum dipastikan. Periksa hasil atau ulangi proses yang sama.",
          );
        }
      } catch {
        if (alive && canPublish) {
          setUncertain(true);
          setMessage(
            "Penyimpanan pemulihan arsip tidak tersedia. Penerbitan dinonaktifkan.",
          );
        }
      } finally {
        if (alive) setLoadingPending(false);
      }
    })();
    const isCurrent = versionRequests.current.start();
    listReportArchives(target.classId, target.periodId, controller.signal)
      .then((result) => {
        if (mounted.current && isCurrent()) {
          setVersions(result.versi);
          setTemplate(result);
        }
      })
      .catch((error) => {
        if (mounted.current && isCurrent() && error.name !== "AbortError")
          setMessage(error.message);
      });
    return () => {
      alive = false;
      mounted.current = false;
      versionRequests.current.invalidate();
      controller.abort();
    };
  }, [
    target.classId,
    target.periodId,
    pendingKey,
    legacyPendingKey,
    accountId,
    canPublish,
  ]);

  async function refresh() {
    const isCurrent = versionRequests.current.start();
    setBusy("Memuat daftar versi");
    setMessage("");
    try {
      const result = await listReportArchives(target.classId, target.periodId);
      if (mounted.current && isCurrent()) {
        setVersions(result.versi);
        setTemplate(result);
      }
    } catch (error) {
      if (mounted.current && isCurrent()) {
        setVersions(null);
        setTemplate(null);
        setMessage(error.message);
      }
    } finally {
      if (mounted.current && isCurrent()) setBusy("");
    }
  }

  async function checkOperation() {
    if (!operationKey || busy) return;
    setBusy("Memeriksa penerbitan");
    setMessage("");
    try {
      const result = await readReportArchiveOperation(operationKey);
      await clearPendingArchive(pendingKey);
      localStorage.removeItem(pendingKey);
      setOperationKey("");
      setPendingArchive(null);
      setUncertain(false);
      const versions = await listReportArchives(
        target.classId,
        target.periodId,
      );
      if (mounted.current) {
        setVersions(versions.versi);
        setTemplate(versions);
        setMessage(`Penerbitan sebelumnya berhasil: versi ${result.versi}.`);
      }
    } catch (error) {
      if (mounted.current)
        setMessage(
          error.status === 404
            ? "Hasil belum tersedia. Proses mungkin masih berjalan atau belum diterima; periksa lagi nanti."
            : error.message,
        );
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  async function checkExternalOperation() {
    const key = externalOperationKey.trim();
    if (busy || !key) return;
    if (key === operationKey) {
      await checkOperation();
      return;
    }
    setBusy("Memeriksa penerbitan");
    setMessage("");
    try {
      const result = await readReportArchiveOperation(key);
      if (mounted.current)
        setMessage(
          `Proses ${key} berhasil: versi ${result.versi}. Muat ulang daftar versi jika diperlukan.`,
        );
    } catch (error) {
      if (mounted.current)
        setMessage(
          error.status === 404
            ? "Hasil belum tersedia untuk akun ini. Proses mungkin masih berjalan atau belum diterima."
            : error.message,
        );
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  async function retryPendingArchive() {
    if (
      catalogBlockedRef.current ||
      !pendingArchive ||
      busy ||
      reportTemplateStatus(reportTemplateFingerprint, template) !==
        "synchronized"
    )
      return;
    if (confirmWaliPresence && !(await confirmWaliPresence())) return;
    await publishExclusive.current(async () => {
      setBusy("Mengulang penerbitan");
      setMessage("");
      try {
        const record = pendingArchive;
        const result = await publishReportArchive(
          record.classId,
          record.periodId,
          record.hash,
          record.reason,
          record.documents,
          record.templateVersion,
          record.templateFingerprint,
          record.key,
        );
        await clearPendingArchive(pendingKey);
        localStorage.removeItem(pendingKey);
        setPendingArchive(null);
        setOperationKey("");
        setUncertain(false);
        try {
          const versions = await listReportArchives(
            target.classId,
            target.periodId,
          );
          if (mounted.current) {
            setVersions(versions.versi);
            setTemplate(versions);
            setMessage(`Penerbitan berhasil: versi ${result.versi}.`);
          }
        } catch {
          if (mounted.current) {
            setVersions(null);
            setTemplate(null);
            setMessage(
              `Penerbitan berhasil: versi ${result.versi}. Muat ulang daftar.`,
            );
          }
        }
      } catch (error) {
        if (mounted.current)
          setMessage(
            `${error.message || "Hasil penerbitan belum pasti."} Periksa hasil proses sebelum mengambil tindakan lain.`,
          );
      } finally {
        if (mounted.current) setBusy("");
      }
    });
  }

  async function showStudents(version) {
    setBusy("Memuat siswa");
    setMessage("");
    setSelected(null);
    setStudents([]);
    try {
      const rows = await listReportArchiveStudents(version.id);
      if (mounted.current) {
        setStudents(rows);
        setSelected(version);
      }
    } catch (error) {
      if (mounted.current) setMessage(error.message);
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  async function download(student) {
    setBusy("Mengunduh PDF");
    setMessage("");
    try {
      const blob = await readReportArchivePdf(selected.id, student.siswa_id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `raport-v${selected.versi}-${student.siswa_id}.pdf`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (error) {
      if (mounted.current) setMessage(error.message);
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  async function deleteStudentArchive(scope) {
    if (!canDelete || !selected || !deleting || busy) return;
    await deleteExclusive.current(async () => {
      setBusy("Memeriksa status Wali");
      setMessage("");
      try {
        if (
          confirmArchiveDeletionPresence &&
          !(await confirmArchiveDeletionPresence(
            selected.id,
            deleting.siswa_id,
            scope,
          ))
        )
          return;
        if (!mounted.current) return;
        setBusy("Menghapus arsip");
        const count = await deleteReportArchiveStudent(
          selected.id,
          deleting.siswa_id,
          scope,
        );
        setDeleting(null);
        try {
          const [nextStudents, result] = await Promise.all([
            listReportArchiveStudents(selected.id),
            listReportArchives(target.classId, target.periodId),
          ]);
          if (mounted.current) {
            setStudents(nextStudents);
            setVersions(result.versi);
            setTemplate(result);
            setMessage(`${count} PDF arsip berhasil dihapus.`);
          }
        } catch {
          if (mounted.current) {
            setSelected(null);
            setStudents([]);
            setVersions(null);
            setTemplate(null);
            setMessage(
              `${count} PDF arsip berhasil dihapus. Muat ulang daftar arsip.`,
            );
          }
        }
      } catch (error) {
        if (mounted.current) {
          setDeleting(null);
          setSelected(null);
          setStudents([]);
          setMessage(
            `${error.message || "Hasil penghapusan belum diketahui."} Muat ulang dan periksa daftar arsip sebelum mencoba lagi.`,
          );
        }
      } finally {
        if (mounted.current) setBusy("");
      }
    });
  }

  async function prepare() {
    if (catalogBlockedRef.current) return;
    if (
      reportTemplateStatus(reportTemplateFingerprint, template) !==
      "synchronized"
    ) {
      setMessage(
        "Template belum sinkron. Muat ulang atau hubungi Admin sebelum menerbitkan.",
      );
      return;
    }
    const missing = reportSupportMissing(
      supportStudents,
      supportSettings,
      supportSubjects,
    );
    if (missing.some((row) => row.missing.some((item) => item.required))) {
      setCompleteness(missing);
      return;
    }
    setBusy("Menyiapkan pratinjau");
    setMessage("");
    setReviewed(false);
    try {
      const result = await prepareReportArchive(
        target.classId,
        target.periodId,
      );
      const mapped = archiveReportView(result.sumber);
      if (!mapped.students.length)
        throw new Error("Tidak ada siswa untuk diterbitkan.");
      if (mounted.current) {
        setSource(result);
        setView(mapped);
        setIndex(0);
      }
    } catch (error) {
      if (mounted.current) setMessage(error.message);
    } finally {
      if (mounted.current) setBusy("");
    }
  }

  async function publish(confirmedRows = null) {
    if (
      catalogBlockedRef.current ||
      !source ||
      !view ||
      !reviewed ||
      busy ||
      loadingPending ||
      uncertain ||
      !versions ||
      reportTemplateStatus(reportTemplateFingerprint, template) !==
        "synchronized" ||
      (versions.length && !reason.trim())
    )
      return;
    const missing = reportSupportMissing(
      view.students,
      view.schoolSettings,
      view.subjects,
    );
    if (
      missing.length &&
      (JSON.stringify(missing) !== JSON.stringify(confirmedRows) ||
        missing.some((row) => row.missing.some((item) => item.required)))
    ) {
      setCompleteness(missing);
      return;
    }
    if (confirmWaliPresence && !(await confirmWaliPresence())) return;
    setCompleteness(null);
    await publishExclusive.current(async () => {
      setBusy("Membuat PDF");
      setMessage("");
      let requestStarted = false;
      try {
        const { renderSingleRaportPdf } =
          await import("@/lib/downloadRaportPdf");
        const documents = [];
        let total = 0;
        for (let i = 0; i < view.students.length; i++) {
          if (catalogBlockedRef.current)
            throw new Error(blockReasonRef.current);
          setBusy(`Membuat PDF ${i + 1} dari ${view.students.length}`);
          flushSync(() => setRenderIndex(i));
          const bytes = await renderSingleRaportPdf(renderRef.current);
          total += bytes.byteLength;
          if (
            bytes.byteLength > 20 * 1024 * 1024 ||
            total > 100_000_000 ||
            i >= 100
          )
            throw new Error(
              "Jumlah atau ukuran PDF arsip melebihi batas server.",
            );
          documents.push({
            studentId: view.students[i].id,
            pdf: new Blob([bytes], { type: "application/pdf" }),
          });
        }
        setBusy("Menerbitkan arsip");
        const key = newOperationKey();
        const record = {
          key,
          accountId,
          periodId: target.periodId,
          classId: target.classId,
          hash: source.sha256,
          reason: reason.trim(),
          documents,
          templateVersion: source.template_versi,
          templateFingerprint: reportTemplateFingerprint,
        };
        try {
          await writePendingArchive(pendingKey, record);
          setPendingArchive(record);
          setOperationKey(key);
        } catch {
          throw new Error(
            "Penyimpanan browser tidak tersedia. Penerbitan dibatalkan.",
          );
        }
        if (catalogBlockedRef.current) {
          try {
            await clearPendingArchive(pendingKey);
            setPendingArchive(null);
            setOperationKey("");
          } catch {
            setUncertain(true);
            throw new Error(
              "Penyimpanan pemulihan arsip tidak tersedia. Periksa proses sebelum melanjutkan.",
            );
          }
          throw new Error(blockReasonRef.current);
        }
        requestStarted = true;
        const result = await publishReportArchive(
          target.classId,
          target.periodId,
          source.sha256,
          reason.trim(),
          documents,
          source.template_versi,
          reportTemplateFingerprint,
          key,
        );
        try {
          await clearPendingArchive(pendingKey);
          localStorage.removeItem(pendingKey);
        } catch {
          throw new ArchiveUncertainError();
        }
        setPendingArchive(null);
        setOperationKey("");
        setSource(null);
        setView(null);
        setReviewed(false);
        setReason("");
        setMessage(`Raport versi ${result.versi} berhasil diterbitkan.`);
        const isCurrent = versionRequests.current.start();
        try {
          const result = await listReportArchives(
            target.classId,
            target.periodId,
          );
          if (mounted.current && isCurrent()) {
            setVersions(result.versi);
            setTemplate(result);
          }
        } catch {
          if (mounted.current && isCurrent()) {
            setVersions(null);
            setTemplate(null);
            setMessage(
              `Raport versi ${result.versi} berhasil diterbitkan. Muat ulang daftar versi.`,
            );
          }
        }
      } catch (error) {
        if (error instanceof ArchiveUncertainError) {
          setUncertain(true);
          setVersions(null);
          setSource(null);
          setView(null);
        } else if (requestStarted) {
          try {
            await clearPendingArchive(pendingKey);
            localStorage.removeItem(pendingKey);
            setPendingArchive(null);
            setOperationKey("");
          } catch {
            setUncertain(true);
          }
        }
        setMessage(error.message || "Arsip gagal diproses.");
      } finally {
        if (mounted.current) {
          setRenderIndex(null);
          setBusy("");
        }
      }
    });
  }

  const report = (student) => (
    <PrintableRaport
      student={student}
      subjects={view.subjects}
      classInfo={view.classInfo}
      parentName={student.namaOrangTua || ""}
      schoolSettings={view.schoolSettings}
      waliReportSettings={view.waliReportSettings}
      totalStudents={view.students.length}
      archiveMode
    />
  );
  const templateStatus = reportTemplateStatus(
    reportTemplateFingerprint,
    template,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-title"
    >
      <ReportCompletenessModal
        rows={completeness}
        onClose={() => setCompleteness(null)}
        onContinue={() => publish(completeness)}
      />
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        <header className="module-table-caption flex items-center justify-between gap-3">
          <div>
            <h2 id="archive-title" className="font-bold">
              Arsip Raport · Kelas {target.className}
            </h2>
            <p className="text-xs text-slate-300">Periode STS terpilih</p>
          </div>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={onClose}
            aria-label="Tutup arsip"
            className="module-action bg-white text-slate-700"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </header>
        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {catalogBlocked && (
            <p
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900"
            >
              Katalog mata pelajaran belum pasti. Penerbitan ditahan; arsip yang
              sudah terbit tetap dapat dilihat.
            </p>
          )}
          {waliConflict && (
            <p
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900"
            >
              NIPY atau tanda tangan wali berbeda antarperiode. Periksa
              Pengaturan Raport sebelum menerbitkan.
            </p>
          )}
          {waliUnavailable && (
            <p
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900"
            >
              Pengaturan wali belum tersedia. Penerbitan ditahan; arsip lama
              tetap dapat dilihat.
            </p>
          )}
          <div
            className={`rounded-lg border p-3 ${templateStatus === "synchronized" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
          >
            <strong>
              {templateStatus === "synchronized"
                ? "Template sinkron"
                : templateStatus === "mismatch"
                  ? "Template tidak sinkron"
                  : "Template belum diperiksa / tidak tersedia"}
            </strong>
            {template?.template_versi && (
              <span> · Versi template: {template.template_versi}</span>
            )}
            <p>
              Perbandingan mencakup berkas template yang ditentukan dan tidak
              menjamin isi PDF. Tetap periksa pratinjau dan PDF.
            </p>
          </div>
          {message && (
            <p
              role="status"
              className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-amber-900"
            >
              {message}
            </p>
          )}
          {busy && (
            <p role="status" className="text-brand-700 font-semibold">
              {busy}...
            </p>
          )}
          {uncertain && (
            <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 space-y-2">
              <p>
                Permintaan mungkin masih diproses. Periksa hasil proses dan
                daftar versi sebelum menerbitkan ulang.
                {pendingArchive &&
                  " PDF sementara tersimpan di browser perangkat ini untuk pengulangan, dan dihapus setelah hasil dipastikan."}
              </p>
              {operationKey && (
                <p>
                  ID proses:{" "}
                  <code className="break-all select-all">{operationKey}</code>
                </p>
              )}
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={refresh}
                className="module-control"
              >
                Muat ulang daftar
              </button>
              {operationKey ? (
                <>
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={checkOperation}
                    className="module-control ml-2"
                  >
                    Periksa hasil proses
                  </button>
                  {pendingArchive && (
                    <button
                      type="button"
                      disabled={
                        publicationBlocked ||
                        Boolean(busy) ||
                        templateStatus !== "synchronized"
                      }
                      onClick={retryPendingArchive}
                      className="module-control ml-2"
                    >
                      Ulangi proses yang sama
                    </button>
                  )}
                </>
              ) : (
                versions && (
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={() => {
                      try {
                        localStorage.removeItem(pendingKey);
                        setUncertain(false);
                      } catch {
                        setMessage(
                          "Penyimpanan browser tidak tersedia. Penerbitan tetap dinonaktifkan.",
                        );
                      }
                    }}
                    className="module-control ml-2"
                  >
                    Saya sudah memeriksa daftar
                  </button>
                )
              )}
            </div>
          )}
          {!view && (
            <>
              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer font-semibold">
                  Periksa ID proses dari perangkat lain
                </summary>
                <div className="mt-2 flex flex-wrap gap-2">
                  <label htmlFor="archive-operation-id" className="sr-only">
                    ID proses penerbitan
                  </label>
                  <input
                    id="archive-operation-id"
                    className="module-control min-w-0 flex-1"
                    value={externalOperationKey}
                    maxLength={32}
                    onChange={(event) =>
                      setExternalOperationKey(event.target.value)
                    }
                    placeholder="Masukkan ID proses"
                  />
                  <button
                    type="button"
                    disabled={Boolean(busy) || !externalOperationKey.trim()}
                    onClick={checkExternalOperation}
                    className="module-control"
                  >
                    Periksa ID
                  </button>
                </div>
                <p className="mt-2 text-slate-500">
                  Gunakan akun yang memulai penerbitan. PDF untuk mengulang
                  tetap berada di perangkat asal.
                </p>
              </details>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-slate-800">Daftar versi</h3>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busy)}
                    onClick={refresh}
                    className="module-control"
                  >
                    Muat ulang
                  </button>
                  {canPublish && (
                    <button
                      type="button"
                      disabled={
                        publicationBlocked ||
                        Boolean(busy) ||
                        loadingPending ||
                        !versions ||
                        uncertain ||
                        templateStatus !== "synchronized"
                      }
                      onClick={prepare}
                      className="module-control bg-brand-600 text-white"
                    >
                      Siapkan penerbitan
                    </button>
                  )}
                </div>
              </div>
              {versions === null ? (
                <p>Daftar versi belum tersedia.</p>
              ) : versions.length === 0 ? (
                <p>Belum ada raport yang diterbitkan.</p>
              ) : (
                <div className="space-y-2">
                  {versions.map((version) => (
                    <div
                      key={version.id}
                      className="border border-slate-200 rounded-lg p-3 flex flex-wrap justify-between gap-2"
                    >
                      <div>
                        <strong>Versi {version.versi}</strong> ·{" "}
                        {version.jumlah_siswa} siswa ·{" "}
                        {version.diterbitkan_oleh}
                        <br />
                        <span className="text-slate-500">
                          <time dateTime={version.diterbitkan_pada} title="Waktu Indonesia Barat">
                            {formatArchivePublicationTime(version.diterbitkan_pada)}
                          </time>
                          {version.alasan ? ` · ${version.alasan}` : ""}
                        </span>
                        <br />
                        <span
                          className={
                            version.id === versions[0].id
                              ? "font-semibold text-emerald-700"
                              : "text-slate-500"
                          }
                        >
                          {version.id === versions[0].id
                            ? "Versi rombel terbaru"
                            : `Versi rombel lama · terbaru: ${versions[0].versi}`}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => showStudents(version)}
                        className="module-control"
                      >
                        Lihat siswa
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {selected && (
                <div className="space-y-2 border-t pt-3">
                  <h3 className="font-bold">Siswa versi {selected.versi}</h3>
                  {students.map((student) => (
                    <div
                      key={student.siswa_id}
                      className="flex justify-between items-center border-b py-2"
                    >
                      <span>
                        {student.nis} · {student.nama}
                        <br />
                        <span
                          className={
                            student.terbaru_siswa === true
                              ? "text-emerald-700 font-semibold"
                              : "text-slate-500"
                          }
                        >
                          {student.terbaru_siswa === true
                            ? "Raport terbaru siswa di rombel ini"
                            : student.terbaru_siswa === false
                              ? "Sudah memiliki pengganti di rombel ini"
                              : "Status siswa belum tersedia"}
                        </span>
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={Boolean(busy)}
                          onClick={() => download(student)}
                          className="module-control"
                        >
                          Unduh PDF
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => setDeleting(student)}
                            className="module-control text-rose-700"
                          >
                            Hapus arsip
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {view && (
            <>
              <p className="rounded-lg bg-amber-50 border border-amber-200 p-3">
                PDF dibuat oleh browser dari data yang disiapkan. Periksa isi,
                gambar, dan tanda tangan sebelum menerbitkan; server tidak
                memverifikasi kesesuaian visual PDF.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  Pratinjau {index + 1} dari {view.students.length}:{" "}
                  {view.students[index].nama}
                </strong>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={Boolean(busy) || index === 0}
                    onClick={() => setIndex(index - 1)}
                    className="module-control"
                  >
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={
                      Boolean(busy) || index >= view.students.length - 1
                    }
                    onClick={() => setIndex(index + 1)}
                    className="module-control"
                  >
                    Berikutnya
                  </button>
                </div>
              </div>
              <div className="overflow-auto bg-slate-100 p-3 max-h-[45vh]">
                {report(view.students[index])}
              </div>
              <label className="block font-semibold">
                Alasan penerbitan{" "}
                {versions?.length
                  ? "(wajib untuk versi berikutnya)"
                  : "(opsional)"}
                <textarea
                  className="module-control w-full mt-1"
                  value={reason}
                  maxLength={500}
                  disabled={Boolean(busy)}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <label className="flex gap-2 items-start">
                <input
                  type="checkbox"
                  checked={reviewed}
                  disabled={Boolean(busy)}
                  aria-describedby="archive-review-hint"
                  onChange={(event) => setReviewed(event.target.checked)}
                />{" "}
                Data raport sudah sesuai dan siap diterbitkan.
              </label>
              <p id="archive-review-hint" className="text-xs text-slate-500">
                Satu konfirmasi untuk {view.students.length} siswa. Buka pratinjau bila perlu.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setView(null);
                    setSource(null);
                  }}
                  className="module-control"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={
                    publicationBlocked ||
                    Boolean(busy) ||
                    !reviewed ||
                    templateStatus !== "synchronized" ||
                    (versions?.length > 0 && !reason.trim())
                  }
                  onClick={() => publish()}
                  className="module-control bg-brand-600 text-white"
                >
                  Terbitkan dan arsipkan
                </button>
              </div>
              {renderIndex !== null && (
                <div
                  ref={renderRef}
                  className="raport-export"
                  aria-hidden="true"
                >
                  {report(view.students[renderIndex])}
                </div>
              )}
            </>
          )}
        </div>
        {deleting && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950/60 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-archive-title"
          >
            <div className="w-full max-w-lg rounded-xl bg-white p-5 text-sm shadow-xl space-y-4">
              <h3
                id="delete-archive-title"
                className="font-bold text-slate-900"
              >
                Hapus arsip {deleting.nama} · NIS {deleting.nis}
              </h3>
              <p>
                Pilih satu PDF pada versi {selected.versi}, atau seluruh PDF
                arsip siswa ini di semua kelas dan periode. PDF yang dihapus
                tidak dapat diunduh lagi. Snapshot bersama dan catatan
                penerbitan tetap tersimpan untuk siswa lain.
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  className="module-control"
                  onClick={() => setDeleting(null)}
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  className="module-control text-rose-700"
                  onClick={() => deleteStudentArchive("versi")}
                >
                  Hapus versi ini
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  className="module-control bg-rose-700 text-white"
                  onClick={() => deleteStudentArchive("semua")}
                >
                  Hapus semua versi
                </button>
              </div>
              {busy && <p role="status">{busy}...</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
