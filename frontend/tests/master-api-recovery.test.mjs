import test from 'node:test';
import assert from 'node:assert/strict';
import { addMasterClass, deleteMasterClass, addAcademicYear, activateAcademicYear, readAdminOperation, closeMasterOperation } from '../src/lib/authApi.js';

test('permintaan master mengirim ulang identitas proses yang sama setelah koneksi terputus', async () => {
  const originalFetch = globalThis.fetch;
  const key = '0123456789abcdef0123456789abcdef';
  try {
    for (const action of [
      () => addMasterClass('2026/2027', '7A', key),
      () => deleteMasterClass(10, key),
      () => addAcademicYear('2026/2027', key),
      () => activateAcademicYear(10, key),
    ]) {
      const attempts = [];
      globalThis.fetch = async (url, options) => {
        if (url.endsWith('kapabilitas-operasi-siswa')) return Response.json({idempotensi_master:1});
        attempts.push({ url, key: options.headers?.['Idempotency-Key'], body: options.body, method: options.method });
        if (attempts.length === 1) throw new TypeError('respons terputus');
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      };
      await action();
      assert.equal(attempts.length, 2);
      assert.deepEqual(attempts[0], attempts[1]);
      assert.equal(attempts[0].key, key);
    }
  } finally { globalThis.fetch = originalFetch; }
});

test('server lama ditolak sebelum perubahan master dikirim', async t => {
  const originalFetch=globalThis.fetch; t.after(()=>{globalThis.fetch=originalFetch}); let calls=0;
  globalThis.fetch=async()=>{calls++;return Response.json({})};
  await assert.rejects(addAcademicYear('2026/2027','a'.repeat(32)),error=>error.status===412);
  assert.equal(calls,1);
});

test('penolakan sesudah respons hilang tetap dianggap belum pasti', async t => {
  const originalFetch=globalThis.fetch; t.after(()=>{globalThis.fetch=originalFetch}); let writes=0;
  globalThis.fetch=async url=>{if(url.endsWith('kapabilitas-operasi-siswa'))return Response.json({idempotensi_master:1});if(++writes===1)throw Error('terputus');return Response.json({error:'Konflik'},{status:409})};
  await assert.rejects(addMasterClass('2026/2027','7A','a'.repeat(32)),error=>!error.status && error.operationKey==='a'.repeat(32));
});

test('penutupan proses master menggunakan identitas yang sama', async t => {
  const originalFetch=globalThis.fetch; t.after(()=>{globalThis.fetch=originalFetch});
  globalThis.fetch=async(url,options)=>{assert.equal(url,`/api/v1/admin/operasi-master/${'a'.repeat(32)}/tutup`);assert.equal(options.method,'POST');return Response.json({status:'dibatalkan'})};
  assert.equal((await closeMasterOperation('a'.repeat(32))).status,'dibatalkan');
});

test('hasil status yang belum tersedia tidak dinyatakan selesai', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({ error: 'Hasil belum tersedia.' }) });
  try { await assert.rejects(readAdminOperation('0123456789abcdef0123456789abcdef'), error => error.status === 404); }
  finally { globalThis.fetch = originalFetch; }
});
