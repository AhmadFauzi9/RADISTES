'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import PrintableRaport from './PrintableRaport';

// The existing PDF renderer needs a mounted report; keep this host independent
// from the menu so relocking works from both Wali and Admin Leger pages.
export default function RelockReportRenderer({ rendererRef }) {
  const [job, setJob] = useState(null);
  const container = useRef(null);
  useEffect(() => {
    let mounted = true;
    const render = async (view, index) => {
      if (!mounted) throw new Error('Halaman pembuat PDF sudah ditutup.');
      try {
        const { renderSingleRaportPdf } = await import('@/lib/downloadRaportPdf');
        if (!mounted) throw new Error('Halaman pembuat PDF sudah ditutup.');
        flushSync(() => setJob({ view, index }));
        return await renderSingleRaportPdf(container.current);
      } finally { if (mounted) setJob(null); }
    };
    rendererRef.current = render;
    return () => { mounted = false; if (rendererRef.current === render) rendererRef.current = null; };
  }, [rendererRef]);
  if (!job) return null;
  const { view, index } = job;
  const student = view.students[index];
  return <div ref={container} className="raport-export" aria-hidden="true"><PrintableRaport student={student} subjects={view.subjects} classInfo={view.classInfo} parentName={student.namaOrangTua || ''} schoolSettings={view.schoolSettings} waliReportSettings={view.waliReportSettings} totalStudents={view.students.length} archiveMode /></div>;
}
