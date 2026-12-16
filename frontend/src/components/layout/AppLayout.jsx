"use client";

import React, { useEffect, useRef, useState } from "react";
import Header from "./Header";
import Sidebar from "./Sidebar";
import Toast from "../common/Toast";
import FloatingTooltip from "../common/FloatingTooltip";
import RaportPreviewModal from "../raport/RaportPreviewModal";
import StudentRecoveryNotice from "../students/StudentRecoveryNotice";
import GradeRecoveryNotice from "../grades/GradeRecoveryNotice";
import LoginScreen from "../auth/LoginScreen";
import { TeacherPasswordProvider } from "../auth/TeacherPasswordCell";
import { useApp } from "@/context/AppContext";
import { usePathname } from "next/navigation";
import { recordBrowserActivity } from "@/lib/authApi";
import { isAdminRole } from "@/lib/roles.mjs";

const activityMenus = {
  "/": "buka_dashboard",
  "/data-siswa": "buka_data_siswa",
  "/wali-kelas": "buka_wali_kelas",
  "/guru-mapel": "buka_guru_mapel",
  "/mata-pelajaran": "buka_mata_pelajaran",
  "/leger": "buka_leger",
  "/cetak-raport": "buka_raport",
  "/setor-nilai": "buka_setor_nilai",
  "/pengaturan": "buka_pengaturan_raport",
  "/master-kelas": "buka_master_kelas",
  "/nilai-terbaik": "buka_nilai_terbaik",
};

export default function AppLayout({ children }) {
  const {
    currentUser,
    isAuthLoaded,
    isPreviewOpen,
    previewStudent,
    schoolSettings,
    subjectCatalogReady,
    subjectCatalogError,
    subjectCatalogSaving,
    subjectCatalogUncertain,
    subjectCatalogPending,
    refreshSubjectCatalog,
    masterClassesLoaded,
    masterClassError,
    academicYearsLoaded,
    academicYearsError,
    showToast,
  } = useApp();
  const pathname = usePathname();
  const lastMenuActivity = useRef("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches)
      setSidebarCollapsed(true);
  }, []);
  useEffect(() => {
    const action = activityMenus[pathname];
    const visit =
      isAdminRole(currentUser?.role) && action
        ? `${currentUser.id}:${pathname}`
        : "";
    if (!visit) {
      lastMenuActivity.current = "";
      return;
    }
    if (lastMenuActivity.current === visit) return;
    lastMenuActivity.current = visit;
    recordBrowserActivity(action).catch(() =>
      showToast("Aktivitas pembukaan menu gagal dicatat.", "warning"),
    );
  }, [currentUser?.id, currentUser?.role, pathname, showToast]);

  if (pathname === "/setup" || pathname === "/lupa-password") return children;

  // Tunggu inisialisasi auth
  if (!isAuthLoaded) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white text-xs">
        <i className="fa-solid fa-spinner fa-spin text-2xl mr-2 text-brand-500"></i>
        <span>Memuat RADISTER...</span>
      </div>
    );
  }

  // Jika belum login, tampilkan layar login ExamLAN Pro
  if (!currentUser) {
    return (
      <>
        <LoginScreen />
        <Toast />
        <FloatingTooltip />
      </>
    );
  }

  const catalogUnavailable = Boolean(
    !subjectCatalogReady ||
    subjectCatalogSaving ||
    subjectCatalogUncertain ||
    subjectCatalogError,
  );
  const catalogReadOnly =
    [
      "/guru-mapel",
      "/setor-nilai",
      "/leger",
      "/cetak-raport",
      "/nilai-terbaik",
    ].includes(pathname) &&
    subjectCatalogReady &&
    catalogUnavailable;
  const blockedByCatalog =
    catalogUnavailable &&
    !catalogReadOnly &&
    [
      "/guru-mapel",
      "/setor-nilai",
      "/leger",
      "/cetak-raport",
      "/nilai-terbaik",
    ].includes(pathname);
  const waliArea =
    currentUser.role === "walikelas" &&
    ["/data-siswa", "/leger", "/cetak-raport", "/pengaturan"].includes(
      pathname,
    );
  const waliScopeUnavailable =
    waliArea &&
    (!masterClassesLoaded || masterClassError || academicYearsError);
  const noWaliClass = waliArea && !currentUser.kelasWali;

  // Jika sudah login, tampilkan aplikasi utama
  return (
    <div
      data-raport-preview={isPreviewOpen && previewStudent ? "" : undefined}
      className="radister-layout bg-slate-50 text-slate-800 font-sans min-h-screen flex m-0 p-0"
    >
      <Sidebar collapsed={sidebarCollapsed} />
      <main className="min-w-0 flex-1">
        <Header
          sidebarCollapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((value) => !value)}
        />
        <div className="radister-main-content w-full px-3 py-5 sm:px-6 lg:px-8">
          <div className="radister-content min-w-0 space-y-4">
            {(currentUser.role === "gurumapel" ||
              (currentUser.role === "walikelas" &&
                (masterClassError ||
                  academicYearsError ||
                  (masterClassesLoaded && !currentUser.kelasWali)))) && (
              <StudentRecoveryNotice
                key={currentUser.id}
                accountId={currentUser.id}
                showToast={showToast}
              />
            )}
            {pathname === "/setor-nilai" &&
              blockedByCatalog &&
              !isAdminRole(currentUser.role) && (
                <GradeRecoveryNotice
                  key={currentUser.id}
                  accountId={currentUser.id}
                  showToast={showToast}
                />
              )}
            {catalogReadOnly && (
              <div
                role="alert"
                className="module-panel space-y-2 border-amber-300 bg-amber-50 text-xs text-amber-900"
              >
                <p>
                  Katalog mata pelajaran mungkin belum terbaru. Tindakan yang
                  memerlukan katalog terbaru ditahan sampai katalog berhasil
                  diperiksa dan dimuat ulang.
                </p>
                {!subjectCatalogSaving && (
                  <button
                    type="button"
                    className="module-control"
                    onClick={refreshSubjectCatalog}
                  >
                    Coba muat katalog lagi
                  </button>
                )}
              </div>
            )}
            <TeacherPasswordProvider key={currentUser.id}>
              {blockedByCatalog ? (
                <div
                  role={
                    subjectCatalogError ||
                    subjectCatalogPending ||
                    (subjectCatalogReady && subjectCatalogUncertain)
                      ? "alert"
                      : "status"
                  }
                  className="module-panel space-y-2 text-sm text-amber-800"
                >
                  <p>
                    {subjectCatalogSaving
                      ? "Tunggu penyimpanan mata pelajaran selesai sebelum melanjutkan."
                      : subjectCatalogError
                        ? "Master mata pelajaran tidak dapat dimuat. Periksa koneksi atau hubungi Admin, lalu coba lagi."
                        : subjectCatalogPending
                          ? "Katalog mata pelajaran belum pasti. Periksa proses pada menu Mata Pelajaran sebelum melanjutkan."
                          : "Memuat master mata pelajaran..."}
                  </p>
                  {!subjectCatalogSaving &&
                    (subjectCatalogPending || subjectCatalogError) && (
                      <button
                        type="button"
                        className="module-control"
                        onClick={refreshSubjectCatalog}
                      >
                        Coba muat katalog lagi
                      </button>
                    )}
                </div>
              ) : waliScopeUnavailable ? (
                <p
                  role={
                    masterClassError || academicYearsError ? "alert" : "status"
                  }
                  className="module-panel text-sm text-slate-600"
                >
                  Data tahun ajaran atau kelas belum tersedia. Periksa koneksi
                  dan tahun aktif.
                </p>
              ) : noWaliClass ? (
                <p
                  role="status"
                  className="module-panel text-sm text-slate-600"
                >
                  Tidak ada penugasan wali kelas pada periode aktif. Periksa
                  tahun dan semester atau hubungi Admin.
                </p>
              ) : (
                children
              )}
            </TeacherPasswordProvider>
          </div>
        </div>
        <footer className="w-full border-t border-slate-200 bg-white py-3 px-4 text-center text-xs text-slate-500">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>
              &copy;{" "}
              {academicYearsLoaded &&
              !academicYearsError &&
              schoolSettings.tahunAjaran
                ? `${schoolSettings.tahunAjaran} `
                : ""}
              <strong>{schoolSettings.namaMadrasah || "RADISTER"}</strong>
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              RADISTER v1.0 (Next.js & Tailwind CSS)
            </span>
          </div>
        </footer>
      </main>

      {/* Toast Notifications */}
      <Toast />
      <FloatingTooltip />

      {/* Global Raport Preview & Print Modal */}
      <RaportPreviewModal />
    </div>
  );
}
