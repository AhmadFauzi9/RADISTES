import test from 'node:test';
import assert from 'node:assert/strict';
import {readStoredMasterOperation,reserveMasterOperation,prepareMasterOperation,clearStoredMasterOperation,writePendingMasterOperation,readPendingMasterOperation} from '../src/lib/masterPendingOperation.mjs';
import {addAcademicYear,closeMasterOperation,readAdminOperation} from '../src/lib/authApi.js';

function storage(){const values=new Map();return {open(){const opening={};queueMicrotask(()=>{opening.result={close(){},transaction(){const tx={};const request=action=>{const r={};queueMicrotask(()=>{try{r.result=action();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.())}catch(error){r.error=error;tx.error=error;tx.onabort?.()}});return r};tx.objectStore=()=>({get:key=>request(()=>values.get(key)),add:(v,key)=>request(()=>{if(values.has(key))throw new DOMException('exists','ConstraintError');values.set(key,structuredClone(v));return key}),delete:key=>request(()=>values.delete(key))});return tx}};opening.onsuccess()});return opening}}}
function legacy(){const values=new Map();return {getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)}}
const operation={key:'a'.repeat(32),kind:'year-add',args:['2097/2098']};
function setup(t){const old={indexedDB:globalThis.indexedDB,localStorage:globalThis.localStorage,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel};t.after(()=>Object.assign(globalThis,old));globalThis.indexedDB=storage();globalThis.localStorage=legacy();globalThis.BroadcastChannel=undefined;
  const s={record:null,final:new Set(),writes:0,blocked:true,commitBeforeLoss:false,unavailable:false};
  globalThis.fetch=async(url,o={})=>{
    if(url.includes('/master/pemulihan')){
      assert.equal(o.headers['X-Radister-Account'],'42');if(s.unavailable)return Response.json({error:'Backend lama'},{status:404});
      if(o.method==='PUT'){const op=JSON.parse(o.body);if(s.record && s.record.key!==op.key)return Response.json({error:'Proses aktif'},{status:409});s.record=op;return Response.json({ok:true})}
      if(o.method==='DELETE'){const key=url.split('/').at(-1);if(!s.final.has(key))return Response.json({error:'Hasil belum pasti'},{status:409});if(s.record?.key===key)s.record=null;return Response.json({ok:true})}
      const key=new URL(url,'http://uji').searchParams.get('kunci');return Response.json({proses:s.record,local_final:s.final.has(key),allowed:true});
    }
    if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_master:1});
    if(url.includes('/admin/operasi-master/')){assert.equal(o.headers['X-Radister-Account'],'42');s.final.add(url.split('/').at(-2));return Response.json({status:'dibatalkan'})}
    if(url.includes('/admin/operasi/'))return Response.json({status:'selesai',jenis:'tahun_ajaran.tambah',hasil:{ok:true}});
    assert.equal(url,'/api/v1/tahun-ajaran');assert.equal(o.headers['X-Radister-Account'],'42');assert.ok(s.record,'mutation before server reservation');
    if(s.blocked && !s.commitBeforeLoss)throw new Error('Terputus sebelum simpan');
    const key=o.headers['Idempotency-Key'];if(!s.final.has(key)){s.writes++;s.final.add(key)}
    if(s.blocked)throw new Error('Respons commit hilang');return Response.json({ok:true});
  };return s;
}
test('perangkat B tanpa catatan lokal melanjutkan ID sama dan perangkat A membersihkan catatan setelah selesai',async t=>{
  const s=setup(t),a=globalThis.indexedDB;
  await reserveMasterOperation(42,operation);
  await assert.rejects(addAcademicYear(operation.args[0],operation.key,42));assert.equal(s.writes,0);
  globalThis.indexedDB=storage();globalThis.localStorage=legacy();
  const recovered=await readStoredMasterOperation(42);assert.equal(recovered.serverBacked,true);assert.deepEqual(recovered.args,operation.args);
  await prepareMasterOperation(42,recovered);s.blocked=false;await addAcademicYear(recovered.args[0],recovered.key,42);await clearStoredMasterOperation(42,recovered.key);
  assert.equal(s.writes,1);assert.equal(s.record,null);globalThis.indexedDB=a;assert.equal(await readStoredMasterOperation(42),null);
});
test('hasil commit diperiksa tanpa mengulangi perubahan dan pembersihan menunggu hasil pasti',async t=>{
  const s=setup(t);await reserveMasterOperation(42,operation);
  await assert.rejects(clearStoredMasterOperation(42,operation.key),e=>e.status===409);assert.ok(s.record);
  s.commitBeforeLoss=true;await assert.rejects(addAcademicYear(operation.args[0],operation.key,42));assert.equal(s.writes,1);
  globalThis.indexedDB=storage();globalThis.localStorage=legacy();const record=await readStoredMasterOperation(42);
  assert.equal((await readAdminOperation(record.key)).hasil.ok,true);await clearStoredMasterOperation(42,record.key);assert.equal(s.writes,1);
});
test('proses berbeda di perangkat lain ditahan, proses asal dapat ditutup',async t=>{
  const s=setup(t);await reserveMasterOperation(42,operation);globalThis.indexedDB=storage();globalThis.localStorage=legacy();
  await assert.rejects(reserveMasterOperation(42,{...operation,key:'b'.repeat(32)}),e=>e.pendingMaster===true);
  assert.equal(s.record.key,operation.key);await closeMasterOperation(operation.key,42);await clearStoredMasterOperation(42,operation.key);assert.equal(s.record,null);assert.equal(s.writes,0);
});
test('catatan legacy dipindahkan tanpa menimpa catatan berbeda, lalu dapat didaftarkan untuk pemulihan server',async t=>{
  const s=setup(t);writePendingMasterOperation(globalThis.localStorage,42,operation);
  const pending=await readStoredMasterOperation(42);assert.equal(pending.key,operation.key);assert.equal(readPendingMasterOperation(globalThis.localStorage,42),null);
  await prepareMasterOperation(42,pending);const different={...operation,key:'b'.repeat(32)};writePendingMasterOperation(globalThis.localStorage,42,different);
  assert.equal((await readStoredMasterOperation(42)).key,operation.key);assert.equal(readPendingMasterOperation(globalThis.localStorage,42).key,different.key);
  await closeMasterOperation(operation.key,42);await clearStoredMasterOperation(42,operation.key);assert.equal((await readStoredMasterOperation(42)).key,different.key);assert.equal(s.record,null);
});
test('backend pemulihan tidak tersedia tidak menghapus kiriman lama',async t=>{
  const s=setup(t);await reserveMasterOperation(42,operation);s.unavailable=true;
  await assert.rejects(prepareMasterOperation(42,operation),e=>e.status===404 && e.pendingMaster);assert.equal((await readStoredMasterOperation(42)).key,operation.key);assert.equal(s.writes,0);
});
test('perangkat baru tanpa IndexedDB dapat memakai catatan server dan membersihkannya setelah penutupan',async t=>{
  const s=setup(t);await reserveMasterOperation(42,operation);globalThis.indexedDB=undefined;
  assert.equal((await readStoredMasterOperation(42)).serverBacked,true);await prepareMasterOperation(42,operation);await closeMasterOperation(operation.key,42);await clearStoredMasterOperation(42,operation.key);assert.equal(s.record,null);
});
test('pemulihan server tetap terbaca ketika akses localStorage perangkat baru diblokir browser',async t=>{
  setup(t);await reserveMasterOperation(42,operation);const previous=globalThis.localStorage;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new DOMException('blocked','SecurityError')}});
  try{assert.equal((await readStoredMasterOperation(42)).serverBacked,true)}
  finally{Object.defineProperty(globalThis,'localStorage',{configurable:true,writable:true,value:previous})}
});
