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

export function readWaliClasses(periodId, signal) {
  return authRequest(`/rombel?periode_id=${encodeURIComponent(periodId)}`, { signal, requiresSession: true });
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
