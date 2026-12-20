import test from 'node:test';
import assert from 'node:assert/strict';
import {subscribeWaliPending,writeWaliPending,clearWaliPending,prepareStoredWaliPending,clearStoredWaliPending,readStoredWaliPending,readWaliPending} from '../src/lib/waliPendingOperation.mjs';

const scope=['42','2096/2097','GANJIL'].join('\0'),key='a'.repeat(32);
const request={periodId:3,year:'2096/2097',semester:'GANJIL',rows:[{rombel:'7A',nama:'Guru Fiktif',telepon:'',kode_wali_asal:'',nama_wali_asal:'',telepon_asal:''}]};
function storage(){const rows=new Map();return {getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v),removeItem:k=>rows.delete(k)};}
function event(type,properties={}){const e=new Event(type);for(const [key,value]of Object.entries(properties))Object.defineProperty(e,key,{value});return e;}
function setup(t){
 const old={window:globalThis.window,BroadcastChannel:globalThis.BroadcastChannel,fetch:globalThis.fetch};
 t.after(()=>Object.assign(globalThis,old));
 const target=new EventTarget();target.localStorage=storage();globalThis.window=target;
 const channels=[],messages=[];
 globalThis.BroadcastChannel=class {
  constructor(name){assert.equal(name,'radister-wali-pending-v1');channels.push(this);}
  postMessage(data){messages.push(data);for(const c of channels)if(c!==this&&!c.closed)c.onmessage?.({data});}
  close(){this.closed=true;}
 };
 return {target,channels,messages};
}

test('pemberitahuan kanal hanya menyegarkan akun/tahun/semester yang sama',t=>{
 const {channels}=setup(t);let calls=0;const stop=subscribeWaliPending(scope,()=>calls++);
 channels[0].onmessage({data:{scope:['99','2096/2097','GANJIL'].join('\0')}});
 channels[0].onmessage({data:{scope:['42','2097/2098','GANJIL'].join('\0')}});
 channels[0].onmessage({data:{scope:['42','2096/2097','GENAP'].join('\0')}});
 channels[0].onmessage({data:null});assert.equal(calls,0);
 channels[0].onmessage({data:{scope}});assert.equal(calls,1);stop();assert.equal(channels[0].closed,true);
});

test('storage cocok/clear dan fokus menyegarkan; storage lain diabaikan',t=>{
 const {target}=setup(t);let calls=0;const stop=subscribeWaliPending(scope,()=>calls++);
 target.dispatchEvent(event('storage',{key:'kunci tidak terkait'}));
 target.dispatchEvent(event('storage',{key:'radister_wali_pending_v1:'+encodeURIComponent(scope),storageArea:storage()}));
 assert.equal(calls,0);
 target.dispatchEvent(event('storage',{key:'radister_wali_pending_v1:'+encodeURIComponent(scope),storageArea:target.localStorage}));
 target.dispatchEvent(event('storage',{key:null,storageArea:target.localStorage}));
 target.dispatchEvent(event('focus'));assert.equal(calls,3);
 stop();target.dispatchEvent(event('focus'));target.dispatchEvent(event('storage',{key:null}));assert.equal(calls,3);
});

test('tulis dan hapus lokal memberi pemberitahuan tanpa mengirim data guru',t=>{
 const {target,messages}=setup(t);let calls=0;const stop=subscribeWaliPending(scope,()=>calls++);
 writeWaliPending(target.localStorage,scope,key,request);
 assert.ok(calls>0);const before=calls;
 clearWaliPending(target.localStorage,scope);assert.ok(calls>before);
 assert.ok(messages.length>=2);for(const data of messages)assert.deepEqual(data,{scope});stop();
});

test('tanpa BroadcastChannel, perubahan lokal/storage dan fokus tetap tersedia',t=>{
 const {target}=setup(t);globalThis.BroadcastChannel=undefined;
 let calls=0;const stop=subscribeWaliPending(scope,()=>calls++);
 writeWaliPending(target.localStorage,scope,key,request);
 assert.equal(calls,1);
 target.dispatchEvent(event('storage',{key:null}));target.dispatchEvent(event('focus'));assert.equal(calls,3);stop();
});

test('penyimpanan lokal gagal tidak mengumumkan keberhasilan',t=>{
 const {messages}=setup(t);
 assert.throws(()=>writeWaliPending({setItem(){throw new Error('Penyimpanan diblokir');}},scope,key,request));
 assert.deepEqual(messages,[]);
});

test('pendaftaran server memberi pemberitahuan hanya setelah hasil pasti',async t=>{
 const {messages}=setup(t);
 globalThis.fetch=async()=>Response.json({ok:true});
 await prepareStoredWaliPending(scope,key,request);assert.deepEqual(messages,[{scope}]);
 messages.length=0;globalThis.fetch=async()=>{throw new TypeError('Terputus');};
 await assert.rejects(prepareStoredWaliPending(scope,key,request));assert.deepEqual(messages,[]);
});

test('selesai di perangkat tanpa salinan lokal tetap menyegarkan dan membersihkan panel asal',async t=>{
 const {target,messages}=setup(t),other=storage();let finished=false,visible={key,request},reads=0;
 writeWaliPending(target.localStorage,scope,key,request);
 globalThis.fetch=async(_url,options)=>{
  if(options.method==='DELETE'){finished=true;return Response.json({ok:true});}
  reads++;return Response.json({proses:finished?null:{key,request},local_final:finished});
 };
 const tasks=[];const stop=subscribeWaliPending(scope,()=>{tasks.push(readStoredWaliPending(target.localStorage,scope).then(record=>{visible=record;}));});
 messages.length=0;
 await clearStoredWaliPending(other,scope,key);
 await new Promise(resolve=>setImmediate(resolve));await Promise.all(tasks);
 assert.ok(reads>0);assert.ok(messages.length>0);assert.equal(visible,null);assert.equal(readWaliPending(target.localStorage,scope),null);stop();
});

test('gagal menyelesaikan server tidak mengumumkan pembersihan',async t=>{
 const {target,messages}=setup(t);writeWaliPending(target.localStorage,scope,key,request);messages.length=0;
 globalThis.fetch=async()=>Response.json({error:'Hasil belum pasti'},{status:500});
 await assert.rejects(clearStoredWaliPending(target.localStorage,scope,key));
 assert.deepEqual(messages,[]);assert.equal(readWaliPending(target.localStorage,scope).key,key);
});
