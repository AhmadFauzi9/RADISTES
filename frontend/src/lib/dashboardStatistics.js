import { hitungStatistikSiswa } from './masterData.js';

// Siswa tanpa nilai tidak masuk ringkasan; nilai nol yang tercatat tetap sah.
export function dashboardClassStatistics(students, subjects) {
  const averages = students.map(student => hitungStatistikSiswa(student.grades, subjects))
    .filter(stat => stat.countFilled > 0)
    .map(stat => stat.avg);
  if (!averages.length) return { average: '—', highest: '—', lowest: '—' };
  return {
    average: (averages.reduce((sum, value) => sum + value, 0) / averages.length).toFixed(1),
    highest: Math.max(...averages).toFixed(1),
    lowest: Math.min(...averages).toFixed(1),
  };
}

// Setiap rombel dihitung sekali meskipun guru mengajar beberapa mapel di sana.
export function dashboardTaughtTotals(assignments, rosterByClass) {
  const classIds = new Set(assignments.map(item => item.classId).filter(Boolean));
  return {
    classes: classIds.size,
    students: [...classIds].reduce((sum, classId) => sum + (rosterByClass[classId]?.length || 0), 0),
  };
}
