'use client';

import { useEffect, useMemo, useState } from 'react';
import { readAdminRecovery, updateAdminRecovery } from '@/lib/authApi';
import qrcode from '@/lib/vendor/qrcode-generator.cjs';
import AuthenticatorRotation from './AuthenticatorRotation';

const button = 'inline-flex max-w-full items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-left text-xs font-semibold text-brand-700 transition hover:bg-brand-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-50';
const badgeTone = {
  ready: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  pending: 'bg-amber-50 text-amber-900 ring-amber-200',
  inactive: 'bg-slate-100 text-slate-700 ring-slate-200',
};

function RecoveryMethod({ icon, title, status, tone, detail, action, onAction }) {
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-slate-200/80 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-sm text-brand-700">
          <i className={`fa-solid ${icon}`} />
        </span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${badgeTone[tone]}`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
          {status}
        </span>
      </div>
      <h3 className="mt-3 text-sm font-bold text-slate-900">{title}</h3>
      <p className="mt-1 break-words text-xs leading-relaxed text-slate-600 [overflow-wrap:anywhere]">{detail}</p>
      {action && (
        <div className="mt-auto pt-4">
          <button type="button" className={button} onClick={onAction}>
            {action}
            <i aria-hidden="true" className="fa-solid fa-arrow-right text-[10px]" />
          </button>
        </div>
      )}
    </article>
  );
}

function Field({ label, ...props }) {
  return (
    <label className="block space-y-1 text-xs font-semibold text-slate-700">
      <span>{label}</span>
      <input required className="module-control w-full" {...props} />
    </label>
  );
}

export default function AdminRecoverySettings() {
  const [status, setStatus] = useState(null);
  const [mode, setMode] = useState('');
  const [setup, setSetup] = useState(null);
  const [backup, setBackup] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const qrImage = useMemo(() => {
    if (!setup) return '';
    const qr = qrcode(0, 'M');
    qr.addData(setup.uri);
    qr.make();
    return qr.createDataURL(4, 16);
  }, [setup]);

  useEffect(() => {
    const controller = new AbortController();
    readAdminRecovery(controller.signal).then(setStatus).catch(failure => {
      if (failure.name !== 'AbortError') setError('Pengaturan pemulihan belum bisa dimuat.');
    });
    return () => controller.abort();
  }, []);

  function open(next) {
    setMode(next);
    setSetup(null);
    setMessage('');
    setError('');
  }

  function finishRotation(backupCode) {
    setMode('');
    setBackup(backupCode);
    setStatus(current => ({ ...current, kode_cadangan_aktif: true }));
    setMessage('HP baru sudah aktif. Simpan kode cadangan baru di tempat aman.');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    if (mode === 'authenticator/confirm') input.tiket = setup.tiket;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await updateAdminRecovery(mode, input);
      form.reset();
      if (mode === 'authenticator') {
        setSetup(result);
        setMode('authenticator/confirm');
      } else if (mode === 'email') {
        setMode('email/confirm');
        setMessage('Kode verifikasi sudah dikirim. Kode berlaku 5 menit.');
      } else {
        setSetup(null);
        setMode('');
        if (result?.kode_cadangan) setBackup(result.kode_cadangan);
        if (mode === 'email/confirm') setMessage('Email pemulihan sudah terverifikasi.');
        const current = await readAdminRecovery();
        setStatus(current);
      }
    } catch (failure) {
      setError(failure.status ? failure.message : 'Pengaturan pemulihan belum dapat diproses. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  const requiresPassword = mode === 'authenticator' || mode === 'backup' || mode === 'email';
  const submitLabel = {
    authenticator: 'Lanjutkan', 'authenticator/confirm': 'Aktifkan Authenticator',
    backup: 'Buat Kode Cadangan Baru', email: 'Kirim Kode ke Email', 'email/confirm': 'Verifikasi Email',
  }[mode];
  const formTitle = {
    authenticator: 'Siapkan Google Authenticator', 'authenticator/confirm': 'Konfirmasi Google Authenticator',
    backup: 'Ganti Kode Cadangan', email: 'Verifikasi Alamat Email Pemulihan', 'email/confirm': 'Masukkan Kode dari Email',
  }[mode];
  const authenticatorActive = status?.authenticator_aktif;
  const emailReady = status?.email_tersedia;
  const emailVerified = status?.email_terverifikasi;
  const emailStatus = !emailReady ? 'Pengiriman nonaktif' : emailVerified ? 'Terverifikasi' : 'Belum diverifikasi';
  const emailAction = emailVerified ? 'Ganti Email Pemulihan' : 'Verifikasi Email Pemulihan';

  return (
    <section aria-labelledby="admin-recovery-heading" className="space-y-4 rounded-[24px] border border-slate-200/80 bg-white p-4 shadow-[0_8px_24px_-18px_rgba(15,23,42,0.3)] sm:p-5">
      <div className="flex items-start gap-3 border-b border-slate-100 pb-4">
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-100 text-brand-700">
          <i className="fa-solid fa-shield-halved" />
        </span>
        <div className="min-w-0 space-y-1">
          <h2 id="admin-recovery-heading" className="text-base font-bold tracking-tight text-slate-950">Pengaturan Pemulihan Akun Admin</h2>
          <p className="text-xs leading-relaxed text-slate-600">Atur cara masuk kembali ke RADISTES jika lupa password.</p>
        </div>
      </div>
      {!status && !error && <p role="status" className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-600">Memuat pengaturan pemulihan…</p>}
      {status && !status.tersedia && <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-700">Pemulihan lewat browser belum dikonfigurasi di server.</p>}
      {status?.tersedia && !mode && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <RecoveryMethod icon="fa-mobile-screen-button" title="Google Authenticator"
            tone={authenticatorActive ? 'ready' : 'pending'} status={authenticatorActive ? 'Aktif' : 'Belum aktif'}
            detail="Kode dari aplikasi di ponsel untuk memulihkan akun."
            action={authenticatorActive ? 'Ganti HP Authenticator' : 'Siapkan Google Authenticator'}
            onAction={() => open(authenticatorActive ? 'rotate' : 'authenticator')} />
          <RecoveryMethod icon="fa-key" title="Kode Cadangan"
            tone={status.kode_cadangan_aktif ? 'ready' : authenticatorActive ? 'pending' : 'inactive'}
            status={status.kode_cadangan_aktif ? 'Tersedia' : authenticatorActive ? 'Perlu dibuat ulang' : 'Belum tersedia'}
            detail={authenticatorActive ? 'Kode sekali pakai saat email tidak bisa dibuka.' : 'Tersedia setelah Google Authenticator diaktifkan.'}
            action={authenticatorActive ? 'Buat Kode Cadangan Baru' : undefined} onAction={() => open('backup')} />
          <RecoveryMethod icon="fa-envelope" title="Email Pemulihan"
            tone={!emailReady ? 'inactive' : emailVerified ? 'ready' : 'pending'} status={emailStatus}
            detail={emailVerified || (!emailReady ? 'SMTP belum dikonfigurasi.' : 'Alamat email yang akan menerima kode pemulihan.')}
            action={authenticatorActive && emailReady ? emailAction : undefined}
            onAction={() => open('email')} />
        </div>
      )}
      {backup && (
        <div className="space-y-3 rounded-xl border border-brand-200 bg-brand-50 p-4 text-xs">
          <p>Simpan kode cadangan ini di tempat aman yang terpisah dari ponsel Authenticator. Kode hanya ditampilkan sekarang dan bisa digunakan sekali.</p>
          <code className="inline-block break-all select-all rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm font-bold text-brand-900">{backup}</code>
          <div>
            <button type="button" onClick={() => setBackup('')} className={button}>Saya Sudah Menyimpan Kode</button>
          </div>
        </div>
      )}
      {message && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">{message}</p>}
      {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-xs text-rose-800">{error}</p>}
      {mode === 'rotate' && <AuthenticatorRotation onClose={() => open('')} onComplete={finishRotation} />}
      {mode && mode !== 'rotate' && (
        <form key={mode} onSubmit={submit} method="post" aria-labelledby="recovery-form-heading" className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
          <h3 id="recovery-form-heading" className="text-sm font-semibold text-slate-900">{formTitle}</h3>
          {mode === 'email' && (
            <p className="text-xs text-slate-600">Masukkan password yang biasa Anda pakai untuk masuk ke RADISTES dan kode terbaru dari Google Authenticator. Langkah ini hanya untuk mendaftarkan alamat penerima kode.</p>
          )}
          {mode === 'email/confirm' && <p className="text-xs text-slate-600">Buka kotak masuk email, lalu masukkan 6 angka dari pesan RADISTES.</p>}
          {mode === 'backup' && <p className="text-xs text-slate-600">Gunakan kode Authenticator yang baru berganti.</p>}
          {setup && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
              <img src={qrImage} alt="QR penyiapan Google Authenticator" className="h-40 w-40 rounded-lg" />
              <div className="min-w-0 space-y-2">
                <p>Pindai QR dengan Google Authenticator, lalu masukkan kode 6 digit dari aplikasi.</p>
                <p>Jika perlu memasukkan kunci secara manual, pilih pengaturan berbasis waktu.</p>
                <code className="block break-all select-all font-bold">{setup.kunci}</code>
              </div>
            </div>
          )}
          <div className={`grid gap-3 ${mode === 'email' ? 'sm:grid-cols-2 lg:grid-cols-3' : mode === 'backup' ? 'sm:grid-cols-2' : 'max-w-sm'}`}>
            {requiresPassword && <Field label="Password RADISTES Saat Ini" name="password" type="password" autoComplete="current-password" disabled={busy} />}
            {mode === 'email' && <Field label="Alamat Email Penerima Kode" name="email" type="email" autoComplete="email" maxLength={254} disabled={busy} />}
            {mode !== 'authenticator' && <Field label={mode === 'email/confirm' ? 'Kode dari email' : 'Kode Google Authenticator'}
              name="kode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" disabled={busy} />}
          </div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
            <button type="button" disabled={busy} onClick={() => open('')} className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Batal</button>
            <button type="submit" disabled={busy} className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-50">{busy ? 'Memproses…' : submitLabel}</button>
          </div>
        </form>
      )}
    </section>
  );
}
