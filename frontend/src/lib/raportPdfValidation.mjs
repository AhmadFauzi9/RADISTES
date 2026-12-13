// Structural checks do not replace visual review of the generated document.
export function validateRaportPdf(bytes, expectedPages, actualPages) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 10 || !Number.isSafeInteger(expectedPages) || expectedPages < 1 || actualPages !== expectedPages) {
    throw new Error('PDF Raport tidak lengkap atau jumlah halamannya tidak sesuai.');
  }
  const prefix = String.fromCharCode(...bytes.subarray(0, 5));
  let end = bytes.length;
  while (end > 0 && [9, 10, 12, 13, 32].includes(bytes[end - 1])) end--;
  const suffix = String.fromCharCode(...bytes.subarray(Math.max(0, end - 5), end));
  if (prefix !== '%PDF-' || suffix !== '%%EOF') throw new Error('PDF Raport tidak valid. Periksa data dan coba lagi.');
  // Check the classic cross-reference table produced by jsPDF. This detects
  // damaged offsets and missing page objects, not semantic or visual errors.
  const content = new TextDecoder('latin1').decode(bytes);
  const ending = content.slice(Math.max(0, end - 128), end).match(/startxref\s+(\d+)\s+%%EOF$/);
  const xrefOffset = ending ? Number(ending[1]) : -1;
  if (!Number.isSafeInteger(xrefOffset) || xrefOffset < 0 || xrefOffset >= end || content.slice(xrefOffset, xrefOffset + 5) !== 'xref\n') throw new Error('Struktur PDF Raport tidak lengkap.');
  const xref = content.slice(xrefOffset).match(/^xref\n0 (\d+)\n((?:\d{10} \d{5} [nf] \n)+)trailer\s*<<([\s\S]*?)>>\s*startxref/);
  const count = Number(xref?.[1]);
  const entries = xref?.[2].trimEnd().split('\n') || [];
  if (!Number.isSafeInteger(count) || count < 2 || entries.length !== count || !new RegExp(`/Size\\s+${count}\\b`).test(xref[3])) throw new Error('Daftar objek PDF Raport tidak lengkap.');
  const objects = new Map();
  for (let id = 1; id < count; id++) {
    const entry = entries[id].match(/^(\d{10}) (\d{5}) n\s*$/);
    if (!entry) throw new Error('Daftar objek PDF Raport tidak valid.');
    const offset = Number(entry[1]);
    const header = `${id} ${Number(entry[2])} obj`;
    if (offset >= xrefOffset || !content.startsWith(header, offset)) throw new Error('Posisi objek PDF Raport tidak valid.');
    objects.set(id, content.slice(offset + header.length, Math.min(offset + header.length + 1024, xrefOffset)));
  }
  const pages = [...objects.values()].filter(object => /^\s*<<\s*\/Type\s*\/Page\b/.test(object));
  if (pages.length !== expectedPages || pages.some(page => !/\/MediaBox\s*\[\s*0\s+0\s+595\.2\d*\s+841\.8\d*\s*\]/.test(page) || !/\/Contents\s+\d+\s+0\s+R/.test(page))) throw new Error('Halaman PDF Raport tidak lengkap atau bukan A4.');
  for (const page of pages) {
    const ref = Number(page.match(/\/Contents\s+(\d+)\s+0\s+R/)[1]);
    if (!objects.has(ref) || !/\bstream\s/.test(objects.get(ref))) throw new Error('Isi halaman PDF Raport tidak ditemukan.');
  }
  return bytes;
}
