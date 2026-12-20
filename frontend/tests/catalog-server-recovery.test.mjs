import test from 'node:test';
import assert from 'node:assert/strict';
import {startCatalogOperation,readPendingCatalogOperation,retryPendingCatalogOperation,checkPendingCatalogOperation,closePendingCatalogOperation} from '../src/lib/catalogPendingOperation.mjs';

function storage(){const values=new Map();return {open(){const opening={};queueMicrotask(()=>{
  opening.result={close(){},transaction(){const tx={};const request=action=>{const r={};queueMicrotask(()=>{try{r.result=action();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.())}catch(error){r.error=error;tx.error=error;tx.onabort?.()}});return r};tx.objectStore=()=>({get:key=>request(()=>values.get(key)),add:(value,key)=>request(()=>{if(values.has(key))throw new DOMException('exists','ConstraintError');values.set(key,structuredClone(value));return key}),delete:key=>request(()=>values.delete(key))});return tx}};opening.onsuccess();});return opening}}}
const items=[{id:'ipa_uji',name:'IPA Fiktif',code:'IPA_UJI',active:true,parentId:''}];
function setup(t){const old={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel};t.after(()=>Object.assign(globalThis,old));globalThis.indexedDB=storage();globalThis.BroadcastChannel=undefined;
  const s={record:null,final:new Map(),blocked:true,commitBeforeLoss:false,revision:3,writes:0,allowed:true,stageOffline:false,apiMissing:false};
  globalThis.fetch=async(url,o={})=>{
    if(url.includes('/mata-pelajaran/pemulihan')){
      assert.equal(o.headers['X-Radister-Account'],'42');
      if(s.apiMissing)return Response.json({error:'Backend lama'},{status:404});
      if(o.method==='PUT'){
        if(s.stageOffline)throw new Error('Server belum menerima kiriman');
        const record={accountId:'42',...JSON.parse(o.body)};
        if(s.record && s.record.key!==record.key)return Response.json({error:'Proses masih aktif'},{status:409});
        s.record=record;return Response.json({ok:true});
      }
      if(o.method==='DELETE'){const key=url.split('/').at(-1);assert.ok(s.final.has(key));if(s.record?.key===key)s.record=null;return Response.json({ok:true})}
      const key=new URL(url,'http://uji').searchParams.get('kunci');return Response.json({proses:s.allowed?s.record:null,local_final:s.final.has(key),allowed:s.allowed});
    }
    if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_mapel:1});
    if(url.includes('/admin/operasi/')){const key=url.split('/').at(-1);return Response.json({status:'selesai',jenis:'mata_pelajaran.simpan',hasil:{revision:s.final.get(key)}})}
    if(url.endsWith('/tutup')){const key=url.split('/').at(-2);if(s.final.get(key))return Response.json({status:'selesai',revision:s.final.get(key)});s.final.set(key,0);return Response.json({status:'dibatalkan'})}
    assert.equal(url,'/api/v1/mata-pelajaran');assert.equal(o.headers['X-Radister-Account'],'42');assert.ok(s.record,'save before reservation');
    if(s.blocked && !s.commitBeforeLoss)throw new Error('Respons terputus');
    const key=o.headers['Idempotency-Key'],body=JSON.parse(o.body);
    if(!s.final.has(key)){
      if(body.revision!==s.revision)return Response.json({error:'Katalog berubah di sesi lain'},{status:422});
      s.writes++;s.revision++;s.final.set(key,s.revision);
    }
    if(s.blocked)throw new Error('Respons sesudah commit hilang');
    return Response.json({revision:s.final.get(key)});
  };return s;
}
test('perangkat baru mengambil isi dan revisi dari server, melanjutkan tanpa revisi ganda, asal membersihkan catatan',async t=>{
  const s=setup(t),a=globalThis.indexedDB;
  await assert.rejects(startCatalogOperation(42,items,3));assert.ok(s.record);assert.equal(s.writes,0);
  const key=s.record.key;globalThis.indexedDB=storage();
  const pending=await readPendingCatalogOperation(42);assert.equal(pending.key,key);assert.equal(pending.serverBacked,true);assert.deepEqual(pending.items,items);
  s.blocked=false;assert.equal((await retryPendingCatalogOperation(42)).revision,4);assert.equal(s.writes,1);assert.equal(s.record,null);
  globalThis.indexedDB=a;assert.equal(await readPendingCatalogOperation(42),null);
});
test('respons hilang sesudah commit diperiksa di perangkat lain tanpa simpan ulang',async t=>{
  const s=setup(t);s.commitBeforeLoss=true;
  await assert.rejects(startCatalogOperation(42,items,3));assert.equal(s.writes,1);
  globalThis.indexedDB=storage();assert.equal((await checkPendingCatalogOperation(42)).revision,4);assert.equal(s.writes,1);assert.equal(s.record,null);
});
test('proses berbeda dari perangkat lain ditolak, penutupan mempertahankan bukti hasil',async t=>{
  const s=setup(t);await assert.rejects(startCatalogOperation(42,items,3));const key=s.record.key;
  globalThis.indexedDB=storage();await assert.rejects(startCatalogOperation(42,items,3),e=>e.status===409 && e.pendingCatalog);assert.equal(s.record.key,key);
  assert.equal((await closePendingCatalogOperation(42)).status,'dibatalkan');assert.equal(s.record,null);assert.equal(s.writes,0);
});
test('revisi Admin lain menolak kiriman lama dan catatan baru dibersihkan setelah penutupan',async t=>{
  const s=setup(t);await assert.rejects(startCatalogOperation(42,items,3));globalThis.indexedDB=storage();s.revision=4;s.blocked=false;
  await assert.rejects(retryPendingCatalogOperation(42),e=>e.status===422);assert.equal(s.writes,0);assert.equal(s.record,null);assert.equal(s.revision,4);
});
test('kiriman belum diterima server hanya ada di browser asal; tidak dikirim ke backend tanpa pemulihan',async t=>{
  const s=setup(t),a=globalThis.indexedDB;s.stageOffline=true;
  await assert.rejects(startCatalogOperation(42,items,3));assert.equal(s.record,null);assert.equal(s.writes,0);
  globalThis.indexedDB=storage();assert.equal(await readPendingCatalogOperation(42),null);
  globalThis.indexedDB=a;s.apiMissing=true;
  await assert.rejects(retryPendingCatalogOperation(42),e=>e.status===404 && e.pendingCatalog);assert.ok(await readPendingCatalogOperation(42));
});
test('akun non-Admin tidak terhalang pemulihan katalog; perangkat baru tanpa IndexedDB dapat melanjutkan catatan server',async t=>{
  const s=setup(t);await assert.rejects(startCatalogOperation(42,items,3));globalThis.indexedDB=undefined;s.allowed=false;
  assert.equal(await readPendingCatalogOperation(42),null);s.allowed=true;s.blocked=false;
  assert.equal((await retryPendingCatalogOperation(42)).revision,4);assert.equal(s.record,null);
});
