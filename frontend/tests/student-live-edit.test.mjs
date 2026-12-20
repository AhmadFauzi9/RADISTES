import test from 'node:test';
import assert from 'node:assert/strict';
import { studentDraft, syncStudentDraft, studentEditDifferences, resolveStudentDraft } from '../src/lib/studentLiveEdit.mjs';
import { watchStudentUpdates } from '../src/lib/studentLiveUpdates.mjs';
import { readStudentUpdates } from '../src/lib/authApi.js';

const student = { id:1, classDbId:7, nis:'UJI001', nama:'Siswa Fiktif', lp:'L', keterangan:'', biodata:{tempatLahir:'Kota A',tanggalLahir:'2014-01-02',namaOrangTua:'Orang Tua A'} };
test('modal bersih mengikuti data terbaru dan memperbarui data awal',()=>{
  const original=studentDraft(student,true), latest={...student,nama:'Siswa Fiktif Baru'};
  const next=syncStudentDraft(original,latest,true);
  assert.equal(next.nama,latest.nama); assert.equal(next.dataAwal.identitas.nama,latest.nama); assert.equal(next.remoteLatest,null);
  assert.equal(syncStudentDraft(next,latest,true),next);
});
test('isian kotor dipertahankan, perubahan berbeda digabung tanpa menimpa pihak lain',()=>{
  const draft={...studentDraft(student,true),nama:'Isian Admin A'};
  const latest={...student,biodata:{...student.biodata,tempatLahir:'Kota B'}};
  const next=syncStudentDraft(draft,latest,true);
  assert.equal(next.nama,'Isian Admin A'); assert.equal(next.biodata.tempatLahir,'Kota A'); assert.equal(next.dataAwal.biodata.tempat_lahir,'Kota A');
  const resolved=resolveStudentDraft(next,{},true);
  assert.equal(resolved.nama,'Isian Admin A'); assert.equal(resolved.biodata.tempatLahir,'Kota B'); assert.equal(resolved.dataAwal.biodata.tempat_lahir,'Kota B');
  assert.equal(resolved.remoteLatest,null);
});
test('bagian yang sama-sama berubah wajib dipilih dan tetap dilindungi oleh data awal terbaru',()=>{
  const draft={...studentDraft(student,true),nama:'Nama Admin A'}, latest={...student,nama:'Nama Admin B'};
  const next=syncStudentDraft(draft,latest,true);
  assert.equal(studentEditDifferences(next,latest,true)[0].conflict,true);
  assert.throws(()=>resolveStudentDraft(next,{},true),/Pilih data/);
  assert.equal(resolveStudentDraft(next,{nama:'mine'},true).nama,'Nama Admin A');
  const resolved=resolveStudentDraft(next,{nama:'latest'},true);
  assert.equal(resolved.nama,'Nama Admin B'); assert.equal(resolved.dataAwal.identitas.nama,'Nama Admin B');
  const third=syncStudentDraft({...resolved,nama:'Perubahan saya'}, {...latest,nama:'Nama Admin C'},true);
  assert.equal(third.remoteLatest.nama,'Nama Admin C');
});
test('Wali hanya membandingkan biodata; pindah kelas dan keanggotaan hilang menahan simpan',()=>{
  const draft=studentDraft(student,false);
  const renamed=syncStudentDraft(draft,{...student,nama:'Nama baru'},false);
  assert.equal(renamed.nama,'Nama baru'); assert.equal(renamed.remoteLatest,null);
  assert.equal(syncStudentDraft(draft,undefined,false).remoteMissing,true);
  assert.equal(syncStudentDraft(draft,{...student,classDbId:8},false).remoteMissing,true);
  const returned=syncStudentDraft({...draft,remoteMissing:true},student,false);
  assert.equal(returned.remoteMissing,false);
});
test('perubahan ke nilai kosong tetap terdeteksi dan dapat dipilih',()=>{
  const draft=studentDraft({...student,keterangan:'Aktif'},true);
  draft.keterangan='Isian saya';
  const next=syncStudentDraft(draft,{...student,keterangan:''},true);
  assert.equal(resolveStudentDraft(next,{keterangan:'latest'},true).keterangan,'');
});
test('API pembaruan terikat periode dan sidik terakhir',async t=>{
  const before=globalThis.fetch; t.after(()=>globalThis.fetch=before);
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/api/v1/siswa/pembaruan?periode_id=4&sidik=abc');
    assert.equal(options.cache,'no-store'); assert.equal(options.credentials,'same-origin');
    return Response.json({sidik:'abc',berubah:false});
  };
  assert.equal((await readStudentUpdates(4,'abc')).berubah,false);
});
test('pembaruan tidak tumpang tindih, berhenti di latar belakang dan mengabaikan respons sesi lama',async t=>{
  const events=new EventTarget(), page=new EventTarget(); page.visibilityState='visible';
  let finish, calls=0, changes=0;
  const watcher=watchStudentUpdates({events,page,interval:10000,read:()=>{calls++;return new Promise(resolve=>finish=resolve)},onData:()=>changes++,onError:error=>{throw error}});
  t.after(()=>watcher.stop());
  events.dispatchEvent(new Event('focus')); events.dispatchEvent(new Event('online'));
  assert.equal(calls,1);
  page.visibilityState='hidden'; finish({});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(changes,1); assert.equal(calls,1);
  page.visibilityState='visible'; page.dispatchEvent(new Event('visibilitychange'));
  assert.equal(calls,2);
  watcher.stop(); finish({});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(changes,1);
});
test('gagal muat dilaporkan dan fokus berikutnya dapat memulihkan pembaruan',async t=>{
  const events=new EventTarget(), page=new EventTarget(); page.visibilityState='visible';
  let fail=true, failures=0, changes=0;
  const watcher=watchStudentUpdates({events,page,interval:10000,read:async()=>{if(fail)throw new Error('terputus');return {}},onData:()=>changes++,onError:()=>failures++});
  t.after(()=>watcher.stop());
  await new Promise(resolve=>setImmediate(resolve)); assert.equal(failures,1);
  fail=false; events.dispatchEvent(new Event('online'));
  await new Promise(resolve=>setImmediate(resolve)); assert.equal(changes,1);
});
