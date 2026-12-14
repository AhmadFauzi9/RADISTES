import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSubjectTeacherAssignments, teacherMutationOnce, readInactiveTeachers } from '../src/lib/authApi.js';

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
    const body = String(url).includes('kapabilitas') ? { idempotensi_guru: 1 } : { ok: true, guru: [] };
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
