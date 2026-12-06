'use client';

import { useEffect, useRef, useState } from 'react';
import { updateAdminRecovery } from '@/lib/authApi';
import qrcode from '@/lib/vendor/qrcode-generator.cjs';

const stepTitles = ['Verifikasi di HP lama', 'Hubungkan HP baru'];
const primaryButton = 'rounded-lg bg-brand-600 px-3 py-2 text-xs font-semibold text-white transition enabled:hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500';

export default function AuthenticatorRotation({ onClose, onComplete }) {
  const [setup, setSetup] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const step = setup ? 1 : 0;
  const heading = useRef(null);

  useEffect(() => {
    heading.current?.focus();
  }, [step]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    setError('');
    setBusy(true);
    try {
      if (setup) {
        const result = await updateAdminRecovery('authenticator/rotate/confirm', { tiket: setup.tiket, kode: input.kode });
        onComplete(result.kode_cadangan);
      } else {
        const result = await updateAdminRecovery('authenticator/rotate', input);
        const qr = qrcode(0, 'M');
        qr.addData(result.uri);
        qr.make();
        setSetup({ ...result, image: qr.createDataURL(4, 16) });
      }
      form.reset();
    } catch (failure) {
      setError(failure.status ? failure.message : 'Penggantian HP belum dapat diproses. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="authenticator-rotation-title" className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5">
      <div className="space-y-1">
        <h3 id="authenticator-rotation-title" className="text-sm font-semibold text-slate-900">Ganti HP Authenticator</h3>
        <p className="text-xs text-slate-600">Kode dari HP lama tetap aktif sampai HP baru berhasil dikonfirmasi.</p>
      </div>
      <ol aria-label="Langkah penggantian HP" className="grid gap-2 sm:grid-cols-2">
        {stepTitles.map((title, index) => (
          <li key={title} aria-current={step === index ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${step === index ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-600'}`}>
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white" aria-hidden="true">{index + 1}</span>
            {title}
          </li>
        ))}
      </ol>
      <form key={step} method="post" onSubmit={submit} className="space-y-3" aria-labelledby="authenticator-rotation-step">
        <h4 id="authenticator-rotation-step" ref={heading} tabIndex={-1} className="text-sm font-semibold text-slate-900">{stepTitles[step]}</h4>
        {!setup ? (
          <>
            <p className="text-xs text-slate-600">Siapkan password RADISTES dan kode 6 digit yang sedang tampil di HP lama.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <RotationField label="Password RADISTES Saat Ini" type="password" name="password" autoComplete="current-password" maxLength={1024} disabled={busy} />
              <CodeField label="Kode Authenticator dari HP Lama" disabled={busy} />
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
              <img src={setup.image} alt="QR Authenticator untuk HP baru" className="h-40 w-40 rounded-lg" />
              <div className="min-w-0 space-y-2">
                <p>Pindai dengan Authenticator di HP baru, lalu masukkan kode yang muncul. QR ini berlaku 10 menit.</p>
                <p>Jika perlu memasukkan kunci secara manual, pilih pengaturan berbasis waktu.</p>
                <code className="block break-all select-all font-bold">{setup.kunci}</code>
              </div>
            </div>
            <div className="max-w-sm"><CodeField label="Kode Authenticator dari HP Baru" disabled={busy} /></div>
            <p className="text-xs text-slate-600">Setelah dikonfirmasi, kode dari HP lama berhenti berlaku dan RADISTES menampilkan kode cadangan baru.</p>
          </>
        )}
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
          <button type="button" className={secondaryButton} disabled={busy} onClick={onClose}>Batal</button>
          {setup && <button type="button" className={secondaryButton} disabled={busy} onClick={() => { setSetup(null); setError(''); }}>Kembali</button>}
          <button type="submit" className={primaryButton} disabled={busy}>{busy ? 'Memproses…' : setup ? 'Konfirmasi HP Baru' : 'Verifikasi HP Lama'}</button>
        </div>
      </form>
    </section>
  );
}

function CodeField({ label, disabled }) {
  return <RotationField label={label} name="kode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" disabled={disabled} />;
}

function RotationField({ label, ...props }) {
  return (
    <label className="block space-y-1 text-xs font-semibold text-slate-700">
      <span>{label}</span>
      <input required className="module-control w-full" {...props} />
    </label>
  );
}
