import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../src/lib/studentRoster.js', import.meta.url), 'utf8');
const { mergeStudentRosters } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('identitas dan nama orang tua mengikuti server; nilai sementara mengikuti ID siswa', () => {
  const server = [{kode_rombel:'7A',siswa:[{id:2,nis:'0002',nama:'Nama Baru',lp:'P',nama_orang_tua:'Orang Tua'}]}];
  const previous = {'7A':[{id:2,nis:'lama',nama:'Lama',grades:{ipa:80}},{id:3,nis:'0003',grades:{ipa:90}}]};
  const result = mergeStudentRosters(server, previous);
  assert.equal(result['7A'].length,1);
  assert.equal(result['7A'][0].nama,'Nama Baru');
  assert.equal(result['7A'][0].namaOrangTua,'Orang Tua');
  assert.equal(result['7A'][0].grades.ipa,80);
});

test('nilai milik ID lain tidak dihubungkan hanya karena NIS sama', () => {
  const server=[{kode_rombel:'7A',siswa:[{id:4,nis:'1',nama:'Baru',lp:''}]}];
  const result=mergeStudentRosters(server,{'7A':[{id:3,nis:'1',grades:{ipa:95}}]});
  assert.deepEqual(result['7A'][0].grades,{});
});
