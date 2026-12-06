export function teacherAccountByName(accounts, name) {
  const normalizedName = name?.trim().replace(/\s+/g, ' ').toLowerCase();
  if (!normalizedName) return undefined;
  const matches = accounts.filter(account => account.nama_guru.trim().replace(/\s+/g, ' ').toLowerCase() === normalizedName);
  return matches.length === 1 ? matches[0] : undefined;
}

export function teacherUsernameLabel(account, status) {
  if (account) return account.username;
  if (status === 'loading') return 'Memuat…';
  if (status === 'error') return 'Gagal dimuat';
  return '—';
}
