import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { files, fingerprint, readTemplate } = createRequire(import.meta.url)('../scripts/report-template-hash.cjs');
const loader = createRequire(import.meta.url)('../scripts/report-template-loader.cjs');

test('sidik template stabil untuk perbedaan akhir baris teks', () => {
  assert.equal(fingerprint([['a.js', Buffer.from('satu\r\ndua')]]), fingerprint([['a.js', Buffer.from('satu\ndua')]]));
});

test('perubahan isi, nama dan fon mengubah sidik', () => {
  const original = fingerprint([['a.js', Buffer.from('satu')], ['a.ttf', Buffer.from([0, 10, 255])]]);
  assert.notEqual(original, fingerprint([['a.js', Buffer.from('dua')], ['a.ttf', Buffer.from([0, 10, 255])]]));
  assert.notEqual(original, fingerprint([['b.js', Buffer.from('satu')], ['a.ttf', Buffer.from([0, 10, 255])]]));
  assert.notEqual(original, fingerprint([['a.js', Buffer.from('satu')], ['a.ttf', Buffer.from([0, 13, 255])]]));
});

test('seluruh berkas cakupan template tersedia dan tidak berulang', () => {
  assert.equal(new Set(files).size, files.length);
  assert.match(fingerprint(readTemplate()), /^[0-9a-f]{64}$/);
});

test('loader memasukkan sidik dan mendaftarkan berkas untuk pemantauan ulang', () => {
  const watched = [];
  const output = loader.call({ addDependency: name => watched.push(name.replaceAll('\\', '/')) });
  assert.ok(output.includes(fingerprint(readTemplate())));
  for (const name of files) assert.ok(watched.some(path => path.endsWith('/' + name)), name);
});

test('sidik template yang disetujui server cocok dengan berkas sumber', () => {
  const server = readFileSync(new URL('../../backend/services/report_archive_api.go', import.meta.url), 'utf8');
  const value = server.match(/const ReportArchiveTemplateFingerprint = "([0-9a-f]{64})"/);
  assert.ok(value, 'Sidik server tidak ditemukan');
  assert.equal(fingerprint(readTemplate()), value[1], 'Template berubah; tinjau perubahan dan perbarui sidik server setelah disetujui');
});
