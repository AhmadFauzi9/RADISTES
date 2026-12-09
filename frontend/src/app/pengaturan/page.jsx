'use client';

import ModuleHeading from '@/components/common/ModuleHeading';
import RaportImageInput from '@/components/raport/RaportImageInput';
import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { getWaliReportSettings } from '@/lib/waliReportSettings';
import { activateAcademicYear } from '@/lib/authApi';
import { isUncertainOutcome } from '@/lib/uncertainOutcome';

export default function PengaturanPage() {
  const { currentUser, isSuperAdmin, isWaliKelas } = useApp();
  if (isSuperAdmin) return <SchoolSettingsForm />;
  if (isWaliKelas) return <WaliSettingsForm key={`${currentUser.id}:${currentUser.kelasWali}`} />;
  return <p className="text-sm text-slate-600">Pengaturan raport hanya tersedia untuk admin dan wali kelas.</p>;
}

function WaliSettingsForm() {
  const { currentUser, allClasses, schoolSettings, waliReportSettings, waliSettingsUncertain, saveWaliReportSettings, showToast } = useApp();
  const [drafts, setDrafts] = useState({});
  const periodScope = `${schoolSettings.tahunAjaran}:${schoolSettings.semester}`;
  const draft = drafts[periodScope] || {};
  const setDraft = update => setDrafts(previous => ({
    ...previous,
    [periodScope]: typeof update === 'function' ? update(previous[periodScope] || {}) : update,
  }));
  const [isReadingImage, setIsReadingImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const classInfo = allClasses.find(cls => cls.id === currentUser.kelasWali);
  const formData = { nipy: '', signature: '', ...getWaliReportSettings(waliReportSettings, classInfo), ...draft };

  async function handleSave(event) {
    event.preventDefault();
    if (isReadingImage || isSaving || waliSettingsUncertain) return;
    setIsSaving(true);
    try {
      const outcome = await saveWaliReportSettings(formData);
      if (outcome === 'uncertain') return;
      if (outcome !== true) return;
      setDraft({});
      showToast('NIPY dan tanda tangan wali kelas berhasil disimpan.', 'success');
    } finally { setIsSaving(false); }
  }

  return (
    <div className="space-y-4">
      <div className="module-panel">
        <ModuleHeading label={`Wali Kelas ${currentUser.kelasWali}`} title="Pengaturan Raport"
          description="Atur NIPY dan tanda tangan yang tampil pada raport kelas Anda." />
      </div>
      <form onSubmit={handleSave} className="module-panel space-y-4">
        <fieldset disabled={isSaving || waliSettingsUncertain} className="space-y-4">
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
        <div className="flex justify-end border-t border-slate-100 pt-3">
          <button data-module-action data-action-variant="soft" data-action-tone="primary" type="submit" disabled={isReadingImage || isSaving}
            data-tooltip="Simpan Pengaturan Wali Kelas" aria-label="Simpan Pengaturan Wali Kelas">
            <i aria-hidden="true" className="fa-solid fa-floppy-disk" />
          </button>
        </div>
        </fieldset>
        {isSaving && <p role="status" className="text-xs text-slate-600">Menyimpan pengaturan wali kelas...</p>}
        {waliSettingsUncertain && <p role="alert" className="text-xs text-amber-800">Hasil penyimpanan belum pasti. Catat isian, muat ulang halaman, lalu periksa pengaturan sebelum mencoba lagi. Permintaan sebelumnya mungkin masih diproses.</p>}
      </form>
    </div>
  );
}

function SchoolSettingsForm() {
  const { schoolSettings, saveSchoolSettings, showToast, academicYears, academicYearsLoaded, academicYearsError, refreshAcademicYears } = useApp();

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
    if (isReadingImage || isSaving || saveUncertain) return;
    const selected = academicYears.find(item => item.nama === formData.tahunAjaran);
    if (!selected) { showToast('Pilih tahun pelajaran yang tersedia di Master Tahun Ajaran.', 'warning'); return; }
    setIsSaving(true);
    try {
      if (!selected.aktif) {
        await activateAcademicYear(selected.id);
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
  };

  return (
    <div className="space-y-4">
      
      {/* Header Info */}
      <div className="module-panel space-y-3">
        <ModuleHeading label="Pengaturan" title="Pengaturan Raport STS" description="Kelola kop surat, tahun pelajaran, dan tanda tangan raport." />
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <fieldset disabled={isSaving || Boolean(saveUncertain)} className="space-y-4">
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

        <div className="flex justify-end">
          <button data-module-action data-action-variant="soft" data-action-tone="primary"
            type="submit"
            disabled={isReadingImage || isSaving || !academicYearsLoaded || Boolean(academicYearsError)}
            data-tooltip="Simpan Pengaturan Raport"
            aria-label="Simpan Pengaturan Raport"
          >
            <i aria-hidden="true" className="fa-solid fa-floppy-disk"></i>
          </button>
        </div>

        </fieldset>
        {isSaving && <p role="status" className="text-xs text-slate-600">Menyimpan pengaturan raport...</p>}
        {saveUncertain && <p role="alert" className="text-xs text-amber-800">{saveUncertain} Catat isian, muat ulang halaman, lalu periksa tahun dan pengaturan sebelum mencoba lagi. Permintaan sebelumnya mungkin masih diproses.</p>}
      </form>

    </div>
  );
}
