'use client';

import AdminRecoverySettings from '@/components/auth/AdminRecoverySettings';
import { useApp } from '@/context/AppContext';

export default function KeamananAkunPage() {
  const { currentUser, isSuperAdmin } = useApp();
  if (!currentUser) return null;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Keamanan Akun</h1>
      {isSuperAdmin ? (
        <AdminRecoverySettings key={currentUser.id} />
      ) : (
        <p className="text-sm text-slate-600">Pengaturan pemulihan akun hanya tersedia untuk Admin.</p>
      )}
    </div>
  );
}
