'use client';

import ModuleHeading from '@/components/common/ModuleHeading';
import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { downloadExcelTemplate } from '@/lib/excelTemplate';
import { calculateDknAverage, readDknRows, dknLegacySubjectKey, dknTemplateColumns, dknAverageFormula, dknStatusFormula, UH_COLUMNS } from '@/lib/dknScores';
import { useApp } from '@/context/AppContext';

export default function ImportDknModal({ isOpen, onClose, targetClass = '', targetMapel = 'tik', fixedTarget = false, onImport }) {
  const { allMapel, allClasses, importDknScores, showToast } = useApp();

  const [selectedClass, setSelectedClass] = useState(targetClass);
  const [selectedMapel, setSelectedMapel] = useState(targetMapel);
  const [fileName, setFileName] = useState('');
  const [parsedData, setParsedData] = useState([]);
  const [invalidRows, setInvalidRows] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [isUncertain, setIsUncertain] = useState(false);
  const applying = useRef(false);

  if (!isOpen) return null;

  // Baca file Excel DKN (Format contoh user)
  const handleFileUpload = (e) => {
    if (applying.current || isUncertain) return;
    const file = e.target.files[0];
    if (!file) return;

    setFileName(file.name);
    setParsedData([]);
    setInvalidRows([]);
    setIsProcessing(true);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

        // Temukan metadata dari baris header atas:
        // misal KELAS: 7K, MAPEL: INFORMATIKA
        let detectedClass = selectedClass;
        let detectedMapel = selectedMapel;

        rows.slice(0, 8).forEach(row => {
          if (!row || !Array.isArray(row)) return;
          const lineStr = row.map(c => String(c || '').toUpperCase()).join(' ');
          if (lineStr.includes('KELAS')) {
            const match = lineStr.match(/KELAS\s*[:\s]*([0-9][A-Z])/);
            if (match && match[1]) detectedClass = match[1];
          }
          detectedMapel = dknLegacySubjectKey(lineStr, allMapel) || detectedMapel;
        });

        // Temukan baris tabel data siswa (biasanya setelah baris NO, INDUK, NAMA, ... N. R)
        let headerRowIndex = -1;
        let colIndexNama = -1;
        let colIndexNis = -1;
        let colIndexScore = -1;

        for (let i = 0; i < Math.min(15, rows.length); i++) {
          const r = rows[i];
          if (!r) continue;
          r.forEach((cell, idx) => {
            const str = String(cell || '').trim().toUpperCase();
            if (['NAMA', 'NAMA SISWA', 'NAMA LENGKAP'].includes(str)) {
              headerRowIndex = i;
              colIndexNama = idx;
            }
            if (['INDUK', 'NIS', 'NO INDUK'].includes(str)) {
              colIndexNis = idx;
            }
            if (['N. R', 'N.R', 'RAPORT', 'N.PTS', 'NILAI', 'NILAI STS', 'RATA-RATA'].includes(str)) {
              if (colIndexScore === -1 || ['N. R', 'RATA-RATA'].includes(str)) {
                colIndexScore = idx;
              }
            }
          });
          if (colIndexNama !== -1 && colIndexScore !== -1) break;
        }

        // Fallback jika header tidak standar: gunakan kolom default DKN
        if (colIndexNama === -1) colIndexNama = 2; // Kolom ke-3 biasanya nama
        if (colIndexScore === -1) colIndexScore = 6; // Kolom ke-7 biasanya N.R

        const columns = dknTemplateColumns(rows[headerRowIndex]);

        const { parsed, invalid } = readDknRows(rows, {
          nameIndex: colIndexNama, nisIndex: colIndexNis, scoreIndex: colIndexScore,
          startIndex: headerRowIndex !== -1 ? headerRowIndex + 1 : 5,
          stsIndex: columns?.stsIndex, uhIndexes: columns?.uhIndexes, isTemplate: Boolean(columns),
        });

        setParsedData(parsed);
        setInvalidRows(invalid);
        if (!fixedTarget) {
          setSelectedClass(detectedClass);
          setSelectedMapel(detectedMapel);
        } else if (detectedClass !== targetClass || detectedMapel !== targetMapel) {
          setParsedData([]);
          showToast('Kelas atau mapel pada file berbeda dari pilihan saat ini.', 'warning');
          return;
        }
        showToast(`Berhasil membaca ${parsed.length} siswa dari file DKN!`, 'success');
      } catch (err) {
        console.error(err);
        showToast('Gagal memproses file Excel DKN: ' + err.message, 'error');
      } finally {
        setIsProcessing(false);
      }
    };
    reader.readAsBinaryString(file);
  };

  // Simpan hasil import ke Leger
  const handleApplyImport = async () => {
    if (applying.current || isUncertain) return;
    if (!allClasses.some(item => item.id === selectedClass)) {
      showToast('Pilih kelas yang tersedia di master kelas.', 'warning');
      return;
    }
    if (parsedData.length === 0) {
      showToast('Belum ada data nilai yang diparsing.', 'warning');
      return;
    }

    applying.current = true;
    setIsApplying(true);
    try {
      if (onImport) { if (await onImport(parsedData) === false) return; }
      else {
        const result = await importDknScores(selectedClass, selectedMapel, parsedData);
        if (result === 'uncertain') { setIsUncertain(true); return; }
        if (!result) return;
      }
      onClose();
    } catch (error) {
      showToast(error.message || 'Impor DKN gagal diproses.', 'warning');
    } finally {
      applying.current = false;
      setIsApplying(false);
    }
  };

  // Unduh contoh file DKN Excel (format contoh user)
  const handleDownloadSample = async () => {
    const kkm = 70;
    const sampleGrades = [
      ['240701', 'AINUN HIKMAWAH', 76, 75],
      ['240702', 'AMIRA HASNA HAKIMAH', 73, 72],
      ['240703', 'ARINA NAJMA AQILA', 73, 72],
      ['240704', 'ARIQAH RIZQULLOHI NUR AINI', 74, 73],
      ['240705', 'ATHAYA KHOIRUNNISA', 79, 78],
      ['240706', 'ATSNA FAIZA LIULIN NUHA', 80, 79],
      ['240707', 'AYUNDA SOFI AZZAHRA', 72, 71],
      ['240708', 'AZIKA MALIDA AGISTA', 70, 70],
      ['240709', 'AZKIYA AMALIA WIRDA', 80, 79],
      ['240710', 'AZZAHRA ANNISA US SHOLIHAH', 86, 85],
    ];
    const averages = sampleGrades.map(([, , uh1, sts]) => calculateDknAverage(sts, [uh1], false));
    const ranks = `$G$7:$G$${sampleGrades.length + 6}`;
    const wsData = [
      ['DAFTAR NILAI STS GANJIL', '', '', 'UH', ': U. Harian', 'N. R', ': Nilai Raport'],
      ['MTs AL AMRIYYAH BLOKAGUNG', '', '', 'N.PTS', ': Nilai PTS'],
      ['TAHUN PELAJARAN 2025/2026'],
      [],
      ['KELAS', '', selectedClass, 'MAPEL:', 'INFORMATIKA', '', 'KKM :', '', kkm],
      ['NO', 'INDUK', 'NAMA', 'UH 1', 'UH 2', 'N.PTS', 'N. R', 'RANK', 'KET'],
      ...sampleGrades.map(([nis, nama, uh1, sts], index) => {
        const row = index + 7;
        const average = averages[index];
        return [
          index + 1, nis, nama, uh1, null, sts,
          { formula: dknAverageFormula(`F${row}`, `D${row}:F${row}`, false), result: average },
          { formula: `IF(G${row}="","",RANK(G${row},${ranks},0))`, result: 1 + averages.filter(score => score > average).length },
          { formula: dknStatusFormula(`G${row}`, '$I$5', 'TUNTAS', 'BELUM TUNTAS'), result: average >= kkm ? 'TUNTAS' : 'BELUM TUNTAS' },
        ];
      }),
    ];

    const downloaded = await downloadExcelTemplate({
      rows: wsData,
      sheetName: 'DAFTAR NILAI STS',
      fileName: `CONTOH_FORMAT_DKN_${selectedClass}.xlsx`,
      widths: [9, 15, 36, 12, 18, 12, 17, 10, 16],
      headerRow: 5,
      titleRows: [0],
      merges: ['A1:C1', 'A2:C2', 'A3:C3'],
      textColumns: [1],
      inputColumns: [3, 4, 5],
    }, showToast);
    if (downloaded) showToast('File contoh DKN berhasil diunduh!', 'info');
  };

  return (
    <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        
        {/* Header Modal */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 p-5 pb-3 sm:px-6 sm:pt-6">
          <ModuleHeading compact label="Impor Excel" title="Impor Nilai DKN" description="Unggah Excel daftar nilai untuk kelas dan mata pelajaran yang dipilih." />
          <button data-module-action data-action-variant="soft" data-action-tone="neutral"
            type="button"
            disabled={isApplying}
            onClick={onClose}
          data-tooltip="Tutup Modal"
          aria-label="Tutup Modal"
          >
            <i aria-hidden="true" className="fa-solid fa-xmark text-lg"></i>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400/80">

        {/* Target Kelas & Mapel */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Target Kelas:</label>
            <select
              aria-label="Target kelas"
              value={selectedClass}
              disabled={fixedTarget || isApplying || isUncertain}
              onChange={(e) => setSelectedClass(e.target.value)}
              className="module-control w-full"
            >
              <option value="">Pilih kelas</option>
              {allClasses.map(c => (
                <option key={c.id} value={c.id}>Kelas {c.nama} ({c.wali})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-600 mb-1">Mata Pelajaran:</label>
            <select
              aria-label="Mata pelajaran"
              value={selectedMapel}
              disabled={fixedTarget || isApplying || isUncertain}
              onChange={(e) => setSelectedMapel(e.target.value)}
              className="module-control w-full"
            >
              {allMapel.map(m => (
                <option key={m.key} value={m.key}>{m.name} ({m.short})</option>
              ))}
            </select>
          </div>
        </div>

        {/* Area Upload File */}
        <div className="module-upload">
          <input
            type="file"
            id="dkn-file-input" aria-label="Impor Nilai DKN"
            accept=".xlsx, .xls, .csv"
            disabled={isApplying || isUncertain}
            onChange={handleFileUpload}
            className="sr-only"
          />
          <label htmlFor="dkn-file-input" className="cursor-pointer space-y-2 block">
            <div className="module-upload-icon">
              <i className="fa-solid fa-file-arrow-up"></i>
            </div>
            <div>
              <p className="text-xs font-bold text-slate-800">
                {fileName ? fileName : 'Klik untuk memilih file Excel DKN'}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Mendukung format file .xlsx, .xls, atau .csv (Sesuai format DKN MTs Al Amiriyyah)
              </p>
            </div>
          </label>
        </div>

        {/* Preview Hasil Parsing */}
        {invalidRows.length > 0 && <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-bold">{invalidRows.length} baris tidak akan diimpor</p>
          <ul className="mt-2 max-h-32 overflow-y-auto space-y-1">{invalidRows.map(item => <li key={item.row}>Baris {item.row}: {item.reason}</li>)}</ul>
          <p className="mt-2">Perbaiki file dan unggah kembali jika baris tersebut perlu diimpor.</p>
        </div>}
        {parsedData.length > 0 && (
          <div className="flex-1 overflow-hidden border border-slate-200 rounded-xl flex flex-col">
            <div className="module-table-caption flex flex-wrap items-center justify-between gap-2">
              <span>Preview Data Terbaca ({parsedData.length} Siswa)</span>
              <span className="text-[10px] text-emerald-600 font-semibold">{onImport ? 'Siap dimasukkan ke draft' : 'Siap diimpor ke Leger'} {selectedClass}</span>
            </div>
            {parsedData.some(item => item.uhScores) && <p className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">Nilai Raport dihitung dari STS dan nilai UH yang terisi. {onImport ? 'Nilai UH dan STS masing-masing dimasukkan ke draft guru.' : 'Leger menyimpan nilai hasil perhitungan; rincian UH dan STS tidak disimpan melalui impor Admin ini.'}</p>}
            <div className="overflow-auto max-h-56 [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400/80">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 text-[10.5px] border-b">
                  <tr>
                    <th className="py-1 px-2 text-center w-8">No</th>
                    <th className="py-1 px-3 whitespace-nowrap">Nama Siswa</th>
                    {parsedData.some(item => item.uhScores) && (
                      <>
                        {UH_COLUMNS.map(col => (
                          <th key={col.key} className="py-1 px-2 text-center whitespace-nowrap">{col.label}</th>
                        ))}
                        <th className="py-1 px-2 text-center whitespace-nowrap">STS</th>
                      </>
                    )}
                    <th className="py-1 px-2 text-center w-24 whitespace-nowrap">Nilai Raport</th>
                    <th className="py-1 px-2 text-center w-24 whitespace-nowrap">Status KKM</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {parsedData.map((item, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-1 px-2 text-center font-mono text-[10px]">{item.no}</td>
                      <td className="py-1 px-3 font-semibold text-slate-800 whitespace-nowrap">{item.nama}</td>
                      {parsedData.some(row => row.uhScores) && (
                        <>
                          {UH_COLUMNS.map(col => {
                            const val = item.uhScores?.[col.key];
                            return (
                              <td key={col.key} className="py-1 px-2 text-center font-mono text-slate-600">
                                {val !== '' && val != null ? val : '–'}
                              </td>
                            );
                          })}
                          <td className="py-1 px-2 text-center font-mono font-semibold text-slate-700">
                            {item.sts !== '' && item.sts != null ? item.sts : '–'}
                          </td>
                        </>
                      )}
                      <td className="py-1 px-2 text-center font-mono font-bold text-brand-700">{item.score}</td>
                      <td className="py-1 px-2 text-center font-bold text-[10px]">
                        <span className={`px-1.5 py-0.5 rounded ${item.score >= 70 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {item.score >= 70 ? 'Tuntas' : 'Remidi'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        </div>

        {/* Action Buttons */}
        <div className="shrink-0 space-y-2 border-t border-slate-100 px-5 py-3 sm:px-6">
        {isApplying && <p role="status" className="text-xs text-brand-700">Memproses impor DKN...</p>}
        {isUncertain && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">Hasil impor belum dapat dipastikan. Tutup modal, muat ulang halaman, dan periksa nilai Leger sebelum mencoba lagi; server mungkin sudah menyimpan perubahan.</p>}
        <div className="flex items-center justify-end gap-2">
          <button data-module-action data-action-variant="soft" data-action-tone="success"
            type="button"
            disabled={isApplying}
            onClick={handleDownloadSample}
            className="mr-auto"
            data-tooltip="Unduh Contoh DKN"
            aria-label="Unduh Contoh DKN"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="neutral"
            type="button"
            disabled={isApplying}
            onClick={onClose}
          data-tooltip="Batal"
          aria-label="Batal"
          >
            <i aria-hidden="true" className="fa-solid fa-xmark" />
          </button>
          <button data-module-action data-action-variant="soft" data-action-tone="primary"
            type="button"
            disabled={parsedData.length === 0 || isProcessing || isApplying || isUncertain}
            onClick={handleApplyImport}
          data-tooltip={onImport ? 'Masukkan ke Draf' : 'Terapkan ke Leger'}
          aria-label={onImport ? 'Masukkan ke Draf' : 'Terapkan ke Leger'}
          >
            <i aria-hidden="true" className="fa-solid fa-check"></i>
          </button>
        </div>
        </div>

      </div>
    </div>
  );
}
