"use client";

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import ModuleSearch from "@/components/common/ModuleSearch";
import ModuleHeading from "@/components/common/ModuleHeading";
import ModulePagination from "@/components/common/ModulePagination";
import TeacherAssignmentFields from "@/components/grades/TeacherAssignmentFields";
import BulkTeacherEditModal from "@/components/grades/BulkTeacherEditModal";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import {
  downloadTeacherAssignmentTemplate,
  findAssignmentSubject,
  readTeacherAssignmentWorkbook,
} from "@/lib/teacherAssignmentWorkbook";
import { validateTeacherImport } from "@/lib/teacherImportValidation.mjs";
import { readSubjectCatalog } from "@/lib/subjectCatalog";
import { useApp } from "@/context/AppContext";
import { trackMutation } from "@/lib/pendingMutations.mjs";
import TeacherAccountCells, {
  useTeacherAccounts,
} from "@/components/auth/TeacherPasswordCell";
import {
  teacherNameIdentity,
  teacherAccountsByIdentity,
  teacherAccountForAssignment,
} from "@/lib/teacherAccounts";
import useAppDialog from "@/components/common/useAppDialog";
import { confirmWaliPresence } from "@/lib/confirmWaliPresence";
import { filterTeacherRows } from "@/lib/teacherAssignmentsView";
import { isUncertainTeacherMutation } from "@/lib/deleteTeacherAssignments";
import { teacherRecoveryMessage } from "@/lib/teacherRecoveryMessage.mjs";
import InactiveTeachersPage from "@/components/auth/InactiveTeachersPage";
import {
  readTeachers,
  readWaliPeriods,
  readSubjectTeacherAssignments,
  recordBrowserActivity,
  readTeacherAccounts,
} from "@/lib/authApi";
import {
  createExcelTemplate,
  downloadExcelWorkbook,
} from "@/lib/excelTemplate";
import { mapelExportRows } from "@/lib/teacherExport";
import {
  teacherAssignmentComparison,
  teacherComparisonCurrent,
} from "@/lib/teacherAssignmentComparison.mjs";
import {
  startTeacherOperation,
  readPendingTeacher,
  subscribeTeacherOperations,
  retryPendingTeacher,
  checkPendingTeacher,
  closePendingTeacher,
  startTeacherDeletion,
  finishTeacherDeletion,
} from "@/lib/teacherPendingOperation.mjs";

const empty = { kode: "", nama: "", guruId: "", mapel: "", classIds: [] };

export default function GuruMapelPage() {
  const searchParams = useSearchParams();
  const {
    currentUser,
    isSuperAdmin,
    teachersList,
    teachersLoaded,
    teachersError,
    refreshTeachers,
    refreshMasterClasses,
    refreshStudentRoster,
    allClasses,
    allMapel,
    schoolSettings,
    archivePeriodId,
    waliPresence,
    waliPresenceError,
    subjectCatalog: serverSubjectCatalog,
    subjectCatalogReady,
    subjectCatalogSaving,
    subjectCatalogUncertain,
    subjectCatalogError,
    showToast,
  } = useApp();
  const {
    accounts,
    status: accountStatus,
    rememberNewAccounts,
  } = useTeacherAccounts(isSuperAdmin);
  const dialog = useAppDialog();
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableViewportRef = useRef(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);
  const [newTeacher, setNewTeacher] = useState({ kode: "", nama: "" });
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importRows, setImportRows] = useState([]);
  const [importErrors, setImportErrors] = useState([]);
  const [importSummary, setImportSummary] = useState("");
  const [importSheets, setImportSheets] = useState([]);
  const [editing, setEditing] = useState(null);
  const [editingConflict, setEditingConflict] = useState(false);
  const [comparison, setComparison] = useState(null);
  const [comparisonLoading, setComparisonLoading] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);
  const [detailTeacherCode, setDetailTeacherCode] = useState(null);
  const [selectedDetailKeys, setSelectedDetailKeys] = useState([]);
  const [selectedTeachers, setSelectedTeachers] = useState([]);
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [singleTeacherEditId, setSingleTeacherEditId] = useState(null);
  const [deleteChoice, setDeleteChoice] = useState(null);
  const [deleteMode, setDeleteMode] = useState("assignments");
  const [deleteNote, setDeleteNote] = useState("");
  const bulkEditBaseline = useRef(null);
  const scopeRef = useRef("");
  scopeRef.current = `${currentUser?.id ?? ""}\0${schoolSettings.tahunAjaran}\0${schoolSettings.semester}`;
  const confirmPresence = (classes) =>
    confirmWaliPresence({
      classes,
      periodId: archivePeriodId,
      scope: scopeRef.current,
      currentScope: () => scopeRef.current,
      dialog,
      showToast,
    });
  const [exportOpen, setExportOpen] = useState(false);
  const [exportCredentials, setExportCredentials] = useState(true);
  const [exporting, setExporting] = useState(false);
  const exportPending = useRef(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [assignmentUncertain, setAssignmentUncertain] = useState(false);
  const [pendingTeacher, setPendingTeacher] = useState(null);
  const [teacherRecoveryError, setTeacherRecoveryError] = useState("");
  const [teacherRecoveryReady, setTeacherRecoveryReady] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const assignmentUncertainRef = useRef(false);
  const bulkDeletePending = useRef(false);
  const assignmentSavePending = useRef(false);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const catalogBlocked = Boolean(
    !subjectCatalogReady ||
    subjectCatalogSaving ||
    subjectCatalogUncertain ||
    subjectCatalogError,
  );
  const teachersUnavailable =
    !teacherRecoveryReady ||
    !teachersLoaded ||
    Boolean(teachersError) ||
    catalogBlocked;
  const teachersUnavailableRef = useRef(teachersUnavailable);
  teachersUnavailableRef.current = teachersUnavailable;
  const currentTeachersRef = useRef(teachersList);
  currentTeachersRef.current = teachersList;
  const editingTeachersRef = useRef(null);
  const editingBaselineRef = useRef(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const addTeacher = (...args) =>
    startTeacherOperation(currentUser.id, "tambah", args);
  const editTeacherWithAssignments = (...args) =>
    startTeacherOperation(currentUser.id, "edit", args);
  const deleteTeacher = (...args) =>
    startTeacherOperation(currentUser.id, "hapus", args);
  const saveSubjectTeacherAssignments = (...args) =>
    startTeacherOperation(currentUser.id, "penugasan", args);
  const deleteSubjectTeacherAssignment = (...args) =>
    startTeacherOperation(currentUser.id, "akhiri", args, {
      periodId: archivePeriodId,
      classes: teachersList
        .flatMap((item) => item.assignments || [])
        .filter((item) => item.id === args[0])
        .map((item) => item.classId),
    });
  useEffect(() => {
    let active = true,
      version = 0;
    setTeacherRecoveryReady(false);
    setPendingTeacher(null);
    const refresh = () => {
      const ticket = ++version;
      if (!currentUser?.id) {
        setTeacherRecoveryReady(true);
        return;
      }
      readPendingTeacher(currentUser.id)
        .then((value) => {
          if (active && ticket === version) {
            setPendingTeacher(value);
            setTeacherRecoveryError("");
            setTeacherRecoveryReady(true);
            assignmentUncertainRef.current = Boolean(value);
            setAssignmentUncertain(Boolean(value));
          }
        })
        .catch((error) => {
          if (active && ticket === version) {
            assignmentUncertainRef.current = true;
            setAssignmentUncertain(true);
            setTeacherRecoveryReady(false);
            setTeacherRecoveryError(teacherRecoveryMessage(error));
          }
        });
    };
    refresh();
    const unsubscribe = subscribeTeacherOperations(currentUser?.id, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("focus", refresh);
    };
  }, [currentUser?.id, isSuperAdmin]);
  async function recoverTeacher(check) {
    if (!pendingTeacher || recoveryBusy) return;
    const scope = scopeRef.current;
    if (
      check === "close" &&
      !(await dialog.open({
        title: "Tutup Proses Guru",
        message:
          "Perubahan yang sudah tersimpan tetap berlaku. Proses yang belum diterima dibatalkan; kiriman lama akan ditolak.",
        confirmLabel: "Tutup Proses",
      }))
    )
      return;
    if (scope !== scopeRef.current) return;
    setRecoveryBusy(true);
    try {
      if (check === false) {
        const targets =
          pendingTeacher.kind === "hapus-terpilih"
            ? pendingTeacher.items
                .slice(pendingTeacher.next)
                .map((item) => item.classId)
            : pendingTeacher.kind === "penugasan"
              ? pendingTeacher.args[2].map((row) => row.rombel)
              : pendingTeacher.kind === "edit"
                ? [
                    ...(pendingTeacher.args[1].penugasan || []).map(
                      (item) => item.rombel,
                    ),
                    ...(
                      teachersList.find(
                        (item) => item.id === pendingTeacher.args[0],
                      )?.assignments || []
                    ).map((item) => item.classId),
                  ]
                : teachersList
                    .flatMap((item) => item.assignments || [])
                    .filter((item) => item.id === pendingTeacher.args[0])
                    .map((item) => item.classId);
        let processPeriod =
          pendingTeacher.kind === "hapus-terpilih"
            ? pendingTeacher.args[0]
            : pendingTeacher.context?.periodId || archivePeriodId;
        if (
          pendingTeacher.kind === "penugasan" ||
          pendingTeacher.kind === "edit"
        ) {
          const year =
            pendingTeacher.kind === "penugasan"
              ? pendingTeacher.args[0]
              : pendingTeacher.args[1].tahun_ajaran;
          const semester =
            pendingTeacher.kind === "penugasan"
              ? pendingTeacher.args[1]
              : pendingTeacher.args[1].semester;
          const result = await readWaliPeriods();
          processPeriod = result.periode.find(
            (item) =>
              item.tahun_ajaran === year &&
              item.semester === semester &&
              item.jenis === "STS",
          )?.id;
        }
        if (
          pendingTeacher.kind === "akhiri" &&
          !pendingTeacher.context?.periodId &&
          !targets.length
        )
          throw new Error(
            "Konteks kelas proses lama tidak tersedia. Periksa hasil atau tutup proses sebelum membuat perubahan baru.",
          );
        if (
          !(await confirmWaliPresence({
            classes: [...targets, ...(pendingTeacher.context?.classes || [])],
            periodId: processPeriod,
            scope,
            currentScope: () => scopeRef.current,
            dialog,
            showToast,
          }))
        )
          return;
      }
      if (check === "finish") await finishTeacherDeletion(currentUser.id);
      else if (check === "close") await closePendingTeacher(currentUser.id);
      else if (check) await checkPendingTeacher(currentUser.id);
      else await retryPendingTeacher(currentUser.id);
      if (scopeRef.current !== scope) return;
      const remaining = await readPendingTeacher(currentUser.id);
      setPendingTeacher(remaining);
      assignmentUncertainRef.current = Boolean(remaining);
      setAssignmentUncertain(Boolean(remaining));
      refreshTeachers();
      if (!remaining) window.location.reload();
    } catch (error) {
      if (scopeRef.current === scope)
        showToast(
          error.status === 404
            ? "Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima."
            : error.message,
          "warning",
        );
    } finally {
      setRecoveryBusy(false);
    }
  }
  const previousScope = useRef(scopeRef.current);
  useEffect(() => {
    if (previousScope.current === scopeRef.current) return;
    previousScope.current = scopeRef.current;
    setEditing(null);
    setBulkEditOpen(false);
    setSingleTeacherEditId(null);
    setDeleteChoice(null);
    setEditingConflict(false);
    setComparison(null);
    editingBaselineRef.current = null;
  }, [currentUser?.id, schoolSettings.tahunAjaran, schoolSettings.semester]);
  const editingStale = Boolean(
    editing && (editingConflict || editingTeachersRef.current !== teachersList),
  );
  const uncertainNotice = (assignmentUncertain || catalogBlocked) && (
    <p
      role="alert"
      className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
    >
      {catalogBlocked
        ? "Katalog mata pelajaran belum pasti. Simpan dan impor ditahan sampai katalog diperiksa dan dimuat ulang."
        : "Hasil perubahan belum pasti. Tutup formulir, muat ulang halaman, dan periksa data guru serta penugasan sebelum mencoba lagi."}
    </p>
  );

  function markUncertain(error) {
    if (!error.pendingTeacher && !isUncertainTeacherMutation(error))
      return false;
    assignmentUncertainRef.current = true;
    setAssignmentUncertain(true);
    showToast(
      "Hasil perubahan belum dapat dipastikan. Muat ulang dan periksa data guru sebelum mencoba lagi.",
      "warning",
    );
    return true;
  }

  if (searchParams.get("status") === "nonaktif")
    return <InactiveTeachersPage />;

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-2xs text-center max-w-xl mx-auto space-y-4 my-8">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl shadow-xs">
          <i className="fa-solid fa-lock"></i>
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">
            Akses Khusus Administrator
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Halaman penugasan Guru Mapel hanya tersedia untuk Administrator.
          </p>
          {pendingTeacher && (
            <div role="alert" className="mt-3 space-y-2 text-xs">
              <p>
                Masih ada proses guru milik akun ini yang perlu ditutup. Hasil
                perubahan tidak ditampilkan.
              </p>
              <button
                type="button"
                disabled={recoveryBusy}
                className="module-control"
                onClick={() =>
                  recoverTeacher(
                    !pendingTeacher.restricted && pendingTeacher.kind === "hapus-terpilih" &&
                      pendingTeacher.next === pendingTeacher.items.length
                      ? "finish"
                      : "close",
                  )
                }
              >
                {!pendingTeacher.restricted && pendingTeacher.kind === "hapus-terpilih" &&
                pendingTeacher.next === pendingTeacher.items.length
                  ? "Selesai Penghapusan"
                  : "Tutup Proses Guru"}
              </button>
            </div>
          )}
          {dialog.modal}
        </div>
      </div>
    );
  }

  async function handleDeleteTeacher(
    teacher,
    confirmed = false,
    includeAssignments = false,
    note = "",
  ) {
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    if (
      !confirmed &&
      !(await dialog.open({
        title: "Hapus Guru dan Akun",
        message: `Hapus ${teacher.nama} beserta akun dan kontaknya? Guru dengan penugasan aktif atau riwayat nilai dan pengaturan raport tidak dapat dihapus.`,
        confirmLabel: "Hapus",
      }))
    )
      return;
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try {
      await deleteTeacher(teacher.id, includeAssignments, note);
      refreshTeachers();
      if (includeAssignments) {
        refreshMasterClasses();
        refreshStudentRoster();
      }
      await rememberNewAccounts([]);
      showToast("Akses akun guru dinonaktifkan dan penugasan aktif diakhiri.");
    } catch (error) {
      if (!markUncertain(error)) showToast(error.message, "warning");
    } finally {
      assignmentSavePending.current = false;
      setAssignmentSaving(false);
    }
  }

  async function deleteSelectedTeachers(chosen, includeAssignments = false, note = "") {
    if (
      !chosen.length ||
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    return trackMutation(async () => {
      bulkDeletePending.current = true;
      setBulkDeleting(true);
      const remaining = [];
      let completed = 0;
      let stopped = false;
      for (const teacher of chosen) {
        if (stopped || teachersUnavailableRef.current) {
          remaining.push(teacher.id);
          stopped = true;
          continue;
        }
        try {
          await deleteTeacher(teacher.id, includeAssignments, note);
          completed++;
        } catch (error) {
          remaining.push(teacher.id);
          if (markUncertain(error)) stopped = true;
          else showToast(`${teacher.nama}: ${error.message}`, "warning");
        }
      }
      setSelectedTeachers(remaining);
      if (completed) {
        refreshTeachers();
        if (includeAssignments) {
          refreshMasterClasses();
          refreshStudentRoster();
        }
        await rememberNewAccounts([]);
      }
      bulkDeletePending.current = false;
      setBulkDeleting(false);
      showToast(
        `${completed} akses akun guru dinonaktifkan; ${remaining.length} belum diproses.`,
        remaining.length ? "warning" : "success",
      );
    });
  }

  async function saveBulkTeacherEdits(rows) {
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    if (
      bulkEditBaseline.current?.teachers !== currentTeachersRef.current ||
      bulkEditBaseline.current?.scope !== scopeRef.current
    ) {
      showToast(
        "Data guru atau periode berubah. Tutup formulir dan buka kembali.",
        "warning",
      );
      return;
    }
    const affectedClasses = rows.flatMap((row) => [
      ...row.assignments.map((item) => item.rombel),
      ...(
        teachersList.find((teacher) => teacher.id === row.id)?.assignments || []
      ).map((item) => item.classId),
      ...allClasses
        .filter(
          (item) =>
            item.waliKode &&
            item.waliKode ===
              teachersList.find((teacher) => teacher.id === row.id)?.kodeGuru,
        )
        .map((item) => item.id),
    ]);
    if (!(await confirmPresence(affectedClasses)))
      return rows.map((row) => row.id);
    if (
      bulkEditBaseline.current?.teachers !== currentTeachersRef.current ||
      bulkEditBaseline.current?.scope !== scopeRef.current
    )
      return rows.map((row) => row.id);
    return trackMutation(async () => {
      assignmentSavePending.current = true;
      setAssignmentSaving(true);
      const remaining = [];
      let completed = 0;
      let stopped = false;
      for (const row of rows) {
        if (
          stopped ||
          teachersUnavailableRef.current ||
          bulkEditBaseline.current.scope !== scopeRef.current
        ) {
          remaining.push(row.id);
          stopped = true;
          continue;
        }
        try {
          await editTeacherWithAssignments(row.id, {
            tahun_ajaran: schoolSettings.tahunAjaran,
            semester: schoolSettings.semester,
            nama: row.nama.trim(),
            kode_kurikulum: row.kode.trim(),
            nama_asal: row.originalName,
            kode_kurikulum_asal: row.originalCode,
            penugasan_asal_ids: row.originalIDs,
            penugasan: row.assignments,
          });
          completed++;
        } catch (error) {
          remaining.push(row.id);
          if (markUncertain(error)) stopped = true;
          else showToast(`${row.originalName}: ${error.message}`, "warning");
        }
      }
      if (singleTeacherEditId === null) setSelectedTeachers(remaining);
      if (!remaining.length) setBulkEditOpen(false);
      if (completed) {
        refreshTeachers();
        await rememberNewAccounts([]);
      }
      assignmentSavePending.current = false;
      setAssignmentSaving(false);
      showToast(
        `${completed} guru diperbarui; ${remaining.length} belum diperbarui.${completed && remaining.length ? " Periksa pesan, lalu buka kembali formulir dari daftar terbaru." : ""}`,
        remaining.length ? "warning" : "success",
      );
      return remaining;
    });
  }

  async function exportTeachers() {
    if (!isSuperAdmin || teachersUnavailableRef.current || exportPending.current) return;
    const chosen = selectedTeachers.length
      ? teachersList.filter((item) => selectedTeachers.includes(item.id))
      : visible.map((item) => item.teacher);
    const scope = scopeRef.current;
    exportPending.current = true;
    setExporting(true);
    try {
      const latestAccounts = exportCredentials ? await readTeacherAccounts() : [];
      if (scope !== scopeRef.current) return;
      if (!Array.isArray(latestAccounts)) throw new Error("Data akun guru tidak lengkap. Ekspor dibatalkan.");
      const rows = mapelExportRows(chosen, latestAccounts, teachersList, allMapel, exportCredentials);
      const ok = await downloadExcelWorkbook(
        "data-guru-mapel.xlsx",
        (ExcelJS) =>
          createExcelTemplate(ExcelJS, {
            rows,
            sheetName: "Guru Mapel",
            widths: exportCredentials ? [16, 32, 55, 20, 32] : [16, 32, 55],
            textColumns: exportCredentials ? [0, 1, 2, 3, 4] : [0, 1, 2],
          }),
        showToast,
      );
      if (ok) {
        setExportOpen(false);
        recordBrowserActivity("unduh_guru").catch(() =>
          showToast(
            "Unduhan diproses, tetapi aktivitas Admin gagal dicatat.",
            "warning",
          ),
        );
      }
    } catch (error) {
      showToast(error.message || "Data akun gagal dimuat. Ekspor dibatalkan.", "warning");
    } finally {
      exportPending.current = false;
      setExporting(false);
    }
  }

  async function handleAddTeacher(event) {
    event.preventDefault();
    if (
      teachersUnavailableRef.current ||
      savingTeacher ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    setSavingTeacher(true);
    let teacherCode = "";
    try {
      for (;;) {
        if (teachersUnavailableRef.current) {
          showToast(
            "Data guru sedang diperbarui. Periksa kembali sebelum menyimpan.",
            "warning",
          );
          break;
        }
        try {
          await addTeacher(
            newTeacher.kode.trim(),
            newTeacher.nama.trim(),
            teacherCode,
          );
          refreshTeachers();
          await rememberNewAccounts([]);
          setIsTeacherModalOpen(false);
          setNewTeacher({ kode: "", nama: "" });
          showToast(
            "Guru berhasil disimpan. Akun guru tersedia di tabel.",
            "success",
          );
          break;
        } catch (error) {
          if (markUncertain(error)) break;
          const candidates = error.details?.candidates;
          if (!Array.isArray(candidates) || !candidates.length || teacherCode) {
            showToast(error.message, "warning");
            break;
          }
          const choices = candidates
            .map(
              (item, index) =>
                `${index + 1}. ${item.nama} (kode internal: ${item.kode})`,
            )
            .join("\n");
          const answer = await dialog.open({
            title: "Pilih Guru yang Sesuai",
            message: `Ada beberapa guru dengan nama yang cocok. Pilih orang yang benar:\n${choices}`,
            input: "Nomor guru",
            confirmLabel: "Pilih Guru",
          });
          if (answer === null) break;
          const index = Number(answer) - 1;
          if (!Number.isInteger(index) || !candidates[index]) {
            showToast("Pilihan guru tidak valid.", "warning");
            break;
          }
          teacherCode = candidates[index].kode;
        }
      }
    } finally {
      setSavingTeacher(false);
      assignmentSavePending.current = false;
      setAssignmentSaving(false);
    }
  }

  async function saveRows(rows) {
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return false;
    if (
      !(await confirmPresence(
        rows.map((row) =>
          String(row.kelas ?? "")
            .trim()
            .toUpperCase(),
        ),
      ))
    )
      return false;
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return false;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try {
      return await saveRowsOnce(rows);
    } finally {
      assignmentSavePending.current = false;
      setAssignmentSaving(false);
    }
  }

  async function saveRowsOnce(rows) {
    if (isImportModalOpen) {
      const payload = rows.map((row) => ({
        kode: String(row.kode ?? "").trim(),
        nama: row.nama,
        rombel: row.kelas,
        mapel_kode:
          findAssignmentSubject(allMapel, row.mapel, row.subjectCodeOnly)
            ?.key || String(row.mapel || ""),
      }));
      try {
        const result = await saveSubjectTeacherAssignments(
          schoolSettings.tahunAjaran,
          schoolSettings.semester,
          payload,
          "",
          "",
          undefined,
          null,
          null,
          true,
        );
        refreshTeachers();
        await rememberNewAccounts([]);
        const summary = `${result.ditambahkan} penugasan diproses, ${result.dilewati} sudah tersedia, ${result.gagal.length} gagal.`;
        setImportSummary(summary);
        showToast(summary, result.gagal.length ? "warning" : "success");
        if (result.gagal.length) {
          setImportErrors(
            result.gagal.map((failure) => {
              const source = rows[failure.row - 1];
              return {
                sheet: source?.sheetName || "Penugasan",
                row: source?.rowNumber,
                code: source?.kode,
                name: source?.nama,
                classId: source?.kelas,
                subject: source?.mapel,
                message: failure.message,
              };
            }),
          );
          return false;
        }
        return true;
      } catch (error) {
        markUncertain(error);
        setImportErrors([
          {
            sheet: "Penugasan",
            message:
              error.message ||
              "Hasil impor belum dapat dipastikan. Periksa hasil proses sebelum mengirim ulang.",
          },
        ]);
        return false;
      }
    }
    function reportFailure(message, source = null, registeredName = "") {
      if (isImportModalOpen) {
        setImportErrors((previous) => [
          ...previous,
          {
            sheet: source?.sheetName || "Penugasan",
            row: source?.rowNumber,
            code: source?.kode,
            name: source?.nama,
            classId: source?.kelas,
            subject: source?.mapel,
            registeredName,
            message,
          },
        ]);
      }
      if (!isImportModalOpen) showToast(message, "warning");
    }
    if (!teachersLoaded || teachersError) {
      reportFailure(
        "Data guru belum tersedia. Muat ulang halaman dan coba lagi.",
      );
      return false;
    }
    const assignments = rows.map((row) => {
      const kode = String(row.kode ?? "")
        .trim()
        .toLowerCase();
      const nama = String(row.nama ?? "").trim();
      const classId = String(row.kelas ?? "")
        .trim()
        .toUpperCase();
      const subject = findAssignmentSubject(
        allMapel,
        row.mapel,
        row.subjectCodeOnly,
      );
      if (
        !/^[0-9]{1,16}$/.test(kode) ||
        !nama ||
        !allClasses.some((item) => item.id === classId) ||
        !subject
      )
        return null;
      return { kode, nama, classId, subjectKey: subject.key, source: row };
    });
    const invalidIndex = assignments.findIndex(
      (item) =>
        !item ||
        teachersList.some((t) => t.isAdmin && t.username === item?.kode),
    );
    if (!assignments.length || invalidIndex >= 0) {
      const row = rows[invalidIndex];
      const location = row?.rowNumber ? ` pada baris ${row.rowNumber}` : "";
      reportFailure(
        `Periksa kode guru, nama, rombel, dan kode mapel aktif${location}.`,
        row,
      );
      return false;
    }
    const confirmedNames = new Set();
    for (const row of assignments) {
      const teacher = teachersList.find(
        (item) => item.kodeKurikulum === row.kode,
      );
      if (!teacher) continue;
      if (teacherNameIdentity(teacher.nama) !== teacherNameIdentity(row.nama)) {
        const key = `${row.kode}\0${row.nama}`;
        if (!confirmedNames.has(key)) {
          const confirmed = await dialog.open({
            title: "Periksa Nama Guru",
            message: `Kode ${row.kode} terdaftar atas nama ${teacher.nama}. Data yang dimasukkan bernama ${row.nama}. Gunakan guru yang terdaftar untuk penugasan ini?`,
            confirmLabel: "Gunakan Guru Terdaftar",
          });
          if (!confirmed) {
            reportFailure(
              "Nama Excel berbeda dari nama terdaftar. Periksa identitas guru sebelum melanjutkan.",
              row.source,
              teacher.nama,
            );
            return false;
          }
          confirmedNames.add(key);
        }
      }
      row.nama = teacher.nama;
    }
    if (accountStatus !== "ready") {
      reportFailure(
        "Daftar akun guru belum tersedia. Muat ulang halaman dan coba lagi.",
      );
      return false;
    }
    const resolved = new Map();
    const unavailableAccounts = new Set();
    for (const row of assignments) {
      const registered = teachersList.find(
        (teacher) => teacher.kodeKurikulum === row.kode,
      );
      if (
        registered?.kodeGuru &&
        !accounts.some((account) => account.kode === registered.kodeGuru) &&
        !unavailableAccounts.has(row.kode)
      ) {
        unavailableAccounts.add(row.kode);
        reportFailure(
          `Kode kurikulum ${row.kode} terdaftar atas nama ${registered.nama}, tetapi akun aktif guru tersebut belum tersedia. Periksa akun dan muat ulang daftar.`,
          row.source,
          registered.nama,
        );
      }
    }
    if (unavailableAccounts.size) return false;
    for (const row of assignments) {
      if (resolved.has(row.kode)) {
        if (resolved.get(row.kode).name !== teacherNameIdentity(row.nama)) {
          reportFailure(
            `Kode guru ${row.kode} memiliki lebih dari satu nama.`,
            row.source,
          );
          return false;
        }
        continue;
      }
      const matches = teacherAccountsByIdentity(accounts, row.nama);
      let match;
      const existing = teachersList.find(
        (teacher) => teacher.kodeKurikulum === row.kode,
      );
      if (existing?.kodeGuru) {
        match = accounts.find((account) => account.kode === existing.kodeGuru);
        if (!match) {
          reportFailure(
            `Kode kurikulum ${row.kode} terdaftar atas nama ${existing.nama}, tetapi akun aktif guru tersebut belum tersedia. Periksa akun guru dan muat ulang daftar sebelum mengimpor kembali.`,
            row.source,
            existing.nama,
          );
          return false;
        }
      } else if (!match && matches.length === 1) match = matches[0];
      else if (!match && matches.length > 1) {
        const choices = matches
          .map(
            (account, index) =>
              `${index + 1}. ${account.nama_guru} (kode: ${account.kode})`,
          )
          .join("\n");
        const answer = await dialog.open({
          title: "Pilih Akun Guru",
          message: `Nama ${row.nama} cocok dengan beberapa akun.\n${choices}`,
          input: "Nomor guru",
          confirmLabel: "Pilih Guru",
        });
        if (answer === null) return false;
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || !matches[index]) {
          showToast(
            "Pilihan guru tidak valid; penugasan belum disimpan.",
            "warning",
          );
          return false;
        }
        match = matches[index];
      }
      if (
        match &&
        [...resolved.values()].some((item) => item.code === match.kode)
      ) {
        reportFailure(
          "Satu akun guru tidak dapat dikaitkan dengan beberapa kode guru dalam impor yang sama.",
          row.source,
        );
        return false;
      }
      resolved.set(row.kode, {
        name: teacherNameIdentity(row.nama),
        code: match?.kode,
        registeredName: match
          ? teachersList.find((teacher) => teacher.kodeGuru === match.kode)
              ?.nama || match.nama_guru
          : row.nama,
      });
    }
    const pending = assignments.map((row) => ({
      kode: row.kode,
      nama: resolved.get(row.kode).registeredName,
      rombel: row.classId,
      mapel_kode: row.subjectKey,
      kode_guru: resolved.get(row.kode).code || "",
    }));
    for (;;) {
      if (teachersUnavailableRef.current) {
        showToast(
          "Data guru sedang diperbarui. Periksa kembali sebelum menyimpan.",
          "warning",
        );
        return false;
      }
      try {
        await saveSubjectTeacherAssignments(
          schoolSettings.tahunAjaran,
          schoolSettings.semester,
          pending,
        );
        refreshTeachers();
        await rememberNewAccounts([]);
        break;
      } catch (error) {
        if (markUncertain(error)) {
          reportFailure(
            "Hasil impor belum dapat dipastikan. Periksa hasil proses guru sebelum mengirim ulang.",
          );
          return false;
        }
        const { candidates, row } = error.details || {};
        if (
          !Array.isArray(candidates) ||
          !candidates.length ||
          !pending[row - 1]
        ) {
          reportFailure(
            error.message || "Penugasan belum disimpan.",
            rows[row - 1],
          );
          return false;
        }
        const choices = candidates
          .map(
            (item, index) => `${index + 1}. ${item.nama} (kode: ${item.kode})`,
          )
          .join("\n");
        const answer = await dialog.open({
          title: "Pilih Guru",
          message: `Nama pada baris ${row} cocok dengan beberapa guru.\n${choices}`,
          input: "Nomor guru",
          confirmLabel: "Pilih Guru",
        });
        if (answer === null) return false;
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || !candidates[index]) {
          showToast("Pilihan guru tidak valid.", "warning");
          return false;
        }
        const code = pending[row - 1].kode;
        pending
          .filter((item) => item.kode === code)
          .forEach((item) => {
            item.kode_guru = candidates[index].kode;
          });
      }
    }
    setForm(empty);
    showToast("Penugasan guru berhasil disimpan.", "success");
    return true;
  }

  async function handleRemoveAssignment(teacherUsername, classId, subjectKey) {
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    const assignment = teachersList
      .find((teacher) => teacher.username === teacherUsername)
      ?.assignments?.find(
        (item) => item.classId === classId && item.subjectKey === subjectKey,
      );
    if (!assignment?.id) {
      showToast("Penugasan belum tersedia di server.", "warning");
      return;
    }
    if (!(await confirmPresence([classId]))) return;
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try {
      await deleteSubjectTeacherAssignment(assignment.id);
      refreshTeachers();
      setDeletingKey(null);
      showToast("Penugasan berhasil dihapus.", "info");
    } catch (error) {
      if (!markUncertain(error))
        showToast(error.message || "Penugasan belum dihapus.", "warning");
    } finally {
      assignmentSavePending.current = false;
      setAssignmentSaving(false);
    }
  }

  async function handleDeleteSelectedAssignments(teacher, keys) {
    const chosen = (teacher.assignments || []).filter((item) =>
      keys.includes(
        [teacher.username, item.classId, item.subjectKey].join(":"),
      ),
    );
    return deleteAssignmentBatch(chosen, teacher);
  }

  function openDeleteChoice(targets) {
    if (!targets.length) return;
    setDeleteMode("assignments");
    setDeleteNote("");
    setDeleteChoice({
      targets,
      teachers: teachersList,
      scope: scopeRef.current,
    });
  }

  async function deleteAssignmentBatch(
    chosen,
    teacher = null,
    confirmed = false,
  ) {
    if (
      teachersUnavailableRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current ||
      assignmentUncertainRef.current
    )
      return;
    if (!chosen.length) return;
    const baseline = {
      teachers: currentTeachersRef.current,
      scope: scopeRef.current,
    };
    bulkDeletePending.current = true;
    setBulkDeleting(true);
    try {
      if (
        !confirmed &&
        !(await dialog.open({
          title: "Hapus Penugasan Terpilih",
          message: teacher
            ? `Hapus ${chosen.length} penugasan yang dipilih? Guru, akun dan riwayat nilai tetap disimpan.`
            : `Akhiri seluruh ${chosen.length} penugasan dari ${selectedTeachers.length} guru terpilih pada ${schoolSettings.tahunAjaran} semester ${schoolSettings.semester}? Ini mencakup semua kelas dan mapel guru tersebut pada periode ini, termasuk yang tidak terlihat karena filter. Guru, akun dan riwayat nilai tetap disimpan.`,
          confirmLabel: "Hapus Penugasan",
        }))
      )
        return;
      if (!(await confirmPresence(chosen.map((item) => item.classId)))) return;
      if (
        teachersUnavailableRef.current ||
        baseline.teachers !== currentTeachersRef.current ||
        baseline.scope !== scopeRef.current
      ) {
        showToast(
          "Data guru sedang diperbarui. Periksa kembali penugasan sebelum menghapus.",
          "warning",
        );
        return;
      }
      const result = await trackMutation(() =>
        startTeacherDeletion(currentUser.id, chosen, archivePeriodId),
      );
      refreshTeachers();
      const remaining = [
        ...result.failed,
        ...(result.uncertain ? [result.uncertain] : []),
        ...result.unprocessed,
      ];
      if (!teacher && !remaining.length)
        await finishTeacherDeletion(currentUser.id);
      if (teacher)
        setSelectedDetailKeys(
          remaining.map((item) =>
            [teacher.username, item.classId, item.subjectKey].join(":"),
          ),
        );
      else if (!remaining.length) setSelectedTeachers([]);
      if (result.uncertain) {
        assignmentUncertainRef.current = true;
        setAssignmentUncertain(true);
        showToast(
          `${result.deleted} berhasil, ${result.failed.length} ditolak, 1 belum pasti, dan ${result.unprocessed.length} belum diproses. Muat ulang dan periksa penugasan.`,
          "warning",
        );
      } else if (result.failed.length)
        showToast(
          `${result.deleted} berhasil, ${result.failed.length} gagal. ${result.failed[0].message || "Periksa kembali."}`,
          "warning",
        );
      else
        showToast(`${result.deleted} penugasan berhasil dihapus.`, "success");
    } catch (error) {
      markUncertain(error);
      refreshTeachers();
    } finally {
      bulkDeletePending.current = false;
      setBulkDeleting(false);
    }
  }

  async function handleUpdateAssignment(event) {
    event.preventDefault();
    if (
      teachersUnavailableRef.current ||
      !editing ||
      assignmentUncertainRef.current ||
      bulkDeletePending.current ||
      assignmentSavePending.current
    )
      return;
    if (
      editingConflict ||
      editingTeachersRef.current !== currentTeachersRef.current
    ) {
      showToast("Bandingkan data terbaru sebelum menyimpan.", "warning");
      return;
    }
    const oldClasses = (editingBaselineRef.current?.assignments || [])
      .filter((item) => item.subjectKey === editing.oldSubjectKey)
      .map((item) => item.classId);
    if (!(await confirmPresence([...oldClasses, ...editing.classIds]))) return;
    if (
      teachersUnavailableRef.current ||
      editingTeachersRef.current !== currentTeachersRef.current ||
      editingConflict
    )
      return;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try {
      await updateAssignmentOnce();
    } finally {
      assignmentSavePending.current = false;
      setAssignmentSaving(false);
    }
  }

  async function updateAssignmentOnce() {
    const {
      teacherUsername,
      oldSubjectKey,
      kode,
      oldKode,
      nama,
      mapel,
      classIds,
    } = editing;
    const trimmedKode = String(kode || "").trim();
    if (
      trimmedKode &&
      trimmedKode !== String(oldKode || "").trim() &&
      teachersList.some(
        (item) =>
          item.id !== editingBaselineRef.current?.id &&
          String(item.kodeKurikulum || "").trim() === trimmedKode,
      )
    ) {
      showToast(
        `Kode guru "${trimmedKode}" sudah digunakan oleh guru lain.`,
        "warning",
      );
      return;
    }
    const identityOnly = !(editingBaselineRef.current?.assignments || [])
      .length;
    if (
      !nama.trim() ||
      (!identityOnly &&
        (!allMapel.some((subject) => subject.key === mapel) ||
          !classIds.length ||
          classIds.some((id) => !allClasses.some((item) => item.id === id))))
    ) {
      showToast(
        "Isi nama guru dan mapel, lalu pilih minimal satu rombel yang tersedia.",
        "warning",
      );
      return;
    }
    if (accountStatus !== "ready") {
      showToast(
        "Daftar akun guru belum tersedia. Muat ulang halaman dan coba lagi.",
        "warning",
      );
      return;
    }
    const currentTeacher = editingBaselineRef.current;
    if (identityOnly) {
      try {
        await editTeacherWithAssignments(currentTeacher.id, {
          tahun_ajaran: schoolSettings.tahunAjaran,
          semester: schoolSettings.semester,
          nama: nama.trim(),
          kode_kurikulum: trimmedKode,
          nama_asal: currentTeacher.nama,
          kode_kurikulum_asal: currentTeacher.kodeKurikulum || "",
          penugasan_asal_ids: [],
          penugasan: [],
        });
        refreshTeachers();
        setEditing(null);
        showToast("Data guru berhasil diperbarui.", "success");
      } catch (error) {
        if (!markUncertain(error)) showToast(error.message, "warning");
      }
      return;
    }
    let linkedCode = currentTeacher?.kodeGuru;
    if (!linkedCode) {
      const matches = teacherAccountsByIdentity(accounts, nama);
      const sameCode = matches.find(
        (account) => account.kode === teacherUsername,
      );
      let match = sameCode || (matches.length === 1 ? matches[0] : undefined);
      if (!match && matches.length > 1) {
        const choices = matches
          .map(
            (account, index) =>
              `${index + 1}. ${account.nama_guru} (kode: ${account.kode})`,
          )
          .join("\n");
        const answer = await dialog.open({
          title: "Pilih Akun Guru",
          message: `Nama ${nama} cocok dengan beberapa akun.\n${choices}`,
          input: "Nomor guru",
          confirmLabel: "Pilih Guru",
        });
        if (answer === null) return;
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || !matches[index]) {
          showToast(
            "Pilihan guru tidak valid; penugasan belum disimpan.",
            "warning",
          );
          return;
        }
        match = matches[index];
      }
      if (
        match &&
        teachersList.some(
          (teacher) =>
            teacher.username !== teacherUsername &&
            teacher.kodeGuru === match.kode,
        )
      ) {
        showToast(
          "Akun tersebut sudah dikaitkan dengan kode guru lain.",
          "warning",
        );
        return;
      }
      linkedCode = match?.kode;
    }
    const rows = [...new Set(classIds)].map((rombel) => ({
      kode: currentTeacher?.kodeKurikulum || "",
      kode_guru: linkedCode || teacherUsername,
      nama: nama.trim(),
      rombel,
      mapel_kode: mapel,
    }));
    if (
      teachersUnavailableRef.current ||
      editingTeachersRef.current !== currentTeachersRef.current
    ) {
      showToast("Bandingkan data terbaru sebelum menyimpan.", "warning");
      return;
    }
    try {
      const expectedIds = (currentTeacher?.assignments || [])
        .filter((item) => item.subjectKey === oldSubjectKey)
        .map((item) => item.id);
      await saveSubjectTeacherAssignments(
        schoolSettings.tahunAjaran,
        schoolSettings.semester,
        rows,
        linkedCode || teacherUsername,
        oldSubjectKey,
        expectedIds,
        nama,
        trimmedKode || null,
      );
      refreshTeachers();
      await rememberNewAccounts([]);
      setEditing(null);
      showToast("Penugasan guru berhasil diperbarui.", "success");
    } catch (error) {
      if (!markUncertain(error)) {
        if (
          error.status === 422 &&
          error.message ===
            "Penugasan telah berubah; muat ulang sebelum menyimpan."
        ) {
          setEditingConflict(true);
          refreshTeachers();
        }
        showToast(error.message || "Penugasan belum disimpan.", "warning");
      }
    }
  }

  async function importFile(event) {
    if (teachersUnavailableRef.current) return;
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    setImportFileName("");
    setImportRows([]);
    setImportSheets([]);
    setImportErrors([]);
    try {
      const result = readTeacherAssignmentWorkbook(
        XLSX,
        await file.arrayBuffer(),
      );
      const rows =
        result.sheets.find((sheet) => sheet.name === result.primary)?.rows ||
        [];
      setImportSheets([{ name: result.primary, rows }]);
      setImportFileName(file.name);
      setImportRows(rows);
      showToast(
        rows.length
          ? `Berhasil membaca ${rows.length} baris dari file Excel.`
          : "Lembar penugasan belum diisi.",
        "info",
      );
    } catch (error) {
      setImportErrors([
        {
          sheet: "Penugasan",
          message: error.message || "File Excel tidak dapat dibaca.",
        },
      ]);
      showToast(error.message || "File Excel tidak dapat dibaca.", "warning");
    }
  }

  async function handleApplyImport() {
    setImportErrors([]);
    if (!importRows.length) {
      showToast("Pilih file Excel terlebih dahulu.", "warning");
      return;
    }
    if (importValidation.assignmentCount > 1000) {
      await dialog.open({
        title: "Impor Tidak Dapat Dilanjutkan",
        message: `File berisi ${importValidation.assignmentCount} penugasan unik. Satu kiriman dibatasi maksimal 1.000 penugasan. Kurangi jumlah baris atau bagi file menjadi beberapa kiriman, lalu unggah kembali.`,
        confirmLabel: "Tutup",
      });
      return;
    }
    if (await saveRows(importValidation.rows)) {
      setImportFileName("");
      setImportRows([]);
      setImportSheets([]);
      setIsImportModalOpen(false);
    }
  }

  function resetImportState() {
    setImportSummary("");
    setImportErrors([]);
    setImportFileName("");
    setImportRows([]);
    setImportSheets([]);
  }

  function closeImportModal() {
    resetImportState();
    setIsImportModalOpen(false);
  }

  async function downloadTemplate() {
    if (teachersUnavailableRef.current) return;
    const result = await downloadTeacherAssignmentTemplate(
      { classes: allClasses, subjects: allMapel, schoolSettings },
      showToast,
    );
    if (result)
      recordBrowserActivity("unduh_template_guru").catch(() =>
        showToast(
          "Unduhan diproses, tetapi aktivitas Admin gagal dicatat.",
          "warning",
        ),
      );
    return result;
  }

  const availableSections = [
    ...new Set(
      allClasses
        .filter((c) => !levelFilter || c.tingkat === levelFilter)
        .map((c) => c.id.slice(1)),
    ),
  ];
  const subjectCatalog = readSubjectCatalog(serverSubjectCatalog);
  const importOptions = {
    classes: allClasses,
    resolveSubject: (value, codeOnly) =>
      findAssignmentSubject(allMapel, value, codeOnly),
  };
  const importValidation = validateTeacherImport(importRows, importOptions);
  const visibleImportIssues = [...importValidation.issues, ...importErrors];
  const allSheetMissingClasses = importValidation.missingClasses;
  const catalogByKey = new Map(
    subjectCatalog.map((subject) => [subject.id, subject]),
  );
  const activeSubjectKeys = new Set(allMapel.map((subject) => subject.key));
  const effectiveSubjectFilter = catalogByKey.has(subjectFilter)
    ? subjectFilter
    : "";

  const visible = filterTeacherRows(teachersList, {
    search,
    level: levelFilter,
    section: classFilter,
    subject: effectiveSubjectFilter,
  });

  const totalGuru = new Set(visible.map((r) => r.teacher.username)).size;
  const totalPenugasan = visible.reduce(
    (total, row) => total + row.matching.length,
    0,
  );
  const safePage = Math.min(
    currentPage,
    Math.max(1, Math.ceil(visible.length / pageSize)),
  );
  const startIndex = (safePage - 1) * pageSize;
  const pageRows = visible.slice(startIndex, startIndex + pageSize);
  const detailTeacher = teachersList.find(
    (teacher) => !teacher.isAdmin && teacher.username === detailTeacherCode,
  );

  async function inspectLatestAssignment() {
    const form = editingRef.current;
    if (!form || comparisonLoading || assignmentSaving) return;
    const scope = scopeRef.current;
    const formSnapshot = JSON.stringify(form);
    const list = currentTeachersRef.current;
    setComparisonLoading(true);
    try {
      const [teachers, periods] = await Promise.all([
        readTeachers(),
        readWaliPeriods(),
      ]);
      const period = periods.periode.find(
        (item) =>
          item.tahun_ajaran === schoolSettings.tahunAjaran &&
          item.semester ===
            String(schoolSettings.semester || "").toUpperCase() &&
          item.jenis === "STS",
      );
      const result = period
        ? await readSubjectTeacherAssignments(period.id)
        : { penugasan: [] };
      if (
        !mountedRef.current ||
        scopeRef.current !== scope ||
        JSON.stringify(editingRef.current) !== formSnapshot ||
        currentTeachersRef.current !== list
      ) {
        if (mountedRef.current)
          showToast(
            "Konteks atau isian berubah. Muat kembali data terbaru.",
            "warning",
          );
        return;
      }
      const original = editingBaselineRef.current;
      const latest = teachers.guru.find(
        (item) => item.id === original?.id && item.kode === original?.kodeGuru,
      );
      const teacher = latest
        ? {
            id: latest.id,
            username: latest.kode,
            kodeGuru: latest.kode,
            kodeKurikulum: latest.kode_kurikulum,
            nama: latest.nama,
            assignments: result.penugasan
              .filter((item) => item.guru_id === latest.id)
              .map((item) => ({
                id: item.id,
                classId: item.rombel,
                subjectKey: item.mapel_kode,
              })),
          }
        : null;
      setComparison({
        scope,
        form: formSnapshot,
        list,
        ...teacherAssignmentComparison(
          teacher,
          form.oldSubjectKey,
          form.classIds,
        ),
      });
    } catch (error) {
      if (mountedRef.current && scopeRef.current === scope)
        showToast(
          error.message || "Data terbaru belum dapat dimuat.",
          "warning",
        );
    } finally {
      if (mountedRef.current) setComparisonLoading(false);
    }
  }

  function acceptLatestAssignment() {
    if (
      teachersUnavailableRef.current ||
      !teacherComparisonCurrent(
        comparison,
        scopeRef.current,
        editingRef.current,
        currentTeachersRef.current,
      )
    ) {
      setComparison(null);
      showToast(
        "Konteks, isian, atau daftar berubah. Bandingkan kembali data terbaru.",
        "warning",
      );
      return;
    }
    editingBaselineRef.current = comparison.teacher;
    editingTeachersRef.current = currentTeachersRef.current;
    setEditing((previous) =>
      previous ? { ...previous, nama: comparison.teacher.nama } : previous,
    );
    setEditingConflict(false);
    setComparison(null);
  }

  function openEdit(teacher, subjectKey = "", keepDetailOpen = false) {
    setDeletingKey(null);
    if (!keepDetailOpen) setDetailTeacherCode(null);
    const selectedSubject =
      subjectKey ||
      (teacher.assignments || []).find((item) =>
        activeSubjectKeys.has(item.subjectKey),
      )?.subjectKey ||
      "";
    editingTeachersRef.current = teachersList;
    editingBaselineRef.current = teacher;
    setEditingConflict(false);
    setComparison(null);
    setEditing({
      teacherUsername: teacher.username,
      oldSubjectKey: selectedSubject,
      kode: teacher.kodeKurikulum || "",
      oldKode: teacher.kodeKurikulum || "",
      nama: teacher.nama,
      mapel: activeSubjectKeys.has(selectedSubject) ? selectedSubject : "",
      classIds: [
        ...new Set(
          (teacher.assignments || [])
            .filter(
              (assignment) =>
                assignment.subjectKey === selectedSubject &&
                allClasses.some((c) => c.id === assignment.classId),
            )
            .map((assignment) => assignment.classId),
        ),
      ],
    });
  }

  function changePage(page) {
    setCurrentPage(page);
    if (tableViewportRef.current) tableViewportRef.current.scrollTop = 0;
  }

  return (
    <div className="space-y-4">
      {teacherRecoveryError && (
        <p
          role="alert"
          className="module-panel border-rose-300 bg-rose-50 text-xs text-rose-800"
        >
          {teacherRecoveryError}
        </p>
      )}
      {pendingTeacher && (
        <div
          role="alert"
          className="module-panel space-y-2 border-amber-300 bg-amber-50 text-xs text-amber-900"
        >
          <p>
            Masih ada perubahan guru yang perlu diperiksa sebelum membuat
            perubahan baru.
          </p>
          <p>
            ID proses: <code>{pendingTeacher.key}</code>
          </p>
          {pendingTeacher.restricted && <p>Hak akses proses guru sudah berubah. Isi dan hasil tidak ditampilkan. Gunakan Tutup Proses Guru.</p>}
          {pendingTeacher.kind === "hapus-terpilih" && (
            <div className="max-h-48 overflow-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th>Kelas</th>
                    <th>Mapel</th>
                    <th>Status</th>
                    <th>Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingTeacher.items.map((item) => (
                    <tr key={item.key}>
                      <td>{item.classId}</td>
                      <td>{item.subjectKey}</td>
                      <td>
                        {item.status === "dihapus"
                          ? "Dihapus"
                          : item.status === "gagal"
                            ? "Tidak dihapus"
                            : "Belum pasti/diproses"}
                      </td>
                      <td>{item.error || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex gap-2">
            {!pendingTeacher.restricted && pendingTeacher.kind === "hapus-terpilih" &&
            pendingTeacher.next === pendingTeacher.items.length ? (
              <button
                type="button"
                disabled={recoveryBusy}
                onClick={() => recoverTeacher("finish")}
                className="module-control"
              >
                Selesai Penghapusan
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={recoveryBusy || pendingTeacher.restricted}
                  onClick={() => recoverTeacher(true)}
                  className="module-control"
                >
                  Periksa Hasil Guru
                </button>
                <button
                  type="button"
                  disabled={recoveryBusy || pendingTeacher.restricted}
                  onClick={() => recoverTeacher(false)}
                  className="module-control"
                >
                  Ulangi Perubahan Guru
                </button>
                <button
                  type="button"
                  disabled={recoveryBusy}
                  onClick={() => recoverTeacher("close")}
                  className="module-control"
                >
                  Tutup Proses Guru
                </button>
              </>
            )}
          </div>
        </div>
      )}{" "}
      {dialog.modal}
      {isSuperAdmin && waliPresenceError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800"
        >
          Status aktif Wali tidak dapat dimuat; status diperiksa kembali sebelum
          perubahan.
        </p>
      )}
      {assignmentUncertain && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
        >
          Hasil perubahan belum dapat dipastikan. Muat ulang halaman dan periksa
          data guru serta penugasan sebelum mengubah data lagi.
        </p>
      )}
      {!teachersLoaded && (
        <p
          role="status"
          className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700"
        >
          Memuat data guru dan penugasan. Tunggu sebelum mengubah data.
        </p>
      )}
      {/* Header */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          className="border-b-0 pb-0"
          label="Data Master"
          title="Penugasan Guru Mata Pelajaran"
          description="Kelola penugasan mata pelajaran di satu atau beberapa rombel. Tambahkan lewat formulir atau impor dari Excel."
        />
      </div>
      {/* Toolbar Filter & Action */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            aria-label="Kelas"
            className="module-control"
            value={levelFilter}
            onChange={(event) => {
              setLevelFilter(event.target.value);
              setClassFilter("");
              changePage(1);
            }}
          >
            <option value="">Kelas</option>
            {["7", "8", "9"].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>

          <select
            aria-label="Bagian"
            className="module-control"
            value={classFilter}
            onChange={(event) => {
              setClassFilter(event.target.value);
              changePage(1);
            }}
          >
            <option value="">Bagian</option>
            {availableSections.map((sec) => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter mata pelajaran"
            className="module-control min-w-0 max-w-full"
            value={effectiveSubjectFilter}
            onChange={(event) => {
              setSubjectFilter(event.target.value);
              changePage(1);
            }}
          >
            <option value="">Semua Mapel</option>
            {subjectCatalog.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {`${subject.code} · ${subject.name}${activeSubjectKeys.has(subject.id) ? "" : " (Nonaktif)"}`}
              </option>
            ))}
          </select>

          <ModuleSearch
            aria-label="Cari guru"
            placeholder="Cari nama atau kode guru..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              changePage(1);
            }}
          />
        </div>

        <div data-toolbar-group
          aria-label="Aksi penugasan guru"
          className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0"
        >
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="primary"
            type="button"
            disabled={
              teachersUnavailable ||
              bulkDeleting ||
              assignmentSaving ||
              assignmentUncertain
            } blockedReason={toolbarBlockedReason([[teachersUnavailable, "teachers"], [bulkDeleting, "busy"], [assignmentSaving, "busy"], [assignmentUncertain, "pending"]])}
            onClick={() => {
              setNewTeacher({ kode: "", nama: "" });
              setIsTeacherModalOpen(true);
            }}
            data-tooltip="Tambah Guru Mapel"
            aria-label="Tambah Guru Mapel"
          >
            <i aria-hidden="true" className="fa-solid fa-user-plus" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="primary"
            type="button"
            disabled={
              teachersUnavailable ||
              bulkDeleting ||
              assignmentSaving ||
              assignmentUncertain
            } blockedReason={toolbarBlockedReason([[teachersUnavailable, "teachers"], [bulkDeleting, "busy"], [assignmentSaving, "busy"], [assignmentUncertain, "pending"]])}
            onClick={() => {
              setForm(empty);
              setIsAddModalOpen(true);
            }}
            data-tooltip="Tambah Penugasan Guru"
            aria-label="Tambah Penugasan Guru"
          >
            <i aria-hidden="true" className="fa-solid fa-plus" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="info"
            type="button"
            disabled={
              teachersUnavailable ||
              bulkDeleting ||
              assignmentSaving ||
              assignmentUncertain
            } blockedReason={toolbarBlockedReason([[teachersUnavailable, "teachers"], [bulkDeleting, "busy"], [assignmentSaving, "busy"], [assignmentUncertain, "pending"]])}
            onClick={() => {
              resetImportState();
              setIsImportModalOpen(true);
            }}
            data-tooltip="Impor Penugasan Excel"
            aria-label="Impor Penugasan Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="info"
            type="button"
            disabled={
              teachersUnavailable ||
              bulkDeleting ||
              assignmentSaving ||
              assignmentUncertain ||
              !selectedTeachers.length
            } blockedReason={toolbarBlockedReason([[teachersUnavailable, "teachers"], [bulkDeleting, "busy"], [assignmentSaving, "busy"], [assignmentUncertain, "pending"], [!selectedTeachers.length, "selection"]])}
            onClick={() => {
              setSingleTeacherEditId(null);
              bulkEditBaseline.current = {
                teachers: teachersList,
                scope: scopeRef.current,
              };
              setBulkEditOpen(true);
            }}
            data-tooltip={
              selectedTeachers.length
                ? `Edit Terpilih (${selectedTeachers.length})`
                : "Edit Terpilih"
            }
            aria-label={`Edit Terpilih (${selectedTeachers.length})`}
          >
            <i aria-hidden="true" className="fa-solid fa-pen-to-square" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="success"
            type="button"
            disabled={teachersUnavailable || !visible.length} blockedReason={toolbarBlockedReason([[teachersUnavailable, "teachers"], [!visible.length, "empty"]])}
            onClick={() => {
              setExportCredentials(true);
              setExportOpen(true);
            }}
            data-tooltip="Unduh Excel"
            aria-label="Unduh Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="danger"
            type="button"
            disabled={
              teachersUnavailable ||
              bulkDeleting ||
              assignmentSaving ||
              assignmentUncertain ||
              !selectedTeachers.length
            } blockedReason={toolbarBlockedReason([[teachersUnavailable, "teachers"], [bulkDeleting, "busy"], [assignmentSaving, "busy"], [assignmentUncertain, "pending"], [!selectedTeachers.length, "selection"]])}
            onClick={() =>
              openDeleteChoice(
                teachersList.filter((teacher) =>
                  selectedTeachers.includes(teacher.id),
                ),
              )
            }
            data-tooltip={
              selectedTeachers.length
                ? `Hapus Terpilih (${selectedTeachers.length})`
                : "Hapus Terpilih"
            }
            aria-label={`Hapus Terpilih (${selectedTeachers.length})`}
          >
            <i aria-hidden="true" className="fa-solid fa-trash" />
          </ToolbarAction>
        </div>
      </div>
      {/* Tabel Penugasan */}
      {teachersError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
        >
          Data guru gagal dimuat: {teachersError}
        </p>
      )}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-chalkboard-user text-brand-400"></i>
            <span>
              Daftar Penugasan Guru Mapel ({totalPenugasan} penugasan dari{" "}
              {totalGuru} guru)
            </span>
          </div>
          <span className="text-slate-400 text-[11px] font-mono">
            *Gunakan tombol + atau impor pada toolbar di atas
          </span>
        </div>

        <div
          ref={tableViewportRef}
          className="overflow-x-auto custom-scrollbar max-h-[560px]"
        >
          <table className="module-table-compact w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold sticky top-0 z-10 border-b border-slate-300">
              <tr>
                <th className="w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua guru di halaman"
                    checked={
                      pageRows.length > 0 &&
                      pageRows.every(({ teacher }) =>
                        selectedTeachers.includes(teacher.id),
                      )
                    }
                    onChange={() =>
                      setSelectedTeachers((previous) =>
                        pageRows.every(({ teacher }) =>
                          previous.includes(teacher.id),
                        )
                          ? previous.filter(
                              (id) =>
                                !pageRows.some(
                                  ({ teacher }) => teacher.id === id,
                                ),
                            )
                          : [
                              ...new Set([
                                ...previous,
                                ...pageRows.map(({ teacher }) => teacher.id),
                              ]),
                            ],
                      )
                    }
                  />
                </th>
                <th className="text-center w-10">No</th>
                <th className="w-24">KODE</th>
                <th>NAMA GURU</th>
                <th>Username</th>
                <th>Password</th>
                <th className="text-center">PENUGASAN</th>
                <th className="text-center w-28">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan="8"
                    className="py-8 px-4 align-middle text-slate-400"
                  >
                    <div className="flex items-center justify-center gap-2.5 text-center">
                      <i
                        aria-hidden="true"
                        className="fa-solid fa-inbox text-xl leading-none"
                      />
                      <span>
                        {!teachersLoaded
                          ? "Memuat data guru..."
                          : teachersError
                            ? "Data guru belum tersedia."
                            : "Tidak ada guru yang sesuai dengan filter."}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                pageRows.map(({ teacher, matching }, idx) => (
                  <tr
                    key={teacher.username}
                    className="hover:bg-brand-50/40 transition text-slate-700"
                  >
                    <td className="text-center">
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${teacher.nama}`}
                        checked={selectedTeachers.includes(teacher.id)}
                        onChange={() =>
                          setSelectedTeachers((previous) =>
                            previous.includes(teacher.id)
                              ? previous.filter((id) => id !== teacher.id)
                              : [...previous, teacher.id],
                          )
                        }
                      />
                    </td>
                    <td className="text-center font-mono font-semibold text-slate-500">
                      {startIndex + idx + 1}
                    </td>
                    <td className="font-mono text-[11px] text-slate-500">
                      {teacher.kodeKurikulum || "—"}
                    </td>
                    <td className="font-bold text-slate-800">
                      <div className="flex items-center gap-1.5">
                        <i className="fa-solid fa-chalkboard-user text-slate-400 text-xs" />
                        <span>{teacher.nama}</span>
                      </div>
                    </td>
                    <TeacherAccountCells
                      account={teacherAccountForAssignment(
                        teacher,
                        accounts,
                        teachersList,
                      )}
                      status={accountStatus}
                    />
                    <td className="text-center text-slate-600">
                      {matching.length} penugasan
                      {levelFilter || classFilter || effectiveSubjectFilter
                        ? " sesuai filter"
                        : ""}
                    </td>
                    <td className="text-center">
                      <div className="flex justify-center gap-1">
                        <button
                          data-module-action
                          data-action-tone="info"
                          type="button"
                          onClick={() => {
                            setDeletingKey(null);
                            setSelectedDetailKeys([]);
                            setDetailTeacherCode(teacher.username);
                          }}
                          data-tooltip="Detail Penugasan"
                          aria-label={`Detail penugasan ${teacher.nama}`}
                        >
                          <i aria-hidden="true" className="fa-solid fa-list" />
                        </button>
                        <button
                          data-module-action
                          data-action-tone="info"
                          type="button"
                          disabled={
                            teachersUnavailable ||
                            bulkDeleting ||
                            assignmentSaving ||
                            assignmentUncertain
                          }
                          onClick={() => openEdit(teacher)}
                          data-tooltip="Edit Penugasan"
                          aria-label={`Edit penugasan ${teacher.nama}`}
                        >
                          <i aria-hidden="true" className="fa-solid fa-pen" />
                        </button>
                        <button
                          data-module-action
                          data-action-tone="danger"
                          type="button"
                          disabled={
                            teachersUnavailable ||
                            bulkDeleting ||
                            assignmentSaving ||
                            assignmentUncertain
                          }
                          onClick={() => openDeleteChoice([teacher])}
                          data-tooltip="Hapus"
                          aria-label={`Hapus ${teacher.nama}`}
                        >
                          <i aria-hidden="true" className="fa-solid fa-trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <ModulePagination
          totalItems={visible.length}
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(size);
            changePage(1);
          }}
          currentPage={safePage}
          onPageChange={changePage}
          itemLabel="guru"
        />
      </div>
      {/* Detail menampilkan semua penugasan, termasuk yang tersembunyi filter tabel. */}
      {deleteChoice && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-teacher-choice"
            className="module-panel w-full max-w-lg space-y-4 text-xs"
            onSubmit={async (event) => {
              event.preventDefault();
              const choice = deleteChoice;
              const note = deleteNote.trim();
              if (deleteMode === "account" && (!note || [...note].length > 1000)) { showToast("Isi catatan penghapusan akun guru, maksimal 1.000 karakter.", "warning"); return; }
              if (
                choice.teachers !== currentTeachersRef.current ||
                choice.scope !== scopeRef.current
              ) {
                setDeleteChoice(null);
                showToast(
                  "Data guru atau periode berubah. Periksa kembali sebelum menghapus.",
                  "warning",
                );
                return;
              }
              setDeleteChoice(null);
              if (deleteMode === "assignments")
                await deleteAssignmentBatch(
                  choice.targets.flatMap(
                    (teacher) => teacher.assignments || [],
                  ),
                  null,
                  true,
                );
              else if (
                await confirmPresence([
                  ...choice.targets
                    .flatMap((teacher) => teacher.assignments || [])
                    .map((item) => item.classId),
                  ...allClasses
                    .filter((item) =>
                      choice.targets.some(
                        (teacher) => item.waliKode === teacher.kodeGuru,
                      ),
                    )
                    .map((item) => item.id),
                ])
              ) {
                if (
                  choice.teachers !== currentTeachersRef.current ||
                  choice.scope !== scopeRef.current
                ) {
                  showToast(
                    "Data guru atau periode berubah. Periksa kembali sebelum menghapus.",
                    "warning",
                  );
                  return;
                }
                if (choice.targets.length === 1)
                  await handleDeleteTeacher(choice.targets[0], true, true, note);
                else await deleteSelectedTeachers(choice.targets, true, note);
              }
            }}
          >
            <h2
              id="delete-teacher-choice"
              className="text-base font-black text-slate-800"
            >
              Hapus{" "}
              {deleteChoice.targets.length === 1
                ? deleteChoice.targets[0].nama
                : `${deleteChoice.targets.length} Guru Terpilih`}
            </h2>
            <p className="text-slate-600">Pilih data yang akan dihapus.</p>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3">
              <input
                type="radio"
                name="delete-mode"
                value="assignments"
                checked={deleteMode === "assignments"}
                onChange={() => setDeleteMode("assignments")}
                className="mt-0.5"
              />
              <span>
                <strong className="block text-slate-800">
                  Hapus penugasan saja
                </strong>
                <span className="mt-1 block leading-relaxed text-slate-500">
                  Akhiri{" "}
                  {deleteChoice.targets.reduce(
                    (total, teacher) =>
                      total + (teacher.assignments?.length || 0),
                    0,
                  )}{" "}
                  penugasan mapel pada {schoolSettings.tahunAjaran} semester{" "}
                  {schoolSettings.semester}, termasuk yang tersembunyi filter.
                  Guru, akun, tugas wali dan riwayat nilai tetap disimpan.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3">
              <input
                type="radio"
                name="delete-mode"
                value="account"
                checked={deleteMode === "account"}
                onChange={() => setDeleteMode("account")}
                className="mt-0.5"
              />
              <span>
                <strong className="block text-rose-800">
                  Nonaktifkan akun dan akhiri penugasannya
                </strong>
                <span className="mt-1 block leading-relaxed text-rose-700">
                  Akses login dicabut dan penugasan mapel aktif diakhiri.
                  Identitas guru, nilai, arsip, pengaturan raport dan riwayat
                  penggabungan tetap dipertahankan. Guru tidak dapat login lagi
                  dan tidak muncul pada daftar guru aktif.
                </span>
              </span>
            </label>
            {deleteMode === "account" && <label className="block space-y-1 font-semibold text-slate-700">
              <span>Catatan penghapusan akun <span className="text-rose-600">*</span></span>
              <textarea required rows={3} maxLength={1000} value={deleteNote} onChange={event => setDeleteNote(event.target.value)}
                className="module-control h-auto min-h-24 w-full py-2" placeholder="Contoh: Guru sudah tidak mengajar mulai semester ini." />
              <span className="block text-[11px] font-normal text-slate-500">Ditampilkan di Guru Nonaktif.{deleteChoice.targets.length > 1 ? ' Catatan yang sama berlaku untuk seluruh guru terpilih.' : ''}</span>
            </label>}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                className="module-control"
                onClick={() => setDeleteChoice(null)}
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={
                  teachersUnavailable ||
                  assignmentSaving ||
                  bulkDeleting ||
                  assignmentUncertain ||
                  (deleteMode === "assignments" &&
                    !deleteChoice.targets.some(
                      (teacher) => teacher.assignments?.length,
                    ))
                }
                className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleteMode === "assignments"
                  ? "Hapus Penugasan"
                  : "Nonaktifkan Akun"}
              </button>
            </div>
          </form>
        </div>
      )}
      {bulkEditOpen && (
        <BulkTeacherEditModal
          title={
            singleTeacherEditId === null
              ? "Edit Guru Terpilih"
              : "Edit Data Guru"
          }
          teachers={teachersList.filter((teacher) =>
            singleTeacherEditId === null
              ? selectedTeachers.includes(teacher.id)
              : teacher.id === singleTeacherEditId,
          )}
          classes={allClasses}
          subjects={allMapel}
          catalog={subjectCatalog}
          busy={assignmentSaving}
          uncertain={assignmentUncertain}
          catalogBlocked={catalogBlocked}
          onSave={saveBulkTeacherEdits}
          onClose={() => setBulkEditOpen(false)}
        />
      )}
      {exportOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-guru-title"
            className="module-panel w-full max-w-md space-y-4 text-xs"
          >
            <h2 id="export-guru-title" className="text-base font-black">
              Unduh Data Guru
            </h2>
            <p>
              {selectedTeachers.length
                ? `${selectedTeachers.length} guru terpilih akan diunduh.`
                : "Semua guru sesuai filter akan diunduh."}
            </p>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={exportCredentials}
                disabled={exporting}
                onChange={(event) => setExportCredentials(event.target.checked)}
              />{" "}
              Sertakan username dan password
            </label>
            <div className="flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                className="module-control"
                onClick={() => setExportOpen(false)}
                disabled={exporting}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={teachersUnavailable || exporting}
                className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
                onClick={exportTeachers}
              >
                {exporting ? "Menyiapkan Excel..." : "Unduh Excel"}
              </button>
            </div>
          </section>
        </div>
      )}
      {detailTeacher &&
        (() => {
          const detailAssignments = detailTeacher.assignments || [];
          const allDetailKeys = detailAssignments.map(
            ({ classId, subjectKey }) =>
              [detailTeacher.username, classId, subjectKey].join(":"),
          );
          const isAllDetailSelected =
            allDetailKeys.length > 0 &&
            allDetailKeys.every((key) => selectedDetailKeys.includes(key));
          const selectedCount = allDetailKeys.filter((key) =>
            selectedDetailKeys.includes(key),
          ).length;

          const toggleAllDetail = () => {
            setSelectedDetailKeys(isAllDetailSelected ? [] : allDetailKeys);
          };

          const toggleDetailRow = (rowKey) => {
            setSelectedDetailKeys((prev) =>
              prev.includes(rowKey)
                ? prev.filter((key) => key !== rowKey)
                : [...prev, rowKey],
            );
          };

          const toggleSubjectGroup = (groupKeys) => {
            const allGroupSelected =
              groupKeys.length > 0 &&
              groupKeys.every((key) => selectedDetailKeys.includes(key));
            setSelectedDetailKeys((prev) =>
              allGroupSelected
                ? prev.filter((key) => !groupKeys.includes(key))
                : [...new Set([...prev, ...groupKeys])],
            );
          };

          const subjectGroups = [];
          const groupMap = new Map();
          detailAssignments.forEach(({ classId, subjectKey }) => {
            if (!groupMap.has(subjectKey)) {
              const group = {
                subjectKey,
                subjectName: catalogByKey.get(subjectKey)?.name || subjectKey,
                isActive: activeSubjectKeys.has(subjectKey),
                items: [],
              };
              groupMap.set(subjectKey, group);
              subjectGroups.push(group);
            }
            groupMap.get(subjectKey).items.push({
              classId,
              subjectKey,
              rowKey: [detailTeacher.username, classId, subjectKey].join(":"),
            });
          });

          return (
            <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="detail-guru-heading"
                className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl ${subjectGroups.length > 1 ? "max-w-3xl" : "max-w-xl"}`}
              >
                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 p-4 pb-3 sm:px-5 sm:pt-5">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-brand-600">
                      Detail Penugasan
                    </p>
                    <h2
                      id="detail-guru-heading"
                      className="mt-0.5 text-base font-black text-slate-800"
                    >
                      {detailTeacher.nama}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Kode: {detailTeacher.kodeKurikulum || "—"} · Semua kelas
                      dan mata pelajaran
                    </p>
                  </div>
                  <button
                    data-module-action
                    data-action-variant="soft"
                    data-action-tone="neutral"
                    type="button"
                    onClick={() => {
                      setDetailTeacherCode(null);
                      setDeletingKey(null);
                      setSelectedDetailKeys([]);
                    }}
                    data-tooltip="Tutup Detail"
                    aria-label="Tutup Detail"
                  >
                    <i aria-hidden="true" className="fa-solid fa-xmark" />
                  </button>
                </div>
                {assignmentUncertain && (
                  <p
                    role="alert"
                    className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                  >
                    Hasil penghapusan belum pasti. Tutup detail, muat ulang
                    halaman dan periksa penugasan sebelum mencoba lagi.
                  </p>
                )}
                {catalogBlocked && (
                  <p
                    role="alert"
                    className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                  >
                    Katalog mata pelajaran belum pasti. Detail tetap dapat
                    dilihat; perubahan penugasan ditahan.
                  </p>
                )}
                <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400/80">
                  {!subjectGroups.length ? (
                    <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-400">
                      Belum ada penugasan.
                    </div>
                  ) : (
                    <div
                      className={`grid grid-cols-1 items-start gap-3 ${subjectGroups.length > 1 ? "md:grid-cols-2" : ""}`}
                    >
                      {subjectGroups.map((group) => {
                        const groupKeys = group.items.map(
                          (item) => item.rowKey,
                        );
                        const groupSelectedKeys = groupKeys.filter((key) =>
                          selectedDetailKeys.includes(key),
                        );
                        const groupSelectedCount = groupSelectedKeys.length;
                        const isGroupSelected =
                          groupKeys.length > 0 &&
                          groupSelectedCount === groupKeys.length;
                        const colCount =
                          group.items.length > 8
                            ? 3
                            : group.items.length > 4
                              ? 2
                              : 1;
                        const chunkSize = Math.ceil(
                          group.items.length / colCount,
                        );
                        const chunks = Array.from(
                          { length: colCount },
                          (_, colIdx) =>
                            group.items.slice(
                              colIdx * chunkSize,
                              (colIdx + 1) * chunkSize,
                            ),
                        ).filter((chunk) => chunk.length > 0);

                        return (
                          <div
                            key={group.subjectKey}
                            className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-semibold text-slate-500">
                                  Mapel:
                                </span>
                                <span className="font-bold text-slate-800">
                                  {group.subjectName}
                                </span>
                                {!group.isActive && (
                                  <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                    Nonaktif
                                  </span>
                                )}
                                <span className="rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                                  {group.items.length} kelas
                                </span>
                              </div>
                            </div>

                            <div
                              className={`grid grid-cols-1 gap-1.5 p-2 ${colCount === 3 ? "sm:grid-cols-3" : colCount === 2 ? "sm:grid-cols-2" : ""}`}
                            >
                              {chunks.map((chunk, chunkIdx) => {
                                const chunkKeys = chunk.map(
                                  (item) => item.rowKey,
                                );
                                const isChunkSelected =
                                  chunkKeys.length > 0 &&
                                  chunkKeys.every((key) =>
                                    selectedDetailKeys.includes(key),
                                  );
                                return (
                                  <div
                                    key={chunkIdx}
                                    className="overflow-x-auto rounded-lg border border-slate-200"
                                  >
                                    <table className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
                                      <thead className="bg-slate-100 text-[11px] font-bold">
                                        <tr>
                                          <th
                                            scope="col"
                                            className="w-10 text-center"
                                          >
                                            No
                                          </th>
                                          <th scope="col">Kelas</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-200">
                                        {chunk.map(
                                          (
                                            { classId, subjectKey, rowKey },
                                            itemIdx,
                                          ) => {
                                            const rowNumber =
                                              chunkIdx * chunkSize +
                                              itemIdx +
                                              1;
                                            const isChecked =
                                              selectedDetailKeys.includes(
                                                rowKey,
                                              );
                                            return (
                                              <tr
                                                key={rowKey}
                                                className="hover:bg-slate-50"
                                              >
                                                <td className="text-center font-mono text-slate-500">
                                                  {rowNumber}
                                                </td>
                                                <td className="font-bold text-brand-700">
                                                  {classId}
                                                  {isSuperAdmin &&
                                                    waliPresence.includes(
                                                      classId,
                                                    ) && (
                                                      <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-emerald-800">
                                                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                                        online
                                                      </span>
                                                    )}
                                                </td>
                                              </tr>
                                            );
                                          },
                                        )}
                                      </tbody>
                                    </table>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTeacherCode(null);
                      setDeletingKey(null);
                      setSelectedDetailKeys([]);
                    }}
                    className="module-control"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      {isTeacherModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-teacher-title"
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-brand-600">
                  Data Guru
                </p>
                <h2
                  id="add-teacher-title"
                  className="text-base font-black text-slate-800"
                >
                  Tambah Guru Mapel
                </h2>
              </div>
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                onClick={() => setIsTeacherModalOpen(false)}
                disabled={savingTeacher}
                aria-label="Tutup"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>
            <form className="space-y-3" onSubmit={handleAddTeacher}>
              {uncertainNotice}
              <label className="block space-y-1 text-xs font-bold text-slate-600">
                <span>Nama Lengkap Guru</span>
                <input
                  required
                  maxLength={160}
                  className="module-control w-full"
                  placeholder="Nama lengkap beserta gelar"
                  value={newTeacher.nama}
                  onChange={(event) =>
                    setNewTeacher({ ...newTeacher, nama: event.target.value })
                  }
                />
              </label>
              <label className="block space-y-1 text-xs font-bold text-slate-600">
                <span>Kode Guru</span>
                <input
                  required
                  inputMode="numeric"
                  pattern="[0-9]{1,16}"
                  maxLength={16}
                  className="module-control w-full"
                  placeholder="Contoh: 35"
                  value={newTeacher.kode}
                  onChange={(event) =>
                    setNewTeacher({ ...newTeacher, kode: event.target.value })
                  }
                />
              </label>
              <p className="text-xs text-slate-500">
                Jika guru sudah tercatat sebagai wali kelas, akun yang sama akan
                digunakan.
              </p>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  className="module-control"
                  disabled={savingTeacher}
                  onClick={() => setIsTeacherModalOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    teachersUnavailable || savingTeacher || assignmentUncertain
                  }
                  className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {savingTeacher ? "Menyimpan..." : "Simpan Guru"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Edit Penugasan Guru */}
      {editing && (
        <div className="fixed inset-0 z-[60] !mt-0 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Penugasan Guru Mapel"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 p-5 pb-3 sm:px-6 sm:pt-6">
              <ModuleHeading
                compact
                label="Edit Data"
                title={`Edit Penugasan (${editing.nama})`}
                description={
                  (editingBaselineRef.current?.assignments || []).length
                    ? "Perbarui data guru dan rombel untuk mapel yang dibuka."
                    : "Lengkapi nama dan kode guru, lalu simpan. Tambahkan penugasan melalui Tambah Penugasan Guru."
                }
              />
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                onClick={() => setEditing(null)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={handleUpdateAssignment}
            >
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 sm:px-6">
                {uncertainNotice}
                {editingStale && (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
                  >
                    Daftar guru atau penugasan berubah. Bandingkan data terbaru
                    dengan pilihan Anda sebelum menyimpan.{" "}
                    <button
                      type="button"
                      className="font-bold underline"
                      disabled={
                        comparisonLoading ||
                        assignmentSaving ||
                        teachersUnavailable
                      }
                      onClick={inspectLatestAssignment}
                    >
                      {comparisonLoading || !teachersLoaded
                        ? "Memuat..."
                        : "Lihat Data Terbaru"}
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_120px] gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">
                      Nama Lengkap Guru
                    </label>
                    <input
                      required
                      maxLength={160}
                      aria-label="Nama guru"
                      className="module-control w-full"
                      placeholder="Nama lengkap guru"
                      value={editing.nama}
                      onChange={(event) =>
                        setEditing({ ...editing, nama: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">
                      Kode Guru
                    </label>
                    <input
                      inputMode="numeric"
                      pattern="[0-9]{1,16}"
                      maxLength={16}
                      aria-label="Kode guru"
                      className="module-control w-full"
                      placeholder="Kode"
                      value={editing.kode ?? ""}
                      onChange={(event) =>
                        setEditing({ ...editing, kode: event.target.value })
                      }
                    />
                  </div>
                </div>

                {(editingBaselineRef.current?.assignments || []).length > 0 && (
                  <TeacherAssignmentFields
                    classes={allClasses}
                    subjects={allMapel.filter(
                      (subject) =>
                        subject.key === editing.mapel ||
                        (editingBaselineRef.current?.assignments || []).some(
                          (item) => item.subjectKey === subject.key,
                        ),
                    )}
                    value={editing}
                    onChange={(next) => {
                      if (next.mapel !== editing.mapel) {
                        const teacher = editingBaselineRef.current;
                        setEditing({
                          ...next,
                          oldSubjectKey: next.mapel,
                          classIds: [
                            ...new Set(
                              (teacher?.assignments || [])
                                .filter(
                                  (item) =>
                                    item.subjectKey === next.mapel &&
                                    allClasses.some(
                                      (cls) => cls.id === item.classId,
                                    ),
                                )
                                .map((item) => item.classId),
                            ),
                          ],
                        });
                      } else setEditing(next);
                    }}
                  />
                )}
                {editing.oldSubjectKey &&
                  !activeSubjectKeys.has(editing.oldSubjectKey) && (
                    <p className="text-xs text-slate-600">
                      Mapel penugasan ini nonaktif. Pilih mapel aktif untuk
                      menyimpan perubahan.
                    </p>
                  )}
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    teachersUnavailable ||
                    editingStale ||
                    assignmentSaving ||
                    assignmentUncertain ||
                    ((editingBaselineRef.current?.assignments || []).length >
                      0 &&
                      !activeSubjectKeys.has(editing.mapel))
                  }
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {comparison && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/80 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="teacher-comparison-title"
            className="module-panel w-full max-w-2xl space-y-3 text-xs"
          >
            <h2 id="teacher-comparison-title" className="text-base font-black">
              Bandingkan Penugasan Guru
            </h2>
            {comparison.teacher ? (
              <>
                <p>
                  Guru terbaru: <strong>{comparison.teacher.nama}</strong>
                </p>
                <p>
                  Penugasan terbaru untuk mapel yang diedit:{" "}
                  <strong>
                    {comparison.latestClasses.join(", ") || "Belum ada"}
                  </strong>
                </p>
                <p>
                  Pilihan Anda:{" "}
                  <strong>
                    {comparison.chosenClasses.join(", ") || "Belum ada"}
                  </strong>
                </p>
                <p className="text-slate-600">
                  {comparison.latestClasses.length
                    ? "Periksa pilihan Anda. Perubahan baru setelah pemeriksaan tetap akan diperiksa server saat disimpan."
                    : "Penugasan mapel asal sudah dihapus. Tutup formulir dan gunakan Tambah Penugasan jika perlu membuat penugasan baru."}
                </p>
              </>
            ) : (
              <p role="alert">
                Guru tidak lagi tersedia. Tutup formulir dan periksa daftar
                guru.
              </p>
            )}
            <div className="flex justify-end gap-2 border-t pt-3">
              <button
                type="button"
                className="module-control"
                onClick={() => setComparison(null)}
              >
                Kembali
              </button>
              <button
                type="button"
                className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
                disabled={
                  !comparison.teacher ||
                  !comparison.latestClasses.length ||
                  teachersUnavailable
                }
                onClick={acceptLatestAssignment}
              >
                Gunakan Data Terbaru
              </button>
            </div>
          </section>
        </div>
      )}
      {/* Modal Tambah Penugasan Guru */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Edit Penugasan Guru Mapel"
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 p-5 pb-3 sm:px-6 sm:pt-6">
              <ModuleHeading
                compact
                label="Penugasan Baru"
                title="Tambah Penugasan Guru Mapel"
              />
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={async (event) => {
                event.preventDefault();
                const rows = form.classIds.map((kelas) => ({
                  kode: form.kode,
                  nama: form.nama,
                  kelas,
                  mapel: form.mapel,
                }));
                if (await saveRows(rows)) setIsAddModalOpen(false);
              }}
            >
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 sm:px-6">
                {uncertainNotice}
                <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_120px] gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">
                      Nama Lengkap Guru
                    </label>
                    <select
                      required
                      aria-label="Nama guru"
                      className="module-control w-full"
                      value={form.guruId}
                      onChange={(event) => {
                        const teacher = teachersList.find(
                          (item) => String(item.id) === event.target.value,
                        );
                        setForm({
                          ...form,
                          kode: teacher?.kodeKurikulum || "",
                          nama: teacher?.nama || "",
                          guruId: teacher ? String(teacher.id) : "",
                          classIds: (teacher?.assignments || [])
                            .filter(
                              (item) =>
                                item.subjectKey === form.mapel &&
                                allClasses.some(
                                  (cls) => cls.id === item.classId,
                                ),
                            )
                            .map((item) => item.classId),
                        });
                      }}
                    >
                      <option value="">Pilih guru</option>
                      {teachersList.map((item) => (
                        <option
                          key={item.id}
                          value={String(item.id)}
                          disabled={!item.kodeKurikulum}
                        >
                          {item.nama}
                          {item.kodeKurikulum
                            ? ` (${item.kodeKurikulum})`
                            : " — belum memiliki kode"}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 block">
                      Kode Guru
                    </label>
                    <select
                      required
                      aria-label="Kode guru"
                      className="module-control w-full"
                      value={form.kode}
                      onChange={(event) => {
                        const teacher = teachersList.find(
                          (item) => item.kodeKurikulum === event.target.value,
                        );
                        setForm({
                          ...form,
                          kode: teacher?.kodeKurikulum || "",
                          nama: teacher?.nama || "",
                          guruId: teacher ? String(teacher.id) : "",
                          classIds: (teacher?.assignments || [])
                            .filter(
                              (item) =>
                                item.subjectKey === form.mapel &&
                                allClasses.some(
                                  (cls) => cls.id === item.classId,
                                ),
                            )
                            .map((item) => item.classId),
                        });
                      }}
                    >
                      <option value="">Kode guru</option>
                      {teachersList
                        .filter((item) => item.kodeKurikulum)
                        .sort(
                          (a, b) =>
                            Number(a.kodeKurikulum) - Number(b.kodeKurikulum),
                        )
                        .map((item) => (
                          <option key={item.id} value={item.kodeKurikulum}>
                            {item.kodeKurikulum}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>
                {teachersList.some((item) => !item.kodeKurikulum) && (
                  <p className="text-xs text-slate-500">
                    Guru yang belum memiliki kode kurikulum belum dapat dipilih.
                  </p>
                )}

                <TeacherAssignmentFields
                  classes={allClasses}
                  subjects={allMapel}
                  value={form}
                  lockedClassIds={(
                    teachersList.find((item) => String(item.id) === form.guruId)
                      ?.assignments || []
                  )
                    .filter((item) => item.subjectKey === form.mapel)
                    .map((item) => item.classId)}
                  onChange={(next) => {
                    if (next.mapel !== form.mapel) {
                      const teacher = teachersList.find(
                        (item) => String(item.id) === form.guruId,
                      );
                      setForm({
                        ...next,
                        classIds: (teacher?.assignments || [])
                          .filter(
                            (item) =>
                              item.subjectKey === next.mapel &&
                              allClasses.some((cls) => cls.id === item.classId),
                          )
                          .map((item) => item.classId),
                      });
                    } else setForm(next);
                  }}
                />
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    teachersUnavailable ||
                    assignmentSaving ||
                    assignmentUncertain
                  }
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>Simpan Penugasan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal Import Excel Penugasan Guru */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Impor Penugasan Guru Mapel"
            className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 p-5 pb-3 sm:px-6 sm:pt-6">
              <ModuleHeading
                compact
                label="Impor Excel"
                title="Impor Penugasan Guru Mapel"
              />
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                onClick={closeImportModal}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
              {uncertainNotice}
              {importSheets.length > 0 && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="border-slate-200 font-semibold">
                    {importValidation.teacherCount} guru ·{" "}
                    {importValidation.assignmentCount} penugasan
                    {importValidation.duplicateRows
                      ? ` · ${importValidation.duplicateRows} baris identik dihitung sekali`
                      : ""}
                  </p>
                  {allClasses.length > 0 &&
                    allSheetMissingClasses.length > 0 && (
                      <div
                        role="alert"
                        className="space-y-1 rounded-lg bg-rose-50 p-2 font-semibold text-rose-800"
                      >
                        <p>
                          Kelas pada file yang belum ada di master:{" "}
                          {allSheetMissingClasses.join(", ")}. Tambahkan melalui
                          Kelas &amp; Tahun Ajaran, lalu periksa ulang. Kelas
                          tidak dibuat otomatis.
                        </p>
                        <a
                          href="/master-kelas"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block underline"
                        >
                          Buka Master Kelas di tab baru
                        </a>
                      </div>
                    )}
                </div>
              )}
              {importSummary && (
                <p
                  role="status"
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700"
                >
                  {importSummary}
                </p>
              )}
              {visibleImportIssues.length > 0 && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
                >
                  <p className="font-bold">
                    Hasil pemeriksaan: {visibleImportIssues.length} masalah
                    perlu diperbaiki
                  </p>
                  <ul className="max-h-60 space-y-2 overflow-y-auto">
                    {visibleImportIssues.map((issue, index) => (
                      <li key={index} className="border-b border-rose-100 pb-2">
                        <strong>
                          {issue.sheet}
                          {issue.row ? ` · Baris ${issue.row}` : ""}
                          {issue.code ? ` · Kode ${issue.code}` : ""}
                        </strong>
                        {issue.name && (
                          <p>
                            {issue.name} · Kelas {issue.classId || "—"} · Mapel{" "}
                            {issue.subject || "—"}
                          </p>
                        )}
                        {issue.registeredName && (
                          <p>Nama terdaftar: {issue.registeredName}</p>
                        )}
                        <p>{issue.message}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="module-upload">
                <input
                  type="file"
                  id="guru-mapel-excel-input"
                  aria-label="Impor Penugasan Guru Excel"
                  accept=".xlsx,.xls"
                  disabled={teachersUnavailable}
                  onChange={importFile}
                  className="sr-only"
                />
                <label
                  htmlFor="guru-mapel-excel-input"
                  className="cursor-pointer space-y-2 block"
                >
                  <div className="module-upload-icon">
                    <i className="fa-solid fa-file-arrow-up"></i>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-slate-800">
                      {importFileName
                        ? `${importFileName} (${importRows.length} baris)`
                        : "Pilih file Excel penugasan guru (.xlsx)"}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Kode Guru, Nama Guru, Kelas, Bagian, dan Kode Mapel
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <span className="text-slate-500">
                  Pilih kelas dan bagian secara terpisah, lalu pilih kode mapel
                  aktif.
                </span>
                <button
                  data-module-action
                  data-action-variant="soft"
                  data-action-tone="success"
                  type="button"
                  disabled={teachersUnavailable}
                  onClick={downloadTemplate}
                  data-tooltip="Unduh Template Excel"
                  aria-label="Unduh Template Excel"
                >
                  <i
                    aria-hidden="true"
                    className="fa-solid fa-file-arrow-down"
                  />
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 sm:px-6">
              <button
                type="button"
                onClick={closeImportModal}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  teachersUnavailable ||
                  assignmentSaving ||
                  assignmentUncertain ||
                  !importRows.length
                }
                onClick={handleApplyImport}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
                <span>Impor Penugasan</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
