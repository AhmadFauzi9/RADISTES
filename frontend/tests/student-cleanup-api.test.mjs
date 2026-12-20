import test from 'node:test';
import assert from 'node:assert/strict';
import {readStudentMembershipHistory, studentMutationOnce} from '../src/lib/authApi.js';

test('riwayat mengirim filter dan pagination ke server tanpa mengirim filter kosong',async t=>{
  const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
  const controller=new AbortController();
  globalThis.fetch=async (url,options)=>{
    const q=new URL(url,'http://uji').searchParams;
    assert.equal(q.get('periode_id'),'3');assert.equal(q.get('cari'),'NIS 001 & B');assert.equal(q.get('halaman'),'2');assert.equal(q.get('batas'),'10');assert.equal(q.get('status'),'nonaktif');assert.equal(q.has('rombel_id'),false);assert.equal(options.signal,controller.signal);
    return Response.json({riwayat:[],total:0,halaman:1,batas:10,detail:false});
  };
  await readStudentMembershipHistory(3,controller.signal,{cari:'NIS 001 & B',halaman:2,batas:10,status:'nonaktif',rombel_id:''});
});

test('detail riwayat dibatasi siswa kelas dan halaman',async t=>{
  const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
  globalThis.fetch=async url=>{const q=new URL(url,'http://uji').searchParams;assert.equal(q.get('siswa_id'),'5');assert.equal(q.get('rombel_id'),'7');assert.equal(q.get('halaman'),'2');return Response.json({riwayat:[]});};
  await readStudentMembershipHistory(3,undefined,{siswa_id:5,rombel_id:7,halaman:2,batas:10});
});

test('pembersihan mengulang isi identik dan ID sama setelah respons terputus',async t=>{
  const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});
  const writes=[],key='d'.repeat(32),body={rombel_id:7,periode_id:3,cakupan:'identitas',nis:'0001'};
  globalThis.fetch=async (url,options)=>{
    if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_siswa:1,pembersihan_siswa:1});
    writes.push({url,options});if(writes.length===1)throw new TypeError('Connection lost');return Response.json({ok:true});
  };
  await studentMutationOnce('pembersihan',[5,7,3,body],key,42);
  assert.equal(writes.length,2);assert.equal(writes[0].url,'/api/v1/siswa/5/pembersihan');assert.equal(writes[0].options.body,JSON.stringify(body));assert.equal(writes[1].options.body,writes[0].options.body);assert.equal(writes[1].options.headers['Idempotency-Key'],key);assert.equal(writes[1].options.headers['X-Radister-Account'],'42');
});

test('backend tanpa dukungan pembersihan tidak menerima permintaan hapus',async t=>{
  const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({idempotensi_siswa:1});};
  await assert.rejects(studentMutationOnce('pembersihan',[5,7,3,{}],'e'.repeat(32),42),error=>error.status===412);assert.equal(calls,1);
});

test('penolakan akademik menyampaikan NIS dan alasan tanpa mencoba ulang',async t=>{
  const previous=globalThis.fetch;t.after(()=>{globalThis.fetch=previous;});let writes=0;
  globalThis.fetch=async url=>{if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_siswa:1,pembersihan_siswa:1});writes++;return Response.json({error:'NIS 0001 · Kelas 7A · 2097/2098 GANJIL: mempunyai arsip raport.'},{status:422});};
  await assert.rejects(studentMutationOnce('pembersihan',[5,7,3,{}],'f'.repeat(32),42),error=>error.status===422&&/NIS 0001.*arsip raport/.test(error.message));assert.equal(writes,1);
});
