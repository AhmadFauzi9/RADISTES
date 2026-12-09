import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveReportView } from '../src/lib/archiveReportView.js';

const snapshot = () => ({
  format_version:1, periode_id:1, rombel_id:2, tahun_ajaran:'2026/2027', semester:'GANJIL', rombel:'7A',
  pengaturan:{data:{namaMadrasah:'Sekolah Uji',tahunAjaran:'salah'}},
  katalog:{initialized:true,items:[{id:'ipa',code:'IPA',name:'Sains Uji',parentId:'',active:true}]},
  wali:{nama:'Wali Uji',nipy:'NIPY Uji',tanda_tangan:'gambar-uji'},
  siswa:[{id:1,nis:'001',nama:'Siswa A',lp:null,nama_orang_tua:'Orang Tua Uji'},{id:2,nis:'002',nama:'Siswa B',lp:'P'}],
  nilai:[{siswa_id:1,mapel_kode:'ipa',nilai:0},{siswa_id:2,mapel_kode:'ipa',nilai:90}],
  pendukung:[{siswa_id:1,data:{id:999,nama:'tidak boleh',catatanWali:'Catatan Uji',absensi:{izin:1,sakit:2,alpa:0}}}],
});

test('snapshot membentuk urutan, nilai nol, peringkat dan wali tanpa data langsung', () => {
  const source=snapshot(), view=archiveReportView(source);
  assert.equal(view.schoolSettings.tahunAjaran,'2026/2027');
  assert.deepEqual(view.students.map(item=>item.nis),['001','002']);
  assert.deepEqual(view.students.map(item=>item.ranking),[2,1]);
  assert.equal(view.students[0].grades.ipa,0);
  assert.equal(view.students[0].nama,'Siswa A');
  assert.equal(view.students[0].namaOrangTua,'Orang Tua Uji');
  assert.equal(view.waliReportSettings['7A'].owner,'wali uji');
  source.pendukung[0].data.absensi.izin=99;
  assert.equal(view.students[0].absensi.izin,1);
});

test('snapshot yang tidak lengkap ditolak', () => {
  const source=snapshot();source.pengaturan.data=null;
  assert.throws(()=>archiveReportView(source),/tidak lengkap/);
});

test('identitas tidak aman dan baris ganda ditolak sebelum merender', () => {
  const badId=snapshot();badId.siswa[0].id=Number.MAX_SAFE_INTEGER+1;
  assert.throws(()=>archiveReportView(badId),/identitas siswa/i);
  const duplicate=snapshot();duplicate.nilai.push(duplicate.nilai[0]);
  assert.throws(()=>archiveReportView(duplicate),/nilai siswa/i);
  const foreign=snapshot();foreign.pendukung[0].siswa_id=99;
  assert.throws(()=>archiveReportView(foreign),/data pendukung/i);
});

test('nilai PAI lama dihitung dengan aturan yang sama seperti Leger', () => {
  const source=snapshot();source.katalog.items=[{id:'pai',code:'PAI',name:'Agama Uji',parentId:'',active:true}];
  source.nilai=[{siswa_id:1,mapel_kode:'aqidah',nilai:80},{siswa_id:1,mapel_kode:'fiqih',nilai:90},{siswa_id:2,mapel_kode:'pai',nilai:90}];
  const view=archiveReportView(source);
  assert.equal(view.students[0].totalNilai,85);
  assert.equal(view.students[0].ranking,2);
});

test('tampilan snapshot lama tetap memakai identitas, nilai, pengaturan dan catatan versi lama', () => {
  const oldSource = snapshot();
  oldSource.pengaturan.data.judulRaport = 'Raport awal';
  oldSource.wali.nama = 'Wali Awal';
  const oldView = archiveReportView(oldSource);
  const newSource = structuredClone(oldSource);
  newSource.pengaturan.data.judulRaport = 'Raport revisi';
  newSource.wali.nama = 'Wali Baru';
  newSource.siswa[0].nama = 'Siswa Baru';
  newSource.nilai[0].nilai = 88;
  newSource.pendukung[0].data.catatanWali = 'Catatan revisi';
  newSource.pendukung[0].data.absensi.izin = 4;
  const newView = archiveReportView(newSource);

  assert.equal(oldView.schoolSettings.judulRaport, 'Raport awal');
  assert.equal(oldView.classInfo.wali, 'Wali Awal');
  assert.equal(oldView.students[0].nama, 'Siswa A');
  assert.equal(oldView.students[0].grades.ipa, 0);
  assert.equal(oldView.students[0].catatanWali, 'Catatan Uji');
  assert.equal(oldView.students[0].absensi.izin, 1);
  assert.equal(newView.schoolSettings.judulRaport, 'Raport revisi');
  assert.equal(newView.classInfo.wali, 'Wali Baru');
  assert.equal(newView.students[0].nama, 'Siswa Baru');
  assert.equal(newView.students[0].grades.ipa, 88);
  assert.equal(newView.students[0].catatanWali, 'Catatan revisi');
  assert.equal(newView.students[0].absensi.izin, 4);
});
