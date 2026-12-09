import test from 'node:test';
import assert from 'node:assert/strict';
import { RAPORT_PAPER, prepareRaportPrint, raportCanvasPlacement, waitForRaportImages } from '../src/lib/raportPrint.js';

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

test('ukuran potret dan lanskap tetap berada dalam margin A4', () => {
  for (const [width, height] of [[1200, 1800], [1800, 1200], [600, 600]]) {
    const result = raportCanvasPlacement(width, height);
    assert.ok(result.x >= RAPORT_PAPER.marginX - 1e-9);
    assert.ok(result.x + result.width <= RAPORT_PAPER.width - RAPORT_PAPER.marginX + 1e-9);
    assert.ok(result.y + result.height <= RAPORT_PAPER.height - RAPORT_PAPER.marginY + 1e-9);
    assert.ok(Math.abs(result.width / result.height - width / height) < 1e-9);
  }
});

test('persiapan cetak mengukur tiap halaman dan membersihkan area pengukuran', async () => {
  const originalDocument = globalThis.document;
  let removed = false;
  const measuringArea = {
    setAttribute() {}, replaceChildren() {}, remove() { removed = true; },
  };
  globalThis.document = {
    fonts: { ready: Promise.resolve() },
    createElement: () => measuringArea,
    body: { append() {} },
  };
  const sheet = height => ({
    style: { setProperty(name, value) { assert.equal(name, '--raport-print-scale'); this.value = Number(value); } },
    cloneNode: () => ({ querySelectorAll: () => [], getBoundingClientRect: () => ({ height }) }),
  });
  const short = sheet(500);
  const tall = sheet(1600);
  try {
    await prepareRaportPrint({ querySelectorAll: selector => selector === 'img' ? [] : [short, tall] });
    assert.equal(short.style.value, 1);
    assert.ok(tall.style.value > 0 && tall.style.value < 1);
    assert.equal(removed, true);
  } finally {
    globalThis.document = originalDocument;
  }
});

test('area pengukuran dibersihkan ketika gambar salinan gagal dimuat', async () => {
  const originalDocument = globalThis.document;
  let removed = false;
  const measuringArea = { setAttribute() {}, replaceChildren() {}, remove() { removed = true; } };
  globalThis.document = { fonts: { ready: Promise.resolve() }, createElement: () => measuringArea, body: { append() {} } };
  const brokenImage = { decode: async () => { throw new Error('rusak'); }, hasAttribute: () => false };
  const sheet = { cloneNode: () => ({ querySelectorAll: () => [brokenImage] }) };
  try {
    await assert.rejects(prepareRaportPrint({ querySelectorAll: selector => selector === 'img' ? [] : [sheet] }), /gagal dimuat/);
    assert.equal(removed, true);
  } finally {
    globalThis.document = originalDocument;
  }
});
