import test from 'node:test';
import assert from 'node:assert/strict';
import {runToolbarAction,toolbarBlockedReason} from '../src/lib/toolbarActionGuard.mjs';

function event(){return {prevented:0,stopped:0,preventDefault(){this.prevented++;},stopPropagation(){this.stopped++;}};}

test('syarat pertama yang belum terpenuhi menghasilkan alasan yang jelas',()=>{
  assert.match(toolbarBlockedReason([[false,'busy'],[true,'selection'],[true,'pending']]),/Pilih minimal satu baris/);
  assert.match(toolbarBlockedReason([[true,'busy']]),/Proses sebelumnya masih berjalan/);
  assert.match(toolbarBlockedReason([[true,'pending']]),/panel pemulihan/);
  assert.match(toolbarBlockedReason([[true,'locked']]),/Leger kelas ini masih dikunci/);
  assert.match(toolbarBlockedReason([[true,'unchanged']]),/Tidak ada perubahan nilai/);
});

for(const code of ['selection','busy','pending','catalog','data','teachers','empty','students','class','wali','wali-conflict','wali-active','wali-status','locked','draft','unchanged','image','year']){
  test(`tindakan ditahan dan modal diberi pesan: ${code}`,()=>{
    const e=event(),reason=toolbarBlockedReason([[true,code]]);let writes=0,notice;
    runToolbarAction(e,{blocked:true,reason,notify:message=>{notice=message;},action:()=>{writes++;}});
    assert.equal(writes,0);assert.equal(e.prevented,1);assert.equal(e.stopped,1);
    assert.equal(notice,reason);assert.ok(reason.length>20);
  });
}

test('syarat terpenuhi menjalankan handler asli sekali tanpa menghalangi submit',()=>{
  const e=event();let calls=0;
  const value=runToolbarAction(e,{blocked:false,notify:()=>assert.fail('Unexpected notice'),action:received=>{assert.equal(received,e);calls++;return 'hasil';}});
  assert.equal(value,'hasil');assert.equal(calls,1);assert.equal(e.prevented,0);assert.equal(e.stopped,0);
});

test('tombol submit yang diizinkan tanpa handler tetap menggunakan submit formulir',()=>{
  const e=event();runToolbarAction(e,{blocked:false,notify:()=>assert.fail('Unexpected notice')});
  assert.equal(e.prevented,0);assert.equal(e.stopped,0);
});

test('klik yang ditolak tidak dijalankan otomatis setelah modal ditutup',async()=>{
  const e=event();let finish,writes=0;
  const notice=new Promise(resolve=>{finish=resolve;});
  runToolbarAction(e,{blocked:true,reason:'Pilih siswa.',notify:()=>notice,action:()=>{writes++;}});
  finish();await notice;assert.equal(writes,0);
});

test('klik baru setelah syarat berubah dapat menjalankan tindakan',()=>{
  let calls=0;const action=()=>{calls++;};
  runToolbarAction(event(),{blocked:true,reason:'Pilih siswa.',notify:()=>{},action});
  runToolbarAction(event(),{blocked:false,notify:()=>assert.fail('Unexpected notice'),action});
  assert.equal(calls,1);
});
