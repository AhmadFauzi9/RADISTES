import { createExcelTemplate, downloadExcelWorkbook } from './excelTemplate';

export function downloadStudents(students, showToast) {
  const rows = [['NIS', 'NISN', 'Nama', 'L/P', 'Kelas', 'Tempat Lahir', 'Tanggal Lahir', 'Nama Orang Tua', 'Keterangan'],
    ...students.map(s => [s.nis, s.nisn || '', s.nama, s.lp || '', s.studentClassId, s.biodata.tempatLahir, s.biodata.tanggalLahir, s.biodata.namaOrangTua, s.keterangan || ''])];
  return downloadExcelWorkbook('data-siswa.xlsx', ExcelJS => createExcelTemplate(ExcelJS, {
    rows, sheetName:'Data Siswa', widths:[18,18,32,8,10,22,18,30,22], textColumns:[0,1],
  }), showToast);
}
