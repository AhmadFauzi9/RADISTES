import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshRelockedReportArchive } from '../src/lib/relockReportArchive.mjs';
import { toolbarBlockedReason } from '../src/lib/toolbarActionGuard.mjs';

const target={accountId:1,periodId:2,classId:3,className:'7A'};
function setup(){
  const calls=[];let pending=null;
  const deps={isCurrent:()=>true,progress:()=>{},list:async()=>({versi:[{versi:1}]}),templateStatus:()=> 'synchronized',fingerprint:'a'.repeat(64),readPending:async()=>pending,prepare:async()=>({sumber:{},sha256:'b'.repeat(64),template_versi:'raport-sts-v3'}),mapSource:()=>({students:[{id:4,nis:'004',nama:'Siswa Uji'}]}),render:async()=>new Uint8Array([1,2,3]),newKey:()=> 'c'.repeat(32),writePending:async(scope,record)=>{calls.push('pending');pending=record;},publish:async(...args)=>{calls.push(['publish',args]);return {id:7,versi:2};},clearPending:async()=>{calls.push('clear');pending=null;}};
  return {deps,calls,pending:()=>pending};
}
test('penguncian pertama tidak menerbitkan arsip tanpa persetujuan penerbitan awal',async()=>{
  const {deps,calls}=setup();deps.list=async()=>({versi:[]});deps.prepare=()=>assert.fail('unexpected generation');
  assert.equal(await refreshRelockedReportArchive(target,deps),null);assert.deepEqual(calls,[]);
});
test('kunci ulang membuat PDF terkoreksi, menyimpan pemulihan sebelum kirim, dan membersihkannya setelah sukses',async()=>{
  const {deps,calls,pending}=setup();
  assert.equal((await refreshRelockedReportArchive(target,deps)).versi,2);
  assert.equal(calls[0],'pending');assert.equal(calls[1][0],'publish');assert.equal(calls[2],'clear');assert.equal(pending(),null);
  const args=calls[1][1];assert.equal(args[0],3);assert.equal(args[1],2);assert.equal(args[4][0].studentId,4);assert(args[4][0].pdf instanceof Blob);
});
test('koneksi terputus mempertahankan PDF dan ID; pengulangan tidak membuat PDF atau ID baru',async()=>{
  const {deps,pending}=setup();deps.publish=async()=>{throw new Error('koneksi terputus')};
  await assert.rejects(refreshRelockedReportArchive(target,deps),/koneksi/);const record=pending();assert(record);
  deps.render=()=>assert.fail('PDF regenerated');deps.newKey=()=>assert.fail('key regenerated');
  deps.publish=async(...args)=>{assert.equal(args[7],record.key);assert.equal(args[4],record.documents);return {id:7,versi:2}};
  assert.equal((await refreshRelockedReportArchive(target,deps)).versi,2);assert.equal(pending(),null);
});
test('template berbeda, akun berubah, dan pemulihan milik proses lain menahan penerbitan',async()=>{
  let {deps,calls}=setup();deps.templateStatus=()=> 'mismatch';await assert.rejects(refreshRelockedReportArchive(target,deps),/Template belum sinkron/);assert.deepEqual(calls,[]);
  ({deps,calls}=setup());deps.isCurrent=()=>false;await assert.rejects(refreshRelockedReportArchive(target,deps),/Akun atau periode berubah/);assert.deepEqual(calls,[]);
  ({deps,calls}=setup());deps.readPending=async()=>({accountId:99});await assert.rejects(refreshRelockedReportArchive(target,deps),/penerbitan arsip yang perlu diperiksa/);assert.deepEqual(calls,[]);
});
test('gagal membuat PDF menyebut nama dan NIS serta tidak mengirim sebagian dokumen',async()=>{
  const {deps,calls}=setup();deps.render=async()=>{throw new Error('gambar tidak dapat dimuat')};
  await assert.rejects(refreshRelockedReportArchive(target,deps),/Siswa Uji \(NIS 004\).*gambar tidak dapat dimuat/);assert.deepEqual(calls,[]);
});
test('gagal menyimpan pemulihan tidak mengirim PDF',async()=>{
  const {deps,calls}=setup();deps.writePending=async()=>{throw new Error('penyimpanan penuh')};
  await assert.rejects(refreshRelockedReportArchive(target,deps),/penyimpanan penuh/);assert.deepEqual(calls,[]);
});
test('penolakan kirim saat terkunci menyatakan nilai tidak terkirim',()=>{
  assert.match(toolbarBlockedReason([[true,'send-locked']]),/Nilai tidak terkirim karena Leger kelas ini sudah dikunci/);
});
