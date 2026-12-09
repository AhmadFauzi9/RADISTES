export const UH_COLUMNS = Array.from({ length: 5 }, (_, index) => ({
  key: `uh${index + 1}`,
  label: `UH ${index + 1}`,
}));

const hasValue = value => value != null && String(value).trim() !== '';

// Spreadsheet applications may rename the sheet. The column schema, not the
// worksheet name, identifies a DKN with individual UH and STS values.
export function dknTemplateColumns(headerRow) {
  const headers = (headerRow || []).map(value => String(value ?? '').trim().toUpperCase());
  const stsIndex = headers.indexOf('NILAI STS');
  const uhIndexes = UH_COLUMNS.map(column => headers.indexOf(column.label));
  if (stsIndex < 0 || uhIndexes.some(index => index < 0)) return null;
  if (['NILAI STS', ...UH_COLUMNS.map(column => column.label)].some(label => headers.filter(item => item === label).length !== 1)) {
    throw new Error('Kolom UH atau NILAI STS tercatat lebih dari sekali.');
  }
  return { stsIndex, uhIndexes };
}

// Legacy metadata can name a subject without containing its internal ID.
// Resolve it through the active catalogue only when it is unambiguous.
export function dknLegacySubjectKey(line, subjects) {
  const text = String(line || '').toUpperCase();
  const term = /\b(?:INFORMATIKA|TIK)\b/.test(text) ? /\b(?:INFORMATIKA|TIK)\b/i : text.includes('MATEMATIKA') ? /\bMATEMATIKA\b/i : null;
  if (!term) return null;
  const matches = subjects.filter(item => term.test(item.name || '') || term.test(item.short || ''));
  return matches.length === 1 ? matches[0].key : null;
}

// Summary labels are recognized only without an NIS; pupil names may contain Rata.
export function isDknSummaryRow(name, nis) {
  return !String(nis ?? '').trim() && /^(?:JUMLAH(?:\s+(?:NILAI|SISWA))?|RATA(?:-RATA)?(?:\s+KELAS)?)$/i.test(String(name ?? '').trim());
}

export function calculateDknAverage(sts, uhScores, round = true) {
  if (!hasValue(sts)) return '';
  const scores = [sts, ...uhScores].filter(hasValue).map(value => Number(String(value).replace(',', '.')));
  if (scores.some(score => !Number.isFinite(score) || score < 0 || score > 100)) return '';
  const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  return round ? Math.round(average) : average;
}

// A DKN template's cached formula can be stale; always use its source cells.
export function readDknTemplateValues(row, stsIndex, uhIndexes) {
  const sts = row[stsIndex] ?? '';
  const uhScores = Object.fromEntries(UH_COLUMNS.map((column, index) => [column.key, row[uhIndexes[index]] ?? '']));
  return { sts, uhScores, score: calculateDknAverage(sts, Object.values(uhScores)) };
}

export function readDknRows(rows, { nameIndex, nisIndex, scoreIndex, startIndex, stsIndex, uhIndexes, isTemplate }) {
  const parsed = [];
  const invalid = [];
  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.length === 0) continue;
    const nama = String(row[nameIndex] ?? '').trim();
    const nis = nisIndex >= 0 ? String(row[nisIndex] ?? '').trim() : '';
    const rawScore = row[scoreIndex];
    const hasGrade = hasValue(rawScore) || (isTemplate && [stsIndex, ...uhIndexes].some(index => hasValue(row[index])));
    if (isDknSummaryRow(nama, nis) || ((!nama || nama === '-') && (!nis || nis === '-') && !hasGrade)) continue;
    if (!nama || nama === '-') { invalid.push({ row: i + 1, reason: 'Nama siswa kosong.' }); continue; }
    if (isTemplate) {
      const { sts, uhScores, score } = readDknTemplateValues(row, stsIndex, uhIndexes);
      if (score === '') invalid.push({ row: i + 1, reason: 'STS kosong atau nilai STS/UH tidak valid.' });
      else parsed.push({ no: parsed.length + 1, sourceRow: i + 1, nis: nis !== '-' ? nis : '', nama, score, sts, uhScores });
      continue;
    }
    const score = rawScore == null || String(rawScore).trim() === '' ? NaN : Number(String(rawScore).trim().replace(',', '.'));
    if (!Number.isFinite(score) || score < 0 || score > 100) { invalid.push({ row: i + 1, reason: 'Nilai kosong atau tidak valid (0–100).' }); continue; }
    parsed.push({ no: parsed.length + 1, sourceRow: i + 1, nis: nis !== '-' ? nis : '', nama, score });
  }
  return { parsed, invalid };
}

export function validateDknStudentIdentities(items, roster, allowNameFallback = false) {
  const seen = new Set();
  for (const item of items) {
    const matches = roster.filter(student => item.nis
      ? String(student.nis) === String(item.nis)
      : allowNameFallback && item.nama && student.nama?.trim().toLowerCase() === item.nama.trim().toLowerCase());
    if (matches.length !== 1 || seen.has(matches[0].id)) return item.sourceRow || item.no || '?';
    seen.add(matches[0].id);
  }
  return null;
}

export function dknAverageFormula(sts, scores, round = true) {
  const average = `AVERAGE(${scores})`;
  return `IF(OR(NOT(ISNUMBER(${sts})),COUNT(${scores})<>COUNTA(${scores}),MIN(${scores})<0,MAX(${scores})>100),"",${round ? `ROUND(${average},0)` : average})`;
}

export function dknStatusFormula(average, kkm, passed = 'Tercapai', below = 'Perlu Bimbingan') {
  return `IF(${average}="","",IF(${average}>=${kkm},"${passed}","${below}"))`;
}
