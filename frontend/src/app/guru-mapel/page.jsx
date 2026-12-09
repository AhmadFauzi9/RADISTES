'use client';

import ModuleSearch from '@/components/common/ModuleSearch';
import ModuleHeading from '@/components/common/ModuleHeading';
import ModulePagination from '@/components/common/ModulePagination';
import TeacherAssignmentFields from '@/components/grades/TeacherAssignmentFields';
import { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { downloadTeacherAssignmentTemplate, findAssignmentSubject, readTeacherAssignmentRows } from '@/lib/teacherAssignmentWorkbook';
import { readSubjectCatalog } from '@/lib/subjectCatalog';
import { useApp } from '@/context/AppContext';
import TeacherAccountCells, { useTeacherAccounts } from '@/components/auth/TeacherPasswordCell';
import { normalizeTeacherName, teacherNameIdentity, teacherAccountsByIdentity, teacherAccountForAssignment } from '@/lib/teacherAccounts';
import useAppDialog from '@/components/common/useAppDialog';
import { filterTeacherRows } from '@/lib/teacherAssignmentsView';
import { deleteTeacherAssignments, isUncertainTeacherMutation } from '@/lib/deleteTeacherAssignments';
import { saveSubjectTeacherAssignments, deleteSubjectTeacherAssignment, deleteTeacher, addTeacher } from '@/lib/authApi';
import { createExcelTemplate, downloadExcelWorkbook } from '@/lib/excelTemplate';

const empty = { kode: '', nama: '', guruId: '', mapel: '', classIds: [] };

export default function GuruMapelPage() {
  const { isSuperAdmin, teachersList, teachersLoaded, teachersError, refreshTeachers, allClasses, allMapel, schoolSettings, subjectCatalog: serverSubjectCatalog, showToast } = useApp();
  const { accounts, status: accountStatus, rememberNewAccounts, passwords } = useTeacherAccounts(isSuperAdmin);
  const dialog = useAppDialog();
  const [form, setForm] = useState(empty);
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableViewportRef = useRef(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);
  const [newTeacher, setNewTeacher] = useState({ kode: '', nama: '' });
  const [savingTeacher, setSavingTeacher] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('');
  const [importRows, setImportRows] = useState([]);
  const [editing, setEditing] = useState(null);
  const [editingConflict, setEditingConflict] = useState(false);
  const [deletingKey, setDeletingKey] = useState(null);
  const [detailTeacherCode, setDetailTeacherCode] = useState(null);
  const [selectedDetailKeys, setSelectedDetailKeys] = useState([]);
  const [selectedTeachers, setSelectedTeachers] = useState([]);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportCredentials, setExportCredentials] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [assignmentUncertain, setAssignmentUncertain] = useState(false);
  const assignmentUncertainRef = useRef(false);
  const bulkDeletePending = useRef(false);
  const assignmentSavePending = useRef(false);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const teachersUnavailable = !teachersLoaded || Boolean(teachersError);
  const teachersUnavailableRef = useRef(teachersUnavailable);
  teachersUnavailableRef.current = teachersUnavailable;
  const currentTeachersRef = useRef(teachersList);
  currentTeachersRef.current = teachersList;
  const editingTeachersRef = useRef(null);
  const editingStale = Boolean(editing && (editingConflict || editingTeachersRef.current !== teachersList));
  const uncertainNotice = assignmentUncertain && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Hasil perubahan belum pasti. Tutup formulir, muat ulang halaman, dan periksa data guru serta penugasan sebelum mencoba lagi.</p>;

  function markUncertain(error) {
    if (!isUncertainTeacherMutation(error)) return false;
    assignmentUncertainRef.current = true;
    setAssignmentUncertain(true);
    showToast('Hasil perubahan belum dapat dipastikan. Muat ulang dan periksa data guru sebelum mencoba lagi.', 'warning');
    return true;
  }

  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-2xs text-center max-w-xl mx-auto space-y-4 my-8">
        <div className="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl shadow-xs">
          <i className="fa-solid fa-lock"></i>
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-800">Akses Khusus Administrator</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Halaman penugasan Guru Mapel hanya tersedia untuk Administrator.
          </p>
        </div>
      </div>
    );
  }

  async function handleDeleteTeacher(teacher) {
    if (teachersUnavailableRef.current || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    if (!await dialog.open({ title: 'Hapus Guru dan Akun', message: `Hapus ${teacher.nama} beserta akun dan kontaknya? Guru dengan penugasan aktif atau riwayat nilai dan pengaturan raport tidak dapat dihapus.`, confirmLabel: 'Hapus' })) return;
    if (teachersUnavailableRef.current || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try {
      await deleteTeacher(teacher.id);
      refreshTeachers();
      await rememberNewAccounts([]);
      showToast('Guru dan akunnya telah dihapus.');
    } catch (error) { if (!markUncertain(error)) showToast(error.message, 'warning'); }
    finally { assignmentSavePending.current = false; setAssignmentSaving(false); }
  }

  async function deleteSelectedTeachers() {
    const chosen = teachersList.filter(teacher => selectedTeachers.includes(teacher.id));
    if (!chosen.length || teachersUnavailableRef.current || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    if (!await dialog.open({ title: 'Hapus Guru Terpilih', message: `Hapus ${chosen.length} guru beserta akunnya? Guru dengan penugasan aktif atau riwayat yang dilindungi tidak dapat dihapus.`, confirmLabel: 'Hapus Guru' })) return;
    if (bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    bulkDeletePending.current = true; setBulkDeleting(true);
    const remaining = []; let completed = 0; let stopped = false;
    for (const teacher of chosen) {
      if (stopped) { remaining.push(teacher.id); continue; }
      try { await deleteTeacher(teacher.id); completed++; }
      catch (error) { remaining.push(teacher.id); if (markUncertain(error)) stopped = true; else showToast(`${teacher.nama}: ${error.message}`, 'warning'); }
    }
    setSelectedTeachers(remaining); if (completed) { refreshTeachers(); await rememberNewAccounts([]); }
    bulkDeletePending.current = false; setBulkDeleting(false);
    showToast(`${completed} guru dihapus; ${remaining.length} belum dihapus.`, remaining.length ? 'warning' : 'success');
  }

  async function exportTeachers() {
    if (exportCredentials && accountStatus !== 'ready') { showToast('Data akun guru belum tersedia.', 'warning'); return; }
    const chosen = selectedTeachers.length ? teachersList.filter(item => selectedTeachers.includes(item.id)) : visible.map(item => item.teacher);
    const rows = [['Kode Guru', 'Nama Guru', 'Penugasan', ...(exportCredentials ? ['Username', 'Password'] : [])], ...chosen.map(teacher => {
      const account = teacherAccountForAssignment(teacher, accounts, teachersList);
      const assignments = (teacher.assignments || []).map(item => `${item.classId} - ${allMapel.find(subject => subject.key === item.subjectKey)?.name || item.subjectKey}`).join(', ');
      return [teacher.kodeKurikulum || '', teacher.nama, assignments, ...(exportCredentials ? [account?.username || '', account?.password || passwords.get(account?.kode)?.password || 'Tidak tersedia'] : [])];
    })];
    const ok = await downloadExcelWorkbook('data-guru-mapel.xlsx', ExcelJS => createExcelTemplate(ExcelJS, { rows, sheetName: 'Guru Mapel', widths: exportCredentials ? [16, 32, 55, 20, 20] : [16, 32, 55], textColumns: [0] }), showToast);
    if (ok) setExportOpen(false);
  }

  async function handleAddTeacher(event) {
    event.preventDefault();
    if (teachersUnavailableRef.current || savingTeacher || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    setSavingTeacher(true);
    let teacherCode = '';
    try {
      for (;;) {
        if (teachersUnavailableRef.current) { showToast('Data guru sedang diperbarui. Periksa kembali sebelum menyimpan.', 'warning'); break; }
        try {
          await addTeacher(newTeacher.kode.trim(), newTeacher.nama.trim(), teacherCode);
          refreshTeachers();
          await rememberNewAccounts([]);
          setIsTeacherModalOpen(false);
          setNewTeacher({ kode: '', nama: '' });
          showToast('Guru berhasil disimpan. Akun guru tersedia di tabel.', 'success');
          break;
        } catch (error) {
          if (markUncertain(error)) break;
          const candidates = error.details?.candidates;
          if (!Array.isArray(candidates) || !candidates.length || teacherCode) { showToast(error.message, 'warning'); break; }
          const choices = candidates.map((item, index) => `${index + 1}. ${item.nama} (kode internal: ${item.kode})`).join('\n');
          const answer = await dialog.open({ title: 'Pilih Guru yang Sesuai', message: `Ada beberapa guru dengan nama yang cocok. Pilih orang yang benar:\n${choices}`, input: 'Nomor guru', confirmLabel: 'Pilih Guru' });
          if (answer === null) break;
          const index = Number(answer) - 1;
          if (!Number.isInteger(index) || !candidates[index]) { showToast('Pilihan guru tidak valid.', 'warning'); break; }
          teacherCode = candidates[index].kode;
        }
      }
    } finally { setSavingTeacher(false); assignmentSavePending.current = false; setAssignmentSaving(false); }
  }

  async function saveRows(rows) {
    if (teachersUnavailableRef.current || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return false;
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try { return await saveRowsOnce(rows); }
    finally { assignmentSavePending.current = false; setAssignmentSaving(false); }
  }

  async function saveRowsOnce(rows) {
    if (!teachersLoaded || teachersError) { showToast('Data guru belum tersedia. Muat ulang halaman dan coba lagi.', 'warning'); return false; }
    const assignments = rows.map(row => {
      const kode = String(row.kode ?? '').trim().toLowerCase();
      const nama = String(row.nama ?? '').trim();
      const classId = String(row.kelas ?? '').trim().toUpperCase();
      const subject = findAssignmentSubject(allMapel, row.mapel, row.subjectCodeOnly);
      if (!/^[0-9]{1,16}$/.test(kode) || !nama || !allClasses.some(item => item.id === classId) || !subject) return null;
      return { kode, nama, classId, subjectKey: subject.key };
    });
    const invalidIndex = assignments.findIndex(item => !item || teachersList.some(t => t.isAdmin && t.username === item?.kode));
    if (!assignments.length || invalidIndex >= 0) {
      const row = rows[invalidIndex];
      const location = row?.rowNumber ? ` pada baris ${row.rowNumber}` : '';
      showToast(`Periksa kode guru, nama, rombel, dan kode mapel aktif${location}.`, 'warning');
      return false;
    }
    const confirmedNames = new Set();
    for (const row of assignments) {
      const teacher = teachersList.find(item => item.kodeKurikulum === row.kode);
      if (!teacher) continue;
      if (teacherNameIdentity(teacher.nama) !== teacherNameIdentity(row.nama)) {
        const key = `${row.kode}\0${row.nama}`;
        if (!confirmedNames.has(key)) {
          const confirmed = await dialog.open({ title: 'Periksa Nama Guru', message: `Kode ${row.kode} terdaftar atas nama ${teacher.nama}. Data yang dimasukkan bernama ${row.nama}. Gunakan guru yang terdaftar untuk penugasan ini?`, confirmLabel: 'Gunakan Guru Terdaftar' });
          if (!confirmed) return false;
          confirmedNames.add(key);
        }
      }
      row.nama = teacher.nama;
    }
    if (accountStatus !== 'ready') {
      showToast('Daftar akun guru belum tersedia. Muat ulang halaman dan coba lagi.', 'warning');
      return false;
    }
    const resolved = new Map();
    for (const row of assignments) {
      if (resolved.has(row.kode)) {
        if (resolved.get(row.kode).name !== normalizeTeacherName(row.nama)) {
          showToast(`Kode guru ${row.kode} memiliki lebih dari satu nama.`, 'warning');
          return false;
        }
        continue;
      }
      const matches = teacherAccountsByIdentity(accounts, row.nama);
      let match = matches.find(account => account.kode === row.kode);
      const existing = teachersList.find(teacher => teacher.kodeKurikulum === row.kode) || teachersList.find(teacher => teacher.username === row.kode);
      if (existing?.kodeGuru) {
        match = accounts.find(account => account.kode === existing.kodeGuru);
        if (!match || teacherNameIdentity(match.nama_guru) !== teacherNameIdentity(row.nama)) {
          showToast(`Nama atau akun untuk kode ${row.kode} tidak sesuai.`, 'warning');
          return false;
        }
      } else if (!match && matches.length === 1) match = matches[0];
      else if (!match && matches.length > 1) {
        const choices = matches.map((account, index) => `${index + 1}. ${account.nama_guru} (kode: ${account.kode})`).join('\n');
        const answer = await dialog.open({ title: 'Pilih Akun Guru', message: `Nama ${row.nama} cocok dengan beberapa akun.\n${choices}`, input: 'Nomor guru', confirmLabel: 'Pilih Guru' });
        if (answer === null) return false;
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || !matches[index]) { showToast('Pilihan guru tidak valid; penugasan belum disimpan.', 'warning'); return false; }
        match = matches[index];
      }
      if (match && [...resolved.values()].some(item => item.code === match.kode)) {
        showToast('Satu akun guru tidak dapat dikaitkan dengan beberapa kode guru dalam impor yang sama.', 'warning');
        return false;
      }
      resolved.set(row.kode, { name: normalizeTeacherName(row.nama), code: match?.kode });
    }
    const pending = assignments.map(row => ({ kode: row.kode, nama: row.nama, rombel: row.classId, mapel_kode: row.subjectKey, kode_guru: resolved.get(row.kode).code || '' }));
    for (;;) {
      if (teachersUnavailableRef.current) { showToast('Data guru sedang diperbarui. Periksa kembali sebelum menyimpan.', 'warning'); return false; }
      try {
        await saveSubjectTeacherAssignments(schoolSettings.tahunAjaran, schoolSettings.semester, pending);
        refreshTeachers();
        await rememberNewAccounts([]);
        break;
      } catch (error) {
        if (markUncertain(error)) return false;
        const { candidates, row } = error.details || {};
        if (!Array.isArray(candidates) || !candidates.length || !pending[row - 1]) { showToast(error.message || 'Penugasan belum disimpan.', 'warning'); return false; }
        const choices = candidates.map((item, index) => `${index + 1}. ${item.nama} (kode: ${item.kode})`).join('\n');
        const answer = await dialog.open({ title: 'Pilih Guru', message: `Nama pada baris ${row} cocok dengan beberapa guru.\n${choices}`, input: 'Nomor guru', confirmLabel: 'Pilih Guru' });
        if (answer === null) return false;
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || !candidates[index]) { showToast('Pilihan guru tidak valid.', 'warning'); return false; }
        const code = pending[row - 1].kode;
        pending.filter(item => item.kode === code).forEach(item => { item.kode_guru = candidates[index].kode; });
      }
    }
    setForm(empty);
    showToast('Penugasan guru berhasil disimpan.', 'success');
    return true;
  }

  async function handleRemoveAssignment(teacherUsername, classId, subjectKey) {
    if (teachersUnavailableRef.current || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    const assignment = teachersList.find(teacher => teacher.username === teacherUsername)?.assignments?.find(item => item.classId === classId && item.subjectKey === subjectKey);
    if (!assignment?.id) { showToast('Penugasan belum tersedia di server.', 'warning'); return; }
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try {
      await deleteSubjectTeacherAssignment(assignment.id);
      refreshTeachers(); setDeletingKey(null); showToast('Penugasan berhasil dihapus.', 'info');
    } catch (error) { if (!markUncertain(error)) showToast(error.message || 'Penugasan belum dihapus.', 'warning'); }
    finally { assignmentSavePending.current = false; setAssignmentSaving(false); }
  }

  async function handleDeleteSelectedAssignments(teacher, keys) {
    if (teachersUnavailableRef.current || bulkDeletePending.current || assignmentSavePending.current || assignmentUncertainRef.current) return;
    const chosen = (teacher.assignments || []).filter(item => keys.includes([teacher.username, item.classId, item.subjectKey].join(':')));
    if (!chosen.length) return;
    bulkDeletePending.current = true;
    setBulkDeleting(true);
    try {
      if (!await dialog.open({ title: 'Hapus Penugasan Terpilih', message: `Hapus ${chosen.length} penugasan yang dipilih? Riwayat nilai yang sudah ada tetap disimpan.`, confirmLabel: 'Hapus Penugasan' })) return;
      if (teachersUnavailableRef.current) { showToast('Data guru sedang diperbarui. Periksa kembali penugasan sebelum menghapus.', 'warning'); return; }
      const result = await deleteTeacherAssignments(chosen, deleteSubjectTeacherAssignment);
      refreshTeachers();
      const remaining = [...result.failed, ...(result.uncertain ? [result.uncertain] : []), ...result.unprocessed];
      setSelectedDetailKeys(remaining.map(item => [teacher.username, item.classId, item.subjectKey].join(':')));
      if (result.uncertain) {
        assignmentUncertainRef.current = true;
        setAssignmentUncertain(true);
        showToast(`${result.deleted} berhasil, ${result.failed.length} ditolak, 1 belum pasti, dan ${result.unprocessed.length} belum diproses. Muat ulang dan periksa penugasan.`, 'warning');
      } else if (result.failed.length) showToast(`${result.deleted} berhasil, ${result.failed.length} gagal. ${result.failed[0].message || 'Periksa kembali.'}`, 'warning');
      else showToast(`${result.deleted} penugasan berhasil dihapus.`, 'success');
    } finally { bulkDeletePending.current = false; setBulkDeleting(false); }
  }

  async function handleUpdateAssignment(event) {
    event.preventDefault();
    if (teachersUnavailableRef.current || !editing || assignmentUncertainRef.current || bulkDeletePending.current || assignmentSavePending.current) return;
    if (editingConflict || editingTeachersRef.current !== currentTeachersRef.current) { showToast('Daftar guru telah diperbarui. Tutup dan buka kembali edit penugasan.', 'warning'); return; }
    assignmentSavePending.current = true;
    setAssignmentSaving(true);
    try { await updateAssignmentOnce(); }
    finally { assignmentSavePending.current = false; setAssignmentSaving(false); }
  }

  async function updateAssignmentOnce() {
    const { teacherUsername, oldSubjectKey, nama, mapel, classIds } = editing;
    if (!nama.trim() || !allMapel.some(subject => subject.key === mapel) ||
      !classIds.length || classIds.some(id => !allClasses.some(item => item.id === id))) {
      showToast('Isi nama guru dan mapel, lalu pilih minimal satu rombel yang tersedia.', 'warning');
      return;
    }
    if (accountStatus !== 'ready') {
      showToast('Daftar akun guru belum tersedia. Muat ulang halaman dan coba lagi.', 'warning');
      return;
    }
    const currentTeacher = teachersList.find(teacher => teacher.username === teacherUsername);
    let linkedCode = currentTeacher?.kodeGuru;
    if (!linkedCode) {
      const matches = teacherAccountsByIdentity(accounts, nama);
      const sameCode = matches.find(account => account.kode === teacherUsername);
      let match = sameCode || (matches.length === 1 ? matches[0] : undefined);
      if (!match && matches.length > 1) {
        const choices = matches.map((account, index) => `${index + 1}. ${account.nama_guru} (kode: ${account.kode})`).join('\n');
        const answer = await dialog.open({ title: 'Pilih Akun Guru', message: `Nama ${nama} cocok dengan beberapa akun.\n${choices}`, input: 'Nomor guru', confirmLabel: 'Pilih Guru' });
        if (answer === null) return;
        const index = Number(answer) - 1;
        if (!Number.isInteger(index) || !matches[index]) { showToast('Pilihan guru tidak valid; penugasan belum disimpan.', 'warning'); return; }
        match = matches[index];
      }
      if (match && teachersList.some(teacher => teacher.username !== teacherUsername && teacher.kodeGuru === match.kode)) {
        showToast('Akun tersebut sudah dikaitkan dengan kode guru lain.', 'warning');
        return;
      }
      linkedCode = match?.kode;
    }
    const rows = [...new Set(classIds)].map(rombel => ({ kode: teacherUsername, kode_guru: linkedCode || teacherUsername, nama: nama.trim(), rombel, mapel_kode: mapel }));
    if (teachersUnavailableRef.current || editingTeachersRef.current !== currentTeachersRef.current) { showToast('Daftar guru telah diperbarui. Tutup dan buka kembali edit penugasan.', 'warning'); return; }
    try {
      const expectedIds = (currentTeacher?.assignments || []).filter(item => item.subjectKey === oldSubjectKey).map(item => item.id);
      await saveSubjectTeacherAssignments(schoolSettings.tahunAjaran, schoolSettings.semester, rows, linkedCode || teacherUsername, oldSubjectKey, expectedIds);
      refreshTeachers(); await rememberNewAccounts([]);
      setEditing(null);
      showToast('Penugasan guru berhasil diperbarui.', 'success');
    } catch (error) {
      if (!markUncertain(error)) {
        if (error.status === 422 && error.message === 'Penugasan telah berubah; muat ulang sebelum menyimpan.') {
          setEditingConflict(true);
          refreshTeachers();
        }
        showToast(error.message || 'Penugasan belum disimpan.', 'warning');
      }
    }
  }

  async function importFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setImportFileName('');
    setImportRows([]);
    try {
      const rows = readTeacherAssignmentRows(XLSX, await file.arrayBuffer());
      setImportFileName(file.name);
      setImportRows(rows);
      showToast(rows.length ? `Berhasil membaca ${rows.length} baris dari file Excel.` : 'Lembar penugasan belum diisi.', 'info');
    } catch (error) {
      showToast(error.message || 'File Excel tidak dapat dibaca.', 'warning');
    }
  }

  async function handleApplyImport() {
    if (!importRows.length) {
      showToast('Pilih file Excel terlebih dahulu.', 'warning');
      return;
    }
    if (await saveRows(importRows)) {
      setImportFileName('');
      setImportRows([]);
      setIsImportModalOpen(false);
    }
  }

  function downloadTemplate() {
    return downloadTeacherAssignmentTemplate({ classes: allClasses, subjects: allMapel, schoolSettings }, showToast);
  }

  const availableSections = [...new Set(
    allClasses.filter(c => !levelFilter || c.tingkat === levelFilter).map(c => c.id.slice(1))
  )];
  const subjectCatalog = readSubjectCatalog(serverSubjectCatalog);
  const catalogByKey = new Map(subjectCatalog.map(subject => [subject.id, subject]));
  const activeSubjectKeys = new Set(allMapel.map(subject => subject.key));
  const effectiveSubjectFilter = catalogByKey.has(subjectFilter) ? subjectFilter : '';

  const visible = filterTeacherRows(teachersList, { search, level: levelFilter, section: classFilter, subject: effectiveSubjectFilter });

  const totalGuru = new Set(visible.map(r => r.teacher.username)).size;
  const totalPenugasan = visible.reduce((total, row) => total + row.matching.length, 0);
  const safePage = Math.min(currentPage, Math.max(1, Math.ceil(visible.length / pageSize)));
  const startIndex = (safePage - 1) * pageSize;
  const pageRows = visible.slice(startIndex, startIndex + pageSize);
  const detailTeacher = teachersList.find(teacher => !teacher.isAdmin && teacher.username === detailTeacherCode);

  function openEdit(teacher, subjectKey = '') {
    setDeletingKey(null);
    setDetailTeacherCode(null);
    const selectedSubject = subjectKey || (teacher.assignments || []).find(item => activeSubjectKeys.has(item.subjectKey))?.subjectKey || '';
    editingTeachersRef.current = teachersList;
    setEditingConflict(false);
    setEditing({
      teacherUsername: teacher.username,
      oldSubjectKey: selectedSubject,
      nama: teacher.nama,
      mapel: activeSubjectKeys.has(selectedSubject) ? selectedSubject : '',
      classIds: [...new Set((teacher.assignments || [])
        .filter(assignment => assignment.subjectKey === selectedSubject && allClasses.some(c => c.id === assignment.classId))
        .map(assignment => assignment.classId))],
    });
  }

  function changePage(page) {
    setCurrentPage(page);
    if (tableViewportRef.current) tableViewportRef.current.scrollTop = 0;
  }

  return (
    <div className="space-y-4">
      {dialog.modal}
      {assignmentUncertain && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Hasil perubahan belum dapat dipastikan. Muat ulang halaman dan periksa data guru serta penugasan sebelum mengubah data lagi.</p>}
      {!teachersLoaded && <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">Memuat data guru dan penugasan. Tunggu sebelum mengubah data.</p>}

      {/* Header */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          label="Data Master"
          title="Penugasan Guru Mata Pelajaran"
          description="Kelola penugasan mata pelajaran di satu atau beberapa rombel. Tambahkan lewat formulir atau impor dari Excel."
        />

        {/* Statistik Ringkas */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200/80 p-3 rounded-xl text-xs">
          <div>
            <span className="text-slate-400 block text-[10px]">Total Guru Mapel:</span>
            <span className="font-bold text-slate-800">{teachersList.filter(t => !t.isAdmin).length} Guru</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Total Penugasan:</span>
            <span className="font-bold text-brand-700">
              {teachersList.filter(t => !t.isAdmin).reduce((s, t) => s + (t.assignments?.length ?? 0), 0)} Penugasan
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Ditampilkan (Guru):</span>
            <span className="font-bold text-slate-800">{totalGuru} Guru</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Ditampilkan (Tugas):</span>
            <span className="font-bold text-slate-800">{totalPenugasan} Penugasan</span>
          </div>
        </div>
      </div>

      {/* Toolbar Filter & Action */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            aria-label="Kelas"
            className="module-control"
            value={levelFilter}
            onChange={event => {
              setLevelFilter(event.target.value);
              setClassFilter('');
              changePage(1);
            }}
          >
            <option value="">Kelas</option>
            {['7', '8', '9'].map(l => <option key={l} value={l}>{l}</option>)}
          </select>
          
          <select
            aria-label="Bagian"
            className="module-control"
            value={classFilter}
            onChange={event => {
              setClassFilter(event.target.value);
              changePage(1);
            }}
          >
            <option value="">Bagian</option>
            {availableSections.map(sec => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter mata pelajaran"
            className="module-control min-w-0 max-w-full"
            value={effectiveSubjectFilter}
            onChange={event => {
              setSubjectFilter(event.target.value);
              changePage(1);
            }}
          >
            <option value="">Semua Mapel</option>
            {subjectCatalog.map(subject => (
              <option key={subject.id} value={subject.id}>
                {`${subject.code} · ${subject.name}${activeSubjectKeys.has(subject.id) ? '' : ' (Nonaktif)'}`}
              </option>
            ))}
          </select>
          
          <ModuleSearch
            aria-label="Cari guru"
            placeholder="Cari nama atau kode guru..."
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              changePage(1);
            }}
          />
        </div>

        <div aria-label="Aksi penugasan guru" className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0">
          <button type="button" className="module-control font-bold" disabled={teachersUnavailable || !visible.length} onClick={() => { setExportCredentials(false); setExportOpen(true); }}>Unduh Excel</button>
          <button type="button" className="module-control font-bold text-rose-700" disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain || !selectedTeachers.length} onClick={deleteSelectedTeachers}>Hapus Terpilih ({selectedTeachers.length})</button>
          <button className="module-control inline-flex items-center gap-1.5 font-bold text-brand-700"
            type="button" disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain} onClick={() => { setNewTeacher({ kode: '', nama: '' }); setIsTeacherModalOpen(true); }}
            aria-label="Tambah Guru Mapel">
            <i aria-hidden="true" className="fa-solid fa-user-plus" /><span>Tambah Guru</span>
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="primary"
            type="button"
            disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain}
            onClick={() => { setForm(empty); setIsAddModalOpen(true); }}
            data-tooltip="Tambah Penugasan Guru"
            aria-label="Tambah Penugasan Guru"
          >
            <i aria-hidden="true" className="fa-solid fa-plus" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="info"
            type="button"
            disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain}
            onClick={() => { setImportFileName(''); setImportRows([]); setIsImportModalOpen(true); }}
            data-tooltip="Impor Penugasan Excel"
            aria-label="Impor Penugasan Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
          </button>
        </div>
      </div>

      {/* Tabel Penugasan */}
      {teachersError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">Data guru gagal dimuat: {teachersError}</p>}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-chalkboard-user text-brand-400"></i>
            <span>Daftar Penugasan Guru Mapel ({totalPenugasan} penugasan dari {totalGuru} guru)</span>
          </div>
          <span className="text-slate-400 text-[11px] font-mono">*Gunakan tombol + atau impor pada toolbar di atas</span>
        </div>

        <div ref={tableViewportRef} className="overflow-x-auto custom-scrollbar max-h-[560px]">
          <table className="module-table-compact w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold sticky top-0 z-10 border-b border-slate-300">
              <tr>
                <th className="w-10 text-center"><input type="checkbox" aria-label="Pilih semua guru di halaman" checked={pageRows.length > 0 && pageRows.every(({ teacher }) => selectedTeachers.includes(teacher.id))} onChange={() => setSelectedTeachers(previous => pageRows.every(({ teacher }) => previous.includes(teacher.id)) ? previous.filter(id => !pageRows.some(({ teacher }) => teacher.id === id)) : [...new Set([...previous, ...pageRows.map(({ teacher }) => teacher.id)])])} /></th>
                <th className="text-center w-10">No</th>
                <th className="w-24">KODE</th>
                <th>NAMA GURU</th>
                <th>Username</th>
                <th>Password</th>
                <th className="text-center">PENUGASAN</th>
                <th className="text-center w-28">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visible.length === 0 ? (
                <tr><td colSpan="8" className="py-8 text-center text-slate-400"><i className="fa-solid fa-inbox text-2xl mb-1 block" />{!teachersLoaded ? 'Memuat data guru...' : teachersError ? 'Data guru belum tersedia.' : 'Tidak ada guru yang sesuai dengan filter.'}</td></tr>
              ) : pageRows.map(({ teacher, matching }, idx) => (
                <tr key={teacher.username} className="hover:bg-brand-50/40 transition text-slate-700">
                  <td className="text-center"><input type="checkbox" aria-label={`Pilih ${teacher.nama}`} checked={selectedTeachers.includes(teacher.id)} onChange={() => setSelectedTeachers(previous => previous.includes(teacher.id) ? previous.filter(id => id !== teacher.id) : [...previous, teacher.id])} /></td>
                  <td className="text-center font-mono font-semibold text-slate-500">{startIndex + idx + 1}</td>
                  <td className="font-mono text-[11px] text-slate-500">{teacher.kodeKurikulum || '—'}</td>
                  <td className="font-bold text-slate-800"><div className="flex items-center gap-1.5"><i className="fa-solid fa-chalkboard-user text-slate-400 text-xs" /><span>{teacher.nama}</span></div></td>
                  <TeacherAccountCells account={teacherAccountForAssignment(teacher, accounts, teachersList)} status={accountStatus} />
                  <td className="text-center text-slate-600">{matching.length} penugasan{(levelFilter || classFilter || effectiveSubjectFilter) ? ' sesuai filter' : ''}</td>
                  <td className="text-center"><div className="flex justify-center gap-1"><button data-module-action data-action-tone="info" type="button" onClick={() => { setDeletingKey(null); setSelectedDetailKeys([]); setDetailTeacherCode(teacher.username); }} data-tooltip="Detail Penugasan" aria-label={`Detail penugasan ${teacher.nama}`}><i aria-hidden="true" className="fa-solid fa-list" /></button><button data-module-action data-action-tone="info" type="button" disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain || !(teacher.assignments || []).some(item => activeSubjectKeys.has(item.subjectKey))} onClick={() => openEdit(teacher)} data-tooltip="Edit Penugasan" aria-label={`Edit penugasan ${teacher.nama}`}><i aria-hidden="true" className="fa-solid fa-pen" /></button><button data-module-action data-action-tone="danger" type="button" disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain} onClick={() => handleDeleteTeacher(teacher)} data-tooltip="Hapus Guru dan Akun" aria-label={`Hapus guru dan akun ${teacher.nama}`}><i aria-hidden="true" className="fa-solid fa-trash" /></button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ModulePagination
          totalItems={visible.length}
          pageSize={pageSize}
          onPageSizeChange={size => {
            setPageSize(size);
            changePage(1);
          }}
          currentPage={safePage}
          onPageChange={changePage}
          itemLabel="guru"
        />
      </div>

      {/* Detail menampilkan semua penugasan, termasuk yang tersembunyi filter tabel. */}
      {exportOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4"><section role="dialog" aria-modal="true" aria-labelledby="export-guru-title" className="module-panel w-full max-w-md space-y-4 text-xs"><h2 id="export-guru-title" className="text-base font-black">Unduh Data Guru</h2><p>{selectedTeachers.length ? `${selectedTeachers.length} guru terpilih akan diunduh.` : 'Semua guru sesuai filter akan diunduh.'}</p><label className="flex items-center gap-2"><input type="checkbox" checked={exportCredentials} disabled={accountStatus !== 'ready'} onChange={event => setExportCredentials(event.target.checked)} /> Sertakan username dan password</label><div className="flex justify-end gap-2 border-t pt-3"><button type="button" className="module-control" onClick={() => setExportOpen(false)}>Batal</button><button type="button" className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white" onClick={exportTeachers}>Unduh Excel</button></div></section></div>}
      {detailTeacher && (() => {
        const detailAssignments = detailTeacher.assignments || [];
        const allDetailKeys = detailAssignments.map(({ classId, subjectKey }) => [detailTeacher.username, classId, subjectKey].join(':'));
        const isAllDetailSelected = allDetailKeys.length > 0 && allDetailKeys.every(key => selectedDetailKeys.includes(key));
        const selectedCount = allDetailKeys.filter(key => selectedDetailKeys.includes(key)).length;

        const toggleAllDetail = () => {
          setSelectedDetailKeys(isAllDetailSelected ? [] : allDetailKeys);
        };

        const toggleDetailRow = (rowKey) => {
          setSelectedDetailKeys(prev =>
            prev.includes(rowKey) ? prev.filter(key => key !== rowKey) : [...prev, rowKey]
          );
        };

        const toggleSubjectGroup = (groupKeys) => {
          const allGroupSelected = groupKeys.length > 0 && groupKeys.every(key => selectedDetailKeys.includes(key));
          setSelectedDetailKeys(prev =>
            allGroupSelected
              ? prev.filter(key => !groupKeys.includes(key))
              : [...new Set([...prev, ...groupKeys])]
          );
        };

        const subjectGroups = [];
        const groupMap = new Map();
        detailAssignments.forEach(({ classId, subjectKey }) => {
          if (!groupMap.has(subjectKey)) {
            const group = {
              subjectKey,
              subjectName: catalogByKey.get(subjectKey)?.name || subjectKey,
              isActive: activeSubjectKeys.has(subjectKey),
              items: [],
            };
            groupMap.set(subjectKey, group);
            subjectGroups.push(group);
          }
          groupMap.get(subjectKey).items.push({
            classId,
            subjectKey,
            rowKey: [detailTeacher.username, classId, subjectKey].join(':'),
          });
        });

        return (
        <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
          <div role="dialog" aria-modal="true" aria-labelledby="detail-guru-heading" className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 p-4 pb-3 sm:px-5 sm:pt-5">
              <div><p className="text-[10px] font-bold uppercase text-brand-600">Detail Penugasan</p><h2 id="detail-guru-heading" className="mt-0.5 text-base font-black text-slate-800">{detailTeacher.nama}</h2><p className="mt-0.5 text-xs text-slate-500">Kode: {detailTeacher.kodeKurikulum || '—'} · Semua kelas dan mata pelajaran</p></div>
              <button data-module-action data-action-variant="soft" data-action-tone="neutral" type="button" onClick={() => { setDetailTeacherCode(null); setDeletingKey(null); setSelectedDetailKeys([]); }} data-tooltip="Tutup Detail" aria-label="Tutup Detail"><i aria-hidden="true" className="fa-solid fa-xmark" /></button>
            </div>
            {assignmentUncertain && <p role="alert" className="mx-4 mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Hasil penghapusan belum pasti. Tutup detail, muat ulang halaman dan periksa penugasan sebelum mencoba lagi.</p>}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400/80">

            {!subjectGroups.length ? (
              <div className="rounded-xl border border-slate-200 py-8 text-center text-xs text-slate-400">
                Belum ada penugasan.
              </div>
            ) : (
              <div className="space-y-3">
                {subjectGroups.map(group => {
                  const groupKeys = group.items.map(item => item.rowKey);
                  const groupSelectedKeys = groupKeys.filter(key => selectedDetailKeys.includes(key));
                  const groupSelectedCount = groupSelectedKeys.length;
                  const isGroupSelected = groupKeys.length > 0 && groupSelectedCount === groupKeys.length;
                  const colCount = group.items.length > 10 ? 3 : group.items.length > 5 ? 2 : 1;
                  const chunkSize = Math.ceil(group.items.length / colCount);
                  const chunks = Array.from({ length: colCount }, (_, colIdx) =>
                    group.items.slice(colIdx * chunkSize, (colIdx + 1) * chunkSize)
                  ).filter(chunk => chunk.length > 0);

                  return (
                    <div key={group.subjectKey} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                        <label className="flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isGroupSelected}
                            onChange={() => toggleSubjectGroup(groupKeys)}
                            aria-label={`Pilih semua kelas mapel ${group.subjectName}`}
                            className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                          />
                          <span className="text-[11px] font-semibold text-slate-500">Mapel:</span>
                          <span className="font-bold text-slate-800">{group.subjectName}</span>
                          {!group.isActive && (
                            <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">Nonaktif</span>
                          )}
                          <span className="rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                            {group.items.length} kelas
                          </span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={teachersUnavailable || groupSelectedCount === 0 || bulkDeleting || assignmentSaving || assignmentUncertain}
                            onClick={() => handleDeleteSelectedAssignments(detailTeacher, groupSelectedKeys)}
                            data-tooltip={groupSelectedCount > 0 ? `${groupSelectedCount} penugasan terpilih` : 'Centang data untuk menghapus'}
                            aria-label={groupSelectedCount > 0 ? `Hapus ${groupSelectedCount} penugasan terpilih` : 'Hapus penugasan terpilih'}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-xs text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
                          >
                            <i aria-hidden="true" className="fa-solid fa-trash" />
                          </button>
                        </div>
                      </div>

                      <div className={`grid grid-cols-1 gap-2 p-2.5 ${colCount === 3 ? 'md:grid-cols-2 lg:grid-cols-3' : colCount === 2 ? 'md:grid-cols-2' : ''}`}>
                        {chunks.map((chunk, chunkIdx) => {
                          const chunkKeys = chunk.map(item => item.rowKey);
                          const isChunkSelected = chunkKeys.length > 0 && chunkKeys.every(key => selectedDetailKeys.includes(key));
                          return (
                          <div key={chunkIdx} className="overflow-x-auto rounded-lg border border-slate-200">
                            <table className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
                              <thead className="bg-slate-100 text-[11px] font-bold">
                                <tr>
                                  <th scope="col" className="w-8 text-center">
                                    <input
                                      type="checkbox"
                                      checked={isChunkSelected}
                                      onChange={() => toggleSubjectGroup(chunkKeys)}
                                      aria-label={`Pilih semua kelas pada tabel ${chunkIdx + 1}`}
                                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                                    />
                                  </th>
                                  <th scope="col" className="w-10 text-center">No</th>
                                  <th scope="col">Kelas</th>
                                  <th scope="col" className="w-16 text-center">Aksi</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200">
                                {chunk.map(({ classId, subjectKey, rowKey }, itemIdx) => {
                                  const rowNumber = chunkIdx * chunkSize + itemIdx + 1;
                                  const isChecked = selectedDetailKeys.includes(rowKey);
                                  return (
                                    <tr key={rowKey} className={isChecked ? 'bg-brand-50/40' : 'hover:bg-slate-50'}>
                                      <td className="text-center">
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => toggleDetailRow(rowKey)}
                                          aria-label={`Pilih ${classId}`}
                                          className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                                        />
                                      </td>
                                      <td className="text-center font-mono text-slate-500">{rowNumber}</td>
                                      <td className="font-bold text-brand-700">{classId}</td>
                                      <td>
                                        <div className="flex items-center justify-center gap-1">
                                          {deletingKey === rowKey ? (
                                            <>
                                              <button type="button" disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain} onClick={() => handleRemoveAssignment(detailTeacher.username, classId, subjectKey)} data-tooltip="Konfirmasi Hapus" aria-label={`Konfirmasi hapus ${classId}`} className="module-action border-rose-200 bg-rose-100 text-rose-700 hover:bg-rose-200"><i aria-hidden="true" className="fa-solid fa-check" /></button>
                                              <button type="button" onClick={() => setDeletingKey(null)} data-tooltip="Batal" aria-label="Batal hapus" className="module-action border-slate-200 bg-white text-slate-600 hover:bg-slate-100"><i aria-hidden="true" className="fa-solid fa-xmark" /></button>
                                            </>
                                          ) : (
                                            <button type="button" disabled={teachersUnavailable || bulkDeleting || assignmentSaving || assignmentUncertain} onClick={() => setDeletingKey(rowKey)} data-tooltip="Hapus Penugasan" aria-label={`Hapus ${classId}`} className="module-action border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"><i aria-hidden="true" className="fa-solid fa-trash" /></button>
                                          )}
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
              <button type="button" onClick={() => { setDetailTeacherCode(null); setDeletingKey(null); setSelectedDetailKeys([]); }} className="module-control">Tutup</button>
            </div>
          </div>
        </div>
        );
      })()}

      {isTeacherModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
          <div role="dialog" aria-modal="true" aria-labelledby="add-teacher-title" className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div><p className="text-[10px] font-bold uppercase text-brand-600">Data Guru</p><h2 id="add-teacher-title" className="text-base font-black text-slate-800">Tambah Guru Mapel</h2><p className="mt-1 text-xs text-slate-500">Tambahkan guru terlebih dahulu; penugasan kelas dan mata pelajaran diatur terpisah.</p></div>
              <button data-module-action data-action-variant="soft" data-action-tone="neutral" type="button" onClick={() => setIsTeacherModalOpen(false)} disabled={savingTeacher} aria-label="Tutup"><i aria-hidden="true" className="fa-solid fa-xmark" /></button>
            </div>
            <form className="space-y-3" onSubmit={handleAddTeacher}>
              {uncertainNotice}
              <label className="block space-y-1 text-xs font-bold text-slate-600"><span>Kode Guru</span><input required inputMode="numeric" pattern="[0-9]{1,16}" maxLength={16} className="module-control w-full" placeholder="Contoh: 35" value={newTeacher.kode} onChange={event => setNewTeacher({ ...newTeacher, kode: event.target.value })} /></label>
              <label className="block space-y-1 text-xs font-bold text-slate-600"><span>Nama Lengkap Guru</span><input required maxLength={160} className="module-control w-full" placeholder="Nama lengkap beserta gelar" value={newTeacher.nama} onChange={event => setNewTeacher({ ...newTeacher, nama: event.target.value })} /></label>
              <p className="text-xs text-slate-500">Jika guru sudah tercatat sebagai wali kelas, akun yang sama akan digunakan.</p>
              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3"><button type="button" className="module-control" disabled={savingTeacher} onClick={() => setIsTeacherModalOpen(false)}>Batal</button><button type="submit" disabled={teachersUnavailable || savingTeacher || assignmentUncertain} className="rounded-xl bg-brand-600 px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{savingTeacher ? 'Menyimpan...' : 'Simpan Guru'}</button></div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Penugasan Guru */}
      {editing && (
        <div className="fixed inset-0 z-[60] !mt-0 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <ModuleHeading
                compact
                label="Edit Data"
                title={`Edit Penugasan (${editing.nama})`}
                description="Perbarui semua rombel untuk penugasan mapel yang dibuka."
              />
              <button data-module-action data-action-variant="soft" data-action-tone="neutral"
                type="button"
                onClick={() => setEditing(null)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <form className="space-y-3" onSubmit={handleUpdateAssignment}>
              {uncertainNotice}
              {editingStale && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Daftar guru telah diperbarui. Tutup dan buka kembali edit penugasan untuk memeriksa data terbaru.</p>}
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-600 block">Nama Lengkap Guru</label>
                <input
                  required
                  aria-label="Nama guru"
                  className="module-control w-full"
                  placeholder="Nama lengkap guru"
                  value={editing.nama}
                  readOnly
                />
              </div>

              <TeacherAssignmentFields classes={allClasses} subjects={allMapel.filter(subject => (teachersList.find(teacher => teacher.username === editing.teacherUsername)?.assignments || []).some(item => item.subjectKey === subject.key))} value={editing} onChange={next => {
                if (next.mapel !== editing.mapel) {
                  const teacher = teachersList.find(item => item.username === editing.teacherUsername);
                  setEditing({ ...next, oldSubjectKey: next.mapel, classIds: [...new Set((teacher?.assignments || []).filter(item => item.subjectKey === next.mapel && allClasses.some(cls => cls.id === item.classId)).map(item => item.classId))] });
                } else setEditing(next);
              }} />
              {editing.oldSubjectKey && !activeSubjectKeys.has(editing.oldSubjectKey) && (
                <p className="text-xs text-slate-600">Mapel penugasan ini nonaktif. Pilih mapel aktif untuk menyimpan perubahan.</p>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={teachersUnavailable || editingStale || assignmentSaving || assignmentUncertain || !activeSubjectKeys.has(editing.mapel)}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>Simpan Perubahan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Tambah Penugasan Guru */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <ModuleHeading
                compact
                label="Penugasan Baru"
                title="Tambah Penugasan Guru Mapel"
                description="Masukkan data guru, pilih mata pelajaran, lalu centang semua rombel yang diampu."
              />
              <button data-module-action data-action-variant="soft" data-action-tone="neutral"
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            {uncertainNotice}
            <form
              className="space-y-3"
              onSubmit={async event => {
                event.preventDefault();
                const rows = form.classIds.map(kelas => ({ kode: form.kode, nama: form.nama, kelas, mapel: form.mapel }));
                if (await saveRows(rows)) setIsAddModalOpen(false);
              }}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">Kode Guru</label>
                  <select
                    required
                    aria-label="Kode guru"
                    className="module-control w-full"
                    value={form.kode}
                    onChange={event => {
                      const teacher = teachersList.find(item => item.kodeKurikulum === event.target.value);
                      setForm({ ...form, kode: teacher?.kodeKurikulum || '', nama: teacher?.nama || '', guruId: teacher ? String(teacher.id) : '', classIds: (teacher?.assignments || []).filter(item => item.subjectKey === form.mapel && allClasses.some(cls => cls.id === item.classId)).map(item => item.classId) });
                    }}
                  >
                    <option value="">Pilih kode guru</option>
                    {teachersList.filter(item => item.kodeKurikulum).sort((a, b) => Number(a.kodeKurikulum) - Number(b.kodeKurikulum)).map(item => <option key={item.id} value={item.kodeKurikulum}>{item.kodeKurikulum}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 block">Nama Lengkap Guru</label>
                  <select
                    required
                    aria-label="Nama guru"
                    className="module-control w-full"
                    value={form.guruId}
                    onChange={event => {
                      const teacher = teachersList.find(item => String(item.id) === event.target.value);
                      setForm({ ...form, kode: teacher?.kodeKurikulum || '', nama: teacher?.nama || '', guruId: teacher ? String(teacher.id) : '', classIds: (teacher?.assignments || []).filter(item => item.subjectKey === form.mapel && allClasses.some(cls => cls.id === item.classId)).map(item => item.classId) });
                    }}
                  >
                    <option value="">Pilih guru</option>
                    {teachersList.map(item => <option key={item.id} value={String(item.id)} disabled={!item.kodeKurikulum}>{item.nama}{item.kodeKurikulum ? ` (${item.kodeKurikulum})` : ' — belum memiliki kode'}</option>)}
                  </select>
                </div>
              </div>
              {teachersList.some(item => !item.kodeKurikulum) && <p className="text-xs text-slate-500">Guru yang belum memiliki kode kurikulum belum dapat dipilih.</p>}

              <TeacherAssignmentFields classes={allClasses} subjects={allMapel} value={form} lockedClassIds={(teachersList.find(item => String(item.id) === form.guruId)?.assignments || []).filter(item => item.subjectKey === form.mapel).map(item => item.classId)} onChange={next => {
                if (next.mapel !== form.mapel) {
                  const teacher = teachersList.find(item => String(item.id) === form.guruId);
                  setForm({ ...next, classIds: (teacher?.assignments || []).filter(item => item.subjectKey === next.mapel && allClasses.some(cls => cls.id === item.classId)).map(item => item.classId) });
                } else setForm(next);
              }} />
              <p className="text-[11px] text-slate-500">Rombel yang sudah ditugaskan tercentang dan hanya dapat diubah melalui tombol edit.</p>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={teachersUnavailable || assignmentSaving || assignmentUncertain}
                  className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>Simpan Penugasan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Import Excel Penugasan Guru */}
      {isImportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <ModuleHeading
                compact
                label="Impor Excel"
                title="Impor Penugasan Guru Mapel"
                description="Unggah file Excel (.xlsx) berisi daftar penugasan guru mata pelajaran."
              />
              <button data-module-action data-action-variant="soft" data-action-tone="neutral"
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                data-tooltip="Tutup Modal"
                aria-label="Tutup Modal"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            {uncertainNotice}
            <div className="module-upload">
              <input
                type="file"
                id="guru-mapel-excel-input"
                aria-label="Impor Penugasan Guru Excel"
                accept=".xlsx,.xls"
                onChange={importFile}
                className="sr-only"
              />
              <label htmlFor="guru-mapel-excel-input" className="cursor-pointer space-y-2 block">
                <div className="module-upload-icon">
                  <i className="fa-solid fa-file-arrow-up"></i>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-800">
                    {importFileName ? `${importFileName} (${importRows.length} baris)` : 'Pilih file Excel penugasan guru (.xlsx)'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Kode Guru, Nama Guru, Kelas, Bagian, dan Kode Mapel
                  </p>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <span className="text-slate-500">Pilih kelas dan bagian secara terpisah, lalu pilih kode mapel aktif.</span>
              <button data-module-action data-action-variant="soft" data-action-tone="success"
                type="button"
                onClick={downloadTemplate}
                data-tooltip="Unduh Template Excel"
                aria-label="Unduh Template Excel"
              >
                <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={teachersUnavailable || assignmentSaving || assignmentUncertain || !importRows.length}
                onClick={handleApplyImport}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
                <span>Impor Penugasan</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
