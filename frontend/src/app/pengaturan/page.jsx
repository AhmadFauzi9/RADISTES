'use client';

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import EmptyDataState from '@/components/common/EmptyDataState';
import ModuleHeading from '@/components/common/ModuleHeading';
import RaportImageInput from '@/components/raport/RaportImageInput';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { getWaliReportSettings } from '@/lib/waliReportSettings';
import { isUncertainOutcome } from '@/lib/uncertainOutcome';
import useAppDialog from '@/components/common/useAppDialog';
import { reportSupportGroups } from '@/lib/reportCompleteness.mjs';
import { trackMutation } from '@/lib/pendingMutations.mjs';
import {readPendingSettings,subscribeSettingsOperations,startSettingsOperation,retryPendingSettings,checkPendingSettings,closePendingSettings} from '@/lib/settingsPendingOperation.mjs';

export default function PengaturanPage() {
  const { currentUser, isSuperAdmin, isWaliKelas,showToast } = useApp();
  const [pending,setPending]=useState(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const recoveryDialog=useAppDialog();
  const scope=useRef(currentUser?.id);scope.current=currentUser?.id;
  useEffect(()=>{let active=true,version=0;setReady(false);setPending(null);const refresh=()=>{const ticket=++version;if(!currentUser?.id)return;readPendingSettings(currentUser.id).then(value=>{if(active&&ticket===version){setPending(value);setError('');setReady(true)}}).catch(e=>{if(active&&ticket===version){setError(e.message);setReady(false)}})};refresh();const unsubscribe=subscribeSettingsOperations(currentUser?.id,refresh);window.addEventListener('focus',refresh);return()=>{active=false;unsubscribe();window.removeEventListener('focus',refresh)}},[currentUser?.id]);
  async function recover(check){if(!pending||busy)return;const accountId=currentUser.id;if(check==='close'&&!await recoveryDialog.open({title:'Tutup Proses Pengaturan',message:'Server menunggu proses yang sedang berjalan. Perubahan yang sudah tersimpan tetap berlaku; proses yang belum diterima dibatalkan. Setelah ditutup, periksa pengaturan server sebelum membuat perubahan baru.',confirmLabel:'Tutup Proses'}))return;if(scope.current!==accountId)return;setBusy(true);try{if(check==='close')await closePendingSettings(accountId);else if(check)await checkPendingSettings(accountId);else await retryPendingSettings(accountId);if(scope.current===accountId)window.location.reload()}catch(e){if(scope.current===accountId)showToast(e.status===404?'Hasil belum tersedia; proses mungkin masih berjalan atau belum diterima.':e.message,'warning')}finally{setBusy(false)}}
  const blocked=!ready||Boolean(pending)||busy;
  const notice=(error||pending||!ready)&&<div role="alert" className="module-panel space-y-2 border-amber-300 bg-amber-50 text-xs text-amber-900">
    <p>{error||(!ready?'Memeriksa proses pengaturan sebelumnya...':'Masih ada proses pengaturan yang belum pasti. Penyimpanan baru ditahan sampai hasil diperiksa.')}</p>
    {pending&&<>
      <p>ID proses: <code>{pending.key}</code></p>
      <p>{pending.restricted ? 'Hak akses pengaturan sudah berubah. Isi kiriman tidak ditampilkan. Gunakan Tutup Proses Pengaturan untuk membersihkan pemulihan; perubahan yang sudah tersimpan tetap berlaku.' : pending.kind === 'year' ? 'Proses ini hanya mengaktifkan tahun ajaran. Pengaturan lainnya belum dikirim; setelah pemulihan, periksa dan simpan kembali pengaturan yang diperlukan.' : pending.kind === 'wali' ? 'Proses ini menyimpan NIPY dan tanda tangan Wali. Setelah pemulihan, halaman memuat kembali data server.' : 'Proses ini menyimpan pengaturan lembaga dan raport. Setelah pemulihan, halaman memuat kembali data server.'}</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy||pending.restricted} className="module-control" onClick={()=>recover(true)}>Periksa Hasil Pengaturan</button>
        <button type="button" disabled={busy||pending.restricted} className="module-control" onClick={()=>recover(false)}>Ulangi Pengaturan</button>
        <button type="button" disabled={busy} className="module-control" onClick={()=>recover('close')}>Tutup Proses Pengaturan</button>
      </div>
    </>}
  </div>;
  if (isSuperAdmin) return <>{recoveryDialog.modal}{notice}<SchoolSettingsForm recoveryBlocked={blocked}/></>;
  if (isWaliKelas) return <>{recoveryDialog.modal}{notice}<WaliSettingsForm recoveryBlocked={blocked} key={`${currentUser.id}:${currentUser.kelasWali}`} /></>;
  return <>{recoveryDialog.modal}{notice}<p className="text-sm text-slate-600">Pengaturan raport hanya tersedia untuk admin dan wali kelas.</p></>;
}

function WaliSettingsForm({recoveryBlocked=false}) {
  const { currentUser, allClasses, schoolSettings, waliReportSettings, waliReportSettingsLoaded, waliReportSettingsError, waliSettingsUncertain, saveWaliReportSettings, refreshStudentRoster, showToast } = useApp();
  const [drafts, setDrafts] = useState({});
  const periodScope = `${schoolSettings.tahunAjaran}:${schoolSettings.semester}`;
  const draft = drafts[periodScope] || {};
  const setDraft = update => setDrafts(previous => ({
    ...previous,
    [periodScope]: typeof update === 'function' ? update(previous[periodScope] || {}) : update,
  }));
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const dialog = useAppDialog();
  const classInfo = allClasses.find(cls => cls.id === currentUser.kelasWali);
  const savedSettings = getWaliReportSettings(waliReportSettings, classInfo);
  const formData = { nipy: '', signature: '', ...savedSettings, ...draft };

  async function handleSave(event) {
    event.preventDefault();
    if (!classInfo) { showToast('Belum ada penugasan wali kelas pada periode ini.', 'warning'); return; }
    if (recoveryBlocked || isReadingImage || isSaving || waliSettingsUncertain || !waliReportSettingsLoaded || waliReportSettingsError) return;
    if (savedSettings?.needsReview && !await dialog.open({title:'Konfirmasi Data Wali', message:'NIPY atau tanda tangan lama berbeda antarperiode. Periksa pilihan Anda. Data yang disimpan akan digunakan untuk periode berikutnya; arsip yang telah terbit tetap sama.', confirmLabel:'Gunakan Data Ini'})) return;
    setIsSaving(true);
    try {
      const outcome = await saveWaliReportSettings({ ...formData, confirmConflict: Boolean(savedSettings?.needsReview) });
      if (outcome === 'uncertain') return;
      if (outcome !== true) return;
      setDraft({});
      showToast('NIPY dan tanda tangan wali kelas berhasil disimpan.', 'success');
    } finally { setIsSaving(false); }
  }

  return (
    <div className="space-y-4">
      {dialog.modal}
      <div className="module-panel">
        <ModuleHeading label={currentUser.kelasWali ? `Wali Kelas ${currentUser.kelasWali}` : 'Wali Kelas'} title="Pengaturan Raport"
          description="Atur NIPY dan tanda tangan yang tampil pada raport kelas Anda." />
      </div>
      {!waliReportSettingsLoaded && <div role={waliReportSettingsError ? 'alert' : 'status'} className="module-panel space-y-2 text-xs text-amber-900"><p>{waliReportSettingsError ? 'Pengaturan wali gagal dimuat. Data lama belum dapat diperiksa.' : 'Memuat pengaturan wali...'}</p>{waliReportSettingsError && <button type="button" className="module-control" onClick={refreshStudentRoster}>Coba lagi</button>}</div>}
      {!classInfo && <div className="module-panel"><EmptyDataState message="Data belum tersedia. Belum ada penugasan wali kelas pada periode ini." /></div>}
      <form onSubmit={handleSave} className="module-panel space-y-4">
        <fieldset disabled={!classInfo || recoveryBlocked || isSaving || waliSettingsUncertain || !waliReportSettingsLoaded || Boolean(waliReportSettingsError)} className="space-y-4">
        {savedSettings?.needsReview && <div role="alert" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"><p>NIPY atau tanda tangan lama berbeda antarperiode. Periksa data berikut, pilih salah satu jika sesuai, atau isi ulang sebelum menyimpan.</p><div className="grid gap-2 sm:grid-cols-2">{savedSettings.candidates.map(item => <div key={`${item.periode_id}:${item.rombel_id}`} className="space-y-2 rounded-lg border border-amber-200 bg-white p-3"><p><strong>{item.tahun_ajaran} · {item.semester} · {item.rombel}</strong></p><p>NIPY: {item.nipy || 'Kosong'}</p>{item.signature ? <img src={item.signature} alt={`Tanda tangan ${item.tahun_ajaran} ${item.semester} ${item.rombel}`} className="max-h-20 max-w-full object-contain" /> : <p>Tanda tangan kosong</p>}<button type="button" className="module-control" onClick={() => setDraft(previous => ({...previous,nipy:item.nipy,signature:item.signature}))}>Gunakan data ini</button></div>)}</div></div>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-slate-700">
            <span className="block">NIPY Wali Kelas</span>
            <input type="text" name="nipy" inputMode="numeric" maxLength={18} value={formData.nipy}
              onChange={event => setDraft(previous => ({ ...previous, nipy: event.target.value }))}
              className="module-control w-full" />
          </label>
          <RaportImageInput label="Tanda tangan wali kelas" value={formData.signature} signature
            onChange={signature => setDraft(previous => ({ ...previous, signature }))}
            busy={isReadingImage} onBusyChange={setIsReadingImage} />
        </div>
        </fieldset>
        <div className="flex justify-end border-t border-slate-100 pt-3">
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary" type="submit" disabled={!classInfo || recoveryBlocked || isReadingImage || isSaving || waliSettingsUncertain || !waliReportSettingsLoaded || Boolean(waliReportSettingsError)} blockedReason={toolbarBlockedReason([[!classInfo, "assignment"], [isReadingImage, "image"], [isSaving, "busy"], [recoveryBlocked || waliSettingsUncertain, "pending"], [!waliReportSettingsLoaded || Boolean(waliReportSettingsError), "data"]])}
            data-tooltip="Simpan Pengaturan Wali Kelas" aria-label="Simpan Pengaturan Wali Kelas">
            <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
          </ToolbarAction>
        </div>
        {isSaving && <p role="status" className="text-xs text-slate-600">Menyimpan pengaturan wali kelas...</p>}
        {waliSettingsUncertain && <p role="alert" className="text-xs text-amber-800">Hasil penyimpanan belum pasti. Catat isian, muat ulang halaman, lalu periksa pengaturan sebelum mencoba lagi. Permintaan sebelumnya mungkin masih diproses.</p>}
      </form>
    </div>
  );
}

function SchoolSettingsForm({recoveryBlocked=false}) {
  const { currentUser, schoolSettings, saveSchoolSettings, showToast, academicYears, academicYearsLoaded, academicYearsError, refreshAcademicYears, waliReportSettings, waliReportSettingsLoaded, waliReportSettingsError, refreshStudentRoster, allClasses } = useApp();
  const conflictingWali = Object.entries(waliReportSettings).filter(([, value]) => value.needsReview);

  const [draft, setDraft] = useState({});
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveUncertain, setSaveUncertain] = useState('');
  const yearInfoRef = useRef(null);
  const formData = { ...schoolSettings, ...draft };

  useEffect(() => {
    const closeInfo = event => {
      const details = yearInfoRef.current;
      if (details?.open && !details.querySelector('summary')?.contains(event.target)) details.open = false;
    };
    document.addEventListener('click', closeInfo);
    return () => document.removeEventListener('click', closeInfo);
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setDraft(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (recoveryBlocked || isReadingImage || isSaving || saveUncertain) return;
    const selected = academicYears.find(item => item.nama === formData.tahunAjaran);
    if (!selected) { showToast('Pilih tahun pelajaran yang tersedia di Master Tahun Ajaran.', 'warning'); return; }
    return trackMutation(async () => {
    setIsSaving(true);
    try {
      if (!selected.aktif) {
        await startSettingsOperation(currentUser.id,'year',[selected.id]);
        refreshAcademicYears();
      }
      const outcome = await saveSchoolSettings({ ...formData, nipyKepala: formData.nipyKepala.trim() });
      if (outcome === 'uncertain') { setSaveUncertain('Hasil penyimpanan pengaturan belum pasti. Tahun yang dipilih mungkin sudah aktif.'); return; }
      if (outcome !== true) {
        if (!selected.aktif) showToast('Tahun pelajaran sudah diaktifkan, tetapi pengaturan lainnya belum tersimpan.', 'warning');
        return;
      }
      setDraft({});
      showToast('Pengaturan lembaga & format raport STS berhasil diperbarui!', 'success');
    } catch (error) {
      if (isUncertainOutcome(error)) setSaveUncertain('Hasil aktivasi tahun belum pasti. Pengaturan lainnya belum dikirim.');
      else showToast(error.message || 'Tahun pelajaran belum dapat diaktifkan.', 'warning');
    }
    finally { setIsSaving(false); }
    });
  };

  return (
    <div className="space-y-4">
      
      {/* Header Info */}
      <div className="module-panel space-y-3">
        <ModuleHeading label="Pengaturan" title="Pengaturan Raport STS" description="Kelola kop surat, tahun pelajaran, dan tanda tangan raport." />
      </div>

      {waliReportSettingsError && <div role="alert" className="module-panel space-y-2 text-xs text-amber-900"><p>Pengaturan wali tidak dapat dimuat. Riwayat NIPY dan tanda tangan belum dapat diperiksa.</p><button type="button" className="module-control" onClick={refreshStudentRoster}>Coba lagi</button></div>}

      {waliReportSettingsLoaded && conflictingWali.length > 0 && <section role="alert" className="module-panel space-y-3 border-amber-300 bg-amber-50 text-xs text-amber-900"><p className="font-bold">Data wali memerlukan pemeriksaan</p><p>NIPY atau tanda tangan lama berbeda antarperiode. Periksa riwayat, lalu minta Wali yang bersangkutan memilih dan menyimpan data pada Pengaturan Raport.</p>{conflictingWali.map(([classId,value]) => <details key={classId} className="rounded-lg border border-amber-200 bg-white p-3"><summary className="cursor-pointer font-bold">{classId} · {allClasses.find(item => item.id === classId)?.wali || value.owner}</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{value.candidates.map(item => <div key={`${item.periode_id}:${item.rombel_id}`} className="space-y-1 rounded-lg border border-slate-200 p-2"><p>{item.tahun_ajaran} · {item.semester} · {item.rombel}</p><p>NIPY: {item.nipy || 'Kosong'}</p>{item.signature ? <img src={item.signature} alt={`Tanda tangan ${item.tahun_ajaran} ${item.semester} ${item.rombel}`} className="max-h-20 max-w-full object-contain" /> : <p>Tanda tangan kosong</p>}</div>)}</div></details>)}</section>}

      <form onSubmit={handleSave} className="space-y-4">
        <fieldset disabled={recoveryBlocked || isSaving || Boolean(saveUncertain)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 items-stretch">
        <section aria-labelledby="kop-surat-heading" className="module-panel min-w-0">
          <h2 id="kop-surat-heading" className="mb-4 flex items-center gap-2 border-b border-slate-200 pb-3 text-sm font-bold text-slate-800">
            <i className="fa-solid fa-school text-brand-600"></i> Kop Surat Resmi Lembaga
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Yayasan / Naungan:</label>
              <input
                type="text"
                name="yayasan"
                value={formData.yayasan}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Madrasah / Sekolah:</label>
              <input
                type="text"
                name="namaMadrasah"
                value={formData.namaMadrasah}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Nomor Statistik Madrasah (NSM):</label>
              <input
                type="text"
                name="nsm"
                value={formData.nsm}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Nomor Pokok Sekolah Nasional (NPSN):</label>
              <input
                type="text"
                name="npsn"
                value={formData.npsn}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Alamat Singkat Kop:</label>
              <input
                type="text"
                name="alamatKop"
                value={formData.alamatKop}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Alamat Lengkap & Kontak:</label>
              <textarea
                name="alamatLengkap"
                rows="3"
                value={formData.alamatLengkap}
                onChange={handleChange}
                className="module-control w-full min-h-[50px] py-2.5"
              ></textarea>
            </div>
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <RaportImageInput label="Logo kop raport" value={formData.logoKop}
                onChange={logoKop => setDraft(previous => ({ ...previous, logoKop }))}
                busy={isReadingImage} onBusyChange={setIsReadingImage} />
            </div>
          </div>
        </section>

        <section aria-labelledby="periode-raport-heading" className="module-panel min-w-0">
          <h2 id="periode-raport-heading" className="mb-4 flex items-center gap-2 border-b border-slate-200 pb-3 text-sm font-bold text-slate-800">
            <i className="fa-solid fa-file-lines text-brand-600"></i> Pengaturan Periode & Tanda Tangan
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Judul Dokumen Raport:</label>
              <input
                type="text"
                name="judulRaport"
                value={formData.judulRaport}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center gap-1.5">
                <label htmlFor="tahun-pelajaran" className="text-[11px] font-bold text-slate-600">Tahun Pelajaran:</label>
                <details ref={yearInfoRef} className="relative inline-block text-slate-400 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-slate-500 [&::-webkit-details-marker]:hidden cursor-pointer">
                  <summary aria-label="Informasi tahun pelajaran" className="flex h-4 w-4 cursor-pointer list-none items-center justify-center rounded-full text-brand-600 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-500 [&::-webkit-details-marker]:hidden">
                    <i aria-hidden="true" className="fa-solid fa-circle-info text-xs" />
                  </summary>
                  <p className="absolute left-[-100%] top-full z-20 mt-1 w-64 max-w-[70vw] rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-600 shadow-lg">Pilihan berasal dari Master Tahun Ajaran dan berlaku untuk semua pengguna setelah disimpan.</p>
                </details>
              </div>
              <select
                id="tahun-pelajaran"
                name="tahunAjaran"
                aria-label="Tahun Pelajaran"
                value={formData.tahunAjaran || ''}
                onChange={handleChange}
                disabled={!academicYearsLoaded || isSaving}
                required
                className="module-control w-full"
              >
                <option value="">{academicYearsError ? 'Gagal memuat tahun ajaran' : 'Pilih tahun pelajaran'}</option>
                {academicYears.map(item => <option key={item.id} value={item.nama}>{item.nama}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Semester:</label>
              <select
                name="semester"
                value={formData.semester}
                onChange={handleChange}
                className="module-control w-full"
              >
                <option value="GANJIL">GANJIL</option>
                <option value="GENAP">GENAP</option>
              </select>
            </div>
            <label className="space-y-1 text-[11px] font-bold text-slate-600">
              <span className="block">Batas Akhir Pengiriman Nilai</span>
              <input className="module-control w-full" type="date" name="deadlineSetor" value={formData.deadlineSetor || ''} onChange={handleChange} />
            </label>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tanggal Pembagian Raport:</label>
              <input
                type="text"
                name="tglRaport"
                value={formData.tglRaport}
                onChange={handleChange}
                className="module-control w-full"
                placeholder="09 Oktober 2025"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Tempat Titimangsa:</label>
              <input
                type="text"
                name="titimangsa"
                value={formData.titimangsa}
                onChange={handleChange}
                className="module-control w-full"
                placeholder="Blokagung"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">Nama Kepala Madrasah:</label>
              <input
                type="text"
                name="kepalaMadrasah"
                value={formData.kepalaMadrasah}
                onChange={handleChange}
                className="module-control w-full"
                placeholder="AHMADI, M.Pd.I"
              />
            </div>
            <div>
              <label htmlFor="nipy-kepala" className="block text-[11px] font-bold text-slate-600 mb-1">
                NIPY Kepala Madrasah
              </label>
              <input
                id="nipy-kepala"
                type="text"
                inputMode="numeric"
                maxLength={18}
                name="nipyKepala"
                value={formData.nipyKepala}
                onChange={handleChange}
                className="module-control w-full"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-1 xl:col-span-2">
              <RaportImageInput label="Tanda tangan kepala madrasah" value={formData.ttdKepala} signature
                onChange={ttdKepala => setDraft(previous => ({ ...previous, ttdKepala }))}
                busy={isReadingImage} onBusyChange={setIsReadingImage} />
            </div>
          </div>
        </section>
        </div>

        <section className="module-panel space-y-3" aria-labelledby="kelengkapan-raport-heading">
          <h2 id="kelengkapan-raport-heading" className="text-sm font-bold text-slate-800">Kelengkapan Data Pendukung Raport</h2>
          <p className="text-xs text-slate-600">Aktifkan bagian yang wajib diisi sebelum raport dicetak, diunduh, atau diterbitkan. Bagian yang tidak wajib tetap diperiksa dan dapat dilewati.</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{reportSupportGroups.map(group => <label key={group.key} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-700"><input type="checkbox" checked={formData[group.key] === 'true'} onChange={event => setDraft(previous => ({ ...previous, [group.key]: String(event.target.checked) }))} />{group.label}</label>)}</div>
        </section>

        <div className="flex justify-end">
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="primary"
            type="submit"
            disabled={isReadingImage || isSaving || !academicYearsLoaded || Boolean(academicYearsError)} blockedReason={toolbarBlockedReason([[isReadingImage, "image"], [isSaving, "busy"], [!academicYearsLoaded, "year"], [Boolean(academicYearsError), "year"]])}
            data-tooltip="Simpan Pengaturan Raport"
            aria-label="Simpan Pengaturan Raport"
          >
            <i aria-hidden="true" className="fa-solid fa-floppy-disk"></i>
          </ToolbarAction>
        </div>

        </fieldset>
        {isSaving && <p role="status" className="text-xs text-slate-600">Menyimpan pengaturan raport...</p>}
        {saveUncertain && <p role="alert" className="text-xs text-amber-800">{saveUncertain} Catat isian, muat ulang halaman, lalu periksa tahun dan pengaturan sebelum mencoba lagi. Permintaan sebelumnya mungkin masih diproses.</p>}
      </form>

    </div>
  );
}
