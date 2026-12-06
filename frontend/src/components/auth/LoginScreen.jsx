'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import { readSetupStatus } from '@/lib/authApi';

export default function LoginScreen() {
  const { loginGuru, schoolSettings, sessionExpired } = useApp();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [canSetup, setCanSetup] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    readSetupStatus(controller.signal).then(status => setCanSetup(status.available)).catch(() => {});
    return () => controller.abort();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!username.trim() || !password || isSigningIn) return;
    setError('');
    setIsSigningIn(true);
    try {
      await loginGuru(username.trim(), password);
    } catch (failure) {
      setError(failure.status ? failure.message : 'Server RADISTES belum bisa dihubungi. Coba lagi.');
    } finally {
      setIsSigningIn(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4 selection:bg-brand-500 selection:text-white">
      
      {/* Card Login Bersih Persis ExamLAN Pro */}
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header Gelap */}
        <div className="bg-slate-950 p-6 text-center text-white">
          <div className="w-12 h-12 bg-brand-600 rounded-2xl mx-auto flex items-center justify-center text-xl shadow-md border border-brand-500/30 mb-2.5">
            <i className="fa-solid fa-book-open-reader"></i>
          </div>
          <h2 className="text-lg font-black tracking-tight flex items-center justify-center gap-1.5">
            <span>RADISTES</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            {schoolSettings.namaMadrasah}
          </p>
        </div>

        {/* Form Login Sederhana (Tanpa Opsi Role) */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {sessionExpired && (
            <p role="status" className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Sesi Anda telah berakhir. Silakan masuk kembali.
            </p>
          )}
          
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
              Username
            </label>
            <input
              type="text"
              name="username"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masukkan username guru..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-brand-500 outline-none transition"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
              Password
            </label>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan password..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-brand-500 outline-none font-mono transition"
            />
          </div>

          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}

          {/* Tombol Masuk */}
          <button
            type="submit"
            disabled={isSigningIn}
            className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold shadow-md transition flex items-center justify-center gap-2 cursor-pointer mt-2 disabled:opacity-60"
          data-tooltip="Masuk ke Dashboard"
          aria-label="Masuk ke Dashboard"
          >
            <i aria-hidden="true" className={`fa-solid ${isSigningIn ? 'fa-spinner fa-spin' : 'fa-right-to-bracket'}`} /> Login
          </button>

          <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 border-t border-slate-100 pt-2">
            <Link href="/lupa-password" className="text-xs font-semibold text-brand-700 hover:underline">Lupa Password Admin</Link>
            {canSetup && (
              <Link href="/setup" className="text-xs font-semibold text-brand-700 hover:underline">Setup Admin pertama</Link>
            )}
          </div>

        </form>

        <div className="bg-slate-50 border-t border-slate-100 py-2.5 px-4 text-center text-[10px] text-slate-400">
          RADISTES v1.0 • Portal Raport Tengah Semester
        </div>

      </div>

    </div>
  );
}
