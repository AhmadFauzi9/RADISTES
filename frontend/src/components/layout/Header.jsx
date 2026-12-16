"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "@/context/AppContext";
import { quickSearch } from "@/lib/quickSearch";

const dropdownPanel =
  "absolute right-0 z-50 mt-2 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white text-slate-800 shadow-xl";

function AccountAvatar({ photoUrl, initials, className }) {
  const [failedUrl, setFailedUrl] = useState(null);

  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-bold ${className}`}
    >
      {photoUrl && photoUrl !== failedUrl ? (
        <img
          src={photoUrl}
          alt=""
          onError={() => setFailedUrl(photoUrl)}
          className="h-full w-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
}

export default function Header({ sidebarCollapsed, onToggleSidebar }) {
  const pathname = usePathname();
  const {
    currentUser,
    logout,
    isSuperAdmin,
    isWaliKelas,
    pendingSubmissions,
    refreshSubmissionNotices,
    markNoticeRead,
    readingSubmissionId,
    submissionNoticeError,
    submissionNoticeLoading,
    allClasses,
    allMapel,
    legerByClass,
  } = useApp();

  const [navSearch, setNavSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchResults = quickSearch(
    navSearch,
    currentUser,
    allClasses,
    legerByClass,
    allMapel,
  );
  const [openDropdown, setOpenDropdown] = useState(null);
  const actionsRef = useRef(null);
  const notificationButtonRef = useRef(null);
  const accountButtonRef = useRef(null);
  const accountName = currentUser?.nama || currentUser?.username || "";
  const accountInitials = accountName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join("")
    .toUpperCase();
  const avatarTone = isSuperAdmin
    ? "border-purple-200 bg-purple-100 text-purple-700"
    : isWaliKelas
      ? "border-brand-200 bg-brand-100 text-brand-700"
      : "border-emerald-200 bg-emerald-100 text-emerald-700";

  useEffect(() => {
    if (!openDropdown) return;

    function closeOutside(event) {
      if (!actionsRef.current?.contains(event.target)) setOpenDropdown(null);
    }

    function closeWithEscape(event) {
      if (event.key !== "Escape") return;
      setOpenDropdown(null);
      const trigger =
        openDropdown === "account" ? accountButtonRef : notificationButtonRef;
      trigger.current?.focus();
    }

    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeWithEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeWithEscape);
    };
  }, [openDropdown]);

  function toggleDropdown(name) {
    setOpenDropdown((previous) => (previous === name ? null : name));
  }

  return (
    <header className="bg-white text-slate-800 border-b border-slate-200 shadow-2xs sticky top-0 z-40">
      <div className="w-full pl-2 pr-3 sm:pr-6 lg:pr-8 py-2.5 flex justify-between items-center gap-2 sm:gap-4">
        {/* Toggle Sidebar & Form Search */}
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-expanded={!sidebarCollapsed}
            aria-controls="radister-sidebar-menu"
            aria-label={
              sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"
            }
            data-tooltip={
              sidebarCollapsed ? "Perluas sidebar" : "Ciutkan sidebar"
            }
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-600"
          >
            <i
              aria-hidden="true"
              className={`fa-solid ${sidebarCollapsed ? "fa-angles-right" : "fa-angles-left"} text-xs`}
            />
          </button>
          <form
            onSubmit={(e) => e.preventDefault()}
            role="search"
            className="relative min-w-0 flex-1 max-w-md"
          >
            <i
              aria-hidden="true"
              className="fa-solid fa-magnifying-glass pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400"
            />
            <input
              type="search"
              value={navSearch}
              onChange={(e) => setNavSearch(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setNavSearch("");
                  event.currentTarget.blur();
                }
              }}
              placeholder="Cari nama, NISN, kelas, atau mapel..."
              aria-label="Pencarian cepat"
              aria-describedby={
                searchFocused && navSearch.trim()
                  ? "quick-search-results"
                  : undefined
              }
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-700 placeholder:text-slate-400 outline-none transition focus:border-brand-500 focus:bg-white focus:ring-2 focus:ring-brand-500/20"
            />
            {searchFocused && navSearch.trim() && (
              <div
                id="quick-search-results"
                role="status"
                aria-live="polite"
                className="absolute left-0 top-full z-50 mt-2 w-full min-w-[240px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-xl"
              >
                <p className="mb-2 text-[11px] text-slate-500">
                  Hanya mencari data yang telah dimuat untuk akun dan periode
                  ini.
                </p>
                {searchResults.length === 0 ? (
                  <p>Tidak ada hasil pada data yang dimuat.</p>
                ) : (
                  <>
                    <ul className="max-h-60 space-y-1 overflow-y-auto">
                      {searchResults.slice(0, 8).map((item) => (
                        <li
                          key={item.key}
                          className="rounded-lg bg-slate-50 px-2 py-1.5"
                        >
                          <span className="block font-bold">{item.label}</span>
                          <span className="text-[11px] text-slate-500">
                            {item.detail}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {searchResults.length > 8 && (
                      <p className="mt-2 text-[11px] text-slate-500">
                        Menampilkan 8 dari {searchResults.length} hasil.
                        Persempit pencarian.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </form>
        </div>

        {/* Notifikasi, profil, dan keluar */}
        <div
          ref={actionsRef}
          className="relative flex shrink-0 items-center gap-2 sm:gap-3"
        >
          {/* Notifikasi Setoran Guru Mapel */}
          {(isSuperAdmin || isWaliKelas) && (
            <div className="sm:relative">
              <button
                type="button"
                ref={notificationButtonRef}
                onClick={() => {
                  if (openDropdown !== "notifications")
                    refreshSubmissionNotices();
                  toggleDropdown("notifications");
                }}
                className="relative cursor-pointer rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                data-tooltip="Notifikasi Setoran Nilai Masuk"
                aria-label="Notifikasi Setoran Nilai Masuk"
                aria-expanded={openDropdown === "notifications"}
              >
                <i
                  aria-hidden="true"
                  className="fa-solid fa-bell text-sm sm:text-base"
                ></i>
                {!submissionNoticeLoading &&
                  !submissionNoticeError &&
                  pendingSubmissions.length > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-rose-600 px-1 text-center text-[9px] font-bold text-white ring-2 ring-white">
                      {pendingSubmissions.length > 99
                        ? "99+"
                        : pendingSubmissions.length}
                    </span>
                  )}
                {!submissionNoticeLoading && submissionNoticeError && (
                  <span
                    aria-label="Notifikasi gagal dimuat"
                    className="absolute -top-1 -right-1 grid h-4 w-4 place-items-center rounded-full bg-rose-600 text-[10px] font-bold text-white ring-2 ring-white"
                  >
                    !
                  </span>
                )}
              </button>

              {openDropdown === "notifications" && (
                <div
                  className={`${dropdownPanel} top-full w-72 space-y-2 p-3 animate-in fade-in zoom-in-95 duration-150 sm:w-80`}
                >
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <h4 className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <i className="fa-solid fa-inbox text-brand-600"></i>{" "}
                      Setoran Belum Dibaca
                    </h4>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
                      {submissionNoticeLoading
                        ? "Memuat..."
                        : submissionNoticeError
                          ? "Tidak tersedia"
                          : `${pendingSubmissions.length} Belum Dibaca`}
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    Status baca berlaku untuk akun Anda pada periode ini.
                  </p>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto custom-scrollbar">
                    {submissionNoticeLoading && (
                      <p role="status" className="text-xs text-slate-500">
                        Memuat setoran...
                      </p>
                    )}
                    {!submissionNoticeLoading && submissionNoticeError && (
                      <p role="alert" className="text-xs text-rose-700">
                        {submissionNoticeError}
                      </p>
                    )}
                    {!submissionNoticeLoading &&
                      !submissionNoticeError &&
                      pendingSubmissions.length === 0 && (
                        <p className="text-xs text-slate-500">
                          Tidak ada setoran yang belum dibaca.
                        </p>
                      )}
                    {!submissionNoticeLoading &&
                      !submissionNoticeError &&
                      pendingSubmissions.map((sub) => (
                        <div
                          key={sub.id}
                          className="p-2 rounded-xl bg-slate-50 border border-slate-200/60 hover:bg-slate-100 transition text-left text-xs"
                        >
                          <div className="flex justify-between items-start">
                            <span className="font-bold text-brand-700">
                              {sub.mapelName}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(sub.waktu).toLocaleString("id-ID")}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 mt-0.5">
                            Guru: {sub.guru}
                          </p>
                          <div className="flex items-center justify-between mt-1 text-[10px] text-slate-500">
                            <span>
                              {sub.count} Siswa {sub.kelasId}
                            </span>
                            <button
                              type="button"
                              disabled={Boolean(readingSubmissionId)}
                              onClick={() => markNoticeRead(sub.id)}
                              className="font-semibold text-brand-700 hover:text-brand-900 disabled:opacity-50"
                              aria-label={`Tandai setoran ${sub.mapelName} ${sub.kelasId} dibaca`}
                            >
                              {readingSubmissionId === sub.id
                                ? "Menyimpan..."
                                : "Tandai dibaca"}
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                  <Link
                    href="/setor-nilai"
                    onClick={() => setOpenDropdown(null)}
                    className="block text-center text-xs font-bold text-brand-600 hover:text-brand-800 pt-1"
                  >
                    Buka Portal Setor Nilai →
                  </Link>
                </div>
              )}
            </div>
          )}

          {currentUser && (
            <div className="relative">
              <button
                ref={accountButtonRef}
                type="button"
                onClick={() => toggleDropdown("account")}
                aria-label="Informasi akun"
                aria-expanded={openDropdown === "account"}
                aria-controls={
                  openDropdown === "account"
                    ? "navbar-account-details"
                    : undefined
                }
                className="flex cursor-pointer items-center gap-2 rounded-xl py-1.5 pl-1.5 pr-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              >
                <AccountAvatar
                  photoUrl={currentUser.foto_url}
                  initials={accountInitials}
                  className={`h-7 w-7 border-2 ${avatarTone}`}
                />
                <span className="max-w-20 truncate sm:max-w-36">
                  {currentUser.username || accountName}
                </span>
                <i
                  aria-hidden="true"
                  className={`fa-solid fa-chevron-down text-[10px] text-slate-400 transition-transform ${openDropdown === "account" ? "rotate-180" : ""}`}
                />
              </button>

              {openDropdown === "account" && (
                <div
                  id="navbar-account-details"
                  className={`${dropdownPanel} w-56 p-2`}
                >
                  <div className="flex items-center gap-2.5 border-b border-slate-100 px-2 pb-3 pt-2">
                    <AccountAvatar
                      photoUrl={currentUser.foto_url}
                      initials={accountInitials}
                      className="h-9 w-9 bg-brand-100 text-sm text-brand-700"
                    />
                    <div className="min-w-0 break-words leading-tight">
                      <p className="text-xs font-bold text-slate-900">
                        {accountName}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-600">
                        {currentUser.role === "superadmin" ? "Superadmin" : isSuperAdmin ? "Admin" : currentUser.badge}
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/profil"
                    onClick={() => setOpenDropdown(null)}
                    className="mt-1 flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-slate-700 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500"
                  >
                    <i aria-hidden="true" className="fa-solid fa-user" />
                    Profil
                  </Link>
                  {isSuperAdmin && (
                    <>
                      <Link
                        href="/keamanan-akun"
                        onClick={() => setOpenDropdown(null)}
                        aria-current={
                          pathname === "/keamanan-akun" ? "page" : undefined
                        }
                        className="mt-1 flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-slate-700 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700"
                      >
                        <i
                          aria-hidden="true"
                          className="fa-solid fa-shield-halved"
                        />
                        Keamanan Akun
                      </Link>
                      <Link
                        href="/riwayat-aktivitas"
                        onClick={() => setOpenDropdown(null)}
                        aria-current={
                          pathname === "/riwayat-aktivitas" ? "page" : undefined
                        }
                        className="mt-1 flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold text-slate-700 transition hover:bg-brand-50 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-500 aria-[current=page]:bg-brand-50 aria-[current=page]:text-brand-700"
                      >
                        <i
                          aria-hidden="true"
                          className="fa-solid fa-clock-rotate-left"
                        />
                        Aktivitas Akun
                      </Link>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={logout}
                    aria-label="Keluar dari akun (Logout)"
                    className="mt-1 flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left text-xs font-semibold text-rose-700 transition hover:bg-rose-50 hover:text-rose-800 focus-visible:outline-2 focus-visible:outline-rose-500"
                  >
                    <i
                      aria-hidden="true"
                      className="fa-solid fa-right-from-bracket"
                    />
                    Logout
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
