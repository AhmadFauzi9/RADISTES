'use client';

import React, { createContext, useCallback, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { 
  SCHOOL_INFO, 
  hitungRankingLeger,
  hitungStatistikSiswa,
  roundLegerGrade
} from '@/lib/masterData';
import { readStudentBiodata, storeStudentBiodata, studentBiodataKey, STUDENT_BIODATA_KEY } from '@/lib/studentBiodata';
import { readWaliReportSettings } from '@/lib/waliReportSettings';
import { activeLegerSubjects, readSubjectCatalog, isSubjectActive } from '@/lib/subjectCatalog';
import { mergeStudentRosters } from '@/lib/studentRoster';
import { waitForPendingClassWrites } from '@/lib/pendingClassWrites';
import { submittedAssignments } from '@/lib/submissionNotices';
import { isUncertainOutcome } from '@/lib/uncertainOutcome';

import { readSession, readWaliClasses, readWaliPeriods, readMasterClasses, readAcademicYears, readTeachers, readSubjectTeacherAssignments, readTeachingClasses, readClassStudents, editStudent, endStudentMembership, readLegerLocks, updateLegerLock, readClassLedger, correctClassLedger, saveReportSupport, readSubmissionStatuses, readSubjectCatalogFromServer, saveSubjectCatalogToServer, readReportSettings, saveReportSettings, readReportWaliSettings, saveReportWaliSettings, sessionRejectedEvent, signIn, signOut } from '@/lib/authApi';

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
const REPORT_FIELDS = ['yayasan','namaMadrasah','nsm','npsn','alamatKop','alamatLengkap','judulRaport','semester','ujian','tglRaport','titimangsa','kepalaMadrasah','nipKepala','nipyKepala','deadlineSetor','logoKop','ttdKepala'];
const reportPayload = settings => Object.fromEntries(REPORT_FIELDS.map(key => [key, String(settings[key] ?? '')]));

function parseSchoolSettings(value) {
  const saved = JSON.parse(value);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return SCHOOL_INFO;
  return { ...SCHOOL_INFO, ...saved };
}

export function AppProvider({ children }) {
  const router = useRouter();
  // Pengaturan Sekolah & Raport
  const [schoolSettings, setSchoolSettings] = useState(SCHOOL_INFO);
  const [subjectCatalog, setSubjectCatalog] = useState([]);
  const [subjectCatalogReady, setSubjectCatalogReady] = useState(false);
  const [subjectCatalogError, setSubjectCatalogError] = useState('');
  const [subjectCatalogSaving, setSubjectCatalogSaving] = useState(false);
  const [subjectCatalogUncertain, setSubjectCatalogUncertain] = useState(false);
  const subjectRevision = useRef(0);
  const subjectSaving = useRef(false);
  const allMapel = useMemo(() => activeLegerSubjects(readSubjectCatalog(subjectCatalog)), [subjectCatalog]);
  const [waliReportSettings, setWaliReportSettings] = useState({});
  const [waliUncertainScopes, setWaliUncertainScopes] = useState({});
  const waliUncertainRef = useRef(new Set());
  const [reportSettingsReady, setReportSettingsReady] = useState(false);
  const reportRevision = useRef(0);
  const waliRevisions = useRef({});
  const [studentBiodata, setStudentBiodata] = useState({});

  // Master kelas berdasarkan tahun ajaran dan penugasan wali.
  const [classesList, setClassesList] = useState([]);
  const [masterClassVersion, setMasterClassVersion] = useState(0);
  const [masterClassError, setMasterClassError] = useState('');
  const [masterClassesLoaded, setMasterClassesLoaded] = useState(false);

  // Daftar Seluruh Guru di Sekolah (baik wali kelas maupun guru mapel murni)
  const [teachersList, setTeachersList] = useState([]);
  const [teachersLoaded, setTeachersLoaded] = useState(false);
  const [teachersError, setTeachersError] = useState('');
  const [teachersVersion, setTeachersVersion] = useState(0);
  const [rosterVersion, setRosterVersion] = useState(0);
  const [rosterAccess, setRosterAccess] = useState(null);
  const [rosterError, setRosterError] = useState('');
  const [submissionRecordsByPeriod, setSubmissionRecordsByPeriod] = useState({});
  const [submittedRows, setSubmittedRows] = useState([]);
  const [submissionNoticeError, setSubmissionNoticeError] = useState('');
  const [submissionNoticeLoading, setSubmissionNoticeLoading] = useState(false);
  const noticeRequest = useRef(0);
  const noticeScope = useRef('');
  const submissionRecordsFromRows = rows => Object.fromEntries(rows.map(item => [[item.kode_guru,item.rombel,item.mapel_kode].join(':'), { sent: item.revisi_terkirim !== null && item.revisi === item.revisi_terkirim, sentAt: item.revisi_terkirim !== null ? true : null }]));
  const periodKey = `${schoolSettings.tahunAjaran}:${schoolSettings.semester}`;
  const submissionRecords = submissionRecordsByPeriod[periodKey] || {};
  const setSubmissionRecords = update => setSubmissionRecordsByPeriod(previous => ({
    ...previous, [periodKey]: typeof update === 'function' ? update(previous[periodKey] || {}) : update,
  }));
  const [gradeDraftEdits, setGradeDraftEdits] = useState({});
  const supportPending = useRef(new Map());
  const supportVersions = useRef(new Map());
  const supportQueues = useRef(new Map());
  const gradeQueues = useRef(new Map());
  const gradeRevisions = useRef(new Map());
  const failedGradeWrites = useRef(new Map());
  const sessionGeneration = useRef(0);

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
  const waliSettingsScope = useRef('');
  waliSettingsScope.current = `${currentUser?.id || ''}:${schoolSettings.tahunAjaran}:${schoolSettings.semester}:${rosterAccess?.periodId || ''}:${currentUser?.kelasWali || ''}`;
  noticeScope.current = `${currentUser?.id || ''}:${rosterAccess?.periodId || ''}`;

  useEffect(() => {
    noticeRequest.current += 1;
    setSubmittedRows([]); setSubmissionNoticeError(''); setSubmissionNoticeLoading(false);
  }, [currentUser?.id, schoolSettings.tahunAjaran, schoolSettings.semester]);

  useEffect(() => {
    setReportSettingsReady(false);
    if (!currentUser) return;
    const controller = new AbortController();
    (async () => {
      let result = await readReportSettings(controller.signal);
      if (!result.data && currentUser.role === 'admin') {
        const local = parseSchoolSettings(localStorage.getItem(SCHOOL_SETTINGS_KEY));
        try { await saveReportSettings(reportPayload(local), result.revision, controller.signal); }
        catch (error) { if (error.status !== 422) throw error; const fresh = await readReportSettings(controller.signal); if (!fresh.data) throw error; }
        result = await readReportSettings(controller.signal);
      }
      if (!result.data) throw new Error('Pengaturan raport belum disiapkan oleh Admin.');
      if (!controller.signal.aborted) { reportRevision.current = result.revision; setSchoolSettings(previous => ({ ...previous, ...result.data })); setReportSettingsReady(true); }
    })().catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') showToast(error.message, 'warning'); });
    return () => controller.abort();
  }, [currentUser?.id]);

  useEffect(() => {
    setWaliReportSettings({}); waliRevisions.current = {};
    if (!currentUser || !rosterAccess?.periodId) return;
    const controller = new AbortController();
    (async () => {
      const data = await readReportWaliSettings(rosterAccess.periodId, controller.signal);
      if (currentUser.role === 'walikelas') {
        const item = data.wali.find(row => row.rombel === currentUser.kelasWali);
        const old = readWaliReportSettings(localStorage)[item?.rombel];
        if (item?.legacy_safe && item.revision === 0 && old?.owner === item.owner.trim().toLowerCase() && (old.nipy || old.signature)) {
          try { item.revision = (await saveReportWaliSettings(item.rombel_id, rosterAccess.periodId, 0, old.nipy || '', old.signature || '', controller.signal)).revision; item.nipy = old.nipy || ''; item.signature = old.signature || ''; }
          catch (error) { if (error.status !== 422) throw error; const fresh = await readReportWaliSettings(rosterAccess.periodId, controller.signal); const match = fresh.wali.find(row => row.rombel_id === item.rombel_id); if (!match?.revision) throw error; Object.assign(item, match); }
        }
      }
      if (!controller.signal.aborted) { waliRevisions.current = Object.fromEntries(data.wali.map(item => [item.rombel, item.revision])); setWaliReportSettings(Object.fromEntries(data.wali.map(item => [item.rombel, { owner: item.owner.trim().toLowerCase(), nipy: item.nipy, signature: item.signature }]))); }
    })().catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') showToast(error.message, 'warning'); });
    return () => controller.abort();
  }, [currentUser?.id, currentUser?.role, currentUser?.kelasWali, rosterAccess?.periodId, rosterVersion]);

  useEffect(() => {
    setSubjectCatalogReady(false);
    setSubjectCatalogError('');
    setSubjectCatalogUncertain(false);
    setSubjectCatalog([]);
    if (!currentUser) return;
    const controller = new AbortController();
    (async () => {
      let data = await readSubjectCatalogFromServer(controller.signal);
      if (!data.initialized && currentUser.role === 'admin') {
        const local = parseSchoolSettings(localStorage.getItem(SCHOOL_SETTINGS_KEY));
        const items = readSubjectCatalog(local.subjectCatalog).map(item => ({ ...item, active: isSubjectActive(item), parentId: item.parentId || '' }));
        try { await saveSubjectCatalogToServer(items, data.revision, controller.signal); }
        catch (error) {
          if (error.status !== 422) throw error;
          const current = await readSubjectCatalogFromServer(controller.signal);
          if (!current.initialized) throw error;
        }
        data = await readSubjectCatalogFromServer(controller.signal);
      }
      if (!data.initialized) throw new Error('Master mata pelajaran belum disiapkan oleh Admin.');
      if (!controller.signal.aborted) { subjectRevision.current = data.revision; setSubjectCatalog(data.items); setSubjectCatalogReady(true); }
    })().catch(error => { if (error.name !== 'AbortError' && !controller.signal.aborted) { setSubjectCatalogError(error.message || 'Master mata pelajaran gagal dimuat.'); showToast(error.message, 'warning'); } });
    return () => controller.abort();
  }, [currentUser?.id]);

  const saveSubjectCatalog = async items => {
    if (currentUser?.role !== 'admin' || !subjectCatalogReady || subjectCatalogUncertain) return false;
    if (subjectSaving.current) { showToast('Tunggu penyimpanan mata pelajaran selesai.', 'warning'); return false; }
    subjectSaving.current = true;
    setSubjectCatalogSaving(true);
    const previous = subjectCatalog;
    const generation = sessionGeneration.current;
    try {
      const normalized = readSubjectCatalog(items).map(item => ({ ...item, active: isSubjectActive(item), parentId: item.parentId || '' }));
      setSubjectCatalog(normalized);
      const result = await saveSubjectCatalogToServer(normalized, subjectRevision.current);
      if (generation !== sessionGeneration.current) return false;
      subjectRevision.current = result.revision; setSubjectCatalog(normalized); return true;
    } catch (error) {
      if (generation !== sessionGeneration.current) return false;
      setSubjectCatalog(previous);
      if (!error.status || error.status === 408 || error.status >= 500) {
        setSubjectCatalogUncertain(true);
        showToast('Hasil penyimpanan mata pelajaran belum pasti. Muat ulang dan periksa katalog.', 'warning');
      } else showToast(error.message, 'warning');
      return false;
    }
    finally { subjectSaving.current = false; setSubjectCatalogSaving(false); }
  };
  const [sessionExpired, setSessionExpired] = useState(false);
  const [isAuthLoaded, setIsAuthLoaded] = useState(false);
  const [academicYears, setAcademicYears] = useState([]);
  const [academicYearsLoaded, setAcademicYearsLoaded] = useState(false);
  const [academicYearsError, setAcademicYearsError] = useState('');
  const [academicYearsVersion, setAcademicYearsVersion] = useState(0);

  useEffect(() => {
    if (!currentUser || !reportSettingsReady || !academicYearsLoaded || !schoolSettings.tahunAjaran) {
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
    }).catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') { setTeachersList([]); setTeachersError(error.message); setTeachersLoaded(true); } });
    return () => controller.abort();
  }, [currentUser?.id, reportSettingsReady, academicYearsLoaded, schoolSettings.tahunAjaran, schoolSettings.semester, teachersVersion]);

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
      if (controller.signal.aborted || error.name === 'AbortError') return;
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
    setMasterClassesLoaded(false);
    if (!currentUser || !reportSettingsReady || !academicYearsLoaded || !schoolSettings.tahunAjaran) { setClassesList([]); setMasterClassError(''); return; }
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
      setMasterClassesLoaded(true);
      if (currentUser.role === 'walikelas') {
        const activeWaliClass = assignments.rombel[0]?.kode || null;
        setCurrentUser(previous => previous?.id === currentUser.id ? { ...previous, kelasWali: activeWaliClass, badge: activeWaliClass ? `Wali Kelas ${activeWaliClass}` : 'Tidak ada penugasan wali pada periode ini' } : previous);
        setSelectedClassId(activeWaliClass || '');
      } else {
        setSelectedClassId(previous => classes.some(item => item.id === previous) ? previous : (classes[0]?.id || ''));
      }
    }).catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') { setMasterClassError(error.message); setMasterClassesLoaded(true); } });
    return () => controller.abort();
  }, [currentUser?.id, reportSettingsReady, academicYearsLoaded, schoolSettings.tahunAjaran, schoolSettings.semester, masterClassVersion]);

  useEffect(() => {
    if (!currentUser) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') { setMasterClassVersion(value => value + 1); setAcademicYearsVersion(value => value + 1); setTeachersVersion(value => value + 1); setRosterVersion(value => value + 1); }
    };
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, [currentUser?.id]);

  // Database Leger per Kelas
  const [legerByYear, setLegerByYear] = useState({});
  const storedLegerByClass = legerByYear[periodKey] || {};
  const setLegerByClass = useCallback(update => {
    setLegerByYear(previous => ({ ...previous, [periodKey]: typeof update === 'function' ? update(previous[periodKey] || {}) : update }));
  }, [periodKey]);

  useEffect(() => {
    setRosterError('');
    if (!currentUser || !reportSettingsReady || !academicYearsLoaded || !schoolSettings.tahunAjaran) return;
    const controller = new AbortController();
    const noticeTicket = ++noticeRequest.current;
    setRosterAccess(null);
    setSubmissionNoticeLoading(true);
    setSubmissionNoticeError('');
    (async () => {
      const periods = await readWaliPeriods(controller.signal);
      const period = periods.periode.find(item => item.tahun_ajaran === schoolSettings.tahunAjaran && item.semester === String(schoolSettings.semester || '').toUpperCase() && item.jenis === 'STS');
      if (!period) { if (!controller.signal.aborted) { setLegerByClass({}); if (noticeTicket === noticeRequest.current) { setSubmittedRows([]); setSubmissionNoticeError(''); setSubmissionNoticeLoading(false); } } return; }
      const waliClasses = await readWaliClasses(period.id, controller.signal);
      const teachingClasses = currentUser.role !== 'admin' ? await readTeachingClasses(period.id, controller.signal) : { rombel: [] };
      const classes = [...new Map([...waliClasses.rombel, ...teachingClasses.rombel].map(item => [item.id, item])).values()];
      const [lists, locks, ledgers, statusResult] = await Promise.all([Promise.all(classes.map(item => readClassStudents(item.id, period.id, controller.signal))), readLegerLocks(period.id, controller.signal), Promise.all(classes.map(item => readClassLedger(item.id, period.id, controller.signal))), readSubmissionStatuses(period.id, controller.signal).then(data => ({ data })).catch(error => ({ error }))]);
      if (controller.signal.aborted) return;
      lists.forEach((list, index) => ledgers[index].nilai.forEach(item => {
        const key = `${period.id}:${list.rombel_id}:${item.siswa_id}:${item.mapel_kode}`;
        if (!gradeQueues.current.has(key)) gradeRevisions.current.set(key, item.revisi);
      }));
      lists.forEach((list,index) => list.siswa.forEach(student => { const key = `${period.id}:${list.rombel_id}:${student.id}`; const revision = ledgers[index].pendukung.find(item => item.siswa_id === student.id)?.revisi ?? 0; if (!supportPending.current.has(key) && revision >= (supportVersions.current.get(key) ?? 0)) supportVersions.current.set(key, revision); }));
      setRosterAccess({ periodId: period.id, classes: Object.fromEntries(classes.map(item => [item.kode, item.id])) });
      setClassStatus(previous => Object.fromEntries(classes.map(item => [item.kode, { ...previous[item.kode], isLocked: Boolean(locks.kunci.find(lock => lock.rombel_id === item.id)?.terkunci) }])));
      setLegerByClass(previous => {
        const merged = mergeStudentRosters(lists, previous, ledgers);
        lists.forEach((list,index) => { merged[list.kode_rombel] = merged[list.kode_rombel].map(student => {
          const key = `${period.id}:${list.rombel_id}:${student.id}`;
          const pending = supportPending.current.get(key);
          if (pending) return { ...student, ...pending };
          const revision = ledgers[index].pendukung.find(item => item.siswa_id === student.id)?.revisi ?? 0;
          const prior = previous[list.kode_rombel]?.find(item => item.id === student.id);
          if (prior && revision < (supportVersions.current.get(key) ?? 0)) return { ...student, pengembanganDiri: prior.pengembanganDiri, akhlak: prior.akhlak, absensi: prior.absensi, catatanWali: prior.catatanWali };
          return student;
        }); });
        return merged;
      });
      if (noticeTicket === noticeRequest.current) {
        const rows = statusResult.data?.setoran || [];
        setSubmissionRecords(submissionRecordsFromRows(rows));
        setSubmittedRows(rows);
        setSubmissionNoticeError(statusResult.error ? 'Status setoran belum dapat dimuat.' : '');
        setSubmissionNoticeLoading(false);
      }
    })().catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') { setLegerByClass({}); setRosterError(error.message || 'Terjadi kesalahan saat memuat data.'); if (noticeTicket === noticeRequest.current) { setSubmittedRows([]); setSubmissionNoticeError('Status setoran belum dapat dimuat.'); setSubmissionNoticeLoading(false); } showToast(`Daftar siswa gagal dimuat: ${error.message}`, 'warning'); } });
    return () => controller.abort();
  }, [currentUser?.id, reportSettingsReady, academicYearsLoaded, schoolSettings.tahunAjaran, schoolSettings.semester, rosterVersion, setLegerByClass]);
  const legerByClass = useMemo(() => Object.fromEntries(
    Object.entries(storedLegerByClass).map(([classId, students]) => [
      classId,
      hitungRankingLeger(students.map(student => {
        const { total, avg, countFilled } = hitungStatistikSiswa(student.grades, allMapel);
        return { ...student, totalNilai: total, rataRata: avg, countFilled };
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
  const pendingSubmissions = currentUser?.role === 'admin' || currentUser?.role === 'walikelas' ? submittedAssignments(submittedRows, allMapel) : [];
  const refreshSubmissionNotices = async () => {
    if (!rosterAccess?.periodId || !['admin', 'walikelas'].includes(currentUser?.role)) return;
    const scope = noticeScope.current, request = ++noticeRequest.current;
    setSubmissionNoticeLoading(true);
    try {
      const result = await readSubmissionStatuses(rosterAccess.periodId);
      if (scope === noticeScope.current && request === noticeRequest.current) { setSubmittedRows(result.setoran); setSubmissionRecords(submissionRecordsFromRows(result.setoran)); setSubmissionNoticeError(''); }
    } catch (error) {
      if (scope === noticeScope.current && request === noticeRequest.current) setSubmissionNoticeError(error.message || 'Setoran belum dapat dimuat.');
    } finally { if (scope === noticeScope.current && request === noticeRequest.current) setSubmissionNoticeLoading(false); }
  };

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
    noticeRequest.current += 1; setSubmittedRows([]); setSubmissionNoticeError(''); setSubmissionNoticeLoading(false);
    setLegerByYear({});
    setRosterAccess(null);
    setRosterError('');
    setClassStatusByPeriod({});
    sessionGeneration.current += 1;
    supportPending.current.clear(); supportVersions.current.clear(); supportQueues.current.clear(); gradeQueues.current.clear(); gradeRevisions.current.clear(); failedGradeWrites.current.clear();
    setGradeDraftEdits({});
    waliUncertainRef.current.clear(); setWaliUncertainScopes({});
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

  const saveSchoolSettings = async (settings) => {
    if (currentUser?.role !== 'admin' || !reportSettingsReady) return false;
    const generation = sessionGeneration.current;
    try {
      const updated = { ...settings, tahunAjaran: schoolSettings.tahunAjaran };
      const saved = await saveReportSettings(reportPayload(updated), reportRevision.current);
      if (generation !== sessionGeneration.current) return false;
      if (!Number.isSafeInteger(saved?.revision) || saved.revision < 0) throw new Error('Respons revisi pengaturan tidak lengkap.');
      reportRevision.current = saved.revision;
      // Tahun aktif berasal dari master dan dapat berubah saat PUT pengaturan berjalan.
      setSchoolSettings(previous => ({ ...updated, tahunAjaran: previous.tahunAjaran }));
      return true;
    } catch (error) {
      if (generation !== sessionGeneration.current) return false;
      console.error(error);
      if (isUncertainOutcome(error)) return 'uncertain';
      showToast(error.message || 'Pengaturan gagal disimpan ke server.', 'warning');
      return false;
    }
  };

  const saveWaliReportSettings = async (settings) => {
    const classInfo = classesList.find(cls => cls.id === currentUser?.kelasWali);
    const classId = rosterAccess?.classes[currentUser?.kelasWali];
    if (currentUser?.role !== 'walikelas' || !classInfo?.wali || !classId || !rosterAccess?.periodId) {
      showToast('Pengaturan tanda tangan hanya tersedia untuk wali kelas yang bertugas.', 'warning');
      return false;
    }
    const generation = sessionGeneration.current;
    const scope = waliSettingsScope.current;
    if (waliUncertainRef.current.has(scope)) return 'uncertain';
    try {
      const saved = await saveReportWaliSettings(classId, rosterAccess.periodId, waliRevisions.current[classInfo.id] ?? 0, settings.nipy.trim(), settings.signature || '');
      if (generation !== sessionGeneration.current) return false;
      if (!Number.isSafeInteger(saved?.revision) || saved.revision < 0) throw new Error('Respons revisi pengaturan wali tidak lengkap.');
      if (scope !== waliSettingsScope.current) return false;
      waliRevisions.current[classInfo.id] = saved.revision;
      setWaliReportSettings(previous => ({ ...previous, [classInfo.id]: { owner: classInfo.wali.trim().toLowerCase(), nipy: settings.nipy.trim(), signature: settings.signature || '' } }));
      return true;
    } catch (error) {
      if (generation !== sessionGeneration.current) return false;
      console.error(error);
      if (isUncertainOutcome(error)) {
        waliUncertainRef.current.add(scope);
        setWaliUncertainScopes(previous => ({ ...previous, [scope]: true }));
        return scope === waliSettingsScope.current ? 'uncertain' : false;
      }
      if (scope !== waliSettingsScope.current) return false;
      showToast(error.message || 'Pengaturan wali kelas gagal disimpan ke server.', 'warning');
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
  const updateStudentGrade = async (nis, mapelKey, newValue) => {
    const student = currentLeger.find(item => item.nis === nis);
    const classId = rosterAccess?.classes[selectedClassId];
    if (!student || !classId) { showToast('Siswa atau rombel belum tersedia di server.', 'warning'); return; }
    const normalized = roundLegerGrade(newValue);
    const key = `${rosterAccess.periodId}:${classId}:${student.id}:${mapelKey}`;
    const generation = sessionGeneration.current;
    if (!gradeQueues.current.has(key)) gradeRevisions.current.set(key, student.gradeRevisions?.[mapelKey] ?? 0);
    const prior = gradeQueues.current.get(key) || Promise.resolve(true);
    const next = prior.then(async ok => {
      if (!ok || generation !== sessionGeneration.current) return false;
      const revision = gradeRevisions.current.get(key) ?? 0;
      await correctClassLedger(classId, rosterAccess.periodId, [{ siswa_id: student.id, mapel_kode: mapelKey, nilai: normalized === '' ? null : normalized, revisi: revision }]);
      if (generation !== sessionGeneration.current) return false;
      gradeRevisions.current.set(key, revision + 1);
      failedGradeWrites.current.delete(key);
      setLegerByClass(prev => ({ ...prev, [selectedClassId]: (prev[selectedClassId] || []).map(item => item.id === student.id ? { ...item, grades: { ...item.grades, [mapelKey]: normalized }, gradeRevisions: { ...item.gradeRevisions, [mapelKey]: revision + 1 } } : item) }));
      return true;
    }).catch(error => { if (generation !== sessionGeneration.current) return false; failedGradeWrites.current.set(key, error.message); showToast(error.message, 'warning'); setRosterVersion(value => value + 1); return false; });
    gradeQueues.current.set(key, next);
    await next;
    if (gradeQueues.current.get(key) === next) gradeQueues.current.delete(key);
  };

  // Update data pendukung (Pengembangan Diri, Akhlak, Absensi, Catatan)
  const updateStudentMeta = (nis, field, subfield, value) => {
    const student = currentLeger.find(item => item.nis === nis);
    const classId = rosterAccess?.classes[selectedClassId];
    if (!student || !classId) { showToast('Siswa atau rombel belum tersedia di server.', 'warning'); return; }
    const key = `${rosterAccess.periodId}:${classId}:${student.id}`;
    const initial = supportPending.current.get(key) || { pengembanganDiri: student.pengembanganDiri, akhlak: student.akhlak, absensi: student.absensi, catatanWali: student.catatanWali };
    const snapshot = subfield ? { ...initial, [field]: { ...initial[field], [subfield]: value } } : { ...initial, [field]: value };
    supportPending.current.set(key, snapshot);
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
    const generation = sessionGeneration.current;
    const prior = supportQueues.current.get(key) || Promise.resolve();
    const next = prior.catch(() => {}).then(async () => { if (generation !== sessionGeneration.current) return; const saved = await saveReportSupport(classId, rosterAccess.periodId, student.id, supportVersions.current.get(key) ?? 0, snapshot); if (generation === sessionGeneration.current) supportVersions.current.set(key, saved.revisi); }).then(() => { if (generation !== sessionGeneration.current) return; failedGradeWrites.current.delete(key); if (supportPending.current.get(key) === snapshot) supportPending.current.delete(key); }).catch(error => { if (generation !== sessionGeneration.current) return; failedGradeWrites.current.set(key, error.message); showToast(`Data pendukung belum tersimpan: ${error.message} Catat isian sebelum memuat ulang halaman.`, 'warning'); });
    supportQueues.current.set(key, next);
  };

  // Kunci / Buka Leger Kelas
  const flushGradeChanges = async classId => {
    const classIdDb = rosterAccess?.classes[classId];
    if (!classIdDb) { showToast('Rombel atau periode belum tersedia di server.', 'warning'); return false; }
    const prefix = `${rosterAccess.periodId}:${classIdDb}:`;
    await waitForPendingClassWrites([supportQueues.current, gradeQueues.current], prefix);
    if ([...failedGradeWrites.current.keys()].some(key => key.startsWith(prefix))) { showToast('Ada perubahan yang gagal disimpan. Periksa pesan kesalahan; catat isian sebelum memuat ulang.', 'warning'); return false; }
    return true;
  };

  const toggleLockClass = async (classId) => {
    const classIdDb = rosterAccess?.classes[classId];
    if (!classIdDb) { showToast('Rombel atau periode belum tersedia di server.', 'warning'); return; }
    const nextLocked = !classStatus[classId]?.isLocked;
    const generation = sessionGeneration.current;
    try {
      if (!await flushGradeChanges(classId)) return;
      if (generation !== sessionGeneration.current) return;
      await updateLegerLock(classIdDb, rosterAccess.periodId, nextLocked);
      if (generation !== sessionGeneration.current) return;
      setClassStatus(prev => ({ ...prev, [classId]: { ...prev[classId], isLocked: nextLocked, isReadyToPrint: true } }));
      showToast(nextLocked ? `Leger Kelas ${classId} telah DIKUNCI (Fix siap cetak)!` : `Kunci Leger Kelas ${classId} DIBUKA untuk diedit.`, nextLocked ? 'info' : 'warning');
    } catch (error) { if (generation === sessionGeneration.current) showToast(error.message, 'warning'); }
  };

  // Import Nilai dari File Excel DKN ke Leger Kelas
  const importDknScores = async (targetClass, targetMapelKey, parsedScores, successMessage) => {
    if (classStatus[targetClass]?.isLocked) {
      showToast('Leger kelas ini terkunci.', 'warning');
      return false;
    }
    const classId = rosterAccess?.classes[targetClass];
    const roster = legerByClass[targetClass] || [];
    if (!classId) { showToast('Rombel belum tersedia di server.', 'warning'); return false; }
    const changes = [];
    const seen = new Set();
    for (const item of parsedScores) {
      const matches = roster.filter(student => item.nis ? String(item.nis) === String(student.nis) : Boolean(item.nama && item.nama.trim().toLowerCase() === student.nama.trim().toLowerCase()));
      const score = roundLegerGrade(item.score);
      if (matches.length !== 1 || seen.has(matches[0]?.id) || score === '' || score < 0 || score > 100) { showToast(`Periksa data siswa atau nilai pada baris ${item.sourceRow || item.no || '?'}.`, 'warning'); return false; }
      seen.add(matches[0].id);
      changes.push({ siswa_id: matches[0].id, mapel_kode: targetMapelKey, nilai: score, revisi: matches[0].gradeRevisions?.[targetMapelKey] ?? 0 });
    }
    if (!changes.length) { showToast('Tidak ada nilai yang cocok dengan siswa di rombel.', 'warning'); return false; }
    const generation = sessionGeneration.current;
    try { await correctClassLedger(classId, rosterAccess.periodId, changes); }
    catch (error) {
      if (generation !== sessionGeneration.current) return false;
      if (!error.status || error.status === 408 || error.status >= 500) return 'uncertain';
      showToast(error.message, 'warning');
      return false;
    }
    if (generation !== sessionGeneration.current) return false;
    setLegerByClass(prev => {
      const currentList = prev[targetClass] ? [...prev[targetClass]] : [];

      const updatedList = currentList.map(student => {
        const matched = changes.find(item => item.siswa_id === student.id);
        if (matched) {
          const newGrades = { ...student.grades, [targetMapelKey]: matched.nilai };
          return { ...student, grades: newGrades, gradeRevisions: { ...student.gradeRevisions, [targetMapelKey]: matched.revisi + 1 } };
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
    return true;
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
        return { ...c, wali: waliName.trim(), telp: telp?.trim() ?? '' };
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
          telp: found.telp ?? found.noTelp ?? found.no_telpon ?? cls.telp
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

  const changeReportStudent = async (classId, nis, details) => {
    const student = findStudent(classId, nis);
    const classDbId = rosterAccess?.classes[classId];
    if (!isSuperAdmin || classStatus[classId]?.isLocked || !student?.id || !classDbId || !rosterAccess?.periodId) {
      showToast('Perubahan hanya tersedia untuk Admin pada siswa dan leger yang dapat diubah.', 'warning');
      return false;
    }
    const generation = sessionGeneration.current;
    try {
      if (details) {
        await editStudent(student.id, classDbId, rosterAccess.periodId, { identitas: { nama: details.nama, lp: details.lp, keterangan: student.keterangan || '' } });
      } else {
        await endStudentMembership(student.id, classDbId, rosterAccess.periodId);
      }
    } catch (error) {
      if (generation === sessionGeneration.current) showToast(error.message, 'warning');
      return false;
    }
    if (generation !== sessionGeneration.current) return false;
    setLegerByClass(previous => {
      const students = previous[classId] || [];
      const updated = details
        ? students.map(student => student.nis === nis ? { ...student, ...details } : student)
        : students.filter(student => student.nis !== nis);
      return { ...previous, [classId]: updated };
    });
    setRosterVersion(value => value + 1);
    showToast(details ? 'Data siswa berhasil diperbarui.' : 'Keanggotaan siswa pada periode ini telah diakhiri.', 'success');
    return true;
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
        subjectCatalog,
        subjectCatalogReady,
        subjectCatalogError,
        subjectCatalogSaving,
        subjectCatalogUncertain,
        saveSubjectCatalog,
        waliReportSettings,
        waliSettingsUncertain: Boolean(waliUncertainScopes[waliSettingsScope.current]),
        saveWaliReportSettings,
        currentUser,
        sessionExpired,
        updateCurrentProfile,
        isAuthLoaded,
        teachersList,
        teachersLoaded,
        teachersError,
        refreshTeachers: () => { setTeachersLoaded(false); setTeachersVersion(value => value + 1); },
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
        archivePeriodId: rosterAccess?.periodId,
        archiveClassIds: rosterAccess?.classes,
        masterClassError,
        masterClassesLoaded,
        refreshMasterClasses: () => setMasterClassVersion(value => value + 1),
        setClassesList,
        updateSingleWaliKelas,
        bulkImportWaliKelas,
        allMapel,
        currentLeger,
        legerByClass,
        rosterError,
        refreshStudentRoster: () => setRosterVersion(value => value + 1),
        studentBiodata,
        saveStudentBiodata,
        importStudentBiodata,
        updateStudentGrade,
        updateStudentMeta,
        flushGradeChanges,
        classStatus,
        toggleLockClass,
        importDknScores,
        pendingSubmissions,
        refreshSubmissionNotices,
        submissionNoticeError,
        submissionNoticeLoading,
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
