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
