import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTeacherImport } from '../src/lib/teacherImportValidation.mjs';
import { readFile } from 'node:fs/promises';

const source = (await readFile(new URL('../src/lib/teacherAssignmentWorkbook.js', import.meta.url), 'utf8')).replace(/^import .*;\r?\n/, '');
const {readTeacherAssignmentWorkbook} = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const options = {classes:[{id:'7A'},{id:'8B'}],resolveSubject:value => ({MTK:{key:'mat',name:'Matematika'},SBK:{key:'seni',name:'Seni Budaya Keterampilan'}}[value])};
const row=(overrides={})=>({kode:'35',nama:'Guru Uji',kelas:'7A',mapel:'MTK',sheetName:'Penugasan',rowNumber:6,...overrides});

test('satu guru banyak kelas/mapel, baris identik dihitung sekali',()=>{
 const result=validateTeacherImport([row(),row({kelas:'8B'}),row({mapel:'SBK'}),row({kelas:'VII-A',rowNumber:9})],options);
 assert.equal(result.teacherCount,1);assert.equal(result.assignmentCount,3);assert.equal(result.duplicateRows,1);assert.deepEqual(result.issues,[]);
});
test('kelas belum dibuat dan mapel asing dilaporkan lengkap per lembar/baris',()=>{
 const result=validateTeacherImport([row({kelas:'9R',mapel:'ASING',sheetName:'Perlu Verifikasi',rowNumber:12})],options);
 assert.deepEqual(result.missingClasses,['9R']);assert.equal(result.issues.length,2);
 assert.ok(result.issues.every(x=>x.sheet==='Perlu Verifikasi'&&x.row===12&&x.code==='35'&&x.name==='Guru Uji'));
 assert.ok(result.issues.some(x=>x.message.includes('Master Kelas')));
});
test('identitas guru dan penugasan ganda tidak disamarkan sebagai banyak kelas',()=>{
 assert.ok(validateTeacherImport([row(),row({nama:'Guru Lain',kelas:'8B'})],options).issues.some(x=>x.message.includes('nama berbeda')));
 assert.ok(validateTeacherImport([row(),row({kode:'36',kelas:'8B'})],options).issues.some(x=>x.message.includes('Nama guru yang sama')));
 assert.ok(validateTeacherImport([row(),row({kode:'36',nama:'Guru Lain'})],options).issues.some(x=>x.message.includes('penugasan ganda')));
});
test('masalah kelas hilang setelah master dilengkapi tanpa mengubah file',()=>{
 const rows=[row({kelas:'9R'})];assert.equal(validateTeacherImport(rows,options).issues.length,1);
 assert.equal(validateTeacherImport(rows,{...options,classes:[...options.classes,{id:'9R'}]}).issues.length,0);
});
test('pembaca menemukan lembar penugasan tambahan dan mengabaikan referensi tanpa menggabungkan otomatis',()=>{
 const main=[['Kode Guru','Nama Guru','Kelas','Bagian','Kode Mapel'],['35','Guru Uji','7','A','MTK']];
 const pending=[...main.slice(0,1),['35','Guru Uji','9','R','MTK']];
 const reference=[['Kode Mapel','Mata Pelajaran','Rombel'],['MTK','Matematika','7A']];
 const XLSX={read:()=>({SheetNames:['Penugasan','Referensi','Perlu Verifikasi'],Sheets:{Penugasan:main,Referensi:reference,'Perlu Verifikasi':pending}}),utils:{sheet_to_json:sheet=>sheet}};
 const result=readTeacherAssignmentWorkbook(XLSX,new Uint8Array());
 assert.equal(result.primary,'Penugasan');assert.deepEqual(result.sheets.map(x=>[x.name,x.rows.length]),[['Penugasan',1],['Perlu Verifikasi',1]]);
 assert.equal(result.sheets[1].rows[0].kelas,'9R');assert.equal(result.sheets[1].rows[0].sheetName,'Perlu Verifikasi');assert.equal(result.sheets[1].rows[0].rowNumber,2);
 XLSX.read=()=>({SheetNames:['Penugasan','Perlu Verifikasi'],Sheets:{Penugasan:main,'Perlu Verifikasi':[['Kolom tidak lengkap']]}});
 assert.throws(()=>readTeacherAssignmentWorkbook(XLSX,new Uint8Array()),/Lembar Perlu Verifikasi/);
});
