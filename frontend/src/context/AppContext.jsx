'use client';

import React, { createContext, useCallback, useContext, useState, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { 
  SCHOOL_INFO, 
  hitungRankingLeger,
  hitungStatistikSiswa,
  roundLegerGrade
} from '@/lib/masterData';
import { removeLegacyStudentBiodata } from '@/lib/studentBiodata';
import { removeLegacyGradeDrafts } from '@/lib/gradeDraftStorage';
import { readWaliReportSettings } from '@/lib/waliReportSettings';
import { activeLegerSubjects, readSubjectCatalog, isSubjectActive } from '@/lib/subjectCatalog';
import { mergeStudentRosters } from '@/lib/studentRoster';
import { loadClassResults, isCurrentClassLoad } from '@/lib/classLoadResults.mjs';
import { waitForPendingClassWrites } from '@/lib/pendingClassWrites';
import { trackMutation, waitForPendingMutations, subscribePendingMutations, foregroundMutationCount } from '@/lib/pendingMutations.mjs';
import { newOperationKey, retryUncertainOperation } from '@/lib/retryOperation.mjs';
import { submittedAssignments } from '@/lib/submissionNotices';
import { isUncertainOutcome } from '@/lib/uncertainOutcome';
import { activeWaliClass } from '@/lib/waliAssignmentIntegrity.mjs';
import { isAdminRole } from '@/lib/roles.mjs';

import { readSession, readWaliClasses, readWaliPeriods, readMasterClasses, readAcademicYears, readTeachers, readSubjectTeacherAssignments, readTeachingClasses, readClassStudents, readLegerLocks, updateLegerLock, readClassLedger, correctClassLedger, saveReportSupport, readSubmissionStatuses, readSubmissionNotices, markSubmissionNoticeRead, readSubjectCatalogFromServer, readReportSettings, saveReportSettings, readReportWaliSettings, saveReportWaliSettings, heartbeatWali, readWaliPresence, sessionRejectedEvent, signIn, signOut } from '@/lib/authApi';
import { startStudentOperation } from '@/lib/studentPendingOperation.mjs';
import { startDKNOperation } from '@/lib/dknPendingOperation.mjs';
import { startLedgerWrite, readLedgerWrites } from '@/lib/ledgerWritePending.mjs';
import { startSettingsOperation } from '@/lib/settingsPendingOperation.mjs';
import RelockReportRenderer from '@/components/raport/RelockReportRenderer';
import useAppDialog from '@/components/common/useAppDialog';
import { refreshRelockedReportArchive } from '@/lib/relockReportArchive.mjs';
import { listReportArchives, prepareReportArchive, publishReportArchive } from '@/lib/reportArchiveApi';
import { readPendingArchive, writePendingArchive, clearPendingArchive } from '@/lib/reportArchivePending.mjs';
import { archiveReportView } from '@/lib/archiveReportView';
import { reportTemplateFingerprint } from '@/lib/reportTemplateFingerprint';
import { reportTemplateStatus } from '@/lib/reportTemplateStatus.mjs';
import { readPendingCatalogOperation, startCatalogOperation, retryPendingCatalogOperation, checkPendingCatalogOperation, closePendingCatalogOperation, subscribeCatalogOperations } from '@/lib/catalogPendingOperation.mjs';

function portalAccount(profile, teachers) {
  if (!profile || !['superadmin', 'admin', 'walikelas', 'gurumapel'].includes(profile.role)) return null;
  const teacherUsername = profile.kode_guru || profile.username_awal || profile.username;
  const teacher = teachers.find(item => item.kodeGuru === profile.kode_guru && profile.kode_guru)
    || teachers.find(item => item.username === teacherUsername);
  // Assignments on the profile span periods. Resolve the active class only
  // after the server has returned classes for the selected period.
  const kelasWali = null;
  const badge = {
    superadmin: 'Superadmin',
    admin: 'Administrator',
    walikelas: 'Memuat penugasan wali',
    gurumapel: teacher?.mapelNama ? `Guru Mapel (${teacher.mapelNama})` : 'Guru Mapel',
  }[profile.role];
  const sessionDeadline = Number.isFinite(profile.sesi_tersisa_ms) ? performance.now() + profile.sesi_tersisa_ms : null;
  return { ...teacher, ...profile, teacherUsername: teacher?.username || teacherUsername, kelasWali, badge, sessionDeadline, isAdmin: isAdminRole(profile.role) };
}

const AppContext = createContext(null);
const SCHOOL_SETTINGS_KEY = 'radister_school_settings';
const REPORT_FIELDS = ['yayasan','namaMadrasah','nsm','npsn','alamatKop','alamatLengkap','judulRaport','semester','ujian','tglRaport','titimangsa','kepalaMadrasah','nipKepala','nipyKepala','deadlineSetor','logoKop','ttdKepala','wajibPengembanganDiri','wajibAkhlak','wajibAbsensi','wajibCatatanWali'];
const reportPayload = settings => Object.fromEntries(REPORT_FIELDS.map(key => [key, String(settings[key] ?? '')]));

function parseSchoolSettings(value) {
  const saved = JSON.parse(value);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return SCHOOL_INFO;
  return { ...SCHOOL_INFO, ...saved };
}

export function AppProvider({ children }) {
  const reportRenderer = useRef(null);
  const lockBusy = useRef(false);
  const reportRelockScope = useRef('');
  const [lockProgress, setLockProgress] = useState('');
  const [relockError, setRelockError] = useState(null);
  const lockDialog = useAppDialog();
  const router = useRouter();
  const [logoutPending, setLogoutPending] = useState(false);
  const logoutPendingRef = useRef(false);
  const [waliSettingsSaving, setWaliSettingsSaving] = useState(false);
  const waliSettingsSavingRef = useRef(false);
  const logoutDialogRef = useRef(null);
  const pendingSaveCount = useSyncExternalStore(subscribePendingMutations, foregroundMutationCount, () => 0);
  const blockingSave = logoutPending || waliSettingsSaving || pendingSaveCount > 0;
  useEffect(() => {
    if (!blockingSave) return;
    const previousFocus = document.activeElement;
    logoutDialogRef.current?.focus();
    const preventKeyboardNavigation = event => { event.preventDefault(); event.stopPropagation(); };
    document.addEventListener('keydown', preventKeyboardNavigation, true);
    return () => {
      document.removeEventListener('keydown', preventKeyboardNavigation, true);
      previousFocus?.focus?.();
    };
  }, [blockingSave]);
  // Pengaturan Sekolah & Raport
  const [schoolSettings, setSchoolSettings] = useState(SCHOOL_INFO);
  const [subjectCatalog, setSubjectCatalog] = useState([]);
  const [subjectCatalogReady, setSubjectCatalogReady] = useState(false);
  const [subjectCatalogError, setSubjectCatalogError] = useState('');
  const [subjectCatalogSaving, setSubjectCatalogSaving] = useState(false);
  const [subjectCatalogUncertain, setSubjectCatalogUncertain] = useState(false);
  const [subjectCatalogVersion, setSubjectCatalogVersion] = useState(0);
  const [subjectCatalogPending, setSubjectCatalogPending] = useState(null);
  const catalogPendingKey = useRef('');
  catalogPendingKey.current = subjectCatalogPending?.key || '';
  const catalogAccount = useRef(null);
  const subjectRevision = useRef(0);
  const subjectSaving = useRef(false);
  const allMapel = useMemo(() => activeLegerSubjects(readSubjectCatalog(subjectCatalog)), [subjectCatalog]);
  const [waliReportSettings, setWaliReportSettings] = useState({});
  const [waliReportSettingsLoaded, setWaliReportSettingsLoaded] = useState(false);
  const [waliReportSettingsError, setWaliReportSettingsError] = useState('');
  const [waliReportSettingsScope, setWaliReportSettingsScope] = useState('');
  const [waliUncertainScopes, setWaliUncertainScopes] = useState({});
  const waliUncertainRef = useRef(new Set());
  const [reportSettingsReady, setReportSettingsReady] = useState(false);
  const reportRevision = useRef(0);
  const waliRevisions = useRef({});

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
  const [waliPresence, setWaliPresence] = useState([]);
  const [waliPresenceError, setWaliPresenceError] = useState('');
  const [waliPresenceLoaded, setWaliPresenceLoaded] = useState(false);
  const [rosterError, setRosterError] = useState('');
  const [rosterClassErrors, setRosterClassErrors] = useState({});
  const [submissionRecordsByPeriod, setSubmissionRecordsByPeriod] = useState({});
  const [unreadSubmissionRows, setUnreadSubmissionRows] = useState([]);
  const [readingSubmissionId, setReadingSubmissionId] = useState(null);
  const [submissionNoticeError, setSubmissionNoticeError] = useState('');
  const [submissionNoticeLoading, setSubmissionNoticeLoading] = useState(false);
  const [submissionStatusError, setSubmissionStatusError] = useState('');
  const [submissionStatusLoading, setSubmissionStatusLoading] = useState(false);
  const noticeRequest = useRef(0);
  const submissionStatusRequest = useRef(0);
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
    if (!currentUser || isAdminRole(currentUser.role)) return;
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
  const rosterScope = `${currentUser?.id || ''}:${periodKey}`;
  useEffect(() => {
    if (currentUser?.role !== 'walikelas') return;
    const controller = new AbortController();
    const ping = () => { heartbeatWali(controller.signal).catch(() => {}); };
    const timer = setInterval(ping, 30000); document.addEventListener('visibilitychange', ping); ping();
    return () => { controller.abort(); clearInterval(timer); document.removeEventListener('visibilitychange', ping); };
  }, [currentUser?.id, currentUser?.role]);

  useEffect(() => {
    setWaliPresence([]); setWaliPresenceError(''); setWaliPresenceLoaded(false);
    if (!isAdminRole(currentUser?.role) || !rosterAccess?.periodId || rosterAccess.scope !== rosterScope) return;
    const controller = new AbortController();
    const refresh = () => readWaliPresence(rosterAccess.periodId, controller.signal).then(data => { if (!controller.signal.aborted) { if (!Array.isArray(data.rombel)) throw new Error('Status Wali tidak lengkap.'); setWaliPresence(data.rombel); setWaliPresenceError(''); setWaliPresenceLoaded(true); } }).catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') { setWaliPresence([]); setWaliPresenceError('Status Wali tidak tersedia.'); setWaliPresenceLoaded(true); } });
    const timer = setInterval(refresh,30000); refresh();
    return () => { controller.abort(); clearInterval(timer); };
  }, [currentUser?.id, currentUser?.role, rosterAccess?.periodId, rosterAccess?.scope, rosterScope]);
  const waliSettingsAvailable = Boolean(currentUser && waliReportSettingsLoaded && rosterAccess?.scope === rosterScope && waliReportSettingsScope === `${rosterScope}:${rosterAccess?.periodId || ''}:${currentUser.role}:${currentUser.kelasWali || ''}`);
  const rosterScopeRef = useRef(rosterScope);
  rosterScopeRef.current = rosterScope;
  const waliSettingsScope = useRef('');
  waliSettingsScope.current = `${currentUser?.id || ''}:${schoolSettings.tahunAjaran}:${schoolSettings.semester}:${rosterAccess?.periodId || ''}:${currentUser?.kelasWali || ''}`;
  noticeScope.current = `${currentUser?.id || ''}:${rosterAccess?.periodId || ''}:${currentUser?.role || ''}`;

  useEffect(() => {
    noticeRequest.current += 1;
    submissionStatusRequest.current += 1;
    setUnreadSubmissionRows([]); setSubmissionNoticeError(''); setSubmissionNoticeLoading(false); setSubmissionStatusError(''); setSubmissionStatusLoading(false);
  }, [currentUser?.id, schoolSettings.tahunAjaran, schoolSettings.semester]);

  useEffect(() => {
    setReportSettingsReady(false);
    setSchoolSettings(previous => ({ ...SCHOOL_INFO, tahunAjaran: previous.tahunAjaran }));
    if (!currentUser) return;
    const controller = new AbortController();
    (async () => {
      let result = await readReportSettings(controller.signal);
      if (!result.data && isAdminRole(currentUser.role)) {
        const local = parseSchoolSettings(localStorage.getItem(SCHOOL_SETTINGS_KEY));
        try { await saveReportSettings(reportPayload(local), result.revision, controller.signal); }
        catch (error) { if (error.status !== 422) throw error; const fresh = await readReportSettings(controller.signal); if (!fresh.data) throw error; }
        result = await readReportSettings(controller.signal);
      }
      if (!result.data) throw new Error('Pengaturan raport belum disiapkan oleh Admin.');
      if (!controller.signal.aborted) { reportRevision.current = result.revision; setSchoolSettings(previous => ({ ...SCHOOL_INFO, ...result.data, tahunAjaran: previous.tahunAjaran })); setReportSettingsReady(true); }
    })().catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') showToast(error.message, 'warning'); });
    return () => controller.abort();
  }, [currentUser?.id]);

  useEffect(() => {
    setWaliReportSettings({}); waliRevisions.current = {};
    setWaliReportSettingsLoaded(false); setWaliReportSettingsError('');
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
      if (!controller.signal.aborted) { waliRevisions.current = Object.fromEntries(data.wali.map(item => [item.rombel, item.revision])); setWaliReportSettings(Object.fromEntries(data.wali.map(item => [item.rombel, { owner: item.owner.trim().toLowerCase(), nipy: item.nipy, signature: item.signature, needsReview: Boolean(item.perlu_pemeriksaan), candidates: item.data_lama || [], conflictToken: item.konflik_sidik || '' }]))); setWaliReportSettingsScope(`${rosterAccess.scope}:${rosterAccess.periodId}:${currentUser.role}:${currentUser.kelasWali || ''}`); setWaliReportSettingsLoaded(true); }
    })().catch(error => { if (!controller.signal.aborted && error.name !== 'AbortError') { setWaliReportSettingsError(error.message || 'Pengaturan wali tidak dapat dimuat.'); showToast(error.message, 'warning'); } });
    return () => controller.abort();
  }, [currentUser?.id, currentUser?.role, currentUser?.kelasWali, rosterAccess?.periodId, rosterVersion]);

  useEffect(() => {
    if (catalogAccount.current !== currentUser?.id) {
      catalogAccount.current = currentUser?.id;
      setSubjectCatalogReady(false);
      setSubjectCatalog([]);
    }
    setSubjectCatalogError('');
    setSubjectCatalogUncertain(true);
    if (!currentUser) { setSubjectCatalogPending(null); return; }
    const controller = new AbortController();
    (async () => {
      let pending;
      try { pending = await readPendingCatalogOperation(currentUser.id); }
      catch {
        if (!controller.signal.aborted) { setSubjectCatalogUncertain(true); setSubjectCatalogError('Penyimpanan pemulihan mata pelajaran tidak tersedia.'); }
        return;
      }
      if (controller.signal.aborted) return;
      setSubjectCatalogPending(pending);
      let data = await readSubjectCatalogFromServer(controller.signal);
      if (!data.initialized && isAdminRole(currentUser.role) && !pending) {
        const local = parseSchoolSettings(localStorage.getItem(SCHOOL_SETTINGS_KEY));
        const items = readSubjectCatalog(local.subjectCatalog).map(item => ({ ...item, active: isSubjectActive(item), parentId: item.parentId || '' }));
        try { await startCatalogOperation(currentUser.id, items, data.revision, controller.signal); }
        catch (error) {
          if (error.status !== 422) throw error;
          const current = await readSubjectCatalogFromServer(controller.signal);
          if (!current.initialized) throw error;
        }
        data = await readSubjectCatalogFromServer(controller.signal);
      }
      if (!data.initialized) throw new Error('Master mata pelajaran belum disiapkan oleh Admin.');
      if (!controller.signal.aborted) { subjectRevision.current = data.revision; setSubjectCatalog(data.items); setSubjectCatalogReady(true); setSubjectCatalogUncertain(Boolean(pending)); }
    })().catch(async error => { if (error.name !== 'AbortError' && !controller.signal.aborted) {
      setSubjectCatalogError(error.message || 'Master mata pelajaran gagal dimuat.');
      try { const pending = await readPendingCatalogOperation(currentUser.id); if (!controller.signal.aborted) { setSubjectCatalogPending(pending); setSubjectCatalogUncertain(true); } } catch { if (!controller.signal.aborted) setSubjectCatalogUncertain(true); }
      showToast(error.message, 'warning');
    } });
    return () => controller.abort();
  }, [currentUser?.id, subjectCatalogVersion]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const refresh = () => setSubjectCatalogVersion(value => value + 1);
    const unsubscribe = subscribeCatalogOperations(currentUser.id, refresh);
    let active=true, reading=false;
    const inspect=async()=>{
      if(reading || subjectSaving.current || document.visibilityState==='hidden')return;
      reading=true;
      try {const record=await readPendingCatalogOperation(currentUser.id);if(active && (record?.key || '')!==catalogPendingKey.current)refresh()}
      catch {} finally {reading=false}
    };
    const timer=setInterval(inspect,10000);
    window.addEventListener('focus',inspect);
    document.addEventListener('visibilitychange',inspect);
    return ()=>{active=false;unsubscribe();clearInterval(timer);window.removeEventListener('focus',inspect);document.removeEventListener('visibilitychange',inspect)};
  }, [currentUser?.id]);

  const saveSubjectCatalog = async items => {
    if (!isAdminRole(currentUser?.role) || !subjectCatalogReady || subjectCatalogUncertain || subjectCatalogError) return false;
    if (subjectSaving.current) { showToast('Tunggu penyimpanan mata pelajaran selesai.', 'warning'); return false; }
    subjectSaving.current = true;
    setSubjectCatalogSaving(true);
    const previous = subjectCatalog;
    const generation = sessionGeneration.current;
    try {
      const normalized = readSubjectCatalog(items).map(item => ({ ...item, active: isSubjectActive(item), parentId: item.parentId || '' }));
      const result = await startCatalogOperation(currentUser.id, normalized, subjectRevision.current);
      if (generation !== sessionGeneration.current) return false;
      subjectRevision.current = result.revision; setSubjectCatalog(normalized); return true;
    } catch (error) {
      if (generation !== sessionGeneration.current) return false;
      setSubjectCatalog(previous);
      if (error.pendingCatalog || !error.status || error.status === 408 || error.status >= 500) {
        setSubjectCatalogUncertain(true);
        try { const pending = await readPendingCatalogOperation(currentUser.id); if (generation === sessionGeneration.current) setSubjectCatalogPending(pending); } catch {}
        showToast('Hasil penyimpanan mata pelajaran belum pasti. Muat ulang dan periksa katalog.', 'warning');
      } else showToast(error.message, 'warning');
      return false;
    }
    finally { subjectSaving.current = false; setSubjectCatalogSaving(false); }
  };
  const refreshSubjectCatalog = () => setSubjectCatalogVersion(value => value + 1);
  const recoverSubjectCatalog = async mode => {
    if (!currentUser?.id || subjectSaving.current) return false;
    subjectSaving.current = true; setSubjectCatalogSaving(true);
    const generation = sessionGeneration.current, accountId = currentUser.id;
    try {
      const result = mode === 'close' ? await closePendingCatalogOperation(accountId) : mode ? await checkPendingCatalogOperation(accountId) : await retryPendingCatalogOperation(accountId);
      if (generation !== sessionGeneration.current) return false;
      if (mode === 'close') showToast(result.status === 'selesai' ? 'Proses ternyata sudah tersimpan. Katalog dimuat ulang.' : 'Proses dibatalkan. Katalog dimuat ulang.', 'success');
      refreshSubjectCatalog();
      return true;
    } catch (error) { if (generation === sessionGeneration.current) showToast(error.status === 404 ? 'Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima.' : error.message, 'warning'); return false; }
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
      isAdminRole(currentUser.role) ? readTeachers(controller.signal) : Promise.resolve({ guru: currentUser.kode_guru ? [{ id: 0, kode: currentUser.kode_guru, nama: currentUser.nama }] : [] }),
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
        if (!previous || isAdminRole(previous.role)) return previous;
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
      const multipleWali = currentUser.role === 'walikelas' && assignments.rombel.length > 1;
      const classes = (multipleWali ? [] : result.rombel).map(item => {
        const saved = assignments.rombel.find(row => row.kode === item.kode);
        return { id: item.kode, dbId: item.id, tingkat: item.kode[0], nama: item.kode, wali: saved?.wali || '', telp: saved?.telepon || '', waliKode: saved?.kode_guru || '' };
      });
      setClassesList(classes);
      setMasterClassesLoaded(true);
      if (currentUser.role === 'walikelas') {
        const assignedClass = activeWaliClass(assignments.rombel);
        if (multipleWali) setMasterClassError('Penugasan wali ganda pada periode ini. Hubungi Admin untuk memeriksa kelas yang ditugaskan.');
        setCurrentUser(previous => previous?.id === currentUser.id ? { ...previous, kelasWali: assignedClass, badge: multipleWali ? 'Penugasan wali perlu diperiksa' : assignedClass ? `Wali Kelas ${assignedClass}` : 'Tidak ada penugasan wali pada periode ini' } : previous);
        setSelectedClassId(assignedClass || '');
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
    setRosterClassErrors({});
    if (!currentUser || !reportSettingsReady || !academicYearsLoaded || !schoolSettings.tahunAjaran) return;
    const controller = new AbortController();
    const noticeTicket = ++noticeRequest.current;
    const statusTicket = ++submissionStatusRequest.current;
    setRosterAccess(null);
    setSubmissionNoticeLoading(true);
    setSubmissionNoticeError('');
    setSubmissionStatusLoading(true); setSubmissionStatusError('');
    (async () => {
      const periods = await readWaliPeriods(controller.signal);
      const period = periods.periode.find(item => item.tahun_ajaran === schoolSettings.tahunAjaran && item.semester === String(schoolSettings.semester || '').toUpperCase() && item.jenis === 'STS');
      if (!period) { if (isCurrentClassLoad(controller.signal, rosterScope, rosterScopeRef.current)) { setLegerByClass({}); if (noticeTicket === noticeRequest.current) { setUnreadSubmissionRows([]); setSubmissionNoticeError(''); setSubmissionNoticeLoading(false); } if (statusTicket === submissionStatusRequest.current) { setSubmissionRecords({}); setSubmissionStatusError(''); setSubmissionStatusLoading(false); } } return; }
      const waliClasses = await readWaliClasses(period.id, controller.signal);
      const teachingClasses = !isAdminRole(currentUser.role) ? await readTeachingClasses(period.id, controller.signal) : { rombel: [] };
      const classes = [...new Map([...waliClasses.rombel, ...teachingClasses.rombel].map(item => [item.id, item])).values()];
      const [classResults, locks, statusResult, noticeResult] = await Promise.all([loadClassResults(classes, item => readClassStudents(item.id, period.id, controller.signal), item => readClassLedger(item.id, period.id, controller.signal)), readLegerLocks(period.id, controller.signal), readSubmissionStatuses(period.id, controller.signal).then(data => ({ data })).catch(error => ({ error })), (['superadmin','admin','walikelas'].includes(currentUser.role) ? readSubmissionNotices(period.id, controller.signal) : Promise.resolve({setoran:[]})).then(data => ({data})).catch(error => ({error}))]);
      if (!isCurrentClassLoad(controller.signal, rosterScope, rosterScopeRef.current)) return;
      const lists = classResults.available.map(result => result.roster);
      const ledgers = classResults.available.map(result => result.ledger);
      const availableClasses = classResults.available.map(result => result.item);
      setRosterClassErrors(Object.fromEntries(classResults.unavailable.map(result => [result.item.kode, result.error?.message || 'Data rombel tidak dapat dimuat.'])));
      lists.forEach((list, index) => ledgers[index].nilai.forEach(item => {
        const key = `${period.id}:${list.rombel_id}:${item.siswa_id}:${item.mapel_kode}`;
        if (!gradeQueues.current.has(key)) gradeRevisions.current.set(key, item.revisi);
      }));
      lists.forEach((list,index) => list.siswa.forEach(student => { const key = `${period.id}:${list.rombel_id}:${student.id}`; const revision = ledgers[index].pendukung.find(item => item.siswa_id === student.id)?.revisi ?? 0; if (!supportPending.current.has(key) && revision >= (supportVersions.current.get(key) ?? 0)) supportVersions.current.set(key, revision); }));
      setRosterAccess({ scope: rosterScope, periodId: period.id, classes: Object.fromEntries(availableClasses.map(item => [item.kode, item.id])) });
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
      if (statusTicket === submissionStatusRequest.current) { setSubmissionRecords(statusResult.error ? {} : submissionRecordsFromRows(statusResult.data?.setoran || [])); setSubmissionStatusError(statusResult.error ? 'Status setoran belum dapat dimuat.' : ''); setSubmissionStatusLoading(false); }
      if (noticeTicket === noticeRequest.current) {
        setUnreadSubmissionRows(noticeResult.data?.setoran || []);
        setSubmissionNoticeError(noticeResult.error ? 'Notifikasi setoran belum dapat dimuat.' : '');
        setSubmissionNoticeLoading(false);
      }
    })().catch(error => { if (isCurrentClassLoad(controller.signal, rosterScope, rosterScopeRef.current) && error.name !== 'AbortError') { setLegerByClass({}); setRosterError(error.message || 'Terjadi kesalahan saat memuat data.'); if (noticeTicket === noticeRequest.current) { setUnreadSubmissionRows([]); setSubmissionNoticeError('Notifikasi setoran belum dapat dimuat.'); setSubmissionNoticeLoading(false); } if (statusTicket === submissionStatusRequest.current) { setSubmissionRecords({}); setSubmissionStatusError('Status setoran belum dapat dimuat.'); setSubmissionStatusLoading(false); } showToast(`Daftar siswa gagal dimuat: ${error.message}`, 'warning'); } });
    return () => controller.abort();
  }, [currentUser?.id, reportSettingsReady, academicYearsLoaded, schoolSettings.tahunAjaran, schoolSettings.semester, rosterVersion, setLegerByClass]);
  const legerByClass = useMemo(() => Object.fromEntries(
    Object.entries(rosterAccess?.scope === rosterScope ? storedLegerByClass : {}).map(([classId, students]) => [
      classId,
      hitungRankingLeger(students.map(student => {
        const { total, avg, countFilled } = hitungStatistikSiswa(student.grades, allMapel);
        return { ...student, totalNilai: total, rataRata: avg, countFilled };
      })),
    ])
  ), [storedLegerByClass, allMapel, rosterAccess?.scope, rosterScope]);

  const refreshRankingData = useCallback(() => {
    setTeachersLoaded(false);
    setRosterAccess(null);
    setAcademicYearsVersion(value => value + 1);
    setMasterClassVersion(value => value + 1);
    setTeachersVersion(value => value + 1);
    setRosterVersion(value => value + 1);
  }, []);

  // Status Kunci Nilai Fix per Kelas
  const [classStatusByPeriod, setClassStatusByPeriod] = useState({});
  const classStatus = classStatusByPeriod[periodKey] || {};
  const setClassStatus = update => setClassStatusByPeriod(previous => ({
    ...previous, [periodKey]: typeof update === 'function' ? update(previous[periodKey] || {}) : update,
  }));

  // Notifikasi Toasts
  const [toasts, setToasts] = useState([]);

  // Notifikasi Setoran Guru Mapel (Inbox)
  const pendingSubmissions = isAdminRole(currentUser?.role) || currentUser?.role === 'walikelas' ? submittedAssignments(unreadSubmissionRows, allMapel) : [];
  const refreshSubmissionNotices = async () => {
    if (!rosterAccess?.periodId || !['superadmin', 'admin', 'walikelas'].includes(currentUser?.role)) return;
    const scope = noticeScope.current, request = ++noticeRequest.current;
    setSubmissionNoticeLoading(true);
    try {
      const result = await readSubmissionNotices(rosterAccess.periodId);
      if (scope === noticeScope.current && request === noticeRequest.current) { setUnreadSubmissionRows(result.setoran); setSubmissionNoticeError(''); }
    } catch (error) {
      if (scope === noticeScope.current && request === noticeRequest.current) setSubmissionNoticeError(error.message || 'Setoran belum dapat dimuat.');
    } finally { if (scope === noticeScope.current && request === noticeRequest.current) setSubmissionNoticeLoading(false); }
  };
  const markNoticeRead = async id => {
    if (readingSubmissionId) return;
    const scope = noticeScope.current;
    noticeRequest.current += 1; setSubmissionNoticeLoading(false);
    setReadingSubmissionId(id);
    try {
      await markSubmissionNoticeRead(id);
      if (scope === noticeScope.current) { setUnreadSubmissionRows(rows => rows.filter(row => row.setoran_id !== id)); setSubmissionNoticeError(''); }
    } catch (error) { if (scope === noticeScope.current) setSubmissionNoticeError(error.message || 'Status baca belum dapat disimpan.'); }
    finally { setReadingSubmissionId(null); }
  };
  useEffect(() => {
    if (!rosterAccess?.periodId || !['superadmin', 'admin', 'walikelas'].includes(currentUser?.role)) return;
    const timer = setInterval(() => { if (document.visibilityState === 'visible' && !readingSubmissionId) refreshSubmissionNotices(); }, 30000);
    return () => clearInterval(timer);
  }, [currentUser?.id, currentUser?.role, rosterAccess?.periodId, readingSubmissionId]);

  // Siswa yang sedang di-preview untuk cetak raport
  const [previewStudent, setPreviewStudent] = useState(null);
  const [previewClassId, setPreviewClassId] = useState(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Bersihkan biodata contoh lama yang tidak lagi dipakai oleh server.
  useEffect(() => {
    try {
      removeLegacyStudentBiodata(localStorage);
      removeLegacyGradeDrafts(localStorage);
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

  // Helper menampilkan Toast
  const showToast = (message, type = 'success') => {
    const id = Date.now() + Math.random();
    const duration = Math.min(10000, Math.max(5500, String(message || '').length * 60));
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, duration);
  };

  const clearLocalSession = useCallback(() => {
    setCurrentUser(null);
    noticeRequest.current += 1; submissionStatusRequest.current += 1; setUnreadSubmissionRows([]); setSubmissionNoticeError(''); setSubmissionNoticeLoading(false); setSubmissionStatusError(''); setSubmissionStatusLoading(false);
    setSubmissionRecordsByPeriod({});
    setLegerByYear({});
    setRosterAccess(null);
    setRosterError('');
    setRosterClassErrors({});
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
    if (!isAdminRole(currentUser?.role) || !reportSettingsReady) return false;
    const generation = sessionGeneration.current;
    try {
      const updated = { ...settings, tahunAjaran: schoolSettings.tahunAjaran };
      const payload = reportPayload(updated);
      const revision = reportRevision.current;
      const saved = await trackMutation(() => startSettingsOperation(currentUser.id,'admin',[payload,revision]));
      if (generation !== sessionGeneration.current) return false;
      if (!Number.isSafeInteger(saved?.revision) || saved.revision < 0) throw new Error('Respons revisi pengaturan tidak lengkap.');
      reportRevision.current = saved.revision;
      // Tahun aktif berasal dari master dan dapat berubah saat PUT pengaturan berjalan.
      setSchoolSettings(previous => ({ ...updated, tahunAjaran: previous.tahunAjaran }));
      return true;
    } catch (error) {
      if (generation !== sessionGeneration.current) return false;
      console.error(error);
      if (error.pendingSettings || isUncertainOutcome(error)) return 'uncertain';
      showToast(error.message || 'Pengaturan gagal disimpan ke server.', 'warning');
      return false;
    }
  };

  const saveWaliReportSettings = async (settings) => {
    const classInfo = classesList.find(cls => cls.id === currentUser?.kelasWali);
    const classId = rosterAccess?.classes[currentUser?.kelasWali];
    if (currentUser?.role !== 'walikelas' || !waliSettingsAvailable || waliReportSettingsError || !classInfo?.wali || !classId || !rosterAccess?.periodId || rosterAccess.scope !== rosterScope) {
      showToast('Pengaturan tanda tangan hanya tersedia untuk wali kelas yang bertugas.', 'warning');
      return false;
    }
    const generation = sessionGeneration.current;
    const scope = waliSettingsScope.current;
    if (waliUncertainRef.current.has(scope)) return 'uncertain';
    if (waliSettingsSavingRef.current) return false;
    waliSettingsSavingRef.current = true;
    setWaliSettingsSaving(true);
    try {
      const revision = waliRevisions.current[classInfo.id] ?? 0;
      const nipy = settings.nipy.trim(), signature = settings.signature || '';
      const saved = await trackMutation(() => startSettingsOperation(currentUser.id,'wali',[classId,rosterAccess.periodId,revision,nipy,signature,settings.confirmConflict === true,settings.conflictToken || '']));
      if (generation !== sessionGeneration.current) return false;
      if (!Number.isSafeInteger(saved?.revision) || saved.revision < 0) throw new Error('Respons revisi pengaturan wali tidak lengkap.');
      if (scope !== waliSettingsScope.current) return false;
      waliRevisions.current[classInfo.id] = saved.revision;
      setWaliReportSettings(previous => ({ ...previous, [classInfo.id]: { owner: classInfo.wali.trim().toLowerCase(), nipy: settings.nipy.trim(), signature: settings.signature || '' } }));
      return true;
    } catch (error) {
      if (generation !== sessionGeneration.current) return false;
      console.error(error);
      if (error.pendingSettings || isUncertainOutcome(error)) {
        waliUncertainRef.current.add(scope);
        setWaliUncertainScopes(previous => ({ ...previous, [scope]: true }));
        return scope === waliSettingsScope.current ? 'uncertain' : false;
      }
      if (scope !== waliSettingsScope.current) return false;
      showToast(error.message || 'Pengaturan wali kelas gagal disimpan ke server.', 'warning');
      return false;
    } finally {
      waliSettingsSavingRef.current = false;
      setWaliSettingsSaving(false);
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
    if (logoutPendingRef.current) return;
    logoutPendingRef.current = true;
    setLogoutPending(true);
    try {
      await Promise.all([...supportQueues.current.values(), ...gradeQueues.current.values()]);
      await waitForPendingMutations();
      await signOut();
      clearLocalSession();
      setSessionExpired(false);
      showToast('Anda telah logout dari sistem RADISTER.', 'info');
    } catch {
      showToast('Logout gagal. Periksa koneksi dan coba lagi.', 'warning');
    } finally {
      logoutPendingRef.current = false;
      setLogoutPending(false);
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
      await startLedgerWrite(currentUser?.id, 'nilai', classId, rosterAccess.periodId, { rows: [{ siswa_id: student.id, mapel_kode: mapelKey, nilai: normalized === '' ? null : normalized, revisi: revision }] }, `${student.nama} · ${mapelKey}`);
      if (generation !== sessionGeneration.current) return false;
      gradeRevisions.current.set(key, revision + 1);
      failedGradeWrites.current.delete(key);
      setLegerByClass(prev => ({ ...prev, [selectedClassId]: (prev[selectedClassId] || []).map(item => item.id === student.id ? { ...item, grades: { ...item.grades, [mapelKey]: normalized }, gradeRevisions: { ...item.gradeRevisions, [mapelKey]: revision + 1 } } : item) }));
      return true;
    }).catch(error => { if (generation !== sessionGeneration.current) return false; failedGradeWrites.current.set(key, error.message); showToast(error.pendingLedger || isUncertainOutcome(error) ? 'Hasil penyimpanan nilai belum dapat dipastikan. Periksa panel pemulihan Leger.' : `Nilai ditolak: ${error.message}`, 'warning'); setRosterVersion(value => value + 1); return false; });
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
    const next = prior.catch(() => {}).then(async () => { if (generation !== sessionGeneration.current) return; const saved = await startLedgerWrite(currentUser?.id, 'pendukung', classId, rosterAccess.periodId, { studentId: student.id, revision: supportVersions.current.get(key) ?? 0, snapshot }, `${student.nama} · Data pendukung`); if (generation === sessionGeneration.current) supportVersions.current.set(key, saved.revisi); }).then(() => { if (generation !== sessionGeneration.current) return; failedGradeWrites.current.delete(key); if (supportPending.current.get(key) === snapshot) supportPending.current.delete(key); }).catch(error => { if (generation !== sessionGeneration.current) return; failedGradeWrites.current.set(key, error.message); showToast(error.pendingLedger || isUncertainOutcome(error) ? 'Hasil penyimpanan data pendukung belum dapat dipastikan. Periksa panel pemulihan Leger.' : `Data pendukung ditolak: ${error.message}`, 'warning'); });
    supportQueues.current.set(key, next);
  };

  // Kunci / Buka Leger Kelas
  const flushGradeChanges = async classId => {
    const classIdDb = rosterAccess?.classes[classId];
    if (!classIdDb) { showToast('Rombel atau periode belum tersedia di server.', 'warning'); return false; }
    const prefix = `${rosterAccess.periodId}:${classIdDb}:`;
    await waitForPendingClassWrites([supportQueues.current, gradeQueues.current], prefix);
    try { if ((await readLedgerWrites(currentUser?.id, classIdDb, rosterAccess.periodId)).length) { showToast('Masih ada hasil penyimpanan yang perlu diperiksa pada panel pemulihan Leger.', 'warning'); return false; } }
    catch(error) { showToast(error.message, 'warning'); return false; }
    if ([...failedGradeWrites.current.keys()].some(key => key.startsWith(prefix))) { showToast('Ada perubahan yang gagal disimpan. Periksa pesan kesalahan; catat isian sebelum memuat ulang.', 'warning'); return false; }
    return true;
  };

  reportRelockScope.current = `${currentUser?.id}:${rosterAccess?.periodId}`;
  const refreshLockedReports = async target => {
    const generation = sessionGeneration.current;
    const scope = `${target.accountId}:${target.periodId}`;
    const isCurrent = () => generation === sessionGeneration.current && scope === reportRelockScope.current;
    try {
      if (!subjectCatalogReady || subjectCatalogSaving || subjectCatalogUncertain || subjectCatalogError) throw new Error('Katalog mata pelajaran belum siap. Muat ulang katalog sebelum memperbarui PDF.');
      const result = await refreshRelockedReportArchive(target, {
        isCurrent, progress: setLockProgress, list: listReportArchives, prepare: prepareReportArchive,
        mapSource: archiveReportView, fingerprint: reportTemplateFingerprint, templateStatus: reportTemplateStatus,
        newKey: newOperationKey, readPending: readPendingArchive, writePending: writePendingArchive,
        clearPending: clearPendingArchive, publish: publishReportArchive,
        render: (view, index) => {
          if (!reportRenderer.current) throw new Error('Pembuat PDF belum siap. Muat ulang aplikasi.');
          return reportRenderer.current(view, index);
        },
      });
      if (isCurrent()) {
        setRelockError(null);
        showToast(result ? `Leger ${target.className} terkunci. PDF raport terbaru berhasil diperbarui ke versi ${result.versi}.` : `Leger ${target.className} berhasil dikunci.`, 'success');
      }
    } catch (error) {
      if (isCurrent()) {
        const message = `Leger ${target.className} sudah terkunci, tetapi PDF arsip belum berhasil diperbarui. ${error.message} Gunakan Coba Perbarui PDF atau periksa pemulihan pada Raport → Arsip kelas ini.`;
        setRelockError({ target, message });
        lockDialog.open({ title: 'PDF raport belum diperbarui', message, confirmLabel: 'Tutup', hideCancel: true });
      }
    }
  };
  const retryLockedReports = async target => {
    if (lockBusy.current || `${target.accountId}:${target.periodId}` !== reportRelockScope.current) return;
    lockBusy.current = true;
    try { await trackMutation(() => refreshLockedReports(target)); }
    finally { lockBusy.current = false; setLockProgress(''); }
  };
  const toggleLockClass = async (classId) => {
    if (lockBusy.current) return;
    const classIdDb = rosterAccess?.classes[classId];
    if (!classIdDb) { showToast('Rombel atau periode belum tersedia di server.', 'warning'); return; }
    const nextLocked = !classStatus[classId]?.isLocked;
    const generation = sessionGeneration.current;
    lockBusy.current = true;
    try {
      await trackMutation(async () => {
        setLockProgress(nextLocked ? 'Memeriksa kelengkapan nilai dan mengunci Leger...' : 'Membuka kunci Leger...');
        if (!await flushGradeChanges(classId)) return;
        if (generation !== sessionGeneration.current) return;
        await updateLegerLock(classIdDb, rosterAccess.periodId, nextLocked, currentUser?.id);
        if (generation !== sessionGeneration.current) return;
        setClassStatus(prev => ({ ...prev, [classId]: { ...prev[classId], isLocked: nextLocked, isReadyToPrint: true } }));
        if (nextLocked) await refreshLockedReports({ accountId: currentUser.id, periodId: rosterAccess.periodId, classId: classIdDb, className: classId });
        else { setRelockError(null); showToast(`Kunci Leger Kelas ${classId} DIBUKA untuk diedit.`, 'warning'); }
      });
    } catch (error) {
      if (generation === sessionGeneration.current) {
        const unknown = !error.status || error.status === 408 || error.status >= 500;
        const message = unknown ? `Hasil perubahan kunci belum dapat dipastikan. ${error.message} Muat ulang untuk memeriksa status Leger dan arsip sebelum mencoba lagi.` : error.message;
        lockDialog.open({ title: unknown ? 'Status kunci perlu diperiksa' : nextLocked ? 'Leger belum dapat dikunci' : 'Kunci belum dapat dibuka', message: <span className="block max-h-[55vh] overflow-y-auto break-words">{message}</span>, confirmLabel: 'Tutup', hideCancel: true });
      }
    } finally { lockBusy.current = false; setLockProgress(''); }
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
    const failed = [];
    for (const item of parsedScores) {
      const matches = roster.filter(student => item.nis ? String(item.nis) === String(student.nis) : Boolean(item.nama && item.nama.trim().toLowerCase() === student.nama.trim().toLowerCase()));
      const score = roundLegerGrade(item.score);
      if (matches.length !== 1 || score === '' || score < 0 || score > 100) {
        failed.push({ row_number: item.sourceRow || item.no || '?', nis: item.nis, error: matches.length !== 1 ? 'NIS atau nama tidak cocok dengan tepat satu siswa pada kelas tujuan.' : 'Nilai wajib berupa angka 0–100.' });
        continue;
      }
      changes.push({ row_number: item.sourceRow || item.no, siswa_id: matches[0].id, mapel_kode: targetMapelKey, nilai: score, revisi: matches[0].gradeRevisions?.[targetMapelKey] ?? 0 });
    }
    if (!changes.length) return { ok: true, updated: 0, skipped: 0, failed };
    const generation = sessionGeneration.current;
    let result;
    try { result = await startDKNOperation(currentUser.id, classId, rosterAccess.periodId, changes); }
    catch (error) {
      if (generation !== sessionGeneration.current) return false;
      if (error.pendingDKN || !error.status || error.status === 408 || error.status >= 500) return 'uncertain';
      showToast(error.message, 'warning');
      return false;
    }
    if (generation !== sessionGeneration.current) return false;
    refreshStudentRoster();
    const summary = { ...result, failed: [...failed, ...(result.failed || [])] };
    showToast(`${summary.updated} nilai diperbarui, ${summary.skipped} identik dilewati, ${summary.failed.length} gagal.`, summary.failed.length ? 'warning' : 'success');
    if (successMessage && !summary.failed.length) recordSubmission(targetClass, targetMapelKey, true);
    return summary;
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
  // Legacy flag for shared administrative access; exclusive actions check role.
  const isSuperAdmin = isAdminRole(currentUser?.role);
  const isWaliKelas = currentUser?.role === 'walikelas';
  const isGuruMapelOnly = currentUser?.role === 'gurumapel';

  const findStudent = (classId, nis) =>
    classesList.some(cls => cls.id === classId) && legerByClass[classId]?.find(student => String(student.nis) === String(nis));

  const changeReportStudent = async (classId, nis, details, dataAwal) => {
    const student = findStudent(classId, nis);
    const classDbId = rosterAccess?.classes[classId];
    if (!isSuperAdmin || (!details && classStatus[classId]?.isLocked) || !student?.id || !classDbId || !rosterAccess?.periodId) {
      showToast('Perubahan hanya tersedia untuk Admin pada siswa dan leger yang dapat diubah.', 'warning');
      return false;
    }
    const generation = sessionGeneration.current;
    try {
      if (details) {
        await startStudentOperation(currentUser.id, 'edit', [student.id, classDbId, rosterAccess.periodId, { identitas: { nama: details.nama, lp: details.lp, keterangan: dataAwal?.identitas?.keterangan || '' }, data_awal: dataAwal }]);
      } else {
        await startStudentOperation(currentUser.id, 'akhiri', [student.id, classDbId, rosterAccess.periodId]);
      }
    } catch (error) {
      if (generation === sessionGeneration.current) showToast(error.operationKey || error.pendingStudent || !error.status ? 'Hasil perubahan belum pasti. Buka Data Siswa untuk memeriksa proses.' : error.message, 'warning');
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
        subjectCatalogPending,
        refreshSubjectCatalog,
        recoverSubjectCatalog,
        saveSubjectCatalog,
        waliReportSettings,
        waliReportSettingsLoaded: waliSettingsAvailable,
        waliReportSettingsError,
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
        archivePeriodId: rosterAccess?.scope === rosterScope ? rosterAccess.periodId : undefined,
        archiveClassIds: rosterAccess?.scope === rosterScope ? rosterAccess.classes : undefined,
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
        rosterClassErrors,
        refreshStudentRoster: () => setRosterVersion(value => value + 1),
        refreshRankingData,
        resolveLedgerWrite: record => {
          const identity = record.kind === 'nilai' ? `${record.data.rows[0].siswa_id}:${record.data.rows[0].mapel_kode}` : `${record.data.studentId}`;
          const key = `${record.periodId}:${record.classId}:${identity}`;
          failedGradeWrites.current.delete(key);gradeRevisions.current.delete(key);supportVersions.current.delete(key);supportPending.current.delete(key);
          setRosterVersion(value => value + 1);
        },
        updateStudentGrade,
        updateStudentMeta,
        flushGradeChanges,
        classStatus,
        waliPresence,
        waliPresenceLoaded,
        waliPresenceError,
        toggleLockClass,
        importDknScores,
        pendingSubmissions,
        refreshSubmissionNotices,
        markNoticeRead,
        readingSubmissionId,
        submissionNoticeError,
        submissionNoticeLoading,
        submissionStatusError,
        submissionStatusLoading,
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
      <RelockReportRenderer rendererRef={reportRenderer} />
      {lockDialog.modal}
      {relockError && `${relockError.target.accountId}:${relockError.target.periodId}` === reportRelockScope.current && <div role="alert" className="fixed bottom-5 left-4 right-4 z-[45] mx-auto max-w-2xl rounded-xl border border-rose-300 bg-white p-4 text-xs text-rose-800 shadow-xl"><strong>PDF raport belum diperbarui</strong><p className="mt-1 max-h-28 overflow-y-auto">{relockError.message}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" className="module-control" onClick={() => retryLockedReports(relockError.target)}>Coba Perbarui PDF</button><button type="button" className="module-control" onClick={() => setRelockError(null)}>Tutup pemberitahuan</button></div></div>}
      {blockingSave && <div ref={logoutDialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-live="polite" aria-label={logoutPending ? 'Menunggu penyimpanan selesai' : 'Menyimpan perubahan'} style={{position:'fixed', inset:0, zIndex:100000, background:'rgba(15,23,42,.55)', display:'grid', placeItems:'center'}}>
        <div style={{background:'#fff', borderRadius:16, padding:'24px 32px', color:'#1e293b', textAlign:'center', boxShadow:'0 20px 40px rgba(0,0,0,.2)'}}>
          <strong>{logoutPending ? 'Menunggu penyimpanan selesai' : 'Menyimpan perubahan'}</strong>
          <p>{logoutPending ? 'Mohon tunggu, proses keluar akan dilanjutkan setelah penyimpanan selesai.' : lockProgress || 'Mohon tunggu sampai penyimpanan selesai.'}</p>
        </div>
      </div>}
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
