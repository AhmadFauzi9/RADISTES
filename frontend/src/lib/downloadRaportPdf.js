import { RAPORT_PAPER, waitForRaportImages } from './raportPrint';
import { createRaportVectorRenderer } from './raportVectorPdf.mjs';
import { validateRaportPdf } from './raportPdfValidation.mjs';

async function createRaportPdf(container) {
  if (!container?.querySelector('.print-container')) throw new Error('Raport tidak tersedia.');
  // Freeze the report while fonts and images load; later React updates must not
  // change the content halfway through a multi-student export.
  const snapshot = container.cloneNode(true);
  snapshot.classList.add('raport-export');
  snapshot.setAttribute('aria-hidden', 'true');
  snapshot.style.pointerEvents = 'none';
  document.body.append(snapshot);
  try {
    const [{ jsPDF }] = await Promise.all([import('jspdf'), document.fonts.ready, waitForRaportImages(snapshot)]);
    const { width: paperWidth, height: paperHeight } = RAPORT_PAPER;
    const paperSize = [paperWidth, paperHeight];
    const pdf = new jsPDF({ unit: 'mm', format: paperSize, compress: true, putOnlyUsedFonts: true });
    const draw = createRaportVectorRenderer(pdf);
    for (const [index, sheet] of [...snapshot.querySelectorAll('.print-container')].entries()) {
      if (index > 0) pdf.addPage(paperSize);
      await draw(sheet);
    }
    const bytes = new Uint8Array(pdf.output('arraybuffer'));
    return validateRaportPdf(bytes, snapshot.querySelectorAll('.print-container').length, pdf.getNumberOfPages());
  } finally {
    snapshot.remove();
  }
}

// The archive stores exactly one PDF per student.
export async function renderSingleRaportPdf(container) {
  if (container?.querySelectorAll('.print-container').length !== 1) throw new Error('Arsip memerlukan tepat satu Raport per siswa.');
  return createRaportPdf(container);
}

export async function downloadRaportPdf(container, title, canDownload) {
  const bytes = await createRaportPdf(container);
  if (canDownload && !await canDownload()) throw new Error('Data sumber raport belum siap. Unduhan ditahan.');
  const filename = title.replace(/[<>:"/\\|?*]/g, '-').trim().slice(0, 120);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.pdf`;
  try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
