"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useApp } from "@/context/AppContext";

export default function Sidebar({ collapsed }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { currentUser, logout, isSuperAdmin, isWaliKelas, isGuruMapelOnly } =
    useApp();

  // Susun daftar menu sesuai Hak Akses Role
  const ALL_MENU_ITEMS = [
    {
      key: "dashboard",
      title: "Dashboard",
      icon: "fa-chart-pie",
      path: "/",
      visible: true,
    },
    {
      key: "data-master",
      title: "Data Master",
      visible: isSuperAdmin || isWaliKelas,
      children: [
        {
          key: "data-siswa",
          title: "Data Siswa",
          icon: "fa-users",
          path: "/data-siswa",
          visible: isSuperAdmin || isWaliKelas,
        },
        {
          key: "wali-kelas",
          title: "Wali Kelas",
          icon: "fa-user-tie",
          path: "/wali-kelas",
          visible: isSuperAdmin,
        },
        {
          key: "alumni",
          title: "Alumni",
          icon: "fa-user-graduate",
          path: "/alumni",
          visible: isSuperAdmin,
        },
        {
          key: "guru-mapel",
          title: "Guru Mapel",
          icon: "fa-chalkboard-user",
          path: "/guru-mapel",
          visible: isSuperAdmin,
        },
        {
          key: "guru-nonaktif",
          title: "Guru Nonaktif",
          icon: "fa-user-slash",
          path: "/guru-mapel?status=nonaktif",
          visible: isSuperAdmin,
        },
        {
          key: "mata-pelajaran",
          title: "Mata Pelajaran",
          icon: "fa-book-open",
          path: "/mata-pelajaran",
          visible: isSuperAdmin,
        },
      ],
    },
    {
      key: "penilaian-raport",
      title: "Penilaian & Raport",
      visible: true,
      children: [
        {
          key: "setor-nilai",
          title: "Setor Nilai",
          icon: "fa-file-excel",
          path: "/setor-nilai",
          badge: isGuruMapelOnly ? "Utama" : null,
          visible: true,
        },
        {
          key: "leger",
          title: "Leger",
          icon: "fa-table-list",
          path: "/leger",
          badge: isWaliKelas ? currentUser.kelasWali : null,
          // Guru Mapel murni TIDAK BOLEH mengakses halaman Leger Raport!
          visible: !isGuruMapelOnly,
        },
        {
          key: "cetak-raport",
          title: "Raport",
          icon: "fa-print",
          path: "/cetak-raport",
          badge: isWaliKelas ? currentUser.kelasWali : null,
          // Guru Mapel murni TIDAK BOLEH mencetak raport kelas!
          visible: !isGuruMapelOnly,
        },
        {
          key: "nilai-terbaik",
          title: "Nilai Terbaik",
          icon: "fa-trophy",
          path: "/nilai-terbaik",
          visible: true,
        },
      ],
    },
    {
      key: "pengaturan",
      title: "Pengaturan",
      visible: isSuperAdmin || isWaliKelas,
      children: [
        {
          key: "pengaturan-umum",
          title: "Settings Raport",
          icon: "fa-gear",
          path: "/pengaturan",
          visible: true,
        },
        {
          key: "master-kelas",
          title: "Kelas & Tahun Ajaran",
          icon: "fa-school",
          path: "/master-kelas",
          visible: isSuperAdmin,
        },
      ],
    },
  ];

  const visibleMenus = ALL_MENU_ITEMS.filter((m) => m.visible)
    .map((m) =>
      m.children
        ? { ...m, children: m.children.filter((c) => c.visible !== false) }
        : m,
    )
    .filter((m) => !m.children || m.children.length > 0);

  function renderMenuLink(item) {
    const itemPath = item.path.split("?")[0];
    const inactiveView = pathname === "/guru-mapel" && searchParams.get("status") === "nonaktif";
    const isActive =
      (item.path.includes("status=nonaktif") ? inactiveView : !inactiveView &&
        (pathname === itemPath || (itemPath !== "/" && pathname.startsWith(itemPath))));
    const activeClass = isActive
      ? "bg-brand-600/20 text-white font-bold border border-brand-500/40 shadow-2xs"
      : "text-slate-300 hover:bg-slate-800/80 font-medium hover:text-white border border-transparent";
    const iconColor = isActive ? "text-brand-400" : "text-slate-400";

    return (
      <Link
        key={item.key}
        href={item.path}
        aria-label={item.title}
        data-tooltip={collapsed ? item.title : undefined}
        aria-current={isActive ? "page" : undefined}
        className={`flex items-center gap-2 rounded-xl text-xs transition shrink-0 ${collapsed ? "aspect-square w-full justify-center p-0" : "justify-between px-3 py-2"} ${activeClass}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <i
            aria-hidden="true"
            className={`fa-solid ${item.icon} w-4 text-center text-sm ${iconColor}`}
          ></i>
          {!collapsed && (
            <span className="whitespace-nowrap">{item.title}</span>
          )}
        </div>

        {!collapsed && item.badge && (
          <span className="hidden md:inline-block text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/30">
            {item.badge}
          </span>
        )}

        {!collapsed && item.notifCount > 0 && (
          <span className="ml-auto bg-emerald-500 text-white text-[10px] font-black px-1.5 py-0.2 rounded-full shadow-2xs">
            {item.notifCount}
          </span>
        )}
      </Link>
    );
  }

  return (
    <aside
      className={`sticky top-0 z-30 flex h-dvh shrink-0 flex-col border-r border-slate-800 bg-slate-900 text-slate-200 transition-[width] duration-200 print:hidden ${collapsed ? "w-16" : "w-56"}`}
    >
      {/* Header Logo RADISTER */}
      <Link
        href="/"
        aria-label="RADISTER"
        data-tooltip={collapsed ? "RADISTER v1.0" : undefined}
        className={`flex h-[57px] shrink-0 items-center border-b border-slate-800 transition hover:bg-slate-800/40 ${collapsed ? "justify-center px-2" : "gap-2.5 px-3.5"}`}
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl">
          <img
            src="/logo/Ikon Dokumen Pendidikan Berpita Orbital.png"
            alt=""
            className="h-full w-full scale-[1.35] object-contain"
          />
        </div>
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold leading-tight tracking-wide text-white">
                RADISTER
              </span>
              <span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                v1.0
              </span>
            </div>
            <p className="mt-0.5 truncate text-[10px] text-slate-400">
              Raport Digital STS
            </p>
          </div>
        )}
      </Link>

      <nav
        id="radister-sidebar-menu"
        aria-label="Menu utama"
        className="custom-scrollbar flex min-h-0 flex-1 flex-col gap-1 overflow-x-hidden overflow-y-auto p-2.5"
      >
        {/* Info Pengguna Aktif */}
        {!collapsed && (
          <div className="p-2.5 mb-1 rounded-xl bg-slate-800/70 border border-slate-700/70">
            <span className="text-[10px] text-slate-400 font-semibold block mb-0.5">
              Guru yang Login:
            </span>
            <div className="font-bold text-xs text-white truncate flex items-center gap-1.5">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isSuperAdmin
                    ? "bg-purple-400"
                    : isWaliKelas
                      ? "bg-amber-400"
                      : "bg-emerald-400"
                }`}
              ></span>
              <span className="truncate">{currentUser?.nama || "Guru"}</span>
            </div>
            <p className="pl-3.5 text-[10px] font-semibold text-brand-300 mt-0.5 truncate">
              {currentUser?.badge || "-"}
            </p>
          </div>
        )}

        {visibleMenus.map((item) =>
          item.children ? (
            <div
              key={item.key}
              role="group"
              aria-label={item.title}
              className="my-1 flex shrink-0 flex-col items-stretch gap-1"
            >
              {collapsed ? (
                <hr className="mx-2 my-1 border-slate-800" />
              ) : (
                <p className="flex items-center gap-2 whitespace-nowrap px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-slate-400 after:h-px after:flex-1 after:bg-slate-700/80 after:content-['']">
                  {item.title}
                </p>
              )}
              {item.children.map(renderMenuLink)}
            </div>
          ) : (
            renderMenuLink(item)
          ),
        )}

        {/* Tombol Logout Sesuai ExamLAN Pro */}
        <button
          type="button"
          onClick={logout}
          className={`flex items-center gap-2.5 rounded-xl text-xs text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 font-medium transition w-full text-left cursor-pointer ${collapsed ? "aspect-square justify-center p-0" : "px-3 py-2"}`}
          data-tooltip="Keluar dari Akun"
          aria-label="Keluar dari Akun"
        >
          <i
            aria-hidden="true"
            className="fa-solid fa-right-from-bracket w-4 text-center text-sm text-rose-400"
          ></i>
          {!collapsed && "Logout"}
        </button>
      </nav>
    </aside>
  );
}
