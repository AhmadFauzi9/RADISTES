'use client';

import ToolbarAction from "@/components/common/ToolbarAction";
import { toolbarBlockedReason } from "@/lib/toolbarActionGuard.mjs";

import ModuleSearch from '@/components/common/ModuleSearch';
import ModuleHeading from '@/components/common/ModuleHeading';
import ModulePagination from '@/components/common/ModulePagination';
import { useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '@/context/AppContext';
import { activeTeacherAssignments } from '@/lib/teaching';
import { recordBrowserActivity } from '@/lib/authApi';

export default function SubmissionTable({ catalogReadOnly = false }) {
  const { allClasses, allMapel, teachersList, submissionRecords, submissionStatusError: submissionNoticeError, submissionStatusLoading: submissionNoticeLoading, showToast } = useApp();
  const statusUnavailable = Boolean(submissionNoticeError || submissionNoticeLoading);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [classId, setClassId] = useState('');
  const [status, setStatus] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detailTeacherKey, setDetailTeacherKey] = useState(null);

  const availableSections = [...new Set(
    allClasses.filter(item => !levelFilter || item.tingkat === levelFilter).map(item => item.id.slice(1))
  )];

  // Tampilkan status setoran aktual untuk setiap penugasan guru mapel.
  const allRows = teachersList
    .filter(teacher => !teacher.isAdmin)
    .flatMap(teacher =>
      activeTeacherAssignments(teacher, allMapel).filter(assignment => allClasses.some(cls => cls.id === assignment.classId)).map(assignment => {
        const recordKey = [teacher.username, assignment.classId, assignment.subjectKey].join(':');
        const record = submissionRecords[recordKey];
        const isSent = Boolean(record?.sent);

        return {
          key: recordKey,
          username: teacher.username,
          Kode: teacher.kodeKurikulum || '—',
          Guru: teacher.nama,
          Kelas: assignment.classId,
          Mapel: allMapel.find(item => item.key === assignment.subjectKey)?.name || assignment.subjectKey,
          Status: statusUnavailable ? 'Tidak tersedia' : isSent ? 'Sudah mengirim' : 'Belum mengirim',
          _sent: isSent,
        };
      })
    );

  const rows = allRows.filter(row =>
    (!levelFilter || row.Kelas.startsWith(levelFilter)) &&
    (!classId || row.Kelas.slice(1) === classId) &&
    (statusUnavailable || !status || row.Status === status) &&
    ['Kode', 'Guru', 'Kelas', 'Mapel', 'Status'].map(k => row[k]).join(' ').toLowerCase().includes(search.trim().toLowerCase())
  );

  const teacherGroups = [];
  const teacherGroupMap = new Map();
  rows.forEach(row => {
    if (!teacherGroupMap.has(row.username)) {
      const group = {
        username: row.username,
        Kode: row.Kode,
        Guru: row.Guru,
        assignments: [],
      };
      teacherGroupMap.set(row.username, group);
      teacherGroups.push(group);
    }
    teacherGroupMap.get(row.username).assignments.push(row);
  });

  const totalPages = Math.max(1, Math.ceil(teacherGroups.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedGroups = teacherGroups.slice(startIndex, startIndex + pageSize);
  const detailTeacher = detailTeacherKey ? teacherGroups.find(g => g.username === detailTeacherKey) || null : null;

  const sentCount = rows.filter(r => r._sent).length;
  const headers = ['Kode', 'Guru', 'Kelas', 'Mapel', 'Status'];

  function download() {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(rows.map(r => ({
      Kode: r.Kode, Guru: r.Guru, Kelas: r.Kelas, Mapel: r.Mapel, Status: r.Status
    })), { header: headers }), 'Setoran');
    XLSX.writeFile(book, 'status-setoran-nilai.xlsx');
    recordBrowserActivity('unduh_status_setoran').catch(() => showToast('Unduhan diproses, tetapi aktivitas Admin gagal dicatat.', 'warning'));
  }

  return (
    <div className="space-y-4">

      {/* Header */}
      <div className="module-panel space-y-3">
        <ModuleHeading
          label="Pemantauan Admin"
          title="Status Setor Nilai Guru Mapel"
          description="Pantau status pengiriman nilai seluruh guru mata pelajaran per kelas dan mata pelajaran."
        />

        {submissionNoticeError && <p role="alert" className="text-xs text-rose-700">Status setoran tidak dapat dimuat. Muat ulang data untuk mencoba lagi.</p>}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200/80 p-3 rounded-xl text-xs">
          <div>
            <span className="text-slate-400 block text-[10px]">Total Penugasan:</span>
            <span className="font-bold text-slate-800">{allRows.length} Penugasan</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Sudah Mengirim:</span>
            <span className="font-bold text-emerald-700">{statusUnavailable ? 'Tidak tersedia' : `${sentCount} Penugasan`}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Belum Mengirim:</span>
            <span className="font-bold text-amber-700">{statusUnavailable ? 'Tidak tersedia' : `${rows.length - sentCount} Penugasan`}</span>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px]">Ditampilkan:</span>
            <span className="font-bold text-brand-700">{rows.length} Data</span>
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <select
            aria-label="Jumlah baris per halaman"
            value={pageSize}
            onChange={e => { setPageSize(Number(e.target.value)); setCurrentPage(1); }}
            className="module-control"
          >
            {[10, 20, 50, 100].map(size => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <select
            className="module-control"
            aria-label="Kelas"
            value={levelFilter}
            onChange={e => { setLevelFilter(e.target.value); setClassId(''); setCurrentPage(1); }}
          >
            <option value="">Kelas</option>
            {['7', '8', '9'].map(level => <option key={level} value={level}>{level}</option>)}
          </select>
          <select
            className="module-control"
            aria-label="Bagian"
            value={classId}
            onChange={e => {
              setClassId(e.target.value);
              setCurrentPage(1);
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
            className="module-control"
            aria-label="Filter status"
            disabled={statusUnavailable}
            value={status}
            onChange={e => { setStatus(e.target.value); setCurrentPage(1); }}
          >
            <option value="">Status</option>
            <option value="Sudah mengirim">Sudah mengirim</option>
            <option value="Belum mengirim">Belum mengirim</option>
          </select>
          <ModuleSearch
            aria-label="Cari setoran"
            placeholder="Cari guru, kelas, atau mapel..."
            value={search}
            onChange={e => { setSearch(e.target.value); setCurrentPage(1); }}
          />
        </div>
        <div data-toolbar-group className="flex items-center gap-1.5 border-t border-slate-100 pt-2 md:shrink-0 md:border-l md:border-t-0 md:pl-3 md:pt-0">
          <ToolbarAction data-toolbar-action data-module-action data-action-variant="soft" data-action-tone="success"
            type="button"
            disabled={catalogReadOnly || !rows.length || statusUnavailable} blockedReason={toolbarBlockedReason([[catalogReadOnly, "catalog"], [!rows.length, "empty"], [statusUnavailable, "data"]])}
            onClick={download}
            data-tooltip="Ekspor Excel"
            aria-label="Ekspor Excel"
          >
            <i aria-hidden="true" className="fa-solid fa-file-arrow-down" />
          </ToolbarAction>
        </div>
      </div>

      {/* Tabel Setoran */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="p-3 bg-slate-900 text-white flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-paper-plane text-brand-400"></i>
            <span>Daftar Setoran Nilai Guru Mapel ({teacherGroups.length} guru · {rows.length} penugasan)</span>
          </div>
          <span className="text-slate-400 text-[11px] font-mono">*Status diperbarui otomatis setiap guru mengirim nilai</span>
        </div>

        <div className="overflow-x-auto custom-scrollbar max-h-[560px]">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100 text-slate-700 text-[11px] font-bold sticky top-0 z-10 border-b border-slate-300">
              <tr>
                <th className="py-2.5 px-3 text-center w-10">No</th>
                <th className="py-2.5 px-3 w-24">KODE</th>
                <th className="py-2.5 px-4">NAMA GURU</th>
                <th className="py-2.5 px-4">PENUGASAN</th>
                <th className="py-2.5 px-3 text-center w-40">STATUS</th>
                <th className="py-2.5 px-3 text-center w-20">AKSI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {paginatedGroups.length === 0 ? (
                <tr>
                  <td colSpan="6" className="py-8 px-4 align-middle text-slate-400">
                    <div className="flex items-center justify-center gap-2.5 text-center">
                      <i aria-hidden="true" className="fa-solid fa-inbox text-xl leading-none" />
                      <span>Belum ada data guru mapel yang sesuai.</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedGroups.map((group, index) => {
                const groupSentCount = group.assignments.filter(a => a._sent).length;
                const groupTotal = group.assignments.length;
                const allSent = groupTotal > 0 && groupSentCount === groupTotal;
                const partialSent = groupSentCount > 0 && groupSentCount < groupTotal;
                const subjectsSummary = [...new Set(group.assignments.map(a => a.Mapel))].join(', ');
                const statusText = statusUnavailable
                  ? 'Tidak tersedia'
                  : allSent
                    ? 'Sudah mengirim'
                    : partialSent
                      ? `Sebagian (${groupSentCount}/${groupTotal})`
                      : 'Belum mengirim';

                return (
                  <tr key={group.username} className="hover:bg-brand-50/40 transition text-slate-700">
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-500">{startIndex + index + 1}</td>
                    <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{group.Kode}</td>
                    <td className="py-2 px-4 font-bold text-slate-800">
                      <div className="flex items-center gap-1.5">
                        <i className="fa-solid fa-chalkboard-user text-slate-400 text-xs"></i>
                        <span>{group.Guru}</span>
                      </div>
                    </td>
                    <td className="py-2 px-4 text-slate-600">
                      <span className="font-bold text-brand-700">{groupTotal} kelas</span>
                      {subjectsSummary && <span className="text-slate-400"> · {subjectsSummary}</span>}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        statusUnavailable
                          ? 'bg-slate-100 text-slate-700 border border-slate-200'
                          : allSent
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            : partialSent
                              ? 'bg-brand-50 text-brand-700 border border-brand-200'
                              : 'bg-amber-100 text-amber-800 border border-amber-200'
                      }`}>
                        <i className={`fa-solid ${statusUnavailable ? 'fa-circle-question' : allSent ? 'fa-circle-check' : partialSent ? 'fa-circle-half-stroke' : 'fa-clock'}`}></i>
                        {statusText}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        data-module-action
                        data-action-tone="info"
                        type="button"
                        onClick={() => setDetailTeacherKey(group.username)}
                        data-tooltip="Detail Setoran"
                        aria-label={`Detail setoran ${group.Guru}`}
                      >
                        <i aria-hidden="true" className="fa-solid fa-list" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <ModulePagination
          totalItems={teacherGroups.length}
          pageSize={pageSize}
          onPageSizeChange={size => { setPageSize(size); setCurrentPage(1); }}
          currentPage={safePage}
          onPageChange={setCurrentPage}
          itemLabel="guru"
        />
      </div>

      {/* Modal Detail Setoran Guru */}
      {detailTeacher && (
        <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-xs sm:p-5">
          <div role="dialog" aria-modal="true" aria-labelledby="detail-setoran-heading" className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 p-4 pb-3 sm:px-5 sm:pt-5">
              <div>
                <p className="text-[10px] font-bold uppercase text-brand-600">Detail Setoran Nilai</p>
                <h2 id="detail-setoran-heading" className="mt-0.5 text-base font-black text-slate-800">{detailTeacher.Guru}</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Kode: {detailTeacher.Kode} · {detailTeacher.assignments.filter(a => a._sent).length} dari {detailTeacher.assignments.length} penugasan sudah mengirim
                </p>
              </div>
              <button
                data-module-action
                data-action-variant="soft"
                data-action-tone="neutral"
                type="button"
                onClick={() => setDetailTeacherKey(null)}
                data-tooltip="Tutup Detail"
                aria-label="Tutup Detail"
              >
                <i aria-hidden="true" className="fa-solid fa-xmark" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/70 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400/80">
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="module-table-compact w-full border-collapse text-left text-xs text-slate-700">
                  <thead className="bg-slate-100 text-[11px] font-bold">
                    <tr>
                      <th scope="col" className="w-12 text-center">No</th>
                      <th scope="col" className="w-24 text-center">Kelas</th>
                      <th scope="col">Mata Pelajaran</th>
                      <th scope="col" className="w-40 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {detailTeacher.assignments.map((item, idx) => (
                      <tr key={item.key} className="hover:bg-slate-50">
                        <td className="text-center font-mono text-slate-500">{idx + 1}</td>
                        <td className="text-center font-bold text-brand-700">{item.Kelas}</td>
                        <td>{item.Mapel}</td>
                        <td className="text-center">
                          <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            statusUnavailable
                              ? 'bg-slate-100 text-slate-700 border border-slate-200'
                              : item._sent
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-100 text-amber-800 border border-amber-200'
                          }`}>
                            <i className={`fa-solid ${statusUnavailable ? 'fa-circle-question' : item._sent ? 'fa-circle-check' : 'fa-clock'}`}></i>
                            {item.Status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-end border-t border-slate-100 px-4 py-3 sm:px-5">
              <button type="button" onClick={() => setDetailTeacherKey(null)} className="module-control">Tutup</button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
