import test from 'node:test';
import assert from 'node:assert/strict';
import { reportSupportMissing, verifyReportSupportCurrent } from '../src/lib/reportCompleteness.mjs';

test('nol terisi, kosong dilaporkan per siswa, wajib mengikuti pengaturan', () => {
  const students = [{ nis: '001', nama: 'Uji', absensi: { sakit: 0, izin: null, alpa: 0 }, pengembanganDiri: { jenis: 'Pramuka', nilai: 'A (Baik)' }, akhlak: { kelakuan: { ket: 'Baik' }, kerajinan: { ket: 'Baik' }, kerapian: { ket: 'Baik' } }, catatanWali: '' }];
  const result = reportSupportMissing(students, { wajibAbsensi: 'true' });
  assert.deepEqual(result[0].missing.map(item => [item.field, item.required]), [['Izin', true], ['Catatan wali', false]]);
  assert.equal(reportSupportMissing([{ ...students[0], absensi: { sakit: 0, izin: 0, alpa: 0 }, catatanWali: 'Baik' }], {}).length, 0);
});

test('pemeriksaan server menolak perubahan antarsesi atau data tidak tersedia', async () => {
  const student = { id: 1, nis: '001', studentClassId: '7A', absensi: { sakit: 0, izin: null, alpa: 0 } };
  const options = { students: [student], settings: { wajibAbsensi: 'false' }, periodId: 1, classIds: { '7A': 4 }, readSettings: async () => ({ data: { wajibAbsensi: 'false' } }), readLedger: async () => ({ pendukung: [{ siswa_id: 1, data: { absensi: { sakit: 0, izin: null, alpa: 0 } } }] }) };
  await verifyReportSupportCurrent(options);
  await assert.rejects(verifyReportSupportCurrent({ ...options, readSettings: async () => ({ data: { wajibAbsensi: 'true' } }) }), /Pengaturan kewajiban berubah/);
  await assert.rejects(verifyReportSupportCurrent({ ...options, readLedger: async () => ({ pendukung: [{ siswa_id: 1, data: { absensi: { sakit: 0, izin: 1, alpa: 0 } } }] }) }), /NIS 001 berubah/);
  await assert.rejects(verifyReportSupportCurrent({ ...options, readLedger: async () => ({}) }), /belum dapat diperiksa/);
});

test('predikat yang tidak tampil pada raport dianggap kosong', () => {
  const [row] = reportSupportMissing([{ nis: '002', nama: 'Uji', pengembanganDiri: { jenis: 'Pramuka', nilai: 'Baik' } }], { wajibPengembanganDiri: 'true' });
  assert.ok(row.missing.some(item => item.field === 'Predikat pengembangan diri' && item.required));
});

test('nilai mapel kosong, strip dan nol selalu wajib, meskipun data pendukung opsional', () => {
  const subjects = [{ key: 'ipa', name: 'IPA' }, { key: 'mtk', name: 'Matematika' }];
  for (const value of [undefined, null, '', ' ', '-', '–', 0, '0', '0.0', -1, 101, NaN]) {
    const [row] = reportSupportMissing([{ nis: '123', nama: 'Siswa Uji', grades: { ipa: value, mtk: 65 } }], {}, subjects);
    const grades = row.missing.filter(item => item.key === 'nilaiMapel');
    assert.deepEqual(grades, [{ key: 'nilaiMapel', field: 'Nilai IPA', required: true }], String(value));
    assert.equal(row.nis, '123');
  }
  for (const value of [1, 65, 70, 100, '75']) {
    const rows = reportSupportMissing([{ grades: { ipa: value, mtk: 60 } }], {}, subjects);
    assert.equal(rows.some(row => row.missing.some(item => item.key === 'nilaiMapel')), false);
  }
});

test('validasi hanya memeriksa mapel raport dan mengikuti fallback PAI pada tampilan', () => {
  const subjects = [{ key: 'pai', name: 'Pendidikan Agama Islam' }];
  const student = { grades: { aqidah: 80, fiqih: 90, nonaktif: 0 } };
  assert.equal(reportSupportMissing([student], {}, subjects)[0].missing.some(item => item.key === 'nilaiMapel'), false);
  student.grades.pai = 0;
  assert.equal(reportSupportMissing([student], {}, subjects)[0].missing.filter(item => item.key === 'nilaiMapel').length, 1);
});

test('nilai raport diperiksa ulang ke server sebelum keluaran diserahkan', async () => {
  const options = {
    students: [{ id: 1, nis: '001', studentClassId: '7A', grades: { ipa: 70 } }], settings: {}, subjects: [{ key: 'ipa', name: 'IPA' }],
    periodId: 1, classIds: { '7A': 4 }, readSettings: async () => ({ data: {} }),
    readLedger: async () => ({ pendukung: [], nilai: [{ siswa_id: 1, mapel_kode: 'ipa', nilai: 70 }] }),
  };
  await verifyReportSupportCurrent(options);
  await assert.rejects(verifyReportSupportCurrent({ ...options, readLedger: async () => ({ pendukung: [], nilai: [{ siswa_id: 1, mapel_kode: 'ipa', nilai: 0 }] }) }), /Nilai IPA untuk NIS 001 berubah/);
  await assert.rejects(verifyReportSupportCurrent({ ...options, readLedger: async () => ({ pendukung: [] }) }), /Nilai raport belum dapat diperiksa/);
});
