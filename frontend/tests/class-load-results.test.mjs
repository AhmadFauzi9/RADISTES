import test from 'node:test';
import assert from 'node:assert/strict';
import { loadClassResults, isCurrentClassLoad } from '../src/lib/classLoadResults.mjs';

test('kegagalan satu kelas tidak membuang kelas yang berhasil', async () => {
  const classes = [{ id: 1, kode: '7A' }, { id: 2, kode: '7B' }];
  const result = await loadClassResults(classes,
    async item => { if (item.id === 2) throw new Error('daftar siswa gagal'); return { siswa: [] }; },
    async () => ({ nilai: [] }));
  assert.deepEqual(result.available.map(item => item.item.kode), ['7A']);
  assert.equal(result.unavailable[0].item.kode, '7B');
  assert.match(result.unavailable[0].error.message, /daftar siswa gagal/);
});

test('respons lama diabaikan setelah akun atau periode berubah maupun permintaan dibatalkan', () => {
  const controller = new AbortController();
  assert.equal(isCurrentClassLoad(controller.signal, 'akun-a:ganjil', 'akun-a:ganjil'), true);
  assert.equal(isCurrentClassLoad(controller.signal, 'akun-a:ganjil', 'akun-b:ganjil'), false);
  assert.equal(isCurrentClassLoad(controller.signal, 'akun-a:ganjil', 'akun-a:genap'), false);
  controller.abort();
  assert.equal(isCurrentClassLoad(controller.signal, 'akun-a:ganjil', 'akun-a:ganjil'), false);
});

test('hasil respons rombel terlambat tidak diterapkan setelah pergantian periode', async () => {
  let resolveRoster;
  const roster = new Promise(resolve => { resolveRoster = resolve; });
  const controller = new AbortController();
  let activeScope = 'akun-a:ganjil';
  const requestedScope = activeScope;
  let applied = false;
  const loading = loadClassResults([{ id: 1, kode: '7A' }], () => roster, async () => ({ nilai: [] })).then(result => {
    if (isCurrentClassLoad(controller.signal, requestedScope, activeScope)) applied = result.available.length > 0;
  });
  activeScope = 'akun-a:genap';
  resolveRoster({ siswa: [] });
  await loading;
  assert.equal(applied, false);
});

test('kegagalan nilai tidak diperlakukan sebagai nilai kosong', async () => {
  const result = await loadClassResults([{ id: 1, kode: '7A' }], async () => ({ siswa: [] }), async () => { throw new Error('nilai gagal'); });
  assert.equal(result.available.length, 0);
  assert.equal(result.unavailable[0].error.message, 'nilai gagal');
});
