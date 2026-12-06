'use client';

import React, { createContext, useCallback, useContext, useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { 
  SCHOOL_INFO, 
  hitungRankingLeger,
  hitungStatistikSiswa,
  roundLegerGrade
} from '@/lib/masterData';
import { readStudentBiodata, storeStudentBiodata, studentBiodataKey, STUDENT_BIODATA_KEY } from '@/lib/studentBiodata';
import { readWaliReportSettings, storeWaliReportSettings, WALI_REPORT_SETTINGS_KEY } from '@/lib/waliReportSettings';
import { activeLegerSubjects, readSubjectCatalog } from '@/lib/subjectCatalog';

import { readSession, readWaliClasses, readWaliPeriods, readMasterClasses, readAcademicYears, readTeachers, readSubjectTeacherAssignments, sessionRejectedEvent, signIn, signOut } from '@/lib/authApi';

function portalAccount(profile, teachers) {
  if (!profile || !['admin', 'walikelas', 'gurumapel'].includes(profile.role)) return null;
  const teacherUsername = profile.kode_guru || profile.username_awal || profile.username;
  const teacher = teachers.find(item => item.kodeGuru === profile.kode_guru && profile.kode_guru)
    || teachers.find(item => item.username === teacherUsername);
  const kelasWali = profile.penugasan_wali?.[0]?.kode || null;
  const badge = {
    admin: 'Administrator',
    walikelas: `Wali Kelas ${kelasWali}`,
    gurumapel: teacher?.mapelNama ? `Guru Mapel (${teacher.mapelNama})` : 'Guru Mapel',
  }[profile.role];
  const sessionDeadline = Number.isFinite(profile.sesi_tersisa_ms) ? performance.now() + profile.sesi_tersisa_ms : null;
  return { ...teacher, ...profile, teacherUsername: teacher?.username || teacherUsername, kelasWali, badge, sessionDeadline, isAdmin: profile.role === 'admin' };
}

const AppContext = createContext(null);
const SCHOOL_SETTINGS_KEY = 'radistes_school_settings';

function parseSchoolSettings(value) {
  const saved = JSON.parse(value);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return SCHOOL_INFO;
  return { ...SCHOOL_INFO, ...saved };
}

export function AppProvider({ children }) {
  const router = useRouter();
  // Pengaturan Sekolah & Raport
  const [schoolSettings, setSchoolSettings] = useState(SCHOOL_INFO);
  const subjectCatalog = schoolSettings.subjectCatalog;
  const allMapel = useMemo(() => activeLegerSubjects(readSubjectCatalog(subjectCatalog)), [subjectCatalog]);
  const [waliReportSettings, setWaliReportSettings] = useState({});
  const [studentBiodata, setStudentBiodata] = useState({});

  // Master kelas berdasarkan tahun ajaran dan penugasan wali.
  const [classesList, setClassesList] = useState([]);
  const [masterClassVersion, setMasterClassVersion] = useState(0);
  const [masterClassError, setMasterClassError] = useState('');

  // Daftar Seluruh Guru di Sekolah (baik wali kelas maupun guru mapel murni)
  const [teachersList, setTeachersList] = useState([]);
  const [teachersLoaded, setTeachersLoaded] = useState(false);
  const [teachersError, setTeachersError] = useState('');
  const [teachersVersion, setTeachersVersion] = useState(0);
  const [submissionRecordsByPeriod, setSubmissionRecordsByPeriod] = useState({});
  const periodKey = `${schoolSettings.tahunAjaran}:${schoolSettings.semester}`;
  const submissionRecords = submissionRecordsByPeriod[periodKey] || {};
  const setSubmissionRecords = update => setSubmissionRecordsByPeriod(previous => ({
    ...previous, [periodKey]: typeof update === 'function' ? update(previous[periodKey] || {}) : update,
  }));
  const [gradeDraftEdits, setGradeDraftEdits] = useState({});

  const recordSubmission = (classId, subjectKey, sent = false) => {
    if (!currentUser || currentUser.role === 'admin') return;
    const key = [currentUser.teacherUsername, classId, subjectKey].join(':');
    const updatedAt = new Date().toISOString();
    setSubmissionRecords(previous => ({
      ...previous,
      [key]: {
        classId, subjectKey, teacher: currentUser.nama, username: currentUser.teacherUsername, sent, updatedAt,
        sentAt: sent ? updatedAt : previous[key]?.sentAt,
      }
    }));
  };

  // User yang sedang Login (Default: null agar wajib login)
  const [currentUser, setCurrentUser] = useState(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [isAuthLoaded, setIsAuthLoaded] = useState(false);
  const [academicYears, setAcademicYears] = useState([]);
  const [academicYearsLoaded, setAcademicYearsLoaded] = useState(false);
  const [academicYearsError, setAcademicYearsError] = useState('');
  const [academicYearsVersion, setAcademicYearsVersion] = useState(0);

  useEffect(() => {
    if (!currentUser || !academicYearsLoaded || !schoolSettings.tahunAjaran) {
      setTeachersList([]); setTeachersLoaded(false); return;
    }
    const controller = new AbortController();
    setTeachersLoaded(false);
    Promise.all([
      currentUser.role === 'admin' ? readTeachers(controller.signal) : Promise.resolve({ guru: currentUser.kode_guru ? [{ id: 0, kode: currentUser.kode_guru, nama: currentUser.nama }] : [] }),
      readWaliPeriods(controller.signal),
    ]).then(async ([result, periods]) => {
      const period = periods.periode.find(item => item.tahun_ajaran === schoolSettings.tahunAjaran && item.semester === String(schoolSettings.semester || '').toUpperCase() && item.jenis === 'STS');
      const assignments = period ? await readSubjectTeacherAssignments(period.id, controller.signal) : { penugasan: [] };
      if (controller.signal.aborted) return;
      const teachers = result.guru.map(item => ({
        id: item.id, username: item.kode, kodeGuru: item.kode, kodeKurikulum: item.kode_kurikulum, nama: item.nama,
        assignments: assignments.penugasan.filter(row => row.kode_guru === item.kode).map(row => ({ id: row.id, classId: row.rombel, subjectKey: row.mapel_kode })),
      }));
      setTeachersList(teachers);
      setCurrentUser(previous => {
        if (!previous || previous.role === 'admin') return previous;
        const matched = teachers.find(item => item.kodeGuru === previous.kode_guru);
        return { ...previous, teacherUsername: previous.kode_guru, assignments: matched?.assignments || [] };
      });
      setTeachersError(''); setTeachersLoaded(true);
    }).catch(error => { if (error.name !== 'AbortError') { setTeachersList([]); setTeachersError(error.message); setTeachersLoaded(true); } });
    return () => controller.abort();
  }, [currentUser?.id, academicYearsLoaded, schoolSettings.tahunAjaran, schoolSettings.semester, teachersVersion]);

  useEffect(() => {
    if (!currentUser) { setAcademicYears([]); setAcademicYearsLoaded(false); return; }
    const controller = new AbortController();
    setAcademicYearsLoaded(false);
    readAcademicYears(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setAcademicYears(result.tahun_ajaran);
      setAcademicYearsError('');
      setSchoolSettings(previous => ({ ...previous, tahunAjaran: result.tahun_ajaran.find(item => item.aktif)?.nama || '' }));
      setAcademicYearsLoaded(true);
    }).catch(error => {
      if (error.name === 'AbortError') return;
      setAcademicYearsError(error.message);
      setAcademicYears([]);
      setSchoolSettings(previous => ({ ...previous, tahunAjaran: '' }));
      setAcademicYearsLoaded(true);
    });
    return () => controller.abort();
  }, [currentUser?.id, academicYearsVersion]);

  // Kelas Aktif yang sedang dibuka
  const [selectedClassId, setSelectedClassId] = useState('');

  useEffect(() => {
    if (!currentUser || !academicYearsLoaded || !schoolSettings.tahunAjaran) { setClassesList([]); return; }
    const controller = new AbortController();
    setClassesList([]);
    setMasterClassError('');
    Promise.all([readMasterClasses(schoolSettings.tahunAjaran, controller.signal), readWaliPeriods(controller.signal)]).then(async ([result, periods]) => {
      if (controller.signal.aborted) return;
      const period = periods.periode.find(item => item.tahun_ajaran === schoolSettings.tahunAjaran && item.semester === String(schoolSettings.semester || '').toUpperCase() && item.jenis === 'STS');
      const assignments = period ? await readWaliClasses(period.id, controller.signal) : { rombel: [] };
      if (controller.signal.aborted) return;
      const classes = result.rombel.map(item => {
        const saved = assignments.rombel.find(row => row.kode === item.kode);
        return { id: item.kode, dbId: item.id, tingkat: item.kode[0], nama: item.kode, wali: saved?.wali || '', telp: saved?.telepon || '', waliKode: saved?.kode_guru || '' };
      });
      setClassesList(classes);
      setSelectedClassId(previous => classes.some(item => item.id === previous) ? previous : (currentUser.kelasWali || classes[0]?.id || ''));
    }).catch(error => { if (error.name !== 'AbortError') setMasterClassError(error.message); });
    return () => controller.abort();
  }, [currentUser?.id, academicYearsLoaded, schoolSettings.tahunAjaran, schoolSettings.semester, masterClassVersion]);

  useEffect(() => {
    if (!currentUser) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') { setMasterClassVersion(value => value + 1); setAcademicYearsVersion(value => value + 1); setTeachersVersion(value => value + 1); }
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [currentUser?.id]);

  // Database Leger per Kelas
  const [legerByYear, setLegerByYear] = useState({});
  const storedLegerByClass = legerByYear[schoolSettings.tahunAjaran] || {};
  const setLegerByClass = useCallback(update => {
    const year = schoolSettings.tahunAjaran;
    setLegerByYear(previous => ({ ...previous, [year]: typeof update === 'function' ? update(previous[year] || {}) : update }));
  }, [schoolSettings.tahunAjaran]);
  const legerByClass = useMemo(() => Object.fromEntries(
    Object.entries(storedLegerByClass).map(([classId, students]) => [
      classId,
      hitungRankingLeger(students.map(student => {
        const { total, avg } = hitungStatistikSiswa(student.grades, allMapel);
        return { ...student, totalNilai: total, rataRata: avg };
      })),
    ])
  ), [storedLegerByClass, allMapel]);

  // Status Kunci Nilai Fix per Kelas
  const [classStatusByPeriod, setClassStatusByPeriod] = useState({});
  const classStatus = classStatusByPeriod[periodKey] || {};
  const setClassStatus = update => setClassStatusByPeriod(previous => ({
    ...previous, [periodKey]: typeof update === 'function' ? update(previous[periodKey] || {}) : update,
  }));

  // Notifikasi Toasts
  const [toasts, setToasts] = useState([]);

  // Notifikasi Setoran Guru Mapel (Inbox)
  const pendingSubmissions = [];

  // Siswa yang sedang di-preview untuk cetak raport
  const [previewStudent, setPreviewStudent] = useState(null);
  const [previewClassId, setPreviewClassId] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Inisialisasi Leger Awal (8A dan 7K)
  useEffect(() => {
    try {
      setSchoolSettings(parseSchoolSettings(localStorage.getItem(SCHOOL_SETTINGS_KEY)));
    } catch (error) {
      console.error(error);
    }
    try {
      setWaliReportSettings(readWaliReportSettings(localStorage));
    } catch (error) {
      console.error(error);
    }
    try {
      setStudentBiodata(readStudentBiodata(localStorage));
    } catch (error) {
      console.error(error);
    }

    const session = new AbortController();
    readSession(session.signal).then(profile => {
      if (session.signal.aborted) return;
      const user = portalAccount(profile, []);
      setCurrentUser(user);
      if (user?.kelasWali) setSelectedClassId(user.kelasWali);
    }).catch(error => {
      if (error.name !== 'AbortError') console.error(error);
    }).finally(() => {
      if (!session.signal.aborted) setIsAuthLoaded(true);
    });
    return () => session.abort();
  }, []);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.storageArea === localStorage && (event.key === SCHOOL_SETTINGS_KEY || event.key === null)) {
        try {
          const saved = parseSchoolSettings(localStorage.getItem(SCHOOL_SETTINGS_KEY));
          setSchoolSettings(previous => ({ ...saved, tahunAjaran: previous.tahunAjaran }));
        } catch (error) {
          console.error(error);
        }
      }
      if (event.storageArea === localStorage && (event.key === WALI_REPORT_SETTINGS_KEY || event.key === null)) {
        try {
          setWaliReportSettings(readWaliReportSettings(localStorage));
        } catch (error) {
          console.error(error);
        }
      }
      if (event.storageArea === localStorage && (event.key === STUDENT_BIODATA_KEY || event.key === null)) {
        try {
          setStudentBiodata(readStudentBiodata(localStorage));
        } catch (error) {
          console.error(error);
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Helper menampilkan Toast
  const showToast = (message, type = 'success') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 3500);
  };

  const clearLocalSession = useCallback(() => {
    setCurrentUser(null);
    setGradeDraftEdits({});
    setIsPreviewOpen(false);
  }, []);

  const sessionAccountId = currentUser?.id;
  const sessionDeadline = currentUser?.sessionDeadline;
  useEffect(() => {
    if (!sessionAccountId) return;

    const controller = new AbortController();
    let checking = false;
    function expireSession() {
      if (controller.signal.aborted) return;
      controller.abort();
      clearLocalSession();
      setSessionExpired(true);
      router.replace('/login');
    }
    async function checkSession() {
      if (checking || controller.signal.aborted) return;
      checking = true;
      try {
        const session = await readSession(controller.signal);
        if (session?.id !== sessionAccountId) expireSession();
      } catch {
        // A network error cannot confirm that the session has been revoked.
      } finally {
        checking = false;
      }
    }
    function checkWhenVisible() {
      if (document.visibilityState === 'visible') checkSession();
    }

    const timer = Number.isFinite(sessionDeadline)
      ? window.setTimeout(expireSession, Math.max(0, sessionDeadline - performance.now()))
      : undefined;
    window.addEventListener(sessionRejectedEvent, checkSession);
    document.addEventListener('visibilitychange', checkWhenVisible);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener(sessionRejectedEvent, checkSession);
      document.removeEventListener('visibilitychange', checkWhenVisible);
    };
  }, [clearLocalSession, router, sessionAccountId, sessionDeadline]);

  const saveSchoolSettings = (settings) => {
    if (currentUser?.role !== 'admin') return false;
    try {
      const updated = { ...settings, tahunAjaran: schoolSettings.tahunAjaran };
      localStorage.setItem(SCHOOL_SETTINGS_KEY, JSON.stringify(updated));
      setSchoolSettings(updated);
      return true;
    } catch (error) {
      console.error(error);
      showToast('Pengaturan gagal disimpan ke browser. Periksa ruang penyimpanan atau coba logo yang lebih kecil.', 'warning');
      return false;
    }
  };

  const saveWaliReportSettings = (settings) => {
    const classInfo = classesList.find(cls => cls.id === currentUser?.kelasWali);
    if (currentUser?.role !== 'walikelas' || !classInfo?.wali) {
      showToast('Pengaturan tanda tangan hanya tersedia untuk wali kelas yang bertugas.', 'warning');
      return false;
    }
    try {
      setWaliReportSettings(storeWaliReportSettings(localStorage, classInfo, settings));
      return true;
    } catch (error) {
      console.error(error);
      showToast('Pengaturan wali kelas gagal disimpan ke browser.', 'warning');
      return false;
    }
  };

  async function loginGuru(username, password) {
    await signIn(username, password);
    const user = portalAccount(await readSession(), teachersList);
    if (!user) throw new Error('Sesi masuk belum tersedia. Coba masuk lagi.');

    if (user.kelasWali) setSelectedClassId(user.kelasWali);
    setCurrentUser(user);
    setSessionExpired(false);
    showToast(`Login berhasil sebagai ${user.badge}.`, 'success');
    if (user.role === 'walikelas') router.replace('/');
  }

  function updateCurrentProfile(id, changes) {
    setCurrentUser(user => user && user.id === id ? { ...user, ...changes } : user);
  }

  async function logout() {
    try {
      await signOut();
      clearLocalSession();
      setSessionExpired(false);
      showToast('Anda telah logout dari sistem RADISTES.', 'info');
    } catch {
      showToast('Logout gagal. Periksa koneksi dan coba lagi.', 'warning');
    }
  }

  // Mendapatkan Wali Kelas Aktif
  const activeClassInfo = classesList.find(k => k.id === selectedClassId);

  // Mendapatkan data leger untuk kelas yang sedang aktif
  const currentLeger = legerByClass[selectedClassId] || [];

  // Update nilai satu mapel untuk satu siswa
  const updateStudentGrade = (nis, mapelKey, newValue) => {
    setLegerByClass(prev => {
      const classData = prev[selectedClassId] ? [...prev[selectedClassId]] : [];
      const updatedList = classData.map(student => {
        if (student.nis === nis) {
          const newGrades = { ...student.grades, [mapelKey]: roundLegerGrade(newValue) };
          return { ...student, grades: newGrades };
        }
        return student;
      });

      return {
        ...prev,
        [selectedClassId]: updatedList
      };
    });
  };

  // Update data pendukung (Pengembangan Diri, Akhlak, Absensi, Catatan)
  const updateStudentMeta = (nis, field, subfield, value) => {
    setLegerByClass(prev => {
      const classData = prev[selectedClassId] ? [...prev[selectedClassId]] : [];
      const updatedList = classData.map(student => {
        if (student.nis === nis) {
          if (subfield) {
            return {
              ...student,
              [field]: {
                ...student[field],
                [subfield]: value
              }
            };
          }
          return {
            ...student,
            [field]: value
          };
        }
        return student;
      });
      return {
        ...prev,
        [selectedClassId]: updatedList
      };
    });
  };

  // Kunci / Buka Leger Kelas
  const toggleLockClass = (classId) => {
    setClassStatus(prev => {
      const current = prev[classId]?.isLocked || false;
      const nextLocked = !current;
      showToast(nextLocked ? `Leger Kelas ${classId} telah DIKUNCI (Fix siap cetak)!` : `Kunci Leger Kelas ${classId} DIBUKA untuk diedit.`, nextLocked ? 'info' : 'warning');
      return {
        ...prev,
        [classId]: {
          ...prev[classId],
          isLocked: nextLocked,
          isReadyToPrint: true
        }
      };
    });
  };

  // Import Nilai dari File Excel DKN ke Leger Kelas
  const importDknScores = (targetClass, targetMapelKey, parsedScores, successMessage) => {
    if (classStatus[targetClass]?.isLocked) {
      showToast('Leger kelas ini terkunci.', 'warning');
      return;
    }
    setLegerByClass(prev => {
      const currentList = prev[targetClass] ? [...prev[targetClass]] : [];

      const updatedList = currentList.map(student => {
        const matched = parsedScores.find(item => {
          if (item.nis) return String(item.nis) === String(student.nis);
          const normA = (item.nama || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
          const normB = (student.nama || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
          return Boolean(normA && normB && normA === normB);
        });

        const score = roundLegerGrade(matched?.score);
        if (score !== '') {
          const newGrades = { ...student.grades, [targetMapelKey]: score };
          return { ...student, grades: newGrades };
        }
        return student;
      });

      return {
        ...prev,
        [targetClass]: updatedList
      };
    });

    showToast(successMessage || `Berhasil mengimpor nilai DKN untuk Kelas ${targetClass}!`, 'success');
    if (successMessage) recordSubmission(targetClass, targetMapelKey, true);
  };

  // Ubah penugasan wali kelas pada data lokal portal
  const updateSingleWaliKelas = (classId, waliName, telp, targetClassId = classId) => {
    const sourceClass = classesList.find(c => c.id === classId);
    const targetClass = classesList.find(c => c.id === targetClassId);
    if (!sourceClass || !targetClass || !waliName.trim()) {
      showToast('Periksa nama wali kelas dan rombel tujuan.', 'warning');
      return false;
    }

    const updatedClasses = classesList.map(c => {
      if (c.id === targetClassId) {
        return { ...c, wali: waliName.trim(), telp: telp?.trim() || sourceClass.telp || '' };
      }
      if (c.id === classId) {
        return { ...c, wali: targetClass.wali || '', telp: targetClass.wali ? targetClass.telp : '' };
      }
      return c;
    });
    setClassesList(updatedClasses);

    showToast(`Penugasan Wali Kelas ${targetClassId} berhasil disimpan.`, 'success');
    return true;
  };

  // Bulk Import Penugasan Wali Kelas dari Excel SK / Pengusulan
  const bulkImportWaliKelas = (newList) => {
    const updatedClasses = classesList.map(cls => {
      const found = newList.find(item => {
        const idA = (item.kelas || item.id || '').toString().trim().toUpperCase();
        const idB = cls.id.toString().trim().toUpperCase();
        return idA === idB;
      });
      if (found) {
        return {
          ...cls,
          wali: found.wali || found.nama || cls.wali,
          telp: found.telp || found.noTelp || found.no_telpon || cls.telp
        };
      }
      return cls;
    });

    setClassesList(updatedClasses);

    showToast('Penugasan wali kelas berhasil diperbarui.', 'success');
  };

  // Modal Raport
  const openRaportModal = (student, classId = selectedClassId) => {
    setPreviewStudent(student);
    setPreviewClassId(classId);
    setIsPreviewOpen(true);
  };

  const closeRaportModal = () => {
    setIsPreviewOpen(false);
  };

  // Hak Akses (Permissions)
  const isSuperAdmin = currentUser?.role === 'admin';
  const isWaliKelas = currentUser?.role === 'walikelas';
  const isGuruMapelOnly = currentUser?.role === 'gurumapel';

  const persistStudentBiodata = (entries) => {
    try {
      setStudentBiodata(storeStudentBiodata(localStorage, entries));
      return true;
    } catch (error) {
      console.error(error);
      showToast('Biodata siswa gagal disimpan ke browser.', 'warning');
      return false;
    }
  };

  const findStudent = (classId, nis) =>
    classesList.some(cls => cls.id === classId) && legerByClass[classId]?.find(student => String(student.nis) === String(nis));

  const saveStudentBiodata = (classId, nis, details) => {
    const canEdit = isSuperAdmin || (isWaliKelas && currentUser.kelasWali === classId);
    const student = canEdit && findStudent(classId, nis);
    if (!student) {
      showToast('Biodata hanya dapat diubah oleh admin atau wali kelas yang bertugas.', 'warning');
      return false;
    }
    return persistStudentBiodata([{ classId, nis: student.nis, details }]);
  };

  const importStudentBiodata = (entries) => {
    if (!isSuperAdmin || !entries.length) return false;
    const seen = new Set();
    const updates = [];
    for (const { classId, nis, details, rowNumber } of entries) {
      const student = findStudent(classId, nis);
      if (!student) {
        showToast(`Baris ${rowNumber}: NIS dan rombel tidak cocok dengan Data Siswa.`, 'warning');
        return false;
      }
      const key = studentBiodataKey(classId, student.nis);
      if (seen.has(key)) {
        showToast(`Baris ${rowNumber}: NIS dan rombel tercatat lebih dari sekali.`, 'warning');
        return false;
      }
      seen.add(key);
      updates.push({ classId, nis: student.nis, details });
    }
    return persistStudentBiodata(updates);
  };

  const changeReportStudent = (classId, nis, details) => {
    if (classStatus[classId]?.isLocked || !(isSuperAdmin || (isWaliKelas && currentUser.kelasWali === classId))) return;
    setLegerByClass(previous => {
      const students = previous[classId] || [];
      const updated = details
        ? students.map(student => student.nis === nis ? { ...student, ...details } : student)
        : students.filter(student => student.nis !== nis);
      return { ...previous, [classId]: updated };
    });
  };

  return (
    <AppContext.Provider
      value={{
        schoolSettings,
        academicYears,
        academicYearsLoaded,
        academicYearsError,
        refreshAcademicYears: () => setAcademicYearsVersion(value => value + 1),
        saveSchoolSettings,
        waliReportSettings,
        saveWaliReportSettings,
        currentUser,
        sessionExpired,
        updateCurrentProfile,
        isAuthLoaded,
        teachersList,
        teachersLoaded,
        teachersError,
        refreshTeachers: () => setTeachersVersion(value => value + 1),
        submissionRecords,
        gradeDraftEdits,
        setGradeDraftEdits,
        recordSubmission,
        loginGuru,
        logout,
        isSuperAdmin,
        isWaliKelas,
        isGuruMapelOnly,
        selectedClassId,
        setSelectedClassId,
        activeClassInfo,
        allClasses: classesList,
        masterClassError,
        refreshMasterClasses: () => setMasterClassVersion(value => value + 1),
        setClassesList,
        updateSingleWaliKelas,
        bulkImportWaliKelas,
        allMapel,
        currentLeger,
        legerByClass,
        studentBiodata,
        saveStudentBiodata,
        importStudentBiodata,
        updateStudentGrade,
        updateStudentMeta,
        classStatus,
        toggleLockClass,
        importDknScores,
        pendingSubmissions,
        previewStudent,
        previewClassId,
        changeReportStudent,
        setPreviewStudent,
        isPreviewOpen,
        openRaportModal,
        closeRaportModal,
        toasts,
        showToast
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
