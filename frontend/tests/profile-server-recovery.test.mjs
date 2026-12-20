import test from 'node:test';
import assert from 'node:assert/strict';
import {startProfileOperation,readPendingProfile,retryPendingProfile,checkPendingProfile,closePendingProfile} from '../src/lib/profilePendingOperation.mjs';

function storage(){const values=new Map();return {open(){const opening={};queueMicrotask(()=>{
 opening.result={close(){},transaction(){const tx={};const request=action=>{const r={};queueMicrotask(()=>{try{r.result=action();r.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.())}catch(error){r.error=error;tx.error=error;tx.onabort?.()}});return r};tx.objectStore=()=>({get:key=>request(()=>values.get(key)),add:(value,key)=>request(()=>{if(values.has(key))throw new DOMException('exists','ConstraintError');values.set(key,structuredClone(value));return key}),delete:key=>request(()=>values.delete(key))});return tx}};opening.onsuccess();});return opening}}}
function setup(t){
 const old={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel};t.after(()=>Object.assign(globalThis,old));globalThis.indexedDB=storage();globalThis.BroadcastChannel=undefined;
 const s={record:null,final:new Map(),offline:true,commitBeforeLoss:false,writes:0,stageOffline:false,staged:[],photo:null};
 globalThis.fetch=async(url,o={})=>{
  if(url.endsWith('/me/kapabilitas'))return Response.json({idempotensi_profil:1});
  assert.equal(o.headers['X-Radister-Account'],'42');
  if(url.includes('/me/pemulihan')){
   if(o.method==='PUT'){
    s.staged.push(JSON.parse(o.body));if(s.stageOffline)throw new Error('Pendaftaran terputus');
    const r={accountId:'42',...JSON.parse(o.body)};if(s.record&&s.record.key!==r.key)return Response.json({error:'Proses lain masih aktif'},{status:409});s.record=r;return Response.json({ok:true});
   }
   if(o.method==='DELETE'){const key=url.split('/').at(-1);assert.ok(s.final.has(key));s.record=null;return Response.json({ok:true});}
   const key=new URL(url,'http://uji').searchParams.get('kunci');return Response.json({proses:s.record,local_final:s.final.has(key)});
  }
  if(url.includes('/me/operasi/')){
   const closing=url.endsWith('/tutup'),key=url.split('/').at(closing?-2:-1);
   if(closing&&!s.final.has(key))s.final.set(key,{status:'dibatalkan',jenis:'profil.dibatalkan'});
   const result=s.final.get(key);return result?Response.json(result):Response.json({error:'Belum tersedia'},{status:404});
  }
  assert.ok(s.record,'mutation before server registration');
  if(s.offline&&!s.commitBeforeLoss)throw new Error('Respons terputus');
  const key=o.headers['Idempotency-Key'];
  if(!s.final.has(key)){s.writes++;s.final.set(key,{status:'selesai',jenis:`profil.${s.record.kind}`});if(s.record.kind==='foto')s.photo=o.body;}
  if(s.offline)throw new Error('Respons setelah commit hilang');
  return new Response(null,{status:204});
 };return s;
}
test('nama dan username dilanjutkan di perangkat B, salinan asal dibersihkan',async t=>{
 const s=setup(t),a=indexedDB,args=[{nama:'Guru Fiktif',username:'guru-fiktif'}];
 await assert.rejects(startProfileOperation(42,'identitas',args));const key=s.record.key;assert.equal(s.writes,0);
 globalThis.indexedDB=storage();const r=await readPendingProfile(42);assert.equal(r.key,key);assert.deepEqual(r.args,args);
 s.offline=false;await retryPendingProfile(42);assert.equal(s.writes,1);assert.equal(s.record,null);
 globalThis.indexedDB=a;assert.equal(await readPendingProfile(42),null);
});
test('foto dikodekan untuk server dan dikembalikan sebagai Blob dengan byte yang sama',async t=>{
 const s=setup(t),blob=new Blob([new Uint8Array([137,80,78,71,13,10,26,10,1,2,3])],{type:'image/png'});
 await assert.rejects(startProfileOperation(42,'foto',[blob]));assert.equal(typeof s.record.args[0].data,'string');
 globalThis.indexedDB=storage();const r=await readPendingProfile(42);assert.ok(r.args[0] instanceof Blob);assert.equal(r.args[0].type,blob.type);assert.deepEqual(await r.args[0].arrayBuffer(),await blob.arrayBuffer());
 s.offline=false;await retryPendingProfile(42);assert.deepEqual(await s.photo.arrayBuffer(),await blob.arrayBuffer());assert.equal(s.writes,1);
});
test('pemulihan password hanya marker, hasil dapat diperiksa di perangkat lain',async t=>{
 const s=setup(t);s.commitBeforeLoss=true;const current='AwalFiktif123!',next='BaruFiktif123!';
 await assert.rejects(startProfileOperation(42,'password',[current,next]));assert.equal(s.writes,1);assert.deepEqual(s.record.args,[]);assert.doesNotMatch(JSON.stringify(s.staged),/AwalFiktif123|BaruFiktif123/);
 globalThis.indexedDB=storage();const r=await readPendingProfile(42);assert.equal(r.kind,'password');assert.deepEqual(r.args,[]);
 const before=s.staged.length;await assert.rejects(retryPendingProfile(42),/isi kembali password/);assert.equal(s.staged.length,before);
 assert.equal((await checkPendingProfile(42)).jenis,'profil.password');assert.equal(s.writes,1);assert.equal(s.record,null);
});
test('password yang belum tersimpan ditutup tanpa mengirim isian kembali',async t=>{
 const s=setup(t);await assert.rejects(startProfileOperation(42,'password',['AwalFiktif123!','BaruFiktif123!']));
 globalThis.indexedDB=storage();assert.equal((await closePendingProfile(42)).status,'dibatalkan');assert.equal(s.writes,0);assert.equal(s.record,null);
});
test('proses lain tidak menimpa catatan, pendaftaran gagal tidak mengirim perubahan',async t=>{
 const s=setup(t);await assert.rejects(startProfileOperation(42,'identitas',[{nama:'Fiktif'}]));const key=s.record.key;
 globalThis.indexedDB=storage();await assert.rejects(startProfileOperation(42,'hapus_foto',[]),error=>error.pendingProfile&&error.status===409);assert.equal(s.record.key,key);
 await closePendingProfile(42);s.stageOffline=true;await assert.rejects(startProfileOperation(42,'identitas',[{nama:'Baru'}]),error=>error.pendingProfile);assert.equal(s.writes,0);assert.equal(s.record,null);assert.ok(await readPendingProfile(42));
});
test('data password terselip dalam identitas ditahan sebelum pendaftaran server',async t=>{
 const s=setup(t);await assert.rejects(startProfileOperation(42,'identitas',[{nama:'Fiktif',password:'dilarang'}]),/identitas Profil/);assert.equal(s.staged.length,0);assert.equal(s.writes,0);assert.equal(await readPendingProfile(42),null);
});
