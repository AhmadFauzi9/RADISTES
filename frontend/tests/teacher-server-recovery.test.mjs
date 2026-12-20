import test from 'node:test';
import assert from 'node:assert/strict';
import {startTeacherOperation,readPendingTeacher,retryPendingTeacher,checkPendingTeacher,closePendingTeacher,startTeacherDeletion,finishTeacherDeletion} from '../src/lib/teacherPendingOperation.mjs';

function storage(){const values=new Map();return {open(){const opening={};queueMicrotask(()=>{
 opening.result={close(){},transaction(){const tx={};const request=action=>{const r={};queueMicrotask(()=>{try{r.result=action();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.())}catch(error){r.error=error;tx.error=error;tx.onabort?.()}});return r};tx.objectStore=()=>({get:key=>request(()=>values.get(key)),add:(value,key)=>request(()=>{if(values.has(key))throw new DOMException('exists','ConstraintError');values.set(key,structuredClone(value));return key}),put:(value,key)=>request(()=>values.set(key,structuredClone(value))),delete:key=>request(()=>values.delete(key))});return tx}};opening.onsuccess();});return opening}}}
function setup(t){
 const old={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel},locks=Object.getOwnPropertyDescriptor(navigator,'locks');
 t.after(()=>{Object.assign(globalThis,old);if(locks)Object.defineProperty(navigator,'locks',locks);else delete navigator.locks});
 globalThis.indexedDB=storage();globalThis.BroadcastChannel=undefined;
 Object.defineProperty(navigator,'locks',{configurable:true,value:{request:async(_name,_opts,action)=>action({})}});
 const s={record:null,final:new Map(),notes:new Map(),offline:true,commitBeforeLoss:false,writes:0,stopAfter:Infinity,failID:0,restricted:false};
 const view=()=>{
  if(!s.record)return null;const r=structuredClone(s.record);
  if(s.restricted)return {...r,args:[],context:{},items:[],next:0,restricted:true};
  if(r.kind==='hapus-terpilih'){
   for(const item of r.items){const outcome=s.final.get(item.key);item.status=!outcome?'menunggu':outcome.closed||outcome.value?.error?'gagal':'dihapus';item.error=outcome?.value?.error||s.notes.get(item.key)||(outcome?.closed?'Belum diproses karena penghapusan dihentikan.':'')}
   r.next=0;while(r.next<r.items.length&&r.items[r.next].status!=='menunggu')r.next++;
  }return r;
 };
 globalThis.fetch=async(url,o={})=>{
  if(url.endsWith('/kapabilitas-operasi-siswa'))return Response.json({idempotensi_guru:1,catatan_hapus_guru:1,hapus_guru_dan_penugasan:1,akun_guru_nonaktif_v2:1});
  assert.equal(o.headers['X-Radister-Account'],'42');
  if(url.includes('/guru/pemulihan')){
   if(url.endsWith('/hasil')){const body=JSON.parse(o.body);s.notes.set(body.rowKey,body.error);return Response.json({ok:true})}
   if(url.endsWith('/tutup')){if(s.record?.kind==='hapus-terpilih'){for(const item of s.record.items)if(!s.final.has(item.key))s.final.set(item.key,{closed:true})}else if(!s.final.has(s.record.key))s.final.set(s.record.key,{closed:true});return Response.json({status:'ditutup'})}
   if(o.method==='PUT'){const body=JSON.parse(o.body);if(s.record&&s.record.key!==body.key)return Response.json({error:'Proses lain masih aktif'},{status:409});s.record ||= {accountId:'42',...body};return Response.json({ok:true})}
   if(o.method==='DELETE'){const key=url.split('/').at(-1);if(s.record?.kind==='hapus-terpilih')assert.ok(s.record.items.every(item=>s.final.has(item.key)));s.final.set(key,s.final.get(key)||{closed:true});s.record=null;return Response.json({ok:true})}
   const key=new URL(url,'http://uji').searchParams.get('kunci');return Response.json({proses:view(),local_final:s.final.has(key)});
  }
  if(url.includes('/operasi-guru/')){const key=url.split('/').at(-2),result=s.final.get(key);if(!result){s.final.set(key,{closed:true});return Response.json({status:'dibatalkan'})}return Response.json({status:result.value?.error?'gagal':'selesai',...(result.value?.error?{error:result.value.error}:{})})}
  if(url.includes('/admin/operasi/')){const result=s.final.get(url.split('/').at(-1));if(!result)return Response.json({error:'Belum tersedia'},{status:404});return Response.json({status:'selesai',jenis:result.kind,hasil:result.value})}
  assert.ok(s.record,'mutation before server registration');
  const key=o.headers['Idempotency-Key'];
  if((s.offline&&!s.commitBeforeLoss)||s.writes>=s.stopAfter)throw new Error('Respons terputus');
  if(!s.final.has(key)){
   const id=Number(url.split('/').at(-1)),failed=id===s.failID;
   if(!failed)s.writes++;
   s.final.set(key,{kind:url.includes('/guru-mapel/')?'guru.akhiri_penugasan':'guru.tambah',value:failed?{error:'Penugasan fiktif sudah diakhiri.'}:{ok:true}});
  }
  const result=s.final.get(key);
  if(s.offline)throw new Error('Respons setelah commit hilang');
  return Response.json(result.value,{status:result.value.error?422:200});
 };return s;
}
test('kiriman guru dapat dilanjutkan dari perangkat B dengan ID yang sama',async t=>{
 const s=setup(t),a=indexedDB;await assert.rejects(startTeacherOperation(42,'tambah',['991','Guru Fiktif','']));const key=s.record.key;
 globalThis.indexedDB=storage();const r=await readPendingTeacher(42);assert.equal(r.key,key);assert.deepEqual(r.args,['991','Guru Fiktif','']);
 s.offline=false;assert.equal((await retryPendingTeacher(42)).ok,true);assert.equal(s.writes,1);assert.equal(s.record,null);
 globalThis.indexedDB=a;assert.equal(await readPendingTeacher(42),null);
});
test('respons setelah commit hilang diperiksa tanpa membuat guru dua kali',async t=>{
 const s=setup(t);s.commitBeforeLoss=true;await assert.rejects(startTeacherOperation(42,'tambah',['991','Guru Fiktif','']));assert.equal(s.writes,1);
 globalThis.indexedDB=storage();assert.equal((await checkPendingTeacher(42)).ok,true);assert.equal(s.writes,1);assert.equal(s.record,null);
});
test('penghapusan terpilih dilanjutkan lintas perangkat dan hasil disimpan sampai Selesai',async t=>{
 const s=setup(t),a=indexedDB;s.offline=false;s.stopAfter=1;
 await assert.rejects(startTeacherDeletion(42,[1,2,3].map(id=>({id,classId:'7A',subjectKey:'ipa'})),9));assert.equal(s.writes,1);
 globalThis.indexedDB=storage();let r=await readPendingTeacher(42);assert.equal(r.next,1);const keys=r.items.map(item=>item.key);
 s.stopAfter=Infinity;s.failID=2;const result=await retryPendingTeacher(42);assert.equal(result.deleted,2);assert.equal(result.failed.length,1);assert.equal(result.failed[0].message,'Penugasan fiktif sudah diakhiri.');
 r=await readPendingTeacher(42);assert.equal(r.next,3);assert.deepEqual(r.items.map(item=>item.key),keys);assert.ok(s.record);
 await finishTeacherDeletion(42);assert.equal(s.record,null);assert.equal(s.writes,2);globalThis.indexedDB=a;assert.equal(await readPendingTeacher(42),null);
});
test('pencabutan hak Admin hanya mengizinkan penutupan tanpa isi atau hasil',async t=>{
 const s=setup(t);await assert.rejects(startTeacherDeletion(42,[{id:7,classId:'7A',subjectKey:'ipa'}],9));s.restricted=true;
 globalThis.indexedDB=storage();const r=await readPendingTeacher(42);assert.deepEqual(r.args,[]);assert.deepEqual(r.items,[]);assert.equal(r.restricted,true);
 await assert.rejects(retryPendingTeacher(42),error=>error.pendingTeacher);
 await closePendingTeacher(42);assert.equal(s.record,null);assert.equal(s.writes,0);
});
test('kiriman lain tidak menimpa proses server yang belum selesai',async t=>{
 const s=setup(t);await assert.rejects(startTeacherOperation(42,'tambah',['991','Guru Fiktif','']));const key=s.record.key;
 globalThis.indexedDB=storage();await assert.rejects(startTeacherOperation(42,'aktifkan',[99]),error=>error.pendingTeacher&&error.status===409);assert.equal(s.record.key,key);assert.equal(s.writes,0);
});
