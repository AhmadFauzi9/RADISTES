'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { readRecoveryOptions, requestRecoveryEmail, resetAdminPassword } from '@/lib/authApi';
import { newPasswordError, passwordMinLength } from '@/lib/passwordPolicy';

const primaryButton = 'rounded-xl bg-brand-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-brand-700 disabled:opacity-50';

export default function LupaPasswordPage() {
  const [options, setOptions] = useState(null);
  const [username, setUsername] = useState('');
  const [method, setMethod] = useState('cadangan');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    readRecoveryOptions(controller.signal).then((result) => {
      setOptions(result);
      if (result.email_tersedia) setMethod('email');
    }).catch((failure) => {
      if (failure.name !== 'AbortError') setError('Pemulihan akun tidak dapat dihubungi. Coba lagi nanti.');
    });
    return () => controller.abort();
  }, []);

  async function sendCode() {
    if (busy || !username.trim()) return;
    setBusy(true);
    setError('');
    try {
      await requestRecoveryEmail(username);
      setSent(true);
    } catch (failure) {
      setError(failure.status ? failure.message : 'Kode belum bisa diminta. Coba lagi nanti.');
    } finally {
      setBusy(false);
    }
  }

  async function reset(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    const passwordError = newPasswordError(input.password_baru);
    if (passwordError || input.password_baru !== input.konfirmasi) {
      setError(passwordError || 'Konfirmasi password belum sama.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await resetAdminPassword({ username, metode: method, authenticator: input.authenticator, kode: input.kode, password_baru: input.password_baru });
      form.reset();
      setComplete(true);
    } catch (failure) {
      setError(failure.status ? failure.message : 'Reset belum selesai. Periksa koneksi dan coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <h1 className="mb-4 text-lg font-bold text-slate-950">Reset Password Admin</h1>
        {error && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{error}</p>}
        {complete ? (
          <p role="status" className="mb-4 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800">Password berhasil direset. Masuk kembali dengan password baru.</p>
        ) : options?.tersedia ? (
          <form method="post" onSubmit={reset} className="grid gap-3 text-xs text-slate-700">
            <label className="space-y-1 font-semibold">
              <span>Username</span>
              <input name="username" required autoComplete="username" value={username} disabled={busy}
                onChange={event => { setUsername(event.target.value); setSent(false); }} className="module-control w-full" />
            </label>
            {options.email_tersedia && (
              <label className="space-y-1 font-semibold">
                <span>Kode pendamping</span>
                <select className="module-control w-full" disabled={busy} value={method} onChange={event => { setMethod(event.target.value); setSent(false); }}>
                  <option value="email">Kode email</option>
                  <option value="cadangan">Kode cadangan</option>
                </select>
              </label>
            )}
            {method === 'email' && (
              <div className="space-y-2">
                <button type="button" disabled={busy || !username.trim()} onClick={sendCode} className="rounded-lg border border-brand-200 px-3 py-2 font-semibold text-brand-700 disabled:opacity-50">{sent ? 'Kirim ulang kode email' : 'Kirim kode email'}</button>
                {sent && <p role="status">Jika akun memiliki email pemulihan yang terverifikasi, kode akan dikirim ke sana.</p>}
              </div>
            )}
            <label className="space-y-1 font-semibold">
              <span>Kode Google Authenticator</span>
              <input name="authenticator" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className="module-control w-full" />
            </label>
            <label className="space-y-1 font-semibold">
              <span>{method === 'email' ? 'Kode email' : 'Kode cadangan'}</span>
              <input key={method} name="kode" required inputMode={method === 'email' ? 'numeric' : 'text'} autoComplete={method === 'email' ? 'one-time-code' : 'off'} maxLength={method === 'email' ? 6 : 32} className="module-control w-full" />
            </label>
            <label className="space-y-1 font-semibold">
              <span>Password baru</span>
              <input name="password_baru" type="password" autoComplete="new-password" required minLength={passwordMinLength} className="module-control w-full" />
            </label>
            <label className="space-y-1 font-semibold">
              <span>Konfirmasi password baru</span>
              <input name="konfirmasi" type="password" autoComplete="new-password" required className="module-control w-full" />
            </label>
            <button type="submit" disabled={busy} className={primaryButton}>Reset Password</button>
            <p className="text-slate-600">Jika perangkat Authenticator hilang, hubungi pengelola server RADISTES.</p>
          </form>
        ) : options ? (
          <p className="mb-4 text-xs text-slate-700">Pemulihan lewat browser belum tersedia. Hubungi pengelola server RADISTES.</p>
        ) : !error && <p role="status" className="text-xs text-slate-600">Memeriksa opsi pemulihan…</p>}
        <Link href="/login" className="mt-4 inline-block text-xs font-semibold text-brand-700 hover:underline">Kembali ke Login</Link>
      </div>
    </main>
  );
}
