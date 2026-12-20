'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export default function useAppDialog() {
  const [dialog, setDialog] = useState(null);
  const [value, setValue] = useState('');
  const pending = useRef(null);

  const close = useCallback(result => {
    const resolve = pending.current;
    pending.current = null;
    setDialog(null);
    resolve?.(result);
  }, []);

  useEffect(() => () => { pending.current?.(null); pending.current = null; }, []);
  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = event => { if (event.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialog, close]);

  const open = useCallback(options => new Promise(resolve => {
    if (pending.current) { resolve(null); return; }
    pending.current = resolve;
    setValue('');
    setDialog(options);
  }), []);

  const modal = dialog && (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/70 p-4">
      <form role={dialog.input ? 'dialog' : 'alertdialog'} aria-modal="true" aria-labelledby="app-dialog-title"
        onSubmit={event => { event.preventDefault(); if (dialog.multiline && !value.trim()) return; close(dialog.input ? (dialog.multiline ? value.trim() : value) : true); }}
        className="module-panel w-full max-w-md space-y-4 text-xs shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><i aria-hidden="true" className="fa-solid fa-triangle-exclamation" /></span>
          <div className="min-w-0 space-y-1">
            <h2 id="app-dialog-title" className="text-sm font-bold text-slate-900">{dialog.title}</h2>
            <p className="whitespace-pre-line leading-relaxed text-slate-600">{dialog.message}</p>
          </div>
        </div>
        {dialog.input && <label className="block space-y-1 font-semibold text-slate-700">
          <span className="block">{dialog.input}</span>
          {dialog.multiline
            ? <textarea autoFocus required rows={3} maxLength={dialog.maxLength || 1000} value={value} onChange={event => setValue(event.target.value)} className="module-control h-auto min-h-24 w-full py-2" />
            : <input autoFocus required inputMode="numeric" value={value} onChange={event => setValue(event.target.value)} className="module-control w-full" />}
        </label>}
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          {!dialog.hideCancel && <button type="button" onClick={() => close(null)} className="module-control">Batal</button>}
          <button type="submit" disabled={dialog.multiline && !value.trim()} autoFocus={!dialog.input} className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white hover:bg-brand-700 disabled:opacity-50">{dialog.confirmLabel || 'Lanjutkan'}</button>
        </div>
      </form>
    </div>
  );
  return { open, modal };
}
