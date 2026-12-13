// The current report displays a fixed KKM of 70 for every subject.
export function belowReportKKM(value, kkm = 70) {
  if (value === '' || value === null || value === undefined) return false;
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric < kkm;
}
