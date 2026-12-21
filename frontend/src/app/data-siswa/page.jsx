"use client";

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import ModuleHeading from "@/components/common/ModuleHeading";
import StudentAddMenu from "@/components/students/StudentAddMenu";
import StudentCleanupModal from "@/components/students/StudentCleanupModal";
import StudentProgressionModal from "@/components/students/StudentProgressionModal";
import ModuleSearch from "@/components/common/ModuleSearch";
import ModulePagination from "@/components/common/ModulePagination";
import ImportStudentBiodataModal from "@/components/import/ImportStudentBiodataModal";
import ImportStudentsModal from "@/components/import/ImportStudentsModal";
import BulkStudentEditModal from "@/components/students/BulkStudentEditModal";
import StudentEditChanges from "@/components/students/StudentEditChanges";
import { syncStudentDraft } from "@/lib/studentLiveEdit.mjs";
import { watchStudentUpdates } from "@/lib/studentLiveUpdates.mjs";
import StudentDetails, {
  printStudentBiodata,
} from "@/components/students/StudentDetails";
import { downloadStudents } from "@/lib/studentExport";
import useAppDialog from "@/components/common/useAppDialog";
import React, { useEffect, useRef, useState } from "react";
import { useApp } from "@/context/AppContext";
import { trackMutation } from "@/lib/pendingMutations.mjs";
import {
  formatStudentBirth,
  STUDENT_BIODATA_FIELDS,
} from "@/lib/studentBiodata";
import { studentEditExpectation } from "@/lib/studentEditExpectation.mjs";
import {
  readWaliPeriods,
  readWaliClasses,
  readStudentUpdates,
  readWaliPresence,
  recordBrowserActivity,
} from "@/lib/authApi";
import {
  startStudentOperation,
  readPendingStudentOperation,
  retryPendingStudentOperation,
  checkPendingStudentOperation,
  cancelPendingStudentOperation,
  subscribeStudentOperations,
} from "@/lib/studentPendingOperation.mjs";

export default function DataSiswaPage() {
  const dialog = useAppDialog();
  const {
    isSuperAdmin,
    isWaliKelas,
    currentUser,
    allClasses,
    schoolSettings,
    masterClassesLoaded,
    masterClassError,
    academicYearsError,
    classStatus,
    waliPresence,
    waliPresenceError,
    refreshStudentRoster,
    showToast,
  } = useApp();

  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [editing, setEditing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);
  const [roster, setRoster] = useState([]);
  const [periodId, setPeriodId] = useState(null);
  const liveRefresh = useRef(null);
  const loadedScope = useRef('');
  const actionScope = useRef("");
  actionScope.current = `${currentUser?.id || ""}:${periodId || ""}:${schoolSettings.tahunAjaran}:${schoolSettings.semester}`;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [rosterVersion, setRosterVersion] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const [studentImportOpen, setStudentImportOpen] = useState(false);
  const [progressionOpen, setProgressionOpen] = useState(false);
  const [cleanupStudent, setCleanupStudent] = useState(null);
  const [saving, setSaving] = useState(false);
  const [writeUncertain, setWriteUncertain] = useState(true);
  const [pendingStudent, setPendingStudent] = useState(null);
  const accountIdRef = useRef(currentUser?.id);
  accountIdRef.current = currentUser?.id;
  const [selected, setSelected] = useState([]);
  const [bulkEdit, setBulkEdit] = useState(false);
  const [detail, setDetail] = useState(null);
  const reportWriteFailure = (error) => {
    if (error.status === 409) liveRefresh.current?.();
    if (
      error.pendingStudent ||
      !error.status ||
      error.status === 408 ||
      error.status >= 500
    ) {
      setWriteUncertain(true);
      if (currentUser?.id) {
        const id = currentUser.id;
        readPendingStudentOperation(id)
          .then((record) => {
            if (accountIdRef.current === id) setPendingStudent(record);
          })
          .catch(() => {});
      }
      showToast(
        "Hasil penyimpanan belum pasti. Muat ulang dan periksa data siswa sebelum mencoba lagi.",
        "warning",
      );
    } else showToast(error.message, "warning");
  };
  useEffect(() => {
    let active = true;
    let request = 0;
    setWriteUncertain(true);
    setPendingStudent(null);
    const refresh = () => {
      const version = ++request;
      if (currentUser?.id)
        readPendingStudentOperation(currentUser.id)
          .then((record) => {
            if (active && version === request) {
              setPendingStudent(record);
              setWriteUncertain(Boolean(record));
            }
          })
          .catch(() => {
            if (active && version === request) setWriteUncertain(true);
          });
    };
    refresh();
    const unsubscribe = subscribeStudentOperations(currentUser?.id, refresh);
    window.addEventListener("focus", refresh);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 10000);
    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener("focus", refresh);
      clearInterval(timer);
    };
  }, [currentUser?.id]);

  async function recoverStudentOperation(checkOnly) {
    if (!pendingStudent || saving) return;
    if (pendingStudent.restricted) { showToast('Hak akses proses sudah berubah. Hentikan proses tanpa membuka biodata dan hubungi Admin.', 'warning'); return; }
    const accountId = currentUser.id;
    if (!checkOnly && isSuperAdmin) {
      try {
        const { kind, args } = pendingStudent;
        let processPeriod = kind === "impor-biodata" ? args[0] : args[2];
        let classes;
        if (kind === "tambah") {
          const result = await readWaliPeriods();
          processPeriod = result.periode.find(
            (item) =>
              item.tahun_ajaran === args[0].tahun_ajaran &&
              item.semester === args[0].semester &&
              item.jenis === "STS",
          )?.id;
          classes = [args[0].rombel];
        } else if (kind === "impor-biodata")
          classes = args[1].map((row) => row.rombel);
        else {
          const result = await readWaliClasses(processPeriod);
          const target = result.rombel.find((item) => item.id === args[1]);
          if (!target)
            throw new Error(
              "Kelas proses sebelumnya tidak tersedia. Periksa hasil atau tutup proses.",
            );
          classes = [target.kode];
        }
        if (
          accountIdRef.current !== accountId ||
          !(await confirmActiveWali(classes, processPeriod))
        )
          return;
      } catch (error) {
        showToast(
          error.message ||
            "Status Wali untuk proses sebelumnya belum tersedia.",
          "warning",
        );
        return;
      }
    }
    setSaving(true);
    try {
      const outcome = checkOnly ? await checkPendingStudentOperation(accountId) : await retryPendingStudentOperation(accountId);
      const remaining = await readPendingStudentOperation(accountId);
      if (accountIdRef.current !== accountId) return;
      setPendingStudent(remaining);
      setWriteUncertain(Boolean(remaining));
      setEditing(null);
      setAddOpen(false);
      setBulkEdit(false);
      setRosterVersion((value) => value + 1);
      refreshStudentRoster();
      const summary = outcome?.hasil || outcome;
      if (Array.isArray(summary?.failed) && summary.failed.length) {
        await dialog.open({ title: "Hasil Impor Biodata", message: `${summary.updated} diperbarui · ${summary.skipped} dilewati · ${summary.failed.length} gagal\n\n${summary.failed.map(item => `Baris ${item.row_number} · NIS ${item.nis || '-'} · Kelas ${item.rombel || '-'}: ${item.error}`).join('\n')}`, confirmLabel: "Tutup" });
      } else showToast("Proses siswa selesai. Data dimuat ulang.", "success");
    } catch (error) {
      showToast(
        error.status === 404
          ? "Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima."
          : error.message,
        "warning",
      );
    } finally {
      setSaving(false);
    }
  }
  async function cancelStudentRecovery() {
    if (!pendingStudent || saving) return;
    const accountId = currentUser.id;
    if (
      !(await dialog.open({
        title: "Batalkan Proses Siswa",
        message:
          "Server akan memeriksa proses terlebih dahulu. Jika sudah tersimpan, perubahan tetap berlaku. Jika belum tersimpan, proses dibatalkan dan permintaan lama tidak akan diterapkan.",
        confirmLabel: "Periksa dan Batalkan",
      }))
    )
      return;
    if (accountIdRef.current !== accountId) return;
    setSaving(true);
    try {
      const result = await cancelPendingStudentOperation(accountId);
      const remaining = await readPendingStudentOperation(accountId);
      if (accountIdRef.current !== accountId) return;
      setPendingStudent(remaining);
      setWriteUncertain(Boolean(remaining));
      setEditing(null);
      setAddOpen(false);
      setBulkEdit(false);
      setRosterVersion((value) => value + 1);
      refreshStudentRoster();
      showToast(
        result.status === "ditutup"
          ? "Proses ditutup tanpa melihat hasil. Hubungi Admin untuk memeriksa apakah perubahan tersimpan."
          : result.status === "selesai"
            ? "Proses ternyata sudah tersimpan. Data dimuat ulang."
            : "Proses dibatalkan. Data dimuat ulang.",
        result.status === "ditutup" ? "warning" : "success",
      );
    } catch (error) {
      showToast(
        error.message ||
          "Hasil pembatalan belum pasti. Periksa atau coba lagi.",
        "warning",
      );
    } finally {
      setSaving(false);
    }
  }
  const [newStudent, setNewStudent] = useState({
    nis: "",
    nisn: "",
    nama: "",
    lp: "L",
    rombel: "",
    keterangan: "",
  });

  useEffect(() => {
    setProgressionOpen(false);
    setEditing(null);
    setSelected([]);
    setBulkEdit(false);
    setDetail(null);
    setCleanupStudent(null);
  }, [currentUser?.id, schoolSettings.tahunAjaran, schoolSettings.semester]);

  useEffect(() => {
    if (!currentUser || (!isSuperAdmin && !isWaliKelas)) return;
    const scope = `${currentUser.id}:${schoolSettings.tahunAjaran}:${schoolSettings.semester}`;
    if (loadedScope.current !== scope) {
      loadedScope.current = scope;
      setLoading(true); setLoadError(''); setRoster([]); setPeriodId(null);
    }
    let fingerprint = '', period;
    const watcher = watchStudentUpdates({
      read: async signal => {
        if (!schoolSettings.tahunAjaran) return { unavailable: true };
        if (!period) {
          const periods = await readWaliPeriods(signal);
          period = periods.periode.find(
            (item) =>
              item.tahun_ajaran === schoolSettings.tahunAjaran &&
              item.semester === String(schoolSettings.semester || "").toUpperCase() &&
              item.jenis === "STS",
          );
        }
        if (!period) return { unavailable: true };
        if (isWaliKelas && !currentUser.kelasWali) return { sidik: 'no-assignment', berubah: true, siswa: [] };
        const result = await readStudentUpdates(period.id, fingerprint, signal);
        if (!result?.sidik || typeof result.berubah !== 'boolean' || (result.berubah && !Array.isArray(result.siswa))) throw new Error('Pembaruan Data Siswa tidak lengkap.');
        return result;
      },
      onData: result => {
        setLoading(false); setLoadError('');
        if (result.unavailable) { setRoster([]); setPeriodId(null); return; }
        setPeriodId(period.id); fingerprint = result.sidik;
        if (result.berubah) setRoster(result.siswa.map(student => ({
            ...student,
            studentClassId: student.rombel,
            classDbId: student.rombel_id,
            biodata: {
              tempatLahir: student.tempat_lahir || "",
              tanggalLahir: student.tanggal_lahir || "",
              namaOrangTua: student.nama_orang_tua || "",
            },
        })));
      },
      onError: error => {
        setLoadError(error.message || 'Pembaruan otomatis gagal. Data terakhir belum dapat dipastikan terbaru.'); setLoading(false);
        if ([401,403].includes(error.status)) { setRoster([]); setSelected([]); setEditing(null); setBulkEdit(false); setDetail(null); fingerprint = ''; }
      },
    });
    liveRefresh.current = watcher.refresh;
    return () => { watcher.stop(); if (liveRefresh.current === watcher.refresh) liveRefresh.current = null; };
  }, [
    currentUser?.id,
    currentUser?.kelasWali,
    isSuperAdmin,
    isWaliKelas,
    schoolSettings.tahunAjaran,
    schoolSettings.semester,
    rosterVersion,
  ]);

  useEffect(() => {
    if (loading || loadError || saving || writeUncertain) return;
    setEditing(previous => previous ? syncStudentDraft(previous, roster.find(row => row.id === previous.id), isSuperAdmin) : previous);
    setDetail(previous => previous ? roster.find(row => row.id === previous.id) || null : previous);
  }, [roster, loading, loadError, saving, writeUncertain, isSuperAdmin]);

  if (!isSuperAdmin && !isWaliKelas) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-2xs text-center max-w-xl mx-auto space-y-4 my-8">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl shadow-xs">
          <i className="fa-solid fa-lock"></i>
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">
            Akses Khusus Admin dan Wali Kelas
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Buka menu Data Siswa dengan akun admin atau wali kelas.
          </p>
        </div>
      </div>
    );
  }

  const availableSections = [
    ...new Set(
      allClasses
        .filter((item) => !levelFilter || item.tingkat === levelFilter)
        .map((item) => item.id.slice(1)),
    ),
  ];
  const targetClasses = allClasses.filter((cls) => {
    if (isWaliKelas) return cls.id === currentUser.kelasWali;
    if (levelFilter && cls.tingkat !== levelFilter) return false;
    if (sectionFilter && cls.id.slice(1) !== sectionFilter) return false;
    return true;
  });

  const allTargetStudents = roster.filter((student) =>
    targetClasses.some((cls) => cls.id === student.studentClassId),
  );

  const filteredStudents = allTargetStudents.filter((student) =>
    [
      student.nama,
      student.nis,
      student.studentClassId,
      student.keterangan,
      student.biodata.namaOrangTua,
    ]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedStudents = filteredStudents.slice(
    startIndex,
    startIndex + pageSize,
  );
  const selectedStudents = roster.filter((student) =>
    selected.includes(student.id),
  );
  const toggleStudent = (id) =>
    setSelected((previous) =>
      previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id],
    );
  const togglePage = () =>
    setSelected((previous) =>
      paginatedStudents.every((student) => previous.includes(student.id))
        ? previous.filter(
            (id) => !paginatedStudents.some((student) => student.id === id),
          )
        : [
            ...new Set([
              ...previous,
              ...paginatedStudents.map((student) => student.id),
            ]),
          ],
    );

  const activeClassId = isWaliKelas
    ? currentUser.kelasWali
    : levelFilter && sectionFilter
      ? `${levelFilter}${sectionFilter}`
      : "";
  const activeClassInfo = activeClassId
    ? allClasses.find((c) => c.id === activeClassId)
    : null;
  const titleSuffix = activeClassId
    ? `Kelas ${activeClassId}`
    : levelFilter
      ? `Kelas ${levelFilter}`
      : sectionFilter
        ? `Bagian ${sectionFilter}`
        : "Semua Kelas";
  const dataUnavailable =
    loading ||
    Boolean(loadError || academicYearsError || masterClassError) ||
    !masterClassesLoaded ||
    !periodId;
  const unavailableMessage = loading
    ? "Memuat data siswa..."
    : loadError
      ? `Gagal memuat data: ${loadError}`
      : academicYearsError || masterClassError
        ? "Tahun ajaran atau master kelas tidak dapat dimuat."
        : !masterClassesLoaded
          ? "Master kelas belum tersedia."
          : !periodId
            ? "Periode STS belum tersedia."
            : "";

  const confirmActiveWali = async (classes, targetPeriod = periodId) => {
    if (!isSuperAdmin) return true;
    const scope = actionScope.current;
    const targets = [...new Set(classes.filter(Boolean))];
    let active = [],
      unavailable = false;
    try {
      const result = await readWaliPresence(targetPeriod);
      if (!Array.isArray(result.rombel))
        throw new Error("Status tidak lengkap");
      active = targets.filter((code) => result.rombel.includes(code));
    } catch {
      unavailable = true;
    }
    if (scope !== actionScope.current) {
      showToast(
        "Akun atau periode berubah. Periksa kembali data siswa.",
        "warning",
      );
      return false;
    }
    if (!active.length && !unavailable) return true;
    const message = unavailable
      ? "Status aktif Wali tidak dapat diperiksa. Periksa kembali dengan Wali sebelum melanjutkan."
      : `Wali kelas ${active.join(", ")} sedang aktif dan mungkin sedang mengerjakan data kelas tersebut. Status ini tidak memastikan Wali sedang mengedit.`;
    const confirmed = await dialog.open({
      title: "Periksa Aktivitas Wali Kelas",
      message,
      confirmLabel: "Tetap Lanjutkan",
    });
    return Boolean(confirmed && scope === actionScope.current);
  };

  const handleSaveEdit = async (event) => {
    event.preventDefault();
    if (!editing) return;
    if (editing.remoteLatest || editing.remoteMissing || loadError) { showToast('Periksa perubahan data terbaru sebelum menyimpan.', 'warning'); return; }
    if (isSuperAdmin && !editing.nama.trim()) return;
    if (saving || writeUncertain) return;
    if (!(await confirmActiveWali([editing.classId]))) return;
    setSaving(true);
    try {
      const biodata = {
        tempat_lahir: editing.biodata.tempatLahir,
        tanggal_lahir: editing.biodata.tanggalLahir,
        nama_orang_tua: editing.biodata.namaOrangTua,
      };
      const identitas = isSuperAdmin
        ? {
            nama: editing.nama.trim(),
            lp: editing.lp,
            keterangan: editing.keterangan.trim(),
          }
        : undefined;
      await startStudentOperation(currentUser.id, "edit", [
        editing.id,
        editing.classDbId,
        periodId,
        {
          biodata,
          ...(identitas && { identitas }),
          data_awal: editing.dataAwal,
        },
      ]);
      setEditing(null);
      setRosterVersion((value) => value + 1);
      refreshStudentRoster();
      showToast("Data siswa berhasil diperbarui.", "success");
    } catch (error) {
      reportWriteFailure(error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStudent = async (student) => {
    if (saving || writeUncertain) return;
    if (classStatus[student.studentClassId]?.isLocked) {
      showToast(
        "Keanggotaan tidak dapat diubah saat Leger terkunci.",
        "warning",
      );
      return;
    }
    if (!(await confirmActiveWali([student.studentClassId]))) return;
    setSaving(true);
    try {
      await startStudentOperation(currentUser.id, "akhiri", [
        student.id,
        student.classDbId,
        periodId,
      ]);
      setDeletingKey(null);
      setRosterVersion((value) => value + 1);
      refreshStudentRoster();
      showToast(
        `Keanggotaan ${student.nama} pada periode ini diakhiri.`,
        "info",
      );
    } catch (error) {
      reportWriteFailure(error);
    } finally {
      setSaving(false);
    }
  };

  const saveSelectedStudents = async (rows) => {
    if (saving || writeUncertain) return;
    if (loadError || rows.some(row => row.remoteLatest || row.remoteMissing)) { showToast('Selesaikan perbandingan data terbaru sebelum menyimpan.', 'warning'); return rows.map(row => row.id); }
    if (!(await confirmActiveWali(rows.map((row) => row.studentClassId))))
      return rows.map((row) => row.id);
    return trackMutation(async () => {
      setSaving(true);
      const remaining = [];
      let completed = 0;
      let stopped = false;
      for (const row of rows) {
        if (stopped) {
          remaining.push(row.id);
          continue;
        }
        try {
          await startStudentOperation(currentUser.id, "edit", [
            row.id,
            row.classDbId,
            periodId,
            {
              biodata: {
                tempat_lahir: row.biodata.tempatLahir,
                tanggal_lahir: row.biodata.tanggalLahir,
                nama_orang_tua: row.biodata.namaOrangTua,
              },
              ...(isSuperAdmin && {
                identitas: {
                  nama: row.nama.trim(),
                  lp: row.lp || "",
                  keterangan: (row.keterangan || "").trim(),
                },
              }),
              data_awal: row.dataAwal,
            },
          ]);
          completed++;
        } catch (error) {
          remaining.push(row.id);
          if (
            error.pendingStudent ||
            !error.status ||
            error.status === 408 ||
            error.status >= 500
          ) {
            stopped = true;
            reportWriteFailure(error);
          } else { if (error.status === 409) liveRefresh.current?.(); showToast(`${row.nama}: ${error.message}`, "warning"); }
        }
      }
      setSelected(remaining);
      if (!remaining.length) setBulkEdit(false);
      setSaving(false);
      if (completed) {
        setRosterVersion((value) => value + 1);
        refreshStudentRoster();
      }
      showToast(
        `${completed} siswa diperbarui; ${remaining.length} belum diperbarui.`,
        remaining.length ? "warning" : "success",
      );
      return remaining;
    });
  };

  const deleteSelectedStudents = async () => {
    if (saving || writeUncertain || !selectedStudents.length) return;
    if (
      !(await dialog.open({
        title: "Hapus Siswa Terpilih",
        message: `Akhiri keanggotaan ${selectedStudents.length} siswa pada periode ini? Riwayat tetap disimpan.`,
        confirmLabel: "Akhiri Keanggotaan",
      }))
    )
      return;
    if (
      !(await confirmActiveWali(
        selectedStudents.map((student) => student.studentClassId),
      ))
    )
      return;
    return trackMutation(async () => {
      setSaving(true);
      const remaining = [];
      let completed = 0;
      let stopped = false;
      for (const student of selectedStudents) {
        if (stopped || classStatus[student.studentClassId]?.isLocked) {
          remaining.push(student.id);
          continue;
        }
        try {
          await startStudentOperation(currentUser.id, "akhiri", [
            student.id,
            student.classDbId,
            periodId,
          ]);
          completed++;
        } catch (error) {
          remaining.push(student.id);
          if (
            error.pendingStudent ||
            !error.status ||
            error.status === 408 ||
            error.status >= 500
          ) {
            stopped = true;
            reportWriteFailure(error);
          } else showToast(`${student.nama}: ${error.message}`, "warning");
        }
      }
      setSelected(remaining);
      setSaving(false);
      if (completed) {
        setRosterVersion((value) => value + 1);
        refreshStudentRoster();
      }
      showToast(
        `${completed} keanggotaan diakhiri; ${remaining.length} belum diubah.`,
        remaining.length ? "warning" : "success",
      );
    });
  };

  const importStudentBiodata = async (entries) => {
    if (writeUncertain) return false;
    if (!periodId) {
      showToast("Periode belum tersedia.", "warning");
      return false;
    }
    if (!(await confirmActiveWali(entries.map((entry) => entry.classId))))
      return false;
    const rows = entries.map((entry) => ({
      row_number: entry.rowNumber,
      nis: entry.nis,
      rombel: entry.classId,
      biodata: {
        ...(entry.details.tempatLahir !== undefined && {
          tempat_lahir: entry.details.tempatLahir,
        }),
        ...(entry.details.tanggalLahir !== undefined && {
          tanggal_lahir: entry.details.tanggalLahir,
        }),
        ...(entry.details.namaOrangTua !== undefined && {
          nama_orang_tua: entry.details.namaOrangTua,
        }),
      },
    }));
    try {
      const result = await startStudentOperation(currentUser.id, "impor-biodata", [
        periodId,
        rows,
      ]);
      setRosterVersion((value) => value + 1);
      refreshStudentRoster();
      return result;
    } catch (error) {
      reportWriteFailure(error);
      return false;
    }
  };

  const handleAddStudent = async (event) => {
    event.preventDefault();
    if (saving || writeUncertain) return;
    if (!(await confirmActiveWali([newStudent.rombel]))) return;
    setSaving(true);
    try {
      await startStudentOperation(currentUser.id, "tambah", [
        {
          ...newStudent,
          tahun_ajaran: schoolSettings.tahunAjaran,
          semester: schoolSettings.semester,
        },
      ]);
      setAddOpen(false);
      setNewStudent({
        nis: "",
        nisn: "",
        nama: "",
        lp: "L",
        rombel: "",
        keterangan: "",
      });
      setRosterVersion((value) => value + 1);
      refreshStudentRoster();
      showToast("Siswa berhasil ditambahkan.", "success");
    } catch (error) {
      reportWriteFailure(error);
    } finally {
      setSaving(false);
    }
  };

  const handleImportedStudents = () => {
    setRosterVersion((value) => value + 1);
    refreshStudentRoster();
  };

  const openProgression = () => setProgressionOpen(true);
  const processProgression = async (students, sourceClass, target) => {
    if (saving || writeUncertain || loading || loadError) throw Error("Selesaikan pemulihan atau muat ulang data sebelum memproses siswa.");
    const origin = actionScope.current;
    const confirmed = await dialog.open({title:target.jenis==='lulus'?'Tetapkan Alumni':'Konfirmasi Naik Kelas',message:target.jenis==='lulus'?`Tetapkan ${students.length} siswa kelas ${sourceClass.id} sebagai Alumni ${schoolSettings.tahunAjaran}? Data nilai dan raport lama tetap disimpan.`:`Naikkan ${students.length} siswa dari ${sourceClass.id} ke ${target.kelas_tujuan} pada tahun ajaran berikutnya, semester ganjil? Siswa yang tidak dicentang tidak diproses. Nilai lama tidak disalin.`,confirmLabel:target.jenis==='lulus'?'Tetapkan Alumni':'Proses Naik Kelas'});
    if (!confirmed || origin !== actionScope.current) return;
    if (!(await confirmActiveWali([sourceClass.id]))) return;
    if (origin !== actionScope.current) throw Error("Akun atau periode berubah. Buka kembali pemrosesan siswa.");
    return trackMutation(async () => {
      setSaving(true); const saved = [], failed = {}; let stopped = false;
      try {
        for (const student of students) {
          if (stopped || origin !== actionScope.current) { failed[student.id] = "Belum diproses. Periksa proses sebelumnya."; continue; }
          try {
            await startStudentOperation(currentUser.id, "perkembangan", [student.id, sourceClass.dbId, periodId, {...target,nis:student.nis}]);
            saved.push(student.id);
          } catch (error) {
            failed[student.id] = error.message;
            if (origin === actionScope.current) reportWriteFailure(error);
            if (error.pendingStudent || !error.status || error.status === 408 || error.status >= 500) stopped = true;
          }
        }
        if (origin === actionScope.current) { setRosterVersion(value => value + 1); refreshStudentRoster(); }
        return {saved, failed};
      } finally { setSaving(false); }
    });
  };

  const cleanupWrongInput = async (scope) => {
    if (!cleanupStudent || saving || writeUncertain || loading || loadError) throw new Error("Selesaikan pemulihan atau muat ulang daftar sebelum membersihkan data.");
    const origin = actionScope.current;
    const student = cleanupStudent;
    if (!(await confirmActiveWali([student.studentClassId]))) return;
    if (origin !== actionScope.current) throw new Error("Akun atau periode berubah. Buka kembali pembersihan dari daftar terbaru.");
    setSaving(true);
    try {
      await startStudentOperation(currentUser.id, "pembersihan", [student.id, student.classDbId, periodId, {
        rombel_id: student.classDbId, periode_id: periodId, cakupan: scope, nis: student.nis,
      }]);
      if (origin === actionScope.current) {
        setCleanupStudent(null);
        setSelected([]);
        setRosterVersion(value => value + 1);
        refreshStudentRoster();
        showToast(scope === "identitas" ? "Identitas siswa salah input dihapus permanen." : "Keanggotaan salah input dihapus permanen; identitas siswa tetap disimpan.", "success");
      }
    } catch (error) {
      if (origin === actionScope.current) reportWriteFailure(error);
      throw error;
    } finally {
      if (origin === actionScope.current) setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {isSuperAdmin && waliPresenceError && (
        <p
          role="alert"
          className="module-panel border-rose-300 bg-rose-50 text-xs text-rose-800"
        >
          Status aktif Wali tidak dapat dimuat; status diperiksa kembali sebelum
          perubahan siswa.
        </p>
      )}
      {writeUncertain && (
        <div
          role="alert"
          className="module-panel border-amber-300 bg-amber-50 text-xs text-amber-900 space-y-2"
        >
          <p>
            Perubahan siswa ditahan sampai proses sebelumnya diperiksa atau
            penyimpanan browser tersedia.
          </p>
          {pendingStudent && (
            <>
              <p>
                ID proses:{" "}
                <code className="select-all break-all">
                  {pendingStudent.key}
                </code>
                . {pendingStudent.serverBacked ? 'Proses tercatat di server dan dapat diperiksa dari perangkat lain dengan akun yang sama.' : 'Catatan tersedia di browser asal; penerimaan oleh server belum dipastikan.'} Data sementara dibersihkan setelah hasil pasti.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={saving || pendingStudent.restricted}
                  className="module-control"
                  onClick={() => recoverStudentOperation(true)}
                >
                  Periksa hasil proses
                </button>
                <button
                  type="button"
                  disabled={saving || pendingStudent.restricted}
                  className="module-control"
                  onClick={() => recoverStudentOperation(false)}
                >
                  Lanjutkan proses yang sama
                </button>
                <button
                  type="button"
                  disabled={saving}
                  className="module-control"
                  onClick={cancelStudentRecovery}
                >
                  Batalkan proses
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {/* Header Info */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          label="Data Master"
          title={`Data Siswa – ${titleSuffix}`}
          description={
            activeClassInfo ? (
              <>
                Wali Kelas: <strong>{activeClassInfo.wali}</strong> · Kelola
                daftar siswa kelas {activeClassId}
              </>
            ) : (
              "Menampilkan seluruh data siswa dari semua rombel kelas."
            )
          }
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200/80 p-3 rounded-xl text-xs">
          <div>
            <span className="text-slate-400 block text-[10px]">
              Cakupan Kelas:
            </span>
            <span className="font-bold text-slate-800">
              {!masterClassesLoaded || masterClassError || academicYearsError
                ? "Tidak tersedia"
                : activeClassInfo
                  ? `${activeClassId} • ${activeClassInfo.wali}`
                  : `${targetClasses.length} Rombel`}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">
              Total Siswa:
            </span>
            <span className="font-bold text-brand-700">
              {dataUnavailable ? "—" : `${allTargetStudents.length} Siswa`}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">
              Putra / Putri:
            </span>
            <span className="font-bold text-slate-800">
              {dataUnavailable ? (
                "—"
              ) : (
                <>
                  {filteredStudents.filter((s) => s.lp === "L").length} L /{" "}
                  {filteredStudents.filter((s) => s.lp === "P").length} P
                  {filteredStudents.some((s) => !s.lp) &&
                    ` / ${filteredStudents.filter((s) => !s.lp).length} belum diisi`}
                </>
              )}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">
              Ditampilkan:
            </span>
            <span className="font-bold text-slate-800">
              {dataUnavailable ? "—" : `${filteredStudents.length} Siswa`}
            </span>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            aria-label="Jumlah baris per halaman"
            value={pageSize}
            onChange={(event) => {
              setPageSize(Number(event.target.value));
              setCurrentPage(1);
            }}
            className="module-control"
          >
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          {(isSuperAdmin || isWaliKelas) && (
            <>
              <select
                aria-label="Kelas"
                value={isWaliKelas ? currentUser.kelasWali?.slice(0, 1) || "" : levelFilter}
                disabled={isWaliKelas}
                onChange={(event) => {
                  setLevelFilter(event.target.value);
                  setSectionFilter("");
                  setCurrentPage(1);
                }}
                className="module-control"
              >
                <option value="">Kelas</option>
                {["7", "8", "9"].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
              <select
                aria-label="Bagian"
                value={isWaliKelas ? currentUser.kelasWali?.slice(1) || "" : sectionFilter}
                disabled={isWaliKelas}
                onChange={(event) => {
                  setSectionFilter(event.target.value);
                  setCurrentPage(1);
                }}
                className="module-control"
              >
                <option value="">Bagian</option>
                {availableSections.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
            </>
          )}
          <ModuleSearch
            aria-label="Cari siswa"
            placeholder="Cari nama, NIS, atau kelas..."
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
          />
        </div>

        <div
          aria-label="Aksi data siswa"
          className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0"
        >
          <div data-toolbar-group role="group" aria-label="Pengelolaan data siswa">
          {(isSuperAdmin) && (<StudentAddMenu key={actionScope.current} disabled={writeUncertain}
              onAdd={() => setAddOpen(true)}
              onImportStudents={() => setStudentImportOpen(true)}
              onImportBiodata={() => setImportOpen(true)} />)}
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="info"
            type="button"
            disabled={!selectedStudents.length || saving || writeUncertain} blockedReason={toolbarBlockedReason([[!selectedStudents.length, "selection"], [saving, "busy"], [writeUncertain, "pending"]])}
            onClick={() => setBulkEdit(true)}
            data-tooltip={
              selectedStudents.length
                ? `Edit Terpilih (${selectedStudents.length})`
                : "Edit Terpilih"
            }
            aria-label={`Edit Terpilih (${selectedStudents.length})`}
          >
            <i aria-hidden="true" className="fa-solid fa-pen-to-square" />
          </ToolbarAction>
          <ToolbarAction data-toolbar-action
            data-module-action
            data-action-variant="soft"
            data-action-tone="success"
            type="button"
            disabled={dataUnavailable || !filteredStudents.length} blockedReason={toolbarBlockedReason([[dataUnavailable, "data"], [!filteredStudents.length, "empty"]])}
            onClick={async () => {
              const ok = await downloadStudents(
                selectedStudents.length ? selectedStudents : filteredStudents,
                showToast,
              );
              if (ok && isSuperAdmin)
                recordBrowserActivity("unduh_siswa").catch(() =>
                  showToast(
                    "Unduhan diproses, tetapi aktivitas Admin gagal dicatat.",
                    "warning",
                  ),
                );
            }}
            data-tooltip="Unduh Excel"
            aria-label="Unduh Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </ToolbarAction>
          {(isSuperAdmin) && (<ToolbarAction data-toolbar-action
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                disabled={loading || saving} blockedReason={toolbarBlockedReason([[loading, "data"], [saving, "busy"]])}
                onClick={openProgression}
                data-tooltip="Naik Kelas & Kelulusan"
                aria-label="Naik Kelas & Kelulusan"
              >
                <i
                  aria-hidden="true"
                  className="fa-solid fa-graduation-cap"
                />
              </ToolbarAction>)}
          {(isSuperAdmin) && (<ToolbarAction data-toolbar-action
              data-module-action
              data-action-variant="soft"
              data-action-tone="danger"
              type="button"
              disabled={!selectedStudents.length || saving || writeUncertain} blockedReason={toolbarBlockedReason([[!selectedStudents.length, "selection"], [saving, "busy"], [writeUncertain, "pending"]])}
              onClick={deleteSelectedStudents}
              data-tooltip={
                selectedStudents.length
                  ? `Hapus Terpilih (${selectedStudents.length})`
                  : "Hapus Terpilih"
              }
              aria-label="Hapus Terpilih"
            >
              <i aria-hidden="true" className="fa-solid fa-trash" />
            </ToolbarAction>)}
        </div>
        </div>
      </div>

      {/* Tabel Data Siswa */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-users text-brand-400"></i>
            <span>
              Daftar Siswa – {titleSuffix} (
              {dataUnavailable
                ? "data tidak tersedia"
                : `${filteredStudents.length} siswa ditampilkan`}
              )
            </span>
          </div>
          <span className="text-slate-400 text-[11px] font-mono">
            {activeClassInfo
              ? `Wali Kelas: ${activeClassInfo.wali}`
              : `${targetClasses.length} kelas aktif`}
          </span>
        </div>

        <div className="overflow-x-auto custom-scrollbar max-h-[560px]">
          <table className="module-table-compact w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold border-b border-slate-300 sticky top-0 z-10">
              <tr>
                <th className="w-10 text-center">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua siswa di halaman"
                    checked={
                      paginatedStudents.length > 0 &&
                      paginatedStudents.every((student) =>
                        selected.includes(student.id),
                      )
                    }
                    onChange={togglePage}
                  />
                </th>
                <th className="text-center w-10">No</th>
                <th className="w-32">NIS</th>
                <th>Nama Lengkap Siswa</th>
                <th className="text-center w-14">L/P</th>
                <th className="text-center w-16 bg-brand-50 text-brand-900">
                  Kelas
                </th>
                <th
                  className="min-w-[165px]"
                  data-tooltip="Tempat, Tanggal Lahir"
                >
                  TTL
                </th>
                <th className="min-w-[150px]">Nama Orang Tua</th>
                <th>Keterangan</th>
                <th className="text-center w-28">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {dataUnavailable || paginatedStudents.length === 0 ? (
                <tr>
                  <td
                    colSpan="10"
                    className="py-8 px-4 align-middle text-slate-400"
                  >
                    <div className="flex items-center justify-center gap-2.5 text-center">
                      <i
                        aria-hidden="true"
                        className="fa-solid fa-inbox text-xl leading-none"
                      />
                      <span>
                        {dataUnavailable
                          ? unavailableMessage
                          : isWaliKelas && !currentUser.kelasWali
                            ? "Data belum tersedia. Belum ada penugasan wali kelas pada periode ini."
                            : !allTargetStudents.length ? "Data siswa belum tersedia." : "Tidak ada siswa yang sesuai."}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedStudents.map((student, index) => {
                  const rowKey = `${student.studentClassId}-${student.nis}`;
                  const isDeleting = deletingKey === rowKey;

                  return (
                    <tr
                      key={rowKey}
                      className={`hover:bg-brand-50/40 transition text-slate-700 ${isDeleting ? "bg-rose-50" : ""}`}
                    >
                      <td className="text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${student.nama}`}
                          checked={selected.includes(student.id)}
                          onChange={() => toggleStudent(student.id)}
                        />
                      </td>
                      <td className="text-center font-mono font-semibold text-slate-500">
                        {startIndex + index + 1}
                      </td>
                      <td className="font-mono text-slate-500 text-[11px]">
                        {student.nis}
                      </td>
                      <td className="font-bold text-slate-800">
                        {student.nama}
                        {student.status_tahun&&<span className="ml-2 inline-block rounded-lg bg-brand-50 px-2 py-1 text-[10px] font-semibold text-brand-700">{student.status_tahun==='lulus'?'Alumni':`Naik ke ${student.kelas_berikut}`}</span>}
                      </td>
                      <td className="text-center text-slate-500 font-mono text-[11px]">
                        {student.lp || "—"}
                      </td>
                      <td className="whitespace-nowrap text-center font-black text-brand-700 bg-brand-50/50 text-[11px]">
                        {student.studentClassId}
                        {isSuperAdmin &&
                          waliPresence.includes(student.studentClassId) && (
                            <span
                              className="ml-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-emerald-800"
                              title="Wali terdeteksi aktif"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              online
                            </span>
                          )}
                      </td>
                      <td>{formatStudentBirth(student.biodata) || "–"}</td>
                      <td>{student.biodata.namaOrangTua || "–"}</td>
                      <td className="text-slate-600 text-[11px]">
                        {student.keterangan || "Aktif"}
                      </td>
                      <td className="text-center">
                        {isDeleting ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(student)}
                              disabled={saving || writeUncertain}
                              data-tooltip="Konfirmasi akhiri keanggotaan periode ini"
                              aria-label="Konfirmasi akhiri keanggotaan periode ini"
                              className="module-action border-rose-200 bg-rose-100 text-rose-700 hover:bg-rose-200"
                            >
                              <i
                                aria-hidden="true"
                                className="fa-solid fa-trash"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingKey(null)}
                              data-tooltip="Batal"
                              aria-label="Batal"
                              className="module-action border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                            >
                              <i
                                aria-hidden="true"
                                className="fa-solid fa-xmark"
                              />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              data-module-action
                              data-action-tone="info"
                              aria-label={`Lihat biodata ${student.nama}`}
                              data-tooltip="Lihat Biodata"
                              onClick={() => setDetail(student)}
                            >
                              <i
                                className="fa-solid fa-eye"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              data-module-action
                              data-action-tone="info"
                              aria-label={`Cetak biodata ${student.nama}`}
                              data-tooltip="Cetak Biodata"
                              onClick={() =>
                                printStudentBiodata(
                                  student,
                                  schoolSettings,
                                  showToast,
                                  isSuperAdmin,
                                )
                              }
                            >
                              <i
                                className="fa-solid fa-print"
                                aria-hidden="true"
                              />
                            </button>
                            <button
                              type="button"
                              disabled={writeUncertain}
                              onClick={() => {
                                setDeletingKey(null);
                                setEditing({
                                  id: student.id,
                                  classDbId: student.classDbId,
                                  classId: student.studentClassId,
                                  nis: student.nis,
                                  nama: student.nama,
                                  lp: student.lp,
                                  keterangan: student.keterangan || "",
                                  biodata: {
                                    tempatLahir: "",
                                    tanggalLahir: "",
                                    namaOrangTua: "",
                                    ...student.biodata,
                                  },
                                  dataAwal: studentEditExpectation(
                                    student,
                                    isSuperAdmin,
                                  ),
                                });
                              }}
                              data-tooltip={
                                isWaliKelas ? "Edit Biodata" : "Edit Siswa"
                              }
                              aria-label={
                                isWaliKelas ? "Edit Biodata" : "Edit Siswa"
                              }
                              data-module-action
                              data-action-tone="info"
                            >
                              <i
                                aria-hidden="true"
                                className="fa-solid fa-pen"
                              />
                            </button>
                            {isSuperAdmin && <button type="button" data-module-action data-action-tone="danger" aria-label={`Bersihkan salah input ${student.nama}`} data-tooltip="Bersihkan Salah Input" onClick={() => setCleanupStudent(student)}><i aria-hidden="true" className="fa-solid fa-broom" /></button>}
                            {isSuperAdmin && (
                              <button
                                type="button"
                                disabled={writeUncertain}
                                onClick={() => {
                                  setEditing(null);
                                  setDeletingKey(rowKey);
                                }}
                                data-tooltip="Hapus Siswa"
                                aria-label="Hapus Siswa"
                                className="module-action border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                              >
                                <i
                                  aria-hidden="true"
                                  className="fa-solid fa-trash"
                                />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!dataUnavailable && (
          <ModulePagination
            totalItems={filteredStudents.length}
            pageSize={pageSize}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setCurrentPage(1);
            }}
            currentPage={safePage}
            onPageChange={setCurrentPage}
            itemLabel="siswa"
          />
        )}
      </div>

      {/* Modal Edit Siswa */}
      {dialog.modal}
      {detail && (
        <StudentDetails
          student={detail}
          periodId={periodId}
          settings={schoolSettings}
          showToast={showToast}
          isAdmin={isSuperAdmin}
          onClose={() => setDetail(null)}
        />
      )}
      {bulkEdit && (
        <BulkStudentEditModal
          students={selectedStudents}
          isAdmin={isSuperAdmin}
          classStatus={classStatus}
          onSave={saveSelectedStudents}
          onClose={() => setBulkEdit(false)}
          busy={saving}
          uncertain={writeUncertain}
          stale={Boolean(loadError || loading)}
        />
      )}
      {isSuperAdmin && progressionOpen && (
        <StudentProgressionModal
          key={`progression:${currentUser?.id}:${periodId}`}
          periodId={periodId}
          year={schoolSettings.tahunAjaran}
          semester={schoolSettings.semester}
          classes={allClasses}
          initialClass={levelFilter && sectionFilter ? `${levelFilter}${sectionFilter}` : ""}
          busy={saving}
          blocked={writeUncertain || loading || Boolean(loadError || masterClassError || academicYearsError)}
          onSave={processProgression}
          onClose={() => { if (!saving) setProgressionOpen(false); }}
        />
      )}
      {isSuperAdmin && cleanupStudent && (
        <StudentCleanupModal
          key={`cleanup:${currentUser?.id}:${periodId}:${cleanupStudent.id}:${cleanupStudent.classDbId}`}
          student={cleanupStudent}
          periodLabel={`${schoolSettings.tahunAjaran} · ${schoolSettings.semester} STS`}
          busy={saving}
          blocked={writeUncertain || loading || Boolean(loadError)}
          onSave={cleanupWrongInput}
          onClose={() => { if (!saving) setCleanupStudent(null); }}
        />
      )}
      {isSuperAdmin && studentImportOpen && (
        <ImportStudentsModal
          classes={allClasses}
          year={schoolSettings.tahunAjaran}
          semester={schoolSettings.semester}
          onBeforeImport={(rows) =>
            confirmActiveWali(rows.map((row) => row.rombel))
          }
          onImported={handleImportedStudents}
          onClose={() => setStudentImportOpen(false)}
          showToast={showToast}
        />
      )}

      {isSuperAdmin && addOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-student-title"
            onSubmit={handleAddStudent}
            className="module-panel w-full max-w-md space-y-3 text-xs shadow-xl"
          >
            <fieldset disabled={saving} className="space-y-3">
              <h2
                id="add-student-title"
                className="text-base font-black text-slate-800"
              >
                Tambah Siswa
              </h2>
              {writeUncertain && (
                <p role="alert" className="text-amber-800">
                  Hasil belum pasti. Tutup formulir, muat ulang, dan periksa
                  data siswa sebelum mencoba lagi.
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 font-bold text-slate-600">
                  <span>NIS</span>
                  <input
                    required
                    maxLength={32}
                    className="module-control w-full"
                    value={newStudent.nis}
                    onChange={(e) =>
                      setNewStudent({ ...newStudent, nis: e.target.value })
                    }
                  />
                </label>
                <label className="block space-y-1 font-bold text-slate-600">
                  <span>NISN (opsional)</span>
                  <input
                    maxLength={32}
                    className="module-control w-full"
                    value={newStudent.nisn}
                    onChange={(e) =>
                      setNewStudent({ ...newStudent, nisn: e.target.value })
                    }
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 font-bold text-slate-600">
                  <span>Nama Lengkap</span>
                  <input
                    required
                    maxLength={160}
                    className="module-control w-full"
                    value={newStudent.nama}
                    onChange={(e) =>
                      setNewStudent({ ...newStudent, nama: e.target.value })
                    }
                  />
                </label>
                <label className="block space-y-1 font-bold text-slate-600">
                  <span>Jenis Kelamin</span>
                  <select
                    className="module-control w-full"
                    value={newStudent.lp}
                    onChange={(e) =>
                      setNewStudent({ ...newStudent, lp: e.target.value })
                    }
                  >
                    <option value="">Belum diisi</option>
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 font-bold text-slate-600">
                  <span>Kelas</span>
                  <select
                    required
                    className="module-control w-full"
                    value={
                      newStudent.rombel ? newStudent.rombel.slice(0, 1) : ""
                    }
                    onChange={(e) => {
                      const lvl = e.target.value;
                      const first = allClasses.find((c) => c.tingkat === lvl);
                      setNewStudent({
                        ...newStudent,
                        rombel: first ? first.id : "",
                      });
                    }}
                  >
                    <option value="">Pilih</option>
                    {["7", "8", "9"]
                      .filter((lvl) =>
                        allClasses.some((c) => c.tingkat === lvl),
                      )
                      .map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="block space-y-1 font-bold text-slate-600">
                  <span>Bagian</span>
                  <select
                    required
                    disabled={!newStudent.rombel}
                    className="module-control w-full"
                    value={newStudent.rombel}
                    onChange={(e) =>
                      setNewStudent({ ...newStudent, rombel: e.target.value })
                    }
                  >
                    <option value="">Pilih</option>
                    {allClasses
                      .filter(
                        (c) =>
                          newStudent.rombel &&
                          c.tingkat === newStudent.rombel.slice(0, 1),
                      )
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id.slice(1)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1 font-bold text-slate-600">
                <span>Keterangan</span>
                <input
                  maxLength={160}
                  className="module-control w-full"
                  value={newStudent.keterangan}
                  onChange={(e) =>
                    setNewStudent({ ...newStudent, keterangan: e.target.value })
                  }
                />
              </label>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setAddOpen(false)}
                  className="module-control"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    saving || writeUncertain || !schoolSettings.tahunAjaran
                  }
                  className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Siswa"}
                </button>
              </div>
            </fieldset>
          </form>
        </div>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <ModuleHeading
                compact
                label="Edit Data"
                title={`${isWaliKelas ? "Edit Biodata" : "Edit Siswa"} (${editing.nis})`}
                description={`${editing.nama} · Kelas ${editing.classId}`}
              />
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                disabled={saving}
                onClick={() => setEditing(null)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <form className="space-y-3 text-xs" onSubmit={handleSaveEdit}>
              <StudentEditChanges draft={editing} isAdmin={isSuperAdmin} onResolve={setEditing} busy={saving || writeUncertain || Boolean(loadError)} />
              {loadError && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-rose-900">Pembaruan data gagal: {loadError} Isian Anda tetap tersedia. Simpan ditahan sampai data dapat diperiksa. <button type="button" disabled={saving} onClick={()=>liveRefresh.current?.()} className="underline font-bold">Periksa lagi</button></p>}
              {writeUncertain && (
                <p role="alert" className="text-amber-800">
                  Hasil belum pasti. Tutup formulir, muat ulang, dan periksa
                  data siswa sebelum mencoba lagi.
                </p>
              )}
              {saving && (
                <p role="status" className="text-slate-600">
                  Menyimpan data siswa...
                </p>
              )}
              {isSuperAdmin && (
                <fieldset
                  disabled={saving}
                  className="space-y-3 disabled:opacity-60"
                >
                  <label className="block space-y-1 text-[11px] font-bold text-slate-600">
                    <span>Nama Lengkap Siswa</span>
                    <input
                      required
                      className="module-control w-full"
                      value={editing.nama}
                      onChange={(event) =>
                        setEditing({ ...editing, nama: event.target.value })
                      }
                    />
                  </label>
                  <label className="block space-y-1 text-[11px] font-bold text-slate-600">
                    <span>Jenis Kelamin (L/P)</span>
                    <select
                      className="module-control w-full"
                      value={editing.lp}
                      onChange={(event) =>
                        setEditing({ ...editing, lp: event.target.value })
                      }
                    >
                      <option value="">Belum diisi</option>
                      <option value="L">L (Laki-laki)</option>
                      <option value="P">P (Perempuan)</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-[11px] font-bold text-slate-600">
                    <span>Keterangan</span>
                    <input
                      className="module-control w-full"
                      value={editing.keterangan}
                      onChange={(event) =>
                        setEditing({
                          ...editing,
                          keterangan: event.target.value,
                        })
                      }
                    />
                  </label>
                </fieldset>
              )}
              <fieldset
                disabled={saving}
                className="space-y-3 disabled:opacity-60"
              >
                {STUDENT_BIODATA_FIELDS.map(({ key, label, type }) => (
                  <label
                    key={key}
                    className="block space-y-1 font-bold text-slate-600"
                  >
                    <span className="text-[11px]">{label}</span>
                    <input
                      type={type}
                      name={key}
                      className="module-control w-full"
                      value={editing.biodata[key]}
                      onChange={(event) => {
                        const value = event.target.value;
                        setEditing((previous) => ({
                          ...previous,
                          biodata: { ...previous.biodata, [key]: value },
                        }));
                      }}
                    />
                  </label>
                ))}
              </fieldset>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || writeUncertain || Boolean(loadError) || Boolean(editing.remoteLatest) || editing.remoteMissing}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>Simpan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {isSuperAdmin && importOpen && (
        <ImportStudentBiodataModal
          students={filteredStudents}
          onImport={importStudentBiodata}
          uncertain={writeUncertain}
          onClose={() => setImportOpen(false)}
          showToast={showToast}
        />
      )}
    </div>
  );
}
