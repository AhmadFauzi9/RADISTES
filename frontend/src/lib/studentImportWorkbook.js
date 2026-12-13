import { createExcelTemplate, downloadExcelWorkbook } from './excelTemplate.js';

const headers = ['NIS', 'NISN', 'Nama Siswa', 'Jenis Kelamin', 'Kelas', 'Keterangan'];

function readAttendanceRows(XLSX, workbook) {
  const result = [];
  let recognised = false;
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 0, defval: '', blankrows: true });
    let block = null;
    rows.forEach((row, index) => {
      const joined = row.map(value => String(value).trim()).join(' ');
      const match = /kelas\s*\/\s*bag\s*[:\-]\s*(VIII|VII|IX|[789])\s*[-.]?\s*([A-Z])(?:\b|\s|\()/i.exec(joined);
      if (match) {
        const levels = { VII: '7', VIII: '8', IX: '9' };
        const level = levels[match[1].toUpperCase()] || match[1];
        const year = /tahun\s+pelajaran\s*(\d{4})\s*[-/]\s*(\d{4})/i.exec(joined);
        block = { classId: `${level}${match[2].toUpperCase()}`, year: year ? `${year[1]}/${year[2]}` : '', nameColumn: -1, nisColumn: -1, ready: false };
        return;
      }
      if (!block) return;
      const values = row.map(value => String(value).trim().toUpperCase());
      const nameColumn = values.indexOf('NAMA');
      const nisColumn = values.indexOf('INDUK');
      if (nameColumn >= 0) block.nameColumn = nameColumn;
      if (nisColumn >= 0) block.nisColumn = nisColumn;
      if (block.nameColumn >= 0 && block.nisColumn >= 0) { block.ready = true; recognised = true; }
      if (!block.ready || nameColumn >= 0 || nisColumn >= 0) return;
      if (!/^\d+$/.test(String(row[0] ?? '').trim())) return;
      const rawNis = row[block.nisColumn] ?? '';
      const name = String(row[block.nameColumn] ?? '').trim();
      if (!String(rawNis).trim() && !name) return;
      const cell = sheet[XLSX.utils.encode_cell({ c: block.nisColumn, r: index })];
      const unsafeNis = typeof rawNis === 'number' && (!Number.isSafeInteger(rawNis) || String(Math.abs(rawNis)).length > 15);
      const nis = unsafeNis ? '' : String(typeof rawNis === 'number' && cell ? XLSX.utils.format_cell(cell) : rawNis).trim();
      result.push({ row_number: result.length + 1, source_sheet: sheetName, source_row: index + 1, source_year: block.year, nis, nisn: '', nama: name, lp: '', rombel: block.classId, keterangan: '', ...(unsafeNis && { parseError: 'Masukkan ulang NIS yang terlalu panjang sebagai teks.' }) });
    });
  }
  if (!recognised) return null;
  return result;
}

export function createStudentImportWorkbook(ExcelJS) {
  return createExcelTemplate(ExcelJS, {
    sheetName: 'Data Siswa',
    rows: [['TEMPLATE IMPOR DATA SISWA'], ['Isi satu siswa per baris. NIS dan NISN disimpan sebagai teks; jenis kelamin L, P, atau kosong.'], headers, ...Array.from({ length: 100 }, () => [])],
    widths: [20, 20, 36, 17, 12, 32], headerRow: 2, titleRows: [0], fullWidthRows: [0, 1], textColumns: [0, 1], inputColumns: [0, 1, 2, 3, 4, 5],
  });
}

export function downloadStudentImportTemplate(showToast) {
  return downloadExcelWorkbook('template-data-siswa.xlsx', createStudentImportWorkbook, showToast);
}

export function readStudentImportRows(XLSX, buffer) {
  const workbook = XLSX.read(buffer);
  const sheet = workbook.Sheets['Data Siswa'] ?? workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('Lembar Data Siswa tidak ditemukan.');
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, range: 0, defval: '', blankrows: true });
  const labels = rows.map(row => row.map(value => String(value).trim().toLowerCase().replace(/\s+/g, ' ')));
  const headerIndex = labels.findIndex(row => headers.every(label => row.includes(label.toLowerCase())));
  if (headerIndex < 0) {
    const attendance = readAttendanceRows(XLSX, workbook);
    if (attendance) return attendance;
    throw new Error(`Format tidak dikenali. Gunakan template Data Siswa atau file presensi kelas dengan kolom INDUK dan NAMA.`);
  }
  const columns = headers.map(label => labels[headerIndex].indexOf(label.toLowerCase()));
  const result = [];
  rows.slice(headerIndex + 1).forEach((row, index) => {
    const rowNumber = headerIndex + index + 2;
    if (!columns.some(col => String(row[col] ?? '').trim())) return;
    let parseError = '';
    const values = columns.map((col, valueIndex) => {
      const raw = row[col] ?? '';
      const cell = sheet[XLSX.utils.encode_cell({ c: col, r: rowNumber - 1 })];
      if (valueIndex < 2 && typeof raw === 'number' && (!Number.isSafeInteger(raw) || String(Math.abs(raw)).length > 15)) { parseError = 'Masukkan ulang NIS atau NISN yang terlalu panjang sebagai teks.'; return ''; }
      return String(valueIndex < 2 && typeof raw === 'number' && cell ? XLSX.utils.format_cell(cell) : raw).trim();
    });
    result.push({ row_number: rowNumber, nis: values[0], nisn: values[1], nama: values[2], lp: values[3].toUpperCase(), rombel: values[4].toUpperCase(), keterangan: values[5], ...(parseError && { parseError }) });
  });
  return result;
}

export function validateStudentImportRows(rows, classes, year = '') {
  const nisSet = new Set(); const nisnSet = new Set();
  return rows.map(row => {
    let error = '';
    if (row.parseError) error = row.parseError;
    else if (row.source_year && year && row.source_year !== year) error = `Tahun file ${row.source_year} tidak sama dengan tahun aktif ${year}.`;
    else if (!row.nis || row.nis.length > 32 || row.nisn.length > 32 || !row.nama || [...row.nama].length > 160 || !['', 'L', 'P'].includes(row.lp) || !classes.includes(row.rombel) || [...row.keterangan].length > 160) error = 'Periksa NIS, nama, jenis kelamin, dan kelas.';
    else if (nisSet.has(row.nis)) error = 'NIS ganda dalam file.';
    else if (row.nisn && nisnSet.has(row.nisn)) error = 'NISN ganda dalam file.';
    if (!error) { nisSet.add(row.nis); if (row.nisn) nisnSet.add(row.nisn); }
    return { ...row, error };
  });
}
