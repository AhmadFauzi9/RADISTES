import test from 'node:test';
import assert from 'node:assert/strict';
import { startStudentOperation, readPendingStudentOperation, retryPendingStudentOperation, checkPendingStudentOperation, cancelPendingStudentOperation } from '../src/lib/studentPendingOperation.mjs';

function storage() {
  const records=new Map();
  return {open(){const opening={};queueMicrotask(()=>{
    opening.result={close(){},transaction(){const tx={};
      const request=action=>{const req={};queueMicrotask(()=>{try{req.result=action();req.onsuccess?.();queueMicrotask(()=>tx.oncomplete?.())}catch(error){req.error=error;tx.error=error;tx.onabort?.()}});return req};
      tx.objectStore=()=>({get:key=>request(()=>records.get(key)),add:(value,key)=>request(()=>{if(records.has(key))throw new DOMException('exists','ConstraintError');records.set(key,structuredClone(value));return key}),delete:key=>request(()=>records.delete(key))});return tx;
    }};opening.onsuccess();});return opening}};
}
const args=[1,7,8,{biodata:{tempat_lahir:'Kota Fiktif'},data_awal:{biodata:{tempat_lahir:'Kota Awal'}}}];
function environment(t){
  const previous={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,BroadcastChannel:globalThis.BroadcastChannel};
  t.after(()=>Object.assign(globalThis,previous));
  globalThis.indexedDB=storage();globalThis.BroadcastChannel=undefined;
  const state={record:null,final:new Set(),writes:0,blocked:true,commitBeforeLoss:false,restricted:false,cancelled:false,sequence:[]};
  globalThis.fetch=async(url,options={})=>{
    state.sequence.push([url,options.method||'GET']);
    if(url.includes('/siswa/pemulihan')){
      assert.equal(options.headers['X-Radister-Account'],'42');
      if(state.unavailable)return Response.json({error:'Backend belum diperbarui'},{status:404});
      if(options.method==='PUT'){
        const record={accountId:'42',...JSON.parse(options.body)};
        if(state.record && state.record.key!==record.key)return Response.json({error:'Masih ada proses'},{status:409});
        state.record=record;return Response.json({ok:true});
      }
      if(options.method==='DELETE'){
        assert.ok(url.endsWith('/selesai'),'recovery completion route must not overlap membership deletion');
        const key=url.split('/').at(-2);assert.ok(state.final.has(key),'unconfirmed recovery deleted');
        if(state.record?.key===key)state.record=null;return Response.json({ok:true});
      }
      const key=new URL(url,'http://uji').searchParams.get('kunci');
      return Response.json({proses:state.record && (state.restricted?{...state.record,args:[],restricted:true}:state.record),local_final:state.final.has(key)});
    }
    if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_siswa:1,impor_baris_parsial:1,pembersihan_siswa:1,perkembangan_siswa:1});
    if(url.includes('/admin/operasi/'))return Response.json({status:'selesai',jenis:state.record?.kind==='perkembangan'?'siswa.perkembangan':'siswa.pembersihan',hasil:{ok:true}});
    if(url.includes('/operasi-edit-siswa/')){
      if(state.restricted)return Response.json({error:'Hak akses berubah'},{status:403});
      const key=url.split('/').at(-1);assert.ok(state.final.has(key));
      return Response.json({status:'selesai',jenis:'siswa.perubahan',hasil:{ok:true}});
    }
    if(url.includes('/operasi-siswa/')){
      if(url.endsWith('/batalkan') && state.restricted)return Response.json({error:'Hak akses berubah'},{status:403});
      const key=url.split('/').at(-2);state.final.add(key);state.cancelled=true;
      return Response.json({status:url.endsWith('/tutup')?'ditutup':'dibatalkan'});
    }
    assert.ok(state.record,'mutation was sent before durable reservation');
    assert.equal(options.headers['X-Radister-Account'],'42');
    const key=options.headers['Idempotency-Key'];
    if(state.blocked && !state.commitBeforeLoss)throw new TypeError('Offline before saving');
    if(!state.final.has(key)){state.writes++;state.final.add(key)}
    if(state.blocked)throw new TypeError('Response lost after commit');
    return new Response(null,{status:204});
  };
  return state;
}

test('perangkat B tanpa catatan browser melanjutkan kiriman dari server; perangkat A membersihkan catatan lama',async t=>{
  const state=environment(t), deviceA=globalThis.indexedDB;
  await assert.rejects(startStudentOperation(42,'edit',args));
  assert.ok(state.record);assert.equal(state.writes,0);
  assert.equal(state.sequence[0][0],'/api/v1/siswa/pemulihan');
  globalThis.indexedDB=storage();
  const pending=await readPendingStudentOperation(42);
  assert.equal(pending.serverBacked,true);assert.deepEqual(pending.args,args);
  const key=pending.key;state.blocked=false;
  await retryPendingStudentOperation(42);
  assert.equal(state.writes,1);assert.ok(state.final.has(key));assert.equal(state.record,null);
  globalThis.indexedDB=deviceA;
  assert.equal(await readPendingStudentOperation(42),null);
});
test('hasil yang sudah commit dapat diperiksa dari perangkat lain tanpa mengubah data lagi',async t=>{
  const state=environment(t);state.commitBeforeLoss=true;
  await assert.rejects(startStudentOperation(42,'edit',args));
  assert.equal(state.writes,1);
  globalThis.indexedDB=storage();
  assert.equal((await checkPendingStudentOperation(42)).status,'selesai');
  assert.equal(state.writes,1);assert.equal(state.record,null);
});
test('dua perangkat tidak mengganti proses aktif dengan kiriman baru',async t=>{
  const state=environment(t);
  await assert.rejects(startStudentOperation(42,'edit',args));
  const key=state.record.key;
  globalThis.indexedDB=storage();
  await assert.rejects(startStudentOperation(42,'edit',args),error=>error.status===409 && error.pendingStudent);
  assert.equal(state.record.key,key);assert.equal((await readPendingStudentOperation(42)).key,key);
  await cancelPendingStudentOperation(42);
  assert.equal(state.cancelled,true);assert.equal(state.record,null);assert.equal(state.writes,0);
});
test('hak akses dicabut: perangkat baru menerima catatan tanpa biodata dan tetap bisa menutupnya',async t=>{
  const state=environment(t);
  await assert.rejects(startStudentOperation(42,'edit',args));
  globalThis.indexedDB=storage();state.restricted=true;
  const pending=await readPendingStudentOperation(42);
  assert.equal(pending.restricted,true);assert.deepEqual(pending.args,[]);
  await assert.rejects(checkPendingStudentOperation(42),error=>error.status===403);
  await cancelPendingStudentOperation(42);
  assert.equal(state.record,null);assert.equal(state.writes,0);
});
test('catatan server dapat dibaca dan dilanjutkan meski perangkat baru tidak menyediakan IndexedDB',async t=>{
  const state=environment(t);
  await assert.rejects(startStudentOperation(42,'edit',args));
  globalThis.indexedDB=undefined;state.blocked=false;
  assert.equal((await readPendingStudentOperation(42)).serverBacked,true);
  await retryPendingStudentOperation(42);
  assert.equal(state.writes,1);assert.equal(state.record,null);
});

test('pengulangan ke backend yang tidak mendukung pemulihan tidak menghapus kiriman lama dari browser',async t=>{
  const state=environment(t);
  await assert.rejects(startStudentOperation(42,'edit',args));
  const key=state.record.key;
  state.unavailable=true;
  await assert.rejects(retryPendingStudentOperation(42),error=>error.status===404 && error.pendingStudent);
  assert.equal((await readPendingStudentOperation(42)).key,key);
  assert.equal(state.writes,0);
});

test('pembersihan dapat dilanjutkan dari perangkat lain dengan kunci dan cakupan yang sama',async t=>{
  const state=environment(t);
  const cleanup=[3,4,5,{rombel_id:4,periode_id:5,cakupan:'identitas',nis:'000001'}];
  await assert.rejects(startStudentOperation(42,'pembersihan',cleanup));
  const key=state.record.key;
  globalThis.indexedDB=storage();
  const pending=await readPendingStudentOperation(42);assert.equal(pending.kind,'pembersihan');assert.deepEqual(pending.args,cleanup);
  state.blocked=false;await retryPendingStudentOperation(42);
  assert.equal(state.writes,1);assert.equal(state.record,null);assert.ok(state.final.has(key));
});

test('pembersihan yang sudah commit dapat diperiksa tanpa menghapus dua kali',async t=>{
  const state=environment(t);state.commitBeforeLoss=true;
  await assert.rejects(startStudentOperation(42,'pembersihan',[3,4,5,{rombel_id:4,periode_id:5,cakupan:'keanggotaan',nis:'000001'}]));
  assert.equal(state.writes,1);globalThis.indexedDB=storage();
  assert.equal((await checkPendingStudentOperation(42)).jenis,'siswa.pembersihan');
  assert.equal(state.writes,1);assert.equal(state.record,null);
});

test('kenaikan dapat dilanjutkan dari perangkat lain tanpa mengubah siswa tujuan',async t=>{
  const state=environment(t);const body=[3,207,5,{jenis:'naik',tahun_tujuan_id:8,kelas_tujuan:'8B',nis:'0001'}];
  await assert.rejects(startStudentOperation(42,'perkembangan',body));const key=state.record.key;globalThis.indexedDB=storage();const pending=await readPendingStudentOperation(42);assert.equal(pending.kind,'perkembangan');assert.deepEqual(pending.args,body);state.blocked=false;await retryPendingStudentOperation(42);assert.equal(state.writes,1);assert.ok(state.final.has(key));assert.equal(state.record,null);
});
test('hasil kelulusan yang sudah commit bisa diperiksa dari perangkat lain',async t=>{
  const state=environment(t);state.commitBeforeLoss=true;await assert.rejects(startStudentOperation(42,'perkembangan',[3,207,5,{jenis:'lulus',tahun_tujuan_id:0,kelas_tujuan:'',nis:'0001'}]));globalThis.indexedDB=storage();assert.equal((await checkPendingStudentOperation(42)).jenis,'siswa.perkembangan');assert.equal(state.writes,1);assert.equal(state.record,null);
});
