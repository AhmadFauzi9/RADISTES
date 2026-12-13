import test from 'node:test';
import assert from 'node:assert/strict';
import { confirmWaliPresence } from '../src/lib/confirmWaliPresence.js';

function options(overrides = {}) {
  return { classes:['7A', '7B'], periodId:1, scope:'admin:periode', currentScope:() => 'admin:periode', dialog:{ open:async () => true }, showToast:() => {}, ...overrides };
}

test('tidak menampilkan peringatan jika kelas yang diperiksa tidak aktif', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => Response.json({ rombel:['8A'] });
  let shown = false;
  assert.equal(await confirmWaliPresence(options({ dialog:{open:async () => { shown = true; }} })), true);
  assert.equal(shown, false);
});

test('kelas aktif ditampilkan dan pembatalan menghentikan perubahan', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => Response.json({ rombel:['7A', '8A'] });
  let message = '';
  const result = await confirmWaliPresence(options({ dialog:{open:async value => { message = value.message; return false; }} }));
  assert.equal(result, false);
  assert.match(message, /7A/);
  assert.doesNotMatch(message, /8A/);
});

test('kegagalan status tidak dianggap Wali tidak aktif', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => { throw new Error('offline'); };
  let message = '';
  const result = await confirmWaliPresence(options({ dialog:{open:async value => { message = value.message; return true; }} }));
  assert.equal(result, true);
  assert.match(message, /tidak dapat diperiksa/);
});

test('perubahan akun atau periode membatalkan tindakan', async t => {
  const previous = globalThis.fetch; t.after(() => { globalThis.fetch = previous; });
  globalThis.fetch = async () => Response.json({ rombel:['7A'] });
  let scope = 'admin:periode';
  const result = await confirmWaliPresence(options({ currentScope:() => scope, dialog:{open:async () => { scope = 'lain'; return true; }} }));
  assert.equal(result, false);
});
