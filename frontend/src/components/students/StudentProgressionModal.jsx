"use client";

import { useEffect, useState } from "react";
import ModuleHeading from "@/components/common/ModuleHeading";
import { readAcademicYears, readWaliClasses, readProgressionCandidates } from "@/lib/authApi";

export default function StudentProgressionModal({periodId,year,semester,classes,initialClass,busy,blocked,onSave,onClose}) {
  const [source,setSource]=useState("");
  const [sourceClasses,setSourceClasses]=useState([]);
  const [years,setYears]=useState(null),[yearError,setYearError]=useState("");
  const [target,setTarget]=useState("");
  const [data,setData]=useState(null),[error,setError]=useState(""),[selected,setSelected]=useState([]),[failures,setFailures]=useState({}),[notice,setNotice]=useState(""),[reload,setReload]=useState(0);
  const sourceClass=sourceClasses.find(item=>String(item.dbId)===source);
  const level=Number(sourceClass?.id?.[0]);
  const mode=level===9?"lulus":"naik";
  const nextStart=Number(year?.slice(0,4))+1;
  const nextYear=`${nextStart}/${nextStart+1}`;
  const targetYear=years?.find(item=>item.nama===nextYear);
  const targets=classes.filter(item=>Number(item.id[0])===level+1);
  const requestKey=`${periodId}:${source}:${reload}`;
  const candidates=data?.key===requestKey?data.rows:[];
  const ready=candidates.filter(item=>!item.jenis&&!item.alumni);
  const loading=Boolean(source)&&data?.key!==requestKey&&!error;
  useEffect(()=>{const controller=new AbortController();setYearError("");if(!periodId){setYearError("Periode asal belum tersedia.");return()=>controller.abort();}Promise.all([readAcademicYears(controller.signal),readWaliClasses(periodId,controller.signal)]).then(([result,roster])=>{if(!Array.isArray(result?.tahun_ajaran)||!Array.isArray(roster?.rombel))throw Error("Daftar tahun atau rombel asal tidak lengkap.");if(!controller.signal.aborted){setYears(result.tahun_ajaran);const actual=roster.rombel.map(item=>({id:item.kode,dbId:item.id}));setSourceClasses(actual);setSource(previous=>actual.some(item=>String(item.dbId)===previous)?previous:String(actual.find(item=>item.id===initialClass)?.dbId||""));}}).catch(failure=>{if(!controller.signal.aborted)setYearError(failure.message);});return()=>controller.abort();},[reload,periodId]);
  useEffect(()=>{
    const controller=new AbortController();setData(null);setError("");setSelected([]);setFailures({});setNotice("");
    setTarget(classes.some(item=>item.id===`${level+1}${sourceClass?.id?.slice(1)}`)?`${level+1}${sourceClass.id.slice(1)}`:"");
    if(source&&periodId)readProgressionCandidates(periodId,source,controller.signal).then(result=>{if(!Array.isArray(result?.siswa))throw Error("Daftar siswa asal tidak lengkap.");if(!controller.signal.aborted){setData({key:requestKey,rows:result.siswa});setSelected(result.siswa.filter(item=>!item.jenis&&!item.alumni).map(item=>item.id));}}).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});
    return()=>controller.abort();
  },[requestKey]);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4"><form role="dialog" aria-modal="true" aria-label="Naik Kelas dan Kelulusan" className="module-panel flex max-h-[85vh] w-full max-w-3xl flex-col gap-3 text-xs" onSubmit={async event=>{
    event.preventDefault();if(busy)return;
    if(blocked){setError("Selesaikan pemulihan atau muat ulang Data Siswa sebelum memproses.");return;}
    if(!sourceClass||loading||!selected.length){setError("Pilih kelas asal dan minimal satu siswa yang belum diproses.");return;}
    if(mode==='naik'&&(!targetYear||!target)){setError(`Tambahkan tahun ${nextYear} dan kelas tujuan pada Kelas & Tahun Ajaran terlebih dahulu.`);return;}
    try{setError("");const result=await onSave(candidates.filter(item=>selected.includes(item.id)),sourceClass,{jenis:mode,tahun_tujuan_id:mode==='naik'?targetYear.id:0,kelas_tujuan:mode==='naik'?target:""});if(!result)return;
      const saved=new Set(result.saved);setSelected(previous=>previous.filter(id=>!saved.has(id)));setData(previous=>({...previous,rows:previous.rows.map(item=>saved.has(item.id)?{...item,jenis:mode,kelas_tujuan:target,alumni:mode==='lulus'}:item)}));setFailures(result.failed);setNotice(`${result.saved.length} siswa berhasil diproses. ${Object.keys(result.failed).length} siswa gagal atau belum diproses.`);
    }catch(failure){setError(failure.message);}
  }}>
    <ModuleHeading title="Naik Kelas & Kelulusan" label="Data Siswa" description={`Asal: ${year} · ${semester} STS`} />
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="space-y-1 font-semibold">Kelas asal<select aria-label="Kelas asal" className="module-control w-full" value={source} disabled={busy} onChange={event=>setSource(event.target.value)}><option value="">Pilih kelas</option>{sourceClasses.map(item=><option key={item.dbId} value={item.dbId}>{item.id}</option>)}</select></label>
      {level===9?<p className="rounded-xl border border-amber-200 bg-amber-50 p-3 sm:col-span-2">Siswa kelas 9 yang dicentang akan ditetapkan sebagai <strong>Alumni {year}</strong>.</p>:<>
        <div className="space-y-1"><span className="font-semibold">Tahun tujuan</span><p className="py-2 font-bold text-brand-700">{Number.isFinite(nextStart)?nextYear:"—"} · Ganjil</p>{years&&!targetYear&&<p className="text-rose-700">Belum ada di master tahun ajaran.</p>}</div>
        <label className="space-y-1 font-semibold">Kelas tujuan<select aria-label="Kelas tujuan" className="module-control w-full" value={target} disabled={busy} onChange={event=>setTarget(event.target.value)}><option value="">Pilih kelas</option>{targets.map(item=><option key={item.id} value={item.id}>{item.id}</option>)}</select></label>
      </>}
    </div>
    <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-600">Periksa siswa yang dicentang. Siswa tidak naik atau belum lulus harus dihapus centangnya. Data kelas, nilai dan raport tahun sebelumnya tetap tersimpan. Nilai lama tidak disalin dan tahun ajaran aktif tidak diubah.</p>
    {(error||yearError)&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800">{error||yearError} <button type="button" disabled={busy} className="underline" onClick={()=>setReload(value=>value+1)}>Muat Ulang</button></p>}
    {notice&&<p role="status" className="text-brand-700">{notice}</p>}
    <div className="min-h-0 overflow-auto rounded-xl border border-slate-200"><table className="module-table-compact w-full text-left"><thead className="sticky top-0 bg-slate-100"><tr><th><input aria-label="Pilih semua siswa untuk diproses" type="checkbox" disabled={busy} checked={ready.length>0&&ready.every(item=>selected.includes(item.id))} onChange={event=>setSelected(event.target.checked?ready.map(item=>item.id):[])} /></th><th>NIS</th><th>Nama siswa</th><th>Status</th></tr></thead><tbody>
      {candidates.map(item=><tr key={item.id}><td><input aria-label={`Pilih ${item.nama}`} type="checkbox" checked={selected.includes(item.id)} disabled={busy||Boolean(item.jenis)||item.alumni} onChange={event=>setSelected(previous=>event.target.checked?[...previous,item.id]:previous.filter(id=>id!==item.id))} /></td><td>{item.nis}</td><td>{item.nama}</td><td className={failures[item.id]?'text-rose-700':'text-slate-500'}>{failures[item.id]||(item.jenis==='naik'?`Sudah naik ke ${item.kelas_tujuan}`:item.jenis==='lulus'||item.alumni?'Alumni':'Belum diproses')}</td></tr>)}
      {!candidates.length&&<tr><td colSpan={4} className="py-6 text-center text-slate-500">{loading?'Memuat siswa...':source?'Tidak ada siswa aktif pada kelas/periode ini.':'Pilih kelas asal terlebih dahulu.'}</td></tr>}
    </tbody></table></div>
    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-3"><span>{selected.length} siswa dipilih</span><div className="flex gap-2"><button type="button" className="module-control" disabled={busy} onClick={onClose}>Tutup</button><button type="submit" disabled={busy} className="module-control border-brand-200 text-brand-700">{busy?'Memproses...':mode==='lulus'?'Tetapkan Alumni':'Proses Naik Kelas'}</button></div></div>
  </form></div>;
}
