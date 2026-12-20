'use client';

import {useEffect,useState,useRef} from 'react';
import {useApp} from '@/context/AppContext';
import useAppDialog from '@/components/common/useAppDialog';
import {readLedgerWrites,subscribeLedgerWrites,inspectLedgerWrite,retryLedgerWrite} from '@/lib/ledgerWritePending.mjs';

export default function LedgerWriteRecovery({classCode,retryBlocked}) {
  const {currentUser,archivePeriodId,archiveClassIds,resolveLedgerWrite}=useApp();
  const classId=archiveClassIds?.[classCode],account=currentUser?.id;
  const dialog=useAppDialog(),scope=`${account}:${archivePeriodId}:${classId}`,scopeRef=useRef(scope);
  scopeRef.current=scope;
  const [records,setRecords]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[version,setVersion]=useState(0);
  useEffect(()=>{
    let active=true,ticket=0;
    const load=async()=>{
      const id=++ticket;
      if(!account||!classId||!archivePeriodId)return;
      try{const rows=await readLedgerWrites(account,classId,archivePeriodId);if(active&&id===ticket)setRecords(rows);}
      catch(e){if(active&&id===ticket)setError(e.message);}
    };
    load();const unsubscribe=subscribeLedgerWrites(load);
    return()=>{active=false;unsubscribe();};
  },[account,classId,archivePeriodId,version]);
  useEffect(()=>{setRecords([]);setError('');setBusy(false);},[account,classId,archivePeriodId]);
  async function act(record,kind) {
    if(kind==='retry'&&retryBlocked)return;
    if(kind==='close'&&!await dialog.open({title:'Tutup proses penyimpanan?',message:'Kiriman yang belum tersimpan akan dihentikan. Jika server sudah menyimpannya, data tetap dipertahankan.',confirmLabel:'Tutup proses'}))return;
    if(scopeRef.current!==scope)return;
    setBusy(true);setError('');
    try{if(kind==='retry')await retryLedgerWrite(account,record);else await inspectLedgerWrite(account,record,kind==='close');if(scopeRef.current===scope)resolveLedgerWrite(record);}
    catch(e){if(scopeRef.current===scope)setError(e.message||'Hasil penyimpanan belum dapat dipastikan.');}
    finally{if(scopeRef.current===scope){setBusy(false);setVersion(v=>v+1);}}
  }
  if(!records.length&&!error)return dialog.modal;
  return <section className="module-panel space-y-3 border-amber-300 bg-amber-50 p-4" aria-label="Pemulihan penyimpanan Leger">
    <p className="text-sm font-bold text-amber-900">Periksa hasil penyimpanan Leger</p>
    <p className="text-xs text-slate-700">Kiriman berikut belum mendapat kepastian akhir. Periksa hasil atau ulangi dengan ID yang sama. Tutup proses mencegah kiriman terlambat; data yang sudah tersimpan tetap dipertahankan.</p>
    {error&&<p role="alert" className="text-xs text-rose-700">{error}</p>}
    {records.map(record=><div key={record.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-2 text-xs">
      <span>{record.label||record.kind}</span>
      <div className="flex gap-2">
        <button type="button" className="module-control" disabled={busy} onClick={()=>act(record,'inspect')}>Periksa hasil</button>
        <button type="button" className="module-control" disabled={busy||retryBlocked} onClick={()=>act(record,'retry')}>Ulangi simpan</button>
        <button type="button" className="module-control" disabled={busy} onClick={()=>act(record,'close')}>Tutup proses</button>
      </div>
    </div>)}
    {dialog.modal}
  </section>;
}
