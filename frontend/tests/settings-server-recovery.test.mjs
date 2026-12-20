import test from 'node:test';
import assert from 'node:assert/strict';
import {startSettingsOperation,readPendingSettings,retryPendingSettings,checkPendingSettings,closePendingSettings} from '../src/lib/settingsPendingOperation.mjs';

function storage(){const values=new Map();return {open(){const opening={};queueMicrotask(()=>{
 opening.result={close(){},transaction(){const tx={};const request=action=>{const r={};queueMicrotask(()=>{try{r.result=action();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.())}catch(error){r.error=error;tx.error=error;tx.onabort?.()}});return r};tx.objectStore=()=>({get:key=>request(()=>values.get(key)),add:(value,key)=>request(()=>{if(values.has(key))throw new DOMException('exists','ConstraintError');values.set(key,structuredClone(value));return key}),delete:key=>request(()=>values.delete(key))});return tx}};opening.onsuccess();});return opening}}}

function setup(t){
 const old={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel};t.after(()=>Object.assign(globalThis,old));
 globalThis.indexedDB=storage();globalThis.BroadcastChannel=undefined;
 const s={record:null,final:new Map(),offline:true,commitBeforeLoss:false,writes:0,restricted:false,stageOffline:false};
 globalThis.fetch=async(url,o={})=>{
  if(url.includes('/pengaturan-raport/pemulihan')){
   assert.equal(o.headers['X-Radister-Account'],'42');
   if(o.method==='PUT'){
    if(s.stageOffline)throw new Error('Pendaftaran terputus');
    const r={accountId:'42',...JSON.parse(o.body)};
    if(s.record&&s.record.key!==r.key)return Response.json({error:'Proses lain masih aktif'},{status:409});
    s.record=r;return Response.json({ok:true});
   }
   if(o.method==='DELETE'){const key=url.split('/').at(-1);assert.ok(s.final.has(key));if(s.record?.key===key)s.record=null;return Response.json({ok:true});}
   const key=new URL(url,'http://uji').searchParams.get('kunci');
   return Response.json({proses:s.record?(s.restricted?{...s.record,args:[],restricted:true}:s.record):null,local_final:s.final.has(key)});
  }
  if(url.endsWith('/kapabilitas-operasi-siswa'))return Response.json({idempotensi_pengaturan:1,idempotensi_master:1});
  assert.equal(o.headers['X-Radister-Account'],'42');
  if(url.endsWith('/tutup')){const key=url.split('/').at(-2);const status=s.final.has(key)?'ditutup':'dibatalkan';s.final.set(key,s.final.get(key)||{closed:true});return Response.json({status});}
  if(url.includes('/admin/operasi/')||url.includes('/operasi-pengaturan/')){
   const key=url.split('/').at(-1).split('?')[0],result=s.final.get(key);
   if(!result)return Response.json({error:'Belum tersedia'},{status:404});
   return Response.json({status:'selesai',jenis:result.kind,hasil:result.value});
  }
  assert.ok(s.record,'mutation before server registration');
  if(s.offline&&!s.commitBeforeLoss)throw new Error('Respons terputus');
  const key=o.headers['Idempotency-Key'];
  if(!s.final.has(key)){s.writes++;s.final.set(key,{kind:s.record.kind==='year'?'tahun_ajaran.aktif':s.record.kind==='wali'?'pengaturan_wali.simpan':'pengaturan_raport.simpan',value:s.record.kind==='year'?{ok:true}:{revision:4}});}
  if(s.offline)throw new Error('Respons sesudah commit hilang');
  return Response.json(s.final.get(key).value);
 };return s;
}

test('pengaturan bergambar dilanjutkan di perangkat B dan salinan lama A dibersihkan',async t=>{
 const s=setup(t),a=globalThis.indexedDB,args=[{namaMadrasah:'Sekolah Fiktif',logoKop:'gambar fiktif',ttdKepala:'ttd fiktif'},3];
 await assert.rejects(startSettingsOperation(42,'admin',args));assert.ok(s.record);assert.equal(s.writes,0);
 const key=s.record.key;globalThis.indexedDB=storage();
 const pending=await readPendingSettings(42);assert.equal(pending.key,key);assert.deepEqual(pending.args,args);
 s.offline=false;assert.equal((await retryPendingSettings(42)).revision,4);assert.equal(s.writes,1);assert.equal(s.record,null);
 globalThis.indexedDB=a;assert.equal(await readPendingSettings(42),null);
});

test('respons setelah commit hilang dapat diperiksa di perangkat lain tanpa simpan ulang',async t=>{
 const s=setup(t);s.commitBeforeLoss=true;
 await assert.rejects(startSettingsOperation(42,'admin',[{namaMadrasah:'Sekolah Fiktif'},3]));assert.equal(s.writes,1);
 globalThis.indexedDB=storage();assert.equal((await checkPendingSettings(42)).revision,4);assert.equal(s.writes,1);assert.equal(s.record,null);
});

test('Wali kehilangan penugasan hanya dapat menutup, tanpa membuka atau mengirim isi lagi',async t=>{
 const s=setup(t);await assert.rejects(startSettingsOperation(42,'wali',[3,9,3,'12345678901234','ttd fiktif',false,'']));
 s.restricted=true;globalThis.indexedDB=storage();
 const r=await readPendingSettings(42);assert.equal(r.restricted,true);assert.deepEqual(r.args,[]);
 await assert.rejects(retryPendingSettings(42),error=>error.status===403&&error.pendingSettings);
 await assert.rejects(checkPendingSettings(42),/Hak akses/);
 assert.equal((await closePendingSettings(42)).status,'dibatalkan');assert.equal(s.record,null);assert.equal(s.writes,0);
});

test('aktivasi tahun dipulihkan sebagai proses tersendiri dengan identitas sama',async t=>{
 const s=setup(t);await assert.rejects(startSettingsOperation(42,'year',[7]));const key=s.record.key;
 globalThis.indexedDB=storage();const r=await readPendingSettings(42);assert.equal(r.kind,'year');assert.deepEqual(r.args,[7]);assert.equal(r.key,key);
 s.offline=false;assert.equal((await retryPendingSettings(42)).ok,true);assert.equal(s.writes,1);
});

test('proses lain tidak menimpa server dan pendaftaran gagal tidak mengirim pengaturan',async t=>{
 const s=setup(t);await assert.rejects(startSettingsOperation(42,'admin',[{},0]));const key=s.record.key;
 globalThis.indexedDB=storage();await assert.rejects(startSettingsOperation(42,'year',[7]),error=>error.pendingSettings&&error.status===409);assert.equal(s.record.key,key);assert.equal(s.writes,0);
 await closePendingSettings(42);s.stageOffline=true;
 await assert.rejects(startSettingsOperation(42,'admin',[{},0]),error=>error.pendingSettings);assert.equal(s.record,null);assert.equal(s.writes,0);
 assert.ok(await readPendingSettings(42));
});
