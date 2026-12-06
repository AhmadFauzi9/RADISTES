export function normalizeTeacherName(name) {
  return String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Only remove a recognized degree suffix; keep the full name otherwise.
export function teacherNameIdentity(name) {
  const normalized = normalizeTeacherName(name);
  const comma = normalized.indexOf(',');
  if (comma < 0) return normalized;
  const suffix = normalized.slice(comma + 1).trim();
  const degree = /^(?:s\.?\s*pd|m\.?\s*pd|s\.?\s*ag|m\.?\s*ag|s\.?\s*kom|s\.?\s*si|s\.?\s*sos|s\.?\s*e|m\.?\s*si|gr)(?:[.\s,]|$)/i;
  return degree.test(suffix) ? normalized.slice(0, comma).trim() : normalized;
}

export function teacherAccountsByIdentity(accounts, name) {
  const identity = teacherNameIdentity(name);
  return identity ? accounts.filter(account => teacherNameIdentity(account.nama_guru) === identity) : [];
}

export function teacherAccountByName(accounts, name) {
  const normalizedName = normalizeTeacherName(name);
  if (!normalizedName) return undefined;
  const matches = accounts.filter(account => normalizeTeacherName(account.nama_guru) === normalizedName);
  return matches.length === 1 ? matches[0] : undefined;
}

export function teacherAccountForAssignment(teacher, accounts, teachers) {
  if (teacher.kodeGuru) return accounts.find(account => account.kode === teacher.kodeGuru);
  const sameCode = accounts.find(account => account.kode === teacher.username);
  if (sameCode) return teacherNameIdentity(sameCode.nama_guru) === teacherNameIdentity(teacher.nama) ? sameCode : undefined;
  const name = teacherNameIdentity(teacher.nama);
  if (!name || teachers.filter(item => !item.isAdmin && teacherNameIdentity(item.nama) === name).length !== 1) return undefined;
  const matches = teacherAccountsByIdentity(accounts, teacher.nama);
  return matches.length === 1 ? matches[0] : undefined;
}

export function teacherUsernameLabel(account, status) {
  if (account) return account.username;
  if (status === 'loading') return 'Memuat…';
  if (status === 'error') return 'Gagal dimuat';
  return '—';
}
