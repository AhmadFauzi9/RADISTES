import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubjectTeacherAssignments, teacherMutationOnce, readInactiveTeachers } from '../src/lib/authApi.js';

test('impor parsial memerlukan dukungan server dan mengirim flag impor', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  let supported = false;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({url, ...options});
    return new Response(JSON.stringify(String(url).includes('kapabilitas')
      ? {idempotensi_guru:1, impor_guru_parsial:supported?1:0}
      : {ok:true, ditambahkan:1, dilewati:1, gagal:[]}), {status:200});
  };
  try {
    const args = ['2026/2027','GANJIL',[], '', '', undefined, null, null, true];
    await assert.rejects(teacherMutationOnce('penugasan', args, 'd'.repeat(32)), /Jalankan ulang backend/);
    assert.equal(calls.some(call=>call.method==='POST'), false);
    supported=true;
    const result = await teacherMutationOnce('penugasan', args, 'e'.repeat(32));
    assert.equal(JSON.parse(calls.find(call=>call.method==='POST').body).impor, true);
    assert.equal(result.dilewati, 1);
  } finally { globalThis.fetch=previous; }
});

test('hapus guru beserta penugasan memerlukan kapabilitas baru dan mengikat pilihan pada permintaan', async () => {
 const original=globalThis.fetch;const calls=[];let supported=false;
 globalThis.fetch=async(url,options={})=>{calls.push({url,...options});return new Response(JSON.stringify(String(url).includes('kapabilitas')?{idempotensi_guru:1,hapus_guru_dan_penugasan:supported?1:0}:{ok:true}),{status:200})};
 try{
  await assert.rejects(teacherMutationOnce('hapus',[45,true],'a'.repeat(32)),/Server belum mendukung/);
  assert.equal(calls.some(call=>call.method==='DELETE'),false);
  supported=true;await teacherMutationOnce('hapus',[45,true],'b'.repeat(32));
  const deletion=calls.find(call=>call.method==='DELETE');assert.equal(deletion.url,'/api/v1/guru/45?beserta_penugasan=1');assert.equal(deletion.headers['Idempotency-Key'],'b'.repeat(32));
 }finally{globalThis.fetch=original}
});

test('edit penugasan mengirim identitas penugasan asal untuk pemeriksaan konflik', async () => {
  const previous = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => { captured = { url, ...options }; return new Response('{}', { status: 200 }); };
  try {
    await saveSubjectTeacherAssignments('2026/2027', 'GANJIL', [{ rombel: '7A' }], 'guru-uji', 'ipa', [4, 8]);
    const body = JSON.parse(captured.body);
    assert.equal(captured.url, '/api/v1/guru-mapel');
    assert.equal(body.ganti_guru, 'guru-uji');
    assert.equal(body.ganti_mapel, 'ipa');
    assert.deepEqual(body.penugasan_asal_ids, [4, 8]);
  } finally { globalThis.fetch = previous; }
});

test('daftar guru nonaktif memakai filter server dan aktivasi memakai PATCH idempoten', async () => {
  const previous = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    const body = String(url).includes('kapabilitas') ? { idempotensi_guru: 1, akun_guru_nonaktif_v2: 1 } : { ok: true, guru: [] };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try {
    await readInactiveTeachers();
    await teacherMutationOnce('aktifkan', [35], 'c'.repeat(32));
    assert.equal(calls[0].url, '/api/v1/guru?status=nonaktif');
    const activation = calls.find(call => call.method === 'PATCH');
    assert.equal(activation.url, '/api/v1/guru/35/aktifkan');
    assert.equal(activation.headers['Idempotency-Key'], 'c'.repeat(32));
  } finally { globalThis.fetch = previous; }
});

test('hapus permanen login mengirim flag khusus dan menolak backend lama', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const calls = [];
  let supported = false;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, ...options });
    return Response.json(String(url).includes('kapabilitas') ? { idempotensi_guru: 1, akun_guru_nonaktif_v2: supported ? 1 : 0 } : { ok: true });
  };
  await assert.rejects(teacherMutationOnce('hapus-permanen', [35], 'd'.repeat(32)), error => error.status === 412);
  await assert.rejects(teacherMutationOnce('aktifkan', [35], 'e'.repeat(32)), error => error.status === 412);
  assert.equal(calls.some(item => item.method === 'DELETE' || item.method === 'PATCH'), false);
  supported = true;
  await teacherMutationOnce('hapus-permanen', [35], 'f'.repeat(32));
  const deletion = calls.find(item => item.method === 'DELETE');
  assert.equal(deletion.url, '/api/v1/guru/35?permanen=1');
  assert.equal(deletion.headers['Idempotency-Key'], 'f'.repeat(32));
});
