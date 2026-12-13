import test from 'node:test';
import assert from 'node:assert/strict';
import {formatAkhlakRaport} from '../src/lib/masterData.js';

test('predikat akhlak mendahului keterangan pilihan Leger',()=>{
  for(const [ket,letter] of [['Sangat Baik','A'],['Baik','B'],['Cukup','C'],['Kurang','D']]){
    assert.equal(formatAkhlakRaport({nilai:85,ket}),`${letter} — ${ket}`);
  }
});

test('isian kosong tidak diberi predikat dan keterangan khusus tetap dipertahankan',()=>{
  assert.equal(formatAkhlakRaport(undefined),'–');
  assert.equal(formatAkhlakRaport({nilai:85,ket:''}),'–');
  assert.equal(formatAkhlakRaport({ket:'Perlu pendampingan'}),'Perlu pendampingan');
  assert.equal(formatAkhlakRaport({ket:' baik '}),'B — baik');
});
