import test from 'node:test';
import assert from 'node:assert/strict';
import {readProgressionCandidates,readAlumni,readStudentTransferNote,studentMutationOnce} from '../src/lib/authApi.js';

test('calon kenaikan memakai ID rombel periode asal, bukan ID master kelas',async t=>{
  const previous=globalThis.fetch;t.after(()=>globalThis.fetch=previous);const controller=new AbortController();
  globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/v1/siswa/perkembangan?periode_id=50&rombel_id=207');assert.equal(options.signal,controller.signal);return Response.json({siswa:[]});};
  await readProgressionCandidates(50,207,controller.signal);
});
test('alumni mengirim pencarian tahun dan pagination ke server',async t=>{
  const previous=globalThis.fetch;t.after(()=>globalThis.fetch=previous);
  globalThis.fetch=async url=>{const q=new URL(url,'http://uji').searchParams;assert.equal(q.get('tahun_id'),'8');assert.equal(q.get('cari'),'0001 & Ahmad');assert.equal(q.get('halaman'),'2');assert.equal(q.get('batas'),'10');assert.equal(q.has('kosong'),false);return Response.json({alumni:[],total:0});};
  await readAlumni({tahun_id:8,cari:'0001 & Ahmad',halaman:2,batas:10,kosong:''});
});
test('detail siswa membaca status pindahan pada kelas periode yang dipilih',async t=>{
  const previous=globalThis.fetch;t.after(()=>globalThis.fetch=previous);
  globalThis.fetch=async url=>{assert.equal(url,'/api/v1/siswa/15/perpindahan?periode_id=50&rombel_id=207');return Response.json({keterangan:'Pindahan dari 7A'});};
  assert.equal((await readStudentTransferNote(15,207,50)).keterangan,'Pindahan dari 7A');
});
test('kenaikan kelas diulang dengan ID dan tujuan identik ketika respons hilang',async t=>{
  const previous=globalThis.fetch;t.after(()=>globalThis.fetch=previous);const writes=[];const key='9'.repeat(32),body={jenis:'naik',tahun_tujuan_id:8,kelas_tujuan:'8B',nis:'0001'};
  globalThis.fetch=async(url,options)=>{if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_siswa:1,perkembangan_siswa:1});writes.push({url,options});if(writes.length===1)throw Error('Lost response');return Response.json({ok:true});};
  await studentMutationOnce('perkembangan',[15,207,50,body],key,42);
  assert.equal(writes.length,2);assert.equal(writes[0].url,'/api/v1/siswa/15/perkembangan?rombel_id=207&periode_id=50');assert.equal(writes[0].options.body,JSON.stringify(body));assert.equal(writes[1].options.body,writes[0].options.body);assert.equal(writes[1].options.headers['Idempotency-Key'],key);assert.equal(writes[1].options.headers['X-Radister-Account'],'42');
});
test('backend tanpa kapabilitas kenaikan tidak menerima pemrosesan siswa',async t=>{
  const previous=globalThis.fetch;t.after(()=>globalThis.fetch=previous);let count=0;globalThis.fetch=async()=>{count++;return Response.json({idempotensi_siswa:1});};
  await assert.rejects(studentMutationOnce('perkembangan',[15,207,50,{jenis:'lulus',nis:'0001'}],'8'.repeat(32),42),error=>error.status===412);assert.equal(count,1);
});
