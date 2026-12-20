import test from 'node:test';
import assert from 'node:assert/strict';
import {teacherRecoveryMessage} from '../src/lib/teacherRecoveryMessage.mjs';
import {readPendingTeacher} from '../src/lib/teacherPendingOperation.mjs';

const held = 'Perubahan ditahan sampai status pemulihan dapat diperiksa.';
const cases = [
  ['network', Object.assign(new TypeError('Failed to fetch'), {teacherRecoverySource:'server'}), /Server RADISTER belum dapat dihubungi/],
  ['session', {status:401}, /Sesi login tidak berlaku/],
  ['permission', {status:403,message:'Akun tidak berwenang.'}, /HTTP 403.*Akun tidak berwenang/],
  ['conflict', {status:409,message:'Akun sudah berubah.'}, /HTTP 409.*Akun sudah berubah/],
  ['timeout', {status:408}, /Waktu pembacaan pemulihan guru habis/],
  ['server', {status:503,message:'Layanan sementara tidak tersedia.'}, /HTTP 503.*Layanan sementara tidak tersedia/],
  ['rejected', {status:422,message:'Identitas proses tidak valid.'}, /HTTP 422.*Identitas proses tidak valid/],
  ['interrupted', {name:'AbortError'}, /Pembacaan pemulihan guru terhenti/],
  ['server JSON', {name:'SyntaxError',teacherRecoverySource:'server'}, /Respons pemulihan guru dari server tidak dapat dibaca sebagai JSON/],
  ['local JSON', {name:'SyntaxError',teacherRecoverySource:'local'}, /Catatan pemulihan guru di browser.*formatnya tidak valid/],
  ['storage permission', {name:'SecurityError',teacherRecoverySource:'local'}, /Penyimpanan.*browser tidak dapat diakses.*izin penyimpanan/],
  ['storage unavailable', {message:'Penyimpanan browser tidak tersedia.',teacherRecoverySource:'local'}, /Catatan pemulihan guru di browser.*Penyimpanan browser tidak tersedia/],
  ['incomplete server response', new Error('Respons pemulihan guru server tidak lengkap.'), /Respons pemulihan guru server tidak lengkap/],
  ['invalid server record', new Error('Catatan pemulihan guru server tidak valid.'), /Catatan pemulihan guru server tidak valid/],
  ['unknown', undefined, /Penyebab kegagalan.*belum diketahui/],
];
for (const [label,error,expected] of cases) {
  test(`pesan pemulihan guru: ${label}`, () => {
    const message=teacherRecoveryMessage(error);
    assert.match(message,expected);assert.ok(message.endsWith(held));
    if(label!=='storage permission')assert.doesNotMatch(message,/Periksa izin penyimpanan/);
  });
}

function setup(t,fetch){
  const previous={indexedDB:globalThis.indexedDB,fetch:globalThis.fetch,window:globalThis.window};
  t.after(()=>Object.assign(globalThis,previous));
  globalThis.indexedDB=undefined;globalThis.fetch=fetch;globalThis.window=new EventTarget();
}

test('pembaca sesungguhnya mengidentifikasi koneksi server meski penyimpanan lokal juga tidak tersedia',async t=>{
  setup(t,async()=>{throw new TypeError('Failed to fetch');});
  await assert.rejects(readPendingTeacher(42),error=>{
    assert.equal(error.teacherRecoverySource,'server');
    assert.match(teacherRecoveryMessage(error),/Server RADISTER belum dapat dihubungi/);return true;
  });
});

test('HTTP 403 dari pembaca tetap membawa status dan alasan server',async t=>{
  setup(t,async()=>Response.json({error:'Anda tidak memiliki akses pemulihan guru.'},{status:403}));
  await assert.rejects(readPendingTeacher(42),error=>{
    assert.equal(error.status,403);assert.equal(error.teacherRecoverySource,'server');
    assert.match(teacherRecoveryMessage(error),/HTTP 403.*Anda tidak memiliki akses/);return true;
  });
});

test('JSON server rusak tidak disalahartikan sebagai catatan browser rusak',async t=>{
  setup(t,async()=>new Response('bukan JSON',{status:200}));
  await assert.rejects(readPendingTeacher(42),error=>{
    assert.equal(error.teacherRecoverySource,'server');
    assert.match(teacherRecoveryMessage(error),/Respons pemulihan guru dari server tidak dapat dibaca sebagai JSON/);return true;
  });
});

test('server tanpa proses dan browser tidak tersedia menyebut sumber lokal',async t=>{
  setup(t,async()=>Response.json({proses:null,local_final:false}));
  await assert.rejects(readPendingTeacher(42),error=>{
    assert.equal(error.teacherRecoverySource,'local');
    assert.match(teacherRecoveryMessage(error),/Catatan pemulihan guru di browser/);return true;
  });
});

test('catatan server yang sah tetap dapat dibaca ketika browser tidak mempunyai penyimpanan',async t=>{
  const record={accountId:'42',key:'a'.repeat(32),kind:'tambah',args:['991','Guru Fiktif',''],context:{}};
  setup(t,async()=>Response.json({proses:record,local_final:false}));
  assert.deepEqual(await readPendingTeacher(42),record);
});
