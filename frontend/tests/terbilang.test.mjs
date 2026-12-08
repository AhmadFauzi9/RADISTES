import test from 'node:test';
import assert from 'node:assert/strict';
import {terbilangNilai} from '../src/lib/terbilang.js';

test('terbilang mencakup nilai dan jumlah nilai raport', () => {
  for (const [value, words] of [[0,'Nol'],[71,'Tujuh Puluh Satu'],[100,'Seratus'],[101,'Seratus Satu'],[200,'Dua Ratus'],[988,'Sembilan Ratus Delapan Puluh Delapan'],[1000,'Seribu'],[1001,'Seribu Satu'],[1200,'Seribu Dua Ratus'],[1000000,'Satu Juta']]) assert.equal(terbilangNilai(value),words);
});

test('nilai kosong dan tidak valid tidak menjadi angka terbilang', () => {
  for (const value of ['',null,undefined,NaN,Infinity,-1]) assert.equal(terbilangNilai(value),'-');
});
