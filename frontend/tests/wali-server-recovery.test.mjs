import test from 'node:test';
import assert from 'node:assert/strict';
import { readWaliPending, writeWaliPending, readStoredWaliPending, reserveStoredWaliPending, prepareStoredWaliPending, clearStoredWaliPending } from '../src/lib/waliPendingOperation.mjs';

const key = 'a'.repeat(32), nextKey = 'b'.repeat(32);
const scope = ['11','2096/2097','GANJIL'].join('\0');
const request = {periodId:0,year:'2096/2097',semester:'GANJIL',rows:[{rombel:'7A',nama:'Guru Fiktif',telepon:'0812',kode_wali_asal:'',nama_wali_asal:'',telepon_asal:''}]};
const storage = () => { const map = new Map(); return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}; };

test('perangkat B membaca isi dari server dan pembersihan B membersihkan catatan lama A', async t => {
 const original = globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const a=storage(), b=storage();let remote=null, final=false;
 globalThis.fetch=async(url,options={})=>{
  if(options.method==='PUT'){const incoming=JSON.parse(options.body);assert.equal(incoming.key,key);remote=incoming;return Response.json({ok:true});}
  if(options.method==='DELETE'){assert.ok(url.includes(key));remote=null;final=true;return Response.json({ok:true});}
  return Response.json({proses:remote,local_final:final});
 };
 await reserveStoredWaliPending(a,scope,key,request);
 assert.deepEqual(await readStoredWaliPending(b,scope),{key,request});
 assert.equal(readWaliPending(b,scope),null);
 await prepareStoredWaliPending(scope,key,request);
 await clearStoredWaliPending(b,scope,key);
 assert.equal(await readStoredWaliPending(a,scope),null);
 assert.equal(readWaliPending(a,scope),null);
});

test('catatan lama browser tetap tersedia dan dapat didaftarkan sebelum pengulangan', async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const local=storage();writeWaliPending(local,scope,key,request);
 let registered;
 globalThis.fetch=async(_url,options)=>{
  if(options.method==='PUT'){registered=JSON.parse(options.body);return Response.json({ok:true})}
  return Response.json({proses:null,local_final:false});
 };
 assert.deepEqual(await readStoredWaliPending(local,scope),{key,request});
 await prepareStoredWaliPending(scope,key,request);
 assert.deepEqual(registered,{key,request});
});

test('kiriman baru tidak menimpa proses server yang berbeda',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const local=storage();let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({proses:{key,request},local_final:false})};
 await assert.rejects(reserveStoredWaliPending(local,scope,nextKey,request),error=>error.pendingWali===true);
 assert.equal(calls,1);assert.equal(readWaliPending(local,scope),null);
});

test('respons pendaftaran hilang mempertahankan isi lokal dan identitas proses',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const local=storage();let calls=0;
 globalThis.fetch=async()=>{if(++calls===1)return Response.json({proses:null,local_final:false});throw new TypeError('offline')};
 await assert.rejects(reserveStoredWaliPending(local,scope,key,request),error=>error.pendingWali===true);
 assert.deepEqual(readWaliPending(local,scope),{key,request});
});

test('pembersihan gagal tidak membuang salinan browser',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 const local=storage();writeWaliPending(local,scope,key,request);
 globalThis.fetch=async()=>Response.json({error:'Impor belum selesai'},{status:409});
 await assert.rejects(clearStoredWaliPending(local,scope,key),error=>error.pendingWali===true);
 assert.deepEqual(readWaliPending(local,scope),{key,request});
});

test('periode salah, data sandi, dan respons server tidak lengkap ditolak',async t=>{
 const original=globalThis.fetch;t.after(()=>globalThis.fetch=original);
 await assert.rejects(prepareStoredWaliPending(scope,key,{...request,semester:'GENAP'}),/periode/);
 await assert.rejects(prepareStoredWaliPending(scope,key,{...request,password:'dilarang'}),/periode/);
 globalThis.fetch=async()=>Response.json({});
 await assert.rejects(readStoredWaliPending(storage(),scope),/tidak lengkap/);
});
