/**
 * Master Data & Konfigurasi Lembaga
 * Data sekolah diisi dari pengaturan server atau konfigurasi awal Admin.
 */

export const SCHOOL_INFO = {
  yayasan: "",
  namaMadrasah: "",
  nsm: "",
  npsn: "",
  alamatKop: "",
  alamatLengkap: "",
  judulRaport: "LAPORAN HASIL (STS) SUMATIF TENGAH SEMESTER",
  tahunAjaran: "",
  semester: "GANJIL",
  ujian: "STS",
  tglRaport: "",
  titimangsa: "",
  kepalaMadrasah: "",
  nipKepala: "",
  nipyKepala: "",
  wajibPengembanganDiri: "false",
  wajibAkhlak: "false",
  wajibAbsensi: "false",
  wajibCatatanWali: "false",
};

export const MATA_PELAJARAN = [
  { key: 'pai', code: '1', name: 'Pendidikan Agama Islam', short: 'PAI', group: 'Pendidikan Agama', kkm: 70 },
  { key: 'barab', code: '2', name: "Bahasa Arab", short: 'BAR', group: 'Umum', kkm: 70 },
  { key: 'pkn', code: '3', name: "Pendidikan Kewarganegaraan", short: 'PP', group: 'Umum', kkm: 70 },
  { key: 'bindo', code: '4', name: "Bahasa Indonesia", short: 'BINDO', group: 'Umum', kkm: 70 },
  { key: 'mat', code: '5', name: "Matematika", short: 'MTK', group: 'Umum', kkm: 70 },
  { key: 'ipa', code: '6', name: "Ilmu Pengetahuan Alam", short: 'IPA', group: 'Umum', kkm: 70 },
  { key: 'ips', code: '7', name: "Ilmu Pengetahuan Sosial", short: 'IPS', group: 'Umum', kkm: 70 },
  { key: 'bing', code: '8', name: "Bahasa Inggris", short: 'BING', group: 'Umum', kkm: 70 },
  { key: 'penjas', code: '9', name: "Pendidikan Jasmani, Olahraga, dan Kesehatan", short: 'PJOK', group: 'Umum', kkm: 70 },
  { key: 'tik', code: '10', name: "Teknologi Informasi dan Komunikasi / Informatika", short: 'INFO', group: 'Pilihan', kkm: 70 },
  { key: 'seni', code: '11', name: "Seni Budaya Keterampilan", short: 'SBK', group: 'Umum', kkm: 70 },
  { key: 'bdaerah', code: '12.a', name: "Mulok: Bahasa Daerah", short: 'BD', group: 'Mulok', kkm: 70, active: false },
  { key: 'albalaghy', code: '12.b', name: "Mulok: Al Balaghy", short: 'AB', group: 'Mulok', kkm: 70 },
  { key: 'kenuan', code: '12.c', name: "Mulok: Ke-NU-an", short: 'NU', group: 'Mulok', kkm: 70 },
];

const LEGACY_PAI_KEYS = ['qurdist', 'aqidah', 'fiqih', 'ski'];
const LEGACY_PAI_LABELS = new Set([
  ...LEGACY_PAI_KEYS, 'qh', 'aa', 'fik', "al-qur'an hadits", 'akidah akhlak', 'fikih',
  'sejarah kebudayaan islam', 'pendidikan agama',
]);

export function predikatPengembanganDiri(value) {
  return String(value ?? '').trim().toUpperCase().match(/^([A-Z][+-]?)(?=$|\s|\()/)?.[1] ?? '';
}

export function formatAkhlakRaport(mark) {
  const note = String(mark?.ket ?? '').trim();
  const predicate = {'sangat baik':'A',baik:'B',cukup:'C',kurang:'D'}[note.toLowerCase().replace(/\s+/g,' ')];
  return predicate ? `${predicate} — ${note}` : note || '–';
}

export function findSubject(subjects, value) {
  const label = String(value ?? '').trim().toLowerCase();
  const matches = subject => [subject.key, subject.short, subject.name].some(alias => alias?.toLowerCase() === label);
  const subject = subjects.find(matches);
  if (subject) return subject;
  const oldKey = MATA_PELAJARAN.find(matches)?.key ?? (LEGACY_PAI_LABELS.has(label) ? 'pai' : undefined);
  return subjects.find(item => item.key === oldKey);
}

export function roundLegerGrade(value) {
  if (value == null || String(value).trim() === '') return '';
  const grade = Number(String(value).replace(',', '.'));
  return Number.isFinite(grade) ? Math.round(grade) : '';
}

export function subjectGrade(grades, key) {
  if (!grades || key !== 'pai' || Object.hasOwn(grades, 'pai')) return roundLegerGrade(grades?.[key]);
  const scores = LEGACY_PAI_KEYS.map(legacyKey => grades[legacyKey])
    .filter(value => value != null && String(value).trim() !== '')
    .map(value => Number(String(value).replace(',', '.')))
    .filter(value => Number.isFinite(value) && value >= 0 && value <= 100);
  return scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : '';
}

// Helper kalkulasi jumlah, rerata, dan ranking
export function hitungStatistikSiswa(grades, subjects = MATA_PELAJARAN) {
  let total = 0;
  let countFilled = 0;
  
  subjects.forEach(m => {
    const val = subjectGrade(grades, m.key);
    if (val !== '') {
      total += val;
      countFilled++;
    }
  });

  const avg = countFilled > 0 ? (total / subjects.length) : 0;
  const isComplete = subjects.length > 0 && countFilled === subjects.length;

  return {
    total,
    avg: Math.round(avg),
    countFilled,
    totalMapel: subjects.length,
    isComplete
  };
}

export function hitungRankingLeger(studentsList) {
  const sorted = [...studentsList].map((s, originalIndex) => ({
    ...s,
    originalIndex
  })).sort((a, b) => {
    if (b.totalNilai !== a.totalNilai) return b.totalNilai - a.totalNilai;
    return b.rataRata - a.rataRata;
  });

  let ranked = 0;
  sorted.forEach(item => {
    item.ranking = item.countFilled === 0 ? null : ++ranked;
  });

  sorted.sort((a, b) => a.originalIndex - b.originalIndex);
  return sorted.map(({ originalIndex, ...rest }) => rest);
}
