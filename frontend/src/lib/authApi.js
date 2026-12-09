export const sessionRejectedEvent = 'radistes:session-rejected';

async function authRequest(path, options = {}) {
  const { body, contentType = 'application/json', method = 'GET', requiresSession = false, signal } = options;
  const response = await fetch(`/api/v1${path}`, {
    method,
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
    ...(body !== undefined && {
      headers: { 'Content-Type': contentType },
      body: contentType === 'application/json' ? JSON.stringify(body) : body,
    }),
  });
  if (!response.ok) {
    if (response.status === 401 && requiresSession) window.dispatchEvent(new Event(sessionRejectedEvent));
    const payload = await response.json().catch(() => null);
    const error = new Error(payload?.error || 'Server RADISTES belum bisa dihubungi.');
    error.status = response.status;
    error.details = payload;
    throw error;
  }
  if (response.status === 204 || response.status === 201) return;
  return response.json();
}

export async function readSession(signal) {
  try {
    return await authRequest('/me', { signal });
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

export function signIn(username, password) {
  return authRequest('/auth/login', { method: 'POST', body: { username, password } });
}

export function signOut() {
  return authRequest('/auth/logout', { method: 'POST' });
}

export function readAccountActivity(signal) {
  return authRequest('/me/aktivitas', { signal, requiresSession: true });
}

export function readTeacherAccounts(signal) {
  return authRequest('/akun-guru', { signal, requiresSession: true });
}

export function prepareTeacherAccounts(signal) {
  return authRequest('/akun-guru/siapkan', { method: 'POST', signal, requiresSession: true });
}

export function createTeacherTemporaryPassword(code, signal) {
  return authRequest(`/akun-guru/${encodeURIComponent(code)}/password-sementara`, {
    method: 'POST', requiresSession: true, signal,
  });
}

export function readWaliPeriods(signal) {
  return authRequest('/periode', { signal, requiresSession: true });
}

export function readTeachers(signal) {
  return authRequest('/guru', { signal, requiresSession: true });
}

export function readSubjectCatalogFromServer(signal) {
  return authRequest('/mata-pelajaran', { signal, requiresSession: true });
}

export function saveSubjectCatalogToServer(items, revision, signal) {
  return authRequest('/mata-pelajaran', { method: 'PUT', body: { items, revision }, signal, requiresSession: true });
}

export function readReportSettings(signal) { return authRequest('/pengaturan-raport', { signal, requiresSession: true }); }
export function saveReportSettings(data, revision, signal) { return authRequest('/pengaturan-raport', { method: 'PUT', body: { data, revision }, signal, requiresSession: true }); }
export function readReportWaliSettings(period, signal) { return authRequest(`/pengaturan-raport/wali?periode_id=${encodeURIComponent(period)}`, { signal, requiresSession: true }); }
export function saveReportWaliSettings(classId, period, revision, nipy, signature, signal) { return authRequest(`/rombel/${encodeURIComponent(classId)}/pengaturan-raport?periode_id=${encodeURIComponent(period)}`, { method:'PUT', body:{revision,nipy,signature}, signal, requiresSession:true }); }

export function addTeacher(schoolCode, name, teacherCode = '') {
  return authRequest('/guru', { method: 'POST', body: { kode_kurikulum: schoolCode, nama: name, kode_guru: teacherCode }, requiresSession: true });
}

export function deleteTeacher(id) {
  return authRequest(`/guru/${encodeURIComponent(id)}`, { method: 'DELETE', requiresSession: true });
}

export function readSubjectTeacherAssignments(periodId, signal) {
  return authRequest(`/guru-mapel?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function saveSubjectTeacherAssignments(year, semester, rows, replaceTeacher = '', replaceSubject = '', expectedIds = undefined) {
  return authRequest('/guru-mapel', { method: 'POST', body: { tahun_ajaran: year, semester, rows, ganti_guru: replaceTeacher, ganti_mapel: replaceSubject, penugasan_asal_ids: expectedIds }, requiresSession: true });
}

export function deleteSubjectTeacherAssignment(id) {
  return authRequest(`/guru-mapel/${encodeURIComponent(id)}`, { method: 'DELETE', requiresSession: true });
}

export function readAcademicYears(signal) {
  return authRequest('/tahun-ajaran', { signal, requiresSession: true });
}

export function addAcademicYear(name) {
  return authRequest('/tahun-ajaran', { method: 'POST', body: { nama: name }, requiresSession: true });
}

export function activateAcademicYear(id) {
  return authRequest(`/tahun-ajaran/${encodeURIComponent(id)}/aktif`, { method: 'PUT', requiresSession: true });
}

export function readWaliClasses(periodId, signal) {
  return authRequest(`/rombel?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function readTeachingClasses(periodId, signal) {
  return authRequest(`/rombel-mengajar?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function readLegerLocks(periodId, signal) {
  return authRequest(`/kunci-leger?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function updateLegerLock(classId, periodId, locked) {
  return authRequest(`/rombel/${encodeURIComponent(classId)}/kunci-leger?periode_id=${encodeURIComponent(periodId)}`, { method: 'PUT', body: { terkunci: locked }, requiresSession: true });
}

export function readClassLedger(classId, periodId, signal) {
  return authRequest(`/rombel/${encodeURIComponent(classId)}/leger?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function correctClassLedger(classId, periodId, rows) {
  return authRequest(`/rombel/${encodeURIComponent(classId)}/leger?periode_id=${encodeURIComponent(periodId)}`, { method: 'PUT', body: { nilai: rows }, requiresSession: true });
}

export function saveReportSupport(classId, periodId, studentId, revision, data) {
  return authRequest(`/rombel/${encodeURIComponent(classId)}/pendukung-raport?periode_id=${encodeURIComponent(periodId)}`, { method: 'PUT', body: { siswa_id: studentId, revisi: revision, data }, requiresSession: true });
}

export function readGradeDraft(assignmentId, signal) {
  return authRequest(`/penugasan/${encodeURIComponent(assignmentId)}/draft`, { signal, requiresSession: true });
}

export function saveGradeDraftApi(assignmentId, revision, rows) {
  return authRequest(`/penugasan/${encodeURIComponent(assignmentId)}/draft`, { method: 'PUT', body: { revisi: revision, nilai: rows }, requiresSession: true });
}

export function submitGradeDraft(assignmentId, revision) {
  return authRequest(`/penugasan/${encodeURIComponent(assignmentId)}/setoran`, { method: 'POST', body: { revisi: revision }, requiresSession: true });
}

export function readSubmissionStatuses(periodId, signal) {
  return authRequest(`/setoran?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function readClassStudents(classId, periodId, signal) {
  return authRequest(`/rombel/${encodeURIComponent(classId)}/siswa?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function addStudent(details) {
  return authRequest('/siswa', { method: 'POST', body: details, requiresSession: true });
}

export function importStudents(year, semester, rows) {
  return authRequest('/siswa/impor', { method: 'POST', body: { tahun_ajaran: year, semester, rows }, requiresSession: true });
}

export function editStudent(id, classId, periodId, details) {
  return authRequest(`/siswa/${encodeURIComponent(id)}?rombel_id=${encodeURIComponent(classId)}&periode_id=${encodeURIComponent(periodId)}`, { method: 'PATCH', body: details, requiresSession: true });
}

export function endStudentMembership(id, classId, periodId) {
  return authRequest(`/siswa/${encodeURIComponent(id)}/keanggotaan?rombel_id=${encodeURIComponent(classId)}&periode_id=${encodeURIComponent(periodId)}`, { method: 'DELETE', requiresSession: true });
}

export function readStudentMembershipHistory(periodId, signal) {
  return authRequest(`/siswa/riwayat-keanggotaan?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
}

export function importStudentBiodataApi(periodId, rows) {
  return authRequest(`/siswa/biodata/impor?periode_id=${encodeURIComponent(periodId)}`, { method: 'POST', body: { rows }, requiresSession: true });
}

export function readMasterClasses(year, signal) {
  return authRequest(`/master-kelas?tahun_ajaran=${encodeURIComponent(year)}`, { signal, requiresSession: true });
}

export function addMasterClass(year, code) {
  return authRequest('/master-kelas', { method: 'POST', body: { tahun_ajaran: year, kode: code }, requiresSession: true });
}

export function deleteMasterClass(id) {
  return authRequest(`/master-kelas/${encodeURIComponent(id)}`, { method: 'DELETE', requiresSession: true });
}

export function saveWaliAssignments(periodId, year, semester, rows) {
  return authRequest('/wali/penugasan', {
    method: 'POST', body: { periode_id: periodId, tahun_ajaran: year, semester, rows }, requiresSession: true,
  });
}

export function readSetupStatus(signal) {
  return authRequest('/setup', { signal });
}

export function createSuperuser(details) {
  return authRequest('/setup/superuser', { method: 'POST', body: details });
}

export function updateProfile(details) {
  return authRequest('/me', { method: 'PATCH', body: details, requiresSession: true });
}

export async function updateProfilePhoto(photo) {
  await authRequest('/me/foto', { method: 'PUT', contentType: photo.type, body: photo, requiresSession: true });
  return `/api/v1/me/foto?v=${Date.now()}`;
}

export function removeProfilePhoto() {
  return authRequest('/me/foto', { method: 'DELETE', requiresSession: true });
}

export function updateProfilePassword(current, next) {
  return authRequest('/me/password', {
    method: 'PUT', body: { password_saat_ini: current, password_baru: next }, requiresSession: true,
  });
}

export function readAdminRecovery(signal) {
  return authRequest('/me/recovery', { signal, requiresSession: true });
}

export function updateAdminRecovery(action, body) {
  return authRequest(`/me/recovery/${action}`, { method: 'POST', body, requiresSession: true });
}

export function readRecoveryOptions(signal) {
  return authRequest('/auth/recovery', { signal });
}

export function requestRecoveryEmail(username) {
  return authRequest('/auth/recovery/email', { method: 'POST', body: { username } });
}

export async function resetAdminPassword(body) {
  await authRequest('/auth/recovery/reset', { method: 'POST', body });
  window.dispatchEvent(new Event(sessionRejectedEvent));
}
