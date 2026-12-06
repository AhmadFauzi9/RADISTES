'use client';

import React, { useEffect, useState } from 'react';
import Header from './Header';
import Sidebar from './Sidebar';
import Toast from '../common/Toast';
import FloatingTooltip from '../common/FloatingTooltip';
import RaportPreviewModal from '../raport/RaportPreviewModal';
import LoginScreen from '../auth/LoginScreen';
import { TeacherPasswordProvider } from '../auth/TeacherPasswordCell';
import { useApp } from '@/context/AppContext';
import { usePathname } from 'next/navigation';

export default function AppLayout({ children }) {
  const { currentUser, isAuthLoaded, isPreviewOpen, previewStudent } = useApp();
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setSidebarCollapsed(true);
  }, []);

  if (pathname === '/setup' || pathname === '/lupa-password') return children;

  // Tunggu inisialisasi auth
  if (!isAuthLoaded) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white text-xs">
        <i className="fa-solid fa-spinner fa-spin text-2xl mr-2 text-brand-500"></i>
        <span>Memuat RADISTES...</span>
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

  // Jika sudah login, tampilkan aplikasi utama
  return (
    <div
      data-raport-preview={isPreviewOpen && previewStudent ? '' : undefined}
      className="radistes-layout bg-slate-50 text-slate-800 font-sans min-h-screen flex m-0 p-0"
    >
      <Sidebar collapsed={sidebarCollapsed} />
      <main className="min-w-0 flex-1">
        <Header sidebarCollapsed={sidebarCollapsed} onToggleSidebar={() => setSidebarCollapsed(value => !value)} />
        <div className="radistes-main-content w-full px-3 py-5 sm:px-6 lg:px-8">
          <div className="radistes-content min-w-0 space-y-4">
            <TeacherPasswordProvider key={currentUser.id}>{children}</TeacherPasswordProvider>
          </div>
        </div>
      <footer className="w-full border-t border-slate-200 bg-white py-3 px-4 text-center text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>&copy; 2025/2026 <strong>MTs AL AMIRIYYAH</strong> - Blokagung Banyuwangi. All rights reserved.</span>
          <span className="text-[11px] text-slate-400 font-mono">RADISTES v1.0 (Next.js & Tailwind CSS)</span>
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
