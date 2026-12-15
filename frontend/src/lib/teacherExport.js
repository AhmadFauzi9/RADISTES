import { teacherAccountByName, teacherAccountForAssignment } from './teacherAccounts.js';

export function exportTeacherCredentials(account) {
  if (!account) return ['', 'Belum ada akun aktif'];
  return [account.username || '', account.password || 'Tidak tersedia (reset sandi)'];
}

export function waliExportRows(classes, accounts) {
  return [
    ['KELAS', 'WALI KELAS', 'NO TELPON', 'USERNAME', 'PASSWORD'],
    ...classes.map(item => {
      const account = item.waliKode
        ? accounts.find(account => account.kode === item.waliKode)
        : teacherAccountByName(accounts, item.wali);
      return [item.nama, item.wali, item.telp, ...(item.wali ? exportTeacherCredentials(account) : ['', ''])];
    }),
  ];
}

export function mapelExportRows(teachers, accounts, allTeachers, subjects, includeCredentials = true) {
  return [
    ['Kode Guru', 'Nama Guru', 'Penugasan', ...(includeCredentials ? ['Username', 'Password'] : [])],
    ...teachers.map(teacher => [
      teacher.kodeKurikulum || '',
      teacher.nama,
      (teacher.assignments || []).map(item => `${item.classId} - ${subjects.find(subject => subject.key === item.subjectKey)?.name || item.subjectKey}`).join(', '),
      ...(includeCredentials ? exportTeacherCredentials(teacherAccountForAssignment(teacher, accounts, allTeachers)) : []),
    ]),
  ];
}
