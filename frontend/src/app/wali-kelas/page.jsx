'use client';

import ModuleHeading from '@/components/common/ModuleHeading';
import ModulePagination from '@/components/common/ModulePagination';
import ModuleSearch from '@/components/common/ModuleSearch';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { readWaliPeriods, readWaliClasses, saveWaliAssignments } from '@/lib/authApi';
import { teacherAccountByName } from '@/lib/teacherAccounts';
import TeacherAccountCells, { useTeacherAccounts } from '@/components/auth/TeacherPasswordCell';
import ImportWaliKelasModal from '@/components/wali/ImportWaliKelasModal';
import * as XLSX from 'xlsx';
import useAppDialog from '@/components/common/useAppDialog';

export default function WaliKelasPage() {
  const {
    isSuperAdmin,
    currentUser,
    allClasses: contextClasses,
    schoolSettings,
    setClassesList,
    updateSingleWaliKelas,
    bulkImportWaliKelas,
    refreshTeachers,
    showToast
  } = useApp();
  const { accounts, status: accountStatus, rememberNewAccounts } = useTeacherAccounts(isSuperAdmin, false);
  const dialog = useAppDialog();

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [sectionFilter, setSectionFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const tableViewportRef = useRef(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState(null);
  const [addingWali, setAddingWali] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkRows, setBulkRows] = useState(null);
  const bulkBaseline = useRef(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [savingWali, setSavingWali] = useState(false);
  const savingWaliRef = useRef(false);
  const [serverClasses, setServerClasses] = useState([]);
  const [waliReady, setWaliReady] = useState(false);
  const [waliLoadError, setWaliLoadError] = useState(false);
  const [uncertainScopes, setUncertainScopes] = useState({});
  const [conflictScopes, setConflictScopes] = useState({});
  const scopeKey = `${currentUser?.id ?? ''}\0${schoolSettings.tahunAjaran}\0${schoolSettings.semester}`;
  const waliUncertain = Boolean(uncertainScopes[scopeKey]);
  const waliConflict = Boolean(conflictScopes[scopeKey]);
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const serverClassesRef = useRef(serverClasses);
  serverClassesRef.current = serverClasses;
  const editBaseline = useRef(null);
  const importBaseline = useRef(null);
  const mountedRef = useRef(false);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const editStale = Boolean(editingClass && (editBaseline.current?.classes !== serverClasses || editBaseline.current?.scope !== scopeKey));
  const importStale = Boolean(isImportModalOpen && (importBaseline.current?.classes !== serverClasses || importBaseline.current?.scope !== scopeKey));
  const allClasses = contextClasses.map(item => {
    const saved = serverClasses.find(row => row.kode === item.id);
    return { ...item, wali: saved?.wali || '', telp: saved?.telepon || '', waliKode: saved?.kode_guru || '' };
  });

  function applyServerClasses(result) {
    setServerClasses(result.rombel);
    setClassesList(previous => previous.map(item => {
      const saved = result.rombel.find(row => row.kode === item.id);
      return saved ? { ...item, wali: saved.wali || '', telp: saved.telepon || '', waliKode: saved.kode_guru || '' } : item;
    }));
  }

  async function currentPeriod(signal) {
    const result = await readWaliPeriods(signal);
    const period = result.periode.find(item =>
      item.tahun_ajaran === schoolSettings.tahunAjaran &&
      item.semester === String(schoolSettings.semester || '').toUpperCase() &&
      item.jenis === 'STS'
    );
    return period?.id || 0;
  }

  useEffect(() => {
    if (!isSuperAdmin) return;
    if (waliUncertain || waliConflict) { setWaliReady(false); return; }
    const controller = new AbortController();
    setWaliReady(false);
    setWaliLoadError(false);
    setServerClasses([]);
    currentPeriod(controller.signal)
      .then(id => id ? readWaliClasses(id, controller.signal) : { rombel: [] })
      .then(result => {
        if (controller.signal.aborted) return;
        applyServerClasses(result);
        setWaliReady(true);
      })
      .catch(error => {
        if (!controller.signal.aborted && error.name !== 'AbortError') {
          setWaliLoadError(true);
          showToast('Data wali kelas belum dapat dimuat. Muat ulang halaman setelah koneksi tersedia.', 'warning');
        }
      });
    return () => controller.abort();
  // The period is selected by the existing report settings.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdmin, currentUser?.id, schoolSettings.tahunAjaran, schoolSettings.semester, setClassesList, waliUncertain, waliConflict]);

  async function saveToServer(rows, baseline = { classes: serverClasses, scope: scopeKey }) {
    if (savingWaliRef.current || !waliReady || waliUncertain || waliConflict) return false;
    if (!baseline || baseline.classes !== serverClassesRef.current || baseline.scope !== scopeRef.current) { showToast('Data wali atau periode berubah. Buka kembali formulir sebelum menyimpan.', 'warning'); return false; }
    savingWaliRef.current = true;
    setSavingWali(true);
    try {
      const periodId = await currentPeriod();
      if (!mountedRef.current) return false;
      if (baseline.classes !== serverClassesRef.current || baseline.scope !== scopeRef.current) { showToast('Data wali atau periode berubah. Buka kembali formulir sebelum menyimpan.', 'warning'); return false; }
      const pending = rows.map(row => {
        const current = baseline.classes.find(item => item.kode === row.rombel);
        return { ...row, kode_wali_asal: current?.kode_guru || '', nama_wali_asal: current?.wali || '', telepon_asal: current?.telepon || '' };
      });
      for (;;) {
        try {
          const result = await saveWaliAssignments(periodId, schoolSettings.tahunAjaran, schoolSettings.semester, pending);
          if (!mountedRef.current) return false;
          if (baseline.scope.split('\0', 1)[0] !== scopeRef.current.split('\0', 1)[0]) return false;
          if (baseline.scope !== scopeRef.current) { showToast('Penugasan tersimpan pada periode sebelumnya. Periksa kembali data periode tersebut.', 'warning'); return false; }
          refreshTeachers();
          await rememberNewAccounts(result.baru);
          if (!mountedRef.current) return false;
          if (baseline.scope.split('\0', 1)[0] !== scopeRef.current.split('\0', 1)[0]) return false;
          if (baseline.scope !== scopeRef.current) { showToast('Penugasan tersimpan pada periode sebelumnya. Periksa kembali data periode tersebut.', 'warning'); return false; }
          try {
            const savedPeriodId = periodId || await currentPeriod();
            const classes = savedPeriodId ? await readWaliClasses(savedPeriodId) : null;
            if (!mountedRef.current) return false;
            if (baseline.scope.split('\0', 1)[0] !== scopeRef.current.split('\0', 1)[0]) return false;
            if (baseline.scope !== scopeRef.current) { showToast('Penugasan tersimpan pada periode sebelumnya. Periksa kembali data periode tersebut.', 'warning'); return false; }
            return { classes };
          } catch {
            if (!mountedRef.current) return false;
            if (baseline.scope.split('\0', 1)[0] !== scopeRef.current.split('\0', 1)[0]) return false;
            if (baseline.scope !== scopeRef.current) { showToast('Penugasan tersimpan pada periode sebelumnya. Periksa kembali data periode tersebut.', 'warning'); return false; }
            setWaliReady(false);
            setWaliLoadError(true);
            showToast('Penugasan tersimpan, tetapi daftar server belum dapat dimuat ulang. Muat ulang halaman sebelum mengubah lagi.', 'warning');
            return { classes: null, pending };
          }
        } catch (error) {
          if (!mountedRef.current) return false;
          if (baseline.scope.split('\0', 1)[0] !== scopeRef.current.split('\0', 1)[0]) return false;
          if (baseline.scope !== scopeRef.current) {
            if (!error.status || error.status === 408 || error.status >= 500) setUncertainScopes(previous => ({ ...previous, [baseline.scope]: true }));
            showToast('Hasil perubahan pada periode sebelumnya perlu diperiksa sebelum mencoba lagi.', 'warning'); return false;
          }
          if (!error.status || error.status === 408 || error.status >= 500) {
            setUncertainScopes(previous => ({ ...previous, [baseline.scope]: true }));
            setWaliReady(false);
            showToast('Hasil penyimpanan belum dapat dipastikan. Muat ulang dan periksa penugasan sebelum mencoba lagi.', 'warning');
            return false;
          }
          if (error.status === 422 && error.message === 'Penugasan wali telah berubah; muat ulang sebelum menyimpan.') {
            setConflictScopes(previous => ({ ...previous, [baseline.scope]: true }));
            setWaliReady(false);
            showToast(error.message, 'warning');
            return false;
          }
          const { candidates, row } = error.details || {};
          if (!Array.isArray(candidates) || !candidates.length || !pending[row - 1]) throw error;
          const choices = candidates.map((item, index) => `${index + 1}. ${item.nama} (kode: ${item.kode})`).join('\n');
          const answer = await dialog.open({ title: 'Pilih Guru', message: `Nama wali pada baris ${row} cocok dengan beberapa guru.\n${choices}`, input: 'Nomor guru', confirmLabel: 'Pilih Guru' });
          if (!mountedRef.current || baseline.scope !== scopeRef.current) return false;
          if (answer === null) return false;
          const index = Number(answer) - 1;
          if (!Number.isInteger(index) || !candidates[index]) throw new Error('Pilihan guru tidak valid; penugasan belum disimpan.');
          pending[row - 1].guru_id = candidates[index].id;
        }
      }
    } catch (error) {
      if (!mountedRef.current) return false;
      if (baseline.scope.split('\0', 1)[0] !== scopeRef.current.split('\0', 1)[0]) return false;
      const prefix = error.details?.row ? `Baris ${error.details.row}: ` : '';
      showToast(prefix + (error.message || 'Penugasan belum dapat disimpan.'), 'warning');
      return false;
    } finally {
      savingWaliRef.current = false;
      if (mountedRef.current) setSavingWali(false);
    }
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
            Menu Penugasan Wali Kelas hanya tersedia untuk Administrator.
          </p>
        </div>
      </div>
    );
  }

  const availableSections = [...new Set(
    allClasses.filter(c => !levelFilter || c.tingkat === levelFilter).map(c => c.id.slice(1))
  )];
  const filteredClasses = allClasses.filter(c => {
    if (levelFilter && c.tingkat !== levelFilter) return false;
    if (sectionFilter && c.id.slice(1) !== sectionFilter) return false;
    if (search.trim() && ![c.nama, c.wali, c.telp].join(' ').toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });
  const safePage = Math.min(currentPage, Math.max(1, Math.ceil(filteredClasses.length / pageSize)));
  const startIndex = (safePage - 1) * pageSize;
  const pageClasses = filteredClasses.slice(startIndex, startIndex + pageSize);
  const targetClass = allClasses.find(c => c.id === editingClass?.targetClassId);
  const targetLevels = [...new Set(allClasses.map(c => c.tingkat))].sort();
  const targetSections = allClasses.filter(c => c.tingkat === editingClass?.targetLevel && (!addingWali || !c.wali));
  const isMovingAssignment = !addingWali && targetClass && targetClass.id !== editingClass.id;

  function changePage(page) {
    setCurrentPage(page);
    if (tableViewportRef.current) tableViewportRef.current.scrollTop = 0;
  }

  const handleSaveEditWali = async (e) => {
    e.preventDefault();
    if (!editingClass || !targetClass || editStale) return;
    const { id, wali, telp, targetClassId } = editingClass;
    if (!wali.trim()) { showToast('Nama wali kelas wajib diisi.', 'warning'); return; }
    if (addingWali) {
      if (targetClass.wali) { showToast('Kelas sudah memiliki wali. Gunakan tombol edit untuk mengubahnya.', 'warning'); return; }
      const saved = await saveToServer([{ rombel: targetClassId, nama: wali.trim(), telepon: telp.trim(), hanya_kosong: true }], editBaseline.current);
      if (saved) {
        if (saved.classes) applyServerClasses(saved.classes);
        else setServerClasses(previous => mergeSavedRows(previous, saved.pending));
        setEditingClass(null);
        setAddingWali(false);
        showToast(`Penugasan wali kelas ${targetClassId} berhasil disimpan.`, 'success');
      }
      return;
    }
    const rows = [{ rombel: targetClassId, nama: wali, telepon: telp?.trim() ?? '' }];
    if (targetClassId !== id) rows.push({ rombel: id, nama: targetClass.wali || '', telepon: targetClass.telp || '' });
    const saved = await saveToServer(rows, editBaseline.current);
    if (saved) {
      if (updateSingleWaliKelas(id, wali, telp, targetClassId)) {
        if (saved.classes) applyServerClasses(saved.classes);
        else setServerClasses(previous => mergeSavedRows(previous, saved.pending));
        setEditingClass(null);
      }
    }
  };

  const handleImportWali = async (items) => {
    if (importStale) return false;
    if (items.some(item => !allClasses.some(cls => cls.id === item.kelas))) { showToast('Ada kelas yang tidak tersedia di master kelas. Periksa file sebelum mengimpor.', 'warning'); return false; }
    const rows = items.map(item => ({ rombel: item.kelas, nama: item.wali, telepon: item.telp }));
    if (!rows.length) { showToast('Tidak ada rombel yang cocok untuk diimpor.', 'warning'); return false; }
    const saved = await saveToServer(rows, importBaseline.current);
    if (!saved) return false;
    bulkImportWaliKelas(items);
    if (saved.classes) applyServerClasses(saved.classes);
    else setServerClasses(previous => mergeSavedRows(previous, saved.pending));
    return true;
  };

  const openBulkEdit = () => {
    bulkBaseline.current = { classes: serverClasses, scope: scopeKey };
    setBulkRows(allClasses.filter(item => selectedIds.includes(item.id)).map(item => ({ rombel: item.id, nama: item.wali, telepon: item.telp })));
  };
  const saveBulkEdit = async event => {
    event.preventDefault();
    if (!bulkRows || bulkRows.some(row => !row.nama.trim())) { showToast('Nama wali kelas wajib diisi pada setiap baris.', 'warning'); return; }
    const rows = bulkRows.map(row => ({ ...row, nama: row.nama.trim(), telepon: row.telepon.trim() }));
    const saved = await saveToServer(rows, bulkBaseline.current);
    if (!saved) return;
    bulkImportWaliKelas(rows.map(row => ({ kelas: row.rombel, wali: row.nama, telp: row.telepon })));
    if (saved.classes) applyServerClasses(saved.classes);
    else setServerClasses(previous => mergeSavedRows(previous, saved.pending));
    setBulkRows(null); setSelectedIds([]); showToast('Penugasan wali kelas berhasil diperbarui.', 'success');
  };

  function mergeSavedRows(previous, rows) {
    const updated = previous.filter(item => !rows.some(row => row.rombel === item.kode));
    return [...updated, ...rows.map(row => ({ kode: row.rombel, wali: row.nama, telepon: row.telepon }))];
  }

  const handleDeleteWali = async (classId) => {
    const saved = await saveToServer([{ rombel: classId, nama: '', telepon: '' }]);
    if (!saved) return;
    if (saved.classes) applyServerClasses(saved.classes);
    else setServerClasses(previous => mergeSavedRows(previous, saved.pending));
    setSelectedIds(prev => prev.filter(id => id !== classId));
    setDeletingId(null);
    showToast(`Penugasan Wali Kelas ${classId} berhasil dihapus.`, 'info');
  };

  const visibleIds = pageClasses.map(c => c.id);
  const isAllVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));

  const toggleSelectAll = () => {
    setConfirmBulkDelete(false);
    if (isAllVisibleSelected) {
      setSelectedIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedIds(prev => [...new Set([...prev, ...visibleIds])]);
    }
  };

  const toggleSelectRow = (id) => {
    setConfirmBulkDelete(false);
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]));
  };

  const handleDeleteSelected = async () => {
    if (!selectedIds.length) return;
    const count = selectedIds.length;
    const saved = await saveToServer(selectedIds.map(rombel => ({ rombel, nama: '', telepon: '' })));
    if (!saved) return;
    if (saved.classes) applyServerClasses(saved.classes);
    else setServerClasses(previous => mergeSavedRows(previous, saved.pending));
    setSelectedIds([]);
    setConfirmBulkDelete(false);
    showToast(`${count} penugasan wali kelas berhasil dihapus.`, 'info');
  };

  const handleExportWaliExcel = () => {
    const wsData = [
      ['KELAS', 'WALI KELAS', 'NO TELPON'],
      ...allClasses.map(c => [c.nama, c.wali, c.telp])
    ];

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'PENUGASAN WALI KELAS');
    XLSX.writeFile(wb, 'DAFTAR_PENUGASAN_WALI_KELAS.xlsx');
    showToast('File penugasan wali kelas berhasil diexport ke Excel!', 'success');
  };

  return (
    <div className="space-y-4">
      {dialog.modal}
      {waliUncertain && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Hasil penyimpanan belum dapat dipastikan. Muat ulang halaman dan periksa penugasan sebelum mencoba lagi.</p>}
      {waliConflict && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Penugasan wali telah berubah. Muat ulang halaman dan periksa data sebelum mencoba lagi.</p>}
      {/* Header Info */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          label="Data Master"
          title="Penugasan Wali Kelas"
          description="Kelola penugasan guru wali kelas untuk seluruh rombel atau impor SK pembagian tugas dari Excel."
        />

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200/80 p-3 rounded-xl text-xs">
          <div>
            <span className="text-slate-400 block text-[10px]">Total Rombel:</span>
            <span className="font-bold text-slate-800">{allClasses.length} Kelas</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Ditampilkan:</span>
            <span className="font-bold text-brand-700">{filteredClasses.length} Kelas</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Tingkat 7 / 8 / 9:</span>
            <span className="font-bold text-slate-800">
              {allClasses.filter(c => c.tingkat === '7').length} / {allClasses.filter(c => c.tingkat === '8').length} / {allClasses.filter(c => c.tingkat === '9').length}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Status Data:</span>
            <span className={`font-bold ${waliUncertain || waliConflict || waliLoadError ? 'text-rose-700' : 'text-emerald-700'}`}>
              {waliUncertain ? 'Hasil belum pasti' : waliConflict ? 'Data berubah' : waliLoadError ? 'Gagal memuat data' : waliReady ? 'Sinkronisasi Aktif' : 'Memuat data'}
            </span>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            aria-label="Kelas"
            value={levelFilter}
            onChange={event => {
              setLevelFilter(event.target.value);
              setSectionFilter('');
              changePage(1);
            }}
            className="module-control"
          >
            <option value="">Kelas</option>
            {['7', '8', '9'].map(level => (
              <option key={level} value={level}>{level}</option>
            ))}
          </select>
          <select
            aria-label="Bagian"
            value={sectionFilter}
            onChange={event => {
              setSectionFilter(event.target.value);
              changePage(1);
            }}
            className="module-control"
          >
            <option value="">Bagian</option>
            {availableSections.map(sec => (
              <option key={sec} value={sec}>
                {sec}
              </option>
            ))}
          </select>
          <ModuleSearch
            aria-label="Cari wali kelas"
            placeholder="Cari kelas, nama wali, atau no. telp..."
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              changePage(1);
            }}
          />
        </div>

        <div aria-label="Aksi wali kelas" className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0">
          <button type="button" data-module-action data-action-variant="soft" data-action-tone="info" disabled={!waliReady || savingWali || !selectedIds.length} onClick={openBulkEdit} data-tooltip="Edit Terpilih" aria-label="Edit Terpilih"><i aria-hidden="true" className="fa-solid fa-pen-to-square" /></button>
          <button data-module-action data-action-variant="soft" data-action-tone="info"
            type="button"
            disabled={!waliReady || savingWali}
            onClick={() => {
              editBaseline.current = { classes: serverClasses, scope: scopeKey };
              setAddingWali(true);
              setEditingClass({ id: '', targetLevel: '', targetClassId: '', wali: '', telp: '' });
            }}
            data-tooltip="Tambah Penugasan Wali Kelas"
            aria-label="Tambah Penugasan Wali Kelas"
          >
            <i aria-hidden="true" className="fa-solid fa-plus" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="danger"
            type="button"
            disabled={!waliReady || savingWali || !selectedIds.length}
            onClick={() => setConfirmBulkDelete(true)}
            data-tooltip={selectedIds.length ? `Hapus Terpilih (${selectedIds.length})` : 'Pilih data untuk dihapus'}
            aria-label="Hapus Terpilih"
          >
            <i aria-hidden="true" className="fa-solid fa-trash" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="success"
            type="button"
            onClick={handleExportWaliExcel}
            disabled={!waliReady}
            data-tooltip="Ekspor Excel"
            aria-label="Ekspor Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="info"
            type="button"
            onClick={() => { importBaseline.current = { classes: serverClasses, scope: scopeKey }; setIsImportModalOpen(true); }}
            disabled={!waliReady || savingWali}
            data-tooltip="Impor Excel Wali Kelas"
            aria-label="Impor Excel Wali Kelas"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-up" />
          </button>
        </div>
      </div>

      {/* Konfirmasi Hapus Massal */}
      {bulkRows && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4"><form onSubmit={saveBulkEdit} role="dialog" aria-modal="true" aria-labelledby="bulk-wali-title" className="module-panel flex max-h-[90vh] w-full max-w-3xl flex-col gap-3 text-xs"><h2 id="bulk-wali-title" className="text-base font-black">Edit Wali Kelas Terpilih</h2><div className="min-h-0 overflow-auto"><table className="w-full text-left"><thead><tr><th>Kelas</th><th>Nama Wali Kelas</th><th>No. Telepon</th></tr></thead><tbody>{bulkRows.map((row, index) => <tr key={row.rombel} className="border-t"><td>{row.rombel}</td><td><input required maxLength={160} aria-label={`Nama wali ${row.rombel}`} className="module-control w-full" value={row.nama} disabled={savingWali} onChange={event => setBulkRows(previous => previous.map((item, i) => i === index ? { ...item, nama: event.target.value } : item))} /></td><td><input aria-label={`Telepon wali ${row.rombel}`} className="module-control w-full" value={row.telepon} disabled={savingWali} onChange={event => setBulkRows(previous => previous.map((item, i) => i === index ? { ...item, telepon: event.target.value } : item))} /></td></tr>)}</tbody></table></div><div className="flex justify-end gap-2 border-t pt-3"><button type="button" className="module-control" disabled={savingWali} onClick={() => setBulkRows(null)}>Batal</button><button type="submit" disabled={savingWali || waliUncertain || waliConflict} className="rounded-xl bg-brand-600 px-4 py-2 font-bold text-white disabled:opacity-50">Simpan Perubahan</button></div></form></div>}
      {confirmBulkDelete && selectedIds.length > 0 && (
        <div role="alert" className="bg-rose-50 border border-rose-200 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 font-semibold text-rose-800">
            <i className="fa-solid fa-triangle-exclamation text-rose-500"></i>
            <span>Hapus <strong>{selectedIds.length}</strong> penugasan wali kelas yang dipilih?</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button data-module-action data-action-variant="soft" data-action-tone="danger"
              type="button"
              disabled={savingWali}
              onClick={handleDeleteSelected}
              data-tooltip="Konfirmasi Hapus Terpilih"
              aria-label="Konfirmasi Hapus Terpilih"
            >
              <i aria-hidden="true" className="fa-solid fa-trash" />
            </button>
            <button data-module-action data-action-variant="soft" data-action-tone="neutral"
              type="button"
              onClick={() => setConfirmBulkDelete(false)}
              data-tooltip="Batal"
              aria-label="Batal"
            >
              <i aria-hidden="true" className="fa-solid fa-xmark" />
            </button>
          </div>
        </div>
      )}

      {/* Tabel Penugasan Wali Kelas */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-user-tie text-brand-400"></i>
            <span>Daftar Penugasan Wali Kelas ({filteredClasses.length} Kelas)</span>
          </div>
          <span className="text-slate-400 text-[11px] font-mono">
            *Klik tombol edit untuk mengubah guru yang ditugaskan
          </span>
        </div>

        <div ref={tableViewportRef} className="overflow-x-auto custom-scrollbar max-h-[560px]">
          <table className="module-table-compact w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold border-b border-slate-300 sticky top-0 z-10">
              <tr>
                <th className="text-center w-10">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua wali kelas di halaman ini"
                    disabled={!waliReady || savingWali || !visibleIds.length}
                    checked={isAllVisibleSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                  />
                </th>
                <th className="text-center w-10">No</th>
                <th className="text-center w-20 bg-brand-50 text-brand-900">Kelas</th>
                <th>Nama Lengkap Wali Kelas</th>
                <th>Username</th>
                <th>Password</th>
                <th className="font-mono">No. Telepon / WhatsApp</th>
                <th className="text-center w-28">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredClasses.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-8 text-center text-slate-400">
                    <i className="fa-solid fa-inbox text-2xl mb-1 block"></i>
                    Tidak ada kelas yang sesuai dengan filter.
                  </td>
                </tr>
              ) : pageClasses.map((cls, idx) => (
                <tr key={cls.id} className={`hover:bg-brand-50/40 transition text-slate-700 ${deletingId === cls.id ? 'bg-rose-50' : selectedIds.includes(cls.id) ? 'bg-brand-50/30' : ''}`}>
                  <td className="text-center">
                    <input
                      type="checkbox"
                      aria-label={`Pilih kelas ${cls.nama}`}
                      checked={selectedIds.includes(cls.id)}
                      disabled={!waliReady || savingWali}
                      onChange={() => toggleSelectRow(cls.id)}
                      className="rounded border-slate-300 text-brand-600 focus:ring-brand-500 cursor-pointer"
                    />
                  </td>
                  <td className="text-center font-mono font-semibold text-slate-500">{startIndex + idx + 1}</td>
                  <td className="text-center font-black text-brand-700 bg-brand-50/50">{cls.nama}</td>
                  <td className="font-bold text-slate-800">
                    <div className="flex items-center gap-1.5">
                      <i className="fa-solid fa-chalkboard-user text-slate-400 text-xs"></i>
                      <span>{cls.wali}</span>
                    </div>
                  </td>
                  <TeacherAccountCells account={cls.waliKode ? accounts.find(account => account.kode === cls.waliKode) : teacherAccountByName(accounts, cls.wali)} status={accountStatus} />
                  <td className="font-mono text-slate-600">{cls.telp}</td>
                  <td className="text-center">
                    {deletingId === cls.id ? (
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteWali(cls.id)}
                          disabled={savingWali}
                          data-tooltip="Konfirmasi Hapus"
                          aria-label="Konfirmasi Hapus"
                          className="module-action border-rose-200 bg-rose-100 text-rose-700 hover:bg-rose-200"
                        >
                          <i aria-hidden="true" className="fa-solid fa-trash" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingId(null)}
                          data-tooltip="Batal"
                          aria-label="Batal"
                          className="module-action border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                        >
                          <i aria-hidden="true" className="fa-solid fa-xmark" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            editBaseline.current = { classes: serverClasses, scope: scopeKey };
                            setDeletingId(null);
                            setAddingWali(false);
                            setEditingClass({
                              id: cls.id,
                              targetLevel: cls.tingkat,
                              targetClassId: cls.id,
                              wali: cls.wali || '',
                              telp: cls.telp || '',
                            });
                          }}
                          disabled={!waliReady || savingWali}
                          data-module-action data-action-tone="info"
                          data-tooltip="Ubah Penugasan Guru"
                          aria-label="Ubah Penugasan Guru"
                        >
                          <i aria-hidden="true" className="fa-solid fa-pen" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClass(null);
                            setDeletingId(cls.id);
                          }}
                          disabled={!waliReady || savingWali}
                          className="module-action border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                          data-tooltip="Hapus Penugasan"
                          aria-label="Hapus Penugasan"
                        >
                          <i aria-hidden="true" className="fa-solid fa-trash" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ModulePagination
          totalItems={filteredClasses.length}
          pageSize={pageSize}
          onPageSizeChange={size => {
            setPageSize(size);
            changePage(1);
          }}
          currentPage={safePage}
          onPageChange={changePage}
          itemLabel="kelas"
        />
      </div>

      {/* Modal Edit Penugasan Wali Kelas */}
      {editingClass && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <ModuleHeading compact label={addingWali ? 'Tambah Data' : 'Edit Data'} title={addingWali ? 'Tambah Penugasan Wali Kelas' : `Edit Wali Kelas ${editingClass.id}`} />
              <button data-module-action data-action-variant="soft" data-action-tone="neutral"
                type="button"
                disabled={savingWali}
                onClick={() => setEditingClass(null)}
                data-tooltip="Tutup Form"
                aria-label="Tutup Form"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <form onSubmit={handleSaveEditWali} className="space-y-3 text-xs">
              {waliUncertain && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">Hasil penyimpanan belum dapat dipastikan. Tutup formulir, muat ulang halaman, dan periksa penugasan sebelum mencoba lagi.</p>}
              {waliConflict && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">Penugasan wali telah berubah. Catat isian, tutup formulir, lalu muat ulang halaman sebelum mencoba lagi.</p>}
              {editStale && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">Data wali atau periode berubah. Catat isian, tutup dan buka kembali formulir sebelum menyimpan.</p>}
              {savingWali && <p role="status" className="text-brand-700">Menyimpan penugasan wali...</p>}
              <fieldset disabled={savingWali}>
                <legend className="text-[11px] font-bold text-slate-600 mb-2">
                  Rombel tujuan
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-[11px] font-bold text-slate-600">
                    Kelas
                    <select
                      value={editingClass.targetLevel}
                      onChange={e => setEditingClass({ ...editingClass, targetLevel: e.target.value, targetClassId: '' })}
                      className="module-control mt-1 w-full"
                      required
                    >
                      {addingWali && <option value="" disabled>Pilih kelas</option>}
                      {targetLevels.map(level => (
                        <option key={level} value={level}>{level}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] font-bold text-slate-600">
                    Bagian
                    <select
                      value={editingClass.targetClassId}
                      onChange={e => setEditingClass({ ...editingClass, targetClassId: e.target.value })}
                      aria-describedby={isMovingAssignment ? 'wali-move-summary' : undefined}
                      className="module-control mt-1 w-full"
                      required
                    >
                      <option value="" disabled>Pilih bagian</option>
                      {targetSections.map(cls => (
                        <option key={cls.id} value={cls.id}>{cls.id.slice(cls.tingkat.length)}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {isMovingAssignment && (
                  <p id="wali-move-summary" className="mt-1 text-slate-600">
                    {targetClass?.wali
                      ? `Jika disimpan, ${targetClass.wali} akan menjadi wali kelas ${editingClass.id}.`
                      : `Jika disimpan, rombel ${editingClass.id} akan kosong dari penugasan wali kelas.`}
                  </p>
                )}
              </fieldset>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Wali Kelas:</label>
                <input
                  type="text"
                  disabled={savingWali}
                  required
                  value={editingClass.wali}
                  onChange={(e) => setEditingClass({ ...editingClass, wali: e.target.value })}
                  className="module-control w-full"
                  placeholder="Nama guru wali kelas..."
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Nomor Telepon / WhatsApp:</label>
                <input
                  type="text"
                  disabled={savingWali}
                  value={editingClass.telp}
                  onChange={(e) => setEditingClass({ ...editingClass, telp: e.target.value })}
                  className="module-control w-full"
                  placeholder="08xxxxxxxxxx"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingWali}
                  onClick={() => setEditingClass(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingWali || !waliReady || editStale}
                  className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
                  <span>{isMovingAssignment ? (targetClass?.wali ? 'Tukar Penugasan' : 'Pindahkan Penugasan') : 'Simpan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Bulk Import SK Penugasan Wali Kelas */}
      <ImportWaliKelasModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onApply={handleImportWali}
        isSaving={savingWali || !waliReady || importStale}
        busy={savingWali}
        uncertain={waliUncertain}
        conflict={waliConflict}
        stale={importStale}
        classes={allClasses}
      />
    </div>
  );
}
