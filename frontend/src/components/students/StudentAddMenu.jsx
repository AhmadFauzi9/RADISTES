'use client';

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import {useEffect,useId,useRef,useState} from 'react';

export default function StudentAddMenu({disabled,onAdd,onImportStudents,onImportBiodata}) {
  const [open,setOpen]=useState(false);
  const root=useRef(null),trigger=useRef(null),menu=useRef(null);
  const id=useId();
  useEffect(()=>{if(disabled)setOpen(false);},[disabled]);
  useEffect(()=>{
    if(!open)return;
    menu.current?.querySelector('[role="menuitem"]')?.focus();
    const outside=event=>{if(!root.current?.contains(event.target))setOpen(false);};
    document.addEventListener('pointerdown',outside);
    return()=>document.removeEventListener('pointerdown',outside);
  },[open]);
  function keyDown(event) {
    if(event.key==='Escape'){event.preventDefault();setOpen(false);trigger.current?.focus();return;}
    if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
    event.preventDefault();
    if(disabled){trigger.current?.click();return;}
    if(!open){setOpen(true);return;}
    const items=[...menu.current.querySelectorAll('[role="menuitem"]')];
    const current=items.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?items.length-1:(current+(event.key==='ArrowUp'?-1:1)+items.length)%items.length;
    items[next]?.focus();
  }
  function choose(action){if(disabled)return;setOpen(false);action();}
  return <span ref={root} className="relative inline-flex" onKeyDown={keyDown}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
    <ToolbarAction ref={trigger} type="button" data-toolbar-action data-module-action
      disabled={disabled} blockedReason={toolbarBlockedReason([[disabled, "pending"]])} aria-label="Tambah" data-tooltip="Tambah" aria-haspopup="menu"
      aria-expanded={open} aria-controls={open?id:undefined} className="relative"
      onClick={()=>setOpen(value=>!value)}>
      <i aria-hidden="true" className="fa-solid fa-plus" />
    </ToolbarAction>
    {open&&!disabled&&<div ref={menu} id={id} role="menu" aria-label="Tambah dan impor siswa"
      className="absolute right-0 top-full z-40 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 text-xs text-slate-700 shadow-lg">
      {[
        ['Tambah Siswa','fa-user-plus',onAdd],
        ['Impor Siswa','fa-file-import',onImportStudents],
        ['Impor Biodata Siswa','fa-address-card',onImportBiodata],
      ].map(([label,icon,action])=><button key={label} type="button" role="menuitem" tabIndex={-1}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left font-medium hover:bg-slate-100 focus:bg-slate-100 focus:outline-none"
        onClick={()=>choose(action)}>
        <i aria-hidden="true" className={`fa-solid ${icon} w-4 text-center text-slate-500`} />{label}
      </button>)}
    </div>}
  </span>;
}
