'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function RaportDownloadLoading({ checking }) {
  const panel = useRef(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel.current?.focus();
    const holdFocus = event => {
      if (event.key === 'Tab' || event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        panel.current?.focus();
      }
    };
    const keepFocus = event => {
      if (panel.current && !panel.current.contains(event.target)) panel.current.focus();
    };
    document.addEventListener('keydown', holdFocus, true);
    document.addEventListener('focusin', keepFocus);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', holdFocus, true);
      document.removeEventListener('focusin', keepFocus);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[100000] grid place-items-center bg-slate-950/60 p-4 print:hidden">
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby="raport-download-title"
        aria-describedby="raport-download-description" aria-busy="true" tabIndex={-1}
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl outline-none">
        <i aria-hidden="true" className="fa-solid fa-spinner fa-spin mb-4 text-3xl text-indigo-600" />
        <h2 id="raport-download-title" className="text-sm font-bold text-slate-900">Menyiapkan unduhan PDF</h2>
        <p id="raport-download-description" role="status" aria-live="polite" className="mt-2 text-xs leading-relaxed text-slate-600">
          {checking ? 'Memeriksa data pendukung raport...' : 'Membuat PDF raport. Mohon tunggu hingga proses selesai.'}
        </p>
      </div>
    </div>, document.body
  );
}
