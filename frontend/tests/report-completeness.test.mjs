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
