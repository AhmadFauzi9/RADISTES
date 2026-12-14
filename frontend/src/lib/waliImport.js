export function waliTemplateRows(classes) {
  return [
    ['KELAS', 'WALI KELAS', 'NO TELPON'],
    ...classes.map(item => [item.nama, item.wali, item.telp]),
  ];
}

export function normalizeWaliImportClass(value) {
  const text = String(value ?? '').normalize('NFKC').trim().toUpperCase();
  const match = /^(?:KELAS\s+)?(VIII|VII|IX|[789])[\s._/\-\u2010-\u2015]*([A-Z])$/.exec(text);
  if (!match) return '';
  return ({ VII: '7', VIII: '8', IX: '9' }[match[1]] || match[1]) + match[2];
}

// Template rows without a wali name are intentionally left unassigned.
export function readWaliImportRows(rows, columns, validClasses) {
  const classes = new Set(validClasses.map(value => String(value).trim().toUpperCase()));
  const items = [], errors = [], occurrences = new Map();
  for (let i = columns.start; i < rows.length; i++) {
    const row = rows[i] || [];
    const kelas = normalizeWaliImportClass(row[columns.kelas]);
    if (String(row[columns.wali] ?? '').trim() && classes.has(kelas)) occurrences.set(kelas, [...(occurrences.get(kelas) || []), i + 1]);
  }
  for (let i = columns.start; i < rows.length; i++) {
    const row = rows[i] || [];
    const rawClass = String(row[columns.kelas] ?? '').trim();
    const kelas = normalizeWaliImportClass(rawClass);
    const wali = String(row[columns.wali] ?? '').trim();
    const telp = String(row[columns.telp] ?? '').trim();
    if (!wali) continue;
    if (!kelas || !classes.has(kelas)) {
      errors.push({ row: i + 1, message: !rawClass ? 'Kelas belum diisi.' : !kelas ? `Format kelas "${rawClass}" tidak dikenali. Gunakan contoh 7A, 7-A, VII A, atau VII-A.` : `Kelas ${kelas} tidak ada di master kelas.` });
      continue;
    }
    if (occurrences.get(kelas).length > 1) {
      errors.push({ row: i + 1, message: `Kelas ${kelas} tercantum lebih dari sekali (baris ${occurrences.get(kelas).join(', ')}).` });
      continue;
    }
    items.push({ row: i + 1, kelas, wali, telp });
  }
  return { items, errors };
}
