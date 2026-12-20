"use client";

import {useEffect,useState} from "react";
import {useApp} from "@/context/AppContext";
import ModuleHeading from "@/components/common/ModuleHeading";
import ModulePagination from "@/components/common/ModulePagination";
import StudentDetails from "@/components/students/StudentDetails";
import {readAcademicYears,readAlumni} from "@/lib/authApi";

export default function AlumniPage(){
  const {isSuperAdmin,currentUser,schoolSettings,showToast}=useApp();
  const [years,setYears]=useState([]),[yearError,setYearError]=useState("");
  const [year,setYear]=useState(""),[search,setSearch]=useState(""),[query,setQuery]=useState(""),[page,setPage]=useState(1),[size,setSize]=useState(10),[reload,setReload]=useState(0);
  const [data,setData]=useState(null),[error,setError]=useState(""),[detail,setDetail]=useState(null);
  const requestKey=JSON.stringify([currentUser?.id,isSuperAdmin,year,query,page,size,reload]);
  const result=data?.key===requestKey?data:null;
  useEffect(()=>{const timer=setTimeout(()=>{setQuery(search);setPage(1);},250);return()=>clearTimeout(timer);},[search]);
  useEffect(()=>{setDetail(null);setData(null);setYears([]);if(!isSuperAdmin)return;const controller=new AbortController();readAcademicYears(controller.signal).then(response=>{if(!Array.isArray(response?.tahun_ajaran))throw Error('Daftar tahun ajaran tidak lengkap.');if(!controller.signal.aborted){setYears(response.tahun_ajaran);setYearError('');}}).catch(failure=>{if(!controller.signal.aborted)setYearError(failure.message);});return()=>controller.abort();},[currentUser?.id,isSuperAdmin,reload]);
  useEffect(()=>{setError("");if(!isSuperAdmin)return;const controller=new AbortController();readAlumni({tahun_id:year,cari:query,halaman:page,batas:size},controller.signal).then(response=>{if(!Array.isArray(response?.alumni)||!Number.isInteger(response.total)||!Number.isInteger(response.halaman)||!Number.isInteger(response.batas))throw Error('Respons alumni tidak lengkap.');if(!controller.signal.aborted)setData({...response,key:requestKey});}).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});return()=>controller.abort();},[requestKey]);
  if(!isSuperAdmin)return <div className="module-panel text-sm text-slate-600">Halaman Alumni hanya tersedia untuk Admin.</div>;
  return <div className="space-y-4"><section className="module-panel"><ModuleHeading title="Alumni" label="Data Siswa" description="Siswa kelas 9 yang telah ditetapkan lulus. Biodata dan riwayat akademik tetap tersimpan." /></section>
    <div className="module-panel flex flex-wrap items-center gap-2"><input className="module-control min-w-48 flex-1" aria-label="Cari alumni" placeholder="Cari NIS atau nama..." maxLength={160} value={search} onChange={event=>setSearch(event.target.value)} /><select className="module-control" aria-label="Tahun kelulusan" value={year} onChange={event=>{setYear(event.target.value);setPage(1);setDetail(null);}}><option value="">Semua tahun kelulusan</option>{years.map(item=><option key={item.id} value={item.id}>{item.nama}</option>)}</select><button type="button" data-module-action data-action-tone="neutral" data-tooltip="Muat Ulang" aria-label="Muat Ulang Alumni" onClick={()=>{setDetail(null);setReload(value=>value+1);}}><i aria-hidden="true" className="fa-solid fa-rotate-right" /></button></div>
    {(error||yearError)&&<p role="alert" className="module-panel border-rose-200 bg-rose-50 text-xs text-rose-800">{error||yearError}</p>}
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white"><div className="bg-slate-900 px-4 py-3 text-xs font-bold text-white">Daftar Alumni{result?` (${result.total} siswa)`:''}</div><div className="overflow-auto"><table className="module-table-compact w-full text-left text-xs"><thead className="bg-slate-100"><tr><th>No</th><th>NIS</th><th>Nama siswa</th><th>Kelas terakhir</th><th>Tahun kelulusan</th><th>Ditetapkan</th><th>Aksi</th></tr></thead><tbody>{result?.alumni.map((item,index)=><tr key={`${item.id}:${item.tahun_lulus}`}><td>{(result.halaman-1)*result.batas+index+1}</td><td>{item.nis}</td><td>{item.nama}</td><td>{item.rombel}</td><td>{item.tahun_lulus}</td><td>{new Date(item.ditetapkan_pada).toLocaleDateString('id-ID')}</td><td><button type="button" data-module-action data-action-tone="info" data-tooltip="Detail Alumni" aria-label={`Detail alumni ${item.nama}`} onClick={()=>setDetail({...item,studentClassId:item.rombel,classDbId:item.rombel_id,biodata:{tempatLahir:item.tempat_lahir||'',tanggalLahir:item.tanggal_lahir||'',namaOrangTua:item.nama_orang_tua||''}})}><i className="fa-solid fa-eye" aria-hidden="true" /></button></td></tr>)}{!result?.alumni.length&&<tr><td colSpan={7} className="py-8 text-center text-slate-500">{error?'Data alumni tidak tersedia.':!result?'Memuat alumni...':'Belum ada alumni yang sesuai.'}</td></tr>}</tbody></table></div>{result&&<ModulePagination totalItems={result.total} pageSize={result.batas} currentPage={result.halaman} onPageChange={setPage} onPageSizeChange={value=>{setSize(value);setPage(1);}} itemLabel="alumni" />}</section>
    {detail&&<StudentDetails key={`${currentUser?.id}:${detail.id}`} student={detail} periodId={detail.periode_id} settings={schoolSettings} showToast={showToast} isAdmin onClose={()=>setDetail(null)} />}
  </div>;
}
