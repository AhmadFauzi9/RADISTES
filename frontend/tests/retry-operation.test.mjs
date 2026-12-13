import test from 'node:test';
import assert from 'node:assert/strict';
import { retryUncertainOperation } from '../src/lib/retryOperation.mjs';

test('mengulang hasil jaringan belum pasti dengan identitas yang sama', async () => {
  const keys = [];
  const result = await retryUncertainOperation(async key => {
    keys.push(key);
    if (keys.length === 1) throw new TypeError('koneksi terputus');
    return { revision: 3 };
  }, 'identitas-proses-123');
  assert.deepEqual(keys, ['identitas-proses-123', 'identitas-proses-123']);
  assert.equal(result.revision, 3);
});

test('penolakan pasti dan pembatalan tidak diulang', async () => {
  for (const failure of [Object.assign(new Error('konflik'), { status: 422 }), Object.assign(new Error('batal'), { name: 'AbortError' })]) {
    let calls = 0;
    await assert.rejects(retryUncertainOperation(async () => { calls++; throw failure; }, 'identitas-proses-123'));
    assert.equal(calls, 1);
  }
});
