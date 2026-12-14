'use client';

import ModuleHeading from '@/components/common/ModuleHeading';
import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { downloadExcelTemplate } from '@/lib/excelTemplate';
import { useApp } from '@/context/AppContext';
import { readWaliImportRows, waliTemplateRows } from '@/lib/waliImport';
import { recordBrowserActivity } from '@/lib/authApi';

export default function ImportWaliKelasModal({ isOpen, onClose, onApply, isSaving, busy = false, uncertain = false, conflict = false, stale = false, classes }) {
  const { showToast } = useApp();

  const [fileName, setFileName] = useState('');
  const [previewAssignments, setPreviewAssignments] = useState([]);
  const [invalidRows, setInvalidRows] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!isOpen) return null;

  // Baca file Excel penugasan wali kelas
  const handleFileUpload = (e) => {
    if (busy) return;
    const file = e.target.files[0];
    if (!file) return;

    setFileName(file.name);
    setIsProcessing(true);
    setPreviewAssignments([]);
    setInvalidRows([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

        // Identifikasi kolom: KELAS, WALI KELAS, NO TELPON
        let colClass = 0;
        let colWali = 1;
        let colTelp = 2;

        let startRow = 0;
        for (let i = 0; i < Math.min(6, rows.length); i++) {
          const r = rows[i] || [];
          const headers = r.map(cell => String(cell || '').trim().toUpperCase());
          const classIndex = headers.findIndex(str => str === 'KELAS' || str === 'ROMBEL');
          const waliIndex = headers.findIndex(str => str.includes('WALI') || str.includes('GURU'));
          if (classIndex < 0 || waliIndex < 0) continue;
          colClass = classIndex;
          colWali = waliIndex;
          const phoneIndex = headers.findIndex(str => str.includes('TELP') || str === 'HP' || str === 'WA' || str.includes('WHATSAPP'));
          if (phoneIndex >= 0) colTelp = phoneIndex;
          startRow = i + 1;
          break;
        }

        const result = readWaliImportRows(rows, { start:startRow, kelas:colClass, wali:colWali, telp:colTelp }, classes.map(item => item.id));
        setPreviewAssignments(result.items);
        setInvalidRows(result.errors);
        if (result.errors.length) showToast('Baris yang valid dapat diimpor; periksa baris yang gagal.', 'warning');
        else showToast(`Berhasil membaca ${result.items.length} penugasan wali kelas dari Excel!`, 'success');
      } catch (err) {
        console.error(err);
        showToast('Gagal memproses file Excel: ' + err.message, 'error');
      } finally {
        setIsProcessing(false);
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleApply = async () => {
    if (previewAssignments.length === 0) {
      showToast('Tidak ada data penugasan untuk diimpor.', 'warning');
      return;
    }

    const result = await onApply(previewAssignments, invalidRows);
    if (result) {
      setPreviewAssignments([]);
      const serverErrors = result.errors || [];
      setInvalidRows(previous => [...previous, ...serverErrors].sort((a, b) => a.row - b.row));
      if (invalidRows.length || serverErrors.length) showToast('Impor selesai. Periksa baris yang gagal di bawah.', 'warning');
      else onClose();
    }
  };

  // Unduh Template Excel SK Penugasan Wali Kelas
  const handleDownloadTemplate = async () => {
    const wsData = waliTemplateRows(classes);

    const downloaded = await downloadExcelTemplate({
      rows: wsData,
      sheetName: 'PENUGASAN WALI KELAS',
      fileName: 'TEMPLATE_PENUGASAN_WALI_KELAS.xlsx',
      widths: [14, 42, 23],
      textColumns: [0, 2],
      inputColumns: [1, 2],
    }, showToast);
    if (downloaded) { showToast('Template penugasan wali kelas berhasil diunduh!', 'info'); recordBrowserActivity('unduh_template_wali').catch(() => showToast('Unduhan diproses, tetapi aktivitas Admin gagal dicatat.', 'warning')); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto custom-scrollbar">
        
        {/* Header Modal */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <ModuleHeading compact label="Impor Excel" title="Impor Penugasan Wali Kelas" description="Unggah Excel pembagian tugas wali kelas. Format kelas 7-A, VII A, VII-A, atau 7A dikenali sebagai 7A; kelas tetap harus terdaftar di master." />
          <button data-module-action data-action-variant="soft" data-action-tone="neutral"
            type="button"
            disabled={busy}
            onClick={onClose}
          data-tooltip="Tutup Modal"
          aria-label="Tutup Modal"
          >
            <i aria-hidden="true" className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        {uncertain && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Hasil penyimpanan belum dapat dipastikan. Tutup modal, muat ulang halaman, dan periksa penugasan sebelum mencoba lagi.</p>}
        {conflict && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Penugasan wali telah berubah. Tutup modal, muat ulang halaman, dan periksa penugasan sebelum mencoba lagi.</p>}
        {stale && <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Data wali atau periode berubah. Tutup dan buka kembali impor sebelum melanjutkan.</p>}
        {busy && <p role="status" className="text-xs text-brand-700">Menyimpan penugasan wali...</p>}

        {/* Upload Box */}
        <div className="module-upload">
          <input
            type="file"
            id="wali-file-input" aria-label="Impor Penugasan Wali Kelas"
            accept=".xlsx, .xls, .csv"
            disabled={busy}
            onChange={handleFileUpload}
            className="sr-only"
          />
          <label htmlFor="wali-file-input" className="cursor-pointer space-y-2 block">
            <div className="module-upload-icon">
              <i className="fa-solid fa-file-arrow-up"></i>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">
                {fileName ? fileName : 'Pilih file Excel Pembagian / SK Wali Kelas'}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Format kolom: KELAS | WALI KELAS | NO TELPON
              </p>
            </div>
          </label>
        </div>

        {/* Template Link */}
        <div className="flex items-center justify-between text-xs bg-slate-50 p-2.5 rounded-xl border border-slate-200">
          <span className="text-slate-500">Gunakan template resmi untuk menghindari kesalahan kolom:</span>
          <button data-module-action data-action-variant="soft" data-action-tone="success"
            type="button"
            onClick={handleDownloadTemplate}
          data-tooltip="Unduh Template Kelas"
          aria-label="Unduh Template Kelas"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down"></i>
          </button>
        </div>

        {invalidRows.length > 0 && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <p className="font-bold">Baris ini tidak diimpor dan perlu diperbaiki:</p>
          <ul className="mt-2 max-h-32 overflow-y-auto space-y-1">{invalidRows.map(item => <li key={item.row}>Baris {item.row}: {item.message}</li>)}</ul>
        </div>}

        {/* Preview Data */}
        {previewAssignments.length > 0 && (
          <div className="flex-1 overflow-hidden border border-slate-200 rounded-xl flex flex-col">
            <div className="module-table-caption flex flex-wrap items-center justify-between gap-2">
              <span>Preview Penugasan ({previewAssignments.length} Kelas)</span>
              <span className="text-[10px] text-emerald-300 font-bold">{invalidRows.length ? 'Periksa kesalahan' : 'Siap Disimpan'}</span>
            </div>
            <div className="overflow-y-auto max-h-48 custom-scrollbar">
              <table className="module-table-compact w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 text-[10.5px] border-b">
                  <tr>
                    <th className="w-16">Kelas</th>
                    <th>Nama Wali Kelas</th>
                    <th className="font-mono">No. Telpon / WA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewAssignments.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="font-black text-brand-700">{item.kelas}</td>
                      <td className="font-bold text-slate-800">{item.wali}</td>
                      <td className="font-mono text-slate-500">{item.telp || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modal Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button data-module-action data-action-variant="soft" data-action-tone="neutral"
            type="button"
            disabled={busy}
            onClick={onClose}
          data-tooltip="Batal"
          aria-label="Batal"
          >
            <i aria-hidden="true" className="fa-solid fa-xmark" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="primary"
            type="button"
            disabled={previewAssignments.length === 0 || isProcessing || isSaving}
            onClick={handleApply}
          data-tooltip="Terapkan Penugasan Wali Kelas"
          aria-label="Terapkan Penugasan Wali Kelas"
          >
            <i aria-hidden="true" className="fa-solid fa-check"></i>
          </button>
        </div>

      </div>
    </div>
  );
}
