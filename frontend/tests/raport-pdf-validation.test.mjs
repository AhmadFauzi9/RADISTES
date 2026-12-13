import test from 'node:test';
import assert from 'node:assert/strict';
import { validateRaportPdf } from '../src/lib/raportPdfValidation.mjs';
import { jsPDF } from 'jspdf';

function sample() {
  const pdf = new jsPDF({ unit: 'mm', format: [210, 297], compress: true });
  pdf.text('Siswa Uji', 20, 20);
  return new Uint8Array(pdf.output('arraybuffer'));
}

test('menerima struktur PDF dan jumlah halaman yang sesuai', () => {
  const bytes = sample();
  assert.equal(validateRaportPdf(bytes, 1, 1), bytes);
});

test('menolak PDF terpotong, format salah, dan jumlah halaman berbeda', () => {
  const encode = text => new TextEncoder().encode(text);
  assert.throws(() => validateRaportPdf(encode('%PDF-1.4\nterpotong'), 1, 1), /tidak valid/);
  assert.throws(() => validateRaportPdf(encode('bukan PDF %%EOF'), 1, 1), /tidak valid/);
  assert.throws(() => validateRaportPdf(encode('%PDF-1.4\n%%EOF'), 2, 1), /jumlah halaman/);
  assert.throws(() => validateRaportPdf(encode('%PDF-1.4\ncontoh\n%%EOF'), 1, 1), /Struktur/);
});

test('menolak offset xref rusak dan ukuran halaman yang bukan A4', () => {
  const bytes = sample();
  const source = Buffer.from(bytes).toString('latin1');
  const damaged = source.replace(/startxref\s+\d+/, 'startxref\n1');
  assert.throws(() => validateRaportPdf(Uint8Array.from(Buffer.from(damaged, 'latin1')), 1, 1), /Struktur/);
  const badObject = source.replace(/(xref\n0 \d+\n\d{10} \d{5} f \n)\d{10}/, '$10000000001');
  assert.notEqual(badObject, source);
  assert.throws(() => validateRaportPdf(Uint8Array.from(Buffer.from(badObject, 'latin1')), 1, 1), /objek/);
  const pdf = new jsPDF({ unit: 'mm', format: 'letter' });
  assert.throws(() => validateRaportPdf(new Uint8Array(pdf.output('arraybuffer')), 1, 1), /bukan A4/);
});
