import test from 'node:test';
import assert from 'node:assert/strict';
import {startLedgerWrite,readLedgerWrites,retryLedgerWrite,inspectLedgerWrite} from '../src/lib/ledgerWritePending.mjs';

function storage(){const rows=new Map();return {open(){const opening={};queueMicrotask(()=>{opening.result={close(){},transaction(){const tx={};const req=action=>{const r={};queueMicrotask(()=>{try{r.result=action();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.());}catch(e){tx.error=r.error=e;tx.onabort?.();}});return r;};tx.objectStore=()=>({get:k=>req(()=>structuredClone(rows.get(k))),getAll:()=>req(()=>structuredClone([...rows.values()])),add:(v,k)=>req(()=>{if(rows.has(k))throw new DOMException('exists','ConstraintError');rows.set(k,structuredClone(v));}),delete:k=>req(()=>rows.delete(k))});return tx;}};opening.onsuccess();});return opening;}};}

function setup(t,kind){
 const old={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel};t.after(()=>Object.assign(globalThis,old));
 globalThis.indexedDB=storage();globalThis.BroadcastChannel=undefined;
 const state={offline:false,lost:false,deny:false,capable:true,writes:0,operations:new Map(),requests:[],account:'42'};
 const result=kind==='nilai'?{ok:true,periode_id:4,rombel_id:3}:{revisi:1,periode_id:4,rombel_id:3};
 globalThis.fetch=async(url,o={})=>{
  if(url.endsWith('/kapabilitas-operasi-siswa'))return Response.json({idempotensi_leger_langsung:state.capable?1:0});
  assert.equal(o.headers['X-Radister-Account'],'42');
  if(state.account!=='42')return Response.json({error:'Akun sudah berubah'},{status:409});
  if(url.includes('/operasi-leger/')){
   const key=url.split('/operasi-leger/')[1].split(/[/?]/)[0];
   if(url.includes('/tutup?')&&!state.operations.has(key))state.operations.set(key,{status:'dibatalkan',jenis:'leger.dibatalkan',hasil:{dibatalkan:true,periode_id:4,rombel_id:3}});
   return state.operations.has(key)?Response.json(state.operations.get(key)):Response.json({error:'Hasil belum tersedia; proses mungkin masih berjalan.'},{status:404});
  }
  const key=o.headers['Idempotency-Key'];assert.match(key,/^[a-f0-9]{32}$/);state.requests.push({key,body:o.body});
  if(state.offline)throw new TypeError('Koneksi terputus');
  const old=state.operations.get(key);
  if(old?.status==='dibatalkan')return Response.json({error:'Proses telah ditutup'},{status:409});
  if(!old){
   if(state.deny)return Response.json({error:'Data telah berubah di sesi lain. Muat ulang.'},{status:422});
   state.writes++;state.operations.set(key,{status:'selesai',jenis:kind==='nilai'?'leger.koreksi':'leger.pendukung',hasil:result});
  }
  if(state.lost)throw new TypeError('Respons sesudah commit hilang');
  return kind==='nilai'?new Response(null,{status:204}):Response.json(result);
 };
 const data=kind==='nilai'?{rows:[{siswa_id:7,mapel_kode:'ipa',nilai:80,revisi:0}]}:{studentId:7,revision:0,snapshot:{catatanWali:'Catatan fiktif'}};
 return {state,data,start:()=>startLedgerWrite(42,kind,3,4,data,'Siswa Fiktif')};
}
for(const kind of ['nilai','pendukung']){
 test(`${kind}: hasil normal membersihkan catatan`,async t=>{const {state,start}=setup(t,kind);await start();assert.equal(state.writes,1);assert.deepEqual(await readLedgerWrites(42,3,4),[]);});
 test(`${kind}: respons hilang mempertahankan ID dan periksa menemukan satu commit`,async t=>{
  const {state,start}=setup(t,kind);state.lost=true;await assert.rejects(start(),e=>e.pendingLedger);
  assert.equal(state.writes,1);assert.deepEqual(state.requests[0],state.requests[1]);
  const [record]=await readLedgerWrites(42,3,4);assert.ok(record);
  assert.equal((await inspectLedgerWrite(42,record)).status,'selesai');assert.equal(state.writes,1);assert.deepEqual(await readLedgerWrites(42,3,4),[]);
 });
 test(`${kind}: ulangi dari catatan tetap memakai ID/isi sama tanpa revisi kedua`,async t=>{
  const {state,start}=setup(t,kind);state.lost=true;await assert.rejects(start());const [r]=await readLedgerWrites(42,3,4);
  state.lost=false;await retryLedgerWrite(42,r);assert.equal(state.writes,1);assert.deepEqual(state.requests[0],state.requests.at(-1));
 });
 test(`${kind}: hasil 404 tidak berarti gagal dan tidak menghapus catatan`,async t=>{
  const {state,start}=setup(t,kind);state.offline=true;await assert.rejects(start());const [r]=await readLedgerWrites(42,3,4);
  await assert.rejects(inspectLedgerWrite(42,r),e=>e.status===404);assert.equal((await readLedgerWrites(42,3,4))[0].key,r.key);
  await assert.rejects(start(),e=>e.pendingLedger&&e.status===412);assert.equal((await readLedgerWrites(42,3,4))[0].key,r.key);
  assert.deepEqual(await readLedgerWrites(99,3,4),[]);assert.deepEqual(await readLedgerWrites(42,3,5),[]);
 });
 test(`${kind}: tutup sebelum kiriman tiba mencegah simpan terlambat`,async t=>{
  const {state,start}=setup(t,kind);state.offline=true;await assert.rejects(start());const [r]=await readLedgerWrites(42,3,4);
  assert.equal((await inspectLedgerWrite(42,r,true)).status,'dibatalkan');state.offline=false;
  await assert.rejects(retryLedgerWrite(42,r),e=>e.status===409);assert.equal(state.writes,0);assert.deepEqual(await readLedgerWrites(42,3,4),[]);
 });
 test(`${kind}: tutup setelah commit mengembalikan hasil tanpa menghapus data`,async t=>{
  const {state,start}=setup(t,kind);state.lost=true;await assert.rejects(start());const [r]=await readLedgerWrites(42,3,4);
  assert.equal((await inspectLedgerWrite(42,r,true)).status,'selesai');assert.equal(state.writes,1);
 });
 test(`${kind}: penolakan pasti bukan hasil belum pasti`,async t=>{const {state,start}=setup(t,kind);state.deny=true;await assert.rejects(start(),e=>e.status===422&&!e.pendingLedger);assert.deepEqual(await readLedgerWrites(42,3,4),[]);assert.equal(state.writes,0);});
 test(`${kind}: sesi berubah tidak menghapus atau mengirim ulang dengan akun baru`,async t=>{const {state,start}=setup(t,kind);state.offline=true;await assert.rejects(start());const [r]=await readLedgerWrites(42,3,4);state.account='99';await assert.rejects(retryLedgerWrite(42,r),e=>e.status===409);assert.equal((await readLedgerWrites(42,3,4))[0].key,r.key);assert.equal(state.writes,0);});
 test(`${kind}: backend lama ditolak sebelum kiriman`,async t=>{const {state,start}=setup(t,kind);state.capable=false;await assert.rejects(start(),e=>e.status===412);assert.equal(state.requests.length,0);});
}
