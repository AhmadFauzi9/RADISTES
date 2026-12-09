import test from 'node:test';
import assert from 'node:assert/strict';
import { raportCanvasPlacement, waitForRaportImages } from '../src/lib/raportPrint.js';

test('gambar raport berhasil dimuat sebelum proses dilanjutkan', async () => {
  let decoded = false;
  const image = { decode: async () => { decoded = true; }, hasAttribute: () => false };
  await waitForRaportImages({ querySelectorAll: () => [image] });
  assert.equal(decoded, true);
});

test('kanvas kosong atau tidak valid tidak menghasilkan halaman PDF', () => {
  for (const [width, height] of [[0, 100], [100, 0], [-1, 100], [NaN, 100], [100, Infinity]]) {
    assert.throws(() => raportCanvasPlacement(width, height), /gagal dibentuk/);
  }
  const placement = raportCanvasPlacement(2100, 2970);
  assert.ok(placement.x >= 12 && placement.y === 10);
  assert.ok(placement.width <= 186 && placement.height <= 277);
});

test('gambar raport yang gagal dimuat menghentikan proses', async () => {
  const image = { decode: async () => { throw new Error('rusak'); }, hasAttribute: () => false };
  await assert.rejects(waitForRaportImages({ querySelectorAll: () => [image] }), /Gambar logo atau tanda tangan gagal dimuat/);
  await waitForRaportImages({ querySelectorAll: () => [] });
});
