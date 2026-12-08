import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForRaportImages } from '../src/lib/raportPrint.js';

test('gambar raport berhasil dimuat sebelum proses dilanjutkan', async () => {
  let decoded = false;
  const image = { decode: async () => { decoded = true; }, hasAttribute: () => false };
  await waitForRaportImages({ querySelectorAll: () => [image] });
  assert.equal(decoded, true);
});

test('gambar raport yang gagal dimuat menghentikan proses', async () => {
  const image = { decode: async () => { throw new Error('rusak'); }, hasAttribute: () => false };
  await assert.rejects(waitForRaportImages({ querySelectorAll: () => [image] }), /Gambar logo atau tanda tangan gagal dimuat/);
  await waitForRaportImages({ querySelectorAll: () => [] });
});
