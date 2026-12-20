import test from 'node:test';
import assert from 'node:assert/strict';
import {
  correctClassLedger, saveReportSupport, updateLegerLock, importDKNOnce,
  gradeMutationOnce, readGradeOperation, closeGradeOperation, closeDKNOperation,
  readAdminOperation,
} from '../src/lib/authApi.js';
import {
  startGradeOperation, readPendingGrade, retryPendingGrade,
  checkPendingGrade, closePendingGrade,
} from '../src/lib/gradePendingOperation.mjs';

const key = 'a'.repeat(32);
const operations = [
  ['koreksi', () => correctClassLedger(3, 4, [], 42)],
  ['pendukung', () => saveReportSupport(3, 4, 7, 0, {}, 42)],
  ['kunci', () => updateLegerLock(3, 4, true, 42)],
  ['impor DKN', () => importDKNOnce(3, 4, [], key, 42)],
  ['draft', () => gradeMutationOnce('draft', 3, 0, [], key, 42)],
  ['setoran', () => gradeMutationOnce('kirim', 3, 0, null, key, 42)],
  ['periksa nilai', () => readGradeOperation(3, key, 42)],
  ['tutup nilai', () => closeGradeOperation(3, key, 42)],
  ['periksa DKN', () => readAdminOperation(key, undefined, 42)],
  ['tutup DKN', () => closeDKNOperation(key, 42)],
];

test('semua jalur penilaian dan pemulihan mengirim akun asal', async t => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let writes = 0;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/kapabilitas-operasi-siswa'))
      return Response.json({ idempotensi_nilai: 1, idempotensi_dkn: 1, impor_baris_parsial: 1 });
    assert.equal(options.headers['X-Radister-Account'], '42', url);
    writes++;
    return Response.json({ ok: true });
  };
  for (const [, run] of operations) await run();
  assert.equal(writes, operations.length);
});

test('penolakan sesi berbeda diteruskan sebagai konflik tanpa kirim ulang otomatis', async t => {
  const previous = globalThis.fetch;
  t.after(() => { globalThis.fetch = previous; });
  let rejected = 0;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/kapabilitas-operasi-siswa'))
      return Response.json({ idempotensi_nilai: 1, idempotensi_dkn: 1, impor_baris_parsial: 1 });
    assert.equal(options.headers['X-Radister-Account'], '42');
    rejected++;
    return Response.json({ error: 'Akun sudah berubah. Buka kembali proses dengan akun pemiliknya.' }, { status: 409 });
  };
  for (const [, run] of operations)
    await assert.rejects(run(), error => error.status === 409 && /Akun sudah berubah/.test(error.message));
  assert.equal(rejected, operations.length);
});

function recoveryStorage() {
  const records = new Map();
  return { open() {
    const opening = {};
    queueMicrotask(() => {
      opening.result = { close() {}, transaction() {
        const tx = {};
        const request = action => {
          const result = {};
          queueMicrotask(() => {
            result.result = action(); result.onsuccess?.();
            queueMicrotask(() => tx.oncomplete?.());
          });
          return result;
        };
        tx.objectStore = () => ({
          get: key => request(() => records.get(key)),
          add: (value, key) => request(() => records.set(key, structuredClone(value))),
          delete: key => request(() => records.delete(key)),
        });
        return tx;
      } };
      opening.onsuccess();
    });
    return opening;
  } };
}

test('pemulihan nilai tetap memakai akun pemilik dan tidak dibersihkan oleh sesi lain', async t => {
  const old = { fetch: globalThis.fetch, indexedDB: globalThis.indexedDB, BroadcastChannel: globalThis.BroadcastChannel };
  t.after(() => Object.assign(globalThis, old));
  globalThis.indexedDB = recoveryStorage();
  globalThis.BroadcastChannel = undefined;
  let session = '42', offline = true, accepted = 0;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/kapabilitas-operasi-siswa')) return Response.json({ idempotensi_nilai: 1 });
    assert.equal(options.headers['X-Radister-Account'], '42');
    if (session !== '42') return Response.json({ error: 'Akun sudah berubah' }, { status: 409 });
    if (offline) throw new TypeError('Respons terputus');
    accepted++;
    return Response.json({ revisi: 1 });
  };
  await assert.rejects(startGradeOperation(42, 'draft', 3, 0, [{ siswa_id: 7, sts: 80 }]));
  const record = await readPendingGrade(42);
  assert.equal(record.accountId, '42');
  offline = false; session = '99';
  for (const action of [retryPendingGrade, checkPendingGrade, closePendingGrade]) {
    await assert.rejects(action(42), error => error.status === 409);
    assert.equal((await readPendingGrade(42)).key, record.key);
  }
  assert.equal(accepted, 0);
  session = '42';
  assert.equal((await retryPendingGrade(42)).revisi, 1);
  assert.equal(await readPendingGrade(42), null);
  assert.equal(accepted, 1);
});
