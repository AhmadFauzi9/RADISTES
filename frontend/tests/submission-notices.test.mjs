import test from 'node:test';
import assert from 'node:assert/strict';
import { submittedAssignments } from '../src/lib/submissionNotices.js';

test('setiap kiriman belum dibaca ditampilkan menurut waktu, termasuk kiriman ulang penugasan yang sama', () => {
  const rows = [
    {setoran_id: 2, dikirim_pada: '2026-01-02T00:00:00Z', mapel_kode: 'ipa', nama_guru: 'Guru Uji', rombel: '7A', jumlah_siswa: 3},
    {setoran_id: null, dikirim_pada: null, mapel_kode: 'ipa'},
    {setoran_id: 1, dikirim_pada: '2026-01-01T00:00:00Z', mapel_kode: 'ipa', nama_guru: 'Guru Uji', rombel: '7A', jumlah_siswa: 2},
  ];
  const result = submittedAssignments(rows, [{key:'ipa',name:'Sains Uji'}]);
  assert.deepEqual(result.map(item => item.id), [2, 1]);
  assert.equal(result[0].mapelName, 'Sains Uji');
  assert.equal(result[1].mapelName, 'Sains Uji');
  assert.equal(result[0].count, 3);
});
