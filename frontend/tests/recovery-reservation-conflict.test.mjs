import test from 'node:test';
import assert from 'node:assert/strict';
import { startSettingsOperation, readPendingSettings, retryPendingSettings } from '../src/lib/settingsPendingOperation.mjs';
import { startProfileOperation, readPendingProfile, retryPendingProfile } from '../src/lib/profilePendingOperation.mjs';
import { startTeacherOperation, startTeacherDeletion, readPendingTeacher, retryPendingTeacher } from '../src/lib/teacherPendingOperation.mjs';

// Two devices share the mocked server but not this browser's IndexedDB.
function storage() {
  const records = new Map();
  return { records, open() {
    const opening = {};
    queueMicrotask(() => {
      opening.result = { close() {}, transaction() {
        const tx = {};
        const request = action => {
          const r = {};
          queueMicrotask(() => {
            try {
              r.result = action(); r.onsuccess?.();
              queueMicrotask(() => tx.oncomplete?.());
            } catch (error) { tx.error = r.error = error; tx.onabort?.(); }
          });
          return r;
        };
        tx.objectStore = () => ({
          get: key => request(() => records.get(key)),
          add: (value, key) => request(() => {
            if (records.has(key)) throw new DOMException('exists', 'ConstraintError');
            records.set(key, structuredClone(value));
          }),
          delete: key => request(() => records.delete(key)),
        });
        return tx;
      } };
      opening.onsuccess();
    });
    return opening;
  } };
}

const cases = [
  { name: 'Pengaturan', path: '/pengaturan-raport/pemulihan',
    start: () => startSettingsOperation(42, 'admin', [{ namaMadrasah: 'Sekolah Fiktif A' }, 0]),
    read: readPendingSettings, retry: retryPendingSettings,
    remote: { kind: 'admin', args: [{ namaMadrasah: 'Sekolah Fiktif B' }, 0] } },
  { name: 'Profil', path: '/me/pemulihan',
    start: () => startProfileOperation(42, 'identitas', [{ nama: 'Pengguna Fiktif A' }]),
    read: readPendingProfile, retry: retryPendingProfile,
    remote: { kind: 'identitas', args: [{ nama: 'Pengguna Fiktif B' }] } },
  { name: 'Guru', path: '/guru/pemulihan',
    start: () => startTeacherOperation(42, 'tambah', ['991', 'Guru Fiktif A', '']),
    read: readPendingTeacher, retry: retryPendingTeacher,
    remote: { kind: 'tambah', args: ['992', 'Guru Fiktif B', ''], context: {} } },
  { name: 'Guru hapus terpilih', path: '/guru/pemulihan',
    start: () => startTeacherDeletion(42, [{ id: 7 }], 3),
    read: readPendingTeacher, retry: retryPendingTeacher,
    remote: { kind: 'tambah', args: ['992', 'Guru Fiktif B', ''], context: {} } },
];

function setup(t, scenario, mode) {
  const previous = { fetch: globalThis.fetch, indexedDB: globalThis.indexedDB, BroadcastChannel: globalThis.BroadcastChannel };
  const locks = Object.getOwnPropertyDescriptor(navigator, 'locks');
  t.after(() => {
    Object.assign(globalThis, previous);
    if (locks) Object.defineProperty(navigator, 'locks', locks); else delete navigator.locks;
  });
  globalThis.indexedDB = storage(); globalThis.BroadcastChannel = undefined;
  Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (_name, _options, action) => action({}) } });
  const server = { mode, remote: null, submitted: null, writes: 0, reservations: 0 };
  globalThis.fetch = async (url, options = {}) => {
    if (url.includes('kapabilitas')) return Response.json({ idempotensi_profil: 1, idempotensi_pengaturan: 1, idempotensi_master: 1 });
    assert.equal(options.headers['X-Radister-Account'], '42');
    if (url.includes(scenario.path)) {
      if (options.method === 'PUT') {
        server.reservations++;
        server.submitted = { accountId: '42', ...JSON.parse(options.body) };
        if (server.mode === 'conflict') {
          server.remote = { accountId: '42', key: 'b'.repeat(32), ...scenario.remote };
          return Response.json({ error: 'Proses lain masih aktif' }, { status: 409 });
        }
        if (server.mode === 'lost-after-register') {
          server.remote = server.submitted;
          throw new TypeError('Respons pendaftaran terputus');
        }
        if (typeof server.mode === 'number') return Response.json({ error: 'Pendaftaran ditolak atau terputus' }, { status: server.mode });
        if (server.mode === 'incomplete') return Response.json({});
        throw new TypeError('Koneksi terputus sebelum menerima hasil');
      }
      assert.equal(options.method, 'GET', 'must not close/delete another device process');
      return Response.json({ proses: server.remote, local_final: false });
    }
    server.writes++;
    throw new Error('Mutation must not execute after rejected/uncertain registration');
  };
  return server;
}

for (const scenario of cases) {
  test(`${scenario.name}: konflik setelah pemeriksaan awal mengikuti proses B tanpa catatan lokal penghalang`, async t => {
    const server = setup(t, scenario, 'conflict');
    await assert.rejects(scenario.start(), error => error.status === 409);
    assert.equal(indexedDB.records.size, 0);
    assert.notEqual(server.submitted.key, server.remote.key);
    assert.deepEqual(await scenario.read(42), server.remote);
    assert.equal(server.writes, 0); assert.equal(server.reservations, 1);
  });

  test(`${scenario.name}: validasi pendaftaran baru ditolak pasti tidak meninggalkan catatan`, async t => {
    const server = setup(t, scenario, 422);
    await assert.rejects(scenario.start(), error => error.status === 422);
    assert.equal(await scenario.read(42), null);
    assert.equal(indexedDB.records.size, 0); assert.equal(server.writes, 0);
  });

  for (const mode of ['network', 'lost-after-register', 408, 500, 'incomplete']) {
    test(`${scenario.name}: pendaftaran belum pasti (${mode}) mempertahankan ID dan isi lokal`, async t => {
      const server = setup(t, scenario, mode);
      await assert.rejects(scenario.start());
      const local = indexedDB.records.get('42');
      assert.equal(local.key, server.submitted.key);
      assert.deepEqual(local.args, server.submitted.args);
      assert.equal((await scenario.read(42)).key, local.key);
      // A later empty server view must not discard an uncertain browser copy.
      server.remote = null;
      assert.equal((await scenario.read(42)).key, local.key);
      assert.equal(server.writes, 0);
    });
  }

  test(`${scenario.name}: penolakan saat melanjutkan tidak menghapus permintaan lama yang belum pasti`, async t => {
    const server = setup(t, scenario, 'network');
    await assert.rejects(scenario.start());
    const key = indexedDB.records.get('42').key;
    server.mode = 'conflict';
    await assert.rejects(scenario.retry(42), error => error.status === 409);
    assert.equal(indexedDB.records.get('42').key, key);
    assert.equal(server.writes, 0);
  });
}
