import { teacherNameIdentity } from './teacherAccounts.js';
import { normalizeWaliImportClass } from './waliImport.js';

export function validateTeacherImport(rows, { classes, resolveSubject }) {
  const classIDs = new Set(classes.map(item => item.id));
  const issues = [], missingClasses = new Set(), teachers = new Map(), names = new Map(), slots = new Map(), exact = new Set(), validRows = [];
  let duplicateRows = 0;
  const add = (row, message) => issues.push({ sheet: row.sheetName || 'Penugasan', row: row.rowNumber, code: row.kode, name: row.nama, classId: row.kelas, subject: row.mapel, message });
  for (const source of rows) {
    const row = { ...source, kode: String(source.kode ?? '').trim(), nama: String(source.nama ?? '').trim(), kelas: normalizeWaliImportClass(source.kelas) };
    const identity = teacherNameIdentity(row.nama);
    if (!/^[0-9]{1,16}$/.test(row.kode)) add(source, 'Kode guru wajib berupa 1–16 digit.');
    if (!row.nama) add(source, 'Nama guru belum diisi.');
    if (!row.kelas) add(source, 'Format kelas tidak dikenali.');
    else if (!classIDs.has(row.kelas)) { missingClasses.add(row.kelas); add({ ...source, kelas: row.kelas }, `Kelas ${row.kelas} belum ada di Master Kelas. Tambahkan kelas tersebut dahulu.`); }
    const subject = resolveSubject(row.mapel, row.subjectCodeOnly);
    if (!subject) add(source, `Kode mapel "${row.mapel || '(kosong)'}" tidak tersedia pada mapel aktif. Periksa Master Mata Pelajaran.`);
    const previous = teachers.get(row.kode);
    if (previous && previous.identity !== identity) add(source, `Kode ${row.kode} memiliki nama berbeda dari ${previous.name} pada ${previous.sheet} baris ${previous.row}. Periksa identitas guru.`);
    else if (!previous) teachers.set(row.kode, { identity, name: row.nama, sheet: row.sheetName || 'Penugasan', row: row.rowNumber });
    if (identity && names.has(identity) && names.get(identity) !== row.kode) add(source, `Nama guru yang sama memakai kode ${names.get(identity)} dan ${row.kode}. Samakan kode guru sebelum impor.`);
    else if (identity) names.set(identity, row.kode);
    const slot = `${row.kelas}:${subject?.key || row.mapel}`;
    if (slots.has(slot) && slots.get(slot) !== row.kode) add(source, `Kelas ${row.kelas} dan mapel ${subject?.name || row.mapel} diberikan kepada kode ${slots.get(slot)} dan ${row.kode}. Periksa penugasan ganda.`);
    else slots.set(slot, row.kode);
    const key = `${row.kode}:${identity}:${slot}`;
    if (exact.has(key)) duplicateRows++;
    else { exact.add(key); validRows.push(row); }
  }
  return { rows: validRows, issues, missingClasses: [...missingClasses].sort(), teacherCount: teachers.size, assignmentCount: validRows.length, duplicateRows };
}
