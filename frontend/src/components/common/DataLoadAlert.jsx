'use client';

export default function DataLoadAlert({ children, onRetry }) {
  return <div role="alert" className="module-panel flex flex-wrap items-center gap-2 border-rose-300 bg-rose-50 text-xs text-rose-800">
    <span className="rounded-full bg-rose-700 px-2 py-1 font-bold text-white">Gagal memuat</span>
    <span className="flex-1">{children}</span>
    {onRetry && <button type="button" className="module-control" onClick={onRetry}>Coba lagi</button>}
  </div>;
}
