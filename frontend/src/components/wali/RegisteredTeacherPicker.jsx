"use client";

import { useId, useState } from 'react';
import Link from 'next/link';
import { filterRegisteredTeachers } from '@/lib/registeredTeacherPicker.mjs';

export default function RegisteredTeacherPicker({ teachers, value, onType, onSelect, disabled, loading, error, onReload, showLabel = true, ariaLabel }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = filterRegisteredTeachers(teachers, value);
  function choose(teacher) { onSelect(teacher); setOpen(false); }
  return <div onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    {showLabel && <div className="mb-1 flex items-center gap-1.5">
      <label htmlFor={id} className="text-[11px] font-bold text-slate-600">Nama Wali Kelas:</label>
      <details className="relative inline-block text-slate-400 hover:text-slate-600 [&::-webkit-details-marker]:hidden">
        <summary aria-label="Informasi pemilihan wali kelas" className="flex h-4 w-4 cursor-pointer list-none items-center justify-center rounded-full text-brand-600 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-500 [&::-webkit-details-marker]:hidden">
          <i aria-hidden="true" className="fa-solid fa-circle-info text-xs" />
        </summary>
        <p className="absolute left-0 top-full z-30 mt-1 w-64 max-w-[75vw] rounded-xl border border-slate-200 bg-white p-3 text-[11px] font-normal leading-relaxed text-slate-600 shadow-lg">
          Pilih guru dari daftar. Jika belum terdaftar, <Link href="/guru-mapel" className="font-semibold text-brand-700 underline">tambahkan guru di menu Guru Mapel</Link> terlebih dahulu.
        </p>
      </details>
    </div>}
    <div className="relative">
      <input id={id} role="combobox" aria-label={!showLabel ? (ariaLabel || 'Nama wali kelas') : undefined} aria-autocomplete="list" aria-expanded={open && !disabled && !loading && !error} aria-controls={`${id}-options`} aria-activedescendant={open && matches[active] ? `${id}-option-${matches[active].id}` : undefined}
        required autoComplete="off" maxLength={160} disabled={disabled || loading || Boolean(error)} value={value}
        onFocus={() => { setOpen(true); setActive(0); }}
        onChange={event => { onType(event.target.value); setActive(0); setOpen(true); }}
        onKeyDown={event => {
          if (event.key === 'Escape') { if (open) event.stopPropagation(); setOpen(false); }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpen(true); setActive(previous => matches.length ? (previous + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length : 0); }
          if (event.key === 'Enter' && open && matches[active]) { event.preventDefault(); choose(matches[active]); }
        }}
        className="module-control w-full" placeholder={loading ? 'Memuat daftar guru...' : 'Ketik nama atau kode guru...'} />
      {open && !disabled && !loading && !error && <div id={`${id}-options`} role="listbox" aria-label="Pilihan guru terdaftar" className="absolute inset-x-0 top-full z-20 mt-1 max-h-44 overflow-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
        {matches.map((teacher, index) => <button key={teacher.id} id={`${id}-option-${teacher.id}`} type="button" role="option" aria-selected={index === active}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(teacher)} onMouseEnter={() => setActive(index)}
          className={`block w-full rounded-lg px-3 py-2 text-left text-xs ${index === active ? 'bg-indigo-50 text-indigo-800' : 'text-slate-700 hover:bg-slate-50'}`}>
          <span className="font-semibold">{teacher.nama}</span><span className="ml-2 text-[10px] text-slate-500">{teacher.kodeKurikulum ? `Kode ${teacher.kodeKurikulum}` : 'Belum ada kode'} · ID {teacher.id}</span>
        </button>)}
        {!matches.length && <p role="status" className="px-3 py-2 text-xs text-slate-600">Guru tidak ditemukan. Tambahkan guru terlebih dahulu melalui menu Guru Mapel.</p>}
      </div>}
    </div>
    {error && <p role="alert" className="mt-1 text-xs text-rose-700">Daftar guru gagal dimuat. <button type="button" disabled={disabled} onClick={onReload} className="font-semibold underline">Muat ulang</button></p>}
  </div>;
}
