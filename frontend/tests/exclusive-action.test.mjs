import test from 'node:test';
import assert from 'node:assert/strict';
import { createExclusiveAction } from '../src/lib/exclusiveAction.js';

test('aksi bersamaan hanya dijalankan satu kali dan dapat dijalankan lagi setelah selesai', async () => {
  const run = createExclusiveAction();
  let release;
  let calls = 0;
  const first = run(async () => { calls++; await new Promise(resolve => { release = resolve; }); });
  assert.equal(await run(async () => { calls++; }), false);
  assert.equal(calls, 1);
  release();
  assert.equal(await first, true);
  assert.equal(await run(async () => { calls++; }), true);
  assert.equal(calls, 2);
});

test('aksi berikutnya tetap dapat dijalankan setelah kegagalan', async () => {
  const run = createExclusiveAction();
  await assert.rejects(run(async () => { throw new Error('gagal'); }), /gagal/);
  assert.equal(await run(async () => {}), true);
});
