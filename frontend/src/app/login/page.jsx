'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import LoginScreen from '@/components/auth/LoginScreen';
import { useApp } from '@/context/AppContext';

export default function LoginPage() {
  const { currentUser, isAuthLoaded } = useApp();
  const router = useRouter();

  useEffect(() => {
    if (isAuthLoaded && currentUser) {
      router.replace('/');
    }
  }, [currentUser, isAuthLoaded, router]);

  if (currentUser) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-xs text-slate-500">
        <i aria-hidden="true" className="fa-solid fa-spinner fa-spin mr-2 text-brand-600" />
        <span>Memuat dashboard...</span>
      </div>
    );
  }

  return <LoginScreen />;
}
